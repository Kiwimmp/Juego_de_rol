/**
 * ============================================================================
 * 九宫格小队挂机数值仿真脚本 (Nine-Grid Party & Specialization Simulator)
 * ----------------------------------------------------------------------------
 * 用法示例：
 *   npm run sim                                    # 默认跑 4->6 人勇者成长至 Lv.20 专精的 12h 曲线
 *   node scripts/simulate.js --hours=6 --deploy=4  # 仅用开局 4 名勇者跑 6h
 *   node scripts/simulate.js --compare --hours=6   # 对比 4人队 vs 6人满编队
 * ============================================================================
 */
import { formatNum } from '../src/core/NumberUtils.js';
import {
  CLASSES,
  MAX_PARTY_DEPLOY,
  SPECIALIZATION_UNLOCK_LEVEL,
} from '../src/data/classes.js';
import { parseStageIndex } from '../src/data/monsters.js';
import { getHeroSkillTreeNodes, getSpecBranches } from '../src/data/skillTrees.js';
import { GameEngine } from '../src/GameEngine.js';

const DEFAULT_SPEC_PLAN = ['tank', 'warrior', 'mage', 'priest', 'archer', 'support'];
const SPEC_PRIMARY_ATTR = {
  novice: 'str',
  tank: 'vit',
  warrior: 'str',
  assassin: 'agi',
  archer: 'agi',
  mage: 'spi',
  priest: 'spi',
  support: 'spi',
};

function parseArgs() {
  const args = {
    hours: 12,
    seed: 2026,
    deploy: 6,
    specs: [...DEFAULT_SPEC_PLAN],
    compare: false,
  };
  for (const raw of process.argv.slice(2)) {
    if (raw === '--compare') {
      args.compare = true;
      continue;
    }
    const [k, v] = raw.replace(/^--/, '').split('=');
    if (k === 'hours') args.hours = Math.max(0.5, Number(v) || 12);
    if (k === 'seed') args.seed = Number(v) || 2026;
    if (k === 'deploy') args.deploy = Math.max(1, Math.min(MAX_PARTY_DEPLOY, Number(v) || 6));
    if (k === 'specs' && v) args.specs = v.split(',').filter((s) => CLASSES[s]?.isSpecialization);
  }
  return args;
}

/**
 * 自动为已成长的勇者执行：招募扩编、Lv.20 专精选择、自由属性点分配、技能树加点
 */
function autoBuildParty(engine, targetDeploy, specPlan) {
  const { state } = engine;

  // 若目标上阵人数 > 当前人数且金币足够，自动招募勇者补位
  while (engine.party.getActiveCount(state) < targetDeploy) {
    const res = engine.recruitHero();
    if (!res.ok) break;
  }

  const active = engine.party.getActiveMembers(state);
  active.forEach(({ hero }, idx) => {
    // 达到 Lv.20 自动选择职业专精
    if (hero.classId === 'novice' && hero.level >= SPECIALIZATION_UNLOCK_LEVEL) {
      const targetSpec = specPlan[idx % specPlan.length] || 'warrior';
      engine.chooseSpecialization(hero.id, targetSpec);
    }

    // 自动分配自由属性点（主属性 70% + 体质/坚韧 30%）
    const sp = engine.party.getStatPointsInfo(hero);
    if (sp.available > 0) {
      const mainAttr = SPEC_PRIMARY_ATTR[hero.classId] || 'str';
      const secAttr = hero.classId === 'tank' ? 'end' : 'vit';
      const mainAmt = Math.max(1, Math.ceil(sp.available * 0.7));
      engine.allocateStatPoint(hero.id, mainAttr, mainAmt);
      const rest = engine.party.getStatPointsInfo(hero).available;
      if (rest > 0) engine.allocateStatPoint(hero.id, secAttr, rest);
    }

    // 自动在技能树中消耗天赋点：先点满勇者根基，再把点数集中投入一条分支（按 tier 顺序）
    const branches = getSpecBranches(hero.classId);
    const targetBranch = branches.length ? branches[0].id : null;
    let guard = 200;
    while (guard-- > 0) {
      if (engine.party.getTalentPointsInfo(hero).available <= 0) break;
      const invested = targetBranch ? engine.party.getBranchPoints(hero, targetBranch) : 0;
      const candidates = getHeroSkillTreeNodes(hero.classId)
        .filter((n) => hero.level >= n.unlockLevel && (hero.skillRanks?.[n.id] || 0) < n.maxRank)
        .filter((n) => !targetBranch || !n.branch || n.branch === targetBranch)
        .filter((n) => !n.branchReq || invested >= n.branchReq)
        .sort((a, b) => {
          const an = a.branch ? 1 : 0;
          const bn = b.branch ? 1 : 0;
          if (an !== bn) return an - bn; // 先点勇者通用根基
          return (a.tier || 0) - (b.tier || 0);
        });
      if (candidates.length === 0) break;
      if (!engine.upgradeSkillNode(hero.id, candidates[0].id).ok) break;
    }
  });
}

/**
 * 模拟「主动推关的玩家」：自动推关只刷已通关节点，
 * 因此每 20 秒检查一次——若存在未通关的下一节且不在冷却中，就手动挑战新关卡。
 */
function simulateWithPush(engine, seconds, step = 0.25) {
  let remaining = seconds;
  while (remaining > 0) {
    const dt = Math.min(20, remaining);
    engine.simulateSeconds(dt, step);
    remaining -= dt;
    const s = engine.state;
    if (s.stage.maxUnlocked > s.stage.current && (s.stage.bossRetryCooldown || 0) <= 0) {
      engine.challengeFrontier();
    }
  }
  return engine.getSnapshot();
}

function runSingleSimulation(label, targetDeploy, specPlan, config, printTimeline = true) {
  const engine = new GameEngine({
    seed: config.seed,
    enablePersistence: false,
  });

  engine.init();
  engine.setOption('autoLevelUp', true);
  engine.setOption('autoEquip', true);
  engine.setOption('autoSalvage', true);
  engine.setOption('autoChallengeBoss', true);
  engine.setOption('autoAdvance', true);

  const totalMinutes = Math.round(config.hours * 60);
  const checkpoints = [1, 5, 15, 30, 60, 120, 240, 480, 720, 1440].filter((m) => m <= totalMinutes);
  if (checkpoints[checkpoints.length - 1] !== totalMinutes) checkpoints.push(totalMinutes);

  const rows = [];
  let elapsedMinutes = 0;
  let lastSnap = engine.getSnapshot();
  const t0 = Date.now();

  for (const targetMin of checkpoints) {
    const deltaSec = (targetMin - elapsedMinutes) * 60;
    lastSnap = simulateWithPush(engine, deltaSec, 0.25);
    autoBuildParty(engine, targetDeploy, specPlan);
    lastSnap = engine.getSnapshot();
    elapsedMinutes = targetMin;

    const { state, activeSlots, partySummary } = lastSnap;
    const deployed = activeSlots.filter((m) => m.hero);
    const avgLv = (
      deployed.reduce((s, m) => s + m.hero.level, 0) / Math.max(1, deployed.length)
    ).toFixed(1);

    rows.push({
      时间: targetMin >= 60 ? `${(targetMin / 60).toFixed(targetMin % 60 === 0 ? 0 : 1)}h` : `${targetMin}m`,
      人数: `${deployed.length}/${MAX_PARTY_DEPLOY}`,
      均等: avgLv,
      最高关: `${parseStageIndex(state.stage.maxUnlocked).code} (#${state.stage.maxUnlocked})`,
      有效DPS: formatNum(partySummary.totalEffectiveDps, 1),
      大关通关: state.statsTracker.bossKills,
      装备掉落: state.statsTracker.itemsDropped,
      单人倒地: state.statsTracker.heroDeaths,
      团灭: state.statsTracker.partyWipes,
      超时: state.statsTracker.bossTimeouts || 0,
      累计金币: formatNum(state.statsTracker.totalGoldEarned, 0),
    });
  }

  const elapsedMs = Date.now() - t0;

  if (printTimeline) {
    console.log(
      `\n=== 九宫格小队数值仿真 [${label}] (时长: ${config.hours}h | Seed: ${config.seed} | 目标人数: ${targetDeploy}) ===`
    );
    console.log(
      `激活羁绊: ${lastSnap.partySummary.activeSynergies.map((s) => s.name).join(' / ') || '无'}`
    );
    console.table(rows);

    const deployed = lastSnap.activeSlots.filter((m) => m.hero);
    const totalDmg = deployed.reduce((s, m) => s + (m.meter?.damage || 0), 0);
    const totalTaken = deployed.reduce((s, m) => s + (m.meter?.taken || 0), 0);
    const memberRows = deployed.map((m) => ({
      站位: m.formation.label,
      角色: `${m.hero.name} (${CLASSES[m.hero.classId].name})`,
      等级: m.hero.level,
      已装技能: `${m.hero.equippedActiveIds.length}主/${m.hero.equippedPassiveIds.length}被`,
      冷却缩减: `${Math.round((m.stats.cdr || 0) * 100)}%`,
      DPS: formatNum(m.stats.expectedDps, 1),
      生命: formatNum(m.stats.maxHp, 0),
      输出占比: totalDmg > 0 ? `${(((m.meter?.damage || 0) / totalDmg) * 100).toFixed(1)}%` : '0%',
      累计治疗: formatNum(m.meter?.healing || 0, 0),
      承伤占比: totalTaken > 0 ? `${(((m.meter?.taken || 0) / totalTaken) * 100).toFixed(1)}%` : '0%',
    }));
    console.log('--- 各职业实战贡献分布 ---');
    console.table(memberRows);
    console.log(`仿真耗时: ${elapsedMs} ms`);

    const off = engine.simulateOffline(4 * 3600);
    if (off) {
      console.log(
        `离线 4h 验证 -> 击杀 ${formatNum(off.kills, 0)} | +${formatNum(off.exp)} EXP | +${formatNum(off.gold + off.extraSalvageGold)} 金币 | 平均等级 Lv.${off.prevAvgLevel} -> Lv.${off.newAvgLevel}\n`
      );
    }
  }

  return { label, snap: lastSnap, elapsedMs };
}

const config = parseArgs();

if (config.compare) {
  console.log(`\n=== 编队规模对比 (时长: ${config.hours}h | Seed: ${config.seed}) ===\n`);
  const plans = [
    { label: '4人勇者开局(不扩编)', deploy: 4, specs: ['tank', 'warrior', 'mage', 'priest'] },
    { label: '6人满编均衡队', deploy: 6, specs: ['tank', 'warrior', 'mage', 'priest', 'archer', 'support'] },
    { label: '6人满编爆发队', deploy: 6, specs: ['tank', 'assassin', 'archer', 'mage', 'warrior', 'priest'] },
  ];
  const summaryRows = plans.map((p) => {
    const { snap, elapsedMs } = runSingleSimulation(p.label, p.deploy, p.specs, config, false);
    const { state, activeSlots, partySummary } = snap;
    const deployed = activeSlots.filter((m) => m.hero);
    const avgLv = (deployed.reduce((s, m) => s + m.hero.level, 0) / Math.max(1, deployed.length)).toFixed(1);
    return {
      方案: p.label,
      人数: deployed.length,
      激活羁绊: partySummary.activeSynergies.map((s) => s.name).join('+') || '无',
      均等: avgLv,
      最高关: `${parseStageIndex(state.stage.maxUnlocked).code} (#${state.stage.maxUnlocked})`,
      有效DPS: formatNum(partySummary.totalEffectiveDps, 1),
      大关通关: state.statsTracker.bossKills,
      装备掉落: state.statsTracker.itemsDropped,
      团灭: state.statsTracker.partyWipes,
      耗时ms: elapsedMs,
    };
  });
  console.table(summaryRows);
} else {
  runSingleSimulation(
    `${config.deploy}人成长专精队`,
    config.deploy,
    config.specs,
    config,
    true
  );
}
