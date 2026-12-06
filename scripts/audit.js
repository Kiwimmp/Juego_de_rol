/**
 * ============================================================================
 * 数值/关卡体检脚本 (Balance Audit)
 * ----------------------------------------------------------------------------
 * 只读诊断，不修改任何游戏数据。输出四类证据：
 *   1. 解析曲线：等级/关卡成长 vs 减伤公式的实际落点（是否触发 5% 保底）
 *   2. 实机追踪：每关 Boss 战耗时、成败、TTK、团灭/超时分布
 *   3. 经济：金币收入 vs 训练花费、掉落装备 vs 角色基础属性
 *   4. 离线：offline 结算与在线同长度收益对比
 *
 * 用法：
 *   node scripts/audit.js --hours=12 --preset=trinity
 * ============================================================================
 */
import { BALANCE_CONSTANTS, enemyUnitBaseStats, expToNextLevel, heroBaseStats } from '../src/data/formulas.js';
import { CLASSES, FORMATION_SLOTS, PARTY_PRESETS } from '../src/data/classes.js';
import { ENEMY_CLASSES } from '../src/data/enemyClasses.js';
import { getEliteSquadForStage, getZoneForStage, ZONES } from '../src/data/monsters.js';
import { EQUIPMENT_SLOTS } from '../src/data/items.js';
import { GameEngine } from '../src/GameEngine.js';
import { Events } from '../src/core/EventBus.js';
import { formatNum } from '../src/core/NumberUtils.js';

const argv = {};
for (const raw of process.argv.slice(2)) {
  const [k, v] = raw.replace(/^--/, '').split('=');
  argv[k] = v === undefined ? true : v;
}
const HOURS = Number(argv.hours) || 12;
const PRESET = PARTY_PRESETS[argv.preset] ? argv.preset : 'trinity';
const STEP = Number(argv.step) || 0.25;
const SEED = Number(argv.seed) || 2026;

const mitigation = (def, defenderLevel) =>
  def / (def + BALANCE_CONSTANTS.DEF_K * (1 + defenderLevel * 0.08));

const pct = (v) => `${(v * 100).toFixed(2)}%`;

// ============================================================================
// 1. 解析曲线：成长速度对比 + 减伤落点
// ============================================================================
function analyticCurves() {
  console.log('\n===== [1] 解析曲线：成长速度 vs 减伤系数落点 =====');
  console.log(
    '假设经验/关卡同步推进，取仿真实测的 等级≈1.8×关卡 关系；我方裸属性（无装备/训练）对照敌方裸属性。'
  );

  const rows = [];
  const stages = [1, 5, 10, 20, 30, 50, 70, 100, 150, 200, 300];
  for (const stage of stages) {
    const lv = Math.max(1, Math.round(stage * 1.8));
    const elite = getEliteSquadForStage(stage);
    const captainTpl = elite.members.find((m) => m.isCaptain) || elite.members[0];
    const cap = enemyUnitBaseStats(stage, captainTpl.classId, {
      isEliteSquad: true,
      isCaptain: true,
      slotIndex: captainTpl.slotIndex,
    });
    const mob = enemyUnitBaseStats(stage, 'vanguard', { slotIndex: 0 });
    const hero = heroBaseStats(lv, CLASSES.guardian);
    const dpsHero = heroBaseStats(lv, CLASSES.mage);
    const dps = dpsHero.atk * dpsHero.atkSpeed * (1 + dpsHero.critRate * (dpsHero.critDmg - 1));

    // 我方打敌方：defenderLevel = 敌方 level = stage
    const mitOut = Math.max(BALANCE_CONSTANTS.MIN_DAMAGE_RATIO, 1 - mitigation(mob.def, stage));
    // 敌方打我方：defenderLevel = 英雄等级
    const mitIn = Math.max(BALANCE_CONSTANTS.MIN_DAMAGE_RATIO, 1 - mitigation(hero.def, lv));

    rows.push({
      关卡: stage,
      英雄等级: lv,
      小怪HP: formatNum(mob.maxHp, 0),
      队长HP: formatNum(cap.maxHp, 0),
      敌方防御: formatNum(mob.def, 0),
      英雄防御: formatNum(hero.def, 0),
      '我方→敌 实际伤害系数': pct(mitOut),
      '敌方→我 实际伤害系数': pct(mitIn),
      '单体理论DPS': formatNum(dps, 0),
      '理论击杀小怪秒数': (mob.maxHp / (dps * mitOut)).toFixed(1),
    });
  }
  console.table(rows);

  // 防御减伤率随等级的变化（说明 K 线性增长追不上攻击/防御的指数增长）
  console.log('\n-- 减伤率 mitigation = DEF/(DEF+K)，K = 100×(1+level×0.08) --');
  const kRows = [];
  for (const lv of [1, 10, 30, 50, 80, 120, 200, 300]) {
    const stage = Math.round(lv / 1.8);
    const mob = enemyUnitBaseStats(Math.max(1, stage), 'vanguard', { slotIndex: 0 });
    const hero = heroBaseStats(lv, CLASSES.guardian);
    kRows.push({
      等级: lv,
      关卡: stage,
      敌DEF: formatNum(mob.def, 0),
      'K值(敌方视角)': formatNum(BALANCE_CONSTANTS.DEF_K * (1 + stage * 0.08), 0),
      '原始减伤率(我方→敌)': pct(mitigation(mob.def, stage)),
      英雄DEF: formatNum(hero.def, 0),
      'K值(我方视角)': formatNum(BALANCE_CONSTANTS.DEF_K * (1 + lv * 0.08), 0),
      '原始减伤率(敌→我)': pct(mitigation(hero.def, lv)),
    });
  }
  console.table(kRows);
}

// ============================================================================
// 2. 实机追踪
// ============================================================================
function runTrace() {
  const engine = new GameEngine({ seed: SEED, enablePersistence: false, initialPreset: PRESET });
  engine.init();
  engine.setOption(true);
  engine.setOption('autoEquip', true);
  engine.setOption('autoSalvage', true);
  engine.setOption('autoChallengeBoss', true);
  engine.setOption('autoAdvance', true);

  const t = () => engine.state.meta.playTimeSeconds;

  const bossRuns = [];
  const normalWaves = [];
  const stageAdvances = [];
  let lastStage = 1;
  let currentBoss = null;
  let currentNormal = null;
  let heroDeaths = 0;
  let wipes = 0;
  let timeouts = 0;
  const damageBySide = { heroToEnemy: 0, enemyToHero: 0 };
  const hitCount = { hero: 0, enemy: 0 };

  engine.bus.on(Events.COMBAT_SPAWN, (p) => {
    const totalHp = engine.combat.enemies.reduce((s, e) => s + e.maxHp, 0);
    if (p.isBoss) {
      const enemies = engine.combat.enemies;
      const avgMit =
        enemies.reduce(
          (s, e) => s + Math.max(BALANCE_CONSTANTS.MIN_DAMAGE_RATIO, 1 - mitigation(e.def, e.level)),
          0
        ) / Math.max(1, enemies.length);
      currentBoss = {
        stage: p.stage,
        at: t(),
        totalHp,
        partyNominalDps: engine.stats.partySummary.totalDps,
        avgDamageFactor: avgMit,
        squad: p.squadInfo?.name,
        squadsAlive: enemies.length,
      };
    } else {
      currentNormal = { stage: p.stage, at: t(), totalHp, count: engine.combat.enemies.length };
    }
  });

  engine.bus.on(Events.COMBAT_WAVE_CLEARED, (p) => {
    if (p.wasBoss && currentBoss) {
      bossRuns.push({
        stage: currentBoss.stage,
        result: 'win',
        sec: t() - currentBoss.at,
        totalHp: currentBoss.totalHp,
        nominalDps: currentBoss.partyNominalDps,
        dmgFactor: currentBoss.avgDamageFactor,
        squad: currentBoss.squad,
      });
      currentBoss = null;
    } else if (currentNormal) {
      normalWaves.push({ stage: currentNormal.stage, sec: t() - currentNormal.at, count: currentNormal.count });
      currentNormal = null;
    }
  });

  engine.bus.on(Events.COMBAT_PARTY_WIPE, (p) => {
    if (p.wasBoss) {
      if (p.reason === 'timeout') timeouts++;
      else wipes++;
      if (currentBoss) {
        bossRuns.push({
          stage: currentBoss.stage,
          result: p.reason === 'timeout' ? 'timeout' : 'wipe',
          sec: t() - currentBoss.at,
          totalHp: currentBoss.totalHp,
          nominalDps: currentBoss.partyNominalDps,
          dmgFactor: currentBoss.avgDamageFactor,
          squad: currentBoss.squad,
        });
        currentBoss = null;
      }
    } else {
      wipes++;
      currentNormal = null;
    }
  });

  engine.bus.on(Events.COMBAT_HERO_DEATH, () => {
    heroDeaths++;
  });

  engine.bus.on(Events.STAGE_CHANGED, (p) => {
    if (p.stage !== lastStage) {
      stageAdvances.push({ stage: p.stage, atMin: t() / 60 });
      lastStage = p.stage;
    }
  });

  engine.bus.on(Events.COMBAT_HIT, (p) => {
    if (p.source === 'hero') {
      damageBySide.heroToEnemy += p.damage;
      hitCount.hero++;
    } else {
      damageBySide.enemyToHero += p.damage;
      hitCount.enemy++;
    }
  });

  const totalMin = Math.round(HOURS * 60);
  const checkpoints = [10, 30, 60, 180, 360, 720].filter((m) => m <= totalMin);
  if (!checkpoints.includes(totalMin)) checkpoints.push(totalMin);
  const timeline = [];
  let elapsed = 0;
  for (const target of checkpoints) {
    engine.simulateSeconds((target - elapsed) * 60, STEP);
    elapsed = target;
    const s = engine.state;
    const act = engine.party.getActiveMembers(s);
    timeline.push({
      时间: target >= 60 ? `${(target / 60).toFixed(1)}h` : `${target}m`,
      均等: (act.reduce((a, m) => a + m.hero.level, 0) / Math.max(1, act.length)).toFixed(1),
      关卡: s.stage.current,
      已解锁: s.stage.maxUnlocked,
      '名义DPS': formatNum(engine.stats.partySummary.totalDps, 1),
      '累计击杀': formatNum(s.statsTracker.totalKills, 0),
      累计金币: formatNum(s.statsTracker.totalGoldEarned, 0),
      金币存量: formatNum(s.currencies.gold, 0),
      Boss击杀: s.statsTracker.bossKills,
      Boss超时: s.statsTracker.bossTimeouts || 0,
      团灭: s.statsTracker.partyWipes,
      单人倒地: s.statsTracker.heroDeaths,
    });
  }

  console.log(`\n===== [2] 实机追踪  ${PARTY_PRESETS[PRESET].name} | ${HOURS}h | seed=${SEED} | dt=${STEP} =====`);
  console.table(timeline);

  // Boss 战统计
  const wins = bossRuns.filter((b) => b.result === 'win');
  const tmo = bossRuns.filter((b) => b.result === 'timeout');
  const wp = bossRuns.filter((b) => b.result === 'wipe');
  const avg = (arr, f) => (arr.length ? arr.reduce((s, x) => s + f(x), 0) / arr.length : 0);

  console.log('-- 关底 Boss 战（4 人精英小队）成败分布 --');
  console.table([
    {
      尝试次数: bossRuns.length,
      胜利: wins.length,
      超时: tmo.length,
      团灭: wp.length,
      胜率: pct(wins.length / Math.max(1, bossRuns.length)),
      平均耗时秒: avg(bossRuns, (b) => b.sec).toFixed(1),
      平均队长队总血量: formatNum(avg(bossRuns, (b) => b.totalHp), 0),
      平均击杀秒数: avg(wins, (b) => b.sec).toFixed(1),
      平均伤害系数: pct(avg(bossRuns, (b) => b.dmgFactor)),
      '名义DPS/实际DPS倍率': (1 / Math.max(0.001, avg(bossRuns, (b) => b.dmgFactor))).toFixed(1),
    },
  ]);

  // 每关重试次数（相邻胜利之间夹了多少次失败）
  const perStage = new Map();
  for (const b of bossRuns) {
    const cur = perStage.get(b.stage) || { stage: b.stage, attempts: 0, timeout: 0, win: 0 };
    cur.attempts++;
    if (b.result === 'timeout') cur.timeout++;
    if (b.result === 'win') cur.win++;
    perStage.set(b.stage, cur);
  }
  const stageRows = [...perStage.values()].sort((a, b) => a.stage - b.stage).slice(-12);
  console.log('-- 最近 12 关的 Boss 尝试次数（设计意图：1 次过 / 实测：反复超时）--');
  console.table(stageRows);

  // 普通波次节奏
  console.log('-- 普通巡逻波次节奏 --');
  console.table([
    {
      波次数: normalWaves.length,
      平均清波秒: avg(normalWaves, (w) => w.sec).toFixed(2),
      平均敌人数量: avg(normalWaves, (w) => w.count).toFixed(2),
      '每关4波预计秒数': (avg(normalWaves, (w) => w.sec) * BALANCE_CONSTANTS.WAVES_PER_STAGE).toFixed(1),
    },
  ]);

  // 通关推进节奏
  if (stageAdvances.length > 1) {
    const gaps = [];
    for (let i = 1; i < stageAdvances.length; i++) {
      gaps.push(stageAdvances[i].atMin - stageAdvances[i - 1].atMin);
    }
    gaps.sort((a, b) => a - b);
    console.log('-- 关卡推进节奏（每提升 1 关平均真实分钟数）--');
    console.table([
      {
        推进关数: stageAdvances.length - 1,
        平均每关分钟: (gaps.reduce((s, x) => s + x, 0) / gaps.length).toFixed(1),
        中位数每关分钟: gaps[Math.floor(gaps.length / 2)].toFixed(1),
        最快: gaps[0].toFixed(2),
        最慢: gaps[gaps.length - 1].toFixed(2),
      },
    ]);
  }

  // 伤害 / 承伤
  console.log('-- 伤害流向（仅普攻事件采样，用于看防御是否生效）--');
  const act = engine.party.getActiveMembers(engine.state);
  const taken = act.map((m) => ({
    角色: `${m.hero.name}(${CLASSES[m.hero.classId].name})`,
    站位: m.formation.label,
    等级: m.hero.level,
    生命: formatNum(engine.stats.getHeroStats(m.hero.id).maxHp, 0),
    防御: formatNum(engine.stats.getHeroStats(m.hero.id).def, 0),
    累计承伤: formatNum(m ? engine.combat.heroMeters[m.hero.id]?.taken || 0 : 0, 0),
    '承伤/生命': ((engine.combat.heroMeters[m.hero.id]?.taken || 0) / engine.stats.getHeroStats(m.hero.id).maxHp).toFixed(1),
    累计输出: formatNum(engine.combat.heroMeters[m.hero.id]?.damage || 0, 0),
    累计治疗: formatNum(engine.combat.heroMeters[m.hero.id]?.healing || 0, 0),
    名义DPS: formatNum(engine.stats.getHeroStats(m.hero.id).expectedDps, 1),
  }));
  console.table(taken);

  console.log('-- 统计口径 --');
  console.table([
    {
      普攻总伤害: formatNum(damageBySide.heroToEnemy, 0),
      普攻次数: hitCount.hero,
      平均单次伤害: formatNum(damageBySide.heroToEnemy / Math.max(1, hitCount.hero), 0),
      玩家单人倒地: engine.state.statsTracker.heroDeaths,
      小队团灭: engine.state.statsTracker.partyWipes,
      '团灭/小时': (engine.state.statsTracker.partyWipes / HOURS).toFixed(2),
      'Boss超时/小时': ((engine.state.statsTracker.bossTimeouts || 0) / HOURS).toFixed(1),
    },
  ]);

  // ============================================================================
  // 3. 经济
  // ============================================================================
  console.log('\n===== [3] 经济：金币收支 / 掉落强度 =====');
  const s = engine.state;
  console.log('-- 金币收支 --');
  console.table([
    {
      累计赚取: formatNum(s.statsTracker.totalGoldEarned, 0),
      当前存量: formatNum(s.currencies.gold, 0),
      '收入/小时': formatNum(s.statsTracker.totalGoldEarned / HOURS, 0),
    },
  ]);

  // 装备强度 vs 裸属性
  console.log('-- 装备主属性强度 vs 角色裸属性（装备是主要成长轴还是装饰？）--');
  const gearRows = [1, 10, 20, 40, 70, 100].map((stage) => {
    const lv = Math.max(1, Math.round(stage * 1.8));
    const weapon = EQUIPMENT_SLOTS.find((x) => x.id === 'weapon');
    const armor = EQUIPMENT_SLOTS.find((x) => x.id === 'armor');
    const hero = heroBaseStats(lv, CLASSES.mage);
    const tank = heroBaseStats(lv, CLASSES.guardian);
    // 传说品质 2.5x
    return {
      关卡: stage,
      英雄等级: lv,
      传说武器攻击: formatNum(weapon.baseValue * Math.pow(weapon.scalePerLevel, stage - 1) * 2.5, 0),
      法师裸攻击: formatNum(hero.atk, 0),
      '武器/裸攻': pct((weapon.baseValue * Math.pow(weapon.scalePerLevel, stage - 1) * 2.5) / hero.atk),
      传说护甲生命: formatNum(armor.baseValue * Math.pow(armor.scalePerLevel, stage - 1) * 2.5, 0),
      坦克裸生命: formatNum(tank.maxHp, 0),
      '护甲/裸血': pct((armor.baseValue * Math.pow(armor.scalePerLevel, stage - 1) * 2.5) / tank.maxHp),
    };
  });
  console.table(gearRows);

  // 经验曲线
  console.log('-- 经验曲线 vs 关卡奖励 --');
  const expRows = [1, 50, 100, 150, 200, 300].map((lv) => {
    const need = expToNextLevel(lv);
    const stage = Math.round(lv / 1.8);
    const e = enemyUnitBaseStats(Math.max(1, stage), 'vanguard', { slotIndex: 0 });
    const squadExp = e.expReward * 3;
    return {
      等级: lv,
      升下一级需求: formatNum(need, 0),
      '对应关卡': stage,
      '单波3人经验': formatNum(squadExp, 0),
      折算波次: (need / Math.max(1, squadExp)).toFixed(1),
    };
  });
  console.table(expRows);

  return { engine, bossRuns, timeline };
}

// ============================================================================
// 4. 离线 vs 在线
// ============================================================================
function offlineCompare() {
  console.log('\n===== [4] 离线结算 vs 在线同长度 =====');
  const rows = [];
  for (const hours of [1, 4, 12]) {
    // 在线
    const on = new GameEngine({ seed: SEED, enablePersistence: false, initialPreset: PRESET });
    on.init();
    on.setOption(true);
    on.setOption('autoEquip', true);
    on.setOption('autoSalvage', true);
    on.setOption('autoChallengeBoss', true);
    on.setOption('autoAdvance', true);
    on.simulateSeconds(hours * 3600, STEP);
    const onAvg = (() => {
      const a = on.party.getActiveMembers(on.state);
      return a.reduce((x, m) => x + m.hero.level, 0) / Math.max(1, a.length);
    })();

    // 离线
    const off = new GameEngine({ seed: SEED, enablePersistence: false, initialPreset: PRESET });
    off.init();
    const report = off.simulateOffline(hours * 3600);
    const offAvg = (() => {
      const a = off.party.getActiveMembers(off.state);
      return a.reduce((x, m) => x + m.hero.level, 0) / Math.max(1, a.length);
    })();

    rows.push({
      时长: `${hours}h`,
      '在线-均等': onAvg.toFixed(1),
      '离线-均等': offAvg.toFixed(1),
      '在线-关卡': on.state.stage.maxUnlocked,
      '离线-关卡': off.state.stage.maxUnlocked,
      '在线-金币': formatNum(on.state.statsTracker.totalGoldEarned, 0),
      '离线-金币': formatNum(off.state.statsTracker.totalGoldEarned, 0),
      '在线-击杀': formatNum(on.state.statsTracker.totalKills, 0),
      '离线-击杀': formatNum(report?.kills || 0, 0),
      '离线/在线经验效率': (offAvg / Math.max(1, onAvg)).toFixed(2),
    });
  }
  console.table(rows);
}

// ============================================================================
// 5. 关卡内容覆盖
// ============================================================================
function contentCoverage() {
  console.log('\n===== [5] 关卡内容覆盖（区域 / 波次 / 关底编队种类）=====');
  const rows = ZONES.map((z) => {
    const next = ZONES.find((x) => x.minStage > z.minStage);
    return {
      区域: z.name,
      起始关: z.minStage,
      结束关: next ? next.minStage - 1 : '∞',
      巡逻队种类: z.patrolSquads.length,
      关底编队种类: z.eliteSquads.length,
      '每关波次': BALANCE_CONSTANTS.WAVES_PER_STAGE,
      '一轮内容量(4波+1Boss)': `${z.patrolSquads.length} 套巡逻 × 无限循环 + ${z.eliteSquads.length} 套关底`,
    };
  });
  console.table(rows);

  // 同一关底编队被重复多少关
  const seq = [];
  for (let stage = 1; stage <= 40; stage++) {
    seq.push(`${stage}:${getEliteSquadForStage(stage).name}`);
  }
  console.log('-- 1~40 关关底编队轮换 --');
  console.log(seq.join('\n'));
}

// ============================================================================
// main
// ============================================================================
analyticCurves();
contentCoverage();
runTrace();
offlineCompare();
console.log('\n体检完成。\n');
