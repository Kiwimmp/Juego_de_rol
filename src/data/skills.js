import {fieldSkills} from './fieldPaths.js';
import { assassinSkills } from './assassin.js';
import { knightSkills } from './knight.js';
/**
 * ============================================================================
 * 放置 RPG V8.0 —— 12 固定角色完整技能配置表
 * ----------------------------------------------------------------------------
 * - 12 个固定职业核心被动（始终生效，不占装配槽）
 * - 82 个主动技能（圣盾骑士 16 个，其他职业各 6 个，最多装备 4 个）
 * - 3 个骑士路线核心，22 个其他职业终极技能（各 2 个，Lv.15/40 解锁，最多装配 1 个，消耗 100 EP）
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
    requiresStealth: Boolean(cfg.requiresStealth),
    canCrit: cfg.canCrit !== false,
    gridRange: cfg.gridRange ?? undefined,
    gridShape: cfg.gridShape ?? undefined,
    rangeMetric: cfg.rangeMetric ?? undefined,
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
    requiresStealth: Boolean(cfg.requiresStealth),
    canCrit: cfg.canCrit !== false,
    gridRange: cfg.gridRange ?? undefined,
    gridShape: cfg.gridShape ?? undefined,
    rangeMetric: cfg.rangeMetric ?? undefined,
    desc: cfg.desc,
  });
}

const ALL_SKILLS = [
  ...knightSkills(active,passive),
  ...fieldSkills(active,passive),
  // 3. 暗影刺客 (shadow_assassin) — 单次高爆发物理输出 · 资源：杀意 (0..3)
  // ==========================================================================
  ...assassinSkills(active, passive),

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
