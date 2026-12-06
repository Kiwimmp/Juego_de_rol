/**
 * 关底编队战斗时长/胜率分组统计：验证「双续航编队是否数学上无法击杀」。
 *   node scripts/audit-comp.js --hours=12 --preset=trinity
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
const HOURS = Number(argv.hours) || 12;
const PRESET = PARTY_PRESETS[argv.preset] ? argv.preset : 'trinity';

const engine = new GameEngine({ seed: 2026, enablePersistence: false, initialPreset: PRESET });
engine.init();
for (const k of ['autoEquip', 'autoSalvage', 'autoChallengeBoss', 'autoAdvance']) engine.setOption(k, true);

const runs = [];
let cur = null;
engine.bus.on(Events.COMBAT_SPAWN, (p) => {
  if (!p.isBoss) return;
  const es = engine.combat.enemies;
  cur = {
    squad: p.squadInfo?.name || '?',
    healingUnits: es.filter((e) => e.role === 'healer' || e.role === 'support').length,
    t0: engine.state.meta.playTimeSeconds,
    hp: es.reduce((s, e) => s + e.maxHp, 0),
    stage: p.stage,
  };
});
const close = (result) => {
  if (!cur) return;
  runs.push({ ...cur, result, dur: engine.state.meta.playTimeSeconds - cur.t0 });
  cur = null;
};
engine.bus.on(Events.COMBAT_WAVE_CLEARED, (p) => p.wasBoss && close('win'));
engine.bus.on(Events.COMBAT_PARTY_WIPE, (p) => p.wasBoss && close(p.reason === 'timeout' ? 'timeout' : 'wipe'));

engine.simulateSeconds(HOURS * 3600, 0.25);

const by = new Map();
for (const r of runs) {
  const k = `${r.squad} [${r.healingUnits}个续航位]`;
  const g = by.get(k) || { 编队: k, 次数: 0, 胜利: 0, 超时: 0, 团灭: 0, 总秒: 0, 最长秒: 0, 首次出现关: r.stage };
  g.次数++;
  if (r.result === 'win') g.胜利++;
  if (r.result === 'timeout') g.超时++;
  if (r.result === 'wipe') g.团灭++;
  g.总秒 += r.dur;
  g.最长秒 = Math.max(g.最长秒, r.dur);
  g.首次出现关 = Math.min(g.首次出现关, r.stage);
  by.set(k, g);
}
console.log(`\n===== 关底编队分组统计 ${PARTY_PRESETS[PRESET].name} / ${HOURS}h =====`);
console.table(
  [...by.values()].map((g) => ({
    编队: g.编队,
    首次出现关: g.首次出现关,
    次数: g.次数,
    胜率: `${((g.胜利 / g.次数) * 100).toFixed(1)}%`,
    超时: g.超时,
    团灭: g.团灭,
    平均秒: (g.总秒 / g.次数).toFixed(1),
    最长秒: g.最长秒.toFixed(0),
  }))
);
console.log(`当前关卡 ${engine.state.stage.maxUnlocked}，平均等级 ${(
  engine.party.getActiveMembers(engine.state).reduce((s, m) => s + m.hero.level, 0) /
  Math.max(1, engine.party.getActiveMembers(engine.state).length)
).toFixed(0)}，名义DPS ${formatNum(engine.stats.partySummary.totalDps, 0)}`);
