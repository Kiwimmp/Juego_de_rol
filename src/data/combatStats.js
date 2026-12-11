/**
 * ============================================================================
 * 放置 RPG V8.0 —— 统一战斗属性注册表 (COMBAT_STATS_REGISTRY)
 * ----------------------------------------------------------------------------
 * - 统一注册基础战斗属性与 14 项 V8.0 新增扩展战斗属性；
 * - 所有扩展战斗属性默认值为 0，支持由角色模板、核心被动、技能树与战斗临时状态提供；
 * - 本版本【不】将 14 项扩展属性加入装备随机词条池，仅为 V9.0 装备词条重构预留统一 ID 与汇总接口；
 * - StatSystem 直接读取本注册表做初始化、汇总与边界钳制，禁止为单条属性重复编写独立分支。
 * ============================================================================
 */

import { clamp } from '../core/NumberUtils.js';
import { BALANCE_CONSTANTS } from './formulas.js';

function reg(id, cfg) {
  return Object.freeze({
    id,
    name: cfg.name,
    shortName: cfg.shortName || cfg.name,
    defaultValue: cfg.defaultValue ?? 0,
    valueType: cfg.valueType || 'percent', // 'integer' | 'percent' | 'multiplier' | 'flat'
    min: cfg.min ?? 0,
    max: cfg.max ?? Infinity,
    stackMode: cfg.stackMode || 'additive', // 'additive' | 'multiplicative'
    displayFormat: cfg.displayFormat || 'pct', // 'int' | 'pct' | 'pct1' | 'mult2' | 'float1'
    category: cfg.category || 'status', // 'offense' | 'defense' | 'sustain' | 'status' | 'control' | 'buff_debuff' | 'economy'
    isExtended: Boolean(cfg.isExtended),
    desc: cfg.desc || '',
  });
}

export const COMBAT_STATS_REGISTRY = Object.freeze({
  // ==================== 基础核心属性 ====================
  maxHp: reg('maxHp', {
    name: '最大生命',
    shortName: '生命',
    defaultValue: 1,
    valueType: 'integer',
    min: 1,
    max: Infinity,
    displayFormat: 'int',
    category: 'defense',
  }),
  atk: reg('atk', {
    name: '物理攻击',
    shortName: '物攻',
    defaultValue: 1,
    valueType: 'integer',
    min: 1,
    max: Infinity,
    displayFormat: 'int',
    category: 'offense',
  }),
  magicAtk: reg('magicAtk', {
    name: '魔法攻击',
    shortName: '法伤',
    defaultValue: 1,
    valueType: 'integer',
    min: 1,
    max: Infinity,
    displayFormat: 'int',
    category: 'offense',
  }),
  def: reg('def', {
    name: '物理防御',
    shortName: '物抗',
    defaultValue: 1,
    valueType: 'integer',
    min: 1,
    max: Infinity,
    displayFormat: 'int',
    category: 'defense',
  }),
  magicDef: reg('magicDef', {
    name: '魔法防御',
    shortName: '魔抗',
    defaultValue: 1,
    valueType: 'integer',
    min: 1,
    max: Infinity,
    displayFormat: 'int',
    category: 'defense',
  }),
  critRate: reg('critRate', {
    name: '暴击率',
    shortName: '暴击',
    defaultValue: 0.05,
    valueType: 'percent',
    min: 0,
    max: BALANCE_CONSTANTS.MAX_CRIT_RATE,
    displayFormat: 'pct1',
    category: 'offense',
  }),
  critDmg: reg('critDmg', {
    name: '暴击伤害',
    shortName: '暴伤',
    defaultValue: 1.5,
    valueType: 'multiplier',
    min: 1.1,
    max: 5.0,
    displayFormat: 'pct',
    category: 'offense',
  }),
  armorPen: reg('armorPen', {
    name: '护甲穿透',
    shortName: '穿透',
    defaultValue: 0,
    valueType: 'percent',
    min: 0,
    max: 0.85,
    displayFormat: 'pct1',
    category: 'offense',
  }),
  lifesteal: reg('lifesteal', {
    name: '吸血',
    shortName: '吸血',
    defaultValue: 0,
    valueType: 'percent',
    min: 0,
    max: BALANCE_CONSTANTS.MAX_LIFESTEAL,
    displayFormat: 'pct1',
    category: 'sustain',
  }),
  dmgReduction: reg('dmgReduction', {
    name: '伤害减免',
    shortName: '减伤',
    defaultValue: 0,
    valueType: 'percent',
    min: 0,
    max: BALANCE_CONSTANTS.MAX_DMG_REDUCTION,
    displayFormat: 'pct1',
    category: 'defense',
  }),
  cdr: reg('cdr', {
    name: '冷却缩减',
    shortName: '冷却',
    defaultValue: 0,
    valueType: 'percent',
    min: 0,
    max: BALANCE_CONSTANTS.MAX_CDR,
    displayFormat: 'pct1',
    category: 'offense',
  }),
  hpRegen: reg('hpRegen', {
    name: '生命回复',
    shortName: '回血',
    defaultValue: 0,
    valueType: 'flat',
    min: 0,
    max: Infinity,
    displayFormat: 'float1',
    category: 'sustain',
  }),
  healPower: reg('healPower', {
    name: '治疗强度',
    shortName: '治疗',
    defaultValue: 0,
    valueType: 'percent',
    min: 0,
    max: 3.0,
    displayFormat: 'pct1',
    category: 'sustain',
  }),
  goldBonus: reg('goldBonus', {
    name: '金币加成',
    shortName: '金币',
    defaultValue: 0,
    valueType: 'percent',
    min: 0,
    max: 5.0,
    displayFormat: 'pct',
    category: 'economy',
  }),
  expBonus: reg('expBonus', {
    name: '经验加成',
    shortName: '经验',
    defaultValue: 0,
    valueType: 'percent',
    min: 0,
    max: 5.0,
    displayFormat: 'pct',
    category: 'economy',
  }),

  // ==================== V8.0 新增 14 项扩展战斗属性（默认均为 0） ====================
  effectHit: reg('effectHit', {
    name: '效果命中',
    shortName: '效命',
    defaultValue: 0,
    valueType: 'percent',
    min: 0,
    max: 1.5,
    displayFormat: 'pct1',
    category: 'status',
    isExtended: true,
    desc: '提高对敌方施加异常状态与减益的最终命中率',
  }),
  effectResist: reg('effectResist', {
    name: '效果抵抗',
    shortName: '效抗',
    defaultValue: 0,
    valueType: 'percent',
    min: 0,
    max: 0.85,
    displayFormat: 'pct1',
    category: 'status',
    isExtended: true,
    desc: '降低受到敌方异常状态、控制与减益的命中率',
  }),
  controlPower: reg('controlPower', {
    name: '控制强度',
    shortName: '控强',
    defaultValue: 0,
    valueType: 'percent',
    min: 0,
    max: 1.5,
    displayFormat: 'pct1',
    category: 'control',
    isExtended: true,
    desc: '额外提高冻结、眩晕、麻痹、沉默、缴械等控制类状态的施加概率',
  }),
  controlResist: reg('controlResist', {
    name: '控制抗性',
    shortName: '控抗',
    defaultValue: 0,
    valueType: 'percent',
    min: 0,
    max: 0.85,
    displayFormat: 'pct1',
    category: 'control',
    isExtended: true,
    desc: '额外降低受到硬控制与软控制状态的命中概率',
  }),
  controlDurationBonus: reg('controlDurationBonus', {
    name: '控制时间加成',
    shortName: '控时+',
    defaultValue: 0,
    valueType: 'percent',
    min: 0,
    max: 1.0,
    displayFormat: 'pct1',
    category: 'control',
    isExtended: true,
    desc: '延长施加控制状态的持续时间（按离散整数回合阈值规则结算）',
  }),
  controlDurationReduction: reg('controlDurationReduction', {
    name: '控制时间减免',
    shortName: '控时-',
    defaultValue: 0,
    valueType: 'percent',
    min: 0,
    max: 0.75,
    displayFormat: 'pct1',
    category: 'control',
    isExtended: true,
    desc: '缩短自身承受控制状态的持续时间',
  }),
  dotDamageBonus: reg('dotDamageBonus', {
    name: '持续伤害加成',
    shortName: 'DoT+',
    defaultValue: 0,
    valueType: 'percent',
    min: 0,
    max: 2.0,
    displayFormat: 'pct1',
    category: 'status',
    isExtended: true,
    desc: '提高自身施加的灼烧、中毒、流血等持续伤害的结算威力',
  }),
  dotDamageReduction: reg('dotDamageReduction', {
    name: '持续伤害减免',
    shortName: 'DoT-',
    defaultValue: 0,
    valueType: 'percent',
    min: 0,
    max: 0.75,
    displayFormat: 'pct1',
    category: 'status',
    isExtended: true,
    desc: '降低自身承受的持续伤害结算威力',
  }),
  debuffPower: reg('debuffPower', {
    name: '减益强度',
    shortName: '减益+',
    defaultValue: 0,
    valueType: 'percent',
    min: 0,
    max: 1.0,
    displayFormat: 'pct1',
    category: 'buff_debuff',
    isExtended: true,
    desc: '放大施加的减攻、减防、易伤、重伤等属性削弱幅度',
  }),
  debuffResist: reg('debuffResist', {
    name: '减益抗性',
    shortName: '减益-',
    defaultValue: 0,
    valueType: 'percent',
    min: 0,
    max: 0.75,
    displayFormat: 'pct1',
    category: 'buff_debuff',
    isExtended: true,
    desc: '削弱敌方施加在自身上的属性削弱幅度',
  }),
  buffPower: reg('buffPower', {
    name: '增益强度',
    shortName: '增益+',
    defaultValue: 0,
    valueType: 'percent',
    min: 0,
    max: 1.0,
    displayFormat: 'pct1',
    category: 'buff_debuff',
    isExtended: true,
    desc: '放大施加给己方的攻击/防御/暴击/减伤等属性增益幅度',
  }),
  buffDurationBonus: reg('buffDurationBonus', {
    name: '增益时间加成',
    shortName: '增时+',
    defaultValue: 0,
    valueType: 'percent',
    min: 0,
    max: 1.0,
    displayFormat: 'pct1',
    category: 'buff_debuff',
    isExtended: true,
    desc: '按离散回合阈值延长施加给己方的增益持续回合',
  }),
  shieldPower: reg('shieldPower', {
    name: '护盾强度',
    shortName: '护盾+',
    defaultValue: 0,
    valueType: 'percent',
    min: 0,
    max: 1.5,
    displayFormat: 'pct1',
    category: 'sustain',
    isExtended: true,
    desc: '提高自身提供的护盾吸收量',
  }),
  hotPower: reg('hotPower', {
    name: '持续治疗加成',
    shortName: 'HoT+',
    defaultValue: 0,
    valueType: 'percent',
    min: 0,
    max: 1.5,
    displayFormat: 'pct1',
    category: 'sustain',
    isExtended: true,
    desc: '提高自身施加的持续治疗（HoT）每跳恢复量与提前绽放结算量',
  }),
});

export const COMBAT_STAT_LIST = Object.freeze(Object.values(COMBAT_STATS_REGISTRY));
export const EXTENDED_COMBAT_STAT_IDS = Object.freeze(
  COMBAT_STAT_LIST.filter((s) => s.isExtended).map((s) => s.id)
);

export function getCombatStatConfig(statId) {
  return COMBAT_STATS_REGISTRY[statId] || null;
}

export function createDefaultExtendedStats() {
  const out = {};
  for (const id of EXTENDED_COMBAT_STAT_IDS) {
    out[id] = COMBAT_STATS_REGISTRY[id].defaultValue;
  }
  return out;
}

export function clampCombatStat(statId, rawValue) {
  const cfg = COMBAT_STATS_REGISTRY[statId];
  const val = Number.isFinite(rawValue) ? rawValue : (cfg?.defaultValue ?? 0);
  if (!cfg) return val;
  if (cfg.valueType === 'integer') {
    return Math.max(cfg.min, Math.round(val));
  }
  return clamp(val, cfg.min, cfg.max);
}

export function formatCombatStatValue(statId, value) {
  const cfg = COMBAT_STATS_REGISTRY[statId];
  const v = Number.isFinite(value) ? value : 0;
  if (!cfg) return String(v);
  switch (cfg.displayFormat) {
    case 'int':
      return String(Math.round(v));
    case 'pct':
      return `${Math.round(v * 100)}%`;
    case 'pct1':
      return `${(v * 100).toFixed(1)}%`;
    case 'mult2':
      return `${v.toFixed(2)}x`;
    case 'float1':
      return v.toFixed(1);
    default:
      return String(v);
  }
}
