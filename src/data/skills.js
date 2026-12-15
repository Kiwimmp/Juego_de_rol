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
    element: cfg.element || 'none',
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
    element: cfg.element || ch?.element || 'none',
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
    element: cfg.element || ch?.element || 'none',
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
    desc: '【核心被动】自身承伤或保护队友时获得 1 点守护值（每自身行动周期最多获取 2 点，上限 5）；每层守护值使物抗、魔抗 +5%、固定减伤 +2%，【盾牌打击】与【盾反】伤害 +8%；【盾牌打击】命中回复 2 点守护值，【盾反】消耗 1 点、【坚毅意志】消耗 3 点。常驻物抗 +8%。',
  }),
  active('shield_knight', 'sk_a1', '盾牌打击', 1, {
    targetType: 'single_enemy',
    cooldownTurns: 1,
    resourceGain: 2,
    damageMultiplier: 1.25,
    defScaling: 0.9,
    tags: ['damage', 'shield_gen'],
    effects: [
      { type: 'damage', multiplier: 1.25, defScaling: 0.9, scalable: true },
      { type: 'resource_gain', amount: 2 },
    ],
    desc: '对单体造成 125% 物攻 + 90% 物抗伤害，并回复 2 点守护值（主要回能手段）。',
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
    tags: ['self_heal', 'dispel', 'consume_resource'],
    effects: [
      { type: 'dispel_status', targetScope: 'self', maxCount: 2 },
      { type: 'heal', targetMaxHpRatio: 0.15, scalable: true },
      { type: 'damage_reduction', buffId: 'sk_resolve_dr', name: '坚毅减伤', value: 0.15, duration: 2 },
    ],
    desc: '消耗 3 点守护值，自我驱散最多 2 个可驱散负面状态，恢复自身 15% 最大生命，并获得 15% 减伤 2 回合。',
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
    params: { gainOnAttack: 1, markDamageBonus: 0.12 },
    modifiers: [{ stat: 'critRate', mode: 'flat', value: 0.06 }],
    desc: '【核心被动】攻击带有「猎杀标记」的目标伤害 +12% 且额外积累 1 点杀意；主动攻击积累杀意（上限 3）；常驻暴击率 +6%。',
  }),
  active('shadow_assassin', 'sa_a1', '暗影突袭', 1, {
    targetType: 'single_enemy',
    cooldownTurns: 1,
    resourceGain: 1,
    damageMultiplier: 1.43,
    tags: ['damage', 'builder', 'mark'],
    effects: [
      { type: 'damage', multiplier: 1.43, scalable: true },
      { type: 'apply_status', statusId: 'hunting_mark', duration: 3, guaranteed: true },
      { type: 'resource_gain', amount: 1 },
    ],
    desc: '单次造成 143% 物攻伤害，为目标施加【猎杀标记】（3 回合），并额外积累 1 点杀意。',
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
    damageMultiplier: 2.86,
    tags: ['damage', 'backline', 'burst'],
    effects: [
      { type: 'damage', multiplier: 2.86, scalable: true },
    ],
    desc: '绕后切入敌方后排，单次造成 286% 高额物攻伤害。',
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
    damageMultiplier: 1.98,
    armorPen: 0.3,
    tags: ['damage', 'armor_pen', 'mark'],
    effects: [
      { type: 'damage', multiplier: 1.98, armorPen: 0.3, scalable: true },
      { type: 'apply_status', statusId: 'hunting_mark', duration: 3, guaranteed: true },
    ],
    desc: '洞悉敌方弱点，单次造成 198% 物攻伤害（30% 穿甲），并刷新目标的【猎杀标记】（3 回合）。',
  }),
  active('shadow_assassin', 'sa_a6', '瞬狱杀', 40, {
    targetType: 'single_enemy',
    cooldownTurns: 2,
    resourceCost: { amount: 3 },
    damageMultiplier: 4.18,
    armorPen: 0.15,
    tags: ['damage', 'burst', 'consume_resource'],
    effects: [
      { type: 'damage', multiplier: 4.18, armorPen: 0.15, scalable: true },
    ],
    desc: '消耗 3 点杀意，单次斩出 418% 极致物攻伤害（15% 穿甲）。',
  }),
  ultimate('shadow_assassin', 'sa_u1', '终极·死亡宣判', 15, {
    targetType: 'single_enemy',
    damageMultiplier: 4.95,
    tags: ['damage', 'execute', 'burst'],
    effects: [
      { type: 'damage', multiplier: 4.95, executeThreshold: 0.3, executeExtraMul: 0.45, scalable: true },
    ],
    desc: '【终极 100 EP】单次 495% 物攻斩杀；目标生命低于 30% 时伤害额外提高 45%。',
  }),
  ultimate('shadow_assassin', 'sa_u2', '终极·无影绝杀', 40, {
    targetType: 'back_row_single',
    damageMultiplier: 3.96,
    armorPen: 0.5,
    tags: ['damage', 'backline', 'armor_pen'],
    effects: [
      { type: 'damage', multiplier: 3.96, armorPen: 0.5, scalable: true },
    ],
    desc: '【终极 100 EP】瞬移切后单次 396% 物攻伤害，附带 50% 高额护甲穿透。',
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
  // 5. 冰霜法师 (frost_mage) — 寒霜控制与冰晶爆发 · 元素：ice · 资源：寒能 (0..3)
  // ==========================================================================
  passive('frost_mage', 'fm_passive', '极寒侵蚀', {
    element: 'ice',
    triggerEvent: 'OnActionEnd',
    passiveKind: 'frost_accum',
    params: { gainOnTag: 'ice', amount: 1 },
    modifiers: [
      { stat: 'magicDef', mode: 'pct', value: 0.08 },
      { stat: 'effectHit', mode: 'flat', value: 0.08 },
    ],
    desc: '【核心被动】冰系技能为敌方叠加【寒霜】（上限 3）并积累寒能；消耗寒霜可触发【冻结】或冰爆增伤；常驻魔抗 +8%、效命 +8%。',
  }),
  active('frost_mage', 'fm_a1', '冰刺', 1, {
    element: 'ice',
    targetType: 'single_enemy',
    cooldownTurns: 1,
    damageMultiplier: 1.4,
    tags: ['ice', 'damage', 'frost'],
    effects: [
      { type: 'damage', multiplier: 1.4, scalable: true },
      { type: 'apply_status', statusId: 'frost', stacks: 1, duration: 3, guaranteed: true },
    ],
    desc: '凝聚冰锥造成 140% 冰系法伤，为目标施加 1 层【寒霜】（3 回合）并积累 1 点寒能。',
  }),
  active('frost_mage', 'fm_a2', '寒霜领域', 1, {
    element: 'ice',
    targetType: 'all_enemies',
    cooldownTurns: 3,
    damageMultiplier: 0.85,
    tags: ['ice', 'aoe_damage', 'atk_down', 'frost'],
    effects: [
      { type: 'damage', multiplier: 0.85, scalable: true },
      { type: 'apply_status', statusId: 'frost', stacks: 1, duration: 3, guaranteed: true },
      { type: 'stat_debuff', debuffId: 'fm_chill_atk', name: '寒霜降攻', stat: 'atk', pct: 0.16, duration: 2 },
    ],
    desc: '寒流席卷全体造成 85% 冰系法伤，附加 1 层【寒霜】并降低敌方 16% 攻击力（2 回合）。',
  }),
  active('frost_mage', 'fm_a3', '冰封术', 10, {
    element: 'ice',
    targetType: 'single_enemy',
    cooldownTurns: 2,
    damageMultiplier: 1.85,
    tags: ['ice', 'damage', 'control', 'freeze'],
    effects: [
      { type: 'damage', multiplier: 1.85, scalable: true },
      {
        type: 'apply_status',
        statusId: 'freeze',
        baseChance: 0.55,
        consumeStatusId: 'frost',
        consumeMaxStacks: 3,
        bonusChancePerConsumedStack: 0.15,
        duration: 1,
      },
    ],
    desc: '造成 185% 冰系法伤，并消耗目标【寒霜】层数尝试【冻结】目标 1 回合（基础 55%，每层寒霜 +15% 概率）。',
  }),
  active('frost_mage', 'fm_a4', '冰晶爆裂', 20, {
    element: 'ice',
    targetType: 'single_enemy',
    cooldownTurns: 2,
    resourceCost: { consumeAll: true, minAmount: 0 },
    damageMultiplier: 2.0,
    tags: ['ice', 'burst', 'consume_frost'],
    effects: [
      {
        type: 'damage',
        multiplier: 2.0,
        bonusPerResource: 0.35,
        scaleByStatusId: 'frost',
        consumeStatusOnHit: true,
        bonusPerStatusStack: 0.55,
        scalable: true,
      },
    ],
    desc: '引爆目标身上全部【寒霜】与自身寒能，造成 200% + 每层寒霜 55% + 每点寒能 35% 的冰晶爆发法伤。',
  }),
  active('frost_mage', 'fm_a5', '冰墙', 30, {
    element: 'ice',
    targetType: 'lowest_ally',
    cooldownTurns: 3,
    shieldAtkMultiplier: 1.45,
    tags: ['ice', 'shield', 'protect'],
    effects: [
      { type: 'shield', casterMagicAtkMultiplier: 1.45, duration: 3, scalable: true },
    ],
    desc: '为队友筑起寒冰壁垒，提供基于 145% 法伤的护盾，持续 3 回合。',
  }),
  active('frost_mage', 'fm_a6', '极寒锁链', 40, {
    element: 'ice',
    targetType: 'single_enemy',
    cooldownTurns: 3,
    damageMultiplier: 1.15,
    tags: ['ice', 'debuff', 'control', 'silence'],
    effects: [
      { type: 'damage', multiplier: 1.15, scalable: true },
      { type: 'apply_status', statusId: 'silence', baseChance: 0.75, duration: 2 },
      { type: 'stat_debuff', debuffId: 'fm_chain_dmg', name: '极寒压制', stat: 'dmgDealt', pct: 0.16, duration: 2 },
    ],
    desc: '造成 115% 冰系法伤，尝试施加【沉默】（限制目标法术/功能主动技能，2 回合）并降低其 16% 伤害。',
  }),
  ultimate('frost_mage', 'fm_u1', '终极·绝对零度', 15, {
    element: 'ice',
    targetType: 'all_enemies',
    damageMultiplier: 1.85,
    tags: ['ice', 'aoe_damage', 'debuff', 'frost'],
    effects: [
      { type: 'damage', multiplier: 1.85, scalable: true },
      { type: 'apply_status', statusId: 'frost', stacks: 2, duration: 3, guaranteed: true },
      { type: 'stat_debuff', debuffId: 'fm_zero_atk', name: '零度降攻', stat: 'atk', pct: 0.18, duration: 3 },
      { type: 'stat_debuff', debuffId: 'fm_zero_mdef', name: '零度破魔', stat: 'magicDef', pct: 0.22, duration: 3 },
    ],
    desc: '【终极 100 EP】全体 185% 冰系法伤，叠加 2 层【寒霜】并降低敌方 18% 攻击与 22% 魔抗（3 回合）。',
  }),
  ultimate('frost_mage', 'fm_u2', '终极·永恒冰棺', 40, {
    element: 'ice',
    targetType: 'single_enemy',
    damageMultiplier: 3.1,
    armorPen: 0.4,
    tags: ['ice', 'damage', 'armor_pen', 'control', 'freeze'],
    effects: [
      { type: 'damage', multiplier: 3.1, armorPen: 0.4, scalable: true },
      { type: 'apply_status', statusId: 'freeze', baseChance: 0.85, duration: 1 },
    ],
    desc: '【终极 100 EP】单体 310% 冰系法伤（40% 魔抗穿透），并有 85% 基础概率【冻结】目标 1 回合。',
  }),

  // ==========================================================================
  // 6. 烈焰法师 (flame_mage) — 灼烧叠层、蔓延与引爆 · 元素：fire · 资源：余烬 (0..5)
  // ==========================================================================
  passive('flame_mage', 'flm_passive', '永燃之火', {
    element: 'fire',
    triggerEvent: 'OnActionEnd',
    passiveKind: 'eternal_flame',
    params: { gainOnTag: 'fire', amount: 1 },
    modifiers: [
      { stat: 'magicAtk', mode: 'pct', value: 0.06 },
      { stat: 'dotDamageBonus', mode: 'flat', value: 0.1 },
    ],
    desc: '【核心被动】火系主动技能为敌方叠加【灼烧】（上限 5 层，法术持续伤害）并积攒余烬；常驻法伤 +6%、DoT +10%。',
  }),
  active('flame_mage', 'flm_a1', '火球术', 1, {
    element: 'fire',
    targetType: 'single_enemy',
    cooldownTurns: 2,
    damageMultiplier: 1.35,
    tags: ['fire', 'damage', 'burn'],
    effects: [
      { type: 'damage', multiplier: 1.35, scalable: true },
      { type: 'apply_status', statusId: 'burn', stacks: 1, duration: 3, baseChance: 0.9 },
    ],
    desc: '掷出炽热火球造成 135% 火系法伤，并对目标施加 1 层【灼烧】（3 回合）。',
  }),
  active('flame_mage', 'flm_a2', '烈焰冲击', 1, {
    element: 'fire',
    targetType: 'single_enemy',
    cooldownTurns: 3,
    resourceGain: 1,
    damageMultiplier: 1.75,
    tags: ['fire', 'damage', 'burn', 'builder'],
    effects: [
      { type: 'damage', multiplier: 1.75, scalable: true },
      { type: 'apply_status', statusId: 'burn', stacks: 2, duration: 3, baseChance: 0.9 },
      { type: 'resource_gain', amount: 1 },
    ],
    desc: '造成 175% 火系法伤，对目标施加 2 层【灼烧】（3 回合），并凝聚 1 点余烬。',
  }),
  active('flame_mage', 'flm_a3', '火焰风暴', 10, {
    element: 'fire',
    targetType: 'all_enemies',
    cooldownTurns: 4,
    damageMultiplier: 1.0,
    tags: ['fire', 'aoe_damage', 'burn'],
    effects: [
      { type: 'damage', multiplier: 1.0, scalable: true },
      { type: 'apply_status', statusId: 'burn', stacks: 1, duration: 3, baseChance: 0.85 },
    ],
    desc: '烈焰风暴吞没敌方全体造成 100% 火系法伤，并为每个受击目标施加 1 层【灼烧】（3 回合）。',
  }),
  active('flame_mage', 'flm_a4', '燃烧蔓延', 20, {
    element: 'fire',
    targetType: 'single_enemy',
    cooldownTurns: 3,
    damageMultiplier: 0.9,
    tags: ['fire', 'burn', 'spread_burn'],
    effects: [
      { type: 'damage', multiplier: 0.9, scalable: true },
      { type: 'spread_status', statusId: 'burn', maxTargets: 3, maxStacksToCopy: 2, fallbackStacks: 2, durationCap: 3, duration: 3 },
    ],
    desc: '造成 90% 火系法伤，并将主目标身上最多 2 层【灼烧】复制蔓延至其余敌方单位（单体时直接施加 2 层灼烧）。',
  }),
  active('flame_mage', 'flm_a5', '爆炎术', 30, {
    element: 'fire',
    targetType: 'single_enemy',
    cooldownTurns: 3,
    noResourceGenOnConsume: true,
    damageMultiplier: 1.55,
    tags: ['fire', 'burst', 'detonate_burn'],
    effects: [
      {
        type: 'damage',
        multiplier: 1.55,
        scaleByStatusId: 'burn',
        consumeStatusOnHit: true,
        bonusPerStatusStack: 0.45,
        scaleWithDotBonus: true,
        scalable: true,
      },
    ],
    desc: '引爆目标身上全部【灼烧】层数，造成 155% + 每层灼烧 45%（受持续伤害加成）的高额火系法伤。',
  }),
  active('flame_mage', 'flm_a6', '地狱之火', 40, {
    element: 'fire',
    targetType: 'front_row',
    cooldownTurns: 4,
    damageMultiplier: 1.4,
    tags: ['fire', 'row_damage', 'burn', 'grievous_wound'],
    effects: [
      { type: 'damage', multiplier: 1.4, scalable: true },
      { type: 'apply_status', statusId: 'burn', stacks: 1, duration: 3, baseChance: 0.85 },
      { type: 'apply_status', statusId: 'grievous_wound', value: 0.4, duration: 2, baseChance: 0.85 },
    ],
    desc: '焚烧敌方一整排造成 140% 火系法伤，施加 1 层【灼烧】与【重伤】（受疗降低 40%，2 回合）。',
  }),
  ultimate('flame_mage', 'flm_u1', '终极·流星火雨', 15, {
    element: 'fire',
    targetType: 'all_enemies',
    damageMultiplier: 2.15,
    tags: ['fire', 'aoe_damage', 'burn'],
    effects: [
      { type: 'damage', multiplier: 2.15, scalable: true },
      { type: 'apply_status', statusId: 'burn', stacks: 2, duration: 3, baseChance: 0.9 },
    ],
    desc: '【终极 100 EP】召唤流星火雨轰击敌方全体造成 215% 火系法伤，并施加 2 层【灼烧】（3 回合）。',
  }),
  ultimate('flame_mage', 'flm_u2', '终极·焚天爆裂', 40, {
    element: 'fire',
    targetType: 'single_enemy',
    resourceCost: { consumeAll: true, minAmount: 0 },
    damageMultiplier: 2.75,
    tags: ['fire', 'burst', 'detonate_burn'],
    effects: [
      {
        type: 'damage',
        multiplier: 2.75,
        bonusPerResource: 0.2,
        scaleByStatusId: 'burn',
        consumeStatusOnHit: true,
        bonusPerStatusStack: 0.45,
        scaleWithDotBonus: true,
        scalable: true,
      },
    ],
    desc: '【终极 100 EP】单体 275% 火系法伤，引爆全部【灼烧】（每层 +45%）并消耗余烬（每点 +20%）。',
  }),

  // ==========================================================================
  // 7. 雷霆法师 (thunder_mage) — 连锁输出、麻痹与追加攻击 · 元素：lightning · 资源：电荷 (0..3)
  // ==========================================================================
  passive('thunder_mage', 'tm_passive', '超载电荷', {
    element: 'lightning',
    triggerEvent: 'OnActionEnd',
    passiveKind: 'overload_charge',
    params: { gainOnTag: 'lightning', amount: 1 },
    modifiers: [{ stat: 'critRate', mode: 'flat', value: 0.05 }],
    desc: '【核心被动】使用雷系主动攻击积累 1 点电荷（上限 3，消耗电荷技不同步产电荷）；常驻暴击率 +5%。',
  }),
  active('thunder_mage', 'tm_a1', '雷击', 1, {
    element: 'lightning',
    targetType: 'single_enemy',
    cooldownTurns: 1,
    damageMultiplier: 1.3,
    tags: ['lightning', 'damage'],
    effects: [
      { type: 'damage', multiplier: 1.3, scalable: true },
    ],
    desc: '落雷劈击单体造成 130% 雷系法伤，并积累 1 点电荷。',
  }),
  active('thunder_mage', 'tm_a2', '连锁闪电', 1, {
    element: 'lightning',
    targetType: 'chain_enemies',
    cooldownTurns: 2,
    damageMultiplier: 1.5,
    tags: ['lightning', 'chain', 'aoe_damage'],
    effects: [
      { type: 'damage', multiplier: 1.5, chainTargets: 4, chainDecay: 0.2, scalable: true },
    ],
    desc: '首个目标 150% 雷系法伤，随后最多弹射 3 个目标（每次衰减 20%）。',
  }),
  active('thunder_mage', 'tm_a3', '电磁冲击', 10, {
    element: 'lightning',
    targetType: 'single_enemy',
    cooldownTurns: 2,
    damageMultiplier: 2.2,
    tags: ['lightning', 'damage', 'control', 'paralysis'],
    effects: [
      { type: 'damage', multiplier: 2.2, scalable: true },
      { type: 'apply_status', statusId: 'paralysis', value: 0.2, duration: 2, baseChance: 0.75 },
    ],
    desc: '高频电磁冲击造成 220% 雷系法伤，并尝试施加【麻痹】（目标直接伤害降低 20%，持续 2 回合）。',
  }),
  active('thunder_mage', 'tm_a4', '电流充能', 20, {
    element: 'lightning',
    targetType: 'self',
    cooldownTurns: 2,
    resourceGain: 2,
    tags: ['lightning', 'builder', 'charge'],
    effects: [
      { type: 'resource_gain', amount: 2 },
      { type: 'stat_buff', buffId: 'tm_charge_crit', name: '电流充能', stat: 'critRate', flat: 0.15, duration: 2 },
    ],
    desc: '快速充能获得 2 点电荷，并获得暴击率 +15%（2 回合）。',
  }),
  active('thunder_mage', 'tm_a5', '超载雷击', 30, {
    element: 'lightning',
    targetType: 'single_enemy',
    cooldownTurns: 2,
    resourceCost: { amount: 3 },
    damageMultiplier: 2.6,
    tags: ['lightning', 'burst', 'follow_up', 'consume_resource'],
    effects: [
      { type: 'damage', multiplier: 2.6, scalable: true },
      { type: 'follow_up_attack', multiplier: 0.8, scalable: true },
    ],
    desc: '消耗 3 点电荷，造成 260% 雷系法伤，并对目标追加 1 次 80% 雷系落雷（不递归触发）。',
  }),
  active('thunder_mage', 'tm_a6', '雷暴领域', 40, {
    element: 'lightning',
    targetType: 'all_enemies',
    cooldownTurns: 3,
    damageMultiplier: 1.0,
    tags: ['lightning', 'aoe_damage', 'mdef_down'],
    effects: [
      { type: 'damage', multiplier: 1.0, scalable: true },
      { type: 'stat_debuff', debuffId: 'tm_storm_mdef', name: '雷暴破魔', stat: 'magicDef', pct: 0.22, duration: 3 },
    ],
    desc: '全体造成 100% 雷系法伤，并降低敌方全体 22% 魔抗 3 回合。',
  }),
  ultimate('thunder_mage', 'tm_u1', '终极·天雷降世', 15, {
    element: 'lightning',
    targetType: 'all_enemies',
    damageMultiplier: 2.0,
    tags: ['lightning', 'aoe_damage', 'follow_up'],
    effects: [
      { type: 'damage', multiplier: 2.0, scalable: true },
      { type: 'follow_up_attack', multiplier: 1.0, primaryTargetOnly: true, scalable: true },
    ],
    desc: '【终极 100 EP】全体 200% 雷系法伤，并对主目标追加 1 次 100% 雷系天雷。',
  }),
  ultimate('thunder_mage', 'tm_u2', '终极·审判之雷', 40, {
    element: 'lightning',
    targetType: 'single_enemy',
    resourceCost: { consumeAll: true, minAmount: 0 },
    damageMultiplier: 4.2,
    tags: ['lightning', 'burst', 'consume_all_charge'],
    effects: [
      { type: 'damage', multiplier: 4.2, bonusPerResource: 0.45, scalable: true },
    ],
    desc: '【终极 100 EP】单体 420% 雷系法伤，消耗全部电荷（每点电荷额外 +45% 倍率）。',
  }),

  // ==========================================================================
  // 8. 潮汐法师 (tide_mage) — 潮湿附着、驱散与功能输出 · 元素：water · 资源：潮汐值 (0..3)
  // ==========================================================================
  passive('tide_mage', 'tdm_passive', '潮汐循环', {
    element: 'water',
    triggerEvent: 'OnActionEnd',
    passiveKind: 'tide_cycle',
    params: { maxStacks: 3, empowerBonus: 0.3 },
    modifiers: [{ stat: 'cdr', mode: 'flat', value: 0.05 }],
    desc: '【核心被动】水系技能附加【潮湿】附着并积累潮汐值（上限 3）；满层时下次技能效果 +30% 并清零；常驻冷却缩减 +5%。',
  }),
  active('tide_mage', 'tdm_a1', '水弹', 1, {
    element: 'water',
    targetType: 'single_enemy',
    cooldownTurns: 1,
    damageMultiplier: 1.15,
    tags: ['tide', 'water', 'damage', 'wet'],
    effects: [
      { type: 'damage', multiplier: 1.15, scalable: true },
      { type: 'apply_status', statusId: 'wet', duration: 3, guaranteed: true },
    ],
    desc: '发射高压水弹造成 115% 水系法伤，施加【潮湿】附着（3 回合）并推进潮汐循环。',
  }),
  active('tide_mage', 'tdm_a2', '巨浪', 1, {
    element: 'water',
    targetType: 'all_enemies',
    cooldownTurns: 3,
    damageMultiplier: 1.0,
    tags: ['tide', 'water', 'aoe_damage', 'wet'],
    effects: [
      { type: 'damage', multiplier: 1.0, scalable: true },
      { type: 'apply_status', statusId: 'wet', duration: 3, guaranteed: true },
    ],
    desc: '掀起巨浪席卷敌方全体造成 100% 水系法伤，并附加【潮湿】附着（3 回合）。',
  }),
  active('tide_mage', 'tdm_a3', '水流贯穿', 10, {
    element: 'water',
    targetType: 'same_column',
    cooldownTurns: 2,
    damageMultiplier: 2.0,
    tags: ['tide', 'water', 'column', 'damage', 'wet'],
    effects: [
      { type: 'damage', multiplier: 2.0, scalable: true },
      { type: 'apply_status', statusId: 'wet', duration: 3, guaranteed: true },
    ],
    desc: '激流洞穿同列所有敌人，各造成 200% 水系法伤并附加【潮湿】附着。',
  }),
  active('tide_mage', 'tdm_a4', '净化之泉', 20, {
    element: 'water',
    targetType: 'all_allies',
    cooldownTurns: 3,
    healAtkMultiplier: 0.55,
    healMaxHpRatio: 0.04,
    tags: ['tide', 'water', 'team_heal', 'dispel'],
    effects: [
      { type: 'dispel_status', targetScope: 'all_allies', maxCount: 1 },
      { type: 'heal', casterMagicAtkMultiplier: 0.55, targetMaxHpRatio: 0.04, scalable: true },
    ],
    desc: '召唤净化清泉为全队驱散 1 个可驱散负面状态，并提供轻度即时治疗（55% 法伤 + 4% 最大生命）。',
  }),
  active('tide_mage', 'tdm_a5', '潮汐护盾', 30, {
    element: 'water',
    targetType: 'lowest_ally',
    cooldownTurns: 2,
    shieldAtkMultiplier: 1.55,
    tags: ['tide', 'water', 'shield'],
    effects: [
      { type: 'shield', casterMagicAtkMultiplier: 1.55, duration: 3, scalable: true },
    ],
    desc: '为队友凝结基于 155% 法伤的水幕护盾，持续 3 回合。',
  }),
  active('tide_mage', 'tdm_a6', '深海漩涡', 40, {
    element: 'water',
    targetType: 'front_row',
    cooldownTurns: 3,
    damageMultiplier: 1.5,
    tags: ['tide', 'water', 'row_damage', 'vulnerable', 'wet'],
    effects: [
      { type: 'damage', multiplier: 1.5, scalable: true },
      { type: 'apply_status', statusId: 'wet', duration: 3, guaranteed: true },
      { type: 'stat_debuff', debuffId: 'tdm_vortex_vuln', name: '深海易伤', stat: 'dmgTaken', pct: 0.15, duration: 2 },
    ],
    desc: '对一排敌人造成 150% 水系法伤，附加【潮湿】与【易伤】（受到伤害 +15%，2 回合）。',
  }),
  ultimate('tide_mage', 'tdm_u1', '终极·海神之怒', 15, {
    element: 'water',
    targetType: 'all_enemies',
    damageMultiplier: 2.0,
    tags: ['tide', 'water', 'aoe_damage', 'vulnerable', 'wet'],
    effects: [
      { type: 'damage', multiplier: 2.0, scalable: true },
      { type: 'apply_status', statusId: 'wet', duration: 3, guaranteed: true },
      { type: 'stat_debuff', debuffId: 'tdm_wrath_vuln', name: '海神威压', stat: 'dmgTaken', pct: 0.18, duration: 3 },
    ],
    desc: '【终极 100 EP】全体 200% 水系法伤，附加【潮湿】并使敌方全体受到的伤害提高 18%（3 回合）。',
  }),
  ultimate('tide_mage', 'tdm_u2', '终极·无尽潮汐', 40, {
    element: 'water',
    targetType: 'all_enemies',
    damageMultiplier: 1.4,
    shieldAtkMultiplier: 1.15,
    tags: ['tide', 'water', 'aoe_damage', 'team_shield', 'wet'],
    effects: [
      { type: 'damage', multiplier: 1.4, scalable: true },
      { type: 'apply_status', statusId: 'wet', duration: 3, guaranteed: true },
      { type: 'shield', targetScope: 'all_allies', casterMagicAtkMultiplier: 1.15, duration: 3, scalable: true },
    ],
    desc: '【终极 100 EP】对敌方全体造成 140% 水系法伤与【潮湿】，同时为我方全队施加 115% 法伤护盾。',
  }),

  // ==========================================================================
  // 9. 生命祭司 (life_priest) — 持续治疗 · 资源：生机 (0..5)
  // ==========================================================================
  passive('life_priest', 'lp_passive', '生命循环', {
    triggerEvent: 'OnHeal',
    passiveKind: 'life_cycle',
    params: { maxPerCycle: 2, gainOnHot: 1 },
    modifiers: [
      { stat: 'healPower', mode: 'flat', value: 0.1 },
      { stat: 'hotPower', mode: 'flat', value: 0.1 },
    ],
    desc: '【核心被动】有效持续治疗结算时积累 1 点生机（每自身行动周期最多获 2 点，上限 5）；常驻治疗加成 +10%、HoT +10%。',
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
  active('holy_bishop', 'hb_a4', '圣光净化', 20, {
    targetType: 'debuffed_ally',
    cooldownTurns: 2,
    healAtkMultiplier: 1.4,
    tags: ['burst_heal', 'protect', 'dispel'],
    effects: [
      { type: 'dispel_status', maxCount: 2 },
      { type: 'heal', casterMagicAtkMultiplier: 1.4, scalable: true },
      { type: 'damage_reduction', buffId: 'hb_guard_dr', name: '圣光守护', value: 0.2, duration: 2 },
    ],
    desc: '净化队友最多 2 个可驱散异常状态，恢复 140% 法伤生命，并赋予 20% 短期减伤 2 回合。',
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
    tags: ['team_heal', 'emergency_heal', 'dispel'],
    effects: [
      { type: 'dispel_status', targetScope: 'all_allies', maxCount: 1 },
      { type: 'heal', casterMagicAtkMultiplier: 2.3, targetMaxHpRatio: 0.14, scalable: true },
    ],
    desc: '【终极 100 EP】神迹降临：净化全队各 1 个负面状态，并提供 230% 法伤 + 14% 最大生命的高额即时治疗。',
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
    modifiers: [
      { stat: 'cdr', mode: 'flat', value: 0.06 },
      { stat: 'effectHit', mode: 'flat', value: 0.1 },
    ],
    desc: '【核心被动】成功施加减益或驱散敌方增益时获得 1 点咒力（上限 5，诅咒扩散不同步产咒力）；常驻冷却缩减 +6%、效命 +10%。',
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
    tags: ['debuff', 'dmg_down', 'grievous_wound'],
    effects: [
      { type: 'damage', multiplier: 1.0, scalable: true },
      { type: 'stat_debuff', debuffId: 'cw_shackle_dmg', name: '灵魂枷锁', stat: 'dmgDealt', pct: 0.22, duration: 3 },
      { type: 'apply_status', statusId: 'grievous_wound', value: 0.4, duration: 2, baseChance: 0.85 },
    ],
    desc: '造成 100% 法伤，束缚目标使其伤害降低 22%（3 回合）并施加【重伤】（受疗降低 40%，2 回合）。',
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
    tags: ['damage', 'shield_break', 'dispel'],
    effects: [
      { type: 'damage', multiplier: 0.9, shieldBreakRatio: 0.5, scalable: true },
      { type: 'dispel_status', side: 'enemy', maxCount: 1 },
      { type: 'stat_debuff', debuffId: 'cw_dark_def', name: '暗蚀', stat: 'def', pct: 0.12, duration: 2 },
    ],
    desc: '造成 90% 法伤，削减目标 50% 护盾、驱散 1 个敌方增益，并附加 12% 降防（2 回合）。',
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
    modifiers: [
      { stat: 'cdr', mode: 'flat', value: 0.06 },
      { stat: 'buffPower', mode: 'flat', value: 0.08 },
    ],
    desc: '【核心被动】使用普通辅助技积累 1 枚音符（上限 3）；满层时下次辅助技增益强度 +25% 并清零；常驻冷却缩减 +6%、增益强度 +8%。',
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
    tags: ['buff', 'def_buff', 'resist_buff', 'support'],
    effects: [
      { type: 'stat_buff', buffId: 'wb_melody_def', name: '守护旋律·物', stat: 'def', pct: 0.2, duration: 3 },
      { type: 'stat_buff', buffId: 'wb_melody_mdef', name: '守护旋律·魔', stat: 'magicDef', pct: 0.2, duration: 3 },
      { type: 'apply_status', statusId: 'resist_up', targetSide: 'ally', effectResistAdd: 0.15, controlResistAdd: 0.15, duration: 3, guaranteed: true },
    ],
    desc: '奏响守护旋律：全体物抗与魔抗提高 20%、效果抵抗与控制抗性提高 15%，持续 3 回合。',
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
