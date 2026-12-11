/**
 * ============================================================================
 * V8.0 固定角色与职业技能树数值仿真脚本
 * ----------------------------------------------------------------------------
 * 用法示例：
 *   npm run sim                                      # 默认 4->6 人 12h 成长曲线
 *   node scripts/simulate.js --hours=12 --compare    # 对比多套 4/6 人队伍组合
 *   node scripts/simulate.js --benchmark             # 12 职业同级同装输出/辅助/治疗基准对比
 * ============================================================================
 */
import { formatNum } from '../src/core/NumberUtils.js';
import { CHARACTERS, CHARACTER_LIST } from '../src/data/characters.js';
import { MAX_PARTY_DEPLOY } from '../src/data/classes.js';
import { parseStageIndex } from '../src/data/monsters.js';
import { getHeroSkillTreeNodes, getSpecBranches } from '../src/data/skillTrees.js';
import { GameEngine } from '../src/GameEngine.js';

const DEFAULT_RECRUIT_PLAN = ['war_bard', 'combo_fighter', 'frost_mage', 'life_priest', 'berserker_guard', 'curse_warlock'];

function parseArgs() {
  const args = {
    hours: 12,
    seed: 2026,
    deploy: 6,
    recruitPlan: [...DEFAULT_RECRUIT_PLAN],
    compare: false,
    benchmark: false,
  };
  for (const raw of process.argv.slice(2)) {
    if (raw === '--compare') {
      args.compare = true;
      continue;
    }
    if (raw === '--benchmark') {
      args.benchmark = true;
      continue;
    }
    const [k, v] = raw.replace(/^--/, '').split('=');
    if (k === 'hours') args.hours = Math.max(0.5, Number(v) || 12);
    if (k === 'seed') args.seed = Number(v) || 2026;
    if (k === 'deploy') args.deploy = Math.max(1, Math.min(MAX_PARTY_DEPLOY, Number(v) || 6));
    if (k === 'plan' && v) args.recruitPlan = v.split(',').filter((id) => CHARACTERS[id]);
  }
  return args;
}

/**
 * 自动为 V8 固定角色小队执行：指定招募扩编、六维属性加点、技能树加点、技能金币升级
 */
function autoBuildParty(engine, targetDeploy, recruitPlan) {
  const { state } = engine;

  let rIdx = 0;
  while (engine.party.getActiveCount(state) < targetDeploy && rIdx < recruitPlan.length) {
    const cid = recruitPlan[rIdx++];
    if (engine.party.hasCharacter(state, cid)) continue;
    const res = engine.recruitHero(cid);
    if (!res.ok) break;
  }

  const active = engine.party.getActiveMembers(state);
  active.forEach(({ hero }) => {
    const charId = hero.characterId || hero.classId;
    const ch = CHARACTERS[charId];
    if (!ch) return;

    // 1. 六维自由属性点分配（按 statPriority 60% / 25% / 15%）
    const sp = engine.party.getStatPointsInfo(hero);
    if (sp.available > 0) {
      const prio = ch.statPriority || ['str', 'vit', 'agi'];
      const weights = [0.6, 0.25, 0.15];
      let rem = sp.available;
      for (let i = 0; i < prio.length && rem > 0; i++) {
        const amt = i === prio.length - 1 ? rem : Math.max(1, Math.round(sp.available * weights[i]));
        const r = engine.allocateStatPoint(hero.id, prio[i], Math.min(rem, amt));
        if (r.ok) rem -= r.added;
      }
    }

    // 2. 技能树自动加点（先集中点满第一分支，再点第二分支）
    const branches = getSpecBranches(charId);
    const branchOrder = branches.map((b) => b.id);
    let guard = 60;
    while (guard-- > 0) {
      if (engine.party.getTalentPointsInfo(hero).available <= 0) break;
      const nodes = getHeroSkillTreeNodes(charId);
      const bp = engine.getBranchProgress(hero.id);
      const flat = bp.flatMap((b) => b.nodes.map((n) => ({ ...n, bOrder: branchOrder.indexOf(b.id) })));
      const candidates = flat
        .filter((n) => n.canUp)
        .sort((a, b) => a.bOrder - b.bOrder || (a.tier || 1) - (b.tier || 1));
      if (candidates.length === 0) break;
      if (!engine.upgradeTalentNode(hero.id, candidates[0].id).ok) break;
    }

    // 3. 技能等级金币升级（保留 30% 金币余量，优先升级已装配技能）
    const toUpgrade = [...(hero.equippedActiveIds || []), ...(hero.equippedUltimateId ? [hero.equippedUltimateId] : [])];
    for (const sid of toUpgrade) {
      const check = engine.canUpgradeSkill(hero.id, sid);
      if (check.ok && state.currencies.gold >= check.cost * 1.4) {
        engine.upgradeSkill(hero.id, sid);
      }
    }
  });
}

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

function runSingleSimulation(label, targetDeploy, recruitPlan, config, printTimeline = true) {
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
    autoBuildParty(engine, targetDeploy, recruitPlan);
    lastSnap = engine.getSnapshot();
    elapsedMinutes = targetMin;

    const { state, activeSlots, partySummary } = lastSnap;
    const deployed = activeSlots.filter((m) => m.hero);
    const avgLv = (deployed.reduce((s, m) => s + m.hero.level, 0) / Math.max(1, deployed.length)).toFixed(1);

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
      `\n=== V8.0 固定角色小队数值仿真 [${label}] (时长: ${config.hours}h | Seed: ${config.seed} | 目标人数: ${targetDeploy}) ===`
    );
    console.log(`激活羁绊: ${lastSnap.partySummary.activeSynergies.map((s) => s.name).join(' / ') || '无'}`);
    console.table(rows);

    const deployed = lastSnap.activeSlots.filter((m) => m.hero);
    const totalDmg = deployed.reduce((s, m) => s + (m.meter?.damage || 0), 0);
    const totalTaken = deployed.reduce((s, m) => s + (m.meter?.taken || 0), 0);
    const memberRows = deployed.map((m) => {
      const tp = engine.party.getTalentPointsInfo(m.hero);
      const avgSkLv = m.hero.equippedActiveIds.length
        ? (
            m.hero.equippedActiveIds.reduce((s, id) => s + engine.party.getSkillLevel(m.hero, id), 0) /
            m.hero.equippedActiveIds.length
          ).toFixed(1)
        : '1.0';
      return {
        站位: m.formation.label,
        角色: m.hero.name,
        等级: m.hero.level,
        技能槽: `${m.hero.equippedActiveIds.length}主/${m.hero.equippedUltimateId ? 1 : 0}终(均L${avgSkLv})`,
        天赋点: `${tp.spent}/${tp.total}`,
        生命: formatNum(m.stats.maxHp, 0),
        输出占比: totalDmg > 0 ? `${(((m.meter?.damage || 0) / totalDmg) * 100).toFixed(1)}%` : '0%',
        累计治疗: formatNum(m.meter?.healing || 0, 0),
        承伤占比: totalTaken > 0 ? `${(((m.meter?.taken || 0) / totalTaken) * 100).toFixed(1)}%` : '0%',
      };
    });
    console.log('--- 各角色实战贡献分布 ---');
    console.table(memberRows);
    console.log(`仿真耗时: ${elapsedMs} ms`);

    // 在线 vs 离线 1h 收益对比
    const beforeOnlineGold = engine.state.statsTracker.totalGoldEarned;
    const beforeOnlineExp = engine.state.statsTracker.totalExpEarned;
    engine.simulateSeconds(3600, 0.25);
    const onlineGold1h = engine.state.statsTracker.totalGoldEarned - beforeOnlineGold;
    const onlineExp1h = engine.state.statsTracker.totalExpEarned - beforeOnlineExp;

    const off = engine.simulateOffline(3600);
    if (off) {
      const offGold = off.gold + off.extraSalvageGold;
      console.log(
        `在线 1h vs 离线 1h 对比 -> 在线: +${formatNum(onlineGold1h, 0)}金 / +${formatNum(onlineExp1h, 0)}经 | 离线: +${formatNum(offGold, 0)}金 (${onlineGold1h > 0 ? Math.round((offGold / onlineGold1h) * 100) : 0}%) / +${formatNum(off.exp, 0)}经 (${onlineExp1h > 0 ? Math.round((off.exp / onlineExp1h) * 100) : 0}%)`
      );
    }
  }

  return { label, snap: lastSnap, elapsedMs };
}

/**
 * 12 角色同等级（Lv.50）、同标准配装、同目标实战基准对比（以影刃刺客单体持续输出 = 100% 为基准）
 */
function run12CharacterBenchmark(seed = 2026) {
  console.log('\n=== V8.0 12 角色同级 (Lv.50) 同预算单目标 + 多目标平衡基准测试 ===');
  const TARGET_BANDS = {
    shield_knight: '25%~35%',
    berserker_guard: '45%~60%',
    shadow_assassin: '100%',
    combo_fighter: '95%~105%',
    frost_mage: '65%~80%',
    flame_mage: '90%~105%',
    thunder_mage: '90%~100%',
    tide_mage: '60%~75%',
    life_priest: '15%~25%',
    holy_bishop: '15%~25%',
    curse_warlock: '20%~35%',
    war_bard: '15%~25%',
  };

  const runMode = (multiTarget) => {
    const out = {};
    for (const ch of CHARACTER_LIST) {
      const eng = new GameEngine({ seed, enablePersistence: false });
      eng.init();
      eng.setOption('autoLevelUp', false);
      eng.setOption('autoAdvance', false);
      eng.setOption('autoChallengeBoss', false);

      eng.state.roster = [];
      eng.state.party.slots = new Array(9).fill(null);

      const testHero = eng.party.createHero(eng.state, ch.id, 50);
      eng.state.roster.push(testHero);
      eng.state.party.slots[4] = testHero.id;

      const sp = eng.party.getStatPointsInfo(testHero);
      const prio = ch.statPriority || ['str', 'vit', 'agi'];
      eng.allocateStatPoint(testHero.id, prio[0], Math.round(sp.available * 0.6));
      eng.allocateStatPoint(testHero.id, prio[1], Math.round(eng.party.getStatPointsInfo(testHero).available * 0.6));
      const remSp = eng.party.getStatPointsInfo(testHero).available;
      if (remSp > 0) eng.allocateStatPoint(testHero.id, prio[2], remSp);

      const branches = getSpecBranches(ch.id);
      for (const b of branches.slice(0, 2)) {
        const bp = eng.getBranchProgress(testHero.id).find((x) => x.id === b.id);
        for (const n of bp?.nodes || []) {
          for (let r = 0; r < (n.maxRank || 3); r++) {
            if (!eng.upgradeTalentNode(testHero.id, n.id).ok) break;
          }
        }
      }
      for (const sid of [...ch.activeSkillIds, ...ch.ultimateSkillIds]) {
        testHero.skillLevels[sid] = 5;
      }

      eng.stats.recalculateAll(eng.state);
      testHero.hp = eng.stats.heroStatsMap[testHero.id].maxHp;

      const makeDummy = (idx, gridIndex, row) => ({
        uid: `dummy_${idx}`,
        name: `基准木桩#${idx}`,
        role: 'tank',
        classId: 'tank',
        className: 'Boss',
        level: 50,
        maxHp: 5e9,
        hp: 5e9,
        atk: 260,
        magicAtk: 260,
        def: 600,
        magicDef: 600,
        critRate: 0.05,
        critDmg: 1.5,
        alive: true,
        isBoss: !multiTarget,
        gridIndex,
        formation: { index: gridIndex, row, dmgDealtMul: 1, dmgTakenMul: 1 },
        activeSkills: [],
        skillCooldowns: {},
        debuffs: [],
        dots: [],
        shield: 0,
      });

      eng.combat.enemies = multiTarget
        ? [
            makeDummy(1, 0, 'front'),
            makeDummy(2, 1, 'front'),
            makeDummy(3, 4, 'mid'),
            makeDummy(4, 7, 'back'),
          ]
        : [makeDummy(1, 1, 'front')];

      eng.combat.resetMeters();
      eng.simulateSeconds(120, 0.25);

      const meter = eng.combat.heroMeters?.[testHero.id] || {};
      const stats = eng.stats.heroStatsMap[testHero.id];
      out[ch.id] = {
        name: ch.name,
        role: ch.roleLabel,
        damage: meter.damage || 0,
        healing: meter.healing || 0,
        taken: meter.taken || 0,
        maxHp: stats.maxHp,
        atk: stats.atk,
        magicAtk: stats.magicAtk,
      };
    }
    return out;
  };

  const single = runMode(false);
  const multi = runMode(true);
  const baseSingle = Math.max(1, single.shadow_assassin.damage);
  const baseMulti = Math.max(1, multi.shadow_assassin.damage);

  const table = CHARACTER_LIST.map((ch) => {
    const s = single[ch.id];
    const m = multi[ch.id];
    return {
      角色: ch.name,
      定位: ch.roleLabel,
      策划目标: TARGET_BANDS[ch.id],
      单体伤害: formatNum(s.damage, 0),
      '单体相对刺客%': `${((s.damage / baseSingle) * 100).toFixed(1)}%`,
      四目标伤害: formatNum(m.damage, 0),
      '四目标相对刺客%': `${((m.damage / baseMulti) * 100).toFixed(1)}%`,
      生命: formatNum(s.maxHp, 0),
      物攻: formatNum(s.atk, 0),
      法伤: formatNum(s.magicAtk, 0),
    };
  });
  console.table(table);
  return { single, multi, baseSingle, baseMulti };
}

const config = parseArgs();

if (config.benchmark) {
  run12CharacterBenchmark(config.seed);
} else if (config.compare) {
  console.log(`\n=== V8.0 编队组合对比 (时长: ${config.hours}h | Seed: ${config.seed}) ===\n`);
  const plans = [
    { label: '开局4人队(盾/刺/火/主教)', deploy: 4, plan: [] },
    { label: '6人均衡队(+战歌+连击武者)', deploy: 6, plan: ['war_bard', 'combo_fighter'] },
    { label: '6人双法诅咒队(+冰法+诅咒)', deploy: 6, plan: ['frost_mage', 'curse_warlock'] },
    { label: '6人双坦双奶续航队(+狂战+生祭)', deploy: 6, plan: ['berserker_guard', 'life_priest'] },
  ];
  const summaryRows = plans.map((p) => {
    const { snap, elapsedMs } = runSingleSimulation(p.label, p.deploy, p.plan, config, false);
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
  runSingleSimulation(`${config.deploy}人V8固定角色队`, config.deploy, config.recruitPlan, config, true);
}
