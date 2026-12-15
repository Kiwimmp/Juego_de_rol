import { accepts, affixTemplate, gearById, mainMods, pickTemplate, rollGear } from '../data/gear.js';
import { Events } from '../core/EventBus.js';
import { calcCraftRecipe, calcEnhanceSpec, ENHANCE_CONFIG, MERGE_CONFIG } from '../data/forge.js';
import { calcItemScore } from '../data/formulas.js';
import { EQUIPMENT_SLOTS, GEMS, SOCKET_COUNT_BY_RARITY, ITEM_RARITIES } from '../data/items.js';

/**
 * 锻造系统 (ForgeSystem)
 * 职责：
 * 1. 已穿戴装备强化 (+1 ~ +20，含成功率与保底祝福)；
 * 2. 定向槽位/品质装备打造（消耗挖矿/养殖/钓鱼/种田材料）；
 * 3. 背包同品质 3 合 1 升品合成。
 */
export class ForgeSystem {
  constructor(bus, rng, partySystem, lootSystem, lifeSystem) {
    this.bus = bus;
    this.rng = rng;
    this.party = partySystem;
    this.loot = lootSystem;
    this.life = lifeSystem;
  }

  /** 节点内序号对应的材料档位：1 基础 / 2 一阶 / 3 二阶 / 4 最高阶 */
  getStageMaterialTier(stage) {
    const s = Math.max(1, Math.floor(stage || 1));
    return ((s - 1) % 4) + 1;
  }

  /**
   * 单个推关节点的材料掉落（基础金币与经验之外的附加产出）：
   * - X-1：基础材料（铁矿石 / 兽皮 / 草药）
   * - X-2：一阶材料（基础材料 + 强化石，小概率进阶）
   * - X-3：二阶材料（秘银 / 硬皮 / 珍珠 / 灵果 + 强化石）
   * - X-4 Boss：最高阶材料（精炼晶石 + 概率深渊晶核 + 高阶材料）
   * 材料直接进入 state.materials，同时返回本次所得用于战报展示。
   */
  rollStageMaterialBundle(state, stage) {
    const s = Math.max(1, Math.floor(stage || 1));
    const tier = this.getStageMaterialTier(s);
    const chapter = Math.floor((s - 1) / 4) + 1;
    const gained = {};
    const grant = (matId, qty) => {
      if (qty <= 0) return;
      this.life.addMaterial(state, matId, qty);
      gained[matId] = (gained[matId] || 0) + qty;
    };
    const pickDistinct = (pool, n) => {
      const arr = [...pool];
      const out = [];
      const count = Math.min(n, arr.length);
      for (let i = 0; i < count; i++) {
        const idx = this.rng.int(0, arr.length - 1);
        out.push(arr.splice(idx, 1)[0]);
      }
      return out;
    };

    const basicPool = ['iron_ore', 'leather', 'herb'];
    const advPool = ['mithril_ore', 'thick_hide', 'pearl', 'spirit_fruit'];

    if (tier === 1) {
      for (const id of pickDistinct(basicPool, 2)) grant(id, this.rng.int(2, 4));
      if (this.rng.chance(0.4)) grant('enhance_stone', this.rng.int(1, 2));
    } else if (tier === 2) {
      for (const id of pickDistinct(basicPool, 2)) grant(id, this.rng.int(3, 5));
      grant('enhance_stone', this.rng.int(1, 3));
      if (this.rng.chance(0.3)) grant(this.rng.pick(advPool), this.rng.int(1, 2));
    } else if (tier === 3) {
      for (const id of pickDistinct(advPool, 2)) grant(id, this.rng.int(2, 4));
      grant('enhance_stone', this.rng.int(2, 4));
      if (this.rng.chance(0.5)) grant(this.rng.pick(basicPool), this.rng.int(2, 4));
      if (this.rng.chance(0.15)) grant('refine_crystal', 1);
    } else {
      grant('refine_crystal', this.rng.int(1, 2));
      if (this.rng.chance(Math.min(0.75, 0.2 + chapter * 0.05))) grant('abyss_core', 1);
      for (const id of pickDistinct(advPool, 2)) grant(id, this.rng.int(2, 4));
      grant('enhance_stone', this.rng.int(2, 4));
    }

    return gained;
  }

  /** 兼容旧调用：大关/离线/商店宝箱统一使用最高阶材料档 */
  rollMajorMaterialBundle(state, stage) {
    const bossStage = Math.ceil(Math.max(1, Math.floor(stage || 1)) / 4) * 4;
    return this.rollStageMaterialBundle(state, bossStage);
  }

  /**
   * 强化指定英雄的已穿戴装备 (+1 ~ +20)
   */
  enhanceEquippedItem(state, heroId, slotId) {
    const hero = this.party.getHeroById(state, heroId);
    const item = hero?.equipment?.[slotId];
    if (!item) return { ok: false, reason: '该槽位未穿戴装备' };

    const spec = calcEnhanceSpec(item);
    if (spec.currentLevel >= ENHANCE_CONFIG.MAX_LEVEL) {
      return { ok: false, reason: `已强化至上限 (+${ENHANCE_CONFIG.MAX_LEVEL})` };
    }
    if (state.currencies.gold < spec.goldCost) {
      return { ok: false, reason: '金币不足', spec };
    }
    if (!this.life.hasMaterials(state, { enhance_stone: spec.stoneCost })) {
      return { ok: false, reason: '强化石不足', spec };
    }

    state.currencies.gold -= spec.goldCost;
    this.life.consumeMaterials(state, { enhance_stone: spec.stoneCost });

    const finalRate = Math.min(1, spec.baseRate + (item.enhancePity || 0));
    const success = this.rng.chance(finalRate);

    if (success) {
      item.enhanceLevel = spec.nextLevel;
      item.enhancePity = 0;
    } else {
      item.enhancePity = Math.min(1, (item.enhancePity || 0) + ENHANCE_CONFIG.PITY_BONUS_PER_FAIL);
    }

    this.bus.emit(Events.FORGE_ENHANCED, {
      heroId: hero.id,
      heroName: hero.name,
      item,
      success,
      newLevel: item.enhanceLevel || 0,
      pity: item.enhancePity || 0,
      stoneCost: spec.stoneCost,
      goldCost: spec.goldCost,
    });
    return { ok: true, success, item, newLevel: item.enhanceLevel || 0, pity: item.enhancePity || 0 };
  }

  /**
   * 定向打造指定槽位与品质档位的装备（不触发自动分解，防止手工打造装备被吞）
   */
  craftEquipment(state, slotId, tierId, templateId = null) {
    if (templateId && gearById[templateId]?.slot !== slotId) return { ok:false, reason:'模板与槽位不符' };
    const slotCfg = EQUIPMENT_SLOTS.find((s) => s.id === slotId);
    if (!slotCfg) return { ok: false, reason: '无效装备槽位' };

    const recipe = calcCraftRecipe(slotId, tierId, state.stage.maxUnlocked);
    if (state.currencies.gold < recipe.goldCost) {
      return { ok: false, reason: '金币不足', recipe };
    }
    if (!this.life.hasMaterials(state, recipe.materials)) {
      return { ok: false, reason: '锻造材料不足', recipe };
    }

    state.currencies.gold -= recipe.goldCost;
    this.life.consumeMaterials(state, recipe.materials);

    const item = this._createTargetedItem(state, slotCfg, recipe.itemLevel, recipe.tier.minRarityIndex, false, templateId);
    const placed = this._deliverForgedItem(state, item);

    this.bus.emit(Events.FORGE_CRAFTED, {
      item,
      tierName: recipe.tier.name,
      placed,
      goldCost: recipe.goldCost,
    });
    return { ok: true, item, placed };
  }

  /**
   * 指定材料顺序决定成品款式。旧调用未指定材料时仍按评分从低到高挑选。
   */
  previewMerge(state, rarityId, itemIds = null) {
    const rarityIndex = ITEM_RARITIES.findIndex((r) => r.id === rarityId);
    if (rarityIndex < 0 || rarityIndex >= ITEM_RARITIES.length - 1) {
      return { ok: false, reason: '该品质无法继续升品合成' };
    }

    const count = MERGE_CONFIG.REQUIRED_COUNT;
    if (itemIds !== null && (!Array.isArray(itemIds) || itemIds.length !== count || new Set(itemIds).size !== count)) {
      return {ok:false, reason:'请选择三件不同的装备'};
    }
    const candidates = state.inventory.filter(it => it.rarity === rarityId && !it.locked);
    const consumed = itemIds === null
      ? candidates.sort((a,b) => a.score - b.score).slice(0, count)
      : itemIds.map(id => candidates.find(it => it.id === id));
    if (consumed.length !== count || consumed.some(it => !it)) {
      return {ok:false, reason:'需要三件同品质且未锁定的背包装备'};
    }
    const avgIlvl = Math.round(
      consumed.reduce((s, it) => s + (it.itemLevel || 1), 0) / consumed.length
    );
    const targetRarityIndex = rarityIndex + 1;
    const goldCost = Math.floor(
      MERGE_CONFIG.GOLD_MULTIPLIER * Math.pow(1.13, Math.max(0, avgIlvl - 1)) * targetRarityIndex
    );

    const newIlvl = Math.min(state.stage.maxUnlocked + 1, avgIlvl + 1);
    return {ok:true, consumed, rarityIndex, targetRarityIndex, goldCost, newIlvl};
  }

  mergeInventoryByRarity(state, rarityId, itemIds = null) {
    const plan = this.previewMerge(state, rarityId, itemIds);
    if (!plan.ok) return plan;
    const {consumed, rarityIndex, targetRarityIndex, goldCost, newIlvl} = plan;
    if (state.currencies.gold < goldCost) return {ok:false, reason:'金币不足', goldCost};
    state.currencies.gold -= goldCost;
    const consumedIds = new Set(consumed.map((c) => c.id));
    state.inventory = state.inventory.filter((it) => !consumedIds.has(it.id));

    const slotCfg = EQUIPMENT_SLOTS.find(s => s.id === consumed[0].slot);
    const resultItem = this._createTargetedItem(state, slotCfg, newIlvl, targetRarityIndex, true, consumed[0].templateId);
    const placed = this._deliverForgedItem(state, resultItem);

    this.bus.emit(Events.FORGE_MERGED, {
      fromRarity: ITEM_RARITIES[rarityIndex].name,
      toRarity: ITEM_RARITIES[targetRarityIndex].name,
      item: resultItem,
      placed,
      goldCost,
    });
    return { ok: true, item: resultItem, placed, goldCost };
  }

  // ==================== v7：钻孔 / 镶嵌 / 融合 ====================

  /** 在装备栏与背包中定位一件装备 */
  _findItem(state, itemId) {
    for (const hero of state.roster) {
      for (const [slotId, it] of Object.entries(hero.equipment || {})) {
        if (it && it.id === itemId) return { item: it, heroId: hero.id, slotId, from: 'equip' };
      }
    }
    const idx = state.inventory.findIndex((it) => it.id === itemId);
    if (idx >= 0) return { item: state.inventory[idx], index: idx, from: 'inventory' };
    return null;
  }

  /** 钻孔：为装备增加 1 个孔位（上限 3），消耗强化石与金币 */
  drillItem(state, itemId) {
    const found = this._findItem(state, itemId);
    if (!found) return { ok: false, reason: '找不到该装备' };
    const item = found.item;
    const sockets = item.sockets || 0;
    if (sockets >= 3) return { ok: false, reason: '孔位已达上限（3）' };
    if (item.socketsLocked) return { ok: false, reason: '该装备不可钻孔' };

    const stoneCost = 3 + sockets * 2;
    const goldCost = Math.floor(80 * Math.pow(1.12, Math.max(0, (item.itemLevel || 1) - 1)));
    if ((state.materials.enhance_stone || 0) < stoneCost) {
      return { ok: false, reason: `强化石不足（${stoneCost}）` };
    }
    if (state.currencies.gold < goldCost) return { ok: false, reason: '金币不足' };

    state.materials.enhance_stone -= stoneCost;
    state.currencies.gold -= goldCost;
    item.sockets = sockets + 1;
    this.bus.emit(Events.FORGE_MERGED, { action: 'drill', item, sockets: item.sockets });
    return { ok: true, item, sockets: item.sockets, stoneCost, goldCost };
  }

  /** 镶嵌：把一颗宝石嵌入装备孔位 */
  socketGem(state, itemId, gemId, hole = null) {
    const found = this._findItem(state, itemId);
    if (!found) return { ok: false, reason: '找不到该装备' };
    const gem = GEMS[gemId];
    if (!gem) return { ok: false, reason: '无效宝石' };
    if ((state.gems?.[gemId] || 0) <= 0) return { ok: false, reason: `没有${gem.name}` };
    const item = found.item;
    item.gems = item.gems || [];
    const slots = item.sockets || 0;
    if (hole === null) hole = Array.from({length:slots}, (_,i) => i).find(i => !item.gems[i]);
    if (!Number.isInteger(hole) || hole < 0 || hole >= slots || item.gems[hole]) return { ok: false, reason: '没有空闲孔位' };
    if (item.gems.includes(gemId)) return { ok: false, reason: '同一件装备不能重复镶嵌同种宝石' };

    state.gems[gemId] -= 1;
    while (item.gems.length < hole) item.gems.push(null);
    item.gems[hole] = gemId;
    this.bus.emit(Events.FORGE_MERGED, { action: 'socket', item, gem });
    return { ok: true, item, gem, socketsUsed: item.gems.filter(Boolean).length, sockets: item.sockets || 0 };
  }

  unsocketGem(state, itemId, hole) {
    const item = this._findItem(state, itemId)?.item;
    const id = item?.gems?.[hole];
    if (!Number.isInteger(hole) || hole < 0 || hole >= (item?.sockets || 0) || !GEMS[id]) {
      return {ok:false, reason:'该孔位没有宝石'};
    }
    item.gems[hole] = null;
    state.gems ??= {};
    state.gems[id] = (state.gems[id] || 0) + 1;
    return {ok:true, gem:GEMS[id], item};
  }

  /** 融合：两件同部位装备合并，自选保留词条，有成功率 */
  fuseItems(state, baseItemId, feedItemId, pickedAffixIndexes = []) {
    if (baseItemId === feedItemId) return { ok: false, reason: '不能与自己融合' };
    const base = this._findItem(state, baseItemId);
    const feed = this._findItem(state, feedItemId);
    if (!base || !feed) return { ok: false, reason: '找不到融合材料' };
    if (base.item.slot !== feed.item.slot) return { ok: false, reason: '只能融合同部位装备' };
    if (base.item.locked || feed.item.locked) return { ok: false, reason: '已锁定的装备不能参与融合' };

    const rIdx = (it) => ITEM_RARITIES.findIndex((r) => r.id === it.rarity);
    const rA = Math.max(0, rIdx(base.item));
    const rB = Math.max(0, rIdx(feed.item));
    const goldCost = Math.floor(120 * Math.pow(1.12, Math.max(0, Math.max(base.item.itemLevel, feed.item.itemLevel) - 1)));
    if (state.currencies.gold < goldCost) return { ok: false, reason: '金币不足', goldCost };

    const rarityIndex = Math.max(rA, rB);
    const rarity = ITEM_RARITIES[rarityIndex];
    const t = affixTemplate(base.item);
    const affixes = [...base.item.modifiers, ...feed.item.modifiers].filter(m => !m.isPrimary && !m.isFixed);
    const chosen = [];
    const manual = pickedAffixIndexes.length > 0;
    for (const i of manual ? pickedAffixIndexes : affixes.keys()) {
      const m = affixes[i];
      if (!m || !accepts(t,m) || chosen.some(a=>a.stat===m.stat) || chosen.length>=rarity.affixCount) {
        if (manual) return {ok:false, reason:'词条重复、超出品质容量或不适用于主装备'};
        continue;
      }
      chosen.push({...m});
    }

    const rate = Math.max(0.3, Math.min(0.85, 0.6 - Math.abs(rA - rB) * 0.1));
    state.currencies.gold -= goldCost;

    // 材料装备先消耗
    this._removeItem(state, feed);

    if (!this.rng.chance(rate)) {
      this.bus.emit(Events.FORGE_MERGED, { action: 'fuse', success: false, rate, goldCost });
      return { ok: false, reason: `融合失败（成功率 ${(rate * 100).toFixed(0)}%）`, lost: feed.item, goldCost };
    }

    const newItem = {
      id: `item_${++state.counters.itemUid}`,
      templateId: base.item.templateId,
      name: `${rarity.name}·融合 ${t?.name || base.item.slotName} Lv.${Math.max(base.item.itemLevel, feed.item.itemLevel)}`,
      slot: base.item.slot,
      slotName: base.item.slotName,
      rarity: rarity.id,
      rarityName: rarity.name,
      color: rarity.color,
      itemLevel: Math.max(base.item.itemLevel, feed.item.itemLevel),
      modifiers: [
        ...base.item.modifiers.filter(m=>m.isPrimary || m.isFixed),
        ...(t ? rollGear(this.rng,t,rarity.affixCount,rarityIndex,chosen) : chosen),
      ],
      sockets: Math.max(base.item.sockets || 0, feed.item.sockets || 0),
      gems: [],
      salvageGold: Math.round(rarity.salvageGold * Math.pow(1.13, Math.max(0, base.item.itemLevel - 1))),
      score: 0,
    };
    newItem.score = calcItemScore(newItem);
    this._removeItem(state, base);
    const placed = this._deliverForgedItem(state, newItem);
    this.bus.emit(Events.FORGE_MERGED, { action: 'fuse', success: true, rate, item: newItem });
    return { ok: true, item: newItem, rate, goldCost, placed };
  }

  _removeItem(state, found) {
    if (found.from === 'equip') {
      const hero = this.party.getHeroById(state, found.heroId);
      if (hero) hero.equipment[found.slotId] = null;
    } else {
      const idx = state.inventory.findIndex((it) => it.id === found.item.id);
      if (idx >= 0) state.inventory.splice(idx, 1);
    }
  }

  _createTargetedItem(state, slotCfg, itemLevel, minRarityIndex, exactRarity = false, templateId = null) {
    const rarity = exactRarity
      ? ITEM_RARITIES[minRarityIndex]
      : this.rng.weightedPick(ITEM_RARITIES.slice(minRarityIndex));
    const rarityIndex = ITEM_RARITIES.findIndex((r) => r.id === rarity.id);

    const variance = this.rng.range(0.95, 1.14);
    const t = gearById[templateId] || pickTemplate(slotCfg.id, this.party.getActiveMembers(state).map(m=>m.hero), this.rng);
    const scale = slotCfg.scalePerLevel ** Math.max(0,itemLevel-1) * rarity.statMul * variance;
    const modifiers = [
      ...mainMods(t,slotCfg,scale),
      ...rollGear(this.rng,t,rarity.affixCount,rarityIndex+0.35),
    ];
    const baseName = t.name;
    const item = {
      id: `item_${++state.counters.itemUid}`,
      name: `${rarity.name}·${baseName} Lv.${itemLevel}`,
      templateId: t.id,
      gems: [],
      sockets: SOCKET_COUNT_BY_RARITY[rarityIndex],
      slot: slotCfg.id,
      slotName: slotCfg.name,
      rarity: rarity.id,
      rarityName: rarity.name,
      color: rarity.color,
      itemLevel,
      enhanceLevel: 0,
      enhancePity: 0,
      modifiers,
      salvageGold: Math.round(rarity.salvageGold * Math.pow(1.13, Math.max(0, itemLevel - 1))),
      score: 0,
    };
    item.score = calcItemScore(item);
    return item;
  }

  /**
   * 交付手工锻造/合成的装备：优先尝试自动装备给提升最大的队友，
   * 若无人需要则安全放入共享背包（绝不自动分解）
   */
  _deliverForgedItem(state, item) {
    state.statsTracker.itemsDropped++;
    if (state.options.autoEquip) {
      const res = this.loot._tryAutoEquipForParty(state, item);
      if (res.equippedHero) {
        if (res.leftoverItem) this.loot._pushToInventory(state, res.leftoverItem);
        return { action: 'equipped', heroName: res.equippedHero.name };
      }
    }
    this.loot._pushToInventory(state, item);
    return { action: 'bag', heroName: null };
  }
}
