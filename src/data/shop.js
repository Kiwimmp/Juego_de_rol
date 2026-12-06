/**
 * ============================================================================
 * 商店系统配置表：养成资源置换 + 金币百货购买 + 经验秘药/神秘装备箱
 * ============================================================================
 */

/**
 * 养成资源置换配方（跨产线互换，避免单一材料卡脖子）
 */
export const SHOP_EXCHANGES = [
  {
    id: 'ex_wheat_to_leather',
    name: '饲料换兽皮',
    desc: '用农田小麦向牧商换取坚韧兽皮',
    give: { wheat: 8 },
    receive: { leather: 4 },
  },
  {
    id: 'ex_fish_to_iron',
    name: '渔获换精铁',
    desc: '用银鳞河鱼向矿工换取精铁矿石',
    give: { fish: 8 },
    receive: { iron_ore: 5 },
  },
  {
    id: 'ex_wool_to_herb',
    name: '羊毛换草药',
    desc: '用柔韧羊毛换取月光草药',
    give: { wool: 6 },
    receive: { herb: 3 },
  },
  {
    id: 'ex_iron_to_stone',
    name: '精铁炼强化石',
    desc: '提炼精铁矿石换取强化石',
    give: { iron_ore: 8 },
    receive: { enhance_stone: 3 },
  },
  {
    id: 'ex_iron_to_mithril',
    name: '精铁换秘银',
    desc: '用大量精铁向商队兑换秘银矿石',
    give: { iron_ore: 12 },
    receive: { mithril_ore: 3 },
  },
  {
    id: 'ex_leather_to_hide',
    name: '兽皮换重甲硬皮',
    desc: '压制坚韧兽皮兑换高阶重甲硬皮',
    give: { leather: 10 },
    receive: { thick_hide: 3 },
  },
  {
    id: 'ex_pearl_to_crystal',
    name: '珍珠换精炼晶石',
    desc: '用辉光珍珠向炼金师兑换精炼晶石',
    give: { pearl: 3 },
    receive: { refine_crystal: 2 },
  },
  {
    id: 'ex_deepfish_to_core',
    name: '深海渔获换晶核',
    desc: '用深海蓝鳍向深海商人兑换深海晶核',
    give: { deep_fish: 6 },
    receive: { abyss_core: 1 },
  },
  {
    id: 'ex_fruit_to_exp',
    name: '灵果草药炼制经验秘药',
    desc: '立即为全队注入大量经验（随当前最高关自动缩放）',
    give: { spirit_fruit: 2, herb: 4 },
    specialReward: { type: 'party_exp', wavesWorth: 18 },
  },
];

/**
 * 金币百货商品（锻造/商店独立原料采购 + 强化石 + 经验秘药 + 神秘装备盲盒）
 */
export const SHOP_GOLD_GOODS = [
  {
    id: 'buy_enhance_pack',
    name: '强化石补给包 (×5)',
    desc: '直接购买 5 颗强化石用于装备强化',
    baseGold: 90,
    stageScale: 1.12,
    reward: { type: 'material', materialId: 'enhance_stone', qty: 5 },
  },
  {
    id: 'buy_iron_pack',
    name: '精铁矿石箱 (×12)',
    desc: '采购武器/戒指锻造基础矿石',
    baseGold: 75,
    stageScale: 1.12,
    reward: { type: 'material', materialId: 'iron_ore', qty: 12 },
  },
  {
    id: 'buy_leather_pack',
    name: '坚韧兽皮捆 (×10)',
    desc: '采购护甲/头盔锻造基础皮料',
    baseGold: 75,
    stageScale: 1.12,
    reward: { type: 'material', materialId: 'leather', qty: 10 },
  },
  {
    id: 'buy_herb_pack',
    name: '月光草药箱 (×8)',
    desc: '采购护符锻造与炼药所需草药',
    baseGold: 80,
    stageScale: 1.12,
    reward: { type: 'material', materialId: 'herb', qty: 8 },
  },
  {
    id: 'buy_trade_crate',
    name: '商贸特产补给箱',
    desc: '随机获得一批商贸/高阶锻造原料（小麦/鱼/羊毛/珍珠/秘银/硬皮）',
    baseGold: 130,
    stageScale: 1.12,
    reward: { type: 'trade_crate' },
  },
  {
    id: 'buy_crystal',
    name: '精炼晶石 (×2)',
    desc: '史诗/传说锻造必备稀有晶石',
    baseGold: 220,
    stageScale: 1.13,
    reward: { type: 'material', materialId: 'refine_crystal', qty: 2 },
  },
  {
    id: 'buy_abyss_core',
    name: '深海晶核 (×1)',
    desc: '传说秘铸核心素材',
    baseGold: 320,
    stageScale: 1.13,
    reward: { type: 'material', materialId: 'abyss_core', qty: 1 },
  },
  {
    id: 'buy_exp_potion',
    name: '全队战斗经验秘药',
    desc: '立即为全队发放相当于当前最高关 15 波巡逻队的经验',
    baseGold: 160,
    stageScale: 1.14,
    reward: { type: 'party_exp', wavesWorth: 15 },
  },
  {
    id: 'buy_mystery_box',
    name: '神秘装备盲盒',
    desc: '按当前最高关装等随机开出 1 件【精良~传说】品质装备',
    baseGold: 260,
    stageScale: 1.14,
    reward: { type: 'mystery_gear', minRarityIndex: 2 },
  },
];

export function calcShopGoodPrice(good, maxUnlockedStage) {
  const s = Math.max(1, maxUnlockedStage || 1);
  return Math.floor(good.baseGold * Math.pow(good.stageScale, s - 1));
}

export function calcMaterialSellPrice(materialCfg, maxUnlockedStage) {
  // 材料售价随最高关温和成长，保持中后期生活产出变现依然有体感
  const s = Math.max(1, maxUnlockedStage || 1);
  return Math.max(1, Math.round(materialCfg.sellPrice * Math.pow(1.09, s - 1)));
}
