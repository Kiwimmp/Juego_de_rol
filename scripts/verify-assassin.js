import assert from 'node:assert/strict';
import { GameEngine } from '../src/GameEngine.js';
import {
  ASSASSIN_PATHS,
  assassinActives,
  assassinCore,
  assassinCores,
  assassinPassive,
  switchAssassinPath,
} from '../src/data/assassin.js';
import { SKILLS_MAP } from '../src/data/skills.js';
import { getEffectiveSkillForHero } from '../src/data/skillTrees.js';
import { isHeroStealthed, getOwnerShadows, onAssassinTurnEnd } from '../src/systems/AssassinCombat.js';
import { computeHeroRuntimeModifiers } from '../src/systems/BattleEffects.js';
import { canHeroCastSkill } from '../src/systems/BattleAI.js';

let checks = 0;
function check(name, cond, detail = '') {
  assert.ok(cond, detail ? `${name} (${detail})` : name);
  checks++;
}

function make(core = 'sa_bleed_core', level = 50, start = true) {
  const eng = new GameEngine({ seed: 314, enablePersistence: false, campaign: true });
  eng.init();
  const state = eng.state;
  const c = eng.combat;
  const h = state.roster.find((a) => a.characterId === 'shadow_assassin');
  h.level = level;
  switchAssassinPath(h, core);
  eng.party.onHeroLevelUp(h);
  for (const a of state.roster) if (a !== h) a.level = 40;
  eng.stats.recalculateAll(state);
  if (!start) return { eng, state, h, c };
  eng.challengeNode(1);
  const members = eng.party.getActiveMembers(state);
  const m = members.find((a) => a.hero.id === h.id);
  const stats = (a) => eng.stats.getHeroStats(a.hero.id);
  const rt = c._ensureRuntime(h.id);
  for (const a of members) a.hero.hp = stats(a).maxHp;
  rt.gridRow = 3;
  rt.gridCol = 2;
  c.enemies.forEach((e, i) => {
    Object.assign(e, {
      hp: 50000,
      maxHp: 50000,
      atk: 400,
      def: 120,
      magicDef: 120,
      critRate: 0,
      gridRow: 1,
      gridCol: Math.min(4, 1 + i),
    });
  });
  if (c.enemies[0]) {
    c.enemies[0].gridRow = 2;
    c.enemies[0].gridCol = 2;
  }
  const enemy = c.enemies[0];

  function castAction(id, targetEnemy = enemy) {
    if (!h.equippedActiveIds.includes(id)) h.equippedActiveIds[0] = id;
    rt.skillCooldowns[id] = 0;
    c.activeTurnActor = { side: 'hero', id: h.id };
    c._activeActorTurnStarted = true;
    c.awaitingPlayerAction = true;
    const res = eng.performPlayerAction(id, targetEnemy?.uid || null, null);
    check(`${id} 经由行动管线施放成功`, res.ok, res.reason || '');
    return res;
  }

  return { eng, state, h, c, m, members, stats, rt, enemy, castAction };
}

// 1. 三流派 Lv.1 自由切换 & 旧档迁移
{
  const { eng, h } = make('sa_bleed_core', 1, false);
  check('Lv.1 解锁全部 12 暗影刺客主动技', eng.party.getUnlockedActiveSkillIds(h).length === 12);
  check('放血流默认配置正确', assassinCore(h) === 'sa_bleed_core' && assassinPassive(h) === 'sa_bleed_passive' && h.equippedActiveIds.join() === 'sa_b1,sa_b2,sa_b3,sa_b4');
  check('Lv.1 一键切换刺杀流', eng.equipKnightSkill(h.id, 'sa_stealth_core', 0).ok && assassinCore(h) === 'sa_stealth_core' && assassinPassive(h) === 'sa_stealth_passive' && h.equippedActiveIds.join() === 'sa_t1,sa_t2,sa_t3,sa_t4');
  check('Lv.1 一键切换分身流', eng.equipKnightSkill(h.id, 'sa_clone_core', 0).ok && assassinCore(h) === 'sa_clone_core' && assassinPassive(h) === 'sa_clone_passive' && h.equippedActiveIds.join() === 'sa_c1,sa_c2,sa_c3,sa_c4');
  check('禁止跨角色装配其他职业核心', !eng.toggleEquipSkill(h.id, 'sk_iron_core').ok);

  for (const [oldCore, nextCore] of [['sa_execution', 'sa_bleed_core'], ['sa_breach', 'sa_stealth_core'], ['sa_hunt', 'sa_clone_core']]) {
    h.assassinVersion = 1;
    h.routeCore = oldCore;
    h.equippedActiveIds = ['sa_a1', 'sa_a2'];
    eng.party._sanitizeAndAutoFillEquippedSkills(h);
    check(`旧档 ${oldCore} 迁移为 ${nextCore}`, assassinCore(h) === nextCore && h.equippedActiveIds.length === 4);
  }
}

// 2. 流派一：放血流（深度切割 5% 当前生命流血 5 层刷新 + 快手如风 3 连伤全技能 CD-1 + 4 技能）
{
  const { eng, state, h, c, m, rt, enemy, castAction } = make('sa_bleed_core', 50, true);
  check('战斗中锁定切换刺客流派', !eng.equipKnightSkill(h.id, 'sa_stealth_core', 0).ok);

  // 技能一：匕首连击（2 段 80% -> 叠 2 层流血 + 连击 2/3）
  rt.skillCooldowns = { sa_b2: 3, sa_b3: 4, sa_b4: 5 };
  castAction('sa_b1', enemy);
  check('匕首连击叠 2 层流血且刷新 3 回合', c.statusSystem.getStatusStacks(enemy.uid, 'bleed') === 2 && c.statusSystem.getStatus(enemy.uid, 'bleed')?.remainingTurns === 3);
  check('匕首连击计 2 次同目标伤害', rt.bleedComboCount === 2 && rt.bleedComboTarget === enemy.uid);

  // 技能四：恩赐解脱（3 连斩 -> 第 1 斩触发快手如风全技能 CD-1，总计流血达 5 层上限！）
  rt.skillCooldowns = { sa_b1: 2, sa_b2: 3, sa_b3: 4, sa_b4: 0 };
  castAction('sa_b4', enemy);
  check('恩赐解脱将流血叠满上限 5 层（不超上限）', c.statusSystem.getStatusStacks(enemy.uid, 'bleed') === 5);
  check('快手如风同目标连伤 3 次使全技能 CD -1', rt.skillCooldowns.sa_b1 === 1 && rt.skillCooldowns.sa_b2 === 2 && rt.skillCooldowns.sa_b3 === 3 && rt.skillCooldowns.sa_b4 === 5, JSON.stringify(rt.skillCooldowns));

  // 流血 DoT 按当前生命值 5% × 层数结算（5 层 = 25% 当前生命）
  enemy.hp = 20000;
  enemy.maxHp = 50000;
  const dotRes = c.statusSystem.processTurnStart(enemy, {
    targetStats: enemy,
    isAlive: () => enemy.alive,
    onDotDamage: (raw) => { enemy.hp = Math.max(0, enemy.hp - raw); return raw; },
  });
  check('5 层流血每回合损失当前生命值 25%', Math.abs(dotRes.dotDamageTotal - 5000) <= 2, `dot=${dotRes.dotDamageTotal}`);

  // 技能二：蓄势待发（未移动持续 2 回合 vs 移动后持续 1 回合）
  c.statusSystem.clearUnitStatuses(h.id);
  rt.movedThisTurn = false;
  castAction('sa_b2');
  const critBuffStill = c.statusSystem.getStatus(h.id, 'crit_up');
  check('蓄势待发未移动时获得 2 回合 +25% 暴击率', critBuffStill && critBuffStill.remainingTurns === 2 && Math.abs((critBuffStill.strength ?? critBuffStill.snapshot?.value ?? 0) - 0.25) < 1e-6);

  c.statusSystem.clearUnitStatuses(h.id);
  rt.movedThisTurn = true;
  castAction('sa_b2');
  const critBuffMoved = c.statusSystem.getStatus(h.id, 'crit_up');
  check('蓄势待发本回合已移动时仅持续 1 回合', critBuffMoved && critBuffMoved.remainingTurns === 1);

  // 技能三：暗影突击（向前突进最多 3 格 + 落地十字 2 段 60%）
  rt.gridRow = 5;
  rt.gridCol = 2;
  enemy.gridRow = 1;
  enemy.gridCol = 2;
  const eHpBeforeDash = enemy.hp;
  castAction('sa_b3', enemy);
  check('暗影突击向前突进并命中落地十字敌人', rt.gridRow < 5 && rt.gridRow >= 2 && enemy.hp < eHpBeforeDash, `row=${rt.gridRow}, dmg=${eHpBeforeDash - enemy.hp}`);
}

// 3. 流派二：刺杀流（暗夜猎手 + 遁入阴影 + 突进刺击 5×5 瞬移背后 + 刺杀技巧仅隐身 + 烟雾弹九宫 2 回合 + 终极一击前弧撤步 2 格）
{
  const { eng, state, h, c, m, rt, enemy, castAction } = make('sa_stealth_core', 50, true);
  // 未隐身时刺杀技巧不可释放
  rt.stealthSelf = false;
  c.statusSystem.clearUnitStatuses(h.id);
  const blockCheck = canHeroCastSkill(c, state, m, getEffectiveSkillForHero(h, SKILLS_MAP.sa_t2));
  check('未隐身时禁止施放【刺杀技巧】', !blockCheck.ok && blockCheck.code === 'need_stealth');

  // 技能三：烟雾弹（自身周围九宫 3×3 持续 2 回合，范围内单位进入隐身）
  rt.gridRow = 4;
  rt.gridCol = 2;
  enemy.gridRow = 0;
  enemy.gridCol = 2;
  castAction('sa_t3');
  check('烟雾弹生成 3×3 九宫烟雾持续 2 回合', c.smokeZones.length === 1 && c.smokeZones[0].cells.length === 9 && c.smokeZones[0].remainingTurns === 2);
  check('处于烟雾中的暗影刺客自动视为隐身状态', isHeroStealthed(c, m) === true);

  // 回合开始隐身时被动【暗夜猎手】+1 层猎手；随后施放【刺杀技巧】再 +1 层（单回合突破被动 1 层上限，且不破隐！）
  c.turnCount += 1;
  c._beginHeroTurn(state, h.id);
  check('隐身状态下回合开始被动获得 1 层猎手', rt.hunterStacks === 1);
  castAction('sa_t2');
  check('隐身释放刺杀技巧额外 +1 层猎手且不破隐', rt.hunterStacks === 2 && isHeroStealthed(c, m) === true);

  // 再过 1 回合烟雾到期自动消失，且离开隐身后每回合 -1 猎手
  c.turnCount += 1;
  c._beginHeroTurn(state, h.id); // smoke 2 -> 1 -> 0 removed!
  check('烟雾弹 2 回合后自动彻底消失', c.smokeZones.length === 0, `smokeLeft=${c.smokeZones.length}`);
  rt.stealthSelf = false;
  c.statusSystem.clearUnitStatuses(h.id);
  const hBeforeDecay = rt.hunterStacks;
  c.turnCount += 1;
  c._beginHeroTurn(state, h.id);
  check('脱离隐身后每回合失去 1 层猎手', rt.hunterStacks === hBeforeDecay - 1);

  // 核心【遁入阴影】：脱战 1 回合且周围八格无敌自动隐身
  rt.gridRow = 5;
  rt.gridCol = 0;
  c.enemies.forEach((e, i) => { e.gridRow = 0; e.gridCol = i; });
  rt.stealthSelf = false;
  rt.outOfCombatTurns = 0;
  rt.actedDamageThisTurn = false;
  rt.tookDamageSinceLastTurn = false;
  // 执行防御（不造成伤害）结束回合 -> 脱战 1 回合且周围八格无敌 -> 自动进入隐身！
  c.activeTurnActor = { side: 'hero', id: h.id };
  c._activeActorTurnStarted = true;
  c.awaitingPlayerAction = true;
  eng.performPlayerAction('__defend__');
  check('核心【遁入阴影】：脱战 1 回合且周围八格无敌自动进入隐身', isHeroStealthed(c, m) === true);

  // 隐身时敌方单体攻击无法选中暗影刺客
  const aliveOthers = c.party.getActiveMembers(state).filter((x) => x.hero.id !== h.id);
  for (let i = 0; i < 15; i++) {
    const picked = c._pickHeroTarget(c.party.getActiveMembers(state));
    check('隐身刺客不会被敌方单体攻击选中', picked && picked.hero.id !== h.id);
  }
  // 技能一：突进刺击（5×5 切比雪夫半径 2 格内闪击并瞬移到目标背后）
  rt.gridRow = 3;
  rt.gridCol = 2;
  enemy.gridRow = 1;
  enemy.gridCol = 4; // chebyshev = 2 (manhattan = 4!) -> 5x5 内合法!
  c.enemies.forEach((e) => { if (e !== enemy) { e.gridRow = 0; e.gridCol = 0; } });
  castAction('sa_t1', enemy);
  check('突进刺击覆盖 5×5 对角 2 格目标并瞬移至目标背后 (0,4)', rt.gridRow === 0 && rt.gridCol === 4, `pos=(${rt.gridRow},${rt.gridCol})`);

  // 技能四：终极一击（身前半圈 5 格，3 层猎手 220% 并耗尽猎手后撤 2 格）
  rt.gridRow = 2;
  rt.gridCol = 2;
  enemy.gridRow = 1;
  enemy.gridCol = 1; // 左前格（身前半圈 5 格之一）
  // 清空后撤路径 (3,2) 与 (4,2)
  for (const ally of aliveOthers) {
    const art = c._ensureRuntime(ally.hero.id);
    if (art.gridCol === 2) art.gridCol = 0;
  }
  rt.hunterStacks = 3;
  const eHpBeforeUlt = enemy.hp;
  castAction('sa_t4', enemy);
  check('终极一击命中身前半圈敌人、消耗全部猎手并后撤 2 格至 row 4', enemy.hp < eHpBeforeUlt && rt.hunterStacks === 0 && rt.gridRow === 4 && rt.gridCol === 2, `pos=(${rt.gridRow},${rt.gridCol}), hunters=${rt.hunterStacks}`);
}

// 4. 流派三：分身流（重点验证常驻分身 + 多个暗影幻象并存、协同输出、以及每个影子按独立倒计时正常消失！）
{
  const { eng, state, h, c, m, stats, rt, enemy, castAction } = make('sa_clone_core', 50, true);
  // 4a. 开局自动召唤 1 名常驻实体分身（50% HP、可被敌方选中）
  const initShadows = getOwnerShadows(c, h.id);
  check('分身流开局自动召唤 1 名常驻实体影流分身', initShadows.length === 1 && initShadows[0].kind === 'clone' && initShadows[0].targetable === true && initShadows[0].hp > 0);
  const clone = initShadows[0];
  check('常驻分身继承本体 50% 最大生命', Math.abs(clone.maxHp - Math.round(stats(m).maxHp * 0.50)) <= 2, `cloneHp=${clone.maxHp}, half=${Math.round(stats(m).maxHp * 0.5)}`);

  // 4b. 技能一：投掷苦无（90% 伤害 + 50% 穿甲 + 100% 无法暴击，叠暗影标记）
  const st = stats(m);
  const oldCrit = st.critRate;
  st.critRate = 0.95; // 强制满暴击率检验禁暴！
  let sawCrit = false;
  for (let i = 0; i < 12; i++) {
    c._turnActions = [];
    castAction('sa_c1', enemy);
    const kuHit = c._turnActions.find((a) => a.note === '投掷苦无');
    if (kuHit?.isCrit) sawCrit = true;
  }
  st.critRate = oldCrit;
  check('投掷苦无 12 次测试均无法触发暴击', sawCrit === false);
  check('核心【暗影标记】叠满上限 3 层', c.statusSystem.getStatusStacks(enemy.uid, 'shadow_mark') === 3);

  // 4c. 多个暗影幻象并存 + 各自独立到期精准消失验证！
  rt.gridRow = 4;
  rt.gridCol = 2;
  enemy.gridRow = 2;
  enemy.gridCol = 2;
  // Turn A：施放【突袭】召唤暗影幻象 #1（15% 属性、无生命值、不可选中、持续 2 回合）
  castAction('sa_c3');
  const afterC3_1 = getOwnerShadows(c, h.id);
  const ill1 = afterC3_1.find((s) => s.kind === 'illusion');
  check('突袭投射暗影幻象（无血量、不可选中、持续 2 回合）', Boolean(ill1) && ill1.hp === null && ill1.targetable === false && ill1.remainingTurns === 2 && ill1.ratio === 0.15);
  check('此时场上共 2 个影身（1 常驻分身 + 1 幻象）', afterC3_1.length === 2);

  // 敌方选目标绝对不会选中不可选中的暗影幻象！
  for (let i = 0; i < 20; i++) {
    const picked = c._pickHeroTarget(c.party.getActiveMembers(state));
    check('敌方绝不会选中暗影幻象', !picked?.shadow || picked.shadow.kind === 'clone');
  }

  // Turn B：推进 1 回合 -> 幻象 #1 剩余 1 回合仍在场；施放【影杀】横扫 1×3 格 + 闪现十字空位 + 满 3 层影标刷新【突袭】！
  c.turnCount += 1;
  c.round += 1;
  c._beginHeroTurn(state, h.id);
  check('过 1 回合后幻象 #1 剩余 1 回合仍在场上', ill1.remainingTurns === 1 && getOwnerShadows(c, h.id).some((s) => s.uid === ill1.uid));
  // 确保 enemy 满 3 层影标，施放【影杀】刷新【突袭】CD
  c.statusSystem.applyStatus(enemy, 'shadow_mark', { sourceUnitId: h.id, duration: 4, stacks: 3, guaranteed: true });
  rt.skillCooldowns.sa_c3 = 4;
  castAction('sa_c4', enemy);
  check('影杀命中满 3 层暗影标记敌人后立即刷新【突袭】冷却', rt.skillCooldowns.sa_c3 === 0);

  // 同回合（Turn B）立刻施放刚刷新的【突袭】-> 召唤幻象 #2（TTL=2）与幻象 #1（TTL=1）并存！
  castAction('sa_c3');
  const snapMulti = eng.getSnapshot();
  const illusionsNow = snapMulti.grid.shadows.filter((s) => s.kind === 'illusion');
  check('场上同时存在 1 常驻分身 + 2 暗影幻象（共 3 影身进入快照）', snapMulti.grid.shadows.length === 3 && illusionsNow.length === 2, JSON.stringify(snapMulti.grid.shadows.map((s) => [s.uid, s.kind, s.remainingTurns])));
  const ill2 = getOwnerShadows(c, h.id).find((s) => s.kind === 'illusion' && s.uid !== ill1.uid);
  check('两个幻象拥有各自独立剩余回合（#1余1回、#2余2回）', ill1.remainingTurns === 1 && ill2.remainingTurns === 2);

  // Turn C：再推进 1 回合 -> 幻象 #1 归零立即消失，幻象 #2 变为剩余 1 回合！
  c.turnCount += 1;
  c.round += 1;
  c._beginHeroTurn(state, h.id);
  const snapAfterC = eng.getSnapshot();
  check('第 3 回合开始：幻象 #1 正常消失，仅留常驻分身 + 幻象 #2（余1回）', snapAfterC.grid.shadows.length === 2 && !snapAfterC.grid.shadows.some((s) => s.uid === ill1.uid) && snapAfterC.grid.shadows.find((s) => s.uid === ill2.uid)?.remainingTurns === 1);

  // Turn D：再推进 1 回合 -> 幻象 #2 也归零彻底消失，场上仅留常驻分身！
  c.turnCount += 1;
  c.round += 1;
  c._beginHeroTurn(state, h.id);
  const snapAfterD = eng.getSnapshot();
  check('第 4 回合开始：幻象 #2 也正常彻底消失，零残留幻象', snapAfterD.grid.shadows.length === 1 && snapAfterD.grid.shadows[0].kind === 'clone', JSON.stringify(snapAfterD.grid.shadows));

  // 4d. 常驻分身被敌方击杀 -> 立刻消失并进入 10 回合复活冷却；【刺客本能】使其复活冷却 -3 回合！
  const cloneWrapper = { isShadowClone: true, shadow: clone, hero: { id: clone.uid, name: clone.name, alive: true, hp: clone.hp }, formation: { row: 'front', dmgTakenMul: 1 } };
  enemy.atk = 999999;
  c._enemyDealDamage(state, enemy, cloneWrapper, { skillMultiplier: 5 }, null);
  check('常驻分身被击杀后立刻从战场消失并进入 10 回合复活冷却', getOwnerShadows(c, h.id).length === 0 && rt.cloneRespawnTurns === 10);

  castAction('sa_c2'); // 刺客本能：复活冷却 -3 -> 7
  check('刺客本能使阵亡分身复活冷却减少 3 回合（10 -> 7）并开启 2 回合全属性增益', rt.cloneRespawnTurns === 7 && rt.instinctTurns === 2, `cd=${rt.cloneRespawnTurns}, inst=${rt.instinctTurns}`);

  // 4e. 再减至 0 立刻复活分身；随后模拟战斗结束 -> 全部影子与烟雾彻底清空！
  rt.cloneRespawnTurns = 3;
  castAction('sa_c2');
  check('刺客本能将剩余 3 回合复活冷却减至 0 时立即复活常驻分身', getOwnerShadows(c, h.id).some((s) => s.kind === 'clone'));
  c.finishBattle(state, 'victory');
  check('战斗结束后场上全部影子与烟雾彻底清空', c.shadowUnits.length === 0 && c.smokeZones.length === 0);
}

// 5. P0-03 对照：匕首连击走 calcDamage，同样受目标额外减伤影响（0% → 50% 约减半）
{
  const { c, enemy, castAction } = make('sa_bleed_core', 50, true);
  const origChance = c.rng.chance;
  const origFloat = c.rng.float;
  c.rng.chance = () => false;
  c.rng.float = () => 0.5;
  enemy.def = 0; enemy.magicDef = 0; enemy.shield = 0; enemy.alive = true;
  enemy.hp = 50000; enemy.maxHp = 50000; enemy.dmgReduction = 0;
  let before = enemy.hp;
  castAction('sa_b1', enemy);
  const dmg0 = before - enemy.hp;
  c.statusSystem.clearUnitStatuses(enemy.uid);
  enemy.hp = 50000; enemy.maxHp = 50000; enemy.alive = true; enemy.dmgReduction = 0.5;
  before = enemy.hp;
  castAction('sa_b1', enemy);
  const dmg50 = before - enemy.hp;
  c.rng.chance = origChance;
  c.rng.float = origFloat;
  check('P0-03 对照：匕首连击受目标 50% 额外减伤影响，伤害约减半', dmg0 > 0 && Math.abs(dmg50 * 2 - dmg0) <= 4, `dmg0=${dmg0}, dmg50=${dmg50}`);
}

// 5. P0-04：猎手暴击伤害 + 通用增伤（普攻 / 专属技能 / 影身，各只计一次）
{
  const fixedRng = (c, { crit = false, float = 0.5 } = {}) => {
    const origChance = c.rng.chance;
    const origFloat = c.rng.float;
    c.rng.chance = () => crit;
    c.rng.float = () => float;
    return () => { c.rng.chance = origChance; c.rng.float = origFloat; };
  };

  // 5a. 基础暴伤 1.65；0~3 层猎手对应 1.65 / 2.00 / 2.35 / 2.70 倍
  {
    const { c, h, m, rt, enemy, stats, castAction } = make('sa_stealth_core', 50, true);
    const st = stats(m);
    st.critDmg = 1.65;
    st.critRate = 0;
    enemy.def = 0; enemy.magicDef = 0; enemy.dmgReduction = 0; enemy.shield = 0; enemy.alive = true;
    const ratios = [];
    for (let stacks = 0; stacks <= 3; stacks++) {
      c.statusSystem.clearUnitStatuses(enemy.uid);
      enemy.hp = 50000; enemy.maxHp = 50000;
      rt.gridRow = 3; rt.gridCol = 2; enemy.gridRow = 1; enemy.gridCol = 2;
      rt.hunterStacks = stacks; rt.skillCooldowns = {};
      let restore = fixedRng(c, { crit: false });
      let hpBefore = enemy.hp;
      castAction('sa_t1', enemy);
      const normal = hpBefore - enemy.hp;
      restore();
      c.statusSystem.clearUnitStatuses(enemy.uid);
      enemy.hp = 50000; enemy.maxHp = 50000;
      rt.gridRow = 3; rt.gridCol = 2; enemy.gridRow = 1; enemy.gridCol = 2;
      rt.hunterStacks = stacks; rt.skillCooldowns = {};
      restore = fixedRng(c, { crit: true });
      hpBefore = enemy.hp;
      castAction('sa_t1', enemy);
      const critical = hpBefore - enemy.hp;
      restore();
      const expected = 1.65 + stacks * 0.35;
      ratios.push({ stacks, normal, critical, ratio: critical / Math.max(1, normal) });
      check(`P0-04 猎手 ${stacks} 层暴击倍率 = ${expected.toFixed(2)}`, Math.abs(critical - normal * expected) <= 2, `normal=${normal}, critical=${critical}, expected=${(normal * expected).toFixed(1)}`);
    }
    check('P0-04 三层猎手暴击不再是 1.50 倍', Math.abs(ratios[3].ratio - 2.70) <= 0.02, JSON.stringify(ratios));
    const mods = computeHeroRuntimeModifiers(rt, c.statusSystem, h.id);
    check('P0-04 computeHeroRuntimeModifiers 提供数值型 critDmgFlat', Number.isFinite(mods.critDmgFlat) && Number.isFinite(mods.dmgAmp));
  }

  // 5b. 通用增伤开关：普攻、专属技能、影身都只乘一次 1.20
  {
    const { eng, c, state, h, m, rt, enemy, stats, castAction } = make('sa_stealth_core', 50, true);
    const st = stats(m);
    const origChance = c.rng.chance;
    const origFloat = c.rng.float;
    c.rng.chance = () => false;
    c.rng.float = () => 0.5;
    st.critDmg = 1.65;
    st.critRate = 0;
    const setAmp = (on) => {
      c.statusSystem.clearUnitStatuses(h.id);
      if (on) {
        c.statusSystem.applyStatus(m.hero, 'dmg_amp_up', {
          sourceUnitId: m.hero.id, casterStats: st, targetStats: st, guaranteed: true, duration: 3, skillName: '测试增伤',
        });
      }
    };
    const resetEnemy = () => {
      c.statusSystem.clearUnitStatuses(enemy.uid);
      enemy.hp = 50000; enemy.maxHp = 50000; enemy.alive = true;
      enemy.def = 0; enemy.magicDef = 0; enemy.dmgReduction = 0; enemy.shield = 0;
    };
    // 普攻
    const basic = (on) => {
      setAmp(on); resetEnemy();
      rt.gridRow = 3; rt.gridCol = 2; rt.hunterStacks = 0; rt.skillCooldowns = {};
      c.activeTurnActor = { side: 'hero', id: h.id };
      c._activeActorTurnStarted = true;
      c.awaitingPlayerAction = true;
      const before = enemy.hp;
      eng.performPlayerAction('__basic__', enemy.uid);
      return before - enemy.hp;
    };
    const b0 = basic(false), b1 = basic(true);
    check('P0-04 通用增伤对普攻只计一次 20%', Math.abs(b1 - b0 * 1.2) <= 2, `base=${b0}, amp=${b1}`);

    // 专属技能：sa_t1 走 dealAssassinHit
    const skill = (on) => {
      setAmp(on); resetEnemy();
      rt.gridRow = 3; rt.gridCol = 2; enemy.gridRow = 1; enemy.gridCol = 2; rt.hunterStacks = 0; rt.skillCooldowns = {};
      const before = enemy.hp;
      castAction('sa_t1', enemy);
      return before - enemy.hp;
    };
    const s0 = skill(false), s1 = skill(true);
    check('P0-04 通用增伤对专属技能只计一次 20%', Math.abs(s1 - s0 * 1.2) <= 2, `base=${s0}, amp=${s1}`);
    setAmp(false);
    c.rng.chance = origChance;
    c.rng.float = origFloat;
    void state;
  }

  // 5c. 分身流：影身伤害继承通用增伤 1.20，不重复乘算
  {
    const { c, state, h, m, rt, stats } = make('sa_clone_core', 50, true);
    const st = stats(m);
    const origChance = c.rng.chance;
    const origFloat = c.rng.float;
    c.rng.chance = () => false;
    c.rng.float = () => 0.5;
    st.critRate = 0;
    st.critDmg = 1.65;
    rt.instinctTurns = 0;
    const shadows = getOwnerShadows(c, h.id);
    check('P0-04 分身流拥有可攻击的影身', shadows.length > 0);
    const reset = () => {
      c.enemies.forEach((e) => {
        c.statusSystem.clearUnitStatuses(e.uid);
        e.hp = 50000; e.maxHp = 50000; e.alive = true;
        e.def = 0; e.magicDef = 0; e.dmgReduction = 0; e.shield = 0;
      });
    };
    const shadowDamage = (on) => {
      c.statusSystem.clearUnitStatuses(h.id);
      if (on) {
        c.statusSystem.applyStatus(m.hero, 'dmg_amp_up', {
          sourceUnitId: m.hero.id, casterStats: st, targetStats: st, guaranteed: true, duration: 3, skillName: '测试增伤',
        });
      }
      reset();
      const before = c.enemies.reduce((n, e) => n + e.hp, 0);
      onAssassinTurnEnd(c, state, m, rt);
      return before - c.enemies.reduce((n, e) => n + e.hp, 0);
    };
    const sh0 = shadowDamage(false), sh1 = shadowDamage(true);
    check('P0-04 通用增伤对影身只计一次 20%（不重复乘算）', sh0 > 0 && Math.abs(sh1 - sh0 * 1.2) <= 2, `base=${sh0}, amp=${sh1}`);
    c.rng.chance = origChance;
    c.rng.float = origFloat;
  }
}

import { assassinAuto } from '../src/systems/AssassinCombat.js';
// 05 真实预览、行动与 AI 使用同一命中集合
for (const [r, col, er, ec, endR, endC] of [
  [2,2,1,2,4,2], [0,2,1,2,0,2], [2,2,2,1,2,4], [0,0,1,1,0,0], [3,2,4,2,1,2],
]) {
  const {eng,c,state,h,m,members,rt,enemy,castAction} = make('sa_stealth_core');
  for (const a of members) if (a !== m) a.hero.alive = false;
  c.enemies = [enemy];
  Object.assign(rt, {gridRow:r,gridCol:col,hunterStacks:3});
  Object.assign(enemy, {gridRow:er,gridCol:ec});
  c.activeTurnActor = {side:'hero', id:h.id};
  const preview = eng.getSkillPreview('sa_t4', enemy.uid);
  check('05 预览命中相邻目标', preview.targets.length === 1 && preview.targets[0].id === enemy.uid);
  const before = enemy.hp;
  castAction('sa_t4');
  check('05 命中与撤步方向', enemy.hp < before && rt.gridRow === endR && rt.gridCol === endC);
}
{
  const {eng,c,state,h,m,rt,enemy,castAction} = make('sa_stealth_core');
  c.enemies = [enemy];
  enemy.gridRow=1;
  castAction('sa_t1');
  check('05 突进落到背后', rt.gridRow === 0);
  const before=enemy.hp;
  castAction('sa_t4');
  check('05 背后转向命中', enemy.hp < before);
  rt.hunterStacks=3; rt.skillCooldowns={}; enemy.gridRow=5;
  const sk=SKILLS_MAP.sa_t4;
  check('05 无目标不能空放', !canHeroCastSkill(c,state,m,sk).ok && !assassinAuto(c,state,m,[sk])?.skill);
  c.activeTurnActor={side:'hero',id:h.id}; c._activeActorTurnStarted=true; c.awaitingPlayerAction=true;
  check('05 保留猎手与冷却', !eng.performPlayerAction(sk.id,enemy.uid).ok && rt.hunterStacks===3 && !rt.skillCooldowns.sa_t4);
}

{
  const {c,m,members,rt,enemy,castAction}=make('sa_stealth_core');
  c.enemies=[enemy];
  Object.assign(c._ensureRuntime(members.find(a=>a!==m).hero.id),{gridRow:4,gridCol:2});
  castAction('sa_t4');
  check('05 撤步受阻不穿人', rt.gridRow===3 && enemy.hp<50000);
}

// 06 固定暴击、影标与目标，分开读取本体、实体和幻象的每段伤害。
{
  const {c,state,h,m,rt,enemy,castAction}=make('sa_clone_core');
  c.enemies=[enemy];
  c.rng.chance=()=>false; c.rng.float=()=>0.5;
  const clone=getOwnerShadows(c,h.id)[0], baseHp=clone.maxHp;
  castAction('sa_c3');
  function sample() {
    c.statusSystem.clearUnitStatuses(enemy.uid);
    c.statusSystem.applyStatus(enemy,'shadow_mark',{sourceUnitId:h.id,guaranteed:true,stacks:3,duration:4});
    c._turnActions=[];
    castAction('sa_c1');
    return c._turnActions.filter(a=>a.kind==='damage').map(a=>a.amount);
  }
  const base=sample();
  castAction('sa_c2');
  const boosted=sample();
  check('06 本体和两种影身只加成一次', base.length===3 && base.every((d,i)=>d>0 && Math.abs(boosted[i]-d*(i?1.3:1.15))<=2), JSON.stringify({base,boosted}));
  check('06 现有分身生命上限同步', clone.maxHp===Math.round(baseHp*1.3));
  castAction('sa_c2');
  check('06 刷新不叠加', clone.maxHp===Math.round(baseHp*1.3));
  castAction('sa_c3');
  check('06 新生幻象共享倍率', sample()[3]===boosted[2]);
  for(let i=0;i<2;i++){c.turnCount++;c.round++;c._beginHeroTurn(state,h.id);}
  check('06 到期还原', !rt.instinctTurns && clone.maxHp===baseHp && sample().every((d,i)=>d===base[i]));
  c.shadowUnits=[];rt.cloneRespawnTurns=3;
  castAction('sa_c2');
  check('06 提前复活的分身只加成一次', getOwnerShadows(c,h.id)[0].maxHp===Math.round(baseHp*1.3));
}

import { isEnemyStealthed } from '../src/systems/AssassinCombat.js';
import { resolveEnemyGridTargets } from '../src/systems/BattleGrid.js';
// 06 普攻、物理防御、魔法防御使用相同的本体加成，到期立即还原。
{
  const {c,state,h,m,rt,enemy,stats,castAction}=make('sa_clone_core');
  c.rng.chance=()=>false;
  c.rng.float=()=>0.5;
  enemy.atk=10;
  const sample=()=>{
    const atk=c._heroDealDamage(state,m,stats(m),enemy,{skillMultiplier:1},null).damage;
    const defenses=['physical','magic'].map(damageType=>
      c._enemyDealDamage(state,enemy,m,{skillMultiplier:1,damageType},null).breakdown.defenseStat);
    return [atk,...defenses];
  };
  const base=sample();
  castAction('sa_c2');
  const boost=sample();
  check('06 普攻和双防恰好提高15%',base.every((v,i)=>Math.abs(boost[i]-v*1.15)<=2),JSON.stringify({base,boost}));
  for(let i=0;i<2;i++){c.turnCount++;c.round++;c._beginHeroTurn(state,h.id);}
  check('06 普攻和双防还原',sample().every((v,i)=>v===base[i]) && !rt.instinctTurns);
}

// 07 烟雾阻止双方直指，仍接受范围伤害与已有 DoT。
{
  const {eng,c,state,h,m,members,rt,enemy,castAction}=make('sa_stealth_core');
  c.enemies=[enemy];
  c.selectTargetEnemy(enemy.uid);
  castAction('sa_t3');
  check('07 入烟清除锁定', isEnemyStealthed(c,enemy) && !c.selectedTargetEnemyUid && !c.selectTargetEnemy(enemy.uid));
  c.activeTurnActor={side:'hero',id:h.id};
  check('07 手动、AI、预览均排除烟内目标', !canHeroCastSkill(c,state,m,SKILLS_MAP.sa_t1,enemy.uid).ok &&
    !canHeroCastSkill(c,state,m,SKILLS_MAP.sa_t1).ok && !eng.getSkillPreview('sa_t1',enemy.uid).targets.length && !c._resolveHeroTarget(enemy.uid));
  c.awaitingPlayerAction=true;c._activeActorTurnStarted=true;
  check('07 手动普攻无法点中烟内敌人', !eng.performPlayerAction('__basic__',enemy.uid).ok && c.awaitingPlayerAction);
  check('07 敌方后排直指不可绕过烟雾', !resolveEnemyGridTargets(c,[m],enemy,{targetType:'back_row_single'}).targets.length);
  check('07 全体覆盖隐身英雄', resolveEnemyGridTargets(c,[m],enemy,{targetType:'all_enemies'}).targets.includes(m));
  const before=enemy.hp;
  enemy.dots=[{timer:1,dps:10,heroId:h.id}];enemy.hpRegen=0;enemy.activeSkills=[];
  c.activeTurnActor={side:'enemy',id:enemy.uid};c._executeCurrentActorTurnAuto(state,[m]);
  check('07 无目标正常过回合且 DoT 生效',enemy.hp===before-15);
  enemy.gridRow=1;
  check('07 出烟恢复点选', c.selectTargetEnemy(enemy.uid)===enemy.uid && canHeroCastSkill(c,state,m,SKILLS_MAP.sa_t1,enemy.uid).ok);
  enemy.gridRow=2;
  const hp=enemy.hp;
  castAction('sa_t4');
  check('07 范围仍命中',enemy.hp<hp);
  c._applyFinalHeroDamage(state,m,eng.stats.getHeroStats(h.id),999999,'test');
  check('07 施法者死亡烟雾清除',!c.smokeZones.length && !isEnemyStealthed(c,enemy));
}

// 11 逐段统计专属技能、分身与幻象
for (const core of ['sa_bleed_core','sa_clone_core']) {
  const {c,h,state,enemy,castAction}=make(core);
  c.enemies=[enemy];
  enemy.shield=13;
  const before=enemy.hp;
  if(core==='sa_clone_core') castAction('sa_c3');
  else castAction('sa_b1');
  const loss=before-enemy.hp;
  check('11 多段或影身各计一次',loss>0 && state.statsTracker.totalDamageDealt===loss+13 &&
    c.heroMeters[h.id].damage===loss+13 && state.statsTracker.totalShieldDamage===13);
}

// 720 场复测中的种子 12、21、24：影杀不得选取第四格的目标。
{
  const {c,state,h,m,rt,enemy}=make('sa_clone_core');
  Object.assign(rt,{gridRow:1,gridCol:0});
  Object.assign(enemy,{gridRow:0,gridCol:3});
  const near=c.enemies[1];
  c.enemies=[enemy];
  const sk=SKILLS_MAP.sa_c4;
  check('影杀无射程内目标保留冷却', !canHeroCastSkill(c,state,m,sk).ok && !assassinAuto(c,state,m,[sk])?.skill);
  Object.assign(near,{gridRow:1,gridCol:2});
  c.enemies.push(near);
  c.statusSystem.applyStatus(enemy,'shadow_mark',{duration:4,sourceUnitId:h.id,guaranteed:true,stacks:3});
  check('影杀不能优先选择远处满标敌人',!canHeroCastSkill(c,state,m,sk,enemy.uid).ok && assassinAuto(c,state,m,[sk]).targetEnemy===near);
}

// 多目标默认预览和托管命中应相同，不能由第一名侧面敌人改变整片方向。
{
  const {eng,c,state,h,m,rt,members,stats}=make('sa_stealth_core');
  c.enemies.forEach((e,i)=>Object.assign(e,{gridRow:[3,2,2][i],gridCol:[1,2,3][i]}));
  rt.hunterStacks=3;
  c.activeTurnActor={side:'hero',id:h.id};
  const preview=eng.getSkillPreview('sa_t4');
  const plan=assassinAuto(c,state,m,[SKILLS_MAP.sa_t4]);
  c._executeHeroAction(state,m,stats(m),members,{type:'skill',skill:plan.skill},plan.targetEnemy?.uid,plan.reason,true);
  check('05 默认预览与托管命中一致', preview.targets.length===3 && c.enemies.every(e=>e.hp<50000));
}

// 6. 三流派全自动实战回归（无 NaN、无卡死、战后零残留影子与烟雾）
for (const path of ASSASSIN_PATHS) {
  const { eng, c, state } = make(path.core, 50, false);
  eng.challengeNode(1);
  for (let i = 0; i < 180 && c.campaign.phase === 'battle'; i++) c.update(state, 1);
  check(`${path.name}全自动实战正常结束且无残留影子/烟雾`, state.roster.every((a) => Number.isFinite(a.hp)) && c.campaign.phase !== 'battle' && (c.shadowUnits?.length || 0) === 0 && (c.smokeZones?.length || 0) === 0);
}

check('暗影刺客 3 流派共 12 个专属主动技能', new Set(assassinActives).size === 12 && assassinCores.length === 3);
console.log(`Assassin checks passed (${checks})`);
