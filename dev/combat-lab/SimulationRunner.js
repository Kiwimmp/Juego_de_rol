/**
 * Combat Lab 模拟执行器
 * 直接调用真实公式/StatusSystem/BattleEffects，不复制一套独立数值。
 */
import { RNG } from '../../src/core/RNG.js';
import {
  calcDamage,
  calcHeal,
  calcShieldAmount,
  DAMAGE_SCALE,
} from '../../src/data/formulas.js';
import {
  calcControlDuration,
  calcStatusApplyChance,
  getUnitId,
  StatusSystem,
} from '../../src/systems/StatusSystem.js';
import { getStatusConfig, STATUS_CATEGORIES } from '../../src/data/statusEffects.js';
import {
  canConsumeEp,
  canConsumeResource,
  consumeEp,
  consumeResource,
  gainEp,
  gainResource,
  getEp,
  getResource,
  getResourceConfig,
} from '../../src/systems/BattleEffects.js';
import {
  computeHeroRuntimeModifiers,
} from '../../src/systems/BattleEffects.js';
import { getEffectiveSkillForHero } from '../../src/data/skillTrees.js';
import { SKILLS_MAP } from '../../src/data/skills.js';
import { createCharacterEngine, createEngine } from './TestStateFactory.js';
import { summarize, histogram } from './Statistics.js';
import { CombatRecorder } from './CombatRecorder.js';

const DETERMINISTIC = { chance: () => false, float: () => 0.5 };
const FORCE_CRIT = { chance: () => true, float: () => 0.5 };

export function effectiveSkill(hero, skill) {
  if (!skill) return null;
  const base = skill.id ? SKILLS_MAP[skill.id] || skill : skill;
  return hero ? getEffectiveSkillForHero(hero, base) : base;
}

export function damageOptions(skill, extra = {}) {
  return {
    skillMultiplier: skill?.damageMultiplier ?? 1,
    defScaling: skill?.defScaling ?? 0,
    armorPen: skill?.armorPen ?? 0,
    damageType: skill?.damageType || 'physical',
    ...extra,
  };
}

function makeRng(seed) {
  return new RNG(seed);
}

export function runDamage({
  attacker,
  target,
  skill = null,
  seed = 20261211,
  trials = 1000,
  targetHp = target?.maxHp || 100000,
  shield = 0,
  extraOptions = {},
} = {}) {
  const opts = damageOptions(skill, extraOptions);
  const rng = makeRng(seed);
  const samples = [];
  const crits = [];
  let first = null;
  for (let i = 0; i < Math.max(1, trials); i++) {
    const res = calcDamage(attacker, target, opts, rng);
    if (!first) first = res;
    samples.push(res.damage);
    crits.push(res.isCrit);
  }
  const nonCrit = calcDamage(attacker, target, opts, DETERMINISTIC);
  const crit = calcDamage(attacker, target, opts, FORCE_CRIT);
  const critRate = Math.min(0.95, Math.max(0, attacker.critRate || 0));
  const expected = nonCrit.damage * (1 + critRate * ((attacker.critDmg || 1.5) - 1));
  const firstDamage = first?.damage ?? 0;
  const absorbed = Math.min(shield, firstDamage);
  return {
    mode: 'damage',
    skill,
    options: opts,
    nonCrit,
    crit,
    expected,
    first,
    samples,
    stats: summarize(samples),
    critCount: crits.filter(Boolean).length,
    critRateSample: crits.length ? crits.filter(Boolean).length / crits.length : 0,
    target: { maxHp: targetHp, hpAfter: Math.max(0, targetHp - (firstDamage - absorbed)), shield, shieldAfter: Math.max(0, shield - firstDamage), absorbed, overflow: Math.max(0, firstDamage - shield - targetHp) },
    pipeline: first?.breakdown || null,
  };
}

export function runMultiHit({
  attacker,
  target,
  skill = null,
  hits = 3,
  seed = 20261211,
  targetHp = target?.maxHp || 100000,
  shield = 0,
  stopOnDeath = true,
  extraOptions = {},
} = {}) {
  const opts = damageOptions(skill, extraOptions);
  const rng = makeRng(seed);
  let hp = targetHp;
  let sh = shield;
  let total = 0;
  let totalRaw = 0;
  const rows = [];
  for (let i = 0; i < Math.max(1, hits); i++) {
    if (stopOnDeath && hp <= 0) {
      rows.push({ hit: i + 1, skipped: true });
      continue;
    }
    const res = calcDamage(attacker, target, opts, rng);
    const absorbed = Math.min(sh, res.damage);
    const hpLoss = Math.min(hp, res.damage - absorbed);
    sh = Math.max(0, sh - res.damage);
    hp = Math.max(0, hp - hpLoss);
    total += res.damage;
    totalRaw += res.damage;
    rows.push({
      hit: i + 1,
      damage: res.damage,
      isCrit: res.isCrit,
      absorbed,
      hpLoss,
      hpAfter: hp,
      shieldAfter: sh,
    });
  }
  const damages = rows.filter((r) => !r.skipped).map((r) => r.damage);
  return {
    mode: 'multi',
    rows,
    total,
    totalRaw,
    targetHp,
    hpAfter: hp,
    shieldAfter: sh,
    stats: summarize(damages),
    expectedTotal: damages.length * (damages.reduce((a, b) => a + b, 0) / Math.max(1, damages.length)),
    anyCrit: rows.some((r) => r.isCrit),
    allCrit: rows.filter((r) => !r.skipped).every((r) => r.isCrit),
    critCount: rows.filter((r) => r.isCrit).length,
  };
}

export function runHeal({
  caster,
  target,
  skill = null,
  seed = 20261211,
  targetHp = target?.maxHp || 100000,
  missingHp = 0,
  healMultiplier = 1,
} = {}) {
  const rng = makeRng(seed);
  const healSkill = {
    healAtkMultiplier: (skill?.healAtkMultiplier || 0) * healMultiplier,
    healMaxHpRatio: (skill?.healMaxHpRatio || 0) * healMultiplier,
  };
  const res = calcHeal(caster, target, healSkill, rng);
  const missing = Math.max(0, Math.min(target?.maxHp || targetHp, missingHp || targetHp - targetHp));
  const effective = Math.min(missing, res.amount);
  return {
    mode: 'heal',
    skill: healSkill,
    result: res,
    effective,
    overheal: Math.max(0, res.amount - effective),
    efficiency: res.amount > 0 ? effective / res.amount : 0,
    missing,
  };
}

export function runShield({ caster, target, skill = null } = {}) {
  const effect = skill?.effects?.find((e) => e.type === 'shield') || {
    casterMaxHpRatio: skill?.shieldMaxHpRatio || 0,
    casterMagicAtkMultiplier: skill?.shieldAtkMultiplier || 0,
  };
  const amount = calcShieldAmount(caster, effect);
  const cap = target?.maxHp || 0;
  return {
    mode: 'shield',
    effect,
    amount,
    cappedAmount: cap ? Math.min(cap, amount) : amount,
    cap,
    shieldPower: caster?.shieldPower || 0,
  };
}

/**
 * 使用真实 StatusSystem 逐回合结算 DoT。
 */
export function simulateDot({
  statusId = 'burn',
  stacks = 1,
  duration = 3,
  casterStats,
  targetStats,
  targetMaxHp = targetStats?.maxHp || 100000,
  targetHp = targetMaxHp,
  dotMultiplier = null,
  dotDamageType = null,
  turns = 8,
  seed = 20261211,
} = {}) {
  const cfg = getStatusConfig(statusId);
  const rng = makeRng(seed);
  const status = new StatusSystem(null, rng);
  const target = { uid: 'lab_target', alive: true, stats: targetStats, statusImmunities: [] };
  status.applyStatus(target, statusId, {
    sourceUnitId: 'lab_caster',
    casterStats,
    targetStats,
    duration,
    stacks,
    dotMultiplier: dotMultiplier ?? cfg?.effects?.[0]?.baseMultiplier ?? 0.3,
    dotDamageType: dotDamageType || cfg?.effects?.[0]?.damageType || 'magic',
    guaranteed: true,
    justApplied: false,
  });
  const ticks = [];
  let hp = targetHp;
  let total = 0;
  for (let t = 1; t <= Math.max(1, turns); t++) {
    const modsBefore = status.getEffectiveModifiers('lab_target');
    const skip = Boolean(modsBefore.skipAction);
    let tickAmount = 0;
    if (!skip) {
      const res = status.processTurnStart(target, {
        targetStats,
        isAlive: () => hp > 0,
        onDotDamage: (raw) => raw,
      });
      tickAmount = res.dotDamageTotal;
      total += tickAmount;
      hp = Math.max(0, hp - tickAmount);
    }
    const snapshots = status.getUnitStatusSnapshots('lab_target');
    ticks.push({
      turn: t,
      skipped: skip,
      amount: tickAmount,
      total,
      hp,
      stacks: snapshots[0]?.stacks || 0,
      remainingTurns: snapshots[0]?.remainingTurns || 0,
      statuses: snapshots,
    });
    status.processTurnEnd(target, {});
    if (!status.hasStatus('lab_target', statusId) || hp <= 0) {
      // 继续记录剩余回合的空窗，便于画时间轴
    }
  }
  return {
    mode: 'dot',
    statusId,
    config: cfg,
    ticks,
    total,
    targetHp,
    targetHpAfter: hp,
    history: histogram(ticks.map((t) => t.amount), 8),
    finalStatuses: status.getUnitStatusSnapshots('lab_target'),
  };
}

export function simulateStatusApply({
  statusId = 'freeze',
  baseChance = null,
  duration = null,
  stacks = 1,
  casterStats = {},
  targetStats = {},
  immunities = [],
  iterations = 1000,
  seed = 20261211,
  timelineTurns = 8,
  applyProtection = true,
} = {}) {
  const cfg = getStatusConfig(statusId);
  const theoretical = calcStatusApplyChance(cfg, casterStats, targetStats, {
    baseChance: baseChance ?? cfg?.baseChance ?? 1,
  });
  const examples = [];
  let success = 0;
  let immune = 0;
  let resisted = 0;
  let failed = 0;
  let totalDuration = 0;
  const timelines = [];
  for (let i = 0; i < Math.max(1, iterations); i++) {
    const rng = new RNG(seed + i * 7919);
    const status = new StatusSystem(null, rng);
    const target = { uid: 'lab_target', alive: true, stats: targetStats, statusImmunities: immunities };
    const res = status.applyStatus(target, statusId, {
      sourceUnitId: 'lab_caster',
      casterStats,
      targetStats,
      baseChance: baseChance ?? undefined,
      duration: duration ?? undefined,
      stacks,
      guaranteed: false,
      justApplied: false,
    });
    if (res.outcome === 'immune') immune++;
    else if (res.ok) {
      success++;
      totalDuration += res.instance?.remainingTurns || 0;
      if (applyProtection && cfg?.category === STATUS_CATEGORIES.HARD_CONTROL) {
        status.applyStatus(target, 'hard_control_protection', {
          sourceUnitId: 'system',
          casterStats: {},
          targetStats,
          guaranteed: true,
          duration: 1,
        });
      }
    } else if (res.outcome === 'resisted') resisted++;
    else failed++;

    if (examples.length < 12) {
      examples.push({ outcome: res.outcome, chance: res.chance, instance: res.instance, reason: res.reason });
    }
    if (i < 6) {
      const timeline = [];
      let hp = targetStats.maxHp || 100000;
      for (let t = 1; t <= timelineTurns; t++) {
        const mods = status.getEffectiveModifiers('lab_target');
        timeline.push({
          turn: t,
          skip: Boolean(mods.skipAction),
          statuses: status.getUnitStatusSnapshots('lab_target').map((s) => s.statusId),
        });
        status.processTurnEnd(target, {});
        hp = Math.max(0, hp);
      }
      timelines.push({ trial: i, timeline });
    }
  }
  const n = Math.max(1, iterations);
  return {
    mode: 'status',
    statusId,
    config: cfg,
    theoretical,
    iterations: n,
    success,
    immune,
    resisted,
    failed,
    successRate: success / n,
    immuneRate: immune / n,
    resistRate: resisted / n,
    failRate: failed / n,
    avgDuration: success ? totalDuration / success : 0,
    examples,
    timelines,
  };
}

export function simulateModifiers({
  statusIds = ['atk_up'],
  casterStats = {},
  targetStats = {},
  seed = 20261211,
  damageSkill = null,
} = {}) {
  const rng = new RNG(seed);
  const status = new StatusSystem(null, rng);
  const target = { uid: 'lab_target', alive: true, stats: targetStats, statusImmunities: [] };
  const applied = [];
  for (const id of statusIds) {
    const cfg = getStatusConfig(id);
    if (!cfg) continue;
    const res = status.applyStatus(target, id, {
      sourceUnitId: 'lab_caster',
      casterStats,
      targetStats,
      duration: 99,
      guaranteed: true,
      justApplied: false,
    });
    applied.push({ id, name: cfg.name, category: cfg.category, ok: res.ok });
  }
  const mods = status.getEffectiveModifiers('lab_target');
  const rt = { heroId: 'lab_target' };
  const runtimeMods = computeHeroRuntimeModifiers(rt, status, 'lab_target');
  const modifiedTarget = {
    ...targetStats,
    atk: (targetStats.atk || 0) * (1 + mods.atkPct - mods.atkDownPct),
    magicAtk: (targetStats.magicAtk || 0) * (1 + mods.magicAtkPct),
    def: (targetStats.def || 0) * (1 + mods.defPct - mods.defDownPct),
    magicDef: (targetStats.magicDef || 0) * (1 + mods.magicDefPct - mods.magicDefDownPct),
    critRate: Math.min(0.95, (targetStats.critRate || 0) + mods.critRateFlat),
    dmgReduction: Math.min(0.55, (targetStats.dmgReduction || 0) + mods.dmgReductionFlat),
  };
  const baseline = damageSkill
    ? calcDamage(casterStats, targetStats, damageOptions(damageSkill), DETERMINISTIC).damage
    : null;
  const modified = damageSkill
    ? calcDamage(casterStats, modifiedTarget, damageOptions(damageSkill), DETERMINISTIC).damage
    : null;
  return {
    mode: 'modifiers',
    applied,
    modifiers: mods,
    runtimeMods,
    baseStats: targetStats,
    modifiedStats: modifiedTarget,
    baselineDamage: baseline,
    modifiedDamage: modified,
    damageDelta: baseline !== null ? modified - baseline : null,
    statuses: status.getUnitStatusSnapshots('lab_target'),
  };
}

export function simulateResources({
  characterId = 'shield_knight',
  actions = ['basic', 'skill:0', 'skill:1', 'ultimate'],
  seed = 20261211,
} = {}) {
  const { engine, hero } = createCharacterEngine(characterId, 30, seed);
  const rt = { ep: 0, resource: 0, heroId: hero.id };
  const cfg = getResourceConfig(characterId);
  const rows = [];
  let resource = 0;
  let ep = 0;
  const skills = engine.stats.getEquippedActiveSkills(hero);
  const ultimate = engine.stats.getEquippedUltimateSkill(hero);
  for (const action of actions) {
    const before = { resource: getResource(rt), ep: getEp(rt) };
    let note = '';
    if (action === 'basic') {
      ep = gainEp(rt, 15, 'basic');
      if (cfg) resource = gainResource(rt, characterId, 0);
      note = '普攻：EP +15';
    } else if (action.startsWith('skill:')) {
      const idx = Number(action.split(':')[1]) || 0;
      const sk = skills[idx] || skills[0];
      if (sk) {
        if (sk.resourceCost && !canConsumeResource(rt, sk.resourceCost)) {
          note = `资源不足，无法释放 ${sk.name}`;
        } else {
          if (sk.resourceCost) resource = consumeResource(rt, sk.resourceCost);
          if (sk.resourceGain) resource = gainResource(rt, characterId, sk.resourceGain);
          ep = gainEp(rt, sk.epGain ?? 20, 'skill');
          note = `释放 ${sk.name}：资源 ${sk.resourceCost ? '-' + JSON.stringify(sk.resourceCost) : '+' + (sk.resourceGain || 0)}，EP +${sk.epGain ?? 20}`;
        }
      } else note = '无可用技能';
    } else if (action === 'ultimate') {
      if (!canConsumeEp(rt, 100)) note = 'EP 不足，无法释放终极技能';
      else {
        ep = consumeEp(rt, 100);
        note = `终极技能 ${ultimate?.name || ''}：EP -100`;
      }
    }
    rows.push({
      action,
      before,
      after: { resource: getResource(rt), ep: getEp(rt) },
      resourceMax: cfg?.max || 0,
      note,
    });
  }
  return {
    mode: 'resource',
    characterId,
    config: cfg,
    rows,
    final: { resource: getResource(rt), ep: getEp(rt) },
    skills,
    ultimate,
  };
}

export function runBattle({
  characterId = null,
  stage = 30,
  forceElite = false,
  seed = 20261211,
  maxActions = 40,
  maxSeconds = 600,
  stepSeconds = 0.25,
} = {}) {
  const engine = characterId
    ? createCharacterEngine(characterId, 50, seed).engine
    : createEngine(seed);
  engine.startBattle({ stageId: stage, forceEliteSquad: forceElite });
  const recorder = new CombatRecorder(engine.bus);
  recorder.start(engine.combat.battleContext?.battleId || `lab_${seed}`);
  const startTurn = engine.combat.turnCount || 0;
  let seconds = 0;
  let guard = 0;
  while (seconds < maxSeconds && guard < 20000) {
    const before = engine.combat.turnCount || 0;
    engine.combat.update(engine.state, stepSeconds);
    seconds += stepSeconds;
    guard++;
    const after = engine.combat.turnCount || 0;
    if (after - startTurn >= maxActions) break;
    if (after === before && seconds > 5 && !engine.combat.enemies?.length) {
      // 等待下一波刷新时继续推进，但设上限
    }
  }
  const heroes = engine.state.roster.map((h) => {
    const st = engine.stats.getHeroStats(h.id) || {};
    const rt = engine.combat.heroRuntime[h.id] || {};
    return {
      id: h.id,
      name: h.name,
      characterId: h.characterId,
      hp: h.hp,
      maxHp: st.maxHp,
      alive: h.alive,
      ep: rt.ep || 0,
      resource: rt.resource || 0,
      shield: rt.shield || 0,
    };
  });
  const enemies = (engine.combat.enemies || []).map((e) => ({
    uid: e.uid,
    name: e.name,
    hp: e.hp,
    maxHp: e.maxHp,
    alive: e.alive,
  }));
  const meters = Object.entries(engine.combat.heroMeters || {}).map(([id, m]) => ({ id, ...m }));
  recorder.stop();
  return {
    mode: 'battle',
    engine: undefined,
    seconds,
    turns: (engine.combat.turnCount || 0) - startTurn,
    round: engine.combat.round || 1,
    heroes,
    enemies,
    meters,
    records: recorder.records,
    logText: recorder.toText(),
    partyWipe: engine.combat.turnCount === 0,
  };
}

export function scanAttribute({
  statId = 'atk',
  from = 10,
  to = 500,
  step = 10,
  attacker,
  target,
  skill = null,
  seed = 20261211,
  trials = 200,
} = {}) {
  const points = [];
  const lo = Math.min(from, to);
  const hi = Math.max(from, to);
  const inc = Math.max(0.0001, Math.abs(step));
  for (let v = lo; v <= hi + 1e-9; v += inc) {
    const atk = { ...attacker, [statId]: v };
    const r = runDamage({ attacker: atk, target, skill, seed, trials });
    points.push({ x: v, y: r.stats.mean, expected: r.expected, crit: r.critRateSample });
  }
  return { statId, points, from: lo, to: hi, step: inc };
}

export function scanHeatmap({
  xStat = 'critRate',
  yStat = 'critDmg',
  xFrom = 0,
  xTo = 0.75,
  xStep = 0.15,
  yFrom = 1.5,
  yTo = 3,
  yStep = 0.3,
  attacker,
  target,
  skill = null,
  seed = 20261211,
  trials = 100,
} = {}) {
  const xs = [];
  const ys = [];
  for (let x = Math.min(xFrom, xTo); x <= Math.max(xFrom, xTo) + 1e-9; x += Math.abs(xStep)) xs.push(x);
  for (let y = Math.min(yFrom, yTo); y <= Math.max(yFrom, yTo) + 1e-9; y += Math.abs(yStep)) ys.push(y);
  const cells = [];
  let max = 0;
  for (const y of ys) {
    for (const x of xs) {
      const atk = { ...attacker, [xStat]: x, [yStat]: y };
      const r = runDamage({ attacker: atk, target, skill, seed, trials });
      max = Math.max(max, r.stats.mean);
      cells.push({ x, y, value: r.stats.mean });
    }
  }
  return { xStat, yStat, xs, ys, cells, max };
}

export function theoreticalStatusChance(statusId, casterStats, targetStats, baseChance = null) {
  const cfg = getStatusConfig(statusId);
  return calcStatusApplyChance(cfg, casterStats, targetStats, { baseChance: baseChance ?? cfg?.baseChance ?? 1 });
}

export function theoreticalControlDuration(statusId, baseDuration, casterStats, targetStats) {
  const cfg = getStatusConfig(statusId);
  return calcControlDuration(baseDuration, casterStats, targetStats, cfg?.category === STATUS_CATEGORIES.HARD_CONTROL);
}
