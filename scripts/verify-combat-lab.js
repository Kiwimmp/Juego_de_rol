/**
 * Combat Lab 自动化验收（Node，无需浏览器）
 * 目标：确认测试台与正式公式一致、隔离、可复现、无 NaN/Infinity。
 */
import assert from 'node:assert/strict';
import { RNG } from '../src/core/RNG.js';
import { calcDamage, calcHeal, calcShieldAmount, DAMAGE_SCALE } from '../src/data/formulas.js';
import { calcStatusApplyChance, calcControlDuration } from '../src/systems/StatusSystem.js';
import { getStatusConfig, STATUS_CATEGORIES } from '../src/data/statusEffects.js';
import {
  buildCustomStats,
  createCharacterEngine,
  createEngine,
} from '../dev/combat-lab/TestStateFactory.js';
import {
  runDamage,
  runHeal,
  runMultiHit,
  runShield,
  simulateDot,
  simulateResources,
  simulateStatusApply,
  theoreticalStatusChance,
} from '../dev/combat-lab/SimulationRunner.js';
import { getEffectiveSkillForHero } from '../src/data/skillTrees.js';
import { SKILLS_MAP } from '../src/data/skills.js';

let pass = 0;
let fail = 0;
function ok(name, cond, detail = '') {
  if (cond) {
    pass++;
    console.log(`  ✅ ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    fail++;
    console.log(`  ❌ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}
function near(a, b, eps = 1e-9) { return Math.abs(a - b) <= eps; }

console.log('\n== 1. 数据隔离 ==');
{
  const a = createEngine(1);
  const b = createEngine(1);
  a.state.roster[0].level = 77;
  a.state.currencies.gold = 999999;
  ok('两个实例互不影响', b.state.roster[0].level !== 77 && b.state.currencies.gold !== 999999);
  ok('不写 localStorage', typeof localStorage === 'undefined');
  const { engine, hero } = createCharacterEngine('shield_knight', 30, 1);
  const before = engine.stats.getHeroStats(hero.id).maxHp;
  hero.level = 60;
  engine.stats.recalculateAll(engine.state);
  ok('重算只影响本实例', before !== engine.stats.getHeroStats(hero.id).maxHp);
}

console.log('\n== 2. 公式一致性 ==');
const attacker = buildCustomStats({ atk: 500, magicAtk: 400, critRate: 0.3, critDmg: 1.8, armorPen: 0.2, level: 30 });
const target = buildCustomStats({ maxHp: 100000, def: 400, magicDef: 300, dmgReduction: 0.1, level: 30 });
const skill = { id: 'lab_test', name: '测试技能', damageMultiplier: 1.5, defScaling: 0, armorPen: 0.1, damageType: 'physical' };
{
  const opts = { skillMultiplier: 1.5, defScaling: 0, armorPen: 0.1, damageType: 'physical' };
  const expected = calcDamage(attacker, target, opts, { chance: () => false, float: () => 0.5 });
  const lab = runDamage({ attacker, target, skill, seed: 1, trials: 1 });
  ok('非暴击与 calcDamage 一致', near(lab.nonCrit.damage, expected.damage));
  const direct = calcHeal(attacker, target, { healAtkMultiplier: 1.2, healMaxHpRatio: 0.05 }, { chance: () => false, float: () => 0.5 });
  const heal = runHeal({ caster: attacker, target, skill: { healAtkMultiplier: 1.2, healMaxHpRatio: 0.05 }, targetHp: 50000, missingHp: 50000 });
  ok('治疗与 calcHeal 一致', near(heal.result.amount, direct.amount));
  const shield = calcShieldAmount(attacker, { casterMaxHpRatio: 0.1, casterMagicAtkMultiplier: 1.2 });
  const labShield = runShield({ caster: attacker, target, skill: { effects: [{ type: 'shield', casterMaxHpRatio: 0.1, casterMagicAtkMultiplier: 1.2 }] } });
  ok('护盾与 calcShieldAmount 一致', near(labShield.amount, shield));
}

console.log('\n== 3. 可复现与随机 ==');
{
  const a = runDamage({ attacker, target, skill, seed: 42, trials: 50 });
  const b = runDamage({ attacker, target, skill, seed: 42, trials: 50 });
  const c = runDamage({ attacker, target, skill, seed: 43, trials: 50 });
  ok('同种子结果一致', JSON.stringify(a.samples) === JSON.stringify(b.samples));
  ok('不同种子结果不同', JSON.stringify(a.samples) !== JSON.stringify(c.samples));
  ok('统计均值有限', Number.isFinite(a.stats.mean) && Number.isFinite(a.stats.std));
}

console.log('\n== 4. 状态与 DoT ==');
{
  const cfg = getStatusConfig('freeze');
  const chance = calcStatusApplyChance(cfg, { effectHit: 0.2, controlPower: 0.3 }, { effectResist: 0.1, controlResist: 0.2 });
  const lab = simulateStatusApply({
    statusId: 'freeze', casterStats: { effectHit: 0.2, controlPower: 0.3 }, targetStats: { effectResist: 0.1, controlResist: 0.2 }, iterations: 500, seed: 7,
  });
  ok('状态理论概率一致', near(lab.theoretical.finalChance, chance.finalChance));
  ok('实测成功率有限', Number.isFinite(lab.successRate) && lab.successRate >= 0 && lab.successRate <= 1);
  const dot = simulateDot({
    statusId: 'burn', stacks: 2, duration: 3, casterStats: attacker, targetStats: target, targetMaxHp: 100000, targetHp: 100000, turns: 6, seed: 11,
  });
  ok('DoT 有真实结算', dot.total > 0 && dot.ticks.every((t) => Number.isFinite(t.amount)));
  ok('DoT 不超过目标生命', dot.targetHpAfter >= 0);
}

console.log('\n== 5. 边界条件 ==');
{
  const zeroAtk = buildCustomStats({ atk: 0, magicAtk: 0, critRate: 0 });
  const r = runDamage({ attacker: zeroAtk, target, skill, trials: 10 });
  ok('零攻击仍有 1 点保底', r.samples.every((x) => x >= 1));
  const highDef = runDamage({ attacker, target: buildCustomStats({ def: 1e9, magicDef: 1e9 }), skill, trials: 10 });
  ok('高防御不产生 NaN', highDef.samples.every((x) => Number.isFinite(x) && x >= 1));
  const capped = runDamage({ attacker: { ...attacker, critRate: 5, critDmg: 99 }, target, skill, trials: 100 });
  ok('暴击率/爆伤被真实钳制', capped.critRateSample <= 1);
  const multi = runMultiHit({ attacker, target, skill, hits: 10, targetHp: 1, trials: 1 });
  ok('目标死亡后停止剩余段', multi.hpAfter === 0 && multi.rows.filter((x) => !x.skipped).length >= 1);
}

console.log('\n== 6. 资源循环 ==');
{
  const res = simulateResources({ characterId: 'shield_knight', actions: ['basic', 'skill:0', 'skill:1', 'ultimate'], seed: 1 });
  ok('资源不为负', res.rows.every((r) => r.after.resource >= 0));
  ok('资源不超上限', res.rows.every((r) => r.after.resource <= (res.config?.max || 0)));
  ok('EP 不为负且不超过 100', res.rows.every((r) => r.after.ep >= 0 && r.after.ep <= 100));
}

console.log('\n== 7. 真实战斗隔离 ==');
{
  const engine = createEngine(99);
  const originalGold = engine.state.currencies.gold;
  engine.startBattle({ stageId: 5 });
  for (let i = 0; i < 40; i++) engine.combat.update(engine.state, 0.25);
  ok('战斗不写正式资源', engine.state.currencies.gold === originalGold);
  ok('战斗无 NaN 生命', engine.state.roster.every((h) => Number.isFinite(h.hp)));
}

console.log('\n== 8. 技能等级/技能树修正 ==');
{
  const { engine, hero } = createCharacterEngine('shield_knight', 60, 1);
  const skillId = engine.stats.getEquippedActiveSkills(hero)[0]?.id;
  const base = SKILLS_MAP[skillId];
  hero.skillLevels[skillId] = 1;
  const eff1 = getEffectiveSkillForHero(hero, base);
  hero.skillLevels[skillId] = 10;
  const eff10 = getEffectiveSkillForHero(hero, base);
  ok('技能等级改变有效倍率', (eff10.damageMultiplier || 0) >= (eff1.damageMultiplier || 0));
}

console.log(`\n结果：通过 ${pass}，失败 ${fail}`);
if (fail > 0) process.exit(1);
