import { Events } from '../core/EventBus.js';
import { enemyUnitBaseStats } from '../data/formulas.js';
import { MATERIALS } from '../data/lifeSkills.js';
import {
  calcMaterialSellPrice,
  calcShopGoodPrice,
  SHOP_EXCHANGES,
  SHOP_GOLD_GOODS,
} from '../data/shop.js';

/**
 * 商店系统 (ShopSystem)
 * 职责：
 * 1. 养成资源出售（多余生活材料变现为金币）；
 * 2. 养成资源置换（农/渔/牧/矿跨产线互换、灵果草药炼制全队经验秘药）；
 * 3. 金币百货购买（强化石、矿石/兽皮、晶石/晶核、经验药水、神秘装备盲盒）。
 */
export class ShopSystem {
  constructor(bus, rng, lifeSystem, progressionSystem, forgeSystem) {
    this.bus = bus;
    this.rng = rng;
    this.life = lifeSystem;
    this.progression = progressionSystem;
    this.forge = forgeSystem;
  }

  /**
   * 出售生活材料换取金币
   * @param {object} state
   * @param {string} materialId
   * @param {number | 'all'} qty
   */
  sellMaterial(state, materialId, qty = 1) {
    const mat = MATERIALS[materialId];
    if (!mat) return { ok: false, reason: '无效材料' };

    const owned = state.materials[materialId] || 0;
    const count = qty === 'all' ? owned : Math.min(owned, Math.max(1, Math.floor(qty)));
    if (count <= 0) return { ok: false, reason: '库存不足' };

    const unitPrice = calcMaterialSellPrice(mat, state.stage.maxUnlocked);
    const totalGold = unitPrice * count;

    state.materials[materialId] -= count;
    this.progression.gainGold(state, totalGold);

    this.bus.emit(Events.SHOP_TRANSACTION, {
      kind: 'sell',
      label: `出售 ${mat.name} ×${count}`,
      goldGain: totalGold,
    });
    return { ok: true, count, unitPrice, totalGold };
  }

  /**
   * 执行养成资源置换
   */
  executeExchange(state, exchangeId, times = 1) {
    const cfg = SHOP_EXCHANGES.find((e) => e.id === exchangeId);
    if (!cfg) return { ok: false, reason: '无效置换配方' };

    const count = Math.max(1, Math.floor(times));
    const totalGive = {};
    for (const [k, v] of Object.entries(cfg.give)) {
      totalGive[k] = v * count;
    }

    if (!this.life.hasMaterials(state, totalGive)) {
      return { ok: false, reason: '置换所需材料不足' };
    }
    this.life.consumeMaterials(state, totalGive);

    let extraInfo = '';
    if (cfg.receive) {
      for (const [k, v] of Object.entries(cfg.receive)) {
        this.life.addMaterial(state, k, v * count);
      }
      extraInfo = Object.entries(cfg.receive)
        .map(([k, v]) => `${MATERIALS[k]?.name || k}×${v * count}`)
        .join(', ');
    }

    if (cfg.specialReward?.type === 'party_exp') {
      const expAmount = this._calcExpPotionAmount(state, cfg.specialReward.wavesWorth * count);
      this.progression.gainPartyExp(state, expAmount);
      extraInfo = `全队经验 +${expAmount}`;
    }

    this.bus.emit(Events.SHOP_TRANSACTION, {
      kind: 'exchange',
      label: `${cfg.name} (×${count}) -> ${extraInfo}`,
    });
    return { ok: true, count, extraInfo };
  }

  /**
   * 用金币购买百货商品（材料包 / 经验秘药 / 神秘装备盲盒）
   */
  buyGoldGood(state, goodId) {
    const cfg = SHOP_GOLD_GOODS.find((g) => g.id === goodId);
    if (!cfg) return { ok: false, reason: '无效商品' };

    const price = calcShopGoodPrice(cfg, state.stage.maxUnlocked);
    if (state.currencies.gold < price) {
      return { ok: false, reason: '金币不足', price };
    }

    state.currencies.gold -= price;
    let rewardDesc = '';
    let craftedItem = null;

    if (cfg.reward.type === 'material') {
      this.life.addMaterial(state, cfg.reward.materialId, cfg.reward.qty);
      rewardDesc = `${MATERIALS[cfg.reward.materialId].name} ×${cfg.reward.qty}`;
    } else if (cfg.reward.type === 'trade_crate') {
      const gained = this.forge.rollMajorMaterialBundle(state, Math.max(8, state.stage.maxUnlocked));
      rewardDesc = Object.entries(gained)
        .map(([id, n]) => `${MATERIALS[id]?.name || id}×${n}`)
        .join(', ');
    } else if (cfg.reward.type === 'party_exp') {
      const expAmount = this._calcExpPotionAmount(state, cfg.reward.wavesWorth);
      this.progression.gainPartyExp(state, expAmount);
      rewardDesc = `全队经验 +${expAmount}`;
    } else if (cfg.reward.type === 'mystery_gear') {
      const slotCfg = this.rng.pick(this.forge.loot ? ['weapon', 'armor', 'helm', 'ring', 'amulet'] : ['weapon']);
      // 直接复用 ForgeSystem 的安全打造逻辑（保底精良起步，绝不自动分解）
      const res = this._openMysteryBox(state, slotCfg, cfg.reward.minRarityIndex);
      craftedItem = res.item;
      rewardDesc = `[${res.item.name}] (${res.placed.action === 'equipped' ? `自动装备->${res.placed.heroName}` : '放入背包'})`;
    }

    this.bus.emit(Events.SHOP_TRANSACTION, {
      kind: 'buy',
      label: `购买【${cfg.name}】获得 ${rewardDesc}`,
      goldSpent: price,
    });
    return { ok: true, price, rewardDesc, item: craftedItem };
  }

  _openMysteryBox(state, slotId, minRarityIndex) {
    const stage = Math.max(1, state.stage.maxUnlocked);
    const slotCfg = {
      weapon: { id: 'weapon', name: '武器', primaryStat: 'atk', baseValue: 9, scalePerLevel: 1.13 },
      armor: { id: 'armor', name: '护甲', primaryStat: 'maxHp', baseValue: 55, scalePerLevel: 1.13 },
      helm: { id: 'helm', name: '头盔', primaryStat: 'def', baseValue: 5, scalePerLevel: 1.12 },
      ring: { id: 'ring', name: '戒指', primaryStat: 'atk', baseValue: 5, scalePerLevel: 1.12 },
      amulet: { id: 'amulet', name: '护符', primaryStat: 'maxHp', baseValue: 35, scalePerLevel: 1.12 },
    }[slotId];
    const item = this.forge._createTargetedItem(state, slotCfg, stage, minRarityIndex, false);
    const placed = this.forge._deliverForgedItem(state, item);
    return { item, placed };
  }

  _calcExpPotionAmount(state, wavesWorth) {
    const stage = Math.max(1, state.stage.maxUnlocked);
    const sample = enemyUnitBaseStats(stage, 'bruiser', { isEliteSquad: false, slotIndex: 0 });
    return Math.max(200, Math.round(sample.expReward * 2.8 * 4 * wavesWorth));
  }
}
