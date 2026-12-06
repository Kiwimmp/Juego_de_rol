/**
 * 深度探针：验证「Boss 卡关」的真实成因、装备评分权重偏差、前期节奏与仿真步长敏感性。
 * 只读，不修改游戏数据。
 *   node scripts/audit-probe.js --presets=trinity,cleave,fortress,aoe_farm --hours=6
 */
import { BALANCE_CONSTANTS, calcExpectedDps, enemyUnitBaseStats, heroBaseStats } from '../src/data/formulas.js';
import { CLASSES, PARTY_PRESETS } from '../src/data/classes.js';
import { AFFIX_POOL, ITEM_RARITIES } from '../src/data/items.js';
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
const PRESETS = (argv.presets || Object.keys(PARTY_PRESETS).join(',')).split(',');

const mitFactor = (def, lv) => Math.max(BALANCE_CONSTANTS.MIN_DAMAGE_RATIO, 1 - def / (def + BALANCE_CONSTANTS.DEF_K * (1 + lv * 0.08)));
const pct = (v) => `${(v * 100).toFixed(2)}%`;

function makeEngine(preset, seed = SEED) {
  const e = new GameEngine({ seed, enablePersistence: false, initialPreset: preset });
  e.init();
  for (const k of ['autoEquip', 'autoSalvage', 'autoChallengeBoss', 'autoAdvance']) e.setOption(k, true);
  return e;
}

// ---------------------------------------------------------------------------
// A. 各阵容的 Boss 战细账（真实伤害 / 敌方治疗 / 完成度）
// ---------------------------------------------------------------------------
function bossLedger(preset, hours) {
  const engine = makeEngine(preset);
  const runs = [];
  let cur = null;

  engine.bus.on(Events.COMBAT_SPAWN, (p) => {
    if (!p.isBoss) return;
    const enemies = engine.combat.enemies;
    cur = {
      stage: p.stage,
      t0: engine.state.meta.playTimeSeconds,
      hp: enemies.reduce((s, e) => s + e.maxHp, 0),
      nominalDps: engine.stats.partySummary.totalDps,
      dmg: 0,
      healTaken: 0,
      squads: p.squadInfo?.name,
      comps: enemies.map((e) => e.className).join('+'),
    };
  });
  engine.bus.on(Events.COMBAT_HIT, (p) => {
    if (cur && p.source === 'hero') cur.dmg += p.damage;
  });
  engine.bus.on(Events.COMBAT_SKILL, (p) => {
    if (cur && p.source === 'hero') cur.dmg += p.damage;
  });
  engine.bus.on(Events.COMBAT_HEAL, (p) => {
    if (cur && p.side === 'enemy') cur.healTaken += p.actualHeal;
  });

  const close = (result) => {
    if (!cur) return;
    const dur = engine.state.meta.playTimeSeconds - cur.t0;
    runs.push({
      stage: cur.stage,
      result,
      dur,
      hp: cur.hp,
      dmg: cur.dmg,
      heal: cur.healTaken,
      nominalDps: cur.nominalDps,
      realDps: cur.dmg / Math.max(1e-6, dur),
      completion: cur.dmg / Math.max(1, cur.hp + cur.healTaken),
      healShare: cur.healTaken / Math.max(1, cur.hp + cur.healTaken),
      comps: cur.comps,
      squads: cur.squads,
    });
    cur = null;
  };

  engine.bus.on(Events.COMBAT_WAVE_CLEARED, (p) => {
    if (p.wasBoss) close('win');
  });
  engine.bus.on(Events.COMBAT_PARTY_WIPE, (p) => {
    if (p.wasBoss) close(p.reason === 'timeout' ? 'timeout' : 'wipe');
  });

  engine.simulateSeconds(hours * 3600, 0.25);

  const wins = runs.filter((r) => r.result === 'win');
  const fails = runs.filter((r) => r.result !== 'win');
  const avg = (a, f) => (a.length ? a.reduce((s, x) => s + f(x), 0) / a.length : 0);
  const act = engine.party.getActiveMembers(engine.state);
  const gearIlvl = act.map((m) => {
    const items = Object.values(m.hero.equipment || {}).filter(Boolean);
    return {
      角色: m.hero.name,
      职业: CLASSES[m.hero.classId].name,
      等级: m.hero.level,
      装等: items.length ? Math.round(items.reduce((s, i) => s + i.itemLevel, 0) / items.length) : 0,
      传说件数: items.filter((i) => i.rarity === 'legendary').length,
      战力: formatNum(engine.stats.getHeroStats(m.hero.id).powerScore, 0),
    };
  });

  return {
    preset,
    runs,
    summary: {
      阵容: PARTY_PRESETS[preset].name,
      关卡: engine.state.stage.maxUnlocked,
      等级: (act.reduce((s, m) => s + m.hero.level, 0) / Math.max(1, act.length)).toFixed(0),
      Boss尝试: runs.length,
      Boss胜利: wins.length,
      胜率: pct(wins.length / Math.max(1, runs.length)),
      失败平均完成度: pct(avg(fails, (r) => r.completion)),
      胜利平均秒: avg(wins, (r) => r.dur).toFixed(1),
      失败平均秒: avg(fails, (r) => r.dur).toFixed(1),
      '真实DPS/名义DPS': pct(avg(runs, (r) => r.realDps) / Math.max(1, avg(runs, (r) => r.nominalDps))),
      敌方治疗占血池: pct(avg(runs, (r) => r.healShare)),
      单人倒地: engine.state.statsTracker.heroDeaths,
      团灭: engine.state.statsTracker.partyWipes,
      超时: engine.state.statsTracker.bossTimeouts || 0,
    },
    gearIlvl,
    engine,
  };
}

// ---------------------------------------------------------------------------
// B. 前期节奏（前 20 分钟逐分钟）
// ---------------------------------------------------------------------------
function earlyPacing() {
  const engine = makeEngine('trinity');
  const rows = [];
  const zoneSeen = new Set();
  for (let min = 1; min <= 20; min++) {
    engine.simulateSeconds(60, 0.25);
    const s = engine.state;
    const act = engine.party.getActiveMembers(s);
    zoneSeen.add(s.stage.current);
    rows.push({
      分钟: min,
      关卡: s.stage.current,
      均等: (act.reduce((a, m) => a + m.hero.level, 0) / Math.max(1, act.length)).toFixed(1),
      Boss超时: s.statsTracker.bossTimeouts || 0,
      Boss击杀: s.statsTracker.bossKills,
      金币: formatNum(s.currencies.gold, 0),
    });
  }
  console.log('\n===== [B] 前 20 分钟节奏（经典铁三角）=====');
  console.table(rows);
  const zoneReached = engine.state.stage.current;
  console.log(`20 分钟抵达关卡 ${zoneReached}（4 个手工区域共 30 关，已跨区 ${Math.min(4, 1 + Math.floor((zoneReached - 1) / 10))} 个）。`);
}

// ---------------------------------------------------------------------------
// C. 装备评分权重校准（固定权重 vs 真实边际收益）
// ---------------------------------------------------------------------------
function affixCalibration() {
  console.log('\n===== [C] 装备副词条评分权重校准（后期真实边际收益 vs calcItemScore 权重）=====');
  const engine = makeEngine('trinity');
  engine.simulateSeconds(6 * 3600, 0.25);
  const rows = [];
  const SCORE_W = {
    atk: 4.5, maxHp: 0.45, def: 2.2, atkSpeed: 130, critRate: 320, critDmg: 100, lifesteal: 260,
  };
  const PCT_SCORE = { atkPct: 260, maxHpPct: 160, defPct: 140 };
  const act = engine.party.getActiveMembers(engine.state);

  for (const m of act) {
    const st = engine.stats.getHeroStats(m.hero.id);
    if (!st) continue;
    const skills = engine.stats.getUnlockedActiveSkills(m.hero);
    const baseDps = calcExpectedDps(st, skills, m.formation.dmgDealtMul);
    const val = (patch) => {
      const s2 = { ...st, ...patch };
      return calcExpectedDps(s2, skills, m.formation.dmgDealtMul) / baseDps - 1;
    };
    const rowsOne = [];
    for (const affix of AFFIX_POOL) {
      const mid = (affix.min + affix.max) / 2;
      let gain = 0;
      let score = 0;
      if (affix.mode === 'pct') {
        gain =
          affix.stat === 'atk' ? val({ atk: st.atk * (1 + mid) }) :
          affix.stat === 'maxHp' ? val({ maxHp: st.maxHp * (1 + mid) }) :
          affix.stat === 'def' ? val({ def: st.def * (1 + mid) }) :
          affix.stat === 'atkSpeed' ? val({ atkSpeed: st.atkSpeed * (1 + mid) }) : 0;
        score = mid * (PCT_SCORE[`${affix.stat}Pct`] || 0);
      } else {
        gain =
          affix.stat === 'critRate' ? val({ critRate: st.critRate + mid }) :
          affix.stat === 'critDmg' ? val({ critDmg: st.critDmg + mid }) :
          affix.stat === 'lifesteal' ? 0 :
          affix.stat === 'goldBonus' ? mid :
          affix.stat === 'expBonus' ? mid : 0;
        score = mid * (SCORE_W[affix.stat] || 0);
      }
      if (affix.stat === 'maxHp' || affix.stat === 'def') {
        // 防御/生命：用「等效生命提升」衡量
        const ehp = (s) => s.maxHp / Math.max(BALANCE_CONSTANTS.MIN_DAMAGE_RATIO, 1 - s.def / (s.def + BALANCE_CONSTANTS.DEF_K * (1 + m.hero.level * 0.08)));
        const base = ehp(st);
        const s2 = affix.stat === 'maxHp' ? { ...st, maxHp: st.maxHp * (1 + mid) } : { ...st, def: st.def * (1 + mid) };
        gain = ehp(s2) / base - 1;
      }
      rowsOne.push({ affix: affix.id, gain, score });
    }
    // 归一化：每 1% 真实收益对应的评分
    const perGain = rowsOne.filter((r) => r.gain > 1e-6).map((r) => r.score / (r.gain * 100));
    rows.push({
      角色: `${m.hero.name}(${CLASSES[m.hero.classId].name})`,
      等级: m.hero.level,
      攻击: formatNum(st.atk, 0),
      暴击率: pct(st.critRate),
      暴伤: pct(st.critDmg),
      攻速: st.atkSpeed.toFixed(2),
      '最高评分/收益比': Math.max(...perGain).toFixed(1),
      '最低评分/收益比': Math.min(...perGain).toFixed(1),
      '权重离散度(倍)': (Math.max(...perGain) / Math.max(1e-6, Math.min(...perGain))).toFixed(0),
      '各词条明细': rowsOne
        .map((r) => `${r.affix}:${(r.gain * 100).toFixed(2)}%/分${r.score.toFixed(0)}`)
        .join(' '),
    });
  }
  console.table(rows);
}

// ---------------------------------------------------------------------------
// D. 仿真步长敏感性
// ---------------------------------------------------------------------------
function stepSensitivity() {
  console.log('\n===== [D] 仿真步长敏感性（dt=0.25 vs 0.10，6h）=====');
  const rows = [];
  for (const step of [0.25, 0.1]) {
    const e = makeEngine('trinity');
    e.simulateSeconds(6 * 3600, step);
    const act = e.party.getActiveMembers(e.state);
    rows.push({
      步长: step,
      关卡: e.state.stage.maxUnlocked,
      均等: (act.reduce((s, m) => s + m.hero.level, 0) / Math.max(1, act.length)).toFixed(0),
      Boss超时: e.state.statsTracker.bossTimeouts || 0,
      团灭: e.state.statsTracker.partyWipes,
      击杀: e.state.statsTracker.totalKills,
    });
  }
  console.table(rows);
}

// ---------------------------------------------------------------------------
// E. 敌方治疗强度 vs 我方 DPS（Boss 战为什么打不完）
// ---------------------------------------------------------------------------
function healPressure() {
  console.log('\n===== [E] 敌方治疗 vs 我方输出（按关卡解析）=====');
  const rows = [];
  for (const stage of [20, 40, 60, 70, 80, 100]) {
    const enemies = [
      enemyUnitBaseStats(stage, 'vanguard', { isEliteSquad: true, slotIndex: 0 }),
      enemyUnitBaseStats(stage, 'bruiser', { isEliteSquad: true, isCaptain: true, slotIndex: 1 }),
      enemyUnitBaseStats(stage, 'acolyte', { isEliteSquad: true, slotIndex: 2 }),
      enemyUnitBaseStats(stage, 'warlord', { isEliteSquad: true, slotIndex: 3 }),
    ];
    const totalHp = enemies.reduce((s, e) => s + e.maxHp, 0);
    // 祭司：5.0s 单体 (1.6atk + 12%maxHp)，10.5s 群体 (1.0atk + 10%maxHp)
    const acolyte = enemies[2];
    const singleHeal = acolyte.atk * 1.6 + totalHp * 0.12;
    const massHeal = 4 * (acolyte.atk * 1.0) + totalHp * 0.1;
    const hps = singleHeal / 5.0 + massHeal / 10.5;
    rows.push({
      关卡: stage,
      敌方总血池: formatNum(totalHp, 0),
      我方有效DPS占比: pct(mitFactor(enemies[0].def, stage)),
      '祭司HPS(估)': formatNum(hps, 0),
      'HPS占总血池%': pct(hps / totalHp),
      '40秒内治疗量': formatNum(hps * 40, 0),
      '治疗/血池×40s': pct((hps * 40) / totalHp),
    });
  }
  console.table(rows);
}

// ---------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------
console.log(`\n##### 深度探针 seed=${SEED} hours=${HOURS} #####`);
const ledgers = PRESETS.map((p) => bossLedger(p, HOURS));
console.log('\n===== [A] 各阵容 Boss 战细账 =====');
console.table(ledgers.map((l) => l.summary));
console.log('-- 装备装等 vs 关卡（自动换装是否跟得上）--');
for (const l of ledgers) {
  console.log(`[${PARTY_PRESETS[l.preset].name}] 关卡 ${l.engine.state.stage.maxUnlocked}`);
  console.table(l.gearIlvl);
}
const frontier = ledgers[0].runs.slice(-8);
console.log('-- 铁三角最后 8 次 Boss 战明细（完成度 = 实际伤害 / (血池+治疗)）--');
console.table(
  frontier.map((r) => ({
    关卡: r.stage,
    结果: r.result,
    秒: r.dur.toFixed(1),
    血池: formatNum(r.hp, 0),
    我方伤害: formatNum(r.dmg, 0),
    敌方治疗: formatNum(r.heal, 0),
    完成度: pct(r.completion),
    治疗占比: pct(r.healShare),
    编队: r.comps,
  }))
);

earlyPacing();
affixCalibration();
stepSensitivity();
healPressure();
