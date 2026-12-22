import assert from 'node:assert/strict';
import { GameEngine } from '../src/GameEngine.js';
import { ASSASSIN_PATHS, assassinActives } from '../src/data/assassin.js';
import { routeCore,routeLevel } from '../src/data/routes.js';
import { SKILLS_MAP } from '../src/data/skills.js';
import { selectHeroAutoAction } from '../src/systems/BattleAI.js';

function setup(core='sa_execution',start=true) {
  const eng=new GameEngine({seed:210,enablePersistence:false,campaign:true});
  eng.init();
  const {state,combat:c,party}=eng;
  const h=state.roster.find(a=>a.characterId==='shadow_assassin');
  h.level=45;
  h.routeCore=core;
  party.onHeroLevelUp(h);
  eng.stats.recalculateAll(state);
  if (!start) return {eng,h,party};
  eng.challengeNode(1);
  const members=party.getActiveMembers(state),m=members.find(a=>a.hero.id===h.id);
  const stats=eng.stats.getHeroStats(h.id),rt=c._ensureRuntime(h.id);
  const enemy=c.enemies[0];
  for (const e of c.enemies) Object.assign(e,{hp:999999,maxHp:999999,def:100});
  function cast(id,target=enemy) {
    h.equippedActiveIds=[id];
    rt.resourceGainedThisCycle=0;
    rt.skillCooldowns[id]=0;
    return c._executeHeroAction(state,m,stats,members,{type:'skill',skill:SKILLS_MAP[id]},target.uid,'测试',false);
  }
  return {eng,h,c,stats,m,rt,enemy,cast,auto:()=>selectHeroAutoAction(c,state,m,stats,members)};
}
{
  const {eng,h,party}=setup(undefined,false);
  for(const [lv,n] of [[1,0],[4,0],[5,1],[10,2],[15,3],[20,4],[24,4],[25,4],[30,7],[35,10],[40,13],[45,16]]) {
    h.level=lv;
    party.onHeroLevelUp(h);
    assert.equal(party.getUnlockedActiveSkillIds(h).length,n);
    assert.equal(Boolean(routeCore(h)),lv>=25);
  }
  for(const [i,p] of ASSASSIN_PATHS.slice(1).entries()) {
    assert.ok(eng.applyRecommendedBuild(h.id,i).ok);
    assert.equal(routeCore(h),p.core);
    assert.equal(new Set(h.equippedActiveIds).size,4);
  }
  const slots=[...h.equippedActiveIds];
  assert.ok(eng.toggleEquipSkill(h.id,'sa_breach').ok);
  assert.deepEqual(h.equippedActiveIds,slots);
  assert.ok(!eng.toggleEquipSkill(h.id,'sk_iron').ok);
  delete h.routeCore;
  h.equippedUltimateId='sa_u2';
  h.skillLevels.sa_u2=7;
  h.equippedActiveIds=['sa_a1','sa_a1','sa_a3'];
  party.onHeroLevelUp(h);
  assert.equal(routeCore(h),'sa_breach');
  assert.equal(h.equippedUltimateId,null);
  assert.ok(h.equippedActiveIds.includes('sa_u2'));
  assert.equal(h.skillLevels.sa_u2,7);
}
for (const id of assassinActives) {
  const {h,rt,cast,auto}=setup();
  const sk=SKILLS_MAP[id];
  assert.equal(sk.unlockLevel,routeLevel(h.characterId,id));
  rt.resource=3;
  h.equippedActiveIds=[id];
  assert.equal(auto().skill?.id,id);
  cast(id);
  assert.ok(rt.skillCooldowns[id]>0,id);
}
{
  const {enemy,cast,rt}=setup();
  enemy.hp=1;
  rt.resource=1;
  cast('sa_u1');
  assert.equal(enemy.hp,0);
  assert.equal(rt.skillCooldowns.sa_u1,0);
  assert.equal(rt.resource,1);
}
{
  const {enemy,cast,c}=setup('sa_breach');
  cast('sa_a1');
  assert.ok(!c.statusSystem.hasStatus(enemy.uid,'def_down'));
  cast('sa_d2');
  assert.ok(c.statusSystem.hasStatus(enemy.uid,'def_down'));
}
{
  const {enemy,cast,c,rt}=setup('sa_hunt');
  cast('sa_a1');
  assert.ok(c.statusSystem.hasStatus(enemy.uid,'hunting_mark'));
  rt.resource=0;
  let hits=0;
  const hit=c._heroDealDamage.bind(c);
  c._heroDealDamage=(...args)=>{hits++;return hit(...args);};
  cast('sa_d2');
  assert.equal(hits,2);
  assert.equal(rt.resource,2);
  assert.ok(!c.statusSystem.hasStatus(enemy.uid,'hunting_mark'));
  cast('sa_h1');
  rt.resource=3;
  hits=0;
  cast('sa_h4');
  assert.equal(hits,c.enemies.length+1);
  assert.equal(rt.resource,1);
}
console.log('Assassin checks passed');
