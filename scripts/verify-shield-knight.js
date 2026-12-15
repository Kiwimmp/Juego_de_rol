import assert from 'node:assert/strict';
import { GameEngine } from '../src/GameEngine.js';
import { SKILLS_MAP } from '../src/data/skills.js';
import { getEffectiveSkillForHero, getSpecBranches, getHeroSkillTreeNodes } from '../src/data/skillTrees.js';
import { getResource } from '../src/systems/BattleEffects.js';

let passed = 0;
const failures = [];
function check(name, cond, detail = '') {
  if (cond) { passed++; return; }
  failures.push(`${name}${detail ? ` (${detail})` : ''}`);
  console.error(`  FAIL: ${name}${detail ? ` (${detail})` : ''}`);
}

function makeEngine(seed = 101, talents = {}, active = [], ult = null) {
  const eng = new GameEngine({ seed, enablePersistence: false, campaign: true });
  eng.init();
  const knight = eng.state.roster.find((h) => h.characterId === 'shield_knight');
  knight.level = 60;
  knight.talentRanks = { ...talents };
  if (active.length) knight.equippedActiveIds = [...active];
  if (ult) knight.equippedUltimateId = ult;
  eng.stats.recalculateAll(eng.state);
  eng.challengeNode(1);
  const members = eng.party.getActiveMembers(eng.state);
  const member = members.find((m) => m.hero.id === knight.id);
  return { eng, knight, members, member, stats: eng.stats.heroStatsMap[knight.id], rt: eng.combat._ensureRuntime(knight.id) };
}

// 1. 三条分支的结构与技能注入：铁壁=盾反，守护=誓约链接，圣盾=护盾转化/爆裂
{
  const branches = getSpecBranches('shield_knight');
  check('三条分支名称不同', new Set(branches.map((b) => b.name)).size === 3);
  check('三条分支定位说明均已差异化', branches.every((b) => /盾反|誓约链接|圣盾爆裂/.test(b.desc)));
  check('圣盾骑士共 15 个节点', getHeroSkillTreeNodes('shield_knight').length === 15);

  const iron = makeEngine(110, { sk_ironwall_01: 3 });
  const effA1 = getEffectiveSkillForHero(iron.knight, SKILLS_MAP.sk_a1);
  const counterEff = effA1._extraEffects.find((e) => e.type === 'counter_attack');
  check('铁壁 T1 向【盾牌打击】注入盾反姿态', Boolean(counterEff));
  check('铁壁 T1 盾反倍率随阶成长（3阶 0.94）', Math.abs((counterEff?.multiplier || 0) - 0.94) < 1e-6, String(counterEff?.multiplier));

  const guard = makeEngine(111, { sk_guardian_01: 2 });
  const effA4 = getEffectiveSkillForHero(guard.knight, SKILLS_MAP.sk_a4);
  const oathEff = effA4._extraEffects.find((e) => e.type === 'guardian_oath');
  check('守护 T1 向【骑士庇护】注入誓约链接', Boolean(oathEff));
  check('守护 T1 誓约治疗随阶成长（2阶 0.12）', Math.abs((oathEff?.healRatio || 0) - 0.12) < 1e-6, String(oathEff?.healRatio));

  const aegis = makeEngine(112, { sk_aegis_02: 3, sk_aegis_03: 3 });
  const effA5 = getEffectiveSkillForHero(aegis.knight, SKILLS_MAP.sk_a5);
  const burstEff = effA5._extraEffects.find((e) => e.type === 'shield_burst');
  check('圣盾 T2 向【圣盾祝福】注入圣盾爆裂', Boolean(burstEff));
  check('圣盾 T2 爆裂比例随阶成长（3阶 0.55）', Math.abs((burstEff?.ratio || 0) - 0.55) < 1e-6, String(burstEff?.ratio));
  const effAegisA1 = getEffectiveSkillForHero(aegis.knight, SKILLS_MAP.sk_a1);
  const shieldDmg = effAegisA1._extraEffects.find((e) => e.type === 'damage' && e.bonusFromSelfShieldRatio);
  check('圣盾 T3 向【盾牌打击】注入护盾追伤', Boolean(shieldDmg));
  check('圣盾 T3 护盾追伤比例（3阶 0.65）', Math.abs((shieldDmg?.bonusFromSelfShieldRatio || 0) - 0.65) < 1e-6, String(shieldDmg?.bonusFromSelfShieldRatio));
}

// 2. 铁壁：盾反消耗守护值、冷却缩短、满阶范围反击
{
  const { eng, knight, members, member, stats, rt } = makeEngine(
    120,
    { sk_ironwall_01: 3, sk_ironwall_02: 3, sk_ironwall_03: 3, sk_ironwall_04: 3, sk_ironwall_05: 3 },
    ['sk_a1', 'sk_a2']
  );
  const enemies = eng.combat.enemies.filter((e) => e.alive);
  for (const e of enemies) {
    e.hp = 99999; e.maxHp = 99999; e.def = 0; e.magicDef = 0; e.atk = 120; e.shield = 0;
  }
  knight.hp = stats.maxHp;
  rt.resource = 0;
  rt.counterState = null;
  rt.countersUsedThisCycle = 0;
  rt.skillCooldowns.sk_a1 = 0;
  const effA1 = getEffectiveSkillForHero(knight, SKILLS_MAP.sk_a1);
  const cast = eng.combat._tryCastHeroSkill(eng.state, member, stats, effA1, members, enemies[0].uid);
  check('铁壁：【盾牌打击】施放成功', cast.ok);
  check('铁壁：盾牌打击回复 2 点 + T3 额外 3 点 = 5 点守护值', getResource(rt) === 5, `res=${getResource(rt)}`);
  check('铁壁：施放后进入盾反姿态', Boolean(rt.counterState) && rt.counterState.charges === 1);
  check('铁壁：反伤与逐阶成长 ' + (rt.counterState?.multiplier || 0), Math.abs((rt.counterState?.multiplier || 0) - 0.94) < 1e-6);

  // 记录所有敌人血量，敌方攻击骑士 -> 应触发范围盾反
  const hpBefore = enemies.map((e) => e.hp);
  const guardBefore = getResource(rt);
  rt.skillCooldowns.sk_a1 = 5;
  const attacker = enemies[0];
  eng.combat._enemyDealDamage(eng.state, attacker, member, { skillMultiplier: 1 }, null);
  const counterDeltas = enemies.map((e, i) => hpBefore[i] - e.hp);
  check('铁壁：盾反命中攻击者并对其造成伤害', counterDeltas[0] > 0, JSON.stringify(counterDeltas));
  check('铁壁：满阶【不动要塞】盾反覆盖全体敌人', counterDeltas.every((d) => d > 0), JSON.stringify(counterDeltas));
  check('铁壁：盾反消耗 1 点守护值', getResource(rt) === guardBefore - 1, `${guardBefore} -> ${getResource(rt)}`);
  check('铁壁：盾反缩短【盾牌打击】冷却', rt.skillCooldowns.sk_a1 === 2, `cd=${rt.skillCooldowns.sk_a1}`);
  check('铁壁：盾反不递归、次数受限', (rt.countersUsedThisCycle || 0) === 1);

  // 没有守护值时无法盾反：不扣次数、不造成反击伤害
  rt.resource = 0;
  rt.counterState = { charges: 1, duration: 2, multiplier: 0.94, skillName: '盾牌打击' };
  rt.countersUsedThisCycle = 0;
  const hpNoGuard = enemies[0].hp;
  eng.combat._enemyDealDamage(eng.state, enemies[0], member, { skillMultiplier: 1 }, null);
  check('铁壁：无守护值时无法盾反', enemies[0].hp === hpNoGuard && (rt.countersUsedThisCycle || 0) === 0, `hpDelta=${hpNoGuard - enemies[0].hp}`);
  rt.counterState = null;
}

// 3. 守护：誓约链接治疗/驱散/回馈守护值，终极可替队友承受致死伤害
{
  const ally = (eng) => eng.state.roster.find((h) => h.characterId === 'flame_mage');
  const { eng, knight, members, member, stats, rt } = makeEngine(
    130,
    { sk_guardian_01: 3, sk_guardian_02: 3, sk_guardian_03: 3, sk_guardian_04: 3, sk_guardian_05: 3 },
    ['sk_a4'],
    'sk_u2'
  );
  const flame = ally(eng);
  const flameMember = members.find((m) => m.hero.id === flame.id);
  const flameStats = eng.stats.heroStatsMap[flame.id];
  const flameRt = eng.combat._ensureRuntime(flame.id);
  flame.hp = Math.round(flameStats.maxHp * 0.4);
  knight.hp = stats.maxHp;
  const enemy = eng.combat.enemies.find((e) => e.alive);
  enemy.hp = 99999; enemy.maxHp = 99999; enemy.def = 0; enemy.magicDef = 0; enemy.atk = 300;
  eng.combat.statusSystem.applyStatus(flame, 'def_down', {
    sourceUnitId: enemy.uid, guaranteed: true, value: 0.2, duration: 3,
  });
  rt.resource = 0;
  rt.countersUsedThisCycle = 0;

  const effA4 = getEffectiveSkillForHero(knight, SKILLS_MAP.sk_a4);
  const cast = eng.combat._tryCastHeroSkill(eng.state, member, stats, effA4, members, null);
  check('守护：【骑士庇护】施放成功', cast.ok);
  check('守护：低血量队友获得伤害分担', flameRt.redirectFrom?.protectorId === knight.id);
  check('守护：建立誓约链接', Boolean(flameRt.oathLink));
  check('守护：链接提供治疗/减伤/驱散/守护值', flameRt.oathLink.healRatio > 0 && flameRt.oathLink.protectorDr > 0 && flameRt.oathLink.dispel > 0 && flameRt.oathLink.guardGain > 0);

  const healBefore = eng.combat.heroMeters[flame.id].healing || 0;
  const guardBefore = getResource(rt);
  const knightHpBefore = knight.hp;
  eng.combat._enemyDealDamage(eng.state, enemy, flameMember, { skillMultiplier: 1 }, null);
  check('守护：替队友分担伤害', knight.hp < knightHpBefore, `${knightHpBefore} -> ${knight.hp}`);
  check('守护：誓约链接使队友获得治疗', (eng.combat.heroMeters[flame.id].healing || 0) > healBefore);
  check('守护：誓约链接为骑士回馈守护值', getResource(rt) > guardBefore);
  check('守护：誓约链接驱散队友负面状态', !eng.combat.statusSystem.hasStatus(flame.id, 'def_down'));

  // 终极：致死伤害由骑士代替承受
  knight.hp = stats.maxHp;
  flame.hp = 5;
  flame.alive = true;
  rt.ep = 100;
  flameRt.shield = 0;
  const effU2 = getEffectiveSkillForHero(knight, SKILLS_MAP.sk_u2);
  const castU = eng.combat._tryCastHeroSkill(eng.state, member, stats, effU2, members, null);
  check('守护：【终极·绝对守护】施放成功', castU.ok);
  check('守护：终极为全队建立誓约链接与致命守护', Boolean(flameRt.oathLink?.lethalGuard));
  flame.hp = 5;
  flameRt.shield = 0;
  flameRt.redirectFrom = { protectorId: knight.id, ratio: 0.45, duration: 2 };
  flameRt.oathLink.lethalUsed = false;
  enemy.atk = 5000;
  eng.combat._enemyDealDamage(eng.state, enemy, flameMember, { skillMultiplier: 1 }, null);
  check('守护：致死伤害由骑士代替承受，队友存活', flame.alive && flame.hp > 0, `hp=${flame.hp} alive=${flame.alive}`);
  check('守护：致命守护每次链接每名队友仅触发一次', flameRt.oathLink.lethalUsed === true);
}

// 4. 圣盾：施盾回守护值、护盾爆裂、盾牌打击护盾追伤、终极护盾爆裂
{
  const { eng, knight, members, member, stats, rt } = makeEngine(
    140,
    { sk_aegis_01: 3, sk_aegis_02: 3, sk_aegis_03: 3, sk_aegis_04: 3, sk_aegis_05: 3 },
    ['sk_a1', 'sk_a5'],
    'sk_u1'
  );
  const ally = eng.state.roster.find((h) => h.characterId === 'flame_mage');
  const allyMember = members.find((m) => m.hero.id === ally.id);
  const allyStats = eng.stats.heroStatsMap[ally.id];
  const allyRt = eng.combat._ensureRuntime(ally.id);
  ally.hp = Math.round(allyStats.maxHp * 0.4);
  knight.hp = stats.maxHp;
  rt.resource = 0;

  const effA5 = getEffectiveSkillForHero(knight, SKILLS_MAP.sk_a5);
  const cast = eng.combat._tryCastHeroSkill(eng.state, member, stats, effA5, members, null);
  check('圣盾：【圣盾祝福】施放成功', cast.ok);
  check('圣盾：为队友施加护盾', allyRt.shield > 0);
  check('圣盾：施盾获得守护值', getResource(rt) > 0);
  check('圣盾：护盾携带爆裂标记且合并 T2/T4 比例', Math.abs((allyRt.shieldBurst?.ratio || 0) - 0.8) < 1e-6, String(allyRt.shieldBurst?.ratio));

  const enemies = eng.combat.enemies.filter((e) => e.alive);
  for (const e of enemies) { e.hp = 99999; e.maxHp = 99999; e.def = 0; e.magicDef = 0; }
  allyRt.shield = 100;
  const enemyHps = enemies.map((e) => e.hp);
  const enemy = enemies[0];
  enemy.atk = 5000;
  eng.combat._enemyDealDamage(eng.state, enemy, allyMember, { skillMultiplier: 1 }, null);
  const burstDeltas = enemies.map((e, i) => enemyHps[i] - e.hp);
  check('圣盾：护盾被击破触发全体圣光爆裂', burstDeltas.every((d) => d > 0), JSON.stringify(burstDeltas));
  check('圣盾：爆裂后标记清空', !allyRt.shieldBurst);

  // 盾牌打击：当前护盾转追加伤害
  const target = enemies[0];
  target.hp = 999999; target.maxHp = 999999;
  rt.shield = Math.round(stats.maxHp * 0.4);
  rt.shieldTimer = 3;
  const effA1 = getEffectiveSkillForHero(knight, SKILLS_MAP.sk_a1);
  const before = target.hp;
  const castA1 = eng.combat._tryCastHeroSkill(eng.state, member, stats, effA1, members, target.uid);
  check('圣盾：带护盾的【盾牌打击】施放成功并造成伤害', castA1.ok && target.hp < before);

  // 终极：全队护盾爆裂（先让测试队友从爆裂测试中的重伤恢复）
  ally.alive = true;
  ally.hp = allyStats.maxHp;
  rt.ep = 100;
  const effU1 = getEffectiveSkillForHero(knight, SKILLS_MAP.sk_u1);
  const castU = eng.combat._tryCastHeroSkill(eng.state, member, stats, effU1, members, null);
  check('圣盾：【终极·不落之城】施放成功', castU.ok);
  check('圣盾：终极为全队护盾附加爆裂', Math.abs((allyRt.shieldBurst?.ratio || 0) - 0.9) < 1e-6, String(allyRt.shieldBurst?.ratio));
}

// 5. 守护值「维持 vs 消耗」：每层提供防御与盾牌打击/盾反增伤，消耗后收益即时下降
{
  const talents = { sk_ironwall_01: 3, sk_ironwall_02: 3, sk_ironwall_03: 3, sk_ironwall_04: 3, sk_ironwall_05: 3 };
  const a = makeEngine(155, talents, ['sk_a1']);
  const b = makeEngine(155, talents, ['sk_a1']);
  for (const box of [a, b]) {
    for (const e of box.eng.combat.enemies) {
      e.hp = 999999; e.maxHp = 999999; e.def = 0; e.magicDef = 0; e.shield = 0;
    }
    box.knight.hp = box.stats.maxHp;
    box.rt.counterState = null;
    box.rt.shield = 0;
  }
  a.rt.resource = 0;
  b.rt.resource = 5;
  const enemyA = a.eng.combat.enemies.find((e) => e.alive);
  const enemyB = b.eng.combat.enemies.find((e) => e.alive);
  a.eng.combat._heroDealDamage(a.eng.state, a.member, a.stats, enemyA, { skillMultiplier: 1.25, sourceType: 'action' }, SKILLS_MAP.sk_a1);
  b.eng.combat._heroDealDamage(b.eng.state, b.member, b.stats, enemyB, { skillMultiplier: 1.25, sourceType: 'action' }, SKILLS_MAP.sk_a1);
  const dmgA = 999999 - enemyA.hp;
  const dmgB = 999999 - enemyB.hp;
  check('守护值维持收益：5 层时盾牌打击伤害高于 0 层', dmgB > dmgA, `${dmgA} vs ${dmgB}`);

  // 防御：5 层守护值的物抗/魔抗加成应明显降低同一击的损血
  const c = makeEngine(156, talents, ['sk_a1']);
  const d = makeEngine(156, talents, ['sk_a1']);
  for (const box of [c, d]) {
    box.knight.hp = box.stats.maxHp;
    box.rt.counterState = null;
    box.rt.shield = 0;
    const enemy = box.eng.combat.enemies.find((e) => e.alive);
    enemy.hp = 99999; enemy.maxHp = 99999; enemy.atk = 3000; enemy.magicAtk = 3000; enemy.def = 0; enemy.magicDef = 0;
    enemy.level = 60;
  }
  c.rt.resource = 0;
  d.rt.resource = 5;
  c.eng.combat._enemyDealDamage(c.eng.state, c.eng.combat.enemies.find((e) => e.alive), c.member, { skillMultiplier: 1 }, null);
  d.eng.combat._enemyDealDamage(d.eng.state, d.eng.combat.enemies.find((e) => e.alive), d.member, { skillMultiplier: 1 }, null);
  const takenC = c.stats.maxHp - c.knight.hp;
  const takenD = d.stats.maxHp - d.knight.hp;
  check('守护值维持收益：5 层时承伤低于 0 层', takenD < takenC && takenD >= 0, `${takenC} vs ${takenD}`);

  // 消耗选择：同样触发盾反，持有 5 层比只持有 1 层（消耗后剩 0/4 层）反击伤害更高
  const e = makeEngine(157, talents, ['sk_a1']);
  const f = makeEngine(157, talents, ['sk_a1']);
  for (const box of [e, f]) {
    box.knight.hp = box.stats.maxHp;
    box.rt.shield = 0;
    for (const en of box.eng.combat.enemies) { en.hp = 99999; en.maxHp = 99999; en.def = 0; en.magicDef = 0; en.atk = 120; }
    box.rt.counterState = { charges: 1, duration: 2, multiplier: 1, skillName: '盾牌打击' };
    box.rt.countersUsedThisCycle = 0;
  }
  e.rt.resource = 1;
  f.rt.resource = 5;
  const eEnemy = e.eng.combat.enemies.find((x) => x.alive);
  const fEnemy = f.eng.combat.enemies.find((x) => x.alive);
  const eBefore = e.eng.combat.enemies.map((x) => x.hp);
  const fBefore = f.eng.combat.enemies.map((x) => x.hp);
  e.eng.combat._enemyDealDamage(e.eng.state, eEnemy, e.member, { skillMultiplier: 1 }, null);
  f.eng.combat._enemyDealDamage(f.eng.state, fEnemy, f.member, { skillMultiplier: 1 }, null);
  const eCounter = e.eng.combat.enemies.map((x, i) => eBefore[i] - x.hp).reduce((s, n) => s + n, 0);
  const fCounter = f.eng.combat.enemies.map((x, i) => fBefore[i] - x.hp).reduce((s, n) => s + n, 0);
  check('消耗选择：高守护值层数下盾反伤害更高（维持收益）', fCounter > eCounter, `${eCounter} vs ${fCounter}`);
  check('盾反消耗 1 点：5 层起手承伤触发后剩 4 层', getResource(f.rt) === 4, `res=${getResource(f.rt)}`);
}

if (failures.length) {
  console.error(`\nShield Knight checks: ${passed} passed, ${failures.length} failed`);
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log(`Shield Knight differentiation checks passed (${passed})`);
