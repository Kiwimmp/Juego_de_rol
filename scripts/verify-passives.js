import assert from 'node:assert/strict';
import { GameEngine } from '../src/GameEngine.js';
import { CHARACTERS, CHARACTER_LIST } from '../src/data/characters.js';
import { SKILLS_MAP } from '../src/data/skills.js';
import { getPassiveFactsForHero } from '../src/data/passiveFacts.js';
import { dispatchHeroPassive, getResource } from '../src/systems/BattleEffects.js';
import { getEffectiveSkillForHero } from '../src/data/skillTrees.js';

let passed = 0;
const failures = [];
function check(name, cond, detail = '') {
  if (cond) { passed++; return; }
  failures.push(`${name}${detail ? ` (${detail})` : ''}`);
  console.error(`  FAIL: ${name}${detail ? ` (${detail})` : ''}`);
}

// 每个核心被动的触发事件与上下文（直接验证处理器；另附真实行动链路用例）
const TRIGGERS = {

  fury_blood: ['OnDamageTaken', { hpLost: 100, maxHp: 1000 }],
  hunting_instinct: ['OnActionEnd', { didAttack: true, consumedResource: false, skill: { type: 'active' } }],
  build_momentum: ['OnActionEnd', { actionType: 'basic' }],
  frost_accum: ['OnActionEnd', { didAttack: true, consumedResource: false, skill: { type: 'active', element: 'ice' } }],
  eternal_flame: ['OnActionEnd', { didAttack: true, consumedResource: false, skill: { type: 'active', element: 'fire' } }],
  overload_charge: ['OnActionEnd', { didAttack: true, consumedResource: false, skill: { type: 'active', element: 'lightning' } }],
  tide_cycle: ['OnActionEnd', { skill: { type: 'active' } }],
  life_cycle: ['OnHotTick', { actualHeal: 50 }],
  divine_grace: ['OnHeal', { isActiveSkill: true, targetRatioBefore: 0.2 }],
  curse_resonance: ['OnActionEnd', { appliedDebuff: true, consumedResource: false }],
  melody_resonance: ['OnActionEnd', { skill: { type: 'active', tags: ['support'] } }],
};

function makeEngineFor(charId, seed = 500) {
  const eng = new GameEngine({ seed, enablePersistence: false, campaign: true });
  eng.init();
  let hero = eng.state.roster.find((h) => h.characterId === charId);
  if (!hero) {
    hero = eng.party.createHero(eng.state, charId, 60);
    eng.state.roster.push(hero);
  }
  hero.level = 60;
  if (!eng.state.party.slots.includes(hero.id)) {
    const free = eng.state.party.slots.findIndex((id) => !id);
    eng.assignToSlot(free >= 0 ? free : 4, hero.id);
  }
  eng.stats.recalculateAll(eng.state);
  eng.challengeNode(1);
  const members = eng.party.getActiveMembers(eng.state);
  const member = members.find((m) => m.hero.id === hero.id);
  const rt = eng.combat._ensureRuntime(hero.id);
  rt.resource = 0;
  rt.resourceGainedThisCycle = 0;
  return { eng, hero, members, member, rt, stats: eng.stats.heroStatsMap[hero.id] };
}

// 1. 常驻属性：每个核心被动的 modifiers 必须真实进入角色面板
for (const ch of CHARACTER_LIST) {
  const eng = new GameEngine({ seed: 501, enablePersistence: false });
  eng.init();
  let hero = eng.state.roster.find((h) => h.characterId === ch.id);
  if (!hero) {
    hero = eng.party.createHero(eng.state, ch.id, 50);
    eng.state.roster.push(hero);
  }
  hero.level = 50;
  eng.stats.recalculateAll(eng.state);
  const withPassive = { ...eng.stats.getHeroStats(hero.id) };
  const original = eng.stats.getEquippedPassiveSkills.bind(eng.stats);
  eng.stats.getEquippedPassiveSkills = () => [];
  eng.stats.recalculateAll(eng.state);
  const withoutPassive = { ...eng.stats.getHeroStats(hero.id) };
  eng.stats.getEquippedPassiveSkills = original;
  const changed = Object.keys(withPassive).filter(
    (k) => typeof withPassive[k] === 'number' && Math.abs((withPassive[k] || 0) - (withoutPassive[k] || 0)) > 1e-6
  );
  if(ch.id==='shield_knight') check('不屈之心不增加静态面板',changed.length===0);
  else check(`${ch.name} 核心被动常驻属性真实生效`, changed.length > 0, changed.join(','));
}

// 2. 被动的具体作用可被拆解成 常驻 / 触发 / 资源
for (const ch of CHARACTER_LIST) {
  const passive = SKILLS_MAP[ch.passiveId];
  const hero = { characterId: ch.id, talentRanks: {} };
  const facts = getPassiveFactsForHero(hero, passive, ch.resourceConfig);
  if(ch.id==='shield_knight') check('坚毅说明包含格挡',facts.triggers.some(t=>t.includes('格挡')));
  else check(`${ch.name} 被动拆解含常驻属性`, facts.stats.length > 0);
  check(`${ch.name} 被动拆解含触发规则`, facts.triggers.length > 0 && facts.triggers.every((t) => t.trim().length > 0));
  check(`${ch.name} 被动拆解含职业资源`, Boolean(facts.resource && facts.resource.includes('上限')));
}

// 3. 触发型效果：每个核心被动在对应事件下确实产出职业资源
for (const ch of CHARACTER_LIST) {
  const passive = SKILLS_MAP[ch.passiveId];
  const [event, ctx] = TRIGGERS[passive.passiveKind] || [];
  const { eng, hero, member, rt } = makeEngineFor(ch.id, 510 + CHARACTER_LIST.indexOf(ch));
  if(ch.id==='shield_knight') {
    eng.combat._enemyDealDamage(eng.state,eng.combat.enemies[0],member,{skillMultiplier:1},null);
    check('骑士承伤获得坚毅',rt.resource===1);
    continue;
  }
  if (!event) { check(`${ch.name} 被动触发用例存在`, false, passive.passiveKind); continue; }
  dispatchHeroPassive(eng.combat, eng.state, event, { member, rt, ...ctx });
  check(`${ch.name} 【${passive.name}】在 ${event} 下产出资源`, getResource(rt) > 0, `res=${getResource(rt)}`);
}

// 4. 真实行动链路抽样：冰霜法师 / 圣光主教 / 连击武者 / 生命祭司
{
  const { eng, member, members, rt, stats } = makeEngineFor('frost_mage', 601);
  const hero = eng.state.roster.find((h) => h.characterId === 'frost_mage');
  hero.equippedActiveIds = ['fm_a1'];
  const enemy = eng.combat.enemies.find((e) => e.alive);
  eng.combat.activeTurnActor = { side: 'hero', id: hero.id };
  eng.combat._activeActorTurnStarted = true;
  const res = eng.combat.performPlayerAction(eng.state, 'fm_a1', enemy.uid);
  check('冰霜法师真实施放冰刺后寒能 +1', res.ok && getResource(rt) === 1, `res=${getResource(rt)}`);

  const b = makeEngineFor('holy_bishop', 602);
  const bHero = b.eng.state.roster.find((h) => h.characterId === 'holy_bishop');
  bHero.equippedActiveIds = ['hb_a1'];
  const ally = b.members.find((m) => m.hero.id !== bHero.id);
  const aStats = b.eng.stats.heroStatsMap[ally.hero.id];
  ally.hero.hp = Math.round(aStats.maxHp * 0.2);
  b.eng.combat.activeTurnActor = { side: 'hero', id: bHero.id };
  b.eng.combat._activeActorTurnStarted = true;
  const resB = b.eng.combat.performPlayerAction(b.eng.state, 'hb_a1', null);
  check('圣光主教真实治疗低血队友后圣辉 +1', resB.ok && getResource(b.rt) === 1, `res=${getResource(b.rt)}`);

  const c = makeEngineFor('combo_fighter', 603);
  const cHero = c.eng.state.roster.find((h) => h.characterId === 'combo_fighter');
  const cEnemy = c.eng.combat.enemies.find((e) => e.alive);
  c.eng.combat.activeTurnActor = { side: 'hero', id: cHero.id };
  c.eng.combat._activeActorTurnStarted = true;
  const resC = c.eng.combat.performPlayerAction(c.eng.state, null, cEnemy.uid);
  check('连击武者真实普攻后蓄势 +1', resC.ok && getResource(c.rt) === 1, `res=${getResource(c.rt)}`);
}

if (failures.length) {
  console.error(`\nPassive checks: ${passed} passed, ${failures.length} failed`);
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log(`Passive checks passed (${passed})`);
