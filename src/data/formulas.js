import { clamp } from '../core/NumberUtils.js';
import { CLASSES, FORMATION_SLOTS, RECRUIT_CONFIG } from './classes.js';
import { ENEMY_CLASSES, ENEMY_SYNERGIES, getEnemyClassSkills } from './enemyClasses.js';
import { ENHANCE_CONFIG } from './forge.js';

/**
 * ============================================================================
 * 核心数值公式表 (Numerical Formulas - 阶段 0/1/2 结构性重标定版)
 * ----------------------------------------------------------------------------
 * 核心修复：
 * 1. 废除「5% 保底兼职全局缩放」：减伤常数 K 按内容等级指数成长，减伤率硬限 [5%, 70%]；
 * 2. 引入显式全局伤害系数 DAMAGE_SCALE，让防御/减伤/穿防/光环全周期真实有效；
 * 3. 动态关底限时 calcBossTimeLimit(stage) = min(180, 60 + 2 * stage)；
 * 4. 敌方编队强制限制最多 1 名续航位，治疗按施法者攻击力结算，禁止 maxHp 百分比续航；
 * 5. 新增基于实时 ΔDPS / ΔEHP 的装备边际评分（已达上限属性权重自动归零）。
 * ============================================================================
 */

export const DAMAGE_SCALE = 0.17;

export const BALANCE_CONSTANTS = Object.freeze({
  /** 减伤基准常数：effectiveK = DEF_K * 1.14^(contentLevel - 1)（与敌防同速成长，避免后期锁死上限） */
  DEF_K: 92,
  /** 减伤率上下限（防止防御失效或吞噬全部伤害） */
  MIN_MITIGATION: 0.05,
  MAX_MITIGATION: 0.70,
  /** 兼容旧脚本引用的保底系数（= 1 - MAX_MITIGATION） */
  MIN_DAMAGE_RATIO: 0.30,
  /** 单次伤害随机浮动范围 [0.95, 1.05] */
  DAMAGE_VARIANCE: 0.05,
  /** 攻速硬上限（避免 24h 内饱和） */
  MAX_ATTACK_SPEED: 12.0,
  /** 暴击率硬上限（从 85% 提升至 95%） */
  MAX_CRIT_RATE: 0.95,
  /** 吸血上限 */
  MAX_LIFESTEAL: 0.40,
  /** 固定减伤上限 */
  MAX_DMG_REDUCTION: 0.55,
  /** 冷却缩减 (CDR) 硬上限：最高 60% */
  MAX_CDR: 0.60,
  /** 回合制战斗：自动托管下每次单位行动的展示间隔（秒，受倍速缩放） */
  TURN_STEP_SECONDS: 0.65,
  /** 兼容旧脚本默认每关波次（实际以 STAGES 表为准） */
  WAVES_PER_STAGE: 3,
  /** 默认大关最大回合数上限（实际按 calcBossRoundLimit(stage) 动态缩放） */
  BOSS_ROUND_LIMIT: 24,
  /** 兼容旧脚本字段：大关限时基数 */
  BOSS_TIME_LIMIT: 60,
  /** 离线挂机最大累计时长（秒），默认 12 小时 */
  MAX_OFFLINE_SECONDS: 12 * 3600,
  /** 离线挂机收益效率系数 */
  OFFLINE_EFFICIENCY: 0.72,
  /** 清完一波后存活英雄回血比例（从 22% 下调至 8%，让坦克/奶妈发挥真实作用） */
  WAVE_CLEAR_HEAL_RATIO: 0.08,
  /** 清完一波后阵亡英雄复活血量比例（从 50% 下调至 25%） */
  WAVE_CLEAR_REVIVE_RATIO: 0.25,
  /** 自动推关（只刷已通关卡）的收益系数：自动 < 手动 */
  AUTO_REWARD_MUL: 0.8,
  /** 一键扫荡收益系数（相对手动战斗） */
  SWEEP_REWARD_MUL: 0.85,
  /** 扫荡冷却基础秒数 */
  SWEEP_COOLDOWN_BASE: 30,
  /** 每提高 1 关额外增加的扫荡冷却秒数 */
  SWEEP_COOLDOWN_PER_STAGE: 1.5,
  /** 扫荡冷却上限（秒） */
  SWEEP_COOLDOWN_MAX: 300,
});

/**
 * 动态关底限时：60 + 2 * stage（上限 180 秒，供离线仿真兼容使用）
 */
export function calcBossTimeLimit(stage) {
  return Math.min(180, 60 + 2 * Math.max(1, stage));
}

/**
 * 回合制大关最大回合数：20 + floor(stage / 3)（上限 45 回合）
 */
export function calcBossRoundLimit(stage) {
  return Math.min(45, 20 + Math.floor(Math.max(1, stage) / 3));
}

/**
 * 将技能基础冷却（原秒数配置）折算为回合制基础冷却回合数（2 ~ 6 回合）
 */
export function calcBaseSkillCooldownTurns(skill) {
  if (!skill || !skill.cooldown) return 1;
  return Math.max(1, Math.round(skill.cooldown / 2.2));
}

/**
 * 计算应用冷却缩减 (CDR，最高 60%) 后的实际冷却回合数（最低 1 回合）
 * @param {object} skill
 * @param {number} cdr 冷却缩减比例 [0, 0.60]
 */
export function calcEffectiveCooldownTurns(skill, cdr = 0) {
  const baseTurns = calcBaseSkillCooldownTurns(skill);
  const clampedCdr = clamp(cdr || 0, 0, BALANCE_CONSTANTS.MAX_CDR);
  return Math.max(1, Math.round(baseTurns * (1 - clampedCdr)));
}

/**
 * 将原秒数状态持续时间（护盾/嘲讽/破甲/减攻/禁疗/DoT）折算为回合数
 */
export function secToTurns(seconds) {
  if (!seconds || seconds <= 0) return 0;
  return Math.max(1, Math.round(seconds / 2.2));
}

/**
 * 指数化减伤率计算（敌我统一口径，UI 与战斗共用）
 * @param {number} effectiveDef 穿透后的有效防御
 * @param {number} contentLevel 内容等级 = min(defenderLevel, attackerLevel)
 */
export function calcMitigation(effectiveDef, contentLevel = 1) {
  const lv = Math.max(1, contentLevel);
  const effectiveK = BALANCE_CONSTANTS.DEF_K * Math.pow(1.14, lv - 1);
  const raw = Math.max(0, effectiveDef) / (Math.max(0, effectiveDef) + effectiveK);
  return clamp(raw, BALANCE_CONSTANTS.MIN_MITIGATION, BALANCE_CONSTANTS.MAX_MITIGATION);
}

export function expToNextLevel(level) {
  return Math.floor(85 * Math.pow(level, 1.45) * Math.pow(1.06, Math.max(0, level - 1)));
}

export function calcRecruitCost(currentRosterCount) {
  const extraCount = Math.max(0, currentRosterCount - 4);
  return Math.floor(RECRUIT_CONFIG.BASE_COST * Math.pow(RECRUIT_CONFIG.COST_GROWTH, extraCount));
}

export function calcReforgeCost(item) {
  const lv = Math.max(1, item?.itemLevel || 1);
  return Math.floor(45 * Math.pow(1.15, lv - 1));
}

export const SKILL_MAX_LEVEL = 10;

/**
 * 技能等级对应的角色等级门槛（Lv.1 仅需技能已解锁）
 */
export const SKILL_LEVEL_REQUIREMENTS = Object.freeze({
  1: 1,
  2: 5,
  3: 10,
  4: 15,
  5: 20,
  6: 25,
  7: 30,
  8: 40,
  9: 50,
  10: 60,
});

/**
 * 技能升级金币费用（按现有金币产出曲线标定：前期数百金币，满级约数万金币）
 * @param {number} nextSkillLevel 目标技能等级 (2..10)
 * @param {boolean} [isUltimate=false]
 */
export function calcSkillUpgradeCost(nextSkillLevel, isUltimate = false) {
  const lv = Math.max(2, Math.min(SKILL_MAX_LEVEL, Math.floor(nextSkillLevel)));
  const base = Math.round(140 * Math.pow(1.92, lv - 2));
  return isUltimate ? Math.round(base * 1.45) : base;
}

/**
 * 技能等级基础倍率系数：effective = base * (1 + 0.06 * (skillLevel - 1))，Lv.10 = 154%
 */
export function calcSkillLevelMultiplier(skillLevel = 1) {
  const lv = Math.max(1, Math.min(SKILL_MAX_LEVEL, Math.floor(skillLevel || 1)));
  return 1 + 0.06 * (lv - 1);
}

/**
 * 终极能量 (EP) 集中配置常量
 */
export const EP_CONSTANTS = Object.freeze({
  INITIAL: 0,
  MAX: 100,
  ULTIMATE_COST: 100,
  GAIN_BASIC: 15,
  GAIN_SKILL: 20,
  GAIN_DEFEND: 10,
  GAIN_FOCUS: 15,
  GAIN_DAMAGE_TAKEN: 5,
  MAX_EXTERNAL_GAIN_PER_ACTION: 35,
});

export function heroBaseStats(level, classCfg) {
  const tpl = classCfg || CLASSES.shield_knight || Object.values(CLASSES)[0];
  const baseObj = tpl.baseStats || tpl.base;
  const growthObj = tpl.growth || tpl.perLevel;
  const lv = Math.max(1, level) - 1;
  const expBoost = Math.pow(1.035, lv);
  const atk = Math.max(1, Math.round(((baseObj.atk || 10) + (growthObj.atk || 2) * lv) * expBoost));
  const def = Math.max(1, Math.round(((baseObj.def || 6) + (growthObj.def || 1.5) * lv) * expBoost));
  const isMagic = tpl.damageType === 'magic';
  const magicAtk =
    baseObj.magicAtk !== undefined
      ? Math.max(1, Math.round((baseObj.magicAtk + (growthObj.magicAtk || 1.5) * lv) * expBoost))
      : Math.max(1, Math.round(atk * (isMagic ? 1.0 : 0.55)));
  const magicDef =
    baseObj.magicDef !== undefined
      ? Math.max(1, Math.round((baseObj.magicDef + (growthObj.magicDef || 1.5) * lv) * expBoost))
      : Math.max(1, Math.round(def * (isMagic ? 1.1 : 0.85)));

  return {
    maxHp: Math.max(1, Math.round(((baseObj.maxHp || 130) + (growthObj.maxHp || 20) * lv) * expBoost)),
    atk,
    def,
    magicAtk,
    magicDef,
    critRate: baseObj.critRate ?? 0.08,
    critDmg: baseObj.critDmg ?? 1.5,
    lifesteal: baseObj.lifesteal ?? 0,
    hpRegen: (baseObj.hpRegen ?? 2.0) + (growthObj.hpRegen ?? 0.35) * lv,
    healPower: baseObj.healPower ?? 0,
    dmgReduction: baseObj.dmgReduction ?? 0,
    cdr: baseObj.cdr ?? 0,
    goldBonus: 0,
    expBonus: 0,
  };
}

/**
 * 敌方单个职业单位基础数值公式（已按新减伤 + DAMAGE_SCALE + 80 关节奏标定）
 */
/**
 * 敌方 4 人编队的槽位映射（将 monsters.js 中的 0,1 前排 / 2,3 后排映射到九宫格前排 0,1 与后排 6,7）
 */
const ENEMY_SLOT_MAP = [0, 1, 6, 7];

export function enemyUnitBaseStats(stage, classId, opts = {}) {
  const { isEliteSquad = false, isCaptain = false, slotIndex = 0 } = opts;
  const cls = ENEMY_CLASSES[classId] || ENEMY_CLASSES.bruiser;
  const mappedSlot = ENEMY_SLOT_MAP[slotIndex] ?? slotIndex;
  const formation = FORMATION_SLOTS[mappedSlot] || FORMATION_SLOTS[0];

  const s = Math.max(1, stage) - 1;
  const tierFactor = Math.pow(1.13, Math.floor(s / 10));
  const lateFactor = 1 + Math.max(0, s - 16) * 0.06;
  const hpScale = Math.pow(1.165, s) * tierFactor * lateFactor;
  const atkScale = Math.pow(1.132, s) * tierFactor * (1 + Math.max(0, s - 16) * 0.03);
  const defScale = Math.pow(1.125, s) * tierFactor;

  const eliteHpMul = isEliteSquad ? (isCaptain ? 2.45 : 1.65) : 1.0;
  const eliteAtkMul = isEliteSquad ? (isCaptain ? 1.25 : 1.1) : 1.0;
  const eliteDefMul = isEliteSquad ? (isCaptain ? 1.2 : 1.1) : 1.0;
  const rewardMul = isEliteSquad ? (isCaptain ? 2.8 : 1.6) : 1.0;

  const maxHp = Math.max(25, Math.round(145 * hpScale * cls.hpMul * eliteHpMul));
  // 修复：使用 ?? 避免配置写成 0 时被静默替换成 0.005
  const regenRatio = cls.hpRegenRatio ?? 0.002;

  return {
    level: stage,
    maxHp,
    atk: Math.max(3, Math.round(8.4 * atkScale * cls.atkMul * eliteAtkMul)),
    def: Math.max(2, Math.round(14 * defScale * cls.defMul * eliteDefMul)),
    magicAtk: Math.max(3, Math.round(8.4 * atkScale * cls.atkMul * (['arcanist', 'acolyte'].includes(classId) ? 1.0 : 0.55))),
    magicDef: Math.max(2, Math.round(14 * defScale * cls.defMul * (['arcanist', 'acolyte'].includes(classId) ? 1.1 : 0.85))),
    damageType: ['arcanist', 'acolyte'].includes(classId) ? 'magic' : 'physical',
    atkSpeed: cls.atkSpeed * (isCaptain ? 1.06 : 1.0),
    critRate: cls.critRate + (isCaptain ? 0.04 : 0),
    critDmg: cls.critDmg,
    lifesteal: cls.lifesteal || 0,
    hpRegen: Math.round(maxHp * regenRatio),
    healPower: cls.healPower || 0,
    dmgReduction: cls.dmgReduction || 0,
    threat: Math.round(cls.threatWeight * formation.threatMul * 100) / 100,
    expReward: Math.round(13 * Math.pow(1.135, s) * tierFactor * rewardMul),
    goldReward: Math.round(9 * Math.pow(1.15, s) * tierFactor * rewardMul),
  };
}

/**
 * 对敌方小队应用「个人被动 + 敌方全队光环 + 敌方羁绊 + 关底词缀」
 * 同时强制校验：同一支敌方编队最多只保留 1 名续航治疗位（其余治疗技能自动静音）
 */
export function applyEnemySquadBuffs(units, isEliteSquad, eliteAffix = null) {
  // 强制限制每队最多 1 名续航位，避免数学上不可击杀的双奶僵持
  let healerCount = 0;
  for (const u of units) {
    const hasHealSkill = (u.activeSkills || []).some(
      (sk) => sk.targetType === 'lowest_ally' || sk.targetType === 'all_allies'
    );
    if (hasHealSkill) {
      healerCount++;
      if (healerCount > 1) {
        u.activeSkills = u.activeSkills.filter(
          (sk) => sk.targetType !== 'lowest_ally' && sk.targetType !== 'all_allies'
        );
      }
    }
  }

  const activeAuras = [];
  const partyMods = [];

  for (const u of units) {
    const skills = getEnemyClassSkills(u.classId);
    for (const sk of skills) {
      if (sk.type === 'passive' && sk.scope === 'party') {
        activeAuras.push({
          ownerName: u.name,
          className: ENEMY_CLASSES[u.classId]?.name || '',
          skillName: sk.name,
          desc: sk.desc,
        });
        for (const m of sk.modifiers || []) partyMods.push(m);
      }
    }
  }

  const activeSynergies = isEliteSquad
    ? ENEMY_SYNERGIES.filter((syn) => syn.check(units))
    : [];

  const synergyMods = [];
  for (const syn of activeSynergies) {
    for (const m of syn.modifiers || []) synergyMods.push(m);
  }

  const affixMods = isEliteSquad && eliteAffix ? eliteAffix.modifiers || [] : [];

  for (const u of units) {
    const selfPassives = getEnemyClassSkills(u.classId)
      .filter((sk) => sk.type === 'passive' && sk.scope === 'self')
      .flatMap((sk) => sk.modifiers || []);

    const allMods = [...selfPassives, ...partyMods, ...synergyMods, ...affixMods];
    const pctAcc = {};
    const flatAcc = {};
    for (const m of allMods) {
      if (m.mode === 'pct') pctAcc[m.stat] = (pctAcc[m.stat] || 0) + m.value;
      else if (m.mode === 'flat') flatAcc[m.stat] = (flatAcc[m.stat] || 0) + m.value;
    }

    for (const stat of ['maxHp', 'atk', 'def', 'hpRegen']) {
      u[stat] = Math.max(1, Math.round((u[stat] + (flatAcc[stat] || 0)) * (1 + (pctAcc[stat] || 0))));
    }
    u.atkSpeed = clamp(
      (u.atkSpeed + (flatAcc.atkSpeed || 0)) * (1 + (pctAcc.atkSpeed || 0)),
      0.25,
      BALANCE_CONSTANTS.MAX_ATTACK_SPEED
    );
    u.critRate = clamp(u.critRate + (flatAcc.critRate || 0), 0, BALANCE_CONSTANTS.MAX_CRIT_RATE);
    u.critDmg = Math.max(1.1, u.critDmg + (flatAcc.critDmg || 0));
    u.hp = u.maxHp;
  }

  return { activeSynergies, activeAuras, eliteAffix: isEliteSquad ? eliteAffix : null };
}

/**
 * 统一伤害结算公式（指数化减伤 + 显式 DAMAGE_SCALE）
 */
export function calcDamage(attacker, defender, options, rng) {
  const {
    skillMultiplier = 1.0,
    defScaling = 0,
    armorPen = 0,
    attackerDmgMul = 1.0,
    defenderTakenMul = 1.0,
    attackerLevel = attacker.level || 1,
    defenderLevel = defender.level || 1,
    executeBonus = 0,
    defenderHpRatio = 1,
  } = options || {};

  const damageType = (options && options.damageType) || attacker.damageType || 'physical';
  const isMagic = damageType === 'magic';
  const attackStat = isMagic ? attacker.magicAtk || attacker.atk : attacker.atk;
  const defenseStat = isMagic ? defender.magicDef || 0 : defender.def || 0;
  const rawAtk = (attackStat * skillMultiplier + (attacker.def || 0) * defScaling) * attackerDmgMul;
  // 穿甲 = 技能自带穿甲 + 角色/光环提供的全局穿甲（对物抗/魔抗同时生效）
  const armorPenTotal = clamp(armorPen + (attacker.armorPen || 0), 0, 0.85);
  const effectiveDef = Math.max(0, defenseStat * (1 - armorPenTotal));
  const contentLevel = Math.min(Math.max(1, defenderLevel), Math.max(1, attackerLevel));
  const mitigation = calcMitigation(effectiveDef, contentLevel);
  const dmgReduction = clamp(defender.dmgReduction || 0, 0, BALANCE_CONSTANTS.MAX_DMG_REDUCTION);

  const afterDef =
    rawAtk *
    (1 - mitigation) *
    (1 - dmgReduction) *
    defenderTakenMul *
    // 斩杀：按目标已损失生命比例提高本次伤害
    (1 + Math.max(0, executeBonus) * (1 - clamp(defenderHpRatio, 0, 1)));

  const isCrit = rng.chance(clamp(attacker.critRate || 0, 0, BALANCE_CONSTANTS.MAX_CRIT_RATE));
  const critMul = isCrit ? attacker.critDmg || 1.5 : 1.0;
  const variance = 1 + (rng.float() * 2 - 1) * BALANCE_CONSTANTS.DAMAGE_VARIANCE;

  const finalDamage = Math.max(1, Math.round(afterDef * critMul * variance * DAMAGE_SCALE));
  const lifestealHeal = attacker.lifesteal > 0 ? Math.round(finalDamage * attacker.lifesteal) : 0;

  return {
    damage: finalDamage,
    isCrit,
    mitigation,
    lifestealHeal,
    breakdown: {
      damageType,
      attackStat,
      defenseStat,
      rawAtk,
      armorPenTotal,
      effectiveDef,
      mitigation,
      dmgReduction,
      afterDef,
      critMul,
      variance,
      critRate: clamp(attacker.critRate || 0, 0, BALANCE_CONSTANTS.MAX_CRIT_RATE),
      damageScale: DAMAGE_SCALE,
      finalDamage,
    },
  };
}

/**
 * 统一治疗量结算公式（受 DAMAGE_SCALE 同比例缩放，确保奶量与实际承伤在同一量纲）
 */
export function calcHeal(casterStats, targetStats, skill, rng) {
  const healAtk = Math.max(casterStats.atk || 0, casterStats.magicAtk || 0);
  const fromAtk = healAtk * (skill.healAtkMultiplier || 0) * DAMAGE_SCALE;
  const fromMaxHp = (targetStats.maxHp || 0) * (skill.healMaxHpRatio || 0);
  const powerMul = 1 + (casterStats.healPower || 0);
  const isCrit = rng.chance(clamp((casterStats.critRate || 0) * 0.75, 0, 0.6));
  const critMul = isCrit ? 1.4 : 1.0;
  const amount = Math.max(1, Math.round((fromAtk + fromMaxHp) * powerMul * critMul));
  return {
    amount,
    isCrit,
    breakdown: { healAtk, fromAtk, fromMaxHp, powerMul, critMul, amount },
  };
}

/**
 * 统一护盾量公式（与 BattleEffects 的 shield 效果完全一致）
 * raw = casterMaxHpRatio × 施法者最大生命 + casterMagicAtkMultiplier × 法攻 × DAMAGE_SCALE
 * 最终再乘 shieldPower 与外部倍率
 */
export function calcShieldAmount(casterStats, effect = {}, outerMul = 1) {
  const atk = casterStats.magicAtk || casterStats.atk || 10;
  const raw =
    (effect.casterMaxHpRatio || 0) * (casterStats.maxHp || 100) +
    (effect.casterMagicAtkMultiplier || 0) * atk * DAMAGE_SCALE;
  return Math.max(1, Math.round(raw * (outerMul || 1) * (1 + (casterStats.shieldPower || 0))));
}

/**
 * 理论期望 DPS（已计入 DAMAGE_SCALE，与真实伤害同量纲；
 * 若传入 targetMitigation，则输出「对当前关卡有效 DPS」）
 */
export function calcExpectedDps(
  stats,
  activeSkills = [],
  dmgDealtMul = 1.0,
  targetMitigation = 0,
  avgEnemyCount = 2.0
) {
  const critRate = clamp(stats.critRate, 0, BALANCE_CONSTANTS.MAX_CRIT_RATE);
  const critExpected = 1 + critRate * (stats.critDmg - 1);
  const atkStat = stats.damageType === 'magic' ? stats.magicAtk || stats.atk : stats.atk;
  const scale = DAMAGE_SCALE * (1 - clamp(targetMitigation, 0, 0.9)) * dmgDealtMul;
  const cdr = clamp(stats.cdr || 0, 0, BALANCE_CONSTANTS.MAX_CDR);

  // 回合制口径：行动速率 = atkSpeed；技能按冷却缩减后的回合周期替代普攻释放
  const dmgSkills = activeSkills.filter((sk) => sk.type === 'active' && sk.damageMultiplier > 0 && sk.cooldown > 0);
  let skillTurnShare = 0;
  let skillWeightedDmg = 0;

  for (const skill of dmgSkills) {
    const cdTurns = calcEffectiveCooldownTurns(skill, cdr);
    const freq = 1 / Math.max(1, cdTurns);
    const useShare = Math.min(1 - skillTurnShare, freq);
    if (useShare <= 0) continue;
    skillTurnShare += useShare;

    const targetFactor =
      skill.targetType === 'all_enemies'
        ? Math.max(1, avgEnemyCount)
        : skill.targetType === 'front_row'
          ? Math.min(2, Math.max(1, avgEnemyCount))
          : 1.0;
    const hits = Math.max(1, skill.hits || 1);
    const baseHit = atkStat * skill.damageMultiplier + (stats.def || 0) * (skill.defScaling || 0);
    let perCast = baseHit * hits * targetFactor * critExpected * scale;
    if ((skill.dotPctAtk || 0) > 0 && (skill.dotSeconds || 0) > 0) {
      perCast += atkStat * skill.dotPctAtk * secToTurns(skill.dotSeconds) * 1.5 * targetFactor * scale;
    }
    skillWeightedDmg += perCast * useShare;
  }

  const basicShare = Math.max(0, 1 - skillTurnShare);
  const basicDmg = atkStat * critExpected * scale;
  return basicDmg * basicShare + skillWeightedDmg;
}

/**
 * 计算当前关卡典型敌方平均减伤率（供 UI 显示「对当前关卡有效 DPS」）
 */
export function calcStageTypicalMitigation(stage, heroLevel = stage, armorPen = 0) {
  const sampleMob = enemyUnitBaseStats(stage, 'bruiser', { isEliteSquad: false, slotIndex: 0 });
  const contentLevel = Math.min(Math.max(1, stage), Math.max(1, heroLevel));
  const effectiveDef = sampleMob.def * (1 - clamp(armorPen, 0, 0.85));
  return calcMitigation(effectiveDef, contentLevel);
}

/**
 * 基于真实边际收益 (ΔDPS / ΔEHP) 的装备评分公式：
 * - 当传入 heroStats 与 breakdown 时，直接按当前角色真实面板估算该装备的边际提升，
 *   并自动将已达硬上限的属性（如满攻速/满暴击）收益置 0；
 * - 未传入 heroStats 时降级为静态职业权重评分（保证旧脚本兼容）。
 */
export function calcItemScore(item, classId = null, heroStats = null, heroLevel = 1) {
  if (!item) return 0;

  if (heroStats) {
    const cls = CLASSES[classId] || CLASSES.shield_knight || Object.values(CLASSES)[0];
    const role = cls?.role || 'physical_dps';
    const subRole = cls?.subRole || role;
    const isMagic = (heroStats.damageType || cls?.damageType) === 'magic';

    // 区分 12 角色定位权重（确保防御坦克/反击坦克/物爆/多段/法伤/持续治疗/爆发治疗/削弱辅/增益辅各有准确装备评分）
    const weightBySubRole = {
      defense_tank: { off: isMagic ? 0.45 : 0.25, ehp: 1.2, heal: 0.45, cdr: 0.72, ls: 0.25, pen: 0.15 },
      juggernaut: { off: 0.52, ehp: 1.05, heal: 0.15, cdr: 0.55, ls: 1.15, pen: 0.3 },
      burst_physical: { off: 1.15, ehp: 0.2, heal: 0, cdr: 0.65, ls: 0.7, pen: 1.15 },
      multi_hit_physical: { off: 1.1, ehp: 0.26, heal: 0, cdr: 0.72, ls: 0.8, pen: 0.9 },
      frost_mage: { off: 0.95, ehp: 0.28, heal: 0.15, cdr: 0.8, ls: 0.15, pen: 0.9 },
      flame_mage: { off: 1.18, ehp: 0.18, heal: 0, cdr: 0.7, ls: 0.1, pen: 0.95 },
      thunder_mage: { off: 1.12, ehp: 0.22, heal: 0, cdr: 0.85, ls: 0.1, pen: 0.9 },
      tide_mage: { off: 0.88, ehp: 0.35, heal: 0.45, cdr: 0.85, ls: 0.1, pen: 0.65 },
      hot_healer: { off: 0.68, ehp: 0.55, heal: 1.15, cdr: 1.05, ls: 0, pen: 0 },
      burst_healer: { off: 0.72, ehp: 0.5, heal: 1.25, cdr: 1.05, ls: 0, pen: 0 },
      debuff_support: { off: 0.58, ehp: 0.52, heal: 0.1, cdr: 1.2, ls: 0.1, pen: 0.3 },
      buff_support: { off: 0.5, ehp: 0.56, heal: 0.2, cdr: 1.25, ls: 0.1, pen: 0.1 },
    };
    const w = weightBySubRole[subRole] || { off: 1.0, ehp: 0.25, heal: 0, cdr: 0.65, ls: 0.5, pen: 0.6 };

    const curAtkStat = isMagic ? heroStats.magicAtk || heroStats.atk || 1 : heroStats.atk || 1;
    const curDefEff = (heroStats.def || 1) * 0.6 + (heroStats.magicDef || heroStats.def || 1) * 0.4;
    const curMit = calcMitigation(curDefEff, heroLevel);
    const curEhp = (heroStats.maxHp || 1) / Math.max(0.15, 1 - curMit);
    const curCritFactor = 1 + clamp(heroStats.critRate || 0, 0, BALANCE_CONSTANTS.MAX_CRIT_RATE) * ((heroStats.critDmg || 1.5) - 1);
    const curOffense = Math.max(1, curAtkStat * curCritFactor);

    let dAtkFlat = 0, dAtkPct = 0;
    let dHpFlat = 0, dHpPct = 0;
    let dDefFlat = 0, dDefPct = 0;
    let dCritRate = 0, dCritDmg = 0;
    let dLifesteal = 0, dCdr = 0, dHealPower = 0, dArmorPen = 0, dUtil = 0;

    const enhanceMul = 1 + (item.enhanceLevel || 0) * ENHANCE_CONFIG.PRIMARY_BONUS_PER_LEVEL;
    for (const m of item.modifiers || []) {
      const val = m.isPrimary ? m.value * enhanceMul : m.value;
      if (m.stat === 'atk') {
        if (!isMagic) m.mode === 'pct' ? (dAtkPct += val) : (dAtkFlat += val);
        else if (subRole === 'buff_support') m.mode === 'pct' ? (dAtkPct += val * 0.35) : (dAtkFlat += val * 0.35);
      } else if (m.stat === 'magicAtk') {
        if (isMagic) m.mode === 'pct' ? (dAtkPct += val) : (dAtkFlat += val);
        else if (subRole === 'defense_tank') m.mode === 'pct' ? (dAtkPct += val * 0.4) : (dAtkFlat += val * 0.4);
      } else if (m.stat === 'maxHp') m.mode === 'pct' ? (dHpPct += val) : (dHpFlat += val);
      else if (m.stat === 'def') m.mode === 'pct' ? (dDefPct += val * 0.6) : (dDefFlat += val * 0.6);
      else if (m.stat === 'magicDef') m.mode === 'pct' ? (dDefPct += val * 0.4) : (dDefFlat += val * 0.4);
      else if (m.stat === 'critRate') dCritRate += val;
      else if (m.stat === 'critDmg') dCritDmg += val;
      else if (m.stat === 'lifesteal') dLifesteal += val;
      else if (m.stat === 'cdr') dCdr += val;
      else if (m.stat === 'healPower') dHealPower += val;
      else if (m.stat === 'armorPen') dArmorPen += val;
      else if (['effectResist','controlResist','dotDamageReduction'].includes(m.stat)) dUtil += val * w.ehp * 2;
      else if (['hotPower','shieldPower'].includes(m.stat)) dHealPower += val;
      else if (['buffPower','buffDurationBonus'].includes(m.stat) && subRole === 'buff_support') dUtil += val * 2;
      else if (m.stat === 'debuffPower' && subRole === 'debuff_support') dUtil += val * 3;
      else if (m.stat === 'dotDamageBonus' && subRole === 'flame_mage') dUtil += val * 2;
      else if (['effectHit','controlPower'].includes(m.stat)) dUtil += val * (['debuff_support','frost_mage'].includes(subRole) ? 3 : 1);
      else if (m.stat === 'goldBonus' || m.stat === 'expBonus') dUtil += val;
    }

    const newAtk = curAtkStat + dAtkFlat + curAtkStat * dAtkPct;
    const newCr = clamp((heroStats.critRate || 0) + dCritRate, 0, BALANCE_CONSTANTS.MAX_CRIT_RATE);
    const newCd = (heroStats.critDmg || 1.5) + dCritDmg;
    const newOffense = newAtk * (1 + newCr * (newCd - 1));
    const dpsGainRatio = (newOffense - curOffense) / curOffense;

    const newHp = (heroStats.maxHp || 1) + dHpFlat + (heroStats.maxHp || 1) * dHpPct;
    const newDef = curDefEff + dDefFlat + curDefEff * dDefPct;
    const newMit = calcMitigation(newDef, heroLevel);
    const newEhp = newHp / Math.max(0.15, 1 - newMit);
    const ehpGainRatio = (newEhp - curEhp) / curEhp;

    const effectiveLsGain =
      clamp((heroStats.lifesteal || 0) + dLifesteal, 0, BALANCE_CONSTANTS.MAX_LIFESTEAL) -
      clamp(heroStats.lifesteal || 0, 0, BALANCE_CONSTANTS.MAX_LIFESTEAL);

    const curCdr = clamp(heroStats.cdr || 0, 0, BALANCE_CONSTANTS.MAX_CDR);
    const newCdr = clamp(curCdr + dCdr, 0, BALANCE_CONSTANTS.MAX_CDR);
    const cdrGainRatio = (1 / (1 - newCdr) - 1 / (1 - curCdr)) / (1 / (1 - curCdr));

    const curHealFactor = 1 + (heroStats.healPower || 0);
    const healGainRatio = dHealPower > 0 ? dHealPower / curHealFactor : 0;

    const totalValue =
      dpsGainRatio * w.off +
      ehpGainRatio * w.ehp +
      healGainRatio * w.heal +
      cdrGainRatio * w.cdr +
      effectiveLsGain * w.ls +
      dArmorPen * w.pen +
      dUtil * 0.22;

    return Math.max(1, Math.round(totalValue * 10000 + (item.itemLevel || 1) * 5));
  }

  // 静态降级权重（背包未绑定具体英雄时展示用）
  const defaultWeights = {
    atk: 4.5,
    maxHp: 0.45,
    def: 2.2,
    magicAtk: 4.5,
    magicDef: 1.8,
    critRate: 300,
    critDmg: 100,
    cdr: 260,
    lifesteal: 220,
    healPower: 300,
    shieldPower: 260,
    hotPower: 260,
    armorPen: 280,
    effectHit: 180,
    effectResist: 180,
    controlPower: 220,
    controlResist: 200,
    debuffPower: 220,
    buffPower: 220,
    dotDamageBonus: 220,
    hpRegen: 3.0,
    atkPct: 260,
    magicAtkPct: 260,
    maxHpPct: 160,
    defPct: 140,
    magicDefPct: 140,
    goldBonus: 80,
    expBonus: 90,
  };
  const classWeights = classId && CLASSES[classId]?.statWeights ? CLASSES[classId].statWeights : null;
  const enhanceMul = 1 + (item.enhanceLevel || 0) * ENHANCE_CONFIG.PRIMARY_BONUS_PER_LEVEL;
  let score = 0;
  for (const mod of item.modifiers || []) {
    const key = mod.mode === 'pct' ? `${mod.stat}Pct` : mod.stat;
    const w =
      (classWeights && (classWeights[key] ?? classWeights[mod.stat])) ??
      defaultWeights[key] ??
      defaultWeights[mod.stat] ??
      1;
    const effVal = mod.isPrimary ? mod.value * enhanceMul : mod.value;
    score += effVal * w;
  }
  return Math.round(score + (item.itemLevel || 1) * 2);
}

export function calcUpgradeCost(baseCost, growthRate, currentLevel) {
  return Math.floor(baseCost * Math.pow(growthRate, currentLevel));
}

export function calcOfflineSummary(rawSeconds, partyEffectiveDps, avgGoldBonus, avgExpBonus, sampleEnemy) {
  const effectiveSeconds = Math.min(Math.max(0, rawSeconds), BALANCE_CONSTANTS.MAX_OFFLINE_SECONDS);
  const effectiveDps = Math.max(1, partyEffectiveDps);
  const secondsPerKill = sampleEnemy.maxHp / effectiveDps + 0.3;
  const kills = Math.floor((effectiveSeconds * BALANCE_CONSTANTS.OFFLINE_EFFICIENCY) / secondsPerKill);

  const exp = Math.round(kills * sampleEnemy.expReward * (1 + avgExpBonus));
  const gold = Math.round(kills * sampleEnemy.goldReward * (1 + avgGoldBonus));

  return {
    rawSeconds,
    effectiveSeconds,
    capped: rawSeconds > BALANCE_CONSTANTS.MAX_OFFLINE_SECONDS,
    kills,
    exp,
    gold,
    estimatedDps: effectiveDps,
  };
}
