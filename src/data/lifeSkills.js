/**
 * ============================================================================
 * 养成产出配置表（极简 3 大核心资源：全队经验值 / 金币 / 强化石）
 * ----------------------------------------------------------------------------
 * - 农田种田 (farming)  -> 主产：全队经验值 (EXP，按当前最高关波次缩放)
 * - 海湾钓鱼 (fishing)  -> 主产：金币 (Gold，按当前最高关波次缩放)
 * - 牧场养殖 (ranching) -> 主产：金币 + 全队经验双产
 * - 矿坑挖矿 (mining)   -> 主产：强化石 (enhance_stone，用于装备强化)
 *
 * 注：具象特产/锻造原料（小麦/草药/鱼/珍珠/兽皮/矿石/晶石等）已独立归属至
 * 「锻造/商店」原料体系（通过大关宝箱与商店商贸产出），不再混入养成产出与小关推关。
 * ============================================================================
 */

/**
 * 锻造与商贸独立原料表（归属「锻造 / 商店」系统；enhance_stone 由挖矿与商店共同供给）
 */
export const MATERIALS = {
  // ---- 核心养成耗材（挖矿直产 + 商店购买）----
  enhance_stone: {
    id: 'enhance_stone',
    name: '强化石',
    category: 'core_growth',
    isForgeTradeMat: false,
    sellPrice: 30,
    desc: '装备强化 (+1~+20) 核心养成耗材（由【挖矿】稳定产出，亦可在商店购买）',
  },

  // ---- 锻造/商店独立商贸原料（大关宝箱 + 商店采购/置换产出）----
  wheat: { id: 'wheat', name: '金穗小麦', category: 'trade', isForgeTradeMat: true, sellPrice: 12, desc: '商贸谷物，用于商店置换兽皮/矿石或出售变现' },
  herb: { id: 'herb', name: '月光草药', category: 'forge_basic', isForgeTradeMat: true, sellPrice: 24, desc: '锻造护符与炼制经验秘药的基础原料' },
  spirit_fruit: { id: 'spirit_fruit', name: '灵泉圣果', category: 'forge_adv', isForgeTradeMat: true, sellPrice: 68, desc: '高阶商贸灵植，用于商店炼制全队经验秘药' },
  fish: { id: 'fish', name: '银鳞河鱼', category: 'trade', isForgeTradeMat: true, sellPrice: 14, desc: '商贸渔获，用于商店置换精铁矿石或出售' },
  deep_fish: { id: 'deep_fish', name: '深海蓝鳍', category: 'trade', isForgeTradeMat: true, sellPrice: 40, desc: '高阶商贸渔获，可用于商店置换深海晶核' },
  pearl: { id: 'pearl', name: '辉光珍珠', category: 'forge_adv', isForgeTradeMat: true, sellPrice: 58, desc: '打造戒指/护符与置换精炼晶石的珍贵原料' },
  abyss_core: { id: 'abyss_core', name: '深海晶核', category: 'forge_rare', isForgeTradeMat: true, sellPrice: 165, desc: '传说秘铸核心素材（高阶大关宝箱 / 商店获取）' },
  wool: { id: 'wool', name: '柔韧羊毛', category: 'trade', isForgeTradeMat: true, sellPrice: 12, desc: '商贸毛料，用于商店置换月光草药或出售' },
  leather: { id: 'leather', name: '坚韧兽皮', category: 'forge_basic', isForgeTradeMat: true, sellPrice: 20, desc: '锻造护甲与头盔的基础皮料' },
  thick_hide: { id: 'thick_hide', name: '重甲硬皮', category: 'forge_adv', isForgeTradeMat: true, sellPrice: 54, desc: '史诗/传说防具锻造的核心高阶皮料' },
  iron_ore: { id: 'iron_ore', name: '精铁矿石', category: 'forge_basic', isForgeTradeMat: true, sellPrice: 18, desc: '锻造武器与戒指的基础金属原料' },
  mithril_ore: { id: 'mithril_ore', name: '秘银矿石', category: 'forge_adv', isForgeTradeMat: true, sellPrice: 52, desc: '史诗/传说武器锻造的高阶金属原料' },
  refine_crystal: { id: 'refine_crystal', name: '精炼晶石', category: 'forge_rare', isForgeTradeMat: true, sellPrice: 125, desc: '史诗/传说锻造必备稀有晶石' },
};

export const MATERIAL_LIST = Object.values(MATERIALS);
export const FORGE_TRADE_MATERIALS = MATERIAL_LIST.filter((m) => m.isForgeTradeMat);

/**
 * 4 大养成产出设施（严格对应：种田=经验 / 钓鱼=金币 / 养殖=金币+经验 / 挖矿=强化石）
 * expWaves / goldWaves：以当前最高解锁关卡 1 波巡逻小怪的基准经验/金币为 1.0 单位，保证全周期不掉队
 */
export const LIFE_ACTIVITIES = {
  farming: {
    id: 'farming',
    name: '农田种田',
    icon: '🌾',
    primaryOutputLabel: '全队经验值 (EXP)',
    desc: '耕作丰收直供全队成长，每周期直接为全队提供随最高关缩放的经验值。',
    upgradeBaseCost: 40,
    upgradeCostGrowth: 1.30,
    maxLevel: 50,
    speedPerLevel: 0.08,
    doubleChancePerLevel: 0.025,
    auraStat: 'maxHp',
    auraLabel: '全队生命',
    auraPerLevel: 0.008,
    tasks: [
      { id: 'farm_wheat', name: '速生麦田', unlockLevel: 1, duration: 6, expWaves: 0.85, goldWaves: 0, stoneMin: 0, stoneMax: 0 },
      { id: 'farm_herb', name: '丰产药园', unlockLevel: 2, duration: 10, expWaves: 1.75, goldWaves: 0, stoneMin: 0, stoneMax: 0 },
      { id: 'farm_spirit', name: '灵泉果林', unlockLevel: 5, duration: 16, expWaves: 3.4, goldWaves: 0, stoneMin: 0, stoneMax: 0 },
    ],
  },

  fishing: {
    id: 'fishing',
    name: '海湾钓鱼',
    icon: '🎣',
    primaryOutputLabel: '金币 (Gold)',
    desc: '自动垂钓并将渔获即时变现，每周期直接提供随最高关缩放的金币收入。',
    upgradeBaseCost: 45,
    upgradeCostGrowth: 1.30,
    maxLevel: 50,
    speedPerLevel: 0.08,
    doubleChancePerLevel: 0.025,
    auraStat: 'critRate',
    auraLabel: '全队暴击率',
    auraPerLevel: 0.0015,
    tasks: [
      { id: 'fish_stream', name: '溪流浅滩', unlockLevel: 1, duration: 7, expWaves: 0, goldWaves: 1.05, stoneMin: 0, stoneMax: 0 },
      { id: 'fish_reef', name: '深海暗礁', unlockLevel: 3, duration: 12, expWaves: 0, goldWaves: 2.3, stoneMin: 0, stoneMax: 0 },
      { id: 'fish_current', name: '黄金洋流', unlockLevel: 6, duration: 18, expWaves: 0, goldWaves: 4.1, stoneMin: 0, stoneMax: 0 },
    ],
  },

  ranching: {
    id: 'ranching',
    name: '牧场养殖',
    icon: '🐑',
    primaryOutputLabel: '金币 + 经验双产',
    desc: '牧场畜养兼顾口粮补给与贸易收益，每周期同时产出金币与全队经验值。',
    upgradeBaseCost: 45,
    upgradeCostGrowth: 1.30,
    maxLevel: 50,
    speedPerLevel: 0.08,
    doubleChancePerLevel: 0.025,
    auraStat: 'def',
    auraLabel: '全队防御',
    auraPerLevel: 0.008,
    tasks: [
      { id: 'ranch_sheep', name: '绒毛羊群', unlockLevel: 1, duration: 8, expWaves: 0.6, goldWaves: 0.65, stoneMin: 0, stoneMax: 0 },
      { id: 'ranch_boar', name: '铁甲巨猪', unlockLevel: 3, duration: 13, expWaves: 1.25, goldWaves: 1.35, stoneMin: 0, stoneMax: 0 },
      { id: 'ranch_drake', name: '龙裔牧场', unlockLevel: 6, duration: 18, expWaves: 2.2, goldWaves: 2.35, stoneMin: 0, stoneMax: 0 },
    ],
  },

  mining: {
    id: 'mining',
    name: '矿坑挖矿',
    icon: '⛏️',
    primaryOutputLabel: '强化石',
    desc: '深入矿脉开采高纯度强化石，稳定供应装备 +1~+20 强化消耗。',
    upgradeBaseCost: 50,
    upgradeCostGrowth: 1.30,
    maxLevel: 50,
    speedPerLevel: 0.08,
    doubleChancePerLevel: 0.025,
    auraStat: 'atk',
    auraLabel: '全队攻击',
    auraPerLevel: 0.008,
    tasks: [
      { id: 'mine_iron', name: '浅层矿脉', unlockLevel: 1, duration: 8, expWaves: 0, goldWaves: 0, stoneMin: 1, stoneMax: 2 },
      { id: 'mine_mithril', name: '深层铁矿', unlockLevel: 3, duration: 13, expWaves: 0, goldWaves: 0, stoneMin: 2, stoneMax: 4 },
      { id: 'mine_crystal', name: '晶核深井', unlockLevel: 6, duration: 18, expWaves: 0, goldWaves: 0, stoneMin: 4, stoneMax: 7 },
    ],
  },
};

export const LIFE_ACTIVITY_LIST = Object.values(LIFE_ACTIVITIES);

export function calcLifeUpgradeCost(activityCfg, currentLevel) {
  return Math.floor(
    activityCfg.upgradeBaseCost * Math.pow(activityCfg.upgradeCostGrowth, Math.max(0, currentLevel - 1))
  );
}
