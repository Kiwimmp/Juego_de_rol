/**
 * ============================================================================
 * 放置 RPG V8.0 —— 12 固定角色完整技能配置表
 * ----------------------------------------------------------------------------
 * - 12 个固定职业核心被动（始终生效，不占装配槽）
 * - 72 个角色专属普通主动技能（每角色 6 个，Lv.1/1/10/20/30/40 解锁，最多装配 4 个）
 * - 24 个角色专属终极技能（每角色 2 个，Lv.15/40 解锁，最多装配 1 个，消耗 100 EP）
 * - 冷却统一以角色行动回合 (cooldownTurns) 为单位，不重复换算；
 * - 技能等级 (Lv.1~10) 与技能树 (talentRanks) 完全解耦：
 *   基础成长 = base * (1 + 0.06 * (skillLevel - 1))，仅作用于伤害/治疗/护盾/持续治疗倍率。
 * ============================================================================
 */

import { CHARACTERS } from './characters.js';
import { EP_CONSTANTS } from './formulas.js';

function passive(characterId, id, name, cfg) {
  return Object.freeze({
    id,
    characterId,
    classId: characterId,
    name,
    type: 'passive',
    unlockLevel: 1,
    scope: 'self',
    triggerEvent: cfg.triggerEvent || 'OnActionStart',
    passiveKind: cfg.passiveKind,
    params: cfg.params || {},
    modifiers: cfg.modifiers || [],
    desc: cfg.desc,
  });
}

function active(characterId, id, name, unlockLevel, cfg) {
  const ch = CHARACTERS[characterId];
  const cdTurns = cfg.cooldownTurns ?? 2;
  return Object.freeze({
    id,
    characterId,
    classId: characterId,
    name,
    type: 'active',
    unlockLevel,
    damageType: cfg.damageType ?? ch?.damageType ?? 'physical',
    targetType: cfg.targetType || 'single_enemy',
    cooldownTurns: cdTurns,
    /** 兼容旧估算接口的秒数等价字段，回合制战斗中一律直接读取 cooldownTurns */
    cooldown: cdTurns * 2.2,
    isTurnCooldown: true,
    epCost: 0,
    epGain: cfg.epGain ?? EP_CONSTANTS.GAIN_SKILL,
    resourceCost: cfg.resourceCost || null,
    resourceGain: cfg.resourceGain || 0,
    noResourceGenOnConsume: Boolean(cfg.noResourceGenOnConsume || cfg.resourceCost),
    tags: cfg.tags || [],
    effects: cfg.effects || [],
    // 供预期 DPS 估算与 UI 摘要直读的规范化主参数
    damageMultiplier: cfg.damageMultiplier ?? 0,
    defScaling: cfg.defScaling ?? 0,
    hits: cfg.hits ?? 1,
    armorPen: cfg.armorPen ?? 0,
    healAtkMultiplier: cfg.healAtkMultiplier ?? 0,
    healMaxHpRatio: cfg.healMaxHpRatio ?? 0,
    shieldAtkMultiplier: cfg.shieldAtkMultiplier ?? 0,
    shieldMaxHpRatio: cfg.shieldMaxHpRatio ?? 0,
    hotMultiplier: cfg.hotMultiplier ?? 0,
    hotMaxHpRatio: cfg.hotMaxHpRatio ?? 0,
    hotTurns: cfg.hotTurns ?? 0,
    desc: cfg.desc,
  });
}

function ultimate(characterId, id, name, unlockLevel, cfg) {
  const ch = CHARACTERS[characterId];
  return Object.freeze({
    id,
    characterId,
    classId: characterId,
    name,
    type: 'ultimate',
    unlockLevel,
    damageType: cfg.damageType ?? ch?.damageType ?? 'physical',
    targetType: cfg.targetType || 'single_enemy',
    cooldownTurns: cfg.cooldownTurns ?? 0,
    cooldown: 8.8,
    isTurnCooldown: true,
    epCost: EP_CONSTANTS.ULTIMATE_COST,
    epGain: 0,
    resourceCost: cfg.resourceCost || null,
    resourceGain: cfg.resourceGain || 0,
    noResourceGenOnConsume: true,
    tags: ['ultimate', ...(cfg.tags || [])],
    effects: cfg.effects || [],
    damageMultiplier: cfg.damageMultiplier ?? 0,
    defScaling: cfg.defScaling ?? 0,
    hits: cfg.hits ?? 1,
    armorPen: cfg.armorPen ?? 0,
    healAtkMultiplier: cfg.healAtkMultiplier ?? 0,
    healMaxHpRatio: cfg.healMaxHpRatio ?? 0,
    shieldAtkMultiplier: cfg.shieldAtkMultiplier ?? 0,
    shieldMaxHpRatio: cfg.shieldMaxHpRatio ?? 0,
    hotMultiplier: cfg.hotMultiplier ?? 0,
    hotMaxHpRatio: cfg.hotMaxHpRatio ?? 0,
    hotTurns: cfg.hotTurns ?? 0,
    desc: cfg.desc,
  });
}

const ALL_SKILLS = [
  // ==========================================================================
  // 1. 圣盾骑士 (shield_knight) — 防御型坦克 · 资源：守护值 (0..5)
  // ==========================================================================
  passive('shield_knight', 'sk_passive', '守护誓约', {
    triggerEvent: 'OnDamageTaken',
    passiveKind: 'guard_oath',
    params: { maxPerCycle: 2, gainOnTaken: 1, gainOnProtect: 1 },
    modifiers: [{ stat: 'def', mode: 'pct', value: 0.08 }],
    desc: '【核心被动】自身承伤或保护队友时获得 1 点守护值（每自身行动周期最多获取 2 点，上限 5）；常驻物抗 +8%。',
  }),
  active('shield_knight', 'sk_a1', '盾牌打击', 1, {
    targetType: 'single_enemy',
    cooldownTurns: 1,
    resourceGain: 1,
    damageMultiplier: 1.25,
    defScaling: 0.9,
    tags: ['damage', 'shield_gen'],
    effects: [
      { type: 'damage', multiplier: 1.25, defScaling: 0.9, scalable: true },
      { type: 'resource_gain', amount: 1 },
    ],
    desc: '对单体造成 125% 物攻 + 90% 物抗伤害，并获得 1 点守护值。',
  }),
  active('shield_knight', 'sk_a2', '强制挑衅', 1, {
    targetType: 'single_enemy',
    cooldownTurns: 3,
    resourceGain: 1,
    damageMultiplier: 0.7,
    tags: ['taunt', 'protect'],
    effects: [
      { type: 'damage', multiplier: 0.7, scalable: true },
      { type: 'taunt', duration: 2 },
      { type: 'resource_gain', amount: 1 },
    ],
    desc: '对敌方造成 70% 物攻伤害，强迫敌方集火自身 2 回合，并获得 1 点守护值。',
  }),
  active('shield_knight', 'sk_a3', '钢铁壁垒', 10, {
    targetType: 'self',
    cooldownTurns: 3,
    resourceGain: 1,
    tags: ['def_buff', 'self_defense'],
    effects: [
      { type: 'stat_buff', buffId: 'sk_iron_wall', name: '钢铁壁垒', stat: 'def', pct: 0.4, duration: 3 },
      { type: 'stat_buff', buffId: 'sk_iron_wall_m', name: '钢铁壁垒·魔', stat: 'magicDef', pct: 0.4, duration: 3 },
      { type: 'resource_gain', amount: 1 },
    ],
    desc: '自身物抗与魔抗提高 40%，持续 3 回合，并获得 1 点守护值。',
  }),
  active('shield_knight', 'sk_a4', '骑士庇护', 20, {
    targetType: 'lowest_ally',
    cooldownTurns: 3,
    resourceGain: 1,
    tags: ['redirect', 'protect'],
    effects: [
      { type: 'damage_redirect', ratio: 0.6, duration: 2, targetScope: 'single_ally' },
      { type: 'resource_gain', amount: 1 },
    ],
    desc: '为指定/最脆队友施加庇护 2 回合，为其分担 60% 可分担伤害，并获得 1 点守护值。',
  }),
  active('shield_knight', 'sk_a5', '圣盾祝福', 30, {
    targetType: 'lowest_ally',
    cooldownTurns: 2,
    shieldMaxHpRatio: 0.16,
    tags: ['shield', 'protect'],
    effects: [
      { type: 'shield', casterMaxHpRatio: 0.16, duration: 3, scalable: true },
    ],
    desc: '为一名队友施加相当于圣盾骑士 16% 最大生命的护盾，持续 3 回合。',
  }),
  active('shield_knight', 'sk_a6', '坚毅意志', 40, {
    targetType: 'self',
    cooldownTurns: 2,
    resourceCost: { amount: 3 },
    healMaxHpRatio: 0.15,
    tags: ['self_heal', 'consume_resource'],
    effects: [
      { type: 'heal', targetMaxHpRatio: 0.15, scalable: true },
      { type: 'damage_reduction', buffId: 'sk_resolve_dr', name: '坚毅减伤', value: 0.15, duration: 2 },
    ],
    desc: '消耗 3 点守护值，恢复自身 15% 最大生命，并获得 15% 减伤 2 回合。',
  }),
  ultimate('shield_knight', 'sk_u1', '终极·不落之城', 15, {
    targetType: 'all_allies',
    shieldMaxHpRatio: 0.24,
    tags: ['team_shield', 'protect'],
    effects: [
      { type: 'shield', casterMaxHpRatio: 0.24, duration: 3, scalable: true },
      { type: 'stat_buff', buffId: 'sk_citadel_def', name: '不落壁垒', stat: 'def', pct: 0.2, duration: 2 },
    ],
    desc: '【终极 100 EP】为全队提供相当于自身 24% 最大生命的护盾（3 回合）与 20% 物抗（2 回合）。',
  }),
  ultimate('shield_knight', 'sk_u2', '终极·绝对守护', 40, {
    targetType: 'all_allies',
    shieldMaxHpRatio: 0.12,
    tags: ['team_redirect', 'protect'],
    effects: [
      { type: 'damage_redirect', ratio: 0.45, duration: 2, targetScope: 'all_allies' },
      { type: 'damage_reduction', buffId: 'sk_abs_guard', name: '绝对守护', value: 0.3, duration: 2, selfOnly: true },
      { type: 'shield', casterMaxHpRatio: 0.12, duration: 2, scalable: true },
    ],
    desc: '【终极 100 EP】2 回合内为全队分担 45% 伤害，自身获得 30% 减伤，并附赠全队 12% 生命护盾。',
  }),

  // ==========================================================================
  // 2. 狂战守卫 (berserker_guard) — 反击型坦克 · 资源：怒气 (0..100)
  // ==========================================================================
  passive('berserker_guard', 'bg_passive', '狂怒之血', {
    triggerEvent: 'OnDamageTaken',
    passiveKind: 'fury_blood',
    params: { ragePer10PctHpLost: 15, minRageOnHpLoss: 8 },
    modifiers: [{ stat: 'maxHp', mode: 'pct', value: 0.08 }],
    desc: '【核心被动】实际损失生命值时积累怒气（每损失 10% 生命获 15 怒气，单次保底 8，护盾吸收不产怒，上限 100）；常驻生命 +8%。',
  }),
  active('berserker_guard', 'bg_a1', '重斩', 1, {
    targetType: 'single_enemy',
    cooldownTurns: 1,
    resourceGain: 10,
    damageMultiplier: 1.95,
    tags: ['damage'],
    effects: [
      { type: 'damage', multiplier: 1.95, scalable: true },
      { type: 'resource_gain', amount: 10 },
    ],
    desc: '对单体造成 195% 物攻伤害，并获得 10 点怒气。',
  }),
  active('berserker_guard', 'bg_a2', '战吼', 1, {
    targetType: 'front_row',
    cooldownTurns: 3,
    resourceGain: 15,
    damageMultiplier: 0.85,
    tags: ['taunt', 'front_aoe'],
    effects: [
      { type: 'damage', multiplier: 0.85, scalable: true },
      { type: 'taunt', duration: 2 },
      { type: 'resource_gain', amount: 15 },
    ],
    desc: '震撼敌方前排造成 85% 物攻伤害，嘲讽敌方 2 回合，并获得 15 点怒气。',
  }),
  active('berserker_guard', 'bg_a3', '血怒反击', 10, {
    targetType: 'self',
    cooldownTurns: 3,
    resourceGain: 10,
    tags: ['counter'],
    effects: [
      { type: 'counter_attack', charges: 2, duration: 2, multiplier: 1.15, scalable: true },
      { type: 'resource_gain', amount: 10 },
    ],
    desc: '进入反击姿态（2 回合）：对后续最多 2 次直接攻击发起 115% 物攻反击（反击不触发反击）。',
  }),
  active('berserker_guard', 'bg_a4', '鲜血汲取', 20, {
    targetType: 'self',
    cooldownTurns: 2,
    resourceCost: { amount: 30 },
    healMaxHpRatio: 0.2,
    tags: ['self_heal', 'consume_resource'],
    effects: [
      { type: 'heal', targetMaxHpRatio: 0.2, scalable: true },
    ],
    desc: '消耗 30 怒气，立即恢复自身 20% 最大生命。',
  }),
  active('berserker_guard', 'bg_a5', '狂暴姿态', 30, {
    targetType: 'self',
    cooldownTurns: 3,
    resourceCost: { amount: 20 },
    tags: ['atk_buff', 'consume_resource'],
    effects: [
      { type: 'stat_buff', buffId: 'bg_berserk_atk', name: '狂暴战意', stat: 'atk', pct: 0.28, duration: 3 },
      { type: 'damage_reduction', buffId: 'bg_berserk_dr', name: '狂暴减伤', value: 0.16, duration: 3 },
    ],
    desc: '消耗 20 怒气，获得物攻 +28% 与 16% 伤害减免，持续 3 回合。',
  }),
  active('berserker_guard', 'bg_a6', '不屈战意', 40, {
    targetType: 'self',
    cooldownTurns: 3,
    resourceCost: { amount: 40 },
    shieldMaxHpRatio: 0.25,
    tags: ['self_shield', 'consume_resource'],
    effects: [
      { type: 'shield', casterMaxHpRatio: 0.25, duration: 3, scalable: true },
    ],
    desc: '消耗 40 怒气，获得相当于自身 25% 最大生命的厚重护盾（3 回合）。',
  }),
  ultimate('berserker_guard', 'bg_u1', '终极·战神降临', 15, {
    targetType: 'all_enemies',
    resourceCost: { consumeAll: true, minAmount: 0 },
    damageMultiplier: 2.2,
    tags: ['aoe_damage', 'consume_all_rage'],
    effects: [
      { type: 'damage', multiplier: 2.2, bonusPerResource: 0.018, scalable: true },
    ],
    desc: '【终极 100 EP】对全体造成 220% 物攻伤害，消耗当前全部怒气（每 10 点怒气额外 +18% 倍率）。',
  }),
  ultimate('berserker_guard', 'bg_u2', '终极·浴血重生', 40, {
    targetType: 'self',
    resourceCost: { consumeAll: true, minAmount: 0 },
    healMaxHpRatio: 0.35,
    tags: ['self_heal', 'emergency_heal'],
    effects: [
      { type: 'heal', targetMaxHpRatio: 0.35, bonusMaxHpRatioPerResource: 0.003, scalable: true },
      { type: 'counter_attack', charges: 2, duration: 2, multiplier: 1.25, scalable: true },
    ],
    desc: '【终极 100 EP】消耗全部怒气，恢复 35% + 每点怒气 0.3% 最大生命，并附带 2 次血怒反击。',
  }),

  // ==========================================================================
  // 3. 影刃刺客 (shadow_assassin) — 单次高爆发物理输出 · 资源：杀意 (0..3)
  // ==========================================================================
  passive('shadow_assassin', 'sa_passive', '猎杀本能', {
    triggerEvent: 'OnActionEnd',
    passiveKind: 'hunting_instinct',
    params: { gainOnAttack: 1 },
    modifiers: [{ stat: 'critRate', mode: 'flat', value: 0.06 }],
    desc: '【核心被动】每次主动攻击积累 1 点杀意（上限 3，耗资源技能不同步产杀意）；常驻暴击率 +6%。',
  }),
  active('shadow_assassin', 'sa_a1', '暗影突袭', 1, {
    targetType: 'single_enemy',
    cooldownTurns: 1,
    resourceGain: 1,
    damageMultiplier: 1.3,
    tags: ['damage', 'builder'],
    effects: [
      { type: 'damage', multiplier: 1.3, scalable: true },
      { type: 'resource_gain', amount: 1 },
    ],
    desc: '单次造成 130% 物攻伤害，额外积累 1 点杀意（配合被动共 +2 杀意）。',
  }),
  active('shadow_assassin', 'sa_a2', '致命准备', 1, {
    targetType: 'self',
    cooldownTurns: 2,
    resourceGain: 1,
    tags: ['next_atk_buff'],
    effects: [
      { type: 'damage_amplification', buffId: 'sa_prep_amp', name: '致命准备', value: 0.25, duration: 2, consumeOnAttack: true },
      { type: 'resource_gain', amount: 1 },
    ],
    desc: '进入伏击架势：自身下一次主动攻击伤害提高 25%，并获得 1 点杀意。',
  }),
  active('shadow_assassin', 'sa_a3', '背刺', 10, {
    targetType: 'back_row_single',
    cooldownTurns: 3,
    damageMultiplier: 2.6,
    tags: ['damage', 'backline', 'burst'],
    effects: [
      { type: 'damage', multiplier: 2.6, scalable: true },
    ],
    desc: '绕后切入敌方后排，单次造成 260% 高额物攻伤害。',
  }),
  active('shadow_assassin', 'sa_a4', '暗影隐匿', 20, {
    targetType: 'self',
    cooldownTurns: 3,
    resourceGain: 1,
    tags: ['stealth', 'crit_buff'],
    effects: [
      { type: 'damage_reduction', buffId: 'sa_stealth_dr', name: '暗影隐匿', value: 0.3, duration: 2 },
      { type: 'stat_buff', buffId: 'sa_stealth_crit', name: '致命潜伏', stat: 'critRate', flat: 0.3, duration: 2, consumeOnAttack: true },
      { type: 'resource_gain', amount: 1 },
    ],
    desc: '潜入暗影获得 30% 减伤（2 回合），下一次主动攻击暴击率提高 30%，并获 1 点杀意。',
  }),
  active('shadow_assassin', 'sa_a5', '破绽打击', 30, {
    targetType: 'single_enemy',
    cooldownTurns: 2,
    damageMultiplier: 1.8,
    armorPen: 0.3,
    tags: ['damage', 'armor_pen'],
    effects: [
      { type: 'damage', multiplier: 1.8, armorPen: 0.3, scalable: true },
    ],
    desc: '洞悉敌方弱点，单次造成 180% 物攻伤害（附带 30% 护甲穿透）。',
  }),
  active('shadow_assassin', 'sa_a6', '瞬狱杀', 40, {
    targetType: 'single_enemy',
    cooldownTurns: 2,
    resourceCost: { amount: 3 },
    damageMultiplier: 3.8,
    armorPen: 0.15,
    tags: ['damage', 'burst', 'consume_resource'],
    effects: [
      { type: 'damage', multiplier: 3.8, armorPen: 0.15, scalable: true },
    ],
    desc: '消耗 3 点杀意，单次斩出 380% 极致物攻伤害（15% 穿甲）。',
  }),
  ultimate('shadow_assassin', 'sa_u1', '终极·死亡宣判', 15, {
    targetType: 'single_enemy',
    damageMultiplier: 4.5,
    tags: ['damage', 'execute', 'burst'],
    effects: [
      { type: 'damage', multiplier: 4.5, executeThreshold: 0.3, executeExtraMul: 0.45, scalable: true },
    ],
    desc: '【终极 100 EP】单次 450% 物攻斩杀；目标生命低于 30% 时伤害额外提高 45%。',
  }),
  ultimate('shadow_assassin', 'sa_u2', '终极·无影绝杀', 40, {
    targetType: 'back_row_single',
    damageMultiplier: 3.6,
    armorPen: 0.5,
    tags: ['damage', 'backline', 'armor_pen'],
    effects: [
      { type: 'damage', multiplier: 3.6, armorPen: 0.5, scalable: true },
    ],
    desc: '【终极 100 EP】瞬移切后单次 360% 物攻伤害，附带 50% 高额护甲穿透。',
  }),

  // ==========================================================================
  // 4. 连击武者 (combo_fighter) — 低频率多段物理输出 · 资源：蓄势 (0..6)
  // ==========================================================================
  passive('combo_fighter', 'cf_passive', '蓄势而发', {
    triggerEvent: 'OnActionEnd',
    passiveKind: 'build_momentum',
    params: { gainOnBasic: 1 },
    modifiers: [{ stat: 'critDmg', mode: 'flat', value: 0.1 }],
    desc: '【核心被动】普通攻击额外获得 1 点蓄势（上限 6），消耗蓄势驱动高段数连击；常驻爆伤 +10%。',
  }),
  active('combo_fighter', 'cf_a1', '蓄势', 1, {
    targetType: 'self',
    cooldownTurns: 2,
    resourceGain: 3,
    tags: ['builder', 'momentum'],
    effects: [
      { type: 'resource_gain', amount: 3 },
      { type: 'damage_reduction', buffId: 'cf_stance_dr', name: '守势蓄力', value: 0.22, duration: 2 },
    ],
    desc: '沉心蓄势获得 3 点蓄势，并获得 22% 减伤 2 回合。',
  }),
  active('combo_fighter', 'cf_a2', '三连击', 1, {
    targetType: 'single_enemy',
    cooldownTurns: 1,
    resourceCost: { amount: 1 },
    damageMultiplier: 0.68,
    hits: 3,
    tags: ['multi_hit', 'consume_resource'],
    effects: [
      { type: 'multi_hit_damage', hits: 3, multiplier: 0.68, scalable: true },
    ],
    desc: '消耗 1 点蓄势，连续打出 3×68% 物攻伤害（每段独立判定暴击）。',
  }),
  active('combo_fighter', 'cf_a3', '破甲拳', 10, {
    targetType: 'single_enemy',
    cooldownTurns: 2,
    resourceCost: { amount: 2 },
    damageMultiplier: 0.62,
    hits: 4,
    tags: ['multi_hit', 'def_down', 'consume_resource'],
    effects: [
      { type: 'multi_hit_damage', hits: 4, multiplier: 0.62, scalable: true },
      { type: 'stat_debuff', debuffId: 'cf_armor_break', name: '破甲拳', stat: 'def', pct: 0.22, duration: 3 },
    ],
    desc: '消耗 2 点蓄势，打出 4×62% 物攻伤害，命中后降低目标 22% 物抗 3 回合。',
  }),
  active('combo_fighter', 'cf_a4', '疾风连打', 20, {
    targetType: 'single_enemy',
    cooldownTurns: 2,
    resourceCost: { amount: 3 },
    damageMultiplier: 0.68,
    hits: 6,
    tags: ['multi_hit', 'burst', 'consume_resource'],
    effects: [
      { type: 'multi_hit_damage', hits: 6, multiplier: 0.68, scalable: true },
    ],
    desc: '消耗 3 点蓄势，疾风般轰出 6×68% 高段数连击。',
  }),
  active('combo_fighter', 'cf_a5', '贯穿连击', 30, {
    targetType: 'same_column',
    cooldownTurns: 3,
    resourceCost: { amount: 3 },
    damageMultiplier: 0.45,
    hits: 4,
    tags: ['multi_hit', 'column', 'consume_resource'],
    effects: [
      { type: 'multi_hit_damage', hits: 4, multiplier: 0.45, scalable: true },
    ],
    desc: '消耗 3 点蓄势，对同列所有敌人各造成 4×45% 物攻伤害。',
  }),
  active('combo_fighter', 'cf_a6', '极限蓄力', 40, {
    targetType: 'self',
    cooldownTurns: 3,
    resourceGain: 4,
    tags: ['builder', 'momentum', 'next_atk_buff'],
    effects: [
      { type: 'resource_gain', amount: 4 },
      { type: 'damage_amplification', buffId: 'cf_max_focus', name: '极限蓄力', value: 0.28, duration: 2, consumeOnAttack: true },
    ],
    desc: '凝聚极限斗气获得 4 点蓄势，下一次连击伤害提高 28%。',
  }),
  ultimate('combo_fighter', 'cf_u1', '终极·百裂奥义', 15, {
    targetType: 'single_enemy',
    resourceCost: { consumeAll: true, minAmount: 0 },
    damageMultiplier: 0.62,
    hits: 4,
    tags: ['multi_hit', 'consume_all_momentum'],
    effects: [
      { type: 'multi_hit_damage', hits: 4, extraHitsPerResource: 1, multiplier: 0.62, scalable: true },
    ],
    desc: '【终极 100 EP】消耗全部蓄势，打出 (4 + 蓄势值) 段连击，每段 62% 物攻伤害。',
  }),
  ultimate('combo_fighter', 'cf_u2', '终极·武神乱舞', 40, {
    targetType: 'single_enemy',
    damageMultiplier: 0.55,
    hits: 8,
    armorPen: 0.1,
    tags: ['multi_hit', 'burst'],
    effects: [
      { type: 'multi_hit_damage', hits: 8, multiplier: 0.55, lastHitArmorPen: 0.45, lastHitMulBonus: 0.25, scalable: true },
    ],
    desc: '【终极 100 EP】打出 8×55% 狂风乱舞，最终一击附带 45% 护甲穿透与 +25% 额外倍率。',
  }),

  // ==========================================================================
  // 5. 冰霜法师 (frost_mage) — 防御削弱与稳定魔法输出 · 资源：寒能 (0..3)
  // ==========================================================================
  passive('frost_mage', 'fm_passive', '极寒积蓄', {
    triggerEvent: 'OnActionEnd',
    passiveKind: 'frost_accum',
    params: { gainOnTag: 'ice', amount: 1 },
    modifiers: [{ stat: 'magicDef', mode: 'pct', value: 0.08 }],
    desc: '【核心被动】施放冰系伤害技能积累 1 点寒能（上限 3，消耗寒能技能不同步产寒能）；常驻魔抗 +8%。',
  }),
  active('frost_mage', 'fm_a1', '冰刺', 1, {
    targetType: 'single_enemy',
    cooldownTurns: 1,
    damageMultiplier: 1.2,
    tags: ['ice', 'damage'],
    effects: [
      { type: 'damage', multiplier: 1.2, scalable: true },
    ],
    desc: '凝聚冰锥造成 120% 法伤，并积累 1 点寒能。',
  }),
  active('frost_mage', 'fm_a2', '寒霜领域', 1, {
    targetType: 'all_enemies',
    cooldownTurns: 3,
    damageMultiplier: 0.8,
    tags: ['ice', 'aoe_damage', 'atk_down'],
    effects: [
      { type: 'damage', multiplier: 0.8, scalable: true },
      { type: 'stat_debuff', debuffId: 'fm_chill_atk', name: '寒霜降攻', stat: 'atk', pct: 0.16, duration: 2 },
    ],
    desc: '寒流席卷全体造成 80% 法伤，并降低敌方 16% 攻击力 2 回合。',
  }),
  active('frost_mage', 'fm_a3', '冰晶穿刺', 10, {
    targetType: 'single_enemy',
    cooldownTurns: 2,
    damageMultiplier: 2.15,
    armorPen: 0.28,
    tags: ['ice', 'damage', 'armor_pen'],
    effects: [
      { type: 'damage', multiplier: 2.15, armorPen: 0.28, scalable: true },
    ],
    desc: '尖锐冰晶造成 215% 法伤，附带 28% 魔抗穿透。',
  }),
  active('frost_mage', 'fm_a4', '冰晶爆裂', 20, {
    targetType: 'single_enemy',
    cooldownTurns: 2,
    resourceCost: { consumeAll: true, minAmount: 1 },
    damageMultiplier: 2.45,
    tags: ['ice', 'burst', 'consume_resource'],
    effects: [
      { type: 'damage', multiplier: 2.45, bonusPerResource: 0.55, scalable: true },
    ],
    desc: '消耗当前全部寒能（至少 1 点），造成 245% + 每层寒能 55% 法伤。',
  }),
  active('frost_mage', 'fm_a5', '冰墙', 30, {
    targetType: 'lowest_ally',
    cooldownTurns: 3,
    shieldAtkMultiplier: 1.45,
    tags: ['shield', 'protect'],
    effects: [
      { type: 'shield', casterMagicAtkMultiplier: 1.45, duration: 3, scalable: true },
    ],
    desc: '为队友筑起寒冰壁垒，提供基于 145% 法伤的护盾，持续 3 回合。',
  }),
  active('frost_mage', 'fm_a6', '极寒锁链', 40, {
    targetType: 'single_enemy',
    cooldownTurns: 3,
    damageMultiplier: 1.0,
    tags: ['ice', 'debuff'],
    effects: [
      { type: 'damage', multiplier: 1.0, scalable: true },
      { type: 'stat_debuff', debuffId: 'fm_chain_dmg', name: '极寒压制', stat: 'dmgDealt', pct: 0.2, duration: 2 },
    ],
    desc: '造成 100% 法伤并套上寒冰锁链，使目标造成的伤害降低 20%，持续 2 回合。',
  }),
  ultimate('frost_mage', 'fm_u1', '终极·绝对零度', 15, {
    targetType: 'all_enemies',
    damageMultiplier: 1.8,
    tags: ['ice', 'aoe_damage', 'debuff'],
    effects: [
      { type: 'damage', multiplier: 1.8, scalable: true },
      { type: 'stat_debuff', debuffId: 'fm_zero_atk', name: '零度降攻', stat: 'atk', pct: 0.18, duration: 3 },
      { type: 'stat_debuff', debuffId: 'fm_zero_mdef', name: '零度破魔', stat: 'magicDef', pct: 0.22, duration: 3 },
    ],
    desc: '【终极 100 EP】全体 180% 法伤，并降低敌方 18% 攻击与 22% 魔抗（3 回合）。',
  }),
  ultimate('frost_mage', 'fm_u2', '终极·永恒冰棺', 40, {
    targetType: 'single_enemy',
    damageMultiplier: 3.0,
    armorPen: 0.45,
    tags: ['ice', 'damage', 'armor_pen'],
    effects: [
      { type: 'damage', multiplier: 3.0, armorPen: 0.45, scalable: true },
    ],
    desc: '【终极 100 EP】单体 300% 法伤，附带 45% 高额魔抗穿透。',
  }),

  // ==========================================================================
  // 6. 烈焰法师 (flame_mage) — 范围输出与蓄热爆发 · 资源：热能 (0..5)
  // ==========================================================================
  passive('flame_mage', 'flm_passive', '永燃之火', {
    triggerEvent: 'OnActionEnd',
    passiveKind: 'eternal_flame',
    params: { gainOnTag: 'fire', amount: 1 },
    modifiers: [{ stat: 'magicAtk', mode: 'pct', value: 0.06 }],
    desc: '【核心被动】主动使用火系攻击获得 1 点热能（上限 5，消耗热能的技能不同步产热能）；常驻法伤 +6%。',
  }),
  active('flame_mage', 'flm_a1', '火球术', 1, {
    targetType: 'single_enemy',
    cooldownTurns: 1,
    damageMultiplier: 1.4,
    tags: ['fire', 'damage'],
    effects: [
      { type: 'damage', multiplier: 1.4, scalable: true },
    ],
    desc: '掷出炽热火球造成 140% 法伤，并积累 1 点热能。',
  }),
  active('flame_mage', 'flm_a2', '烈焰冲击', 1, {
    targetType: 'single_enemy',
    cooldownTurns: 2,
    resourceGain: 1,
    damageMultiplier: 1.9,
    tags: ['fire', 'damage', 'builder'],
    effects: [
      { type: 'damage', multiplier: 1.9, scalable: true },
      { type: 'resource_gain', amount: 1 },
    ],
    desc: '造成 190% 法伤并额外凝聚 1 点热能（配合被动共 +2 热能）。',
  }),
  active('flame_mage', 'flm_a3', '火焰风暴', 10, {
    targetType: 'all_enemies',
    cooldownTurns: 3,
    damageMultiplier: 1.0,
    tags: ['fire', 'aoe_damage'],
    effects: [
      { type: 'damage', multiplier: 1.0, scalable: true },
    ],
    desc: '烈焰风暴吞没敌方全体造成 100% 法伤，并积累 1 点热能。',
  }),
  active('flame_mage', 'flm_a4', '烈焰蓄积', 20, {
    targetType: 'self',
    cooldownTurns: 2,
    resourceGain: 2,
    tags: ['fire_buff', 'builder'],
    effects: [
      { type: 'resource_gain', amount: 2 },
      { type: 'damage_amplification', buffId: 'flm_charge_amp', name: '烈焰蓄积', value: 0.25, duration: 2, consumeOnAttack: true },
    ],
    desc: '直接获得 2 点热能，并使下一次火系攻击伤害提高 25%。',
  }),
  active('flame_mage', 'flm_a5', '爆炎术', 30, {
    targetType: 'single_enemy',
    cooldownTurns: 2,
    resourceCost: { consumeAll: true, minAmount: 1 },
    damageMultiplier: 1.6,
    tags: ['fire', 'burst', 'consume_resource'],
    effects: [
      { type: 'damage', multiplier: 1.6, bonusPerResource: 0.65, scalable: true },
    ],
    desc: '消耗全部热能（至少 1 点），造成 160% + 每层热能 65% 的毁灭法伤。',
  }),
  active('flame_mage', 'flm_a6', '地狱之火', 40, {
    targetType: 'front_row',
    cooldownTurns: 3,
    damageMultiplier: 1.4,
    tags: ['fire', 'row_damage'],
    effects: [
      { type: 'damage', multiplier: 1.4, scalable: true },
    ],
    desc: '焚烧敌方一整排目标造成 140% 法伤，并积累 1 点热能。',
  }),
  ultimate('flame_mage', 'flm_u1', '终极·流星火雨', 15, {
    targetType: 'all_enemies',
    damageMultiplier: 2.2,
    tags: ['fire', 'aoe_damage'],
    effects: [
      { type: 'damage', multiplier: 2.2, scalable: true },
    ],
    desc: '【终极 100 EP】召唤流星火雨轰击敌方全体，造成 220% 范围法伤。',
  }),
  ultimate('flame_mage', 'flm_u2', '终极·焚天爆裂', 40, {
    targetType: 'single_enemy',
    resourceCost: { consumeAll: true, minAmount: 0 },
    damageMultiplier: 3.0,
    tags: ['fire', 'burst', 'consume_all_heat'],
    effects: [
      { type: 'damage', multiplier: 3.0, bonusPerResource: 0.45, scalable: true },
    ],
    desc: '【终极 100 EP】单体 300% 法伤，消耗当前全部热能（每层额外 +45% 倍率）。',
  }),

  // ==========================================================================
  // 7. 雷霆法师 (thunder_mage) — 连锁输出与追加攻击 · 资源：电荷 (0..3)
  // ==========================================================================
  passive('thunder_mage', 'tm_passive', '超载电荷', {
    triggerEvent: 'OnActionEnd',
    passiveKind: 'overload_charge',
    params: { gainOnTag: 'lightning', amount: 1 },
    modifiers: [{ stat: 'critRate', mode: 'flat', value: 0.05 }],
    desc: '【核心被动】使用雷系主动攻击积累 1 点电荷（上限 3，消耗电荷技不同步产电荷）；常驻暴击率 +5%。',
  }),
  active('thunder_mage', 'tm_a1', '雷击', 1, {
    targetType: 'single_enemy',
    cooldownTurns: 1,
    damageMultiplier: 1.3,
    tags: ['lightning', 'damage'],
    effects: [
      { type: 'damage', multiplier: 1.3, scalable: true },
    ],
    desc: '落雷劈击单体造成 130% 法伤，并积累 1 点电荷。',
  }),
  active('thunder_mage', 'tm_a2', '连锁闪电', 1, {
    targetType: 'chain_enemies',
    cooldownTurns: 2,
    damageMultiplier: 1.5,
    tags: ['lightning', 'chain', 'aoe_damage'],
    effects: [
      { type: 'damage', multiplier: 1.5, chainTargets: 4, chainDecay: 0.2, scalable: true },
    ],
    desc: '首个目标 150% 法伤，随后最多弹射 3 个目标（每次衰减 20%）。',
  }),
  active('thunder_mage', 'tm_a3', '电磁冲击', 10, {
    targetType: 'single_enemy',
    cooldownTurns: 2,
    damageMultiplier: 2.35,
    tags: ['lightning', 'damage'],
    effects: [
      { type: 'damage', multiplier: 2.35, scalable: true },
    ],
    desc: '高频电磁冲击单体造成 235% 法伤，并积累 1 点电荷。',
  }),
  active('thunder_mage', 'tm_a4', '电流充能', 20, {
    targetType: 'self',
    cooldownTurns: 2,
    resourceGain: 2,
    tags: ['builder', 'charge'],
    effects: [
      { type: 'resource_gain', amount: 2 },
      { type: 'stat_buff', buffId: 'tm_charge_crit', name: '电流充能', stat: 'critRate', flat: 0.15, duration: 2 },
    ],
    desc: '快速充能获得 2 点电荷，并获得暴击率 +15%（2 回合）。',
  }),
  active('thunder_mage', 'tm_a5', '超载雷击', 30, {
    targetType: 'single_enemy',
    cooldownTurns: 2,
    resourceCost: { amount: 3 },
    damageMultiplier: 2.6,
    tags: ['lightning', 'burst', 'follow_up', 'consume_resource'],
    effects: [
      { type: 'damage', multiplier: 2.6, scalable: true },
      { type: 'follow_up_attack', multiplier: 0.8, scalable: true },
    ],
    desc: '消耗 3 点电荷，造成 260% 法伤，并对目标追加 1 次 80% 法伤落雷（不递归触发）。',
  }),
  active('thunder_mage', 'tm_a6', '雷暴领域', 40, {
    targetType: 'all_enemies',
    cooldownTurns: 3,
    damageMultiplier: 1.0,
    tags: ['lightning', 'aoe_damage', 'mdef_down'],
    effects: [
      { type: 'damage', multiplier: 1.0, scalable: true },
      { type: 'stat_debuff', debuffId: 'tm_storm_mdef', name: '雷暴破魔', stat: 'magicDef', pct: 0.22, duration: 3 },
    ],
    desc: '全体造成 100% 法伤，并降低敌方全体 22% 魔抗 3 回合。',
  }),
  ultimate('thunder_mage', 'tm_u1', '终极·天雷降世', 15, {
    targetType: 'all_enemies',
    damageMultiplier: 2.0,
    tags: ['lightning', 'aoe_damage', 'follow_up'],
    effects: [
      { type: 'damage', multiplier: 2.0, scalable: true },
      { type: 'follow_up_attack', multiplier: 1.0, primaryTargetOnly: true, scalable: true },
    ],
    desc: '【终极 100 EP】全体 200% 法伤，并对主目标追加 1 次 100% 法伤天雷。',
  }),
  ultimate('thunder_mage', 'tm_u2', '终极·审判之雷', 40, {
    targetType: 'single_enemy',
    resourceCost: { consumeAll: true, minAmount: 0 },
    damageMultiplier: 4.2,
    tags: ['lightning', 'burst', 'consume_all_charge'],
    effects: [
      { type: 'damage', multiplier: 4.2, bonusPerResource: 0.45, scalable: true },
    ],
    desc: '【终极 100 EP】单体 420% 法伤，消耗全部电荷（每点电荷额外 +45% 倍率）。',
  }),

  // ==========================================================================
  // 8. 潮汐法师 (tide_mage) — 功能型魔法输出 · 资源：潮汐值 (0..3)
  // ==========================================================================
  passive('tide_mage', 'tdm_passive', '潮汐循环', {
    triggerEvent: 'OnActionEnd',
    passiveKind: 'tide_cycle',
    params: { maxStacks: 3, empowerBonus: 0.3 },
    modifiers: [{ stat: 'cdr', mode: 'flat', value: 0.05 }],
    desc: '【核心被动】施放普通主动技能积累 1 点潮汐值（上限 3）；满层时下次技能伤害/护盾/治疗 +30% 并清零；常驻冷却缩减 +5%。',
  }),
  active('tide_mage', 'tdm_a1', '水弹', 1, {
    targetType: 'single_enemy',
    cooldownTurns: 1,
    damageMultiplier: 1.1,
    tags: ['tide', 'damage'],
    effects: [
      { type: 'damage', multiplier: 1.1, scalable: true },
    ],
    desc: '发射高压水弹造成 110% 法伤，并推进 1 层潮汐循环。',
  }),
  active('tide_mage', 'tdm_a2', '巨浪', 1, {
    targetType: 'all_enemies',
    cooldownTurns: 3,
    damageMultiplier: 1.0,
    tags: ['tide', 'aoe_damage'],
    effects: [
      { type: 'damage', multiplier: 1.0, scalable: true },
    ],
    desc: '掀起巨浪席卷敌方全体造成 100% 法伤。',
  }),
  active('tide_mage', 'tdm_a3', '水流贯穿', 10, {
    targetType: 'same_column',
    cooldownTurns: 2,
    damageMultiplier: 2.0,
    tags: ['tide', 'column', 'damage'],
    effects: [
      { type: 'damage', multiplier: 2.0, scalable: true },
    ],
    desc: '激流洞穿同列所有敌人，各造成 200% 法伤。',
  }),
  active('tide_mage', 'tdm_a4', '净化之泉', 20, {
    targetType: 'all_allies',
    cooldownTurns: 3,
    healAtkMultiplier: 0.55,
    healMaxHpRatio: 0.04,
    tags: ['tide', 'team_heal'],
    effects: [
      { type: 'heal', casterMagicAtkMultiplier: 0.55, targetMaxHpRatio: 0.04, scalable: true },
    ],
    desc: '召唤清泉为全队提供轻度即时治疗（55% 法伤 + 4% 最大生命）。',
  }),
  active('tide_mage', 'tdm_a5', '潮汐护盾', 30, {
    targetType: 'lowest_ally',
    cooldownTurns: 2,
    shieldAtkMultiplier: 1.55,
    tags: ['tide', 'shield'],
    effects: [
      { type: 'shield', casterMagicAtkMultiplier: 1.55, duration: 3, scalable: true },
    ],
    desc: '为队友凝结基于 155% 法伤的水幕护盾，持续 3 回合。',
  }),
  active('tide_mage', 'tdm_a6', '深海漩涡', 40, {
    targetType: 'front_row',
    cooldownTurns: 3,
    damageMultiplier: 1.5,
    tags: ['tide', 'row_damage', 'vulnerable'],
    effects: [
      { type: 'damage', multiplier: 1.5, scalable: true },
      { type: 'stat_debuff', debuffId: 'tdm_vortex_vuln', name: '深海易伤', stat: 'dmgTaken', pct: 0.14, duration: 2 },
    ],
    desc: '对一排敌人造成 150% 法伤，并使其受到的伤害提高 14%（2 回合）。',
  }),
  ultimate('tide_mage', 'tdm_u1', '终极·海神之怒', 15, {
    targetType: 'all_enemies',
    damageMultiplier: 2.0,
    tags: ['tide', 'aoe_damage', 'vulnerable'],
    effects: [
      { type: 'damage', multiplier: 2.0, scalable: true },
      { type: 'stat_debuff', debuffId: 'tdm_wrath_vuln', name: '海神威压', stat: 'dmgTaken', pct: 0.18, duration: 3 },
    ],
    desc: '【终极 100 EP】全体 200% 法伤，并使敌方全体受到的伤害提高 18%（3 回合）。',
  }),
  ultimate('tide_mage', 'tdm_u2', '终极·无尽潮汐', 40, {
    targetType: 'all_enemies',
    damageMultiplier: 1.4,
    shieldAtkMultiplier: 1.15,
    tags: ['tide', 'aoe_damage', 'team_shield'],
    effects: [
      { type: 'damage', multiplier: 1.4, scalable: true },
      { type: 'shield', targetScope: 'all_allies', casterMagicAtkMultiplier: 1.15, duration: 3, scalable: true },
    ],
    desc: '【终极 100 EP】对敌方全体造成 140% 法伤，同时为我方全队施加 115% 法伤护盾。',
  }),

  // ==========================================================================
  // 9. 生命祭司 (life_priest) — 持续治疗 · 资源：生机 (0..5)
  // ==========================================================================
  passive('life_priest', 'lp_passive', '生命循环', {
    triggerEvent: 'OnHeal',
    passiveKind: 'life_cycle',
    params: { maxPerCycle: 2, gainOnHot: 1 },
    modifiers: [{ stat: 'healPower', mode: 'flat', value: 0.1 }],
    desc: '【核心被动】有效持续治疗结算时积累 1 点生机（每自身行动周期最多获 2 点，上限 5）；常驻治疗加成 +10%。',
  }),
  active('life_priest', 'lp_a1', '生命之触', 1, {
    targetType: 'lowest_ally',
    cooldownTurns: 1,
    healAtkMultiplier: 1.0,
    tags: ['heal', 'single_heal'],
    effects: [
      { type: 'heal', casterMagicAtkMultiplier: 1.0, scalable: true },
    ],
    desc: '为生命最低的队友立即恢复 100% 法伤对应的生命值。',
  }),
  active('life_priest', 'lp_a2', '自然祝福', 1, {
    targetType: 'lowest_ally',
    cooldownTurns: 2,
    hotMultiplier: 0.7,
    hotMaxHpRatio: 0.03,
    hotTurns: 3,
    tags: ['hot', 'heal'],
    effects: [
      { type: 'heal_over_time', hotId: 'lp_nature_blessing', name: '自然祝福', casterMagicAtkMultiplier: 0.7, targetMaxHpRatio: 0.03, duration: 3, scalable: true },
    ],
    desc: '赋予持续治疗（3 回合）：每回合结算恢复 70% 法伤 + 目标 3% 最大生命（同名刷新）。',
  }),
  active('life_priest', 'lp_a3', '生机扩散', 10, {
    targetType: 'all_allies',
    cooldownTurns: 3,
    tags: ['hot', 'spread_hot'],
    effects: [
      { type: 'heal_over_time', mode: 'spread', hotId: 'lp_nature_blessing', name: '自然祝福', casterMagicAtkMultiplier: 0.7, targetMaxHpRatio: 0.03, duration: 3, scalable: true },
    ],
    desc: '将我方现有的持续治疗效果复制扩散给另一名尚未持有该效果的受伤队友。',
  }),
  active('life_priest', 'lp_a4', '生命绽放', 20, {
    targetType: 'lowest_ally',
    cooldownTurns: 2,
    healAtkMultiplier: 0.6,
    tags: ['hot', 'bloom'],
    effects: [
      { type: 'heal_over_time', mode: 'bloom', bloomRatio: 0.7, fallbackMagicAtkMultiplier: 1.1, scalable: true },
    ],
    desc: '提前结算目标身上剩余持续治疗总量的 70% 并移除该效果（若无持续治疗则直接恢复 110% 法伤）。',
  }),
  active('life_priest', 'lp_a5', '自然庇护', 30, {
    targetType: 'lowest_ally',
    cooldownTurns: 3,
    tags: ['buff', 'protect'],
    effects: [
      { type: 'damage_reduction', buffId: 'lp_ward_dr', name: '自然庇护', value: 0.18, duration: 3 },
      { type: 'stat_buff', buffId: 'lp_ward_heal', name: '受疗增幅', stat: 'healingReceived', pct: 0.25, duration: 3 },
    ],
    desc: '使指定队友获得 18% 减伤与 +25% 受治疗加成，持续 3 回合。',
  }),
  active('life_priest', 'lp_a6', '生生不息', 40, {
    targetType: 'all_allies',
    cooldownTurns: 2,
    resourceCost: { amount: 3 },
    tags: ['hot', 'extend_hot', 'consume_resource'],
    effects: [
      { type: 'heal_over_time', mode: 'extend', extraTurns: 1, fallbackMagicAtkMultiplier: 0.65, scalable: true },
    ],
    desc: '消耗 3 点生机，延长全队现有持续治疗 1 回合，并附带小额恢复。',
  }),
  ultimate('life_priest', 'lp_u1', '终极·生命之树', 15, {
    targetType: 'all_allies',
    hotMultiplier: 1.05,
    hotMaxHpRatio: 0.05,
    hotTurns: 3,
    tags: ['hot', 'team_heal'],
    effects: [
      { type: 'heal_over_time', hotId: 'lp_tree_of_life', name: '生命之树', casterMagicAtkMultiplier: 1.05, targetMaxHpRatio: 0.05, duration: 3, scalable: true },
      { type: 'heal', casterMagicAtkMultiplier: 0.65, scalable: true },
    ],
    desc: '【终极 100 EP】召唤生命之树：立即微疗全队，并赋予全队 3 回合高额持续治疗（105% 法伤 + 5% 最大生命/回合）。',
  }),
  ultimate('life_priest', 'lp_u2', '终极·万物复苏', 40, {
    targetType: 'all_allies',
    resourceCost: { consumeAll: true, minAmount: 0 },
    healAtkMultiplier: 1.35,
    healMaxHpRatio: 0.06,
    tags: ['team_heal', 'hot', 'consume_all_vitality'],
    effects: [
      { type: 'heal', casterMagicAtkMultiplier: 1.35, targetMaxHpRatio: 0.06, bonusPerResource: 0.12, scalable: true },
      { type: 'heal_over_time', mode: 'extend', extraTurns: 1 },
    ],
    desc: '【终极 100 EP】消耗全部生机，立即大额治疗全队（每点生机 +12% 治疗量）并延长现有持续治疗 1 回合。',
  }),

  // ==========================================================================
  // 10. 圣光主教 (holy_bishop) — 单次高额治疗 · 资源：圣辉 (0..3)
  // ==========================================================================
  passive('holy_bishop', 'hb_passive', '神圣庇护', {
    triggerEvent: 'OnHeal',
    passiveKind: 'divine_grace',
    params: { lowHpThreshold: 0.35, bonusHealPct: 0.25, gainRadiance: 1 },
    modifiers: [{ stat: 'healPower', mode: 'flat', value: 0.12 }],
    desc: '【核心被动】主动治疗生命低于 35% 的队友时，治疗量额外 +25% 并获得 1 点圣辉（上限 3）；常驻治疗加成 +12%。',
  }),
  active('holy_bishop', 'hb_a1', '圣光术', 1, {
    targetType: 'lowest_ally',
    cooldownTurns: 1,
    healAtkMultiplier: 1.8,
    healMaxHpRatio: 0.05,
    tags: ['burst_heal', 'single_heal'],
    effects: [
      { type: 'heal', casterMagicAtkMultiplier: 1.8, targetMaxHpRatio: 0.05, scalable: true },
    ],
    desc: '为队友单次恢复 180% 法伤 + 目标 5% 最大生命。',
  }),
  active('holy_bishop', 'hb_a2', '神圣治愈', 1, {
    targetType: 'lowest_ally',
    cooldownTurns: 3,
    healAtkMultiplier: 3.5,
    healMaxHpRatio: 0.1,
    tags: ['burst_heal', 'emergency_heal'],
    effects: [
      { type: 'heal', casterMagicAtkMultiplier: 3.5, targetMaxHpRatio: 0.1, scalable: true },
    ],
    desc: '倾注圣光瞬间抬血：恢复 350% 法伤 + 目标 10% 最大生命。',
  }),
  active('holy_bishop', 'hb_a3', '群体祷言', 10, {
    targetType: 'all_allies',
    cooldownTurns: 3,
    healAtkMultiplier: 1.2,
    healMaxHpRatio: 0.03,
    tags: ['team_heal', 'burst_heal'],
    effects: [
      { type: 'heal', casterMagicAtkMultiplier: 1.2, targetMaxHpRatio: 0.03, scalable: true },
    ],
    desc: '圣光普照全队，每名队友恢复 120% 法伤 + 3% 最大生命。',
  }),
  active('holy_bishop', 'hb_a4', '圣光守护', 20, {
    targetType: 'lowest_ally',
    cooldownTurns: 2,
    healAtkMultiplier: 1.4,
    tags: ['burst_heal', 'protect'],
    effects: [
      { type: 'heal', casterMagicAtkMultiplier: 1.4, scalable: true },
      { type: 'damage_reduction', buffId: 'hb_guard_dr', name: '圣光守护', value: 0.2, duration: 2 },
    ],
    desc: '为队友恢复 140% 法伤生命，并赋予 20% 短期减伤 2 回合。',
  }),
  active('holy_bishop', 'hb_a5', '紧急救援', 30, {
    targetType: 'lowest_ally',
    cooldownTurns: 2,
    resourceCost: { amount: 2 },
    healMaxHpRatio: 0.35,
    tags: ['emergency_heal', 'consume_resource'],
    effects: [
      { type: 'heal', targetMaxHpRatio: 0.35, scalable: true },
    ],
    desc: '消耗 2 点圣辉，瞬间恢复目标 35% 最大生命，化险为夷。',
  }),
  active('holy_bishop', 'hb_a6', '复活术', 40, {
    targetType: 'dead_ally',
    cooldownTurns: 5,
    tags: ['revive'],
    effects: [
      { type: 'revive', hpRatio: 0.25 },
    ],
    desc: '复活一名阵亡队友并恢复 25% 最大生命（每名角色每场战斗最多被复活 1 次）。',
  }),
  ultimate('holy_bishop', 'hb_u1', '终极·神迹降临', 15, {
    targetType: 'all_allies',
    healAtkMultiplier: 2.3,
    healMaxHpRatio: 0.14,
    tags: ['team_heal', 'emergency_heal'],
    effects: [
      { type: 'heal', casterMagicAtkMultiplier: 2.3, targetMaxHpRatio: 0.14, scalable: true },
    ],
    desc: '【终极 100 EP】神迹降临，为全队提供 230% 法伤 + 14% 最大生命的高额即时治疗。',
  }),
  ultimate('holy_bishop', 'hb_u2', '终极·圣光奇迹', 40, {
    targetType: 'lowest_ally',
    healAtkMultiplier: 4.0,
    healMaxHpRatio: 0.22,
    tags: ['emergency_heal', 'death_prevention'],
    effects: [
      { type: 'heal', casterMagicAtkMultiplier: 4.0, targetMaxHpRatio: 0.22, scalable: true },
      { type: 'death_prevention', duration: 3 },
    ],
    desc: '【终极 100 EP】单体超高额治疗（400% 法伤 + 22% 最大生命），并赋予 1 次免死保护（3 回合，每场限触发 1 次）。',
  }),

  // ==========================================================================
  // 11. 诅咒术士 (curse_warlock) — 敌方削弱 · 资源：咒力 (0..5)
  // ==========================================================================
  passive('curse_warlock', 'cw_passive', '诅咒共鸣', {
    triggerEvent: 'OnActionEnd',
    passiveKind: 'curse_resonance',
    params: { gainOnDebuff: 1 },
    modifiers: [{ stat: 'cdr', mode: 'flat', value: 0.06 }],
    desc: '【核心被动】成功对敌施加基础属性削弱时获得 1 点咒力（上限 5，诅咒扩散不同步产咒力）；常驻冷却缩减 +6%。',
  }),
  active('curse_warlock', 'cw_a1', '虚弱诅咒', 1, {
    targetType: 'single_enemy',
    cooldownTurns: 2,
    damageMultiplier: 0.95,
    tags: ['debuff', 'atk_down'],
    effects: [
      { type: 'damage', multiplier: 0.95, scalable: true },
      { type: 'stat_debuff', debuffId: 'cw_weak_atk', name: '虚弱诅咒', stat: 'atk', pct: 0.2, duration: 3 },
    ],
    desc: '造成 95% 法伤，并降低目标 20% 物理与魔法攻击力（3 回合）。',
  }),
  active('curse_warlock', 'cw_a2', '防御侵蚀', 1, {
    targetType: 'single_enemy',
    cooldownTurns: 2,
    damageMultiplier: 0.95,
    tags: ['debuff', 'def_down'],
    effects: [
      { type: 'damage', multiplier: 0.95, scalable: true },
      { type: 'stat_debuff', debuffId: 'cw_erode_def', name: '防御侵蚀', stat: 'def', pct: 0.25, duration: 3 },
      { type: 'stat_debuff', debuffId: 'cw_erode_mdef', name: '魔抗侵蚀', stat: 'magicDef', pct: 0.25, duration: 3 },
    ],
    desc: '造成 95% 法伤，并同时降低目标 25% 物抗与魔抗（3 回合）。',
  }),
  active('curse_warlock', 'cw_a3', '灵魂枷锁', 10, {
    targetType: 'single_enemy',
    cooldownTurns: 3,
    damageMultiplier: 1.0,
    tags: ['debuff', 'dmg_down'],
    effects: [
      { type: 'damage', multiplier: 1.0, scalable: true },
      { type: 'stat_debuff', debuffId: 'cw_shackle_dmg', name: '灵魂枷锁', stat: 'dmgDealt', pct: 0.22, duration: 3 },
    ],
    desc: '造成 100% 法伤，束缚目标使其造成的伤害降低 22%（3 回合）。',
  }),
  active('curse_warlock', 'cw_a4', '破灭印记', 20, {
    targetType: 'single_enemy',
    cooldownTurns: 2,
    damageMultiplier: 1.0,
    tags: ['debuff', 'vulnerable'],
    effects: [
      { type: 'damage', multiplier: 1.0, scalable: true },
      { type: 'stat_debuff', debuffId: 'cw_mark_vuln', name: '破灭印记', stat: 'dmgTaken', pct: 0.15, duration: 3 },
    ],
    desc: '造成 100% 法伤，刻下印记使目标受到的伤害提高 15%（3 回合）。',
  }),
  active('curse_warlock', 'cw_a5', '黑暗侵袭', 30, {
    targetType: 'single_enemy',
    cooldownTurns: 2,
    damageMultiplier: 0.9,
    tags: ['damage', 'shield_break'],
    effects: [
      { type: 'damage', multiplier: 0.9, shieldBreakRatio: 0.5, scalable: true },
      { type: 'stat_debuff', debuffId: 'cw_dark_def', name: '暗蚀', stat: 'def', pct: 0.12, duration: 2 },
    ],
    desc: '造成 90% 法伤并削减目标 50% 现有护盾，同时附加 12% 降防。',
  }),
  active('curse_warlock', 'cw_a6', '诅咒扩散', 40, {
    targetType: 'all_enemies',
    cooldownTurns: 3,
    resourceCost: { amount: 3 },
    damageMultiplier: 0.6,
    tags: ['debuff', 'spread_debuff', 'consume_resource'],
    effects: [
      { type: 'damage', multiplier: 0.6, scalable: true },
      { type: 'stat_debuff', mode: 'spread_all' },
    ],
    desc: '消耗 3 点咒力，对敌方全体造成 60% 法伤，并将主目标身上的基础属性削弱扩散至其余敌人。',
  }),
  ultimate('curse_warlock', 'cw_u1', '终极·深渊降临', 15, {
    targetType: 'all_enemies',
    damageMultiplier: 1.15,
    tags: ['aoe_debuff', 'debuff'],
    effects: [
      { type: 'damage', multiplier: 1.15, scalable: true },
      { type: 'stat_debuff', debuffId: 'cw_abyss_atk', name: '深渊压制·攻', stat: 'atk', pct: 0.2, duration: 3 },
      { type: 'stat_debuff', debuffId: 'cw_abyss_def', name: '深渊压制·防', stat: 'def', pct: 0.2, duration: 3 },
      { type: 'stat_debuff', debuffId: 'cw_abyss_mdef', name: '深渊压制·魔', stat: 'magicDef', pct: 0.2, duration: 3 },
    ],
    desc: '【终极 100 EP】深渊之力笼罩敌阵：全体 115% 法伤，同时降低全体 20% 攻击与双抗（3 回合）。',
  }),
  ultimate('curse_warlock', 'cw_u2', '终极·灵魂崩解', 40, {
    targetType: 'single_enemy',
    damageMultiplier: 1.5,
    tags: ['debuff', 'vulnerable'],
    effects: [
      { type: 'damage', multiplier: 1.5, scalable: true },
      { type: 'stat_debuff', debuffId: 'cw_shatter_vuln', name: '灵魂崩解', stat: 'dmgTaken', pct: 0.3, duration: 3 },
    ],
    desc: '【终极 100 EP】对单体造成 150% 法伤，并使其受到的所有伤害提高 30%（3 回合）。',
  }),

  // ==========================================================================
  // 12. 战歌吟游者 (war_bard) — 队友增幅 · 资源：音符 (0..3)
  // ==========================================================================
  passive('war_bard', 'wb_passive', '旋律共鸣', {
    triggerEvent: 'OnActionEnd',
    passiveKind: 'melody_resonance',
    params: { maxStacks: 3, empowerBonus: 0.25 },
    modifiers: [{ stat: 'cdr', mode: 'flat', value: 0.06 }],
    desc: '【核心被动】使用普通辅助技积累 1 枚音符（上限 3）；满层时下次辅助技增益强度 +25% 并清零；常驻冷却缩减 +6%。',
  }),
  active('war_bard', 'wb_a1', '激昂战歌', 1, {
    targetType: 'all_allies',
    cooldownTurns: 3,
    tags: ['buff', 'atk_buff', 'support'],
    effects: [
      { type: 'stat_buff', buffId: 'wb_song_atk', name: '激昂战歌·物', stat: 'atk', pct: 0.15, duration: 3 },
      { type: 'stat_buff', buffId: 'wb_song_matk', name: '激昂战歌·法', stat: 'magicAtk', pct: 0.15, duration: 3 },
    ],
    desc: '高歌鼓舞全队：全体物攻与法伤提高 15%，持续 3 回合。',
  }),
  active('war_bard', 'wb_a2', '守护旋律', 1, {
    targetType: 'all_allies',
    cooldownTurns: 3,
    tags: ['buff', 'def_buff', 'support'],
    effects: [
      { type: 'stat_buff', buffId: 'wb_melody_def', name: '守护旋律·物', stat: 'def', pct: 0.2, duration: 3 },
      { type: 'stat_buff', buffId: 'wb_melody_mdef', name: '守护旋律·魔', stat: 'magicDef', pct: 0.2, duration: 3 },
    ],
    desc: '奏响守护旋律：全体物抗与魔抗提高 20%，持续 3 回合。',
  }),
  active('war_bard', 'wb_a3', '英勇乐章', 10, {
    targetType: 'single_ally',
    cooldownTurns: 2,
    tags: ['buff', 'crit_buff', 'support'],
    effects: [
      { type: 'stat_buff', buffId: 'wb_valor_crit', name: '英勇乐章', stat: 'critRate', flat: 0.25, duration: 3 },
    ],
    desc: '为核心输出队友奏响乐章：暴击率提高 25%，持续 3 回合。',
  }),
  active('war_bard', 'wb_a4', '回响之曲', 20, {
    targetType: 'single_ally',
    cooldownTurns: 3,
    tags: ['energy_buff', 'support'],
    effects: [
      { type: 'energy_gain', amount: 30 },
    ],
    desc: '为一名队友注入 30 点终极能量（受单次外部充能上限约束）。',
  }),
  active('war_bard', 'wb_a5', '战斗节拍', 30, {
    targetType: 'single_ally',
    cooldownTurns: 2,
    tags: ['cd_reduce', 'support'],
    effects: [
      { type: 'cooldown_reduce', turns: 1, maxSkills: 1 },
    ],
    desc: '调整输出节拍：使指定队友 1 个冷却中的普通主动技能剩余冷却减少 1 回合。',
  }),
  active('war_bard', 'wb_a6', '胜利序曲', 40, {
    targetType: 'single_ally',
    cooldownTurns: 2,
    tags: ['buff', 'next_atk_buff', 'support'],
    effects: [
      { type: 'damage_amplification', buffId: 'wb_overture_amp', name: '胜利序曲', value: 0.25, duration: 2, consumeOnAttack: true },
    ],
    desc: '使指定队友下一次主动攻击伤害提高 25%。',
  }),
  ultimate('war_bard', 'wb_u1', '终极·英雄交响曲', 15, {
    targetType: 'all_allies',
    tags: ['team_buff', 'support'],
    effects: [
      { type: 'stat_buff', buffId: 'wb_sym_atk', name: '英雄交响·物', stat: 'atk', pct: 0.25, duration: 3 },
      { type: 'stat_buff', buffId: 'wb_sym_matk', name: '英雄交响·法', stat: 'magicAtk', pct: 0.25, duration: 3 },
      { type: 'stat_buff', buffId: 'wb_sym_crit', name: '英雄交响·暴', stat: 'critRate', flat: 0.15, duration: 3 },
    ],
    desc: '【终极 100 EP】奏响英雄交响曲：全队双攻 +25%、暴击率 +15%，持续 3 回合。',
  }),
  ultimate('war_bard', 'wb_u2', '终极·永恒乐章', 40, {
    targetType: 'other_allies',
    tags: ['team_energy', 'extend_buff', 'support'],
    effects: [
      { type: 'energy_gain', amount: 25 },
      { type: 'stat_buff', mode: 'extend_all', extraTurns: 1 },
    ],
    desc: '【终极 100 EP】其他所有队友获得 25 点终极能量，并延长全队已有普通增益 1 回合。',
  }),
];

export const SKILLS = ALL_SKILLS;
export const SKILLS_MAP = Object.freeze(Object.fromEntries(ALL_SKILLS.map((s) => [s.id, s])));

export function getSkillsByClass(characterId) {
  return ALL_SKILLS.filter((s) => s.characterId === characterId);
}

export function getCharacterSkills(characterId) {
  return getSkillsByClass(characterId);
}

export function getActiveSkillsByCharacter(characterId) {
  return ALL_SKILLS.filter((s) => s.characterId === characterId && s.type === 'active');
}

export function getUltimateSkillsByCharacter(characterId) {
  return ALL_SKILLS.filter((s) => s.characterId === characterId && s.type === 'ultimate');
}

export function getPassiveSkillByCharacter(characterId) {
  return ALL_SKILLS.find((s) => s.characterId === characterId && s.type === 'passive') || null;
}

/** 兼容旧函数名 */
export function getClassSkills(classCfg) {
  if (!classCfg) return [];
  return getSkillsByClass(classCfg.id);
}
