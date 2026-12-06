/**
 * v3 版本体检：3+1 关卡节奏 / 大关战判定 / 死亡压力 / 经济来源 / 内容消耗 / 上限饱和
 * 只读诊断，不修改游戏数据。
 *   node scripts/audit-v3.js --hours=12 --preset=trinity
 */
import { BALANCE_CONSTANTS, calcMitigation, enemyUnitBaseStats } from '../src/data/formulas.js';
import { CLASSES, PARTY_PRESETS } from '../src/data/classes.js';
import { LIFE_ACTIVITY_LIST } from '../src/data/lifeSkills.js';
import { getStageConfig, parseStageIndex } from '../src/data/monsters.js';
import { GameEngine } from '../src/GameEngine.js';
import { Events } from '../src/core/EventBus.js';
import { formatNum } from '../src/core/NumberUtils.js';

const argv = {};
for (const raw of process.argv.slice(2)) {
  const [k, v] = raw.replace(/^--/, '').split('=');
  argv[k] = v === undefined ? true : v;
}
const HOURS = Number(argv.hours) || 12;
const SEED = Number(argv.seed) || 2026;
const STEP = Number(argv.step) || 0.25;
const PRESETS = (argv.presets || argv.preset || 'trinity').split(',');
const pct = (v) => `${(v * 100).toFixed(2)}%`;

function makeEngine(preset, seed = SEED) {
  const e = new GameEngine({ seed, enablePersistence: false, initialPreset: preset });
  e.init();
  for (const k of ['autoEquip', 'autoSalvage', 'autoChallengeBoss', 'autoAdvance']) e.setOption(k, true);
  return e;
}

// ---------------------------------------------------------------------------
// 单阵容全量追踪
// ---------------------------------------------------------------------------
function run(preset, hours) {
  const engine = makeEngine(preset);
  const t = () => engine.state.meta.playTimeSeconds;

  const timeline = [];
  const majorRuns = [];
  let cur = null;
  let combatGold = 0;
  let combatExp = 0;
  let lifeGold0 = 0;
  let lifeExp0 = 0;
  const deathsByHero = {};
  let nodeClearedAt = {};

  engine.bus.on(Events.COMBAT_SPAWN, (p) => {
    const es = engine.combat.enemies;
    const hp = es.reduce((s, e) => s + e.maxHp, 0);
    if (p.isBoss) {
      cur = {
        stage: p.stage,
        code: parseStageIndex(p.stage).code,
        t0: t(),
        hp,
        regenPerSec: es.reduce((s, e) => s + (e.hpRegen || 0), 0),
        dmg: 0,
        heal: 0,
        limit: engine.combat.bossTimeLimit,
        effDps: engine.stats.partySummary.totalEffectiveDps,
        affix: p.squadInfo?.eliteAffix?.name || '—',
        squad: p.squadInfo?.name,
        count: es.length,
      };
    }
  });
  const addDmg = (p) => {
    if (cur && p.source === 'hero') cur.dmg += p.damage;
  };
  engine.bus.on(Events.COMBAT_HIT, addDmg);
  engine.bus.on(Events.COMBAT_SKILL, addDmg);
  engine.bus.on(Events.COMBAT_HEAL, (p) => {
    if (cur && p.side === 'enemy') cur.heal += p.actualHeal;
  });
  const close = (result) => {
    if (!cur) return;
    const dur = t() - cur.t0;
    const regen = cur.regenPerSec * dur;
    const effectivePool = cur.hp + cur.heal + regen;
    majorRuns.push({
      ...cur,
      result,
      dur,
      realDps: cur.dmg / Math.max(1e-6, dur),
      completion: cur.dmg / Math.max(1, effectivePool),
      healShare: (cur.heal + regen) / Math.max(1, effectivePool),
    });
    cur = null;
  };
  engine.bus.on(Events.COMBAT_WAVE_CLEARED, (p) => p.wasBoss && close('win'));
  engine.bus.on(Events.COMBAT_PARTY_WIPE, (p) => p.wasBoss && close(p.reason === 'timeout' ? 'timeout' : 'wipe'));
  engine.bus.on(Events.COMBAT_HERO_DEATH, (p) => {
    deathsByHero[p.heroName] = (deathsByHero[p.heroName] || 0) + 1;
  });
  engine.bus.on(Events.COMBAT_KILL, (p) => {
    combatGold += p.goldGain;
    combatExp += p.expGain;
  });
  engine.bus.on(Events.STAGE_CHANGED, (p) => {
    if (!nodeClearedAt[p.stage]) nodeClearedAt[p.stage] = t() / 60;
  });

  const checkpoints = [10, 30, 60, 180, 360, 720].filter((m) => m <= hours * 60);
  if (!checkpoints.includes(Math.round(hours * 60))) checkpoints.push(Math.round(hours * 60));
  let elapsed = 0;
  for (const target of checkpoints) {
    engine.simulateSeconds((target - elapsed) * 60, STEP);
    elapsed = target;
    const s = engine.state;
    const act = engine.party.getActiveMembers(s);
    timeline.push({
      时间: target >= 60 ? `${(target / 60).toFixed(1)}h` : `${target}m`,
      节点: parseStageIndex(s.stage.current).code,
      已解锁: parseStageIndex(s.stage.maxUnlocked).code,
      均等: (act.reduce((a, m) => a + m.hero.level, 0) / Math.max(1, act.length)).toFixed(0),
      有效DPS: formatNum(engine.stats.partySummary.totalEffectiveDps, 1),
      大关通关: s.statsTracker.bossKills,
      掉落: s.statsTracker.itemsDropped,
      倒地: s.statsTracker.heroDeaths,
      团灭: s.statsTracker.partyWipes,
      超时: s.statsTracker.bossTimeouts || 0,
      金币: formatNum(s.currencies.gold, 0),
      强化石: formatNum(s.materials.enhance_stone || 0, 0),
    });
  }

  const s = engine.state;
  const act = engine.party.getActiveMembers(s);
  const liveGold = s.lifeTracker.totalGold;
  const liveExp = s.lifeTracker.totalExp;

  // 大关战统计
  const wins = majorRuns.filter((r) => r.result === 'win');
  const fails = majorRuns.filter((r) => r.result !== 'win');
  const avg = (a, f) => (a.length ? a.reduce((x, r) => x + f(r), 0) / a.length : 0);

  // 内容消耗：第 96 节点首次通关时间
  const n96 = nodeClearedAt[96] || nodeClearedAt[97] || null;

  return {
    preset,
    engine,
    timeline,
    majorRuns,
    stats: {
      阵容: PARTY_PRESETS[preset].name,
      节点: parseStageIndex(s.stage.maxUnlocked).code,
      '大关尝试': majorRuns.length,
      '大关胜/超时/团灭': `${wins.length}/${majorRuns.filter((r) => r.result === 'timeout').length}/${majorRuns.filter((r) => r.result === 'wipe').length}`,
      胜率: pct(wins.length / Math.max(1, majorRuns.length)),
      平均关卡耗时秒: avg(wins, (r) => r.dur).toFixed(1),
      '时均倒地': (s.statsTracker.heroDeaths / hours).toFixed(1),
      '时均团灭': (s.statsTracker.partyWipes / hours).toFixed(2),
      失败完成度: pct(avg(fails, (r) => r.completion)),
      '真实/有效DPS': pct(avg(majorRuns, (r) => r.realDps) / Math.max(1, avg(majorRuns, (r) => r.effDps))),
      敌方续航占比: pct(avg(majorRuns, (r) => r.healShare)),
      '96节点耗时h': n96 ? (n96 / 60).toFixed(1) : '未达',
      战斗金币占比: pct(combatGold / Math.max(1, s.statsTracker.totalGoldEarned)),
      生活金币占比: pct(liveGold / Math.max(1, s.statsTracker.totalGoldEarned)),
      生活经验占比: pct(liveExp / Math.max(1, s.statsTracker.totalExpEarned)),
      总金币: formatNum(s.statsTracker.totalGoldEarned, 0),
    },
    detail: { s, act, combatGold, liveGold, deathsByHero },
  };
}

// ---------------------------------------------------------------------------
// 主流程
// ---------------------------------------------------------------------------
console.log(`\n##### v3 体检 seed=${SEED} hours=${HOURS} #####`);
const results = PRESETS.map((p) => run(p, HOURS));

for (const r of results) {
  console.log(`\n===== [${PARTY_PRESETS[r.preset].name}] =====`);
  console.table(r.timeline);
  const s = r.detail.s;
  const act = r.detail.act;
  console.log('-- 大关（X-4）战判定 --');
  console.table([
    {
      尝试: r.stats['大关尝试'],
      胜超团: r.stats['大关胜/超时/团灭'],
      胜率: r.stats.胜率,
      失败完成度: r.stats.失败完成度,
      平均通关秒: r.stats.平均关卡耗时秒,
      '真实DPS/面板有效DPS': r.stats['真实/有效DPS'],
      敌方续航占比: r.stats.敌方续航占比,
    },
  ]);

  // 边境段：最后 6 章的大关尝试分布
  const byChapter = new Map();
  for (const run of r.majorRuns) {
    const ch = parseStageIndex(run.stage).chapter;
    const g = byChapter.get(ch) || { chapter: ch, attempts: 0, win: 0, timeout: 0, wipe: 0 };
    g.attempts++;
    if (run.result === 'win') g.win++;
    else if (run.result === 'timeout') g.timeout++;
    else g.wipe++;
    byChapter.set(ch, g);
  }
  const lastCh = [...byChapter.values()].sort((a, b) => a.chapter - b.chapter).slice(-6);
  if (lastCh.length) {
    console.log('-- 边境最后 6 章：每个大关要打几次 --');
    console.table(
      lastCh.map((g) => ({
        章节: g.chapter,
        大关尝试: g.attempts,
        胜利: g.win,
        超时: g.timeout,
        团灭: g.wipe,
      }))
    );
    const frontier = r.majorRuns.slice(-15);
    console.log(
      `边境最近 15 次大关胜率: ${pct(frontier.filter((x) => x.result === 'win').length / frontier.length)}`
    );
  }
  console.log('-- 成员面板 / 承伤 / 属性饱和 --');
  console.table(
    act.map((m) => {
      const st = r.engine.stats.getHeroStats(m.hero.id);
      const meter = r.engine.combat.heroMeters[m.hero.id] || { damage: 0, healing: 0, taken: 0 };
      return {
        角色: `${m.hero.name}(${CLASSES[m.hero.classId].name})`,
        等级: m.hero.level,
        攻击: formatNum(st.atk, 0),
        生命: formatNum(st.maxHp, 0),
        防御: formatNum(st.def, 0),
        '攻速/上限': `${st.atkSpeed.toFixed(2)}/${BALANCE_CONSTANTS.MAX_ATTACK_SPEED}`,
        '暴击/上限': `${pct(st.critRate)}/${pct(BALANCE_CONSTANTS.MAX_CRIT_RATE)}`,
        '输出占比': pct(meter.damage / Math.max(1, act.reduce((x, y) => x + (r.engine.combat.heroMeters[y.hero.id]?.damage || 0), 0))),
        '承伤占比': pct(meter.taken / Math.max(1, act.reduce((x, y) => x + (r.engine.combat.heroMeters[y.hero.id]?.taken || 0), 0))),
        倒地: r.detail.deathsByHero[m.hero.name] || 0,
      };
    })
  );
}

console.log('\n===== 四阵容横向 =====');
console.table(results.map((r) => r.stats));

console.log('\n===== 经济与养成明细（第一套阵容）=====');
const r0 = results[0];
const s0 = r0.detail.s;
  console.table([
  {
    总金币: formatNum(s0.statsTracker.totalGoldEarned, 0),
    战斗金币: formatNum(r0.detail.combatGold, 0),
    生活金币: formatNum(r0.detail.liveGold, 0),
    生活经验: formatNum(s0.lifeTracker.totalExp, 0),
    战斗经验: formatNum(s0.statsTracker.totalExpEarned - s0.lifeTracker.totalExp, 0),
    金币存量: formatNum(s0.currencies.gold, 0),
  },
]);
console.table(
  LIFE_ACTIVITY_LIST.map((cfg) => {
    const slot = s0.life[cfg.id];
    return {
      设施: cfg.name,
      等级: slot.level,
      作业: cfg.tasks.find((x) => x.id === slot.taskId)?.name,
      周期秒: r0.engine.life.getCycleDuration(cfg, cfg.tasks.find((x) => x.id === slot.taskId), slot.level).toFixed(1),
      产出占比: `${pct((cfg.id === 'farming' || cfg.id === 'ranching' ? 1 : 0))}`,
    };
  })
);

console.log('\n===== 上限与内容 =====');
console.table([
  {
    '96 节点耗时': r0.stats['96节点耗时h'],
    当前关卡: r0.stats.节点,
    攻速饱和: pct(Math.max(...r0.detail.act.map((m) => r0.engine.stats.getHeroStats(m.hero.id).atkSpeed)) / BALANCE_CONSTANTS.MAX_ATTACK_SPEED),
    暴击饱和: pct(Math.max(...r0.detail.act.map((m) => r0.engine.stats.getHeroStats(m.hero.id).critRate)) / BALANCE_CONSTANTS.MAX_CRIT_RATE),
  },
]);
const lastStage = s0.stage.current;
console.log(`-- 当前节点 ${parseStageIndex(lastStage).code} 敌方基准 --`);
const sample = enemyUnitBaseStats(lastStage, 'bruiser', { slotIndex: 0 });
const eliteSample = getStageConfig(lastStage);
console.table([
  {
    关卡: lastStage,
    '小怪HP': formatNum(sample.maxHp, 0),
    '小怪ATK': formatNum(sample.atk, 0),
    '小怪DEF': formatNum(sample.def, 0),
    减伤: pct(calcMitigation(sample.def, lastStage)),
    节点类型: eliteSample.nodeType,
    词缀: eliteSample.eliteAffix?.name || '—',
  },
]);

// 离线对比
console.log('\n===== 离线 4h vs 在线 4h（同 seed，从零开始）=====');
const offlineRows = [];
for (const h of [1, 4]) {
  const on = makeEngine(results[0].preset);
  on.simulateSeconds(h * 3600, STEP);
  const off = makeEngine(results[0].preset);
  const rep = off.simulateOffline(h * 3600);
  const lv = (e) => (e.party.getActiveMembers(e.state).reduce((x, m) => x + m.hero.level, 0) / Math.max(1, e.party.getActiveMembers(e.state).length)).toFixed(0);
  offlineRows.push({
    时长: `${h}h`,
    '在线等级/节点': `${lv(on)} / ${parseStageIndex(on.state.stage.maxUnlocked).code}`,
    '离线等级/节点': `${lv(off)} / ${parseStageIndex(off.state.stage.maxUnlocked).code}`,
    '在线金币': formatNum(on.state.statsTracker.totalGoldEarned, 0),
    '离线金币': formatNum(off.state.statsTracker.totalGoldEarned, 0),
    '离线经验': formatNum(off.state.statsTracker.totalExpEarned, 0),
    '在线经验': formatNum(on.state.statsTracker.totalExpEarned, 0),
  });
}
console.table(offlineRows);
