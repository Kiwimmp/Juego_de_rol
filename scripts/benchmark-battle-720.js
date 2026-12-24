import assert from 'node:assert/strict';
import { GameEngine } from '../src/GameEngine.js';
import { RNG } from '../src/core/RNG.js';
import { Events } from '../src/core/EventBus.js';
import { BALANCE_CONSTANTS } from '../src/data/formulas.js';
import { KNIGHT_PATHS, switchKnightPath } from '../src/data/knight.js';
import { ASSASSIN_PATHS, switchAssassinPath } from '../src/data/assassin.js';
import { routeCore } from '../src/data/routes.js';

// 一个 dt 只推进一名行动者，避免超过第 12 次行动的观测窗口。
function battle(path, seed, count, attack) {
  const eng = new GameEngine({seed: count ? 314 : seed, enablePersistence:false, campaign:true});
  eng.init();
  const {state,combat:c} = eng;
  const knight = KNIGHT_PATHS.includes(path);
  const members = eng.party.getActiveMembers(state);
  assert.deepEqual(members.map(m=>m.hero.characterId), ['shield_knight','shadow_assassin','flame_mage','holy_bishop']);
  const hero = members[knight ? 0 : 1].hero;
  for (const {hero:h} of members) {
    h.level = count ? 50 : 10;
    eng.party.onHeroLevelUp(h);
  }
  (knight ? switchKnightPath : switchAssassinPath)(hero,path.core);
  eng.stats.recalculateAll(state);
  for (const {hero:h} of members) h.hp = eng.stats.getHeroStats(h.id).maxHp;
  eng.challengeNode(1);
  assert.equal(routeCore(hero),path.core);
  assert.deepEqual(hero.equippedActiveIds,path.skills);
  if (count) {
    assert.deepEqual(c.enemies.map(e=>e.name),['铁甲野猪','赤焰怒熊','祈雨灵狐']);
    c.enemies = c.enemies.slice(0,count);
    c.enemies.forEach((e,i)=>Object.assign(e,{
      level:50,maxHp:500000,hp:500000,atk:attack,magicAtk:attack,def:120,magicDef:120,
      critRate:0,gridRow:1,gridCol:[2,1,3][i],
    }));
    c.statusSystem.rng = c.rng = new RNG(seed);
  }
  let actions=0, deadTurns=0, casts=0, misses=0, charges=0, refreshes=0, deaths=0, counters=0;
  const tracked = {aegis:'sk_s3',iron:'sk_i1',guard:'sk_g1',bleed:'sa_b1',stealth:'sa_t4',clone:'sa_c4'}[path.id];
  assert.ok(tracked,path.id);
  eng.bus.on(Events.COMBAT_TURN, ev=>{
    if (ev.side==='enemy') {
      if (ev.actions.some(a=>a.note?.includes('反击') && a.kind==='damage')) counters++;
      return;
    }
    if (ev.actorId!==hero.id || !ev.isAuto) return;
    actions++;
    if (ev.skillId!==tracked) return;
    casts++;
    if (ev.actions.some(a=>a.note?.includes('刷新【突袭】'))) refreshes++;
    if (tracked==='sk_i1') return;
    if (!ev.actions.some(a=>a.kind==='damage' && a.targetSide==='enemy' && a.amount+a.absorbed>0)) {
      if (ev.summary.includes('主动蓄势')) charges++;
      else misses++;
    }
  });
  const execute = c._executeCurrentActorTurnAuto.bind(c);
  c._executeCurrentActorTurnAuto = (...args)=>{
    const actor = c.activeTurnActor;
    if (actor?.side==='enemy' && !c.enemies.some(e=>e.uid===actor.id && e.alive && e.hp>0)) deadTurns++;
    return execute(...args);
  };
  for (let i=0;i<600 && c.campaign.phase==='battle' && (!count || actions<12);i++) {
    c.update(state,BALANCE_CONSTANTS.TURN_STEP_SECONDS);
    assert.ok(c.enemies.every(e=>Number.isFinite(e.hp) && (!e.alive || e.hp>0)),path.id+' '+seed);
    assert.ok(members.every(m=>Number.isFinite(m.hero.hp)));
    deaths = Math.max(deaths,members.filter(m=>!m.hero.alive).length);
  }
  const meter=c.heroMeters[hero.id];
  const t=state.statsTracker;
  assert.ok(Math.abs(t.totalDamageDealt-t.totalHpDamage-t.totalShieldDamage)<1e-6);
  assert.ok(Math.abs(t.totalDamageDealt-Object.values(c.heroMeters).reduce((sum,m)=>sum+m.damage,0))<1e-6);
  return {
    completed: Number(count ? actions===12 : c.campaign.outcome==='victory'),
    damage: meter.damage, hp:members.reduce((n,m)=>n+m.hero.hp,0),
    absorbed:meter.shieldAbsorbed, redirected:meter.redirected, healing:meter.healing,
    casts,misses,charges,refreshes,counters,deadTurns,deaths,
  };
}

const report=[];
const all=[...KNIGHT_PATHS,...ASSASSIN_PATHS];
for (const [count,attack] of [[0,0],[1,400],[3,400],[3,2000],[3,4000]]) {
  for (const path of attack>400 ? KNIGHT_PATHS : all) {
    const row={count,attack,path:path.shortName};
    for (let seed=1;seed<=30;seed++) {
      const result=battle(path,seed,count,attack);
      for (const [key,value] of Object.entries(result)) row[key]=(row[key]||0)+value;
    }
    for (const key of ['damage','hp','absorbed','redirected','healing']) row[key]=Math.round(row[key]/30);
    report.push(row);
  }
}
console.table(report);
assert.equal(report.length*30,720);
assert.ok(report.every(r=>r.completed===30 && !r.deadTurns && !r.misses));
