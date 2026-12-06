/**
 * 单场 Boss 战逐秒解剖：伤害 / 治疗 / 自动回血 / 实际血量 的去向。
 *   node scripts/audit-boss-trace.js --preset=trinity --hours=6 --stage=auto
 */
import { GameEngine } from '../src/GameEngine.js';
import { Events } from '../src/core/EventBus.js';
import { formatNum } from '../src/core/NumberUtils.js';
import { PARTY_PRESETS } from '../src/data/classes.js';

const argv = {};
for (const raw of process.argv.slice(2)) {
  const [k, v] = raw.replace(/^--/, '').split('=');
  argv[k] = v === undefined ? true : v;
}
const HOURS = Number(argv.hours) || 6;
const SEED = Number(argv.seed) || 2026;
const PRESET = PARTY_PRESETS[argv.preset] ? argv.preset : 'trinity';

const engine = new GameEngine({ seed: SEED, enablePersistence: false, initialPreset: PRESET });
engine.init();
for (const k of ['autoEquip', 'autoSalvage', 'autoChallengeBoss', 'autoAdvance']) engine.setOption(k, true);
engine.simulateSeconds(HOURS * 3600, 0.25);

const stage = engine.state.stage.current;
const targetStage = argv.stage && argv.stage !== 'auto' ? Number(argv.stage) : stage;
engine.state.stage.maxUnlocked = Math.max(engine.state.stage.maxUnlocked, targetStage);
engine.setStage(targetStage);
engine.resetCombatMeters();

// 强制召唤关底精英小队
engine.challengeBossNow();
const enemies = engine.combat.enemies;
const hp0 = enemies.map((e) => e.maxHp);
const dmg = enemies.map(() => 0);
const heal = enemies.map(() => 0);
const hp = enemies.map((e) => e.hp);
const alive = enemies.map((e) => true);
const names = enemies.map((e) => `${e.name}(${e.className})`);
const maxHp = enemies.map((e) => e.maxHp);
const regenPerSec = enemies.map((e) => e.hpRegen);

const idx = new Map(enemies.map((e, i) => [e.uid, i]));

engine.bus.on(Events.COMBAT_HIT, (p) => {
  if (p.source !== 'hero') return;
  const i = enemies.findIndex((e) => e.name === p.target);
  if (i >= 0) dmg[i] += p.damage;
});
engine.bus.on(Events.COMBAT_SKILL, (p) => {
  if (p.source !== 'hero') return;
  const i = enemies.findIndex((e) => e.name === p.target);
  if (i >= 0) dmg[i] += p.damage;
});
engine.bus.on(Events.COMBAT_HEAL, (p) => {
  if (p.side !== 'enemy') return;
  const i = enemies.findIndex((e) => e.name === p.targetName);
  if (i >= 0) heal[i] += p.actualHeal;
});

console.log(`\n===== 单场 Boss 战解剖：关卡 ${targetStage} / ${PARTY_PRESETS[PRESET].name} =====`);
console.log('敌方小队：' + names.join('，'));
console.log('血量：' + maxHp.map((v) => formatNum(v, 0)).join('，'));
console.log('每秒回血：' + regenPerSec.map((v) => formatNum(v, 0)).join('，') + `  (合计 ${formatNum(regenPerSec.reduce((a, b) => a + b, 0), 0)}/s)`);
const partyDps = engine.stats.partySummary.totalDps;
console.log(`我方名义 DPS：${formatNum(partyDps, 0)}`);

const rows = [];
let t = 0;
const step = 0.1;
let regenTotal = 0;
let prevHp = enemies.map((e) => e.hp);
for (let i = 0; i < 400; i++) {
  engine.combat.update(engine.state, step);
  t += step;
  // 回血 = 实际血量变化 - (-本帧伤害 + 本帧治疗) ；由于事件已累计，直接逐帧差分
  for (let j = 0; j < enemies.length; j++) {
    const hpNow = enemies[j].alive ? enemies[j].hp : 0;
    // 该帧内 hp 变化量由 伤害/治疗/回血 共同造成；用「非事件部分」推断回血
  }
  if (Math.abs(t - Math.round(t)) < 1e-9 && Math.round(t) % 2 === 0) {
    const cur = enemies.map((e) => (e.alive ? e.hp : 0));
    rows.push({
      秒: Math.round(t),
      '存活': enemies.filter((e) => e.alive).length,
      '累计伤害': formatNum(dmg.reduce((a, b) => a + b, 0), 0),
      '累计治疗': formatNum(heal.reduce((a, b) => a + b, 0), 0),
      '剩余血池': formatNum(cur.reduce((a, b) => a + b, 0), 0),
      '池血量%': `${((cur.reduce((a, b) => a + b, 0) / maxHp.reduce((a, b) => a + b, 0)) * 100).toFixed(1)}%`,
      '名义DPS': formatNum(partyDps, 0),
    });
  }
  if (!enemies.some((e) => e.alive)) break;
  if (engine.combat.isBossEncounter && engine.combat.bossTimer <= 0) break;
}
console.table(rows);

const pool = maxHp.reduce((a, b) => a + b, 0);
const totalDmg = dmg.reduce((a, b) => a + b, 0);
const totalHeal = heal.reduce((a, b) => a + b, 0);
const remaining = enemies.reduce((s, e) => s + (e.alive ? e.hp : 0), 0);
// 回血 ≈ 剩余 + 伤害 - 治疗 - 池 (若为负则为负)
const regenImplied = remaining + totalDmg - totalHeal - pool;
console.log('-- 40 秒窗口收支 --');
console.table([
  {
    面板血池: formatNum(pool, 0),
    我方总伤害: formatNum(totalDmg, 0),
    敌方治疗: formatNum(totalHeal, 0),
    '回血(推算)': formatNum(regenImplied, 0),
    剩余血量: formatNum(remaining, 0),
    '有效血池=血池+治疗+回血': formatNum(pool + totalHeal + Math.max(0, regenImplied), 0),
    '有效血池/面板血池': ((pool + totalHeal + Math.max(0, regenImplied)) / pool).toFixed(2),
    '真实DPS/名义DPS': `${((totalDmg / 40) / partyDps * 100).toFixed(2)}%`,
    '40s完成度': `${((totalDmg / (pool + totalHeal + Math.max(0, regenImplied))) * 100).toFixed(1)}%`,
  },
]);

// 一次普攻的伤害保底检查
const hero = engine.party.getActiveMembers(engine.state)[2];
const st = engine.stats.getHeroStats(hero.hero.id);
console.log('-- 我方单体普攻的理论/实际（抽查 5% 保底是否生效）--');
console.log({
  角色: hero.hero.name,
  攻击: formatNum(st.atk, 0),
  阵型增伤: hero.formation.dmgDealtMul,
  敌方防御: formatNum(enemies[0].def, 0),
  '减伤K': (100 * (1 + enemies[0].level * 0.08)).toFixed(0),
  '理论无减伤单次': formatNum(st.atk * hero.formation.dmgDealtMul, 0),
  '5%保底后单次': formatNum(st.atk * hero.formation.dmgDealtMul * 0.05, 0),
});
