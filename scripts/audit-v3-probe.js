/**
 * v3 专项探针：24h 上限饱和 / 生活设施满级后的产出占比 / 装备 +20 强化后的通关影响
 * 只读诊断（设施升级与强化只作用于内存中的仿真实例）。
 *   node scripts/audit-v3-probe.js --hours=3
 */
import { BALANCE_CONSTANTS } from '../src/data/formulas.js';
import { CLASSES } from '../src/data/classes.js';
import { LIFE_ACTIVITY_LIST } from '../src/data/lifeSkills.js';
import { EQUIPMENT_SLOTS } from '../src/data/items.js';
import { getStageConfig, parseStageIndex } from '../src/data/monsters.js';
import { GameEngine } from '../src/GameEngine.js';
import { Events } from '../src/core/EventBus.js';
import { formatNum } from '../src/core/NumberUtils.js';

const argv = {};
for (const raw of process.argv.slice(2)) {
  const [k, v] = raw.replace(/^--/, '').split('=');
  argv[k] = v === undefined ? true : v;
}
const HOURS = Number(argv.hours) || 3;
const SEED = Number(argv.seed) || 2026;
const PRESET = argv.preset || 'trinity';
const pct = (v) => `${(v * 100).toFixed(1)}%`;

function make() {
  const e = new GameEngine({ seed: SEED, enablePersistence: false, initialPreset: PRESET });
  e.init();
  for (const k of ['autoEquip', 'autoSalvage', 'autoChallengeBoss', 'autoAdvance']) e.setOption(k, true);
  return e;
}

function windowStats(engine, seconds) {
  const s0 = {
    exp: engine.state.statsTracker.totalExpEarned,
    gold: engine.state.statsTracker.totalGoldEarned,
    lifeExp: engine.state.lifeTracker.totalExp,
    lifeGold: engine.state.lifeTracker.totalGold,
    kills: engine.state.statsTracker.totalKills,
    boss: engine.state.statsTracker.bossKills,
    deaths: engine.state.statsTracker.heroDeaths,
    wipes: engine.state.statsTracker.partyWipes,
    timeouts: engine.state.statsTracker.bossTimeouts,
  };
  engine.simulateSeconds(seconds, 0.25);
  const s1 = {
    exp: engine.state.statsTracker.totalExpEarned,
    gold: engine.state.statsTracker.totalGoldEarned,
    lifeExp: engine.state.lifeTracker.totalExp,
    lifeGold: engine.state.lifeTracker.totalGold,
    kills: engine.state.statsTracker.totalKills,
    boss: engine.state.statsTracker.bossKills,
    deaths: engine.state.statsTracker.heroDeaths,
    wipes: engine.state.statsTracker.partyWipes,
    timeouts: engine.state.statsTracker.bossTimeouts,
  };
  const exp = s1.exp - s0.exp;
  const gold = s1.gold - s0.gold;
  const lifeExp = s1.lifeExp - s0.lifeExp;
  const lifeGold = s1.lifeGold - s0.lifeGold;
  return {
    hours: seconds / 3600,
    exp,
    gold,
    lifeExp,
    lifeGold,
    lifeExpShare: lifeExp / Math.max(1, exp),
    lifeGoldShare: lifeGold / Math.max(1, gold),
    kills: s1.kills - s0.kills,
    boss: s1.boss - s0.boss,
    deaths: s1.deaths - s0.deaths,
    wipes: s1.wipes - s0.wipes,
    timeouts: s1.timeouts - s0.timeouts,
  };
}

// ---------------------------------------------------------------------------
// 1) 26h 长跑：上限饱和与训练进度
// ---------------------------------------------------------------------------
console.log(`\n##### 长跑上限检查 ${PRESET} 26h #####`);
{
  const e = make();
  const rows = [];
  for (const h of [6, 12, 18, 26]) {
    e.simulateSeconds((h - (rows.length ? [6, 12, 18, 26][rows.length - 1] : 0)) * 3600, 0.25);
    const act = e.party.getActiveMembers(e.state);
    const st = act.map((m) => e.stats.getHeroStats(m.hero.id));
    rows.push({
      时间: `${h}h`,
      节点: parseStageIndex(e.state.stage.maxUnlocked).code,
      均等: (act.reduce((a, m) => a + m.hero.level, 0) / act.length).toFixed(0),
      '最高攻速/12': Math.max(...st.map((x) => x.atkSpeed)).toFixed(2),
      '最高暴击/95%': pct(Math.max(...st.map((x) => x.critRate))),
      '最高吸血/40%': pct(Math.max(...st.map((x) => x.lifesteal))),
      金币存量: formatNum(e.state.currencies.gold, 0),
      强化石: formatNum(e.state.materials.enhance_stone || 0, 0),
    });
  }
  console.table(rows);
}

// ---------------------------------------------------------------------------
// 2) 生活设施满级实验
// ---------------------------------------------------------------------------
console.log(`\n##### 生活设施满级实验（基线 ${HOURS}h → 全部升到 50 级 → 对比 1h 产出）#####`);
{
  const e = make();
  e.simulateSeconds(HOURS * 3600, 0.25);
  const base = windowStats(e, 3600);

  let spent = 0;
  for (const cfg of LIFE_ACTIVITY_LIST) {
    for (let i = 0; i < cfg.maxLevel; i++) {
      const before = e.state.currencies.gold;
      const res = e.life.upgradeFacility(e.state, cfg.id);
      if (!res.ok) break;
      spent += before - e.state.currencies.gold;
    }
  }
  const lv = Object.fromEntries(LIFE_ACTIVITY_LIST.map((c) => [c.name, e.state.life[c.id].level]));
  console.log('设施等级:', JSON.stringify(lv), '升级总花费:', formatNum(spent, 0));
  const after = windowStats(e, 3600);

  console.table([
    {
      窗口: `满级前 1h`,
      '金币/h': formatNum(base.gold, 0),
      '经验/h': formatNum(base.exp, 0),
      '生活金币占比': pct(base.lifeGoldShare),
      '生活经验占比': pct(base.lifeExpShare),
      击杀: base.kills,
      大关: base.boss,
    },
    {
      窗口: `满级后 1h`,
      '金币/h': formatNum(after.gold, 0),
      '经验/h': formatNum(after.exp, 0),
      '生活金币占比': pct(after.lifeGoldShare),
      '生活经验占比': pct(after.lifeExpShare),
      击杀: after.kills,
      大关: after.boss,
    },
  ]);
  console.log(`产出倍率: 金币 ×${(after.gold / Math.max(1, base.gold)).toFixed(2)} / 经验 ×${(after.exp / Math.max(1, base.exp)).toFixed(2)}`);
}

// ---------------------------------------------------------------------------
// 3) 装备 +20 强化实验
// ---------------------------------------------------------------------------
console.log(`\n##### 装备强化 +20 实验（基线 ${HOURS}h → 全身强化 → 对比 1h 战绩）#####`);
{
  const e = make();
  e.simulateSeconds(HOURS * 3600, 0.25);

  const countMajor = () => {
    let wins = 0, timeouts = 0, wipes = 0;
    const onWin = (p) => p.wasBoss && wins++;
    const onWipe = (p) => {
      if (!p.wasBoss) return;
      p.reason === 'timeout' ? timeouts++ : wipes++;
    };
    e.bus.on(Events.COMBAT_WAVE_CLEARED, onWin);
    e.bus.on(Events.COMBAT_PARTY_WIPE, onWipe);
    return { off: () => { e.bus.off(Events.COMBAT_WAVE_CLEARED, onWin); e.bus.off(Events.COMBAT_PARTY_WIPE, onWipe); }, get: () => ({ wins, timeouts, wipes }) };
  };

  const before = countMajor();
  e.simulateSeconds(3600, 0.25);
  const b = before.get();
  before.off();
  const dpsBefore = e.stats.partySummary.totalEffectiveDps;

  // 全身强化到 +20（受金币/强化石限制）
  let attempts = 0;
  let successes = 0;
  for (const m of e.party.getActiveMembers(e.state)) {
    for (const slot of EQUIPMENT_SLOTS) {
      for (let guard = 0; guard < 400; guard++) {
        const item = m.hero.equipment[slot.id];
        if (!item || (item.enhanceLevel || 0) >= 20) break;
        const res = e.forge.enhanceEquippedItem(e.state, m.hero.id, slot.id);
        attempts++;
        if (!res.ok) break;
        if (res.success) successes++;
        else if (res.reason) break;
      }
    }
  }
  e.stats.recalculateAll(e.state);
  const lvls = e.party.getActiveMembers(e.state).map((m) => {
    const it = Object.values(m.hero.equipment || {}).filter(Boolean);
    return it.length ? Math.round(it.reduce((x, y) => x + (y.enhanceLevel || 0), 0) / it.length) : 0;
  });

  const after = countMajor();
  e.simulateSeconds(3600, 0.25);
  const a = after.get();
  after.off();
  const dpsAfter = e.stats.partySummary.totalEffectiveDps;

  console.table([
    {
      窗口: '强化前 1h',
      '有效DPS': formatNum(dpsBefore, 0),
      大关胜: b.wins,
      超时: b.timeouts,
      团灭: b.wipes,
      '平均强化等级': lvls.join('/'),
    },
    {
      窗口: '强化后 1h',
      '有效DPS': formatNum(dpsAfter, 0),
      大关胜: a.wins,
      超时: a.timeouts,
      团灭: a.wipes,
      '平均强化等级': '见上（强化已执行）',
    },
  ]);
  console.log(`强化尝试 ${attempts} 次，成功 ${successes} 次；DPS ×${(dpsAfter / Math.max(1, dpsBefore)).toFixed(2)}`);
}
