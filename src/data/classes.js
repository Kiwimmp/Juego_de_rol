/**
 * ============================================================================
 * V8.0 固定角色职业映射、九宫格站位（最多上场 6 人）、六维自由属性点与小队羁绊
 * ----------------------------------------------------------------------------
 * - 角色系统已重构为 12 名固定角色（配置源：src/data/characters.js）；
 * - 九宫格站位 (0..8)：最多同时上阵 6 人，正中心格位 (index = 4) 严格无任何加成与削弱；
 * - 技能树点数采用 V8.0 独立公式：Lv.10 解锁 5 点，每 +2 级 +1 点，上限 30 点。
 * ============================================================================
 */

import { CHARACTERS, CHARACTER_LIST } from './characters.js';

export const GRID_SIZE = 9;
export const MAX_PARTY_DEPLOY = 6;
/** @deprecated V8.0 已改为固定角色系统，仅保留导出以兼容历史脚本 */
export const SPECIALIZATION_UNLOCK_LEVEL = 20;
export const MAX_EQUIPPED_ACTIVES = 4;
/** V8.0 移除自由被动槽，每角色固定 1 个核心被动始终生效 */
export const MAX_EQUIPPED_PASSIVES = 0;
export const MAX_EQUIPPED_ULTIMATES = 1;

/**
 * 3×3 九宫格站位定义（按 行=上/中/下，列=前/中/后 排布）
 */
export const FORMATION_SLOTS = [
  {
    index: 0,
    row: 'front',
    col: 0,
    lane: 0,
    label: '前排·上',
    buffDesc: '防御 +20% / 生命 +10% · 伤害 -12%',
    threatMul: 1.75,
    dmgTakenMul: 0.94,
    dmgDealtMul: 0.88,
    modifiers: [
      { stat: 'def', mode: 'pct', value: 0.2 },
      { stat: 'maxHp', mode: 'pct', value: 0.1 },
    ],
  },
  {
    index: 1,
    row: 'front',
    col: 0,
    lane: 1,
    label: '前排·中(锋矢)',
    buffDesc: '防御 +28% / 承伤 -10% · 伤害 -15%',
    threatMul: 2.0,
    dmgTakenMul: 0.9,
    dmgDealtMul: 0.85,
    modifiers: [{ stat: 'def', mode: 'pct', value: 0.28 }],
  },
  {
    index: 2,
    row: 'front',
    col: 0,
    lane: 2,
    label: '前排·下',
    buffDesc: '防御 +20% / 生命 +10% · 伤害 -12%',
    threatMul: 1.75,
    dmgTakenMul: 0.94,
    dmgDealtMul: 0.88,
    modifiers: [
      { stat: 'def', mode: 'pct', value: 0.2 },
      { stat: 'maxHp', mode: 'pct', value: 0.1 },
    ],
  },
  {
    index: 3,
    row: 'mid',
    col: 1,
    lane: 0,
    label: '中排·上(侧翼)',
    buffDesc: '冷却缩减 +10% / 暴击 +5% · 防御 -12%',
    threatMul: 1.05,
    dmgTakenMul: 1.0,
    dmgDealtMul: 1.0,
    modifiers: [
      { stat: 'cdr', mode: 'flat', value: 0.1 },
      { stat: 'critRate', mode: 'flat', value: 0.05 },
      { stat: 'def', mode: 'pct', value: -0.12 },
    ],
  },
  {
    index: 4,
    row: 'mid',
    col: 1,
    lane: 1,
    label: '中心位(标准)',
    buffDesc: '无加成 · 无削弱（纯标准面板）',
    threatMul: 1.0,
    dmgTakenMul: 1.0,
    dmgDealtMul: 1.0,
    modifiers: [],
  },
  {
    index: 5,
    row: 'mid',
    col: 1,
    lane: 2,
    label: '中排·下(策应)',
    buffDesc: '治疗 +14% / 回血 +15% · 伤害 -8%',
    threatMul: 0.95,
    dmgTakenMul: 1.0,
    dmgDealtMul: 0.92,
    modifiers: [
      { stat: 'healPower', mode: 'flat', value: 0.14 },
      { stat: 'hpRegen', mode: 'pct', value: 0.15 },
    ],
  },
  {
    index: 6,
    row: 'back',
    col: 2,
    lane: 0,
    label: '后排·上(高地)',
    buffDesc: '伤害 +15% / 爆伤 +15% · 生命 -15% / 防御 -15%',
    threatMul: 0.5,
    dmgTakenMul: 1.05,
    dmgDealtMul: 1.15,
    modifiers: [
      { stat: 'critDmg', mode: 'flat', value: 0.15 },
      { stat: 'maxHp', mode: 'pct', value: -0.15 },
      { stat: 'def', mode: 'pct', value: -0.15 },
    ],
  },
  {
    index: 7,
    row: 'back',
    col: 2,
    lane: 1,
    label: '后排·中(中枢)',
    buffDesc: '伤害 +10% / 治疗 +10% · 生命 -12% / 承伤 +8%',
    threatMul: 0.45,
    dmgTakenMul: 1.08,
    dmgDealtMul: 1.1,
    modifiers: [
      { stat: 'healPower', mode: 'flat', value: 0.1 },
      { stat: 'maxHp', mode: 'pct', value: -0.12 },
    ],
  },
  {
    index: 8,
    row: 'back',
    col: 2,
    lane: 2,
    label: '后排·下(法阵)',
    buffDesc: '伤害 +15% / 冷却缩减 +16% · 生命 -15% / 防御 -15%',
    threatMul: 0.5,
    dmgTakenMul: 1.05,
    dmgDealtMul: 1.15,
    modifiers: [
      { stat: 'cdr', mode: 'flat', value: 0.08 },
      { stat: 'cdr', mode: 'flat', value: 0.08 },
      { stat: 'maxHp', mode: 'pct', value: -0.15 },
      { stat: 'def', mode: 'pct', value: -0.15 },
    ],
  },
];

/**
 * 六维自由属性点分配维度：
 * 力量=物攻 / 体质=生命 / 坚韧=双抗 / 敏捷=暴击冷却 / 感知=爆伤穿甲 / 精神=法伤治疗
 */
export const ATTRIBUTE_ALLOCATIONS = [
  {
    id: 'str',
    name: '力量',
    icon: 'crossed_swords',
    axis: '物攻',
    desc: '每点：物攻 +2.2，物攻加成 +1.1%',
    effects: [
      { stat: 'atk', mode: 'flat', value: 2.2 },
      { stat: 'atk', mode: 'pct', value: 0.011 },
    ],
  },
  {
    id: 'vit',
    name: '体质',
    icon: 'heart',
    axis: '生命',
    desc: '每点：生命 +20，生命加成 +1.2%，回血 +0.3/s',
    effects: [
      { stat: 'maxHp', mode: 'flat', value: 20 },
      { stat: 'maxHp', mode: 'pct', value: 0.012 },
      { stat: 'hpRegen', mode: 'flat', value: 0.3 },
    ],
  },
  {
    id: 'end',
    name: '坚韧',
    icon: 'shield',
    axis: '双抗',
    desc: '每点：物抗 +1.8 / 魔抗 +1.4，双抗加成 +1%，固定减伤 +0.16%',
    effects: [
      { stat: 'def', mode: 'flat', value: 1.8 },
      { stat: 'def', mode: 'pct', value: 0.011 },
      { stat: 'magicDef', mode: 'flat', value: 1.4 },
      { stat: 'magicDef', mode: 'pct', value: 0.01 },
      { stat: 'dmgReduction', mode: 'flat', value: 0.0016 },
    ],
  },
  {
    id: 'agi',
    name: '敏捷',
    icon: 'tornado',
    axis: '暴击冷却',
    desc: '每点：暴击率 +0.35%，冷却缩减 +0.2%，生命偷取 +0.05%',
    effects: [
      { stat: 'critRate', mode: 'flat', value: 0.0035 },
      { stat: 'cdr', mode: 'flat', value: 0.002 },
      { stat: 'lifesteal', mode: 'flat', value: 0.0005 },
    ],
  },
  {
    id: 'per',
    name: '感知',
    icon: 'bullseye',
    axis: '爆伤穿甲',
    desc: '每点：暴击伤害 +0.65%，穿甲 +0.25%',
    effects: [
      { stat: 'critDmg', mode: 'flat', value: 0.0065 },
      { stat: 'armorPen', mode: 'flat', value: 0.0025 },
    ],
  },
  {
    id: 'spi',
    name: '精神',
    icon: 'arcane',
    axis: '法伤治疗',
    desc: '每点：法伤 +2.0 / +1%，治疗 +1.1%，冷却缩减 +0.3%，回血 +0.35/s',
    effects: [
      { stat: 'magicAtk', mode: 'flat', value: 2.0 },
      { stat: 'magicAtk', mode: 'pct', value: 0.01 },
      { stat: 'healPower', mode: 'flat', value: 0.011 },
      { stat: 'cdr', mode: 'flat', value: 0.003 },
      { stat: 'hpRegen', mode: 'flat', value: 0.35 },
    ],
  },
];

/** 生成一份全 0 的属性分配表（随 ATTRIBUTE_ALLOCATIONS 自动扩展） */
export function createEmptyStatAlloc() {
  return Object.fromEntries(ATTRIBUTE_ALLOCATIONS.map((a) => [a.id, 0]));
}

/** 旧八维（含 dex/wil）迁移到六维：灵巧→敏捷，意志→精神 */
export function migrateStatAlloc(alloc) {
  const out = { ...createEmptyStatAlloc(), ...(alloc || {}) };
  if (out.dex) {
    out.agi = (out.agi || 0) + out.dex;
    delete out.dex;
  }
  if (out.wil) {
    out.spi = (out.spi || 0) + out.wil;
    delete out.wil;
  }
  for (const key of Object.keys(out)) {
    if (!(key in createEmptyStatAlloc())) delete out[key];
  }
  return out;
}

/**
 * 各角色推荐加点优先级（从主到次），用于「一键推荐分配」
 */
export const CLASS_STAT_PRIORITY = Object.fromEntries(
  CHARACTER_LIST.map((ch) => [ch.id, ch.statPriority])
);

/**
 * 角色总属性点公式：每升 1 级 +2 点，每逢 10 级额外多 +5 点
 */
export function calcTotalStatPoints(level) {
  const lv = Math.max(1, Math.floor(level));
  return (lv - 1) * 2 + Math.floor(lv / 10) * 5;
}

/**
 * V8.0 角色技能树总点数公式：
 * - Lv.10 解锁技能树并获得 5 点；
 * - 之后每提升 2 级获得 1 点；
 * - 上限 30 点（Lv.60 满点，角色等级仍无上限）。
 */
export function calcTotalTalentPoints(level) {
  const lv = Math.max(1, Math.floor(level));
  if (lv < 10) return 0;
  return Math.min(30, 5 + Math.floor((lv - 10) / 2));
}

/**
 * V8.0 固定角色职业配置映射（直接由 src/data/characters.js 驱动，保持 CLASSES[classId] 统一访问接口）
 */
export const CLASSES = Object.fromEntries(
  CHARACTER_LIST.map((ch) => [
    ch.id,
    {
      id: ch.id,
      characterId: ch.id,
      name: ch.name,
      role: ch.role,
      roleGroup: ch.roleGroup,
      subRole: ch.subRole,
      roleLabel: ch.roleLabel,
      damageType: ch.damageType,
      isFixedCharacter: true,
      isSpecialization: true,
      preferredRow: ch.preferredRow,
      threatWeight: ch.threatWeight,
      desc: ch.description,
      specFocus: ch.mechanicSummary,
      base: ch.baseStats,
      baseStats: ch.baseStats,
      perLevel: ch.growth,
      growth: ch.growth,
      specBonuses: [],
      statPriority: ch.statPriority,
      statWeights: ch.statWeights,
      resourceConfig: ch.resourceConfig,
      visual: ch.visual,
    },
  ])
);

export const CLASS_LIST = Object.values(CLASSES);
/** @deprecated V8.0 已改为固定角色，保留导出以兼容历史脚本 */
export const SPECIALIZATION_LIST = CLASS_LIST;

/**
 * 小队羁绊（适配九宫格与最多 6 人上阵，基于角色 role / roleGroup 判定）
 */
export const PARTY_SYNERGIES = [
  {
    id: 'holy_trinity',
    name: '经典铁三角',
    desc: '出战含【坦克 + 输出 + 治疗】：全队双攻 +12%，最大生命 +12%',
    check: (members) => {
      const groups = new Set(members.map((m) => CLASSES[m.classId]?.roleGroup));
      return groups.has('tank') && groups.has('dps') && groups.has('healer');
    },
    modifiers: [
      { stat: 'atk', mode: 'pct', value: 0.12 },
      { stat: 'magicAtk', mode: 'pct', value: 0.12 },
      { stat: 'maxHp', mode: 'pct', value: 0.12 },
    ],
  },
  {
    id: 'front_phalanx',
    name: '前排坚阵',
    desc: '九宫格前排驻守 ≥ 2 人：全队双抗 +14%，最大生命 +8%',
    check: (members, slotMap) => [0, 1, 2].filter((i) => Boolean(slotMap[i])).length >= 2,
    modifiers: [
      { stat: 'def', mode: 'pct', value: 0.14 },
      { stat: 'magicDef', mode: 'pct', value: 0.14 },
      { stat: 'maxHp', mode: 'pct', value: 0.08 },
    ],
  },
  {
    id: 'diverse_squad',
    name: '多元战团',
    desc: '出战包含 ≥ 4 种不同职业角色：全队金币 +15%，经验 +15%',
    check: (members) => new Set(members.map((m) => m.characterId || m.classId)).size >= 4,
    modifiers: [
      { stat: 'goldBonus', mode: 'flat', value: 0.15 },
      { stat: 'expBonus', mode: 'flat', value: 0.15 },
    ],
  },
  {
    id: 'all_out_offense',
    name: '狂怒锋刃',
    desc: '出战输出定位（物理/法术）≥ 3 人：全队爆伤 +10%，暴击率 +6%',
    check: (members) => members.filter((m) => CLASSES[m.classId]?.roleGroup === 'dps').length >= 3,
    modifiers: [
      { stat: 'critDmg', mode: 'flat', value: 0.1 },
      { stat: 'critRate', mode: 'flat', value: 0.06 },
    ],
  },
  {
    id: 'dual_offense',
    name: '魔武双修',
    desc: '同时上阵【物理输出】与【魔法输出】：全队物攻 +8%，法伤 +8%',
    check: (members) => {
      const roles = new Set(members.map((m) => CLASSES[m.classId]?.role));
      return roles.has('physical_dps') && roles.has('magic_dps');
    },
    modifiers: [
      { stat: 'atk', mode: 'pct', value: 0.08 },
      { stat: 'magicAtk', mode: 'pct', value: 0.08 },
    ],
  },
  {
    id: 'harmony_support',
    name: '双辅永动',
    desc: '同时上阵【治疗】与【辅助】：全队每秒回血 +20%，双攻 +8%',
    check: (members) => {
      const groups = new Set(members.map((m) => CLASSES[m.classId]?.roleGroup));
      return groups.has('healer') && groups.has('support');
    },
    modifiers: [
      { stat: 'hpRegen', mode: 'pct', value: 0.2 },
      { stat: 'atk', mode: 'pct', value: 0.08 },
      { stat: 'magicAtk', mode: 'pct', value: 0.08 },
    ],
  },
  {
    id: 'full_six_banner',
    name: '六人满编战旗',
    desc: '九宫格出战满 6 人：全队双攻 +8%，双抗 +8%',
    check: (members) => members.length >= MAX_PARTY_DEPLOY,
    modifiers: [
      { stat: 'atk', mode: 'pct', value: 0.08 },
      { stat: 'magicAtk', mode: 'pct', value: 0.08 },
      { stat: 'def', mode: 'pct', value: 0.08 },
      { stat: 'magicDef', mode: 'pct', value: 0.08 },
    ],
  },
];

export const RECRUIT_CONFIG = Object.freeze({
  MAX_ROSTER_SIZE: CHARACTER_LIST.length,
  BASE_COST: 120,
  COST_GROWTH: 1.75,
  BENCH_EXP_RATIO: 0.3,
});
