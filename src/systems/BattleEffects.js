/**
 * ============================================================================
 * 放置 RPG V8.0 —— 统一战斗效果处理器、职业资源与终极能量 (EP) 管理器
 * ----------------------------------------------------------------------------
 * - 统一管理 12 角色的职业专属资源 (get/gain/consume/canConsume/reset)；
 * - 统一管理终极能量 EP (0..100，集中常量 EP_CONSTANTS)；
 * - 统一接入 StatusSystem 执行全部增益/减益/控制/DoT/HoT/元素附着/驱散/扩散/引爆；
 * - 严格事件粒度与防递归护栏：
 *   * 每自身行动周期反击最多 2 次，反击绝不触发反击；
 *   * 每次主动行动追击最多 1 次，追击绝不触发追击；
 *   * 伤害分担绝不递归；
 *   * 每名角色每场战斗最多被复活 1 次、触发免死 1 次；
 *   * 多段/AOE/反击/追击/HoT 绝不重复产生行动级 EP；
 *   * 多段技能控制状态默认每次技能行动仅判定 1 次。
 * ============================================================================
 */

import { clamp } from '../core/NumberUtils.js';
import { CHARACTERS, getCharacterById } from '../data/characters.js';
import { DAMAGE_SCALE, EP_CONSTANTS, calcShieldAmount } from '../data/formulas.js';
import { getPassiveSkillByCharacter } from '../data/skills.js';
import { getPassiveTalentModifiers } from '../data/skillTrees.js';
import { CONTROL_CONFIG, STATUS_CATEGORIES } from '../data/statusEffects.js';

export const BATTLE_GUARDRAILS = Object.freeze({
  MAX_COUNTERS_PER_CYCLE: 2,
  MAX_FOLLOW_UPS_PER_ACTION: 1,
  MAX_REVIVES_PER_BATTLE: 1,
  MAX_DEATH_PREV_PER_BATTLE: 1,
  MAX_STAT_BUFF_PCT: CONTROL_CONFIG.MAX_STAT_BUFF_PCT,
  MAX_STAT_DEBUFF_PCT: CONTROL_CONFIG.MAX_ATK_DOWN_PCT,
  MAX_DMG_AMP: CONTROL_CONFIG.MAX_DMG_AMP_BUFF,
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

// ==================== 兼容旧 Buff/HoT 读写与 StatusSystem 联合汇总 ====================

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
 * 汇总英雄当前生效的战斗临时修正（合并 StatusSystem + 旧 rt.buffs 兼容，受硬上限保护）
 */
export function computeHeroRuntimeModifiers(rt, statusSystem = null, heroId = null) {
  const sMods = statusSystem && (heroId || rt?.heroId)
    ? statusSystem.getEffectiveModifiers(heroId || rt.heroId)
    : null;

  const res = {
    atkPct: sMods?.atkPct || 0,
    magicAtkPct: sMods?.magicAtkPct || 0,
    defPct: sMods?.defPct || 0,
    magicDefPct: sMods?.magicDefPct || 0,
    critRateFlat: sMods?.critRateFlat || 0,
    dmgReductionFlat: sMods?.dmgReductionFlat || 0,
    dmgAmp: sMods?.dmgAmp || 0,
    healingReceivedPct: sMods?.healingReceivedPct || 0,
    atkDownPct: sMods?.atkDownPct || 0,
    defDownPct: sMods?.defDownPct || 0,
    magicDefDownPct: sMods?.magicDefDownPct || 0,
    dmgDealtDownPct: sMods?.dmgDealtDownPct || 0,
    dmgTakenUpPct: sMods?.dmgTakenUpPct || 0,
    healingReceivedDownPct: sMods?.healingReceivedDownPct || 0,
    effectResistAdd: sMods?.effectResistAdd || 0,
    controlResistAdd: sMods?.controlResistAdd || 0,
  };

  if (rt) {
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
  }

  res.atkPct = clamp(res.atkPct, 0, BATTLE_GUARDRAILS.MAX_STAT_BUFF_PCT);
  res.magicAtkPct = clamp(res.magicAtkPct, 0, BATTLE_GUARDRAILS.MAX_STAT_BUFF_PCT);
  res.defPct = clamp(res.defPct, 0, BATTLE_GUARDRAILS.MAX_STAT_BUFF_PCT);
  res.magicDefPct = clamp(res.magicDefPct, 0, BATTLE_GUARDRAILS.MAX_STAT_BUFF_PCT);
  res.dmgReductionFlat = clamp(res.dmgReductionFlat, 0, CONTROL_CONFIG.MAX_DMG_REDUCTION_BUFF);
  res.dmgAmp = clamp(res.dmgAmp, 0, BATTLE_GUARDRAILS.MAX_DMG_AMP);
  res.healingReceivedPct = clamp(res.healingReceivedPct, 0, CONTROL_CONFIG.MAX_HEAL_RECEIVED_BUFF);
  return res;
}

/**
 * 汇总敌方当前生效的战斗临时削弱（合并 StatusSystem + 旧 enemy.debuffs/defDownPct 兼容）
 */
export function computeEnemyDebuffModifiers(enemy, statusSystem = null) {
  const sMods = statusSystem && enemy?.uid
    ? statusSystem.getEffectiveModifiers(enemy.uid)
    : null;

  const res = {
    atkDownPct: (enemy?.atkDownPct || 0) + (sMods?.atkDownPct || 0),
    defDownPct: (enemy?.defDownPct || 0) + (sMods?.defDownPct || 0),
    magicDefDownPct: sMods?.magicDefDownPct || 0,
    dmgDealtDownPct: sMods?.dmgDealtDownPct || 0,
    dmgTakenUpPct: sMods?.dmgTakenUpPct || 0,
    healingReceivedDownPct: sMods?.healingReceivedDownPct || 0,
    activeDebuffCount: sMods?.activeDebuffCount || 0,
    frostStacks: sMods?.frostStacks || 0,
    burnStacks: sMods?.burnStacks || 0,
    wetStacks: sMods?.wetStacks || 0,
    hasHuntingMark: Boolean(sMods?.hasHuntingMark),
  };

  if (enemy) {
    for (const d of enemy.debuffs || []) {
      if ((d.duration || 0) <= 0) continue;
      res.activeDebuffCount += 1;
      if (d.stat === 'atk') res.atkDownPct += d.pct || 0;
      else if (d.stat === 'def') res.defDownPct += d.pct || 0;
      else if (d.stat === 'magicDef') res.magicDefDownPct += d.pct || 0;
      else if (d.stat === 'dmgDealt') res.dmgDealtDownPct += d.pct || 0;
      else if (d.stat === 'dmgTaken') res.dmgTakenUpPct += d.pct || 0;
    }
  }

  res.atkDownPct = clamp(res.atkDownPct, 0, CONTROL_CONFIG.MAX_ATK_DOWN_PCT);
  res.defDownPct = clamp(res.defDownPct, 0, CONTROL_CONFIG.MAX_DEF_DOWN_PCT);
  res.magicDefDownPct = clamp(res.magicDefDownPct, 0, CONTROL_CONFIG.MAX_MAGIC_DEF_DOWN_PCT);
  res.dmgDealtDownPct = clamp(res.dmgDealtDownPct, 0, CONTROL_CONFIG.MAX_DMG_DEALT_DOWN_PCT);
  res.dmgTakenUpPct = clamp(res.dmgTakenUpPct, 0, CONTROL_CONFIG.MAX_DMG_TAKEN_UP_PCT);
  res.healingReceivedDownPct = clamp(res.healingReceivedDownPct, 0, CONTROL_CONFIG.MAX_HEAL_REDUCTION_PCT);
  return res;
}

export function consumeAttackTriggeredBuffs(rt, statusSystem = null, heroId = null) {
  if (rt && Array.isArray(rt.buffs)) {
    rt.buffs = rt.buffs.filter((b) => !b.consumeOnAttack);
  }
  if (statusSystem && (heroId || rt?.heroId)) {
    statusSystem.consumeAttackTriggeredStatuses(heroId || rt.heroId);
  }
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
 * 事件驱动职业被动分发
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
    // 3. 影刃刺客：猎杀本能 — 主动攻击（特别是攻击被猎杀标记的目标）积累杀意；击杀按天赋返还
    case 'hunting_instinct': {
      if (eventType === 'OnHitMarked' && ctx.skill?.type !== 'ultimate') {
        // 攻击已标记目标时额外产 1 点杀意（每行动周期至多触发 1 次）
        const cap = 1 + Math.floor(mods.markIntentCapAdd || 0);
        gainResource(rt, charId, 1, { maxPerCycle: cap, countCycle: true });
      } else if (eventType === 'OnActionEnd' && ctx.didAttack && !ctx.consumedResource && ctx.skill?.type !== 'ultimate') {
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
    // 5. 冰霜法师：极寒侵蚀 — 冰系伤害技能积累寒能（并由技能在目标上叠加寒霜附着）
    case 'frost_accum': {
      if (
        eventType === 'OnActionEnd' &&
        ctx.didAttack &&
        !ctx.consumedResource &&
        ctx.skill?.type === 'active' &&
        (ctx.skill.element === 'ice' || ctx.skill.tags?.includes('ice'))
      ) {
        gainResource(rt, charId, 1);
      }
      break;
    }
    // 6. 烈焰法师：永燃之火 — 火系主动技能施加灼烧并积攒余烬；引爆后按天赋概率返还
    case 'eternal_flame': {
      if (eventType === 'OnActionEnd') {
        if (
          ctx.didAttack &&
          !ctx.consumedResource &&
          ctx.skill?.type === 'active' &&
          (ctx.skill.element === 'fire' || ctx.skill.tags?.includes('fire'))
        ) {
          gainResource(rt, charId, 1);
        } else if ((ctx.consumedAmount || 0) >= 2 && (mods.heatRefundChance || 0) > 0) {
          if (combat.rng.chance(Math.min(1, mods.heatRefundChance))) {
            gainResource(rt, charId, 1);
          }
        }
      }
      break;
    }
    // 7. 雷霆法师：超载电荷 — 雷系主动攻击积累电荷
    case 'overload_charge': {
      if (
        eventType === 'OnActionEnd' &&
        ctx.didAttack &&
        !ctx.consumedResource &&
        ctx.skill?.type === 'active' &&
        (ctx.skill.element === 'lightning' || ctx.skill.tags?.includes('lightning'))
      ) {
        gainResource(rt, charId, 1);
      }
      break;
    }
    // 8. 潮汐法师：潮汐循环 — 普通主动技积累潮汐值（满层在施放前消耗增幅）
    case 'tide_cycle': {
      if (eventType === 'OnActionEnd' && ctx.skill?.type === 'active' && !ctx.tideEmpowered) {
        gainResource(rt, charId, 1);
      }
      break;
    }
    // 9. 生命祭司：生命循环 — 有效持续治疗积累生机（每周期上限受限）
    case 'life_cycle': {
      if (eventType === 'OnHotTick' && (ctx.actualHeal || 0) > 0) {
        const cap = (passive.params.maxPerCycle || 2) + Math.floor(mods.maxPerCycle || 0);
        gainResource(rt, charId, 1, { maxPerCycle: cap, countCycle: true });
      }
      break;
    }
    // 10. 圣光主教：神圣庇护 — 主动治疗低于阈值生命队友获圣辉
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
    // 11. 诅咒术士：诅咒共鸣 — 成功施加减益或驱散敌方增益积累咒力
    case 'curse_resonance': {
      if (eventType === 'OnActionEnd' && ctx.appliedDebuff && !ctx.consumedResource) {
        gainResource(rt, charId, 1);
      }
      break;
    }
    // 12. 战歌吟游者：旋律共鸣 — 普通辅助技积累音符（满层在施放前消耗增幅）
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

// ==================== 目标解析 ====================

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
    case 'debuffed_ally': {
      // 优先选择带有可驱散异常状态的存活队友，否则退回血量最低队友
      const withDebuff = aliveAllies
        .map((m) => ({
          m,
          cnt: combat.statusSystem
            ? combat.statusSystem.getStatuses(m.hero.id, { harmfulOnly: true, dispellableOnly: true }).length
            : 0,
        }))
        .sort((a, b) => b.cnt - a.cnt);
      if (withDebuff.length > 0 && withDebuff[0].cnt > 0) {
        return { side: 'hero', targets: [withDebuff[0].m] };
      }
      const byHp = [...aliveAllies].sort((a, b) => {
        const sa = combat.statSystem.getHeroStats(a.hero.id);
        const sb = combat.statSystem.getHeroStats(b.hero.id);
        return (a.hero.hp / Math.max(1, sa?.maxHp || 1)) - (b.hero.hp / Math.max(1, sb?.maxHp || 1));
      });
      return { side: 'hero', targets: byHp.length > 0 ? [byHp[0]] : [] };
    }
    case 'single_ally': {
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

function mapBuffStatToStatusId(stat) {
  switch (stat) {
    case 'atk':
    case 'magicAtk':
    case 'atk_both':
      return 'atk_up';
    case 'def':
    case 'magicDef':
    case 'def_both':
      return 'def_up';
    case 'critRate':
      return 'crit_up';
    case 'healingReceived':
      return 'heal_received_up';
    default:
      return 'atk_up';
  }
}

function mapDebuffStatToStatusId(stat) {
  switch (stat) {
    case 'atk':
      return 'atk_down';
    case 'def':
    case 'def_both':
      return 'def_down';
    case 'magicDef':
      return 'magic_def_down';
    case 'dmgDealt':
      return 'dmg_dealt_down';
    case 'dmgTaken':
      return 'vulnerability';
    default:
      return 'atk_down';
  }
}

// ==================== 统一战斗效果注册表执行器 ====================

export function executeSkillEffects(combat, state, ctx) {
  const { member, heroStats, rt, skill, activeMembers, preferredEnemyUid, consumedResourceAmount } = ctx;
  const charId = member.hero.characterId || member.hero.classId;
  const { passive, mods: passiveMods } = getHeroPassiveMeta(member.hero);
  const statusSys = combat.statusSystem;
  const skMeta = skill._treeStatusMods || {};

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
  let totalStatusConsumed = 0;
  let followUpsUsed = 0;
  const primaryEnemyTarget = resolved.side === 'enemy' ? resolved.targets[0] || null : null;
  const skillElement = skill.element || 'none';

  // 合并技能本体效果 + 技能树注入的附加状态触发效果 (status_trigger_modifier)
  const effectList = [...(skill.effects || []), ...(skill._extraEffects || [])];

  for (const ef of effectList) {
    switch (ef.type) {
      // 1. 单段 / 范围 / 连锁伤害（支持消耗/按目标状态层数增伤，如寒霜冰爆 / 灼烧引爆）
      case 'damage': {
        const enemies = resolved.side === 'enemy' ? resolved.targets : combat.enemies.filter((e) => e.alive).slice(0, 1);
        if (enemies.length === 0) break;
        // 圣盾骑士·圣盾流：把当前护盾按比例换算为追加伤害倍率（1 点护盾 = ratio 点伤害 / 物攻）
        const selfShieldValue = rt.shield || 0;
        const selfShieldMulBonus = ef.bonusFromSelfShieldRatio
          ? (selfShieldValue * ef.bonusFromSelfShieldRatio) / Math.max(1, heroStats.atk || 1) / DAMAGE_SCALE
          : 0;
        const baseMul =
          (ef.multiplier ?? 1.0) +
          (ef.bonusPerResource || 0) * (consumedResourceAmount || 0) +
          selfShieldMulBonus +
          (charId === 'frost_mage' && consumedResourceAmount > 0 ? (passiveMods.frostBurstBonus || 0) * consumedResourceAmount : 0) +
          (charId === 'flame_mage' && consumedResourceAmount > 0 ? (passiveMods.heatBurstBonus || 0) * consumedResourceAmount : 0) +
          (charId === 'thunder_mage' && skill.id === 'tm_u2' && consumedResourceAmount > 0
            ? (passiveMods.ultChargeBonus || 0) * consumedResourceAmount
            : 0);
        if (baseMul <= 0) break;
        const chainDecay = Math.max(0.05, (ef.chainDecay || 0) - (passiveMods.chainDecayReduce || 0));

        enemies.forEach((enemy, idx) => {
          if (!enemy.alive) return;
          if (ef.shieldBreakRatio && (enemy.shield || 0) > 0) {
            enemy.shield = Math.max(0, Math.round(enemy.shield * (1 - ef.shieldBreakRatio)));
          }
          // 若技能与目标上的特定状态层数联动（如寒霜/灼烧）
          let statusBonusMul = 0;
          if (ef.scaleByStatusId && statusSys) {
            const stacks = ef.consumeStatusOnHit
              ? statusSys.consumeStatusStacks(enemy.uid, ef.scaleByStatusId, ef.maxConsumeStacks ?? Infinity, { reason: 'skill_detonate' }).consumed
              : statusSys.getStatusStacks(enemy.uid, ef.scaleByStatusId);
            totalStatusConsumed += ef.consumeStatusOnHit ? stacks : 0;
            const perStack = (ef.bonusPerStatusStack || 0) + (skMeta.consumptionBonusAdd || 0);
            const dotScale = ef.scaleWithDotBonus ? 1 + (heroStats.dotDamageBonus || 0) : 1;
            statusBonusMul = stacks * perStack * dotScale;
          }

          const chainFactor = ef.chainTargets ? Math.max(0.35, 1 - idx * chainDecay) : 1.0;
          let extraMul = tideEmpowerMul * chainFactor;
          if (ef.executeThreshold && enemy.hp / Math.max(1, enemy.maxHp) < ef.executeThreshold) {
            extraMul *= 1 + (ef.executeExtraMul || 0);
          }
          combat._heroDealDamage(
            state,
            member,
            heroStats,
            enemy,
            {
              skillMultiplier: (baseMul + statusBonusMul) * extraMul,
              defScaling: (ef.defScaling || 0) * tideEmpowerMul,
              armorPen: ef.armorPen || 0,
              damageType: ef.damageType || skill.damageType,
              element: ef.element || skillElement,
              sourceType: ef.sourceType || 'action',
            },
            skill
          );
          didAttack = true;
        });
        break;
      }

      // 2. 多段物理/法术伤害（每段独立暴击与减伤；不重复产生行动级资源/EP；控制状态不在此按段判定）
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
                element: ef.element || skillElement,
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
        const target =
          primaryEnemyTarget && primaryEnemyTarget.alive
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
            element: ef.element || skillElement,
            sourceType: 'follow_up',
          },
          skill
        );
        didAttack = true;
        break;
      }

      // 4. 直接治疗（经由统一 calcHeal + 重伤减疗修正）
      case 'heal': {
        const targets = resolved.side === 'hero' ? resolved.targets : [member];
        for (const tm of targets) {
          if (!tm.hero.alive) continue;
          const tStats = combat.statSystem.getHeroStats(tm.hero.id);
          if (!tStats) continue;
          const ratioBefore = tStats.maxHp > 0 ? tm.hero.hp / tStats.maxHp : 1;
          const resMul =
            1 +
            (ef.bonusPerResource || 0) * (consumedResourceAmount || 0) +
            (charId === 'life_priest' && skill.id === 'lp_u2'
              ? (passiveMods.ultVitalityBonus || 0) * (consumedResourceAmount || 0)
              : 0);
          let graceMul = 1.0;
          if (passive?.passiveKind === 'divine_grace') {
            const thresh = (passive.params.lowHpThreshold || 0.35) + (passiveMods.thresholdAdd || 0);
            if (ratioBefore < thresh) {
              graceMul = 1 + (passive.params.bonusHealPct || 0.25) + (passiveMods.bonusAdd || 0);
            }
          }
          const tRt = combat._ensureRuntime(tm.hero.id);
          const tMods = computeHeroRuntimeModifiers(tRt, statusSys, tm.hero.id);
          const recMul = 1 + tMods.healingReceivedPct;
          const totalMul = tideEmpowerMul * resMul * graceMul * recMul;

          const healSpec = {
            name: skill.name,
            healAtkMultiplier: (ef.casterMagicAtkMultiplier || 0) * totalMul,
            healMaxHpRatio:
              ((ef.targetMaxHpRatio || 0) + (ef.bonusMaxHpRatioPerResource || 0) * (consumedResourceAmount || 0)) *
              totalMul,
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

      // 5. 持续治疗 HoT（统一由 StatusSystem 生命周期管理：施加 / 扩散 / 提前绽放 / 延长）
      case 'heal_over_time': {
        if (!statusSys) break;
        const extraDur = Math.floor(skMeta.durationAdd || 0);
        if (ef.mode === 'spread') {
          const aliveAllies = activeMembers.filter((m) => m.hero.alive);
          const donor = aliveAllies.find((m) => statusSys.hasStatus(m.hero.id, 'heal_over_time'));
          const maxSpread = 1 + Math.floor(skMeta.spreadCountAdd || 0);
          const receivers = aliveAllies
            .filter((m) => m.hero.id !== donor?.hero.id)
            .sort((a, b) => {
              const aHas = statusSys.hasStatus(a.hero.id, 'heal_over_time') ? 1 : 0;
              const bHas = statusSys.hasStatus(b.hero.id, 'heal_over_time') ? 1 : 0;
              if (aHas !== bHas) return aHas - bHas;
              const sa = combat.statSystem.getHeroStats(a.hero.id);
              const sb = combat.statSystem.getHeroStats(b.hero.id);
              return (a.hero.hp / Math.max(1, sa?.maxHp || 1)) - (b.hero.hp / Math.max(1, sb?.maxHp || 1));
            })
            .slice(0, maxSpread);

          if (donor && receivers.length > 0) {
            statusSys.spreadStatuses(donor.hero.id, receivers, {
              statusIds: ['heal_over_time'],
              sourceUnitId: member.hero.id,
              casterStats: heroStats,
              skillId: skill.id,
              skillName: ef.name || '自然祝福',
              guaranteed: true,
            });
            for (const r of receivers) {
              combat._turnActions.push({
                kind: 'hot',
                targetSide: 'hero',
                targetId: r.hero.id,
                targetName: r.hero.name,
                amount: 0,
                note: '扩散持续治疗',
              });
            }
          } else {
            const fallbackTarget = receivers[0] || aliveAllies[0];
            if (fallbackTarget) {
              statusSys.applyStatus(fallbackTarget, 'heal_over_time', {
                sourceUnitId: member.hero.id,
                casterStats: heroStats,
                skillId: skill.id,
                skillName: ef.name || '自然祝福',
                customKey: ef.hotId || 'lp_nature_blessing',
                casterMagicAtkMultiplier: (ef.casterMagicAtkMultiplier || 0.7) * tideEmpowerMul,
                targetMaxHpRatio: (ef.targetMaxHpRatio || 0.03) * tideEmpowerMul,
                duration: (ef.duration || 3) + extraDur,
                guaranteed: true,
              });
            }
          }
          break;
        }
        if (ef.mode === 'bloom') {
          const target = resolved.targets[0];
          if (!target || !target.hero.alive) break;
          const hots = statusSys.getStatuses(target.hero.id, { category: STATUS_CATEGORIES.HOT });
          if (hots.length > 0) {
            const h = hots[0];
            const ticksLeft = Math.max(1, h.remainingTurns || 1);
            const ratio = ef.bloomRatio || 0.7;
            const hotMul = 1 + (heroStats.hotPower || 0);
            statusSys.removeStatus(target.hero.id, h.instanceId, { reason: 'bloomed' });
            combat._applyHeroHeal(state, member, heroStats, target, {
              name: skill.name,
              healAtkMultiplier: (h.snapshot?.casterMagicAtkMultiplier || 0) * ticksLeft * ratio * hotMul,
              healMaxHpRatio: (h.snapshot?.targetMaxHpRatio || 0) * ticksLeft * ratio * hotMul,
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
            const hots = statusSys.getStatuses(tm.hero.id, { category: STATUS_CATEGORIES.HOT });
            for (const h of hots) {
              h.remainingTurns = Math.min(6, (h.remainingTurns || 1) + (ef.extraTurns || 1) + extraDur);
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
        // 标准施加 HoT（同来源同名刷新）
        const targets = resolved.side === 'hero' ? resolved.targets : [member];
        for (const tm of targets) {
          if (!tm.hero.alive) continue;
          statusSys.applyStatus(tm, 'heal_over_time', {
            sourceUnitId: member.hero.id,
            casterStats: heroStats,
            skillId: skill.id,
            skillName: ef.name || skill.name,
            customKey: ef.hotId || skill.id,
            casterMagicAtkMultiplier: (ef.casterMagicAtkMultiplier || 0) * tideEmpowerMul,
            targetMaxHpRatio: (ef.targetMaxHpRatio || 0) * tideEmpowerMul,
            duration: (ef.duration || 3) + extraDur,
            guaranteed: true,
          });
        }
        break;
      }

      // 6. 护盾（含 shieldPower 加成与 SHIELD_APPLIED 事件）
      case 'shield': {
        const targets =
          ef.targetScope === 'all_allies'
            ? activeMembers.filter((m) => m.hero.alive)
            : resolved.side === 'hero'
              ? resolved.targets
              : [member];
        const shieldAmount = calcShieldAmount(heroStats, ef, tideEmpowerMul);
        for (const tm of targets) {
          if (!tm.hero.alive) continue;
          // 新护盾覆盖旧的圣盾爆裂标记；若技能树注入 shield_burst，会在后续效果中重新标记
          const tRt = combat._ensureRuntime(tm.hero.id);
          tRt.shieldBurst = null;
          combat._applyHeroShieldValue(tm, member, shieldAmount, ef.duration || 3, skill.name);
          if (tm.hero.id !== member.hero.id) {
            dispatchHeroPassive(combat, state, 'OnProtectAlly', { member, rt });
          }
        }
        // 圣盾亲和：为队友施加护盾时获得守护值
        if (targets.length > 0 && charId === 'shield_knight' && (passiveMods.shieldCastGuard || 0) > 0) {
          gainResource(rt, charId, Math.max(1, Math.floor(passiveMods.shieldCastGuard)));
        }
        break;
      }

      // 7. 嘲讽（更新自身 tauntTimer 并对敌方目标施加 taunt 状态）
      case 'taunt': {
        const dur = (ef.duration || 2) + Math.floor(skMeta.durationAdd || 0);
        rt.tauntTimer = Math.max(rt.tauntTimer || 0, dur);
        if (statusSys) {
          const enemies =
            resolved.side === 'enemy' && resolved.targets.length > 0
              ? resolved.targets
              : combat.enemies.filter((e) => e.alive).slice(0, 1);
          for (const enemy of enemies) {
            if (!enemy.alive) continue;
            statusSys.applyStatus(enemy, 'taunt', {
              sourceUnitId: member.hero.id,
              casterStats: heroStats,
              targetStats: enemy,
              skillId: skill.id,
              skillName: skill.name,
              duration: dur,
              baseChance: (ef.baseChance ?? 0.9) + (skMeta.chanceAdd || 0),
            });
          }
        }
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
          tRt.oathLink = null;
          tRt.redirectFrom = {
            protectorId: member.hero.id,
            ratio: clamp(ef.ratio || 0.5, 0.1, 0.75),
            duration: ef.duration || 2,
          };
          dispatchHeroPassive(combat, state, 'OnProtectAlly', { member, rt });
        }
        break;
      }

      // 8.5 守护流「誓约链接」：在伤害分担基础上，替伤时治疗 / 驱散 / 回馈守护值 / 致命守护
      case 'guardian_oath': {
        const targets =
          ef.targetScope === 'all_allies'
            ? activeMembers.filter((m) => m.hero.alive && m.hero.id !== member.hero.id)
            : resolved.targets.filter((m) => m.hero.id !== member.hero.id);
        for (const tm of targets) {
          if (!tm.hero.alive) continue;
          const tRt = combat._ensureRuntime(tm.hero.id);
          const prev = tRt.oathLink && tRt.oathLink.protectorId === member.hero.id ? tRt.oathLink : {};
          tRt.oathLink = {
            protectorId: member.hero.id,
            healRatio: (prev.healRatio || 0) + (ef.healRatio || 0),
            protectorDr: (prev.protectorDr || 0) + (ef.protectorDr || 0),
            guardGain: (prev.guardGain || 0) + (ef.guardGain || 0),
            dispel: Math.max(prev.dispel || 0, Math.floor(ef.dispel || 0)),
            lethalGuard: Boolean(prev.lethalGuard || ef.lethalGuard),
            duration: Math.max(prev.duration || 0, ef.duration || 2),
            lethalUsed: prev.lethalUsed || false,
          };
        }
        break;
      }

      // 8.6 圣盾流「圣盾爆裂」：标记护盾；护盾被击破时对全体敌人造成圣光伤害
      case 'shield_burst': {
        const targets =
          ef.targetScope === 'all_allies'
            ? activeMembers.filter((m) => m.hero.alive)
            : resolved.side === 'hero'
              ? resolved.targets
              : [member];
        for (const tm of targets) {
          if (!tm.hero.alive) continue;
          const tRt = combat._ensureRuntime(tm.hero.id);
          const prev = tRt.shieldBurst || {};
          tRt.shieldBurst = {
            ratio: (prev.ratio || 0) + (ef.ratio || 0),
            element: ef.element || 'holy',
            sourceHeroId: member.hero.id,
            name: ef.name || skill.name,
          };
        }
        break;
      }

      // 9. 属性增益 (stat_buff，统一走 StatusSystem，接入 buffPower / buffDurationBonus)
      case 'stat_buff': {
        if (ef.mode === 'extend_all') {
          if (statusSys) {
            for (const tm of activeMembers.filter((m) => m.hero.alive)) {
              const buffs = statusSys.getStatuses(tm.hero.id, { category: STATUS_CATEGORIES.BUFF });
              for (const b of buffs) {
                if (!b.snapshot?.consumeOnAttack) {
                  b.remainingTurns = Math.min(CONTROL_CONFIG.MAX_BUFF_DURATION, b.remainingTurns + (ef.extraTurns || 1));
                }
              }
            }
          }
          break;
        }
        const targets = resolved.side === 'hero' ? resolved.targets : [member];
        const statusId = ef.statusId || mapBuffStatToStatusId(ef.stat);
        const rawVal = ((ef.pct || ef.flat || 0) * melodyEmpowerMul);
        const dur = (ef.duration || 3) + Math.floor(skMeta.durationAdd || 0);
        for (const tm of targets) {
          if (!tm.hero.alive) continue;
          if (statusSys) {
            statusSys.applyStatus(tm, statusId, {
              sourceUnitId: member.hero.id,
              casterStats: heroStats,
              skillId: skill.id,
              skillName: ef.name || skill.name,
              customKey: ef.buffId || `${skill.id}_${ef.stat}`,
              stat: ef.stat,
              value: rawVal,
              duration: dur,
              consumeOnAttack: Boolean(ef.consumeOnAttack),
              guaranteed: true,
            });
          } else {
            const tRt = combat._ensureRuntime(tm.hero.id);
            upsertBuff(tRt.buffs, {
              id: ef.buffId || `${skill.id}_${ef.stat}`,
              name: ef.name || skill.name,
              kind: 'stat_buff',
              stat: ef.stat,
              pct: (ef.pct || 0) * melodyEmpowerMul,
              flat: (ef.flat || 0) * melodyEmpowerMul,
              duration: dur,
              consumeOnAttack: Boolean(ef.consumeOnAttack),
            });
          }
        }
        break;
      }

      // 10. 属性削弱 (stat_debuff，统一走 StatusSystem，支持 spread_all 与 effectHit/debuffPower)
      case 'stat_debuff': {
        if (ef.mode === 'spread_all') {
          if (!statusSys) break;
          const aliveEnemies = combat.enemies.filter((e) => e.alive);
          const donor = aliveEnemies.find(
            (e) =>
              statusSys.getStatuses(e.uid, {
                categories: [STATUS_CATEGORIES.DEBUFF, STATUS_CATEGORIES.DOT],
              }).length > 0
          );
          if (donor) {
            const others = aliveEnemies.filter((e) => e.uid !== donor.uid);
            const maxStatuses = (ef.maxStatuses || 3) + Math.floor(skMeta.spreadCountAdd || 0);
            const resList = statusSys.spreadStatuses(donor.uid, others, {
              categories: [STATUS_CATEGORIES.DEBUFF, STATUS_CATEGORIES.DOT],
              maxStatuses,
              maxStacksToCopy: ef.maxStacksToCopy ?? 2,
              sourceUnitId: member.hero.id,
              casterStats: heroStats,
              skillId: skill.id,
              skillName: skill.name,
              guaranteed: false,
            });
            if (resList.some((r) => r.ok)) appliedDebuff = true;
          }
          break;
        }
        const enemies = resolved.side === 'enemy' ? resolved.targets : [];
        const statusId = ef.statusId || mapDebuffStatToStatusId(ef.stat);
        const dur = (ef.duration || 3) + Math.floor(skMeta.durationAdd || 0);
        for (const enemy of enemies) {
          if (!enemy.alive) continue;
          if (statusSys) {
            const r = statusSys.applyStatus(enemy, statusId, {
              sourceUnitId: member.hero.id,
              casterStats: heroStats,
              targetStats: enemy,
              skillId: skill.id,
              skillName: ef.name || skill.name,
              stat: ef.stat,
              value: ef.pct || 0,
              duration: dur,
              baseChance: (ef.baseChance ?? 0.9) + (skMeta.chanceAdd || 0),
              guaranteed: Boolean(ef.guaranteed),
            });
            if (r.ok) appliedDebuff = true;
          }
        }
        break;
      }

      // 11. 伤害减免 (damage_reduction)
      case 'damage_reduction': {
        const targets = ef.selfOnly ? [member] : resolved.side === 'hero' ? resolved.targets : [member];
        const dur = (ef.duration || 2) + Math.floor(skMeta.durationAdd || 0);
        for (const tm of targets) {
          if (!tm.hero.alive) continue;
          if (statusSys) {
            statusSys.applyStatus(tm, 'dmg_reduction_up', {
              sourceUnitId: member.hero.id,
              casterStats: heroStats,
              skillId: skill.id,
              skillName: ef.name || skill.name,
              customKey: ef.buffId || `${skill.id}_dr`,
              value: (ef.value || 0.15) * melodyEmpowerMul,
              duration: dur,
              guaranteed: true,
            });
          }
        }
        break;
      }

      // 12. 伤害增幅 (damage_amplification)
      case 'damage_amplification': {
        const targets = resolved.side === 'hero' ? resolved.targets : [member];
        const dur = (ef.duration || 2) + Math.floor(skMeta.durationAdd || 0);
        for (const tm of targets) {
          if (!tm.hero.alive) continue;
          if (statusSys) {
            statusSys.applyStatus(tm, 'dmg_amp_up', {
              sourceUnitId: member.hero.id,
              casterStats: heroStats,
              skillId: skill.id,
              skillName: ef.name || skill.name,
              customKey: ef.buffId || `${skill.id}_amp`,
              value: (ef.value || 0.2) * melodyEmpowerMul,
              duration: dur,
              consumeOnAttack: Boolean(ef.consumeOnAttack),
              guaranteed: true,
            });
          }
        }
        break;
      }

      // 13-14. 资源获取 / 消耗
      case 'resource_gain': {
        if (!skill.noResourceGenOnConsume) {
          gainResource(rt, charId, ef.amount || 1);
        }
        break;
      }
      case 'resource_consume':
        break;

      // 15. 终极能量恢复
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

      // 16. 冷却缩减（受外部缩减上限保护）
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

      // 17. 反击姿态
      case 'counter_attack': {
        rt.counterState = {
          charges: Math.min(BATTLE_GUARDRAILS.MAX_COUNTERS_PER_CYCLE, Math.max(1, Math.floor(ef.charges || 2))),
          duration: ef.duration || 2,
          multiplier: ef.multiplier || 1.15,
          aoe: Boolean(ef.aoe),
          skillName: skill.name,
        };
        break;
      }

      // 18. 复活术（每场每角色限 1 次）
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

      // 19. 免死保护（每场每角色限触发 1 次）
      case 'death_prevention': {
        const target = resolved.targets[0];
        if (!target || !target.hero.alive || combat.deathPreventedOnce?.[target.hero.id]) break;
        const tRt = combat._ensureRuntime(target.hero.id);
        tRt.deathPreventionTimer = Math.max(tRt.deathPreventionTimer || 0, ef.duration || 3);
        break;
      }

      // ==================== V8.0 修订新增通用状态效果处理器 ====================

      // 20. 施加任意数据驱动状态（控制 / DoT / 减益 / 附着 / 标记 / 抗性增益）
      // 注：多段攻击技能在此效果中按目标每技能行动仅判定 1 次，绝不按攻击段数重复判定
      case 'apply_status': {
        if (!statusSys || !ef.statusId) break;
        const isAllyTarget =
          ef.targetSide === 'ally' ||
          ef.targetSide === 'self' ||
          resolved.side === 'hero';
        const targets =
          ef.targetSide === 'self'
            ? [member]
            : isAllyTarget
              ? resolved.side === 'hero'
                ? resolved.targets
                : activeMembers.filter((m) => m.hero.alive)
              : resolved.side === 'enemy'
                ? resolved.targets
                : primaryEnemyTarget
                  ? [primaryEnemyTarget]
                  : [];

        const extraChance = skMeta.chanceAdd || 0;
        const extraDur = Math.floor(skMeta.durationAdd || 0);
        const extraMaxStacks = Math.floor(skMeta.maxStacksAdd || 0);
        const extraStacks = Math.floor(skMeta.stackGainAdd || 0);
        const dotMulBonus = skMeta.statusDamageAdd || 0;

        for (const tgt of targets) {
          const alive = isAllyTarget ? tgt.hero?.alive : tgt.alive;
          if (!alive) continue;
          const tid = isAllyTarget ? tgt.hero.id : tgt.uid;

          // 可选消耗前置状态以强化命中率（如冰封术消耗寒霜提高冻结概率）
          let chanceBonusFromConsume = 0;
          if (ef.consumeStatusId) {
            const curStacks = statusSys.getStatusStacks(tid, ef.consumeStatusId);
            if (ef.requireMinStatusStacks && curStacks < ef.requireMinStatusStacks) continue;
            const cRes = statusSys.consumeStatusStacks(tid, ef.consumeStatusId, ef.consumeMaxStacks ?? curStacks, {
              reason: 'status_empower',
            });
            totalStatusConsumed += cRes.consumed;
            chanceBonusFromConsume = cRes.consumed * (ef.bonusChancePerConsumedStack || 0);
          }

          const r = statusSys.applyStatus(tgt, ef.statusId, {
            sourceUnitId: member.hero.id,
            casterStats: heroStats,
            targetStats: isAllyTarget ? combat.statSystem.getHeroStats(tid) || {} : tgt,
            skillId: skill.id,
            skillName: ef.name || skill.name,
            baseChance: (ef.baseChance ?? undefined) !== undefined
              ? ef.baseChance + extraChance + chanceBonusFromConsume
              : undefined,
            effectHitBonus: ef.baseChance === undefined ? extraChance + chanceBonusFromConsume : 0,
            duration: ef.duration !== undefined ? ef.duration + extraDur : undefined,
            durationBonus: ef.duration === undefined ? extraDur : 0,
            stacks: (ef.stacks || 1) + (ef.statusId === 'burn' || ef.statusId === 'frost' ? extraStacks : 0),
            maxStacksBonus: extraMaxStacks,
            value: ef.value !== undefined ? ef.value * (isAllyTarget ? melodyEmpowerMul : 1) : undefined,
            dotMultiplier: ef.dotMultiplier,
            dotMultiplierBonus: dotMulBonus,
            effectResistAdd: ef.effectResistAdd !== undefined ? ef.effectResistAdd * melodyEmpowerMul : undefined,
            controlResistAdd: ef.controlResistAdd !== undefined ? ef.controlResistAdd * melodyEmpowerMul : undefined,
            guaranteed: Boolean(ef.guaranteed),
          });
          if (r.ok && !isAllyTarget) {
            appliedDebuff = true;
          }
        }
        break;
      }

      // 21. 状态驱散（严格遵守 dispellable 配置：友方净化负面 / 敌方驱散增益）
      case 'dispel_status': {
        if (!statusSys) break;
        const dispelCount = (ef.maxCount || 1) + Math.floor(skMeta.dispelCountAdd || 0);
        const isEnemyDispel = ef.side === 'enemy' || resolved.side === 'enemy';
        const targets =
          ef.targetScope === 'self'
            ? [member]
            : ef.targetScope === 'all_allies'
              ? activeMembers.filter((m) => m.hero.alive)
              : isEnemyDispel
                ? resolved.side === 'enemy'
                  ? resolved.targets
                  : []
                : resolved.side === 'hero'
                  ? resolved.targets
                  : [member];

        for (const tgt of targets) {
          const tid = isEnemyDispel ? tgt.uid : tgt.hero?.id;
          const alive = isEnemyDispel ? tgt.alive : tgt.hero?.alive;
          if (!tid || !alive) continue;
          const removed = statusSys.dispelStatuses(tid, {
            maxCount: dispelCount,
            harmfulOnly: !isEnemyDispel,
            beneficialOnly: isEnemyDispel,
            categories: ef.categories || null,
            sourceUnitId: member.hero.id,
            skillId: skill.id,
          });
          if (removed.length > 0) {
            if (isEnemyDispel) appliedDebuff = true;
            combat._turnActions.push({
              kind: isEnemyDispel ? 'debuff' : 'buff',
              targetSide: isEnemyDispel ? 'enemy' : 'hero',
              targetId: tid,
              targetName: isEnemyDispel ? tgt.name : tgt.hero.name,
              amount: removed.length,
              note: `驱散${removed.length}项`,
            });
          }
        }
        break;
      }

      // 22. 非递归状态扩散（如燃烧蔓延扩散灼烧层数）
      case 'spread_status': {
        if (!statusSys) break;
        const aliveEnemies = combat.enemies.filter((e) => e.alive);
        if (aliveEnemies.length === 0) break;
        const targetStatusId = ef.statusId || 'burn';
        const donor =
          (primaryEnemyTarget && statusSys.getStatusStacks(primaryEnemyTarget.uid, targetStatusId) > 0
            ? primaryEnemyTarget
            : aliveEnemies.find((e) => statusSys.getStatusStacks(e.uid, targetStatusId) > 0)) || null;
        if (donor) {
          const maxTargets = (ef.maxTargets || 3) + Math.floor(skMeta.spreadCountAdd || 0);
          const others = aliveEnemies.filter((e) => e.uid !== donor.uid).slice(0, maxTargets);
          const maxStacksCopy = (ef.maxStacksToCopy || 2) + Math.floor(skMeta.stackGainAdd || 0);
          const spreadRes = statusSys.spreadStatuses(donor.uid, others, {
            statusIds: [targetStatusId],
            maxStatuses: 1,
            maxStacksToCopy: maxStacksCopy,
            durationCap: ef.durationCap || 3,
            sourceUnitId: member.hero.id,
            casterStats: heroStats,
            skillId: skill.id,
            skillName: skill.name,
            guaranteed: Boolean(ef.guaranteed),
          });
          if (spreadRes.some((r) => r.ok)) appliedDebuff = true;
        }
        // 若主目标尚无灼烧或仅剩单个敌人，为目标补充保底灼烧层数确保技能不空转
        if (!donor || aliveEnemies.length === 1) {
          const fallback = primaryEnemyTarget || aliveEnemies[0];
          const r = statusSys.applyStatus(fallback, targetStatusId, {
            sourceUnitId: member.hero.id,
            casterStats: heroStats,
            targetStats: fallback,
            skillId: skill.id,
            skillName: skill.name,
            stacks: (ef.fallbackStacks || 2) + Math.floor(skMeta.stackGainAdd || 0),
            duration: (ef.duration || 3) + Math.floor(skMeta.durationAdd || 0),
            maxStacksBonus: Math.floor(skMeta.maxStacksAdd || 0),
            dotMultiplierBonus: skMeta.statusDamageAdd || 0,
            guaranteed: Boolean(ef.guaranteed),
          });
          if (r.ok) appliedDebuff = true;
        }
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
    consumeAttackTriggeredBuffs(rt, statusSys, member.hero.id);
  }

  // 为纯增益/削弱/持续治疗/分担/充能/驱散类技能补充目标坐标记录，确保 PixelFX 精准落在目标卡片上
  if (combat._turnActions && combat._turnActions.length === 0 && resolved.targets.length > 0) {
    const isHot = effectList.some((ef) => ef.type === 'heal_over_time');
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
    totalStatusConsumed,
    tideEmpowered,
    melodyEmpowered,
    hasTargets: resolved.targets.length > 0,
  };
}
