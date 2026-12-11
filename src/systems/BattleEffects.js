/**
 * ============================================================================
 * 放置 RPG V8.0 —— 统一战斗效果处理器、职业资源与终极能量 (EP) 管理器
 * ----------------------------------------------------------------------------
 * - 统一管理 12 角色的职业专属资源 (get/gain/consume/canConsume/reset)；
 * - 统一管理终极能量 EP (0..100，集中常量 EP_CONSTANTS)；
 * - 统一提供 19 种轻量级战斗效果处理器注册表，全部经由 calcDamage / calcHeal 结算；
 * - 严格事件粒度与防递归护栏：
 *   * 每自身行动周期反击最多 2 次，反击绝不触发反击；
 *   * 每次主动行动追击最多 1 次，追击绝不触发追击；
 *   * 伤害分担绝不递归；
 *   * 每名角色每场战斗最多被复活 1 次、触发免死 1 次；
 *   * 同名增益/减益/持续治疗默认刷新而非无限叠加；
 *   * 多段/AOE/反击/追击/HoT 绝不重复产生行动级 EP。
 * ============================================================================
 */

import { clamp } from '../core/NumberUtils.js';
import { CHARACTERS, getCharacterById } from '../data/characters.js';
import { BALANCE_CONSTANTS, DAMAGE_SCALE, EP_CONSTANTS } from '../data/formulas.js';
import { getPassiveSkillByCharacter } from '../data/skills.js';
import { getPassiveTalentModifiers } from '../data/skillTrees.js';

export const BATTLE_GUARDRAILS = Object.freeze({
  MAX_COUNTERS_PER_CYCLE: 2,
  MAX_FOLLOW_UPS_PER_ACTION: 1,
  MAX_REVIVES_PER_BATTLE: 1,
  MAX_DEATH_PREV_PER_BATTLE: 1,
  MAX_STAT_BUFF_PCT: 0.6,
  MAX_STAT_DEBUFF_PCT: 0.45,
  MAX_DMG_AMP: 0.55,
  MAX_EXTERNAL_CD_REDUCE_PER_CYCLE: 1,
});

// ==================== 职业专属资源统一 API ====================

export function getResourceConfig(characterId) {
  return getCharacterById(characterId)?.resourceConfig || null;
}

export function getResourceMax(characterId) {
  return getResourceConfig(characterId)?.max || 0;
}

export function getResource(rt) {
  if (!rt) return 0;
  return Math.max(0, rt.resource || 0);
}

export function resetResource(rt) {
  if (!rt) return 0;
  rt.resource = 0;
  rt.resourceGainedThisCycle = 0;
  return 0;
}

export function gainResource(rt, characterId, amount, opts = {}) {
  if (!rt || !amount || amount <= 0) return 0;
  const max = getResourceMax(characterId);
  if (max <= 0) return 0;
  let delta = amount;
  if (opts.maxPerCycle !== undefined) {
    const used = rt.resourceGainedThisCycle || 0;
    const room = Math.max(0, opts.maxPerCycle - used);
    delta = Math.min(delta, room);
  }
  if (delta <= 0) return 0;
  const before = Math.max(0, rt.resource || 0);
  const next = Math.min(max, before + delta);
  const actual = Math.max(0, next - before);
  rt.resource = next;
  if (opts.countCycle) {
    rt.resourceGainedThisCycle = (rt.resourceGainedThisCycle || 0) + actual;
  }
  return actual;
}

export function canConsumeResource(rt, costSpec) {
  if (!costSpec) return true;
  const cur = getResource(rt);
  if (costSpec.consumeAll) {
    return cur >= (costSpec.minAmount ?? 0);
  }
  return cur >= (costSpec.amount || 0);
}

export function consumeResource(rt, costSpec) {
  if (!rt || !costSpec) return 0;
  const cur = getResource(rt);
  if (costSpec.consumeAll) {
    if (cur < (costSpec.minAmount ?? 0)) return 0;
    rt.resource = 0;
    return cur;
  }
  const need = Math.max(0, costSpec.amount || 0);
  if (cur < need) return 0;
  rt.resource = Math.max(0, cur - need);
  return need;
}

// ==================== 终极能量 (EP) 统一 API ====================

export function getEp(rt) {
  if (!rt) return 0;
  return clamp(rt.ep || 0, 0, EP_CONSTANTS.MAX);
}

export function resetEp(rt) {
  if (!rt) return 0;
  rt.ep = EP_CONSTANTS.INITIAL;
  rt.epTakenThisCycle = false;
  return rt.ep;
}

export function canConsumeEp(rt, cost = EP_CONSTANTS.ULTIMATE_COST) {
  return getEp(rt) >= (cost || 0);
}

export function consumeEp(rt, cost = EP_CONSTANTS.ULTIMATE_COST) {
  if (!rt) return 0;
  const need = Math.max(0, cost || 0);
  const cur = getEp(rt);
  if (cur < need) return 0;
  rt.ep = Math.max(0, cur - need);
  return need;
}

/**
 * 严格按事件粒度发放 EP：
 * - sourceType = 'action' | 'damage_taken' | 'external'
 * - 反击('counter')、追击('follow_up')、持续治疗('hot')、多段附加段绝不产生 EP
 */
export function gainEp(rt, amount, sourceType = 'action') {
  if (!rt || !amount || amount <= 0) return 0;
  if (sourceType === 'counter' || sourceType === 'follow_up' || sourceType === 'hot') return 0;
  let delta = amount;
  if (sourceType === 'damage_taken') {
    if (rt.epTakenThisCycle) return 0;
    rt.epTakenThisCycle = true;
  } else if (sourceType === 'external') {
    delta = Math.min(delta, EP_CONSTANTS.MAX_EXTERNAL_GAIN_PER_ACTION);
  }
  const before = getEp(rt);
  const next = Math.min(EP_CONSTANTS.MAX, before + delta);
  rt.ep = next;
  return Math.max(0, next - before);
}

// ==================== Buff / Debuff / HoT 刷新与汇总工具 ====================

export function upsertBuff(list, buff) {
  if (!Array.isArray(list) || !buff) return;
  const idx = list.findIndex((b) => b.id === buff.id);
  if (idx >= 0) {
    list[idx] = {
      ...list[idx],
      ...buff,
      duration: Math.max(list[idx].duration || 0, buff.duration || 1),
      pct: Math.max(list[idx].pct || 0, buff.pct || 0),
      flat: Math.max(list[idx].flat || 0, buff.flat || 0),
      value: Math.max(list[idx].value || 0, buff.value || 0),
    };
  } else {
    list.push({ ...buff });
  }
}

export function upsertHot(list, hot) {
  if (!Array.isArray(list) || !hot) return;
  const idx = list.findIndex((h) => h.id === hot.id && h.casterId === hot.casterId);
  if (idx >= 0) {
    list[idx] = {
      ...hot,
      duration: Math.max(list[idx].duration || 0, hot.duration || 1),
    };
  } else {
    list.push({ ...hot });
  }
}

/**
 * 汇总英雄当前生效的战斗临时增益（受硬上限保护）
 */
export function computeHeroRuntimeModifiers(rt) {
  const res = {
    atkPct: 0,
    magicAtkPct: 0,
    defPct: 0,
    magicDefPct: 0,
    critRateFlat: 0,
    dmgReductionFlat: 0,
    dmgAmp: 0,
    healingReceivedPct: 0,
  };
  if (!rt) return res;
  for (const b of rt.buffs || []) {
    if ((b.duration || 0) <= 0) continue;
    if (b.kind === 'stat_buff') {
      if (b.stat === 'atk') res.atkPct += b.pct || 0;
      else if (b.stat === 'magicAtk') res.magicAtkPct += b.pct || 0;
      else if (b.stat === 'def') res.defPct += b.pct || 0;
      else if (b.stat === 'magicDef') res.magicDefPct += b.pct || 0;
      else if (b.stat === 'critRate') res.critRateFlat += b.flat || 0;
      else if (b.stat === 'healingReceived') res.healingReceivedPct += b.pct || 0;
    } else if (b.kind === 'damage_reduction') {
      res.dmgReductionFlat += b.value || 0;
    } else if (b.kind === 'damage_amplification') {
      res.dmgAmp += b.value || 0;
    }
  }
  res.atkPct = clamp(res.atkPct, 0, BATTLE_GUARDRAILS.MAX_STAT_BUFF_PCT);
  res.magicAtkPct = clamp(res.magicAtkPct, 0, BATTLE_GUARDRAILS.MAX_STAT_BUFF_PCT);
  res.defPct = clamp(res.defPct, 0, BATTLE_GUARDRAILS.MAX_STAT_BUFF_PCT);
  res.magicDefPct = clamp(res.magicDefPct, 0, BATTLE_GUARDRAILS.MAX_STAT_BUFF_PCT);
  res.dmgReductionFlat = clamp(res.dmgReductionFlat, 0, 0.55);
  res.dmgAmp = clamp(res.dmgAmp, 0, BATTLE_GUARDRAILS.MAX_DMG_AMP);
  res.healingReceivedPct = clamp(res.healingReceivedPct, 0, 0.6);
  return res;
}

/**
 * 汇总敌方当前生效的战斗临时削弱（受硬上限保护）
 */
export function computeEnemyDebuffModifiers(enemy) {
  const res = {
    atkDownPct: enemy?.atkDownPct || 0,
    defDownPct: enemy?.defDownPct || 0,
    magicDefDownPct: 0,
    dmgDealtDownPct: 0,
    dmgTakenUpPct: 0,
    activeDebuffCount: 0,
  };
  if (!enemy) return res;
  for (const d of enemy.debuffs || []) {
    if ((d.duration || 0) <= 0) continue;
    res.activeDebuffCount += 1;
    if (d.stat === 'atk') res.atkDownPct += d.pct || 0;
    else if (d.stat === 'def') res.defDownPct += d.pct || 0;
    else if (d.stat === 'magicDef') res.magicDefDownPct += d.pct || 0;
    else if (d.stat === 'dmgDealt') res.dmgDealtDownPct += d.pct || 0;
    else if (d.stat === 'dmgTaken') res.dmgTakenUpPct += d.pct || 0;
  }
  res.atkDownPct = clamp(res.atkDownPct, 0, BATTLE_GUARDRAILS.MAX_STAT_DEBUFF_PCT);
  res.defDownPct = clamp(res.defDownPct, 0, BATTLE_GUARDRAILS.MAX_STAT_DEBUFF_PCT);
  res.magicDefDownPct = clamp(res.magicDefDownPct, 0, BATTLE_GUARDRAILS.MAX_STAT_DEBUFF_PCT);
  res.dmgDealtDownPct = clamp(res.dmgDealtDownPct, 0, 0.4);
  res.dmgTakenUpPct = clamp(res.dmgTakenUpPct, 0, BATTLE_GUARDRAILS.MAX_DMG_AMP);
  return res;
}

/**
 * 消耗掉标记了 consumeOnAttack 的单次攻击增益（如致命准备、暗影隐匿、极限蓄力、烈焰蓄积、胜利序曲）
 */
export function consumeAttackTriggeredBuffs(rt) {
  if (!rt || !Array.isArray(rt.buffs)) return;
  rt.buffs = rt.buffs.filter((b) => !b.consumeOnAttack);
}

// ==================== 12 角色核心被动统一事件分发 ====================

export function getHeroPassiveMeta(hero) {
  const charId = hero?.characterId || hero?.classId;
  const passive = getPassiveSkillByCharacter(charId);
  if (!passive) return { passive: null, mods: {} };
  const mods = getPassiveTalentModifiers(hero, passive.id);
  return { passive, mods };
}

/**
 * 事件驱动职业被动分发（替代 CombatSystem 中的硬编码 if/else）
 */
export function dispatchHeroPassive(combat, state, eventType, ctx) {
  const { member, rt } = ctx;
  if (!member?.hero || !rt) return;
  const hero = member.hero;
  const charId = hero.characterId || hero.classId;
  const { passive, mods } = getHeroPassiveMeta(hero);
  if (!passive) return;

  switch (passive.passiveKind) {
    // 1. 圣盾骑士：承伤或保护队友获守护值（每周期上限受限）
    case 'guard_oath': {
      if (eventType === 'OnDamageTaken' || eventType === 'OnProtectAlly') {
        const cap = (passive.params.maxPerCycle || 2) + Math.floor(mods.maxPerCycle || 0);
        gainResource(rt, charId, 1, { maxPerCycle: cap, countCycle: true });
      }
      break;
    }
    // 2. 狂战守卫：实际损失生命值产怒气（护盾吸收不产怒）
    case 'fury_blood': {
      if (eventType === 'OnDamageTaken' && (ctx.hpLost || 0) > 0 && (ctx.maxHp || 0) > 0) {
        const lostPct = (ctx.hpLost / ctx.maxHp) * 100;
        const rate = (passive.params.ragePer10PctHpLost || 15) * (1 + (mods.rageMul || 0));
        const minGain = (passive.params.minRageOnHpLoss || 8) + Math.floor(mods.minRageBonus || 0);
        const gain = Math.max(minGain, Math.round((lostPct / 10) * rate));
        gainResource(rt, charId, gain);
      }
      break;
    }
    // 3. 影刃刺客：主动攻击积累 1 杀意；击杀按天赋返还
    case 'hunting_instinct': {
      if (eventType === 'OnActionEnd' && ctx.didAttack && !ctx.consumedResource && ctx.skill?.type !== 'ultimate') {
        gainResource(rt, charId, 1);
      } else if (eventType === 'OnKill' && (mods.killRefund || 0) > 0) {
        gainResource(rt, charId, 1);
        gainEp(rt, Math.min(15, 5 * Math.floor(mods.killRefund)), 'external');
      }
      break;
    }
    // 4. 连击武者：普攻获得 1 点蓄势；高耗连击按天赋概率返还 1 点
    case 'build_momentum': {
      if (eventType === 'OnActionEnd') {
        if (ctx.actionType === 'basic') {
          const bonus = 1 + Math.floor((mods.basicMomentumBonus || 0) + 1e-6);
          gainResource(rt, charId, bonus);
        } else if ((ctx.consumedAmount || 0) >= 3 && (mods.comboRefundChance || 0) > 0) {
          if (combat.rng.chance(Math.min(1, mods.comboRefundChance))) {
            gainResource(rt, charId, 1);
          }
        }
      }
      break;
    }
    // 5. 冰霜法师：冰系伤害技能积累寒能
    case 'frost_accum': {
      if (
        eventType === 'OnActionEnd' &&
        ctx.didAttack &&
        !ctx.consumedResource &&
        ctx.skill?.type === 'active' &&
        ctx.skill.tags?.includes('ice')
      ) {
        gainResource(rt, charId, 1);
      }
      break;
    }
    // 6. 烈焰法师：主动火系攻击积累热能；消耗 ≥3 热能按天赋概率保留 1 余热
    case 'eternal_flame': {
      if (eventType === 'OnActionEnd') {
        if (
          ctx.didAttack &&
          !ctx.consumedResource &&
          ctx.skill?.type === 'active' &&
          ctx.skill.tags?.includes('fire')
        ) {
          gainResource(rt, charId, 1);
        } else if ((ctx.consumedAmount || 0) >= 3 && (mods.heatRefundChance || 0) > 0) {
          if (combat.rng.chance(Math.min(1, mods.heatRefundChance))) {
            gainResource(rt, charId, 1);
          }
        }
      }
      break;
    }
    // 7. 雷霆法师：雷系主动攻击积累电荷
    case 'overload_charge': {
      if (
        eventType === 'OnActionEnd' &&
        ctx.didAttack &&
        !ctx.consumedResource &&
        ctx.skill?.type === 'active' &&
        ctx.skill.tags?.includes('lightning')
      ) {
        gainResource(rt, charId, 1);
      }
      break;
    }
    // 8. 潮汐法师：普通主动技积累潮汐值（满层在施放前消耗增幅）
    case 'tide_cycle': {
      if (eventType === 'OnActionEnd' && ctx.skill?.type === 'active' && !ctx.tideEmpowered) {
        gainResource(rt, charId, 1);
      }
      break;
    }
    // 9. 生命祭司：有效持续治疗积累生机（每周期上限受限）
    case 'life_cycle': {
      if (eventType === 'OnHotTick' && (ctx.actualHeal || 0) > 0) {
        const cap = (passive.params.maxPerCycle || 2) + Math.floor(mods.maxPerCycle || 0);
        gainResource(rt, charId, 1, { maxPerCycle: cap, countCycle: true });
      }
      break;
    }
    // 10. 圣光主教：主动治疗低于 35%（+天赋）生命队友获圣辉
    case 'divine_grace': {
      if (eventType === 'OnHeal' && ctx.isActiveSkill) {
        const thresh = (passive.params.lowHpThreshold || 0.35) + (mods.thresholdAdd || 0);
        if ((ctx.targetRatioBefore ?? 1) < thresh) {
          gainResource(rt, charId, 1);
        } else if ((ctx.targetRatioBefore ?? 1) < 0.6 && (mods.midHpRadianceChance || 0) > 0) {
          if (combat.rng.chance(Math.min(1, mods.midHpRadianceChance))) {
            gainResource(rt, charId, 1);
          }
        }
      }
      break;
    }
    // 11. 诅咒术士：成功施加属性削弱积累咒力
    case 'curse_resonance': {
      if (eventType === 'OnActionEnd' && ctx.appliedDebuff && !ctx.consumedResource) {
        gainResource(rt, charId, 1);
      }
      break;
    }
    // 12. 战歌吟游者：普通辅助技积累音符（满层在施放前消耗增幅）
    case 'melody_resonance': {
      if (eventType === 'OnActionEnd' && ctx.skill?.type === 'active' && ctx.skill.tags?.includes('support')) {
        if (!ctx.melodyEmpowered) {
          gainResource(rt, charId, 1);
        }
      }
      break;
    }
    default:
      break;
  }
}

// ==================== 19 种标准战斗效果注册表执行器 ====================

/**
 * 解析技能目标集合（敌人 / 存活队友 / 阵亡队友 / 同列 / 一排 / 连锁）
 */
export function resolveSkillTargets(combat, member, skill, activeMembers, preferredEnemyUid = null) {
  const aliveEnemies = combat.enemies.filter((e) => e.alive);
  const aliveAllies = activeMembers.filter((m) => m.hero.alive);
  const deadAllies = activeMembers.filter((m) => !m.hero.alive);

  switch (skill.targetType) {
    case 'self':
      return { side: 'hero', targets: [member] };
    case 'all_allies':
      return { side: 'hero', targets: aliveAllies };
    case 'other_allies':
      return { side: 'hero', targets: aliveAllies.filter((m) => m.hero.id !== member.hero.id) };
    case 'dead_ally': {
      const eligible = deadAllies.filter((m) => !combat.revivedOnce?.[m.hero.id]);
      return { side: 'hero', targets: eligible.length > 0 ? [eligible[0]] : [] };
    }
    case 'lowest_ally': {
      if (aliveAllies.length === 0) return { side: 'hero', targets: [] };
      const sorted = [...aliveAllies].sort((a, b) => {
        const sa = combat.statSystem.getHeroStats(a.hero.id);
        const sb = combat.statSystem.getHeroStats(b.hero.id);
        const ra = sa?.maxHp ? a.hero.hp / sa.maxHp : 1;
        const rb = sb?.maxHp ? b.hero.hp / sb.maxHp : 1;
        return ra - rb;
      });
      return { side: 'hero', targets: [sorted[0]] };
    }
    case 'single_ally': {
      // 辅助单体增益优先选择高输出队友（排除自己优先；若无则选自己）
      const others = aliveAllies.filter((m) => m.hero.id !== member.hero.id);
      const pool = others.length > 0 ? others : aliveAllies;
      const sorted = [...pool].sort((a, b) => {
        const ra = CHARACTERS[a.hero.characterId]?.roleGroup === 'dps' ? 0 : 1;
        const rb = CHARACTERS[b.hero.characterId]?.roleGroup === 'dps' ? 0 : 1;
        if (ra !== rb) return ra - rb;
        const sa = combat.statSystem.getHeroStats(a.hero.id);
        const sb = combat.statSystem.getHeroStats(b.hero.id);
        return (sb?.effectiveDps || 0) - (sa?.effectiveDps || 0);
      });
      return { side: 'hero', targets: sorted.length > 0 ? [sorted[0]] : [] };
    }
    case 'all_enemies':
      return { side: 'enemy', targets: aliveEnemies };
    case 'front_row': {
      const front = aliveEnemies.filter((e) => e.formation?.row === 'front');
      if (front.length > 0) return { side: 'enemy', targets: front };
      const mid = aliveEnemies.filter((e) => e.formation?.row === 'mid');
      return { side: 'enemy', targets: mid.length > 0 ? mid : aliveEnemies };
    }
    case 'back_row_single': {
      const primary = combat._resolveHeroTarget(preferredEnemyUid, true);
      return { side: 'enemy', targets: primary ? [primary] : [] };
    }
    case 'same_column': {
      const primary = combat._resolveHeroTarget(preferredEnemyUid, false);
      if (!primary) return { side: 'enemy', targets: [] };
      const lane = primary.formation?.lane ?? (primary.gridIndex % 3);
      const colTargets = aliveEnemies.filter((e) => (e.formation?.lane ?? (e.gridIndex % 3)) === lane);
      return { side: 'enemy', targets: colTargets.length > 0 ? colTargets : [primary] };
    }
    case 'chain_enemies': {
      const primary = combat._resolveHeroTarget(preferredEnemyUid, false);
      if (!primary) return { side: 'enemy', targets: [] };
      const rest = aliveEnemies.filter((e) => e.uid !== primary.uid);
      return { side: 'enemy', targets: [primary, ...rest].slice(0, 4) };
    }
    case 'single_enemy':
    default: {
      const primary = combat._resolveHeroTarget(preferredEnemyUid, false);
      return { side: 'enemy', targets: primary ? [primary] : [] };
    }
  }
}

/**
 * 按 12 步标准流程执行技能全部效果（调用方已完成合法性检查、资源扣除与 EP 扣除）
 */
export function executeSkillEffects(combat, state, ctx) {
  const { member, heroStats, rt, skill, activeMembers, preferredEnemyUid, consumedResourceAmount } = ctx;
  const charId = member.hero.characterId || member.hero.classId;
  const { passive, mods: passiveMods } = getHeroPassiveMeta(member.hero);

  // 检查潮汐循环 / 旋律共鸣 满层增幅（施放前消费满层资源）
  let tideEmpowerMul = 1.0;
  let tideEmpowered = false;
  if (passive?.passiveKind === 'tide_cycle' && getResource(rt) >= getResourceMax(charId)) {
    const bonus = (passive.params.empowerBonus || 0.3) + (passiveMods.empowerBonusAdd || 0);
    tideEmpowerMul = 1 + bonus;
    rt.resource = 0;
    tideEmpowered = true;
    if ((passiveMods.empowerEpBonus || 0) > 0) {
      gainEp(rt, Math.floor(passiveMods.empowerEpBonus), 'external');
    }
  }

  let melodyEmpowerMul = 1.0;
  let melodyEmpowered = false;
  if (
    passive?.passiveKind === 'melody_resonance' &&
    skill.tags?.includes('support') &&
    getResource(rt) >= getResourceMax(charId)
  ) {
    const bonus = (passive.params.empowerBonus || 0.25) + (passiveMods.empowerBonusAdd || 0);
    melodyEmpowerMul = 1 + bonus;
    rt.resource = 0;
    melodyEmpowered = true;
  }

  const resolved = resolveSkillTargets(combat, member, skill, activeMembers, preferredEnemyUid);
  let didAttack = false;
  let appliedDebuff = false;
  let followUpsUsed = 0;
  let primaryEnemyTarget = resolved.side === 'enemy' ? resolved.targets[0] || null : null;

  for (const ef of skill.effects || []) {
    switch (ef.type) {
      // 1. 单段 / 范围 / 连锁伤害
      case 'damage': {
        const enemies = resolved.side === 'enemy' ? resolved.targets : combat.enemies.filter((e) => e.alive).slice(0, 1);
        if (enemies.length === 0) break;
        const baseMul =
          (ef.multiplier || 1.0) +
          (ef.bonusPerResource || 0) * (consumedResourceAmount || 0) +
          (charId === 'frost_mage' && consumedResourceAmount > 0 ? (passiveMods.frostBurstBonus || 0) * consumedResourceAmount : 0) +
          (charId === 'flame_mage' && consumedResourceAmount > 0 ? (passiveMods.heatBurstBonus || 0) * consumedResourceAmount : 0) +
          (charId === 'thunder_mage' && skill.id === 'tm_u2' && consumedResourceAmount > 0
            ? (passiveMods.ultChargeBonus || 0) * consumedResourceAmount
            : 0);
        const chainDecay = Math.max(0.05, (ef.chainDecay || 0) - (passiveMods.chainDecayReduce || 0));

        enemies.forEach((enemy, idx) => {
          if (!enemy.alive) return;
          if (ef.shieldBreakRatio && (enemy.shield || 0) > 0) {
            enemy.shield = Math.max(0, Math.round(enemy.shield * (1 - ef.shieldBreakRatio)));
          }
          const chainFactor = ef.chainTargets ? Math.max(0.35, 1 - idx * chainDecay) : 1.0;
          let extraMul = tideEmpowerMul * chainFactor;
          // 斩杀条件增伤（如死亡宣判 <30% 血）
          if (ef.executeThreshold && enemy.hp / Math.max(1, enemy.maxHp) < ef.executeThreshold) {
            extraMul *= 1 + (ef.executeExtraMul || 0);
          }
          combat._heroDealDamage(
            state,
            member,
            heroStats,
            enemy,
            {
              skillMultiplier: baseMul * extraMul,
              defScaling: (ef.defScaling || 0) * tideEmpowerMul,
              armorPen: ef.armorPen || 0,
              damageType: skill.damageType,
              sourceType: 'action',
            },
            skill
          );
          didAttack = true;
        });
        break;
      }

      // 2. 多段物理/法术伤害（每段独立暴击与减伤，不重复产生行动级资源/EP）
      case 'multi_hit_damage': {
        const enemies = resolved.side === 'enemy' ? resolved.targets : [];
        if (enemies.length === 0) break;
        const totalHits = Math.max(
          1,
          (ef.hits || 1) + (ef.extraHitsPerResource || 0) * (consumedResourceAmount || 0)
        );
        const rampPerHit = passiveMods.rampPerHit || 0;
        for (const enemy of enemies) {
          for (let h = 0; h < totalHits; h++) {
            if (!enemy.alive) break;
            const isLast = h === totalHits - 1;
            const ramp = 1 + h * rampPerHit;
            const hitMul = ((ef.multiplier || 0.5) + (isLast ? ef.lastHitMulBonus || 0 : 0)) * ramp * tideEmpowerMul;
            const hitPen = isLast && ef.lastHitArmorPen ? ef.lastHitArmorPen : ef.armorPen || 0;
            combat._heroDealDamage(
              state,
              member,
              heroStats,
              enemy,
              {
                skillMultiplier: hitMul,
                armorPen: hitPen,
                damageType: skill.damageType,
                sourceType: h === 0 ? 'action' : 'multi_hit',
              },
              skill
            );
            didAttack = true;
          }
        }
        break;
      }

      // 3. 追加攻击（每次主动行动最多触发 1 次，且不递归）
      case 'follow_up_attack': {
        if (followUpsUsed >= BATTLE_GUARDRAILS.MAX_FOLLOW_UPS_PER_ACTION) break;
        const target = ef.primaryTargetOnly
          ? primaryEnemyTarget && primaryEnemyTarget.alive
            ? primaryEnemyTarget
            : combat.enemies.find((e) => e.alive)
          : primaryEnemyTarget && primaryEnemyTarget.alive
            ? primaryEnemyTarget
            : combat.enemies.find((e) => e.alive);
        if (!target || !target.alive) break;
        followUpsUsed += 1;
        const fuBonus = 1 + (passiveMods.followUpBonus || 0);
        combat._heroDealDamage(
          state,
          member,
          heroStats,
          target,
          {
            skillMultiplier: (ef.multiplier || 0.8) * fuBonus * tideEmpowerMul,
            damageType: skill.damageType,
            sourceType: 'follow_up',
          },
          skill
        );
        didAttack = true;
        break;
      }

      // 4. 直接治疗（经由统一 calcHeal / DAMAGE_SCALE 口径）
      case 'heal': {
        const targets = resolved.side === 'hero' ? resolved.targets : [member];
        for (const tm of targets) {
          if (!tm.hero.alive) continue;
          const tStats = combat.statSystem.getHeroStats(tm.hero.id);
          if (!tStats) continue;
          const ratioBefore = tStats.maxHp > 0 ? tm.hero.hp / tStats.maxHp : 1;
          const resMul = 1 + (ef.bonusPerResource || 0) * (consumedResourceAmount || 0) +
            (charId === 'life_priest' && skill.id === 'lp_u2' ? (passiveMods.ultVitalityBonus || 0) * (consumedResourceAmount || 0) : 0);
          // 圣光主教被动：急救低于阈值队友治疗量额外加成
          let graceMul = 1.0;
          if (passive?.passiveKind === 'divine_grace') {
            const thresh = (passive.params.lowHpThreshold || 0.35) + (passiveMods.thresholdAdd || 0);
            if (ratioBefore < thresh) {
              graceMul = 1 + (passive.params.bonusHealPct || 0.25) + (passiveMods.bonusAdd || 0);
            }
          }
          const tRt = combat._ensureRuntime(tm.hero.id);
          const tMods = computeHeroRuntimeModifiers(tRt);
          const recMul = 1 + tMods.healingReceivedPct;
          const totalMul = tideEmpowerMul * resMul * graceMul * recMul;

          const healSpec = {
            name: skill.name,
            healAtkMultiplier: (ef.casterMagicAtkMultiplier || 0) * totalMul,
            healMaxHpRatio: ((ef.targetMaxHpRatio || 0) + (ef.bonusMaxHpRatioPerResource || 0) * (consumedResourceAmount || 0)) * totalMul,
          };
          const actualHeal = combat._applyHeroHeal(state, member, heroStats, tm, healSpec);
          dispatchHeroPassive(combat, state, 'OnHeal', {
            member,
            rt,
            targetMember: tm,
            targetRatioBefore: ratioBefore,
            actualHeal,
            isActiveSkill: true,
          });
        }
        break;
      }

      // 5. 持续治疗 HoT（施加 / 扩散 / 提前绽放 / 延长）
      case 'heal_over_time': {
        if (ef.mode === 'spread') {
          const aliveAllies = activeMembers.filter((m) => m.hero.alive);
          const donor = aliveAllies.find((m) => (combat._ensureRuntime(m.hero.id).hots || []).length > 0);
          const receiver = aliveAllies
            .filter((m) => m.hero.id !== donor?.hero.id)
            .sort((a, b) => {
              const aHas = (combat._ensureRuntime(a.hero.id).hots || []).some((h) => h.id === ef.hotId) ? 1 : 0;
              const bHas = (combat._ensureRuntime(b.hero.id).hots || []).some((h) => h.id === ef.hotId) ? 1 : 0;
              if (aHas !== bHas) return aHas - bHas;
              const sa = combat.statSystem.getHeroStats(a.hero.id);
              const sb = combat.statSystem.getHeroStats(b.hero.id);
              return (a.hero.hp / Math.max(1, sa?.maxHp || 1)) - (b.hero.hp / Math.max(1, sb?.maxHp || 1));
            })[0];
          const target = receiver || aliveAllies[0];
          if (target) {
            const tRt = combat._ensureRuntime(target.hero.id);
            const srcHot = donor ? combat._ensureRuntime(donor.hero.id).hots[0] : null;
            upsertHot(tRt.hots, {
              id: srcHot?.id || ef.hotId || 'lp_nature_blessing',
              name: srcHot?.name || ef.name || '自然祝福',
              casterId: member.hero.id,
              casterName: member.hero.name,
              casterMagicAtkMultiplier: srcHot?.casterMagicAtkMultiplier || (ef.casterMagicAtkMultiplier || 0.7),
              targetMaxHpRatio: srcHot?.targetMaxHpRatio || (ef.targetMaxHpRatio || 0.03),
              duration: srcHot?.duration || ef.duration || 3,
            });
            combat._turnActions.push({ kind: 'heal', targetSide: 'hero', targetId: target.hero.id, targetName: target.hero.name, amount: 0, note: '扩散持续治疗' });
          }
          break;
        }
        if (ef.mode === 'bloom') {
          const target = resolved.targets[0];
          if (!target || !target.hero.alive) break;
          const tRt = combat._ensureRuntime(target.hero.id);
          const tStats = combat.statSystem.getHeroStats(target.hero.id);
          const hots = tRt.hots || [];
          if (hots.length > 0 && tStats) {
            const h = hots.shift();
            const ticksLeft = Math.max(1, h.duration || 1);
            const ratio = ef.bloomRatio || 0.7;
            combat._applyHeroHeal(state, member, heroStats, target, {
              name: skill.name,
              healAtkMultiplier: (h.casterMagicAtkMultiplier || 0) * ticksLeft * ratio,
              healMaxHpRatio: (h.targetMaxHpRatio || 0) * ticksLeft * ratio,
            });
          } else {
            combat._applyHeroHeal(state, member, heroStats, target, {
              name: skill.name,
              healAtkMultiplier: ef.fallbackMagicAtkMultiplier || 1.1,
              healMaxHpRatio: 0,
            });
          }
          break;
        }
        if (ef.mode === 'extend') {
          let extendedAny = false;
          for (const tm of activeMembers) {
            if (!tm.hero.alive) continue;
            const tRt = combat._ensureRuntime(tm.hero.id);
            for (const h of tRt.hots || []) {
              h.duration = Math.min(6, (h.duration || 1) + (ef.extraTurns || 1));
              extendedAny = true;
            }
          }
          if (!extendedAny && ef.fallbackMagicAtkMultiplier) {
            for (const tm of activeMembers.filter((m) => m.hero.alive)) {
              combat._applyHeroHeal(state, member, heroStats, tm, {
                name: skill.name,
                healAtkMultiplier: ef.fallbackMagicAtkMultiplier,
                healMaxHpRatio: 0,
              });
            }
          }
          break;
        }
        // 标准施加 HoT（同名刷新）
        const targets = resolved.side === 'hero' ? resolved.targets : [member];
        for (const tm of targets) {
          if (!tm.hero.alive) continue;
          const tRt = combat._ensureRuntime(tm.hero.id);
          upsertHot(tRt.hots, {
            id: ef.hotId || skill.id,
            name: ef.name || skill.name,
            casterId: member.hero.id,
            casterName: member.hero.name,
            casterMagicAtkMultiplier: (ef.casterMagicAtkMultiplier || 0) * tideEmpowerMul,
            targetMaxHpRatio: (ef.targetMaxHpRatio || 0) * tideEmpowerMul,
            duration: ef.duration || 3,
          });
        }
        break;
      }

      // 6. 护盾
      case 'shield': {
        const targets =
          ef.targetScope === 'all_allies'
            ? activeMembers.filter((m) => m.hero.alive)
            : resolved.side === 'hero'
              ? resolved.targets
              : [member];
        const casterAtkForShield = heroStats.magicAtk || heroStats.atk || 10;
        const shieldRaw =
          (ef.casterMaxHpRatio || 0) * (heroStats.maxHp || 100) +
          (ef.casterMagicAtkMultiplier || 0) * casterAtkForShield * DAMAGE_SCALE;
        const shieldAmount = Math.max(1, Math.round(shieldRaw * tideEmpowerMul));
        for (const tm of targets) {
          if (!tm.hero.alive) continue;
          combat._applyHeroShieldValue(tm, member, shieldAmount, ef.duration || 3, skill.name);
          if (tm.hero.id !== member.hero.id) {
            dispatchHeroPassive(combat, state, 'OnProtectAlly', { member, rt });
          }
        }
        break;
      }

      // 7. 嘲讽
      case 'taunt': {
        rt.tauntTimer = Math.max(rt.tauntTimer || 0, ef.duration || 2);
        break;
      }

      // 8. 伤害分担（不可递归）
      case 'damage_redirect': {
        const targets =
          ef.targetScope === 'all_allies'
            ? activeMembers.filter((m) => m.hero.alive && m.hero.id !== member.hero.id)
            : resolved.targets.filter((m) => m.hero.id !== member.hero.id);
        for (const tm of targets) {
          const tRt = combat._ensureRuntime(tm.hero.id);
          tRt.redirectFrom = {
            protectorId: member.hero.id,
            ratio: clamp(ef.ratio || 0.5, 0.1, 0.75),
            duration: ef.duration || 2,
          };
          dispatchHeroPassive(combat, state, 'OnProtectAlly', { member, rt });
        }
        break;
      }

      // 9. 属性增益 (stat_buff)
      case 'stat_buff': {
        if (ef.mode === 'extend_all') {
          for (const tm of activeMembers.filter((m) => m.hero.alive)) {
            const tRt = combat._ensureRuntime(tm.hero.id);
            for (const b of tRt.buffs || []) {
              if (!b.consumeOnAttack) b.duration = Math.min(6, (b.duration || 1) + (ef.extraTurns || 1));
            }
          }
          break;
        }
        const targets = resolved.side === 'hero' ? resolved.targets : [member];
        for (const tm of targets) {
          if (!tm.hero.alive) continue;
          const tRt = combat._ensureRuntime(tm.hero.id);
          upsertBuff(tRt.buffs, {
            id: ef.buffId || `${skill.id}_${ef.stat}`,
            name: ef.name || skill.name,
            kind: 'stat_buff',
            stat: ef.stat,
            pct: (ef.pct || 0) * melodyEmpowerMul,
            flat: (ef.flat || 0) * melodyEmpowerMul,
            duration: ef.duration || 3,
            consumeOnAttack: Boolean(ef.consumeOnAttack),
          });
        }
        break;
      }

      // 10. 属性削弱 (stat_debuff)
      case 'stat_debuff': {
        if (ef.mode === 'spread_all') {
          const aliveEnemies = combat.enemies.filter((e) => e.alive);
          const donor = aliveEnemies.find((e) => (e.debuffs || []).length > 0);
          if (donor) {
            for (const target of aliveEnemies) {
              if (target.uid === donor.uid) continue;
              target.debuffs = target.debuffs || [];
              for (const d of donor.debuffs) {
                upsertBuff(target.debuffs, { ...d });
                appliedDebuff = true;
              }
            }
          }
          break;
        }
        const enemies = resolved.side === 'enemy' ? resolved.targets : [];
        for (const enemy of enemies) {
          if (!enemy.alive) continue;
          enemy.debuffs = enemy.debuffs || [];
          upsertBuff(enemy.debuffs, {
            id: ef.debuffId || `${skill.id}_${ef.stat}`,
            name: ef.name || skill.name,
            kind: 'stat_debuff',
            stat: ef.stat,
            pct: ef.pct || 0,
            duration: ef.duration || 3,
          });
          appliedDebuff = true;
        }
        break;
      }

      // 11. 伤害减免 (damage_reduction)
      case 'damage_reduction': {
        const targets = ef.selfOnly ? [member] : resolved.side === 'hero' ? resolved.targets : [member];
        for (const tm of targets) {
          if (!tm.hero.alive) continue;
          const tRt = combat._ensureRuntime(tm.hero.id);
          upsertBuff(tRt.buffs, {
            id: ef.buffId || `${skill.id}_dr`,
            name: ef.name || skill.name,
            kind: 'damage_reduction',
            value: (ef.value || 0.15) * melodyEmpowerMul,
            duration: ef.duration || 2,
          });
        }
        break;
      }

      // 12. 伤害增幅 (damage_amplification)
      case 'damage_amplification': {
        const targets = resolved.side === 'hero' ? resolved.targets : [member];
        for (const tm of targets) {
          if (!tm.hero.alive) continue;
          const tRt = combat._ensureRuntime(tm.hero.id);
          upsertBuff(tRt.buffs, {
            id: ef.buffId || `${skill.id}_amp`,
            name: ef.name || skill.name,
            kind: 'damage_amplification',
            value: (ef.value || 0.2) * melodyEmpowerMul,
            duration: ef.duration || 2,
            consumeOnAttack: Boolean(ef.consumeOnAttack),
          });
        }
        break;
      }

      // 13. 资源获取 / 14. 资源消耗（资源消耗已在施放管线第 6 步统一扣除）
      case 'resource_gain': {
        if (!skill.noResourceGenOnConsume) {
          gainResource(rt, charId, ef.amount || 1);
        }
        break;
      }
      case 'resource_consume':
        break;

      // 15. 终极能量恢复 (energy_gain)
      case 'energy_gain': {
        const targets = resolved.side === 'hero' ? resolved.targets : [member];
        const amt = Math.round((ef.amount || 20) * melodyEmpowerMul);
        for (const tm of targets) {
          if (!tm.hero.alive) continue;
          const tRt = combat._ensureRuntime(tm.hero.id);
          gainEp(tRt, amt, 'external');
        }
        break;
      }

      // 16. 冷却缩减 (cooldown_reduce，限制外部缩减次数防无限循环)
      case 'cooldown_reduce': {
        const targets = resolved.side === 'hero' ? resolved.targets : [member];
        for (const tm of targets) {
          if (!tm.hero.alive) continue;
          const tRt = combat._ensureRuntime(tm.hero.id);
          const entries = Object.entries(tRt.skillCooldowns || {})
            .filter(([, cd]) => cd > 0)
            .sort((a, b) => b[1] - a[1]);
          let reduced = 0;
          for (const [sid] of entries) {
            if (reduced >= (ef.maxSkills || 1)) break;
            if ((tRt.externalCdReduced?.[sid] || 0) >= BATTLE_GUARDRAILS.MAX_EXTERNAL_CD_REDUCE_PER_CYCLE) continue;
            tRt.skillCooldowns[sid] = Math.max(0, tRt.skillCooldowns[sid] - Math.min(1, ef.turns || 1));
            tRt.externalCdReduced = tRt.externalCdReduced || {};
            tRt.externalCdReduced[sid] = (tRt.externalCdReduced[sid] || 0) + 1;
            reduced++;
          }
        }
        break;
      }

      // 17. 反击姿态 (counter_attack)
      case 'counter_attack': {
        rt.counterState = {
          charges: Math.min(BATTLE_GUARDRAILS.MAX_COUNTERS_PER_CYCLE, ef.charges || 2),
          duration: ef.duration || 2,
          multiplier: ef.multiplier || 1.15,
          skillName: skill.name,
        };
        break;
      }

      // 18. 复活术 (revive，每场每角色限 1 次)
      case 'revive': {
        const target = resolved.targets[0];
        if (!target || target.hero.alive || combat.revivedOnce?.[target.hero.id]) break;
        const tStats = combat.statSystem.getHeroStats(target.hero.id);
        const maxHp = tStats?.maxHp || 100;
        target.hero.alive = true;
        target.hero.hp = Math.max(1, Math.round(maxHp * (ef.hpRatio || 0.25)));
        combat.revivedOnce = combat.revivedOnce || {};
        combat.revivedOnce[target.hero.id] = true;
        combat._turnActions.push({
          kind: 'heal',
          targetSide: 'hero',
          targetId: target.hero.id,
          targetName: target.hero.name,
          amount: target.hero.hp,
          note: '复活',
        });
        combat.bus.emit('combat:hero_revive', {
          casterId: member.hero.id,
          casterName: member.hero.name,
          targetId: target.hero.id,
          targetName: target.hero.name,
          hp: target.hero.hp,
        });
        break;
      }

      // 19. 免死保护 (death_prevention，每场每角色限触发 1 次)
      case 'death_prevention': {
        const target = resolved.targets[0];
        if (!target || !target.hero.alive || combat.deathPreventedOnce?.[target.hero.id]) break;
        const tRt = combat._ensureRuntime(target.hero.id);
        tRt.deathPreventionTimer = Math.max(tRt.deathPreventionTimer || 0, ef.duration || 3);
        break;
      }

      default:
        break;
    }
  }

  // 战歌吟游者「不朽赞歌」天赋：施放辅助技能时为全队回复少量生命
  if (charId === 'war_bard' && skill.tags?.includes('support') && (passiveMods.supportTeamHealRatio || 0) > 0) {
    const healAmt = Math.max(1, Math.round((heroStats.maxHp || 100) * passiveMods.supportTeamHealRatio));
    for (const tm of activeMembers.filter((m) => m.hero.alive)) {
      const tStats = combat.statSystem.getHeroStats(tm.hero.id);
      if (!tStats) continue;
      const before = tm.hero.hp;
      tm.hero.hp = Math.min(tStats.maxHp, tm.hero.hp + healAmt);
      const actual = Math.max(0, Math.round(tm.hero.hp - before));
      if (actual > 0 && combat.heroMeters[member.hero.id]) {
        combat.heroMeters[member.hero.id].healing += actual;
      }
    }
  }

  if (didAttack) {
    consumeAttackTriggeredBuffs(rt);
  }

  // 为纯增益/削弱/持续治疗/分担/充能类技能补充目标坐标记录，确保 PixelFX 精准落在目标卡片上
  if (combat._turnActions && combat._turnActions.length === 0 && resolved.targets.length > 0) {
    const isHot = (skill.effects || []).some((ef) => ef.type === 'heal_over_time');
    const kind = resolved.side === 'enemy' ? 'debuff' : isHot ? 'hot' : 'buff';
    for (const tgt of resolved.targets) {
      const targetId = resolved.side === 'enemy' ? tgt.uid : tgt.hero?.id;
      const targetName = resolved.side === 'enemy' ? tgt.name : tgt.hero?.name;
      if (!targetId) continue;
      combat._turnActions.push({
        kind,
        targetSide: resolved.side,
        targetId,
        targetName: targetName || '',
        amount: 0,
        note: skill.name,
      });
    }
  }

  return {
    didAttack,
    appliedDebuff,
    tideEmpowered,
    melodyEmpowered,
    hasTargets: resolved.targets.length > 0,
  };
}
