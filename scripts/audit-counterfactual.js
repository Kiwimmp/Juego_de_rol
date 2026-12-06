/**
 * 反事实实验：验证 Boss 卡关的因果链（只读诊断，仅在内存中临时改写敌方治疗系数）。
 *   node scripts/audit-counterfactual.js --hours=6
 */
import { BALANCE_CONSTANTS } from '../src/data/formulas.js';
import { PARTY_PRESETS } from '../src/data/classes.js';
import { ENEMY_CLASSES, ENEMY_SKILLS_MAP } from '../src/data/enemyClasses.js';
import { GameEngine } from '../src/GameEngine.js';
import { Events } from '../src/core/EventBus.js';
import { formatNum } from '../src/core/NumberUtils.js';

const argv = {};
for (const raw of process.argv.slice(2)) {
  const [k, v] = raw.replace(/^--/, '').split('=');
  argv[k] = v === undefined ? true : v;
}
const HOURS = Number(argv.hours) || 6;
const SEED = Number(argv.seed) || 2026;
const PRESET = PARTY_PRESETS[argv.preset] ? argv.preset : 'trinity';
const pct = (v) => `${(v * 100).toFixed(2)}%`;

function run(label, patch = null) {
  const original = {
    mend: ENEMY_SKILLS_MAP.enemy_mend.healMaxHpRatio,
    mass: ENEMY_SKILLS_MAP.enemy_mass_heal.healMaxHpRatio,
    rally: ENEMY_SKILLS_MAP.enemy_rally_heal.healMaxHpRatio,
    regen: Object.fromEntries(Object.values(ENEMY_CLASSES).map((c) => [c.id, c.hpRegenRatio])),
  };
  if (patch) patch();
  const engine = new GameEngine({ seed: SEED, enablePersistence: false, initialPreset: PRESET });
  engine.init();
  for (const k of ['autoEquip', 'autoSalvage', 'autoChallengeBoss', 'autoAdvance']) engine.setOption(k, true);

  const runs = [];
  let cur = null;
  engine.bus.on(Events.COMBAT_SPAWN, (p) => {
    if (!p.isBoss) return;
    const es = engine.combat.enemies;
    cur = {
      stage: p.stage,
      t0: engine.state.meta.playTimeSeconds,
      hp: es.reduce((s, e) => s + e.maxHp, 0),
      dmg: 0,
      heal: 0,
      hasHealer: es.some((e) => e.role === 'healer'),
    };
  });
  engine.bus.on(Events.COMBAT_HIT, (p) => {
    if (cur && p.source === 'hero') cur.dmg += p.damage;
  });
  engine.bus.on(Events.COMBAT_SKILL, (p) => {
    if (cur && p.source === 'hero') cur.dmg += p.damage;
  });
  engine.bus.on(Events.COMBAT_HEAL, (p) => {
    if (cur && p.side === 'enemy') cur.heal += p.actualHeal;
  });
  const close = (result) => {
    if (!cur) return;
    runs.push({
      ...cur,
      result,
      dur: engine.state.meta.playTimeSeconds - cur.t0,
      completion: cur.dmg / Math.max(1, cur.hp + cur.heal),
    });
    cur = null;
  };
  engine.bus.on(Events.COMBAT_WAVE_CLEARED, (p) => p.wasBoss && close('win'));
  engine.bus.on(Events.COMBAT_PARTY_WIPE, (p) => p.wasBoss && close(p.reason === 'timeout' ? 'timeout' : 'wipe'));

  // 金币来源拆分
  let killGold = 0;
  engine.bus.on(Events.COMBAT_KILL, (p) => {
    killGold += p.goldGain;
  });

  engine.simulateSeconds(HOURS * 3600, 0.25);

  ENEMY_SKILLS_MAP.enemy_mend.healMaxHpRatio = original.mend;
  ENEMY_SKILLS_MAP.enemy_mass_heal.healMaxHpRatio = original.mass;
  ENEMY_SKILLS_MAP.enemy_rally_heal.healMaxHpRatio = original.rally;
  for (const c of Object.values(ENEMY_CLASSES)) c.hpRegenRatio = original.regen[c.id];

  const withHeal = runs.filter((r) => r.hasHealer);
  const noHeal = runs.filter((r) => !r.hasHealer);
  const avg = (a, f) => (a.length ? a.reduce((s, x) => s + f(x), 0) / a.length : 0);
  const act = engine.party.getActiveMembers(engine.state);
  const gold = engine.state.statsTracker.totalGoldEarned;

  return {
    方案: label,
    关卡: engine.state.stage.maxUnlocked,
    均等: (act.reduce((s, m) => s + m.hero.level, 0) / Math.max(1, act.length)).toFixed(0),
    Boss尝试: runs.length,
    总胜率: pct(runs.filter((r) => r.result === 'win').length / Math.max(1, runs.length)),
    '带祭司Boss胜率': pct(withHeal.filter((r) => r.result === 'win').length / Math.max(1, withHeal.length)),
    '无祭司Boss胜率': pct(noHeal.filter((r) => r.result === 'win').length / Math.max(1, noHeal.length)),
    '带祭司完成度': pct(avg(withHeal, (r) => r.completion)),
    '无祭司完成度': pct(avg(noHeal, (r) => r.completion)),
    超时: engine.state.statsTracker.bossTimeouts || 0,
    团灭: engine.state.statsTracker.partyWipes,
    '击杀金币占比': pct(killGold / Math.max(1, gold)),
    '分解金币占比': pct((gold - killGold) / Math.max(1, gold)),
    总金币: formatNum(gold, 0),
    _runs: runs,
    _engine: engine,
  };
}

console.log(`\n##### 反事实实验 ${PARTY_PRESETS[PRESET].name} ${HOURS}h seed=${SEED} #####`);
const rows = [];
const baseline = run('基线', null);
rows.push(baseline);
rows.push(
  run('敌方%最大生命治疗 ×0.5', () => {
    ENEMY_SKILLS_MAP.enemy_mend.healMaxHpRatio = 0.06;
    ENEMY_SKILLS_MAP.enemy_mass_heal.healMaxHpRatio = 0.05;
    ENEMY_SKILLS_MAP.enemy_rally_heal.healMaxHpRatio = 0.04;
  })
);
rows.push(
  run('敌方%最大生命治疗 → 0', () => {
    ENEMY_SKILLS_MAP.enemy_mend.healMaxHpRatio = 0;
    ENEMY_SKILLS_MAP.enemy_mass_heal.healMaxHpRatio = 0;
    ENEMY_SKILLS_MAP.enemy_rally_heal.healMaxHpRatio = 0;
  })
);
rows.push(
  run('敌方每秒回血(percent-maxHp) → 0', () => {
    for (const c of Object.values(ENEMY_CLASSES)) c.hpRegenRatio = 0;
  })
);
rows.push(
  run('回血0 + 治疗0（完全无续航）', () => {
    for (const c of Object.values(ENEMY_CLASSES)) c.hpRegenRatio = 0;
    ENEMY_SKILLS_MAP.enemy_mend.healMaxHpRatio = 0;
    ENEMY_SKILLS_MAP.enemy_mass_heal.healMaxHpRatio = 0;
    ENEMY_SKILLS_MAP.enemy_rally_heal.healMaxHpRatio = 0;
  })
);

console.table(rows.map(({ _runs, _engine, ...rest }) => rest));

// 属性上限饱和
console.log('\n-- 六小时后各属性距离硬上限 --');
const e = baseline._engine;
console.table(
  e.party.getActiveMembers(e.state).map((m) => {
    const st = e.stats.getHeroStats(m.hero.id);
    return {
      角色: m.hero.name,
      等级: m.hero.level,
      '攻速(上限5)': `${st.atkSpeed.toFixed(2)} (${pct(st.atkSpeed / BALANCE_CONSTANTS.MAX_ATTACK_SPEED)})`,
      '暴击率(上限85%)': `${pct(st.critRate)} (${pct(st.critRate / BALANCE_CONSTANTS.MAX_CRIT_RATE)})`,
      '暴伤': pct(st.critDmg),
      '吸血(上限40%)': `${pct(st.lifesteal)} (${pct(st.lifesteal / BALANCE_CONSTANTS.MAX_LIFESTEAL)})`,
      '减伤(上限65%)': pct(st.dmgReduction || 0),
    };
  })
);

// 减伤公式：现状 vs 指数 K（用同一套 DEF 数据解析）
console.log('\n-- 减伤公式改造前后对比（我方→敌方，敌人 DEF 取关卡小怪）--');
const mitNow = (def, lv) => def / (def + BALANCE_CONSTANTS.DEF_K * (1 + lv * 0.08));
const mitFix = (def, lv) => def / (def + BALANCE_CONSTANTS.DEF_K * Math.pow(1.11, lv - 1));
const defAt = (stage) => 6 * Math.pow(1.11, stage - 1) * Math.pow(1.18, Math.floor((stage - 1) / 10));
const tbl = [];
for (const stage of [1, 10, 20, 30, 40, 50, 60, 80, 100, 150, 200]) {
  const def = defAt(stage);
  const now = Math.max(BALANCE_CONSTANTS.MIN_DAMAGE_RATIO, 1 - mitNow(def, stage));
  const fix = Math.max(0.15, Math.min(0.9, 1 - mitFix(def, stage)));
  tbl.push({
    关卡: stage,
    敌方DEF: formatNum(def, 0),
    '现K': formatNum(BALANCE_CONSTANTS.DEF_K * (1 + stage * 0.08), 0),
    '现伤害系数': pct(now),
    '改后K': formatNum(BALANCE_CONSTANTS.DEF_K * Math.pow(1.11, stage - 1), 0),
    '改后减伤': pct(mitFix(def, stage)),
    '改后伤害系数': pct(fix),
  });
}
console.table(tbl);
