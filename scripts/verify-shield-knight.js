import assert from 'node:assert/strict';
import { GameEngine } from '../src/GameEngine.js';
import { knightCore, knightPassive, knightActives, knightCores, KNIGHT_PATHS, switchKnightPath } from '../src/data/knight.js';
import { SKILLS_MAP } from '../src/data/skills.js';
import { getEffectiveSkillForHero } from '../src/data/skillTrees.js';

let checks = 0;
function check(name, condition, detail = '') {
  assert.ok(condition, detail ? `${name} (${detail})` : name);
  checks++;
}

function make(core = 'sk_aegis_core', level = 50, start = true) {
  const eng = new GameEngine({ seed: 210, enablePersistence: false, campaign: true });
  eng.init();
  const state = eng.state;
  const c = eng.combat;
  const h = state.roster.find((a) => a.characterId === 'shield_knight');
  h.level = level;
  switchKnightPath(h, core);
  eng.party.onHeroLevelUp(h);
  for (const a of state.roster) if (a !== h) a.level = 40;
  eng.stats.recalculateAll(state);
  if (!start) return { eng, state, h, c };
  eng.challengeNode(1);
  const members = eng.party.getActiveMembers(state);
  const m = members.find((a) => a.hero.id === h.id);
  const allies = members.filter((a) => a !== m);
  const stats = (a) => eng.stats.getHeroStats(a.hero.id);
  const runtime = (a) => c._ensureRuntime(a.hero.id);
  for (const a of members) a.hero.hp = stats(a).maxHp;
  const rt = runtime(m);
  const enemy = c.enemies[0];
  rt.gridRow = 2;
  rt.gridCol = 2;
  c.enemies.forEach((e, i) => {
    Object.assign(e, {
      hp: 99999,
      maxHp: 99999,
      atk: 800,
      def: 0,
      magicDef: 0,
      critRate: 0,
      gridRow: 1,
      gridCol: Math.min(4, 1 + i),
    });
  });
  c.enemies[0].gridRow = 1;
  c.enemies[0].gridCol = 2;

  function cast(id, target = null, targetEnemy = enemy) {
    if (!h.equippedActiveIds.includes(id)) h.equippedActiveIds[0] = id;
    rt.skillCooldowns[id] = 0;
    const s = getEffectiveSkillForHero(h, SKILLS_MAP[id]);
    const result = c._tryCastHeroSkill(state, m, stats(m), { ...s, allyId: target?.hero.id }, members, targetEnemy?.uid || null);
    check(`${id} 施法成功`, result.ok, result.reason || '');
    return result;
  }
  const hit = (a = m, e = enemy) => c._enemyDealDamage(state, e, a, { skillMultiplier: 1 }, null);
  return { eng, state, h, c, m, members, allies, stats, runtime, rt, enemy, cast, hit };
}

// 1. 三流派 Lv.1 自由切换 & 旧档迁移
{
  const { eng, h } = make('sk_aegis_core', 1, false);
  check('Lv.1 即解锁全部 12 骑士主动技', eng.party.getUnlockedActiveSkillIds(h).length === 12);
  check('圣盾流默认装配被动+核心+4技', knightPassive(h) === 'sk_aegis_passive' && knightCore(h) === 'sk_aegis_core' && h.equippedActiveIds.join() === 'sk_s1,sk_s2,sk_s3,sk_s4');
  check('Lv.1 可一键切换铁壁流', eng.equipKnightSkill(h.id, 'sk_iron_core', 0).ok && knightCore(h) === 'sk_iron_core' && knightPassive(h) === 'sk_iron_passive' && h.equippedActiveIds.join() === 'sk_i1,sk_i2,sk_i3,sk_i4');
  check('Lv.1 可一键切换守护流', eng.equipKnightSkill(h.id, 'sk_guard_core', 0).ok && knightCore(h) === 'sk_guard_core' && knightPassive(h) === 'sk_guard_passive' && h.equippedActiveIds.join() === 'sk_g1,sk_g2,sk_g3,sk_g4');

  // 旧档迁移：sk_light -> sk_aegis_core, sk_iron -> sk_iron_core, sk_oath -> sk_guard_core
  for (const [oldCore, expected] of [['sk_light', 'sk_aegis_core'], ['sk_iron', 'sk_iron_core'], ['sk_oath', 'sk_guard_core']]) {
    h.knightVersion = 1;
    h.knightCore = oldCore;
    h.equippedActiveIds = ['sk_a1', 'sk_a2'];
    eng.party._sanitizeAndAutoFillEquippedSkills(h);
    check(`旧核心 ${oldCore} 迁移为 ${expected}`, knightCore(h) === expected && h.equippedActiveIds.length === 4);
  }
}

// 2. 圣盾流（sk_aegis_core）：每 3 回合护盾（<30%翻倍）+ 破盾/引爆全技能 CD-1（每回合最多 1 次）+ 4 技能
{
  const { eng, state, h, c, m, allies, stats, runtime, rt, enemy, cast } = make('sk_aegis_core', 50, true);
  check('战斗中锁定切换流派核心', !eng.equipKnightSkill(h.id, 'sk_iron_core', 0).ok);

  // 被动：每 3 回合获得 10% maxHp 护盾；HP < 30% 时翻倍（20% maxHp）
  const maxHp = stats(m).maxHp;
  const spMul = 1 + (stats(m).shieldPower || 0);
  rt.shield = 0; rt.knightLayers = [];
  rt.aegisTurnCount = 0;
  c._beginHeroTurn(state, h.id); // turn 1
  c._beginHeroTurn(state, h.id); // turn 2
  check('前 2 回合尚未触发每 3 回合被动护盾', (rt.shield || 0) === 0);
  c._beginHeroTurn(state, h.id); // turn 3 -> 10%
  const normalShield = rt.shield;
  check('第 3 回合触发圣盾庇佑 10% 最大生命护盾', Math.abs(normalShield - Math.round(maxHp * 0.10 * spMul)) <= 2, `got=${normalShield}`);

  rt.shield = 0; rt.knightLayers = [];
  c._beginHeroTurn(state, h.id); // 4
  c._beginHeroTurn(state, h.id); // 5
  h.hp = Math.floor(maxHp * 0.15); // 触发前确保严格 < 30%（避免回血抬过阈值）
  c._beginHeroTurn(state, h.id); // 6 -> 20%
  check('生命低于 30% 时圣盾庇佑护盾量翻倍为 20%', Math.abs(rt.shield - Math.round(maxHp * 0.20 * spMul)) <= 2, `got=${rt.shield}, expected=${Math.round(maxHp * 0.20 * spMul)}`);
  h.hp = maxHp;

  // 技能一：盾牌猛击（5% maxHp + 140% DEF 伤害，50% 转护盾）
  rt.shield = 0; rt.knightLayers = [];
  const eHpBefore = enemy.hp;
  cast('sk_s1');
  const dealt = eHpBefore - enemy.hp;
  check('盾牌猛击造成伤害并将 50% 转化为护盾', dealt > 0 && Math.abs(rt.shield - Math.round(dealt * 0.5 * spMul)) <= 3, `dealt=${dealt}, sh=${rt.shield}`);

  // 技能二：圣盾守护（20% 骑士最大生命护盾 + 驱散全部异常）
  const ally = allies[0];
  runtime(ally).shield = 0; runtime(ally).knightLayers = [];
  c.statusSystem.applyStatus(ally.hero, 'def_down', { guaranteed: true, sourceUnitId: enemy.uid });
  c.statusSystem.applyStatus(ally.hero, 'burn', { guaranteed: true, sourceUnitId: enemy.uid });
  cast('sk_s2', ally);
  check('圣盾守护给予 20% 最大生命护盾并驱散全部异常', Math.abs(runtime(ally).shield - Math.round(maxHp * 0.20 * spMul)) <= 2 && !c.statusSystem.hasStatus(ally.hero.id, 'def_down') && !c.statusSystem.hasStatus(ally.hero.id, 'burn'));

  // 技能三：圣光爆破（经由完整 performPlayerAction 管线引爆护盾，对十字敌人造成 220% 护盾值法伤 + 核心全技能 CD -1）
  rt.shield = 1000;
  rt.skillCooldowns = { sk_s1: 2, sk_s2: 4, sk_s4: 3, sk_s3: 0 };
  c.round = 10;
  rt.aegisCdrRound = -1;
  c.activeTurnActor = { side: 'hero', id: h.id };
  c._activeActorTurnStarted = true;
  c.awaitingPlayerAction = true;
  const e0Hp = enemy.hp;
  const detRes = eng.performPlayerAction('sk_s3', null, m.hero.id);
  check('圣光爆破通过真实行动管线释放成功', detRes.ok, detRes.reason || '');
  check('圣光爆破清空护盾并对十字范围敌人造成约 220% 法伤', rt.shield === 0 && (e0Hp - enemy.hp) >= 2000, `dmg=${e0Hp - enemy.hp}`);
  check('圣光爆破触发圣盾共振：全技能 CD 减少 1 回合', rt.skillCooldowns.sk_s1 === 1 && rt.skillCooldowns.sk_s2 === 3 && rt.skillCooldowns.sk_s3 === 3 && rt.skillCooldowns.sk_s4 === 2, JSON.stringify(rt.skillCooldowns));

  // 核心每回合最多触发 1 次校验：同回合内再破盾不二次减 CD
  c.round = rt.aegisCdrRound;
  c._applyHeroShieldValue(m, m, 200, 3, '测试盾');
  c._applyFinalHeroDamage(state, m, stats(m), 250, '破盾测试');
  check('圣盾共振每回合最多触发 1 次（同回合破盾不重复减 CD）', rt.skillCooldowns.sk_s2 === 3, `sk_s2=${rt.skillCooldowns.sk_s2}, round=${c.round}, cdrRound=${rt.aegisCdrRound}`);

  // 下一回合破盾触发减 CD
  c.round = rt.aegisCdrRound + 1;
  c._applyHeroShieldValue(m, m, 200, 3, '测试盾2');
  c._applyFinalHeroDamage(state, m, stats(m), 250, '破盾测试2');
  check('新回合自身施加的护盾被击破触发全技能 CD -1', rt.skillCooldowns.sk_s2 === 2, `sk_s2=${rt.skillCooldowns.sk_s2}`);

  // 技能四：充能气场（立刻获 10% 护盾 + 连续 3 回合对周围一圈 3×3 敌人造成 5% 最大生命法伤）
  rt.shield = 0; rt.knightLayers = [];
  cast('sk_s4');
  check('充能气场立刻获得 10% 护盾并开启 3 回合气场', Math.abs(rt.shield - Math.round(maxHp * 0.10 * spMul)) <= 2 && rt.chargeAuraTurns === 3);
  let auraHits = 0;
  for (let t = 0; t < 3; t++) {
    const before = enemy.hp;
    c._beginHeroTurn(state, h.id);
    if (enemy.hp < before) auraHits++;
  }
  check('充能气场连续 3 回合对周围敌人造成 5% 最大生命法伤', auraHits === 3 && rt.chargeAuraTurns === 0, `hits=${auraHits}`);
}

// 3. 铁壁流（sk_iron_core）：每 2 技能强化 + 防守反击（220%减伤前法伤/强化+50%+眩晕/核心其他CD-1）+ 举盾 + 强制嘲讽 + 着装冲击
{
  const { state, h, c, m, allies, stats, rt, enemy, cast, hit } = make('sk_iron_core', 50, true);

  // 技能一（常规）：防守反击守备 1 回合，受击免疫伤害 + 反击 220% 减伤前法伤 + 失衡 + 其他技能 CD-1
  rt.skillCooldowns = { sk_i2: 4, sk_i3: 3, sk_i4: 2 };
  cast('sk_i1'); // skill count = 1
  const hpBefore = h.hp;
  const eHpBefore = enemy.hp;
  const resHit = hit(m, enemy);
  check('防守反击免疫本次敌方伤害并反击敌人', resHit.blocked && h.hp === hpBefore && enemy.hp < eHpBefore);
  check('常规防守反击施加失衡 2 回合', c.statusSystem.hasStatus(enemy.uid, 'imbalance'));
  check('铁壁核心：触发防守反击后其他技能 CD 减少 1 回合', rt.skillCooldowns.sk_i2 === 3 && rt.skillCooldowns.sk_i3 === 2 && rt.skillCooldowns.sk_i4 === 1, JSON.stringify(rt.skillCooldowns));

  // 守备仅 1 回合：未受击时在下回合开始自动过期
  cast('sk_i1'); // skill count = 2 -> ironEmpowered = true!
  check('释放第 2 个技能后下一次获得【强化】', rt.ironEmpowered === true);
  c._beginHeroTurn(state, h.id);
  check('防守反击守备严格持续 1 回合（下回合开始过期）', rt.guardCounter === null);

  // 强化防守反击：伤害 +50% 且直接眩晕
  c.statusSystem.clearUnitStatuses(enemy.uid);
  const eHp2 = enemy.hp;
  cast('sk_i1'); // consumes ironEmpowered!
  hit(m, enemy);
  const empCounterDmg = eHp2 - enemy.hp;
  check('强化防守反击直接使目标眩晕且伤害更高', c.statusSystem.hasStatus(enemy.uid, 'stun') && empCounterDmg > (eHpBefore - eHp2), `emp=${empCounterDmg}, base=${eHpBefore - eHp2}`);

  // 技能二：举盾（身前正面屏障 -30% 持续 2 回合；强化：攻击者陷入失衡）
  rt.ironEmpowered = true;
  cast('sk_i2');
  c.statusSystem.clearUnitStatuses(enemy.uid);
  const ally = allies[0];
  ally.hero.hp = stats(ally).maxHp;
  const normalHit = hit(ally, enemy);
  check('强化举盾屏障生效且攻击屏障者陷入失衡', normalHit.damage > 0 && c.statusSystem.hasStatus(enemy.uid, 'imbalance'));

  // 技能三：强制嘲讽（嘲讽 2 回合 + 自身防御 +50% 3 回合；强化且目标已失衡 → 进阶眩晕）
  rt.ironEmpowered = true;
  cast('sk_i3');
  check('强制嘲讽施加嘲讽并提升自身防御 +50%', c.statusSystem.hasStatus(enemy.uid, 'taunt') && c.statusSystem.hasStatus(h.id, 'def_up'));
  check('强化强制嘲讽对已失衡目标进阶为眩晕', c.statusSystem.hasStatus(enemy.uid, 'stun'));

  // 技能四：着装冲击（全体 100% 防御伤害 + 失衡；强化：+50% 伤害 + 全体眩晕）
  c.enemies.forEach((e) => c.statusSystem.clearUnitStatuses(e.uid));
  rt.ironEmpowered = false;
  const allHp1 = c.enemies.map((e) => e.hp);
  cast('sk_i4');
  check('常规着装冲击伤害全体敌人并施加失衡', c.enemies.every((e, i) => e.hp < allHp1[i] && c.statusSystem.hasStatus(e.uid, 'imbalance')));

  c.enemies.forEach((e) => c.statusSystem.clearUnitStatuses(e.uid));
  rt.ironEmpowered = true;
  cast('sk_i4');
  check('强化着装冲击使全体非 Boss 敌人直接眩晕', c.enemies.every((e) => c.statusSystem.hasStatus(e.uid, 'stun')));
}

// 4. 守护流（sk_guard_core）：50% 双抗转法伤 + 战意(上限7层每3回合衰减1层) + 4 技能
{
  const { eng, state, h, c, m, allies, stats, rt, enemy, cast, hit } = make('sk_guard_core', 50, true);
  const st = stats(m);
  // 被动：50% 双抗转法伤
  const expectedBonus = Math.round((st.def + st.magicDef) * 0.50);
  check('守护流被动将 50% 双抗转化进法术攻击', st.magicAtk >= expectedBonus && st.damageType === 'magic', `magicAtk=${st.magicAtk}, bonus=${expectedBonus}`);

  // 技能一：圣光冲击（身前 1×3 格 120% 法伤 + 1 层战意）
  rt.gridRow = 2;
  rt.gridCol = 2;
  c.enemies[0].gridRow = 1; c.enemies[0].gridCol = 1;
  c.enemies[1].gridRow = 1; c.enemies[1].gridCol = 2;
  const e0b = c.enemies[0].hp;
  const e1b = c.enemies[1].hp;
  cast('sk_g1');
  check('圣光冲击命中正前方 1×3 格敌人并获得 1 层战意', c.enemies[0].hp < e0b && c.enemies[1].hp < e1b && rt.warIntent === 1);

  // 技能三：挺身而出（自身 30% 免伤 2 回合 + 无限代受队友伤害最高 50% maxHp，每次承伤 +1 战意）
  const ally = allies[0];
  ally.hero.hp = stats(ally).maxHp;
  cast('sk_g3', ally);
  check('挺身而出赋予自身 30% 减伤并建立无限代受链接', c.statusSystem.hasStatus(h.id, 'dmg_reduction_up') && rt.guardLink?.allyId === ally.hero.id);
  const allyHpBefore = ally.hero.hp;
  const knightHpBefore = h.hp;
  hit(ally, enemy);
  check('队友受击由圣盾骑士代受并叠加 1 层战意', ally.hero.hp === allyHpBefore && h.hp < knightHpBefore && rt.warIntent === 2);

  // 战意上限 7 层 & 虚弱光环（基础 35% + 每层战意 2% = 49%）
  rt.warIntent = 7;
  c.statusSystem.clearUnitStatuses(c.enemies[0].uid);
  cast('sk_g2');
  const wk = c.statusSystem.getStatus(c.enemies[0].uid, 'weakness');
  const mods = c.statusSystem.getEffectiveModifiers(c.enemies[0].uid);
  check('虚弱光环在 7 层战意下施加 49% 虚弱效果', Boolean(wk) && Math.abs((mods.dmgDealtDownPct || 0) - 0.49) < 0.01, `pct=${mods.dmgDealtDownPct}`);

  // 战意每 3 回合衰减 1 层
  rt.warIntentDecayCount = 0;
  c._beginHeroTurn(state, h.id); // 1
  c._beginHeroTurn(state, h.id); // 2
  check('战意前 2 回合不衰减', rt.warIntent === 7);
  c._beginHeroTurn(state, h.id); // 3 -> 6
  check('战意第 3 回合衰减 1 层至 6 层', rt.warIntent === 6);

  // 技能四：生命共享（与生命最低友军均分生命百分比 + 恢复双方 70% 法伤生命）
  h.hp = stats(m).maxHp; // 100%
  ally.hero.hp = Math.round(stats(ally).maxHp * 0.20); // 20%
  for (const o of allies) if (o !== ally) o.hero.hp = stats(o).maxHp;
  cast('sk_g4');
  const allyRatio = ally.hero.hp / stats(ally).maxHp;
  const knightRatio = h.hp / stats(m).maxHp;
  check('生命共享均分双方生命比例并额外恢复 70% 法伤生命', allyRatio > 0.60 && knightRatio > 0.60, `ally=${(allyRatio * 100).toFixed(1)}%, knight=${(knightRatio * 100).toFixed(1)}%`);
}

// 5. P0-01：骑士公式伤害击杀后必须立即死亡、退场、只结算一次
{
  const killSetup = (enemy, row, col, hp = 1) => {
    Object.assign(enemy, { gridRow: row, gridCol: col, hp, maxHp: Math.max(enemy.maxHp || 1, 99999), def: 0, magicDef: 0, dmgReduction: 0, shield: 0, alive: true });
  };

  // 盾牌猛击：单杀
  {
    const { c, state, h, m, members, enemy, cast, hit } = make('sk_aegis_core', 50, true);
    killSetup(enemy, 1, 2, 1);
    c.enemies.forEach((e, i) => { if (e !== enemy && i < 3) killSetup(e, 3, i, 99999); });
    const beforeAlive = c.enemies.filter((e) => e.alive).length;
    cast('sk_s1');
    check('P0-01 盾牌猛击击杀：敌人立即死亡', enemy.hp === 0 && enemy.alive === false);
    check('P0-01 盾牌猛击击杀：退出存活队列且进入待结算一次', c.enemies.filter((e) => e.alive).length === beforeAlive - 1 && c.campaign.pending.includes(enemy));
    check('P0-01 盾牌猛击击杀：死亡敌人立即退出行动队列', c._isActorAlive(state, { side: 'enemy', id: enemy.uid }, members) === false);
    check('P0-01 盾牌猛击击杀：不会再次获得状态', !c.statusSystem.hasStatus(enemy.uid, 'imbalance'));
    // 死亡敌人即使被安排为当前行动者也不能回血或出手
    const hpBefore = h.hp;
    c.activeTurnActor = { side: 'enemy', id: enemy.uid };
    c._activeActorTurnStarted = false;
    c._executeCurrentActorTurnAuto(state, members);
    check('P0-01 死亡敌人不能回血或出手', enemy.hp === 0 && enemy.alive === false && h.hp === hpBefore);
    void hit;
  }

  // 着装冲击：群体击杀 + 最后一个敌人死亡后正常清场
  {
    const { c, state, h, m, cast } = make('sk_iron_core', 50, true);
    const n = c.enemies.length;
    c.enemies.forEach((e, i) => killSetup(e, 1, i, 1));
    const rewardCalls = [];
    const origReward = c._rewardKill.bind(c);
    c._rewardKill = (st, e) => { rewardCalls.push(e.uid); return origReward(st, e); };
    cast('sk_i4');
    check('P0-01 着装冲击群杀：全部敌人立即死亡', c.enemies.every((e) => !e.alive && e.hp === 0));
    check('P0-01 着装冲击群杀：每个敌人只进入待结算一次', c.campaign.pending.length === n && new Set(c.campaign.pending.map((e) => e.uid)).size === n);
    const cleared = c._checkWaveCleared(state);
    check('P0-01 最后一名敌人死亡后正常清场', cleared && c.campaign.outcome === 'victory' && c.enemies.every((e) => !e.alive));
    check('P0-01 每个敌人只结算一次奖励', rewardCalls.length === n && new Set(rewardCalls).size === n && c.campaign.kills === n);
  }

  // 圣光冲击：前排 1×3 群杀
  {
    const { c, cast } = make('sk_guard_core', 50, true);
    const n = c.enemies.length;
    c.enemies.forEach((e, i) => killSetup(e, 1, Math.min(3, 1 + i), 1));
    cast('sk_g1');
    check('P0-01 圣光冲击击杀：命中敌人立即死亡', c.enemies.filter((e) => e.gridRow === 1).every((e) => !e.alive && e.hp === 0));
    check('P0-01 圣光冲击击杀：进入待结算', c.campaign.pending.length === n);
  }

  // 反击：来伤击杀低血敌人
  {
    const { c, cast, hit, enemy } = make('sk_iron_core', 50, true);
    killSetup(enemy, 1, 2, 1);
    c.enemies.forEach((e, i) => { if (e !== enemy && i < 3) killSetup(e, 3, i, 99999); });
    cast('sk_i1');
    const counterHit = hit();
    check('P0-01 反击击杀：敌人生命归零即死亡', counterHit?.blocked === true && enemy.hp === 0 && enemy.alive === false);
    check('P0-01 反击击杀：进入待结算', c.campaign.pending.includes(enemy));
  }

  // 反击：最后一名敌人在其自己回合被反击击杀，仍要正常清场
  {
    const { eng, c, state, h, rt, enemy, cast } = make('sk_iron_core', 50, true);
    c.enemies.forEach((e) => { if (e !== enemy) { e.alive = false; e.hp = 0; } });
    killSetup(enemy, 1, 2, 1);
    enemy.atk = 800; enemy.activeSkills = []; enemy.skillCooldowns = {}; enemy.critRate = 0;
    rt.gridRow = 2; rt.gridCol = 2; rt.skillCooldowns = {};
    h.equippedActiveIds = ['sk_i1', ...h.equippedActiveIds.filter((id) => id !== 'sk_i1')];
    cast('sk_i1');
    c.activeTurnActor = { side: 'enemy', id: enemy.uid };
    c._activeActorTurnStarted = false;
    c.awaitingPlayerAction = false;
    c.turnStepTimer = 0;
    for (let i = 0; i < 4 && c.campaign.phase === 'battle'; i++) c.update(state, 1);
    check('P0-01 反击击杀最后敌人：正常清场', enemy.alive === false && c.campaign.phase !== 'battle' && c.campaign.outcome === 'victory', `phase=${c.campaign.phase}, outcome=${c.campaign.outcome}`);
  }

  // 充能气场：回合开始气场击杀
  {
    const { c, state, h, cast, enemy } = make('sk_aegis_core', 50, true);
    killSetup(enemy, 1, 2, 1);
    c.enemies.forEach((e, i) => { if (e !== enemy && i < 3) killSetup(e, 2, 1, 99999); });
    cast('sk_s4');
    c._beginHeroTurn(state, h.id);
    check('P0-01 充能气场击杀：气场伤害使敌人立即死亡', enemy.hp === 0 && enemy.alive === false);
    check('P0-01 充能气场击杀：进入待结算', c.campaign.pending.includes(enemy));
  }

  // 充能气场：最后一名敌人在我方回合开始被气场击杀，手动模式也必须正常清场
  {
    const { eng, c, state, h, rt, enemy } = make('sk_aegis_core', 50, true);
    c.enemies.forEach((e) => { if (e !== enemy) { e.alive = false; e.hp = 0; } });
    killSetup(enemy, 1, 2, 1);
    rt.gridRow = 2; rt.gridCol = 2; rt.chargeAuraTurns = 3; rt.chargeAuraRatio = 0.05; rt.skillCooldowns = {};
    eng.setBattleMode('manual');
    c.activeTurnActor = { side: 'hero', id: h.id };
    c._activeActorTurnStarted = false;
    c.awaitingPlayerAction = false;
    c.turnStepTimer = 0;
    for (let i = 0; i < 4 && c.campaign.phase === 'battle'; i++) c.update(state, 1);
    check('P0-01 气场击杀最后敌人：正常清场', enemy.alive === false && c.campaign.phase !== 'battle' && c.campaign.outcome === 'victory', `phase=${c.campaign.phase}, outcome=${c.campaign.outcome}, awaiting=${c.awaitingPlayerAction}`);
  }

  // 圣光爆破：护盾引爆十字群杀
  {
    const { c, state, h, m, rt, cast } = make('sk_aegis_core', 50, true);
    const n = c.enemies.length;
    const cross = [[1, 2], [3, 2], [2, 1], [2, 3]];
    c.enemies.forEach((e, i) => killSetup(e, cross[i % cross.length][0], cross[i % cross.length][1], 1));
    rt.shield = 1000;
    rt.knightLayers = [];
    cast('sk_s3', m);
    check('P0-01 圣光爆破群杀：十字内敌人立即死亡', c.enemies.every((e) => !e.alive && e.hp === 0));
    check('P0-01 圣光爆破群杀：护盾引爆清空并进入待结算', rt.shield === 0 && c.campaign.pending.length === n);
    const cleared = c._checkWaveCleared(state);
    check('P0-01 圣光爆破群杀：清场正常结算', cleared && c.campaign.outcome === 'victory' && c.campaign.kills === n);
  }
}

// 08 精确嘲讽不应覆盖其他敌人的选人策略
import { resolveEnemyGridTargets } from '../src/systems/BattleGrid.js';
for (const end of ['expire','dispel','death']) {
  const {c,h,m,allies,members,enemy,cast,rt}=make('sk_iron_core');
  const other=allies[0];
  c.rng.weightedPick = items => items.find(x=>x.item===other) || items.at(-1);
  const pick=e=>c._pickHeroTarget(members,false,c.statusSystem.getEffectiveModifiers(e.uid).tauntSourceId);
  cast('sk_i3');
  check('08 仅 A 受控', c.enemies.length===3 && pick(enemy)===m && c.enemies.slice(1).every(e=>pick(e)===other) && !rt.tauntTimer);
  const back=resolveEnemyGridTargets(c,members,enemy,{targetType:'back_row_single'},h.id);
  check('08 嘲讽优先于切后排',back.targets[0]===m);
  if(end==='expire') for(let i=0;i<2;i++) c.statusSystem.processTurnEnd(enemy);
  if(end==='dispel') c.statusSystem.dispelStatuses(enemy,{harmfulOnly:true});
  if(end==='death') h.alive=false;
  check('08 解除后恢复策略 '+end,pick(enemy)===other);
}

// 09 预览和落点共用选择器，两个中心满时留在原地。
for (const [start,blocked,expected] of [[5,[],3],[0,[],2],[5,[3],2],[5,[2,3],5],[2,[],2]]) {
  const {eng,c,h,m,members,rt,cast}=make('sk_iron_core');
  members.filter(a=>a!==m).forEach((a,i)=>Object.assign(c._ensureRuntime(a.hero.id),{gridRow:i,gridCol:0}));
  Object.assign(rt,{gridRow:start,gridCol:2});
  c.enemies.forEach((e,i)=>Object.assign(e,{gridRow:blocked[i]??i,gridCol:blocked[i]?2:4}));
  cast('sk_i2');
  c.activeTurnActor={side:'hero',id:h.id};
  const preview=eng.getSkillPreview('sk_i4');
  check('09 预览落点',preview.displacement?.displaced?.to.row===expected && rt.gridRow===start);
  const old=c.enemies.map(e=>e.hp);
  cast('sk_i4');
  check('09 落点和正面屏障',rt.gridRow===expected && rt.gridCol===2 && rt.frontBarrier.row===expected-1 && rt.frontBarrier.col===2);
  check('09 全场伤害',c.enemies.every((e,i)=>e.hp<old[i]));
  if(start!==expected) check('09 动画事件',c.gridEvents.some(e=>e.kind==='charge' && e.moved[0].to.row===expected));
}

// 10 侧后方目标需要先后退一格，直线接近反而会空挥。
{
  const {c,state,h,m,members,rt,enemy,stats,allies}=make('sk_guard_core');
  c.enemies=[enemy];
  allies.forEach((a,i)=>Object.assign(c._ensureRuntime(a.hero.id),{gridRow:i,gridCol:0}));
  Object.assign(enemy,{gridRow:2,gridCol:3});
  rt.moveUsed=false;
  const choose=()=>c.selectAutoAction(state,m,stats(m),members);
  c._autoMoveHero(state,m,stats(m),members,rt);
  const plan=choose();
  check('10 先移动再冲击',rt.gridRow===3 && rt.gridCol===2 && plan.skill?.id==='sk_g1');
  c._executeHeroAction(state,m,stats(m),members,plan,null,plan.reason,true);
  check('10 自动出招命中',enemy.hp<99999);
  enemy.gridRow=0; rt.skillCooldowns={};
  check('10 无法命中先保护',choose().skill?.id==='sk_g3');
  allies[0].hero.hp=1;
  check('10 紧急治疗',choose().skill?.id==='sk_g4');
  allies[0].hero.hp=stats(allies[0]).maxHp;
  rt.skillCooldowns={sk_g3:3,sk_g4:2};
  check('10 明确标记主动蓄势',choose().skill?.id==='sk_g1' && choose().reason.includes('蓄势'));
  rt.warIntent=7;
  check('10 战意满不空挥',choose().type==='basic');
}

// 11 有效输出 = 扣血 + 削盾，溢出单列。
for (const id of ['basic','sk_s1','sk_i1','sk_s4','dot']) {
  const {c,state,h,m,members,enemy,stats,cast,hit}=make(id==='sk_i1'?'sk_iron_core':'sk_aegis_core');
  c.enemies=[enemy];
  enemy.shield=10;
  const before=enemy.hp;
  if(id==='basic') c._heroDealDamage(state,m,stats(m),enemy,{skillMultiplier:1},null);
  else if(id==='dot'){
    c.statusSystem.applyStatus(enemy,'burn',{guaranteed:true,sourceUnitId:h.id,casterStats:stats(m),targetStats:enemy,duration:3});
    enemy.hpRegen=0;enemy.activeSkills=[];enemy.lifesteal=0;
    c.activeTurnActor={side:'enemy',id:enemy.uid};c._executeCurrentActorTurnAuto(state,members);
  } else {
    cast(id);
    if(id==='sk_i1') hit();
    if(id==='sk_s4') c._beginHeroTurn(state,h.id);
  }
  const t=state.statsTracker, meter=c.heroMeters[h.id], loss=before-enemy.hp;
  check('11 '+id+' 单次记账',loss>0 && t.totalDamageDealt===loss+10 && t.totalHpDamage===loss &&
    t.totalShieldDamage===10 && meter.damage===loss+10 && meter.shieldDamage===10 && !t.totalOverkill,JSON.stringify({loss,t,meter}));
}
{
  const {c,state,h,m,enemy,stats}=make();
  enemy.hp=7;enemy.shield=5;
  c._heroDealDamage(state,m,stats(m),enemy,{fixedDamage:100},null);
  const t=state.statsTracker;
  check('11 溢出不累计为有效伤害', t.totalDamageDealt===12 && t.totalHpDamage===7 && t.totalShieldDamage===5 &&
    t.totalOverkill===88 && c.heroMeters[h.id].overkill===88);
}

// 6. P0-02：三流派自动实战（必须使用真实 core 与四个专属技能，分别记录结果）
const autoResults = [];
for (const path of KNIGHT_PATHS) {
  const { eng, c, state, h } = make(path.core, 50, false);
  check(`${path.name}：使用真实核心 ${path.core}`, knightCore(h) === path.core);
  check(`${path.name}：装配四个专属主动技能`, h.equippedActiveIds.length === 4 && path.skills.every((id) => h.equippedActiveIds.includes(id)), h.equippedActiveIds.join());
  eng.challengeNode(1);
  check(`${path.name}：进战后核心与四技能保持不变`, knightCore(h) === path.core && path.skills.every((id) => h.equippedActiveIds.includes(id)) && h.equippedActiveIds.length === 4);
  for (let i = 0; i < 180 && c.campaign.phase === 'battle'; i++) c.update(state, 1);
  check(`${path.name}：自动战斗正常结束且结果已记录`, c.campaign.phase !== 'battle' && ['victory', 'defeat', 'timeout'].includes(c.campaign.outcome), `phase=${c.campaign.phase}, outcome=${c.campaign.outcome}`);
  check(`${path.name}：战斗后全部角色生命有限`, state.roster.every((a) => Number.isFinite(a.hp)));
  autoResults.push({ path: path.name, core: knightCore(h), skills: h.equippedActiveIds.join(), outcome: c.campaign.outcome });
}
check('P0-02 三条流派各运行一次', autoResults.length === 3 && new Set(autoResults.map((r) => r.core)).size === 3 && autoResults.map((r) => r.core).join() === KNIGHT_PATHS.map((p) => p.core).join());
check('P0-02 自动结果分别记录胜利/失败/超时', autoResults.every((r) => ['victory', 'defeat', 'timeout'].includes(r.outcome)), JSON.stringify(autoResults));
console.log('P0-02 三流派自动结果:', JSON.stringify(autoResults));

import { ENEMY_SKILLS_MAP } from '../src/data/enemyClasses.js';
import { DAMAGE_SCALE, calcMitigation } from '../src/data/formulas.js';

for (const id of ['enemy_shield_bash', 'enemy_void_bolt']) {
  const { c, state, m, enemy, cast } = make('sk_iron_core');
  c.rng.chance = () => false;
  c.rng.float = () => 0.5;
  const skill = ENEMY_SKILLS_MAP[id];
  const magic = id === 'enemy_void_bolt';
  Object.assign(enemy, { atk: 800, magicAtk: 500, def: 600, magicDef: 0,
    damageType: magic ? 'magic' : 'physical', dmgReduction: 0, shield: 0 });
  cast('sk_i1');
  const before = enemy.hp;
  check(skill.name + ' 命中守备', c._tryCastEnemySkill(state, enemy, skill, [m]));
  const raw = magic ? 500 * 2.15 : 800 * 1.55 + 600 * 0.75;
  const expected = Math.round(raw * enemy.formation.dmgDealtMul * DAMAGE_SCALE * 2.2
    * (1 - calcMitigation(0, 1)) * enemy.formation.dmgTakenMul);
  check(skill.name + ' 减伤前反击', before - enemy.hp === expected, JSON.stringify({ expected, actual: before - enemy.hp }));
}

// 7. P0-03：骑士公式伤害必须应用目标减伤，并对齐 calcDamage 的防御/等级口径
{
  const { calcMitigation, DAMAGE_SCALE } = await import('../src/data/formulas.js');
  const { getKnightEffectiveMagicAtk } = await import('../src/systems/KnightCombat.js');
  const scale = (h, id) => 1 + 0.06 * ((h.skillLevels?.[id] || 1) - 1);
  const expectedKnightHit = (h, m, enemy, rawBase) => {
    const level = Math.min(Math.max(1, enemy.level || 1), Math.max(1, h.level || 1));
    const mit = calcMitigation(0, level);
    const taken = (enemy.formation?.dmgTakenMul || 1) * (1 + 0);
    return Math.max(1, Math.round(rawBase * (1 - mit) * taken));
  };
  // 固定暴击关闭、浮动不参与骑士公式；只切换目标额外减伤 0 -> 50%
  {
    const { c, h, m, enemy, cast, stats, rt } = make('sk_aegis_core', 50, true);
    const origChance = c.rng.chance;
    c.rng.chance = () => false;
    enemy.def = 0; enemy.magicDef = 0; enemy.dmgReduction = 0; enemy.shield = 0; enemy.hp = 99999; enemy.maxHp = 99999;
    const before0 = enemy.hp;
    rt.shield = 0; rt.skillCooldowns = {};
    cast('sk_s1');
    const dmg0 = before0 - enemy.hp;
    rt.shield = 0; rt.skillCooldowns = {};
    enemy.hp = 99999; enemy.alive = true; enemy.dmgReduction = 0.5;
    const before50 = enemy.hp;
    cast('sk_s1');
    const dmg50 = before50 - enemy.hp;
    c.rng.chance = origChance;
    check('P0-03 盾牌猛击：目标额外减伤 0% 与 50% 的伤害约减半', dmg0 > 0 && Math.abs(dmg50 * 2 - dmg0) <= 3, `dmg0=${dmg0}, dmg50=${dmg50}`);
    check('P0-03 盾牌猛击：不再是两次相同的 1769', dmg50 < dmg0 && dmg50 > 0);

    // 生命 + 物理防御缩放来源；目标等级/防御非零时对齐 calcDamage 的 contentLevel 口径
    rt.shield = 0; rt.skillCooldowns = {}; enemy.hp = 99999; enemy.alive = true; enemy.dmgReduction = 0; enemy.def = 120; enemy.level = 1;
    const rawBase = (stats(m).maxHp * 0.05 + stats(m).def * 1.40) * scale(h, 'sk_s1');
    const expected = Math.max(1, Math.round(rawBase * (1 - calcMitigation(120, 1)) * (enemy.formation?.dmgTakenMul || 1)));
    const hpBefore = enemy.hp;
    cast('sk_s1');
    check('P0-03 盾牌猛击：按 maxHp 5% + def 140% 缩放且防御/等级口径一致', Math.abs((hpBefore - enemy.hp) - expected) <= 2, `got=${hpBefore - enemy.hp}, expected=${expected}`);
  }
  // 着装冲击：100% 防御来源
  {
    const { c, h, m, enemy, cast, stats, rt } = make('sk_iron_core', 50, true);
    const origChance = c.rng.chance; c.rng.chance = () => false;
    c.enemies.forEach((e) => { e.hp = 99999; e.maxHp = 99999; e.def = 0; e.magicDef = 0; e.dmgReduction = 0; e.shield = 0; e.alive = true; });
    rt.ironEmpowered = false; rt.ironSkillCount = 0; rt.skillCooldowns = {};
    const rawBase = stats(m).def * 1.0 * scale(h, 'sk_i4');
    const expected = expectedKnightHit(h, m, enemy, rawBase);
    const hpBefore = enemy.hp;
    cast('sk_i4');
    c.rng.chance = origChance;
    check('P0-03 着装冲击：按防御 100% 缩放', Math.abs((hpBefore - enemy.hp) - expected) <= 2, `got=${hpBefore - enemy.hp}, expected=${expected}`);
  }
  // 圣光冲击：法术攻击（含 50% 双抗转化 + 战意）来源
  {
    const { c, h, m, enemy, cast, stats, rt } = make('sk_guard_core', 50, true);
    const origChance = c.rng.chance; c.rng.chance = () => false;
    c.enemies.forEach((e, i) => { e.hp = 99999; e.maxHp = 99999; e.def = 0; e.magicDef = 0; e.dmgReduction = 0; e.shield = 0; e.alive = true; e.gridRow = 1; e.gridCol = 1 + i; });
    rt.warIntent = 0; rt.skillCooldowns = {};
    const rawBase = getKnightEffectiveMagicAtk(stats(m), rt) * 1.20 * scale(h, 'sk_g1');
    const expected = expectedKnightHit(h, m, enemy, rawBase);
    const hpBefore = enemy.hp;
    cast('sk_g1');
    c.rng.chance = origChance;
    check('P0-03 圣光冲击：按实时法攻（含双抗转化与战意）120% 缩放', enemy.hp < hpBefore && Math.abs((hpBefore - enemy.hp) - expected) <= 2, `got=${hpBefore - enemy.hp}, expected=${expected}`);
  }
  // 圣光爆破：护盾值 220% 特殊倍率（不依赖攻击/防御）
  {
    const { c, h, m, enemy, cast, rt } = make('sk_aegis_core', 50, true);
    const origChance = c.rng.chance; c.rng.chance = () => false;
    const cross = [[1, 2], [3, 2], [2, 1], [2, 3]];
    c.enemies.forEach((e, i) => { e.hp = 99999; e.maxHp = 99999; e.def = 0; e.magicDef = 0; e.dmgReduction = 0; e.shield = 0; e.alive = true; e.gridRow = cross[i % cross.length][0]; e.gridCol = cross[i % cross.length][1]; });
    rt.shield = 1000; rt.knightLayers = []; rt.skillCooldowns = {};
    const rawBase = 1000 * 2.20 * scale(h, 'sk_s3');
    const expected = expectedKnightHit(h, m, enemy, rawBase);
    const hpBefore = enemy.hp;
    cast('sk_s3', m);
    c.rng.chance = origChance;
    check('P0-03 圣光爆破：按护盾值 220% 引爆', Math.abs((hpBefore - enemy.hp) - expected) <= 2, `got=${hpBefore - enemy.hp}, expected=${expected}`);
  }
  // 防守反击：来伤已含 DAMAGE_SCALE(0.17)，反击不得重复缩放；按来伤 220% 计算
  {
    const { c, h, m, enemy, cast, hit, stats, rt } = make('sk_iron_core', 50, true);
    const origChance = c.rng.chance; c.rng.chance = () => false;
    enemy.hp = 99999; enemy.maxHp = 99999; enemy.def = 0; enemy.magicDef = 0; enemy.dmgReduction = 0; enemy.shield = 0; enemy.alive = true; enemy.atk = 800;
    c.statusSystem.clearUnitStatuses(enemy.uid);
    rt.skillCooldowns = {}; rt.ironEmpowered = false; rt.ironSkillCount = 0;
    cast('sk_i1');
    const preMitRaw = 800 * 1 * DAMAGE_SCALE * (enemy.formation?.dmgDealtMul || 1);
    const rawBase = preMitRaw * 2.20 * scale(h, 'sk_i1');
    const expected = expectedKnightHit(h, m, enemy, rawBase);
    const hpBefore = enemy.hp;
    hit(m, enemy);
    c.rng.chance = origChance;
    check('P0-03 防守反击：按来伤（已含 0.17）220% 反击，不重复缩放', Math.abs((hpBefore - enemy.hp) - expected) <= 2, `got=${hpBefore - enemy.hp}, expected=${expected}`);
  }
}

check('3 流派共 12 个专属主动技能', new Set(knightActives).size === 12 && knightCores.length === 3);
console.log(`Knight checks passed (${checks})`);
