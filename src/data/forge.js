/**
 * ============================================================================
 * 锻造系统配置表：装备强化 (+1~+20)、定向打造配方、三合一升品合成
 * ============================================================================
 */

export const ENHANCE_CONFIG = Object.freeze({
  MAX_LEVEL: 20,
  /** 每强化 +1，装备主属性额外提升 12% */
  PRIMARY_BONUS_PER_LEVEL: 0.12,
  /** 每次强化失败叠加的保底祝福成功率 */
  PITY_BONUS_PER_FAIL: 0.15,
});

/**
 * 计算装备当前强化到下一级的费用与基础成功率
 */
export function calcEnhanceSpec(item) {
  const lv = item?.enhanceLevel || 0;
  const itemLv = Math.max(1, item?.itemLevel || 1);
  const stoneCost = Math.max(1, Math.floor(1 + lv * 1.2 + Math.floor(lv / 4) * 2));
  const goldCost = Math.floor(25 * Math.pow(1.13, itemLv - 1) * Math.pow(1.22, lv));
  const baseRate = lv < 5 ? 1.0 : lv < 10 ? 0.85 : lv < 15 ? 0.72 : 0.6;
  return { currentLevel: lv, nextLevel: lv + 1, stoneCost, goldCost, baseRate };
}

/**
 * 按槽位映射打造所需的核心生活材料类型
 */
export const SLOT_CRAFT_MATERIALS = {
  weapon: { basic: 'iron_ore', advanced: 'mithril_ore' },
  armor: { basic: 'leather', advanced: 'thick_hide' },
  pants: { basic: 'leather', advanced: 'thick_hide' },
  helm: { basic: 'leather', advanced: 'thick_hide' },
  ring: { basic: 'iron_ore', advanced: 'pearl' },
  amulet: { basic: 'herb', advanced: 'pearl' },
};

/**
 * 3 档定向锻造配方（装等 = 当前最高解锁关卡 maxUnlocked）
 */
export const CRAFT_TIERS = [
  {
    id: 'craft_rare',
    name: '精良锻造',
    minRarityIndex: 2, // rare 起步（精良/史诗/传说）
    desc: '消耗基础材料打造当前最高关装等装备，保底【精良】，有概率出史诗/传说。',
    basicQty: 8,
    advancedQty: 0,
    crystalQty: 0,
    coreQty: 0,
    goldBase: 60,
  },
  {
    id: 'craft_epic',
    name: '史诗精铸',
    minRarityIndex: 3, // epic 起步（史诗/传说）
    desc: '消耗高阶材料与精炼晶石，保底【史诗】，高概率出传说。',
    basicQty: 6,
    advancedQty: 5,
    crystalQty: 1,
    coreQty: 0,
    goldBase: 160,
  },
  {
    id: 'craft_legendary',
    name: '传说秘铸',
    minRarityIndex: 4, // 100% legendary
    desc: '消耗深海晶核、精炼晶石与高阶素材，100% 必出【传说】装备！',
    basicQty: 0,
    advancedQty: 8,
    crystalQty: 3,
    coreQty: 1,
    goldBase: 360,
  },
];

export function calcCraftRecipe(slotId, tierId, maxUnlockedStage) {
  const tier = CRAFT_TIERS.find((t) => t.id === tierId) || CRAFT_TIERS[0];
  const matMap = SLOT_CRAFT_MATERIALS[slotId] || SLOT_CRAFT_MATERIALS.weapon;
  const stage = Math.max(1, maxUnlockedStage || 1);
  const materials = {};
  if (tier.basicQty > 0) materials[matMap.basic] = (materials[matMap.basic] || 0) + tier.basicQty;
  if (tier.advancedQty > 0) materials[matMap.advanced] = (materials[matMap.advanced] || 0) + tier.advancedQty;
  if (tier.crystalQty > 0) materials.refine_crystal = (materials.refine_crystal || 0) + tier.crystalQty;
  if (tier.coreQty > 0) materials.abyss_core = (materials.abyss_core || 0) + tier.coreQty;

  const goldCost = Math.floor(tier.goldBase * Math.pow(1.13, stage - 1));
  return { tier, slotId, itemLevel: stage, materials, goldCost };
}

/**
 * 三合一升品合成配置：3 件同品质背包装备 -> 1 件更高品质装备（装等 = 平均装等 + 1）
 */
export const MERGE_CONFIG = Object.freeze({
  REQUIRED_COUNT: 3,
  GOLD_MULTIPLIER: 35, // 费用 = 35 * 1.13^(avgIlvl - 1) * (targetRarityIndex)
});
