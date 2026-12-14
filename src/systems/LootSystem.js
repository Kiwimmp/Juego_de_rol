import { canWear, gearById, mainMods, pickTemplate, rollGear } from '../data/gear.js';
import { Events } from '../core/EventBus.js';
import { calcItemScore, calcReforgeCost } from '../data/formulas.js';
import {
  AFFIX_POOL,
  EQUIPMENT_SLOTS,
  getItemLevelBand,
  ITEM_RARITIES,
  LOOT_CONFIG,
  SOCKET_COUNT_BY_RARITY,
} from '../data/items.js';

/**
 * 掉落、边际收益自动换装与装备重铸系统 (LootSystem)
 * ----------------------------------------------------------------------------
 * 改造要点：
 * 1. 自动换装改用「实时边际收益评分 (ΔDPS / ΔEHP)」，已封顶属性权重自动归零；
 * 2. 新增「装备词条重铸 (reforgeEquippedItem)」作为后期金币回收出口。
 */
export class LootSystem {
  constructor(bus, rng, partySystem, statSystem = null) {
    this.bus = bus;
    this.rng = rng;
    this.partySystem = partySystem;
    this.statSystem = statSystem;
  }

  setStatSystem(statSystem) {
    this.statSystem = statSystem;
  }

  /**
   * 3+1 掉落规则：
   * - 小关 (isMajorStage = false)：不掉落装备，专注金币与经验产出；
   * - 大关 (isMajorStage = true)：普通精英成员 45% 掉率，队长 100% 必掉（且大关保底优秀以上品质）。
   */
  rollDrop(state, stage, isCaptain, isMajorStage = isCaptain) {
    if (!isMajorStage) return null;
    const chance = isCaptain ? LOOT_CONFIG.BOSS_DROP_CHANCE : LOOT_CONFIG.MAJOR_MEMBER_DROP_CHANCE;
    if (!this.rng.chance(chance)) return null;

    const item = this.generateItem(state, stage, isCaptain, isMajorStage);
    this.handleAcquiredItem(state, item);
    return item;
  }

  /**
   * 大关通关额外装备宝箱（每次击败整支 4v4 大关精英小队额外保底掉落）
   */
  rollMajorClearChest(state, stage, count = 1) {
    const items = [];
    for (let i = 0; i < count; i++) {
      const item = this.generateItem(state, stage, true, true);
      this.handleAcquiredItem(state, item);
      items.push(item);
    }
    return items;
  }

  generateItem(state, stage, isBoss, isMajorStage = isBoss) {
    const slotCfg = this.rng.pick(EQUIPMENT_SLOTS);
    const useHighRarityPool = isBoss || isMajorStage;
    const rarityPool = useHighRarityPool
      ? ITEM_RARITIES.slice(LOOT_CONFIG.BOSS_MIN_RARITY_INDEX)
      : ITEM_RARITIES;
    const rarity = this.rng.weightedPick(rarityPool);
    const rarityIndex = ITEM_RARITIES.findIndex((r) => r.id === rarity.id);

    const itemLevel = Math.max(1, stage + (isBoss ? 1 : 0));
    const variance = this.rng.range(0.9, 1.12);
    const t = pickTemplate(slotCfg.id, this.partySystem.getActiveMembers(state).map(m => m.hero), this.rng);
    const scale = slotCfg.scalePerLevel ** (itemLevel - 1) * rarity.statMul * variance;
    const modifiers = [
      ...mainMods(t, slotCfg, scale),
      ...rollGear(this.rng, t, rarity.affixCount, rarityIndex),
    ];
    const baseName = t.name;
    const itemId = `item_${++state.counters.itemUid}`;
    const item = {
      id: itemId,
      templateId: t.id,
      name: `${rarity.name}·${baseName} ${getItemLevelBand(itemLevel).label}`,
      slot: slotCfg.id,
      slotName: slotCfg.name,
      rarity: rarity.id,
      rarityName: rarity.name,
      color: rarity.color,
      itemLevel,
      modifiers,
      sockets: SOCKET_COUNT_BY_RARITY[rarityIndex] ?? 0,
      gems: [],
      salvageGold: Math.round(rarity.salvageGold * Math.pow(1.13, itemLevel - 1)),
      score: 0,
    };
    item.score = calcItemScore(item);
    return item;
  }

  _rollAffixes(count, rarityIndex) {
    const out = [];
    const available = [...AFFIX_POOL];
    for (let i = 0; i < count && available.length > 0; i++) {
      const picked = this.rng.weightedPick(available);
      const idx = available.indexOf(picked);
      if (idx >= 0) available.splice(idx, 1);

      const rawVal = this.rng.range(picked.min, picked.max) * (0.85 + rarityIndex * 0.12);
      const rounded = Math.round(rawVal * 1000) / 1000;
      out.push({
        stat: picked.stat,
        mode: picked.mode,
        value: rounded,
        label: picked.label,
        isPrimary: false,
      });
    }
    return out;
  }

  /**
   * 装备词条重铸（新增金币出口）：保留主属性与装等，花费金币重新抽取全部副词条，
   * 且略微提升数值下限（保底 1.05x 品质加成）。
   */
  reforgeEquippedItem(state, heroId, slotId) {
    const hero = this.partySystem.getHeroById(state, heroId);
    const item = hero?.equipment?.[slotId];
    if (!item) return { ok: false, reason: '该槽位无装备' };

    const rarityIndex = Math.max(0, ITEM_RARITIES.findIndex((r) => r.id === item.rarity));
    const rarity = ITEM_RARITIES[rarityIndex];
    if (rarity.affixCount <= 0) {
      return { ok: false, reason: '普通品质无副词条可洗练' };
    }

    const cost = calcReforgeCost(item);
    if (state.currencies.gold < cost) {
      return { ok: false, reason: '金币不足', cost };
    }

    state.currencies.gold -= cost;
    const primary = item.modifiers.filter((m) => m.isPrimary || m.isFixed);
    const t = gearById[item.templateId];
    const newAffixes = t ? rollGear(this.rng, t, rarity.affixCount, rarityIndex + 0.5) : this._rollAffixes(rarity.affixCount, rarityIndex + 0.5);
    item.modifiers = [...primary, ...newAffixes];
    item.score = calcItemScore(item);

    return { ok: true, item, cost };
  }

  handleAcquiredItem(state, item) {
    state.statsTracker.itemsDropped++;
    let action = 'bag';
    let equippedTo = null;

    if (state.options.autoEquip) {
      const result = this._tryAutoEquipForParty(state, item);
      if (result.equippedHero) {
        action = 'equipped';
        equippedTo = result.equippedHero.name;
        if (result.leftoverItem) this._pushToInventory(state, result.leftoverItem);
      } else {
        this._pushToInventory(state, item);
      }
    } else {
      this._pushToInventory(state, item);
    }

    if (state.overflow && state.overflow.includes(item)) action = 'overflow';
    this.bus.emit(Events.LOOT_DROPPED, { item, action, equippedTo });
    return { action, equippedTo };
  }

  _scoreForHero(item, hero) {
    const heroStats = this.statSystem ? this.statSystem.getHeroStats(hero.id) : null;
    return calcItemScore(item, hero.classId, heroStats, hero.level);
  }

  _tryAutoEquipForParty(state, incomingItem) {
    const activeMembers = this.partySystem.getActiveMembers(state);
    let currentItem = incomingItem;
    let firstEquippedHero = null;
    const visited = new Set();

    for (let step = 0; step < activeMembers.length && currentItem; step++) {
      let bestHero = null;
      let bestGainRatio = 0;

      for (const m of activeMembers) {
        if (!canWear(currentItem, m.hero) || visited.has(m.hero.id)) continue;
        const equipped = m.hero.equipment[currentItem.slot];
        const newScore = this._scoreForHero(currentItem, m.hero);
        const oldScore = equipped ? this._scoreForHero(equipped, m.hero) : 0;

        if (newScore > oldScore) {
          const gainRatio = oldScore === 0 ? 1e6 + newScore : (newScore - oldScore) / oldScore;
          if (gainRatio > bestGainRatio) {
            bestGainRatio = gainRatio;
            bestHero = m.hero;
          }
        }
      }

      if (!bestHero) break;

      const replaced = bestHero.equipment[currentItem.slot] || null;
      bestHero.equipment[currentItem.slot] = currentItem;
      visited.add(bestHero.id);

      if (!firstEquippedHero) firstEquippedHero = bestHero;
      this.bus.emit(Events.ITEM_EQUIPPED, {
        heroId: bestHero.id,
        heroName: bestHero.name,
        item: currentItem,
        replaced,
        auto: true,
      });

      currentItem = replaced;
    }

    return {
      equippedHero: firstEquippedHero,
      leftoverItem: firstEquippedHero ? currentItem : incomingItem,
    };
  }

  equipFromInventory(state, heroId, itemId) {
    const hero = this.partySystem.getHeroById(state, heroId);
    if (!hero) return false;
    const idx = state.inventory.findIndex((i) => i.id === itemId);
    if (idx < 0 || !canWear(state.inventory[idx], hero)) return false;

    const item = state.inventory.splice(idx, 1)[0];
    const previous = hero.equipment[item.slot] || null;
    hero.equipment[item.slot] = item;
    if (previous) state.inventory.unshift(previous);
    this.bus.emit(Events.ITEM_EQUIPPED, {
      heroId: hero.id,
      heroName: hero.name,
      item,
      replaced: previous,
      auto: false,
    });
    return true;
  }

  unequipToInventory(state, heroId, slotId) {
    const hero = this.partySystem.getHeroById(state, heroId);
    if (!hero || !hero.equipment[slotId]) return false;
    const item = hero.equipment[slotId];
    hero.equipment[slotId] = null;
    this._pushToInventory(state, item);
    return true;
  }

  salvageFromInventory(state, itemId) {
    const idx = state.inventory.findIndex((i) => i.id === itemId);
    if (idx < 0) return 0;
    if (state.inventory[idx].locked) return 0;
    const [item] = state.inventory.splice(idx, 1);
    return this._grantSalvageGold(state, item);
  }

  salvageAllInferior(state) {
    const activeMembers = this.partySystem.getActiveMembers(state);
    let count = 0;
    let totalGold = 0;
    const keep = [];

    for (const item of state.inventory) {
      if (item.locked) {
        keep.push(item);
        continue;
      }
      const eligible = activeMembers.filter(m => canWear(item, m.hero));
      const usefulToAny = !eligible.length || eligible.some((m) => {
        const equipped = m.hero.equipment[item.slot];
        if (!equipped) return true;
        return this._scoreForHero(item, m.hero) > this._scoreForHero(equipped, m.hero);
      });

      if (!usefulToAny) {
        totalGold += this._grantSalvageGold(state, item, true);
        count++;
      } else {
        keep.push(item);
      }
    }

    state.inventory = keep;
    if (count > 0) {
      this.bus.emit(Events.ITEM_SALVAGED, { count, gold: totalGold });
    }
    return { count, gold: totalGold };
  }

  _pushToInventory(state, item) {
    const cap = Math.max(LOOT_CONFIG.INVENTORY_CAPACITY, Number(state.warehouseCap) || LOOT_CONFIG.INVENTORY_CAPACITY);
    if (state.inventory.length >= cap) {
      state.overflow = state.overflow || [];
      state.overflow.push(item);
      this.bus.emit(Events.INVENTORY_FULL, {
        capacity: cap,
        overflow: state.overflow.length,
        item,
      });
      return false;
    }
    state.inventory.unshift(item);
    return true;
  }

  _grantSalvageGold(state, item, silent = false) {
    const gold = item.salvageGold || 1;
    state.currencies.gold += gold;
    state.statsTracker.totalGoldEarned += gold;
    state.statsTracker.itemsSalvaged++;
    if (!silent) {
      this.bus.emit(Events.ITEM_SALVAGED, { item, count: 1, gold });
    }
    return gold;
  }
}
