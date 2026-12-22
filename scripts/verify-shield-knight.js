import assert from 'node:assert/strict';
import { GameEngine } from '../src/GameEngine.js';
import { knightCore, knightActives, knightCores, KNIGHT_PATHS } from '../src/data/knight.js';
import { SKILLS_MAP } from '../src/data/skills.js';
import { getEffectiveSkillForHero } from '../src/data/skillTrees.js';

let checks=0;
function check(name,condition) {assert.ok(condition,name);checks++;}
function make(core='sk_iron',level=50,start=true) {
  const eng=new GameEngine({seed:210,enablePersistence:false,campaign:true});
  eng.init();
  const state=eng.state, c=eng.combat;
  const h=state.roster.find(a=>a.characterId==='shield_knight');
  h.level=level; h.knightCore=core;
  eng.party.onHeroLevelUp(h);
  for(const a of state.roster) if(a!==h) a.level=40;
  eng.stats.recalculateAll(state);
  if (!start) return {eng,state,h,c};
  eng.challengeNode(1);
  const members=eng.party.getActiveMembers(state);
  const m=members.find(a=>a.hero.id===h.id), allies=members.filter(a=>a!==m);
  const stats=a=>eng.stats.getHeroStats(a.hero.id);
  const runtime=a=>c._ensureRuntime(a.hero.id);
  for(const a of members) a.hero.hp=stats(a).maxHp;
  const rt=runtime(m),enemy=c.enemies[0];
  // 6×5 棋盘开局中立区为 2 行（近战需先接敌），单测骑士技能机制时将骑士置于接敌近身位 (row 2)
  rt.gridRow=Math.min(rt.gridRow??4,(enemy?.gridRow??1)+1);
  rt.gridCol=enemy?.gridCol??2;
  for(const e of c.enemies) Object.assign(e,{hp:99999,maxHp:99999,atk:800,def:0,magicDef:0,critRate:0});
  function cast(id,target) {
    h.equippedActiveIds=[id];
    const s=getEffectiveSkillForHero(h,SKILLS_MAP[id]);
    const result=c._tryCastHeroSkill(state,m,stats(m),{...s,allyId:target?.hero.id},members,enemy.uid);
    check(id+' 施法成功 '+(result.reason||''),result.ok);
  }
  const hit=(a=m)=>c._enemyDealDamage(state,enemy,a,{skillMultiplier:1},null);
  return {eng,state,h,c,m,members,allies,stats,runtime,rt,enemy,cast,hit};
}

for (const [lv,n] of [[1,0],[4,0],[5,1],[10,2],[15,3],[20,4],[24,4],[25,4],[30,7],[35,10],[40,13],[45,16]]) {
  const {eng,h}=make('sk_iron',lv,false);
  check('解锁 '+lv,eng.party.getUnlockedActiveSkillIds(h).length===n && h.equippedActiveIds.length===Math.min(n,4));
  check('被动槽 '+lv,eng.stats.getEquippedPassiveSkills(h).length===(lv<25?1:2));
  check('等级限制 '+lv,eng.equipKnightSkill(h.id,'sk_light').ok===(lv>=25));
}
{
  const {eng,h}=make('sk_iron',50,false);
  delete h.knightVersion;delete h.knightCore;
  h.talentRanks={sk_guardian_01:3,sk_ironwall_01:1};
  h.skillLevels={sk_a6:5,sk_u2:7,sk_u1:9};
  h.equippedUltimateId='sk_u2';
  eng.party.pruneOrphanRanks(h);
  eng.party._sanitizeAndAutoFillEquippedSkills(h);
  check('旧档',knightCore(h)==='sk_oath' && !h.equippedUltimateId && h.skillLevels.sk_g4===7 && h.skillLevels.sk_l2===5 && h.skillLevels.sk_l3===9);
  for(const [i,id] of ['sk_g1','sk_i2','sk_a5','sk_l4'].entries()) check('跨路线 '+id,eng.equipKnightSkill(h.id,id,i).ok);
  check('跨路线保留核心',h.equippedActiveIds.join()==='sk_g1,sk_i2,sk_a5,sk_l4' && knightCore(h)==='sk_oath');
  const copy=eng._mergeWithDefaults(JSON.parse(JSON.stringify(eng.state))).roster.find(a=>a.id===h.id);
  eng.party._sanitizeAndAutoFillEquippedSkills(copy);
  check('读档保留技能',copy.knightCore===h.knightCore && copy.equippedActiveIds.join()===h.equippedActiveIds.join());
}
{
  const {h,eng,rt,enemy,cast,hit,c}=make();
  check('战中锁定核心',!eng.equipKnightSkill(h.id,'sk_light').ok);
  hit(); hit(); hit();
  check('三击积累坚毅',rt.resource===3);
  const hp=h.hp;
  check('第四击格挡反击',hit().blocked && h.hp>=hp && rt.resource===0 && enemy.hp<99999 && enemy.stagger===1);
  cast('sk_i1');
  check('盾墙嘲讽',rt.resource===3 && c.statusSystem.hasStatus(enemy.uid,'taunt'));
  hit();
  check('失衡眩晕',enemy.stagger===0 && c.statusSystem.hasStatus(enemy.uid,'stun'));
  cast('sk_i3');cast('sk_i4');
  const before=c.enemies.map(e=>e.hp);
  check('群反',hit().blocked && c.enemies.every((e,i)=>e.hp<before[i]));
  cast('sk_a2');check('挑衅加一',rt.resource===1);
  cast('sk_a1');
  for(const e of c.enemies) e.stagger=0;
  cast('sk_i2');
  check('震地施加失衡',c.enemies.some(e=>e.stagger));
}
{
  const {c,enemy,cast,hit,state,members}=make();
  Object.assign(enemy,{isBoss:true,stagger:1,activeSkills:[{name:'蓄力',id:'heavy',targetType:'all_enemies',damageMultiplier:2,cooldownTurns:4}]});
  cast('sk_i1');hit();
  check('首领打断',enemy.interruptedSkill==='heavy'&&!c.statusSystem.hasStatus(enemy.uid,'stun'));
  c.activeTurnActor={side:'enemy',id:enemy.uid};
  c._executeCurrentActorTurnAuto(state,members);
  check('首领改为普攻',enemy.skillCooldowns.heavy>0 && c.lastActionSummary.includes('攻击'));
}
{
  const {rt,enemy,c,h,allies,stats,runtime,cast,hit}=make('sk_oath');
  check('自动链接',rt.oathId===allies.slice().sort((a,b)=>stats(a).maxHp-stats(b).maxHp)[0].hero.id);
  const a=allies.find(a=>a.hero.id!==rt.oathId), ar=runtime(a);
  c.statusSystem.applyStatus(a.hero,'def_down',{guaranteed:true,sourceUnitId:enemy.uid});
  cast('sk_g1',a);
  check('转移净化',rt.oathId===a.hero.id&&!c.statusSystem.hasStatus(a.hero.id,'def_down'));
  cast('sk_a4',a);
  let hp=h.hp,ahp=a.hero.hp;
  hit(a);
  check('援护分担',h.hp<hp && a.hero.hp<ahp && rt.resource===1);
  cast('sk_g2',a);
  ahp=a.hero.hp;hit(a);
  check('一次代受',a.hero.hp===ahp && !rt.interceptId);
  rt.resource=3;hit();
  check('赠予一次格挡',ar.sharedBlock && hit(a).blocked && !ar.sharedBlock);
  a.hero.hp=1;const total=h.hp+1;cast('sk_g3',a);
  check('生命守恒',h.hp+a.hero.hp===total && a.hero.hp>1);
  a.hero.hp=1;enemy.atk=2000;hit(a);
  check('致命代受',a.hero.alive && rt.rescued);
  cast('sk_g1',a);hit(a);
  check('刷新链接不能重置救援',!a.hero.alive);
}
{
  const {cast,c,rt,h,members,enemy,state}=make('sk_oath');
  cast('sk_g4');h.hp=2;
  const hp=members.map(a=>a.hero.hp);
  enemy.activeSkills=[{id:'aoe',name:'群攻',targetType:'all_enemies',damageMultiplier:1}];
  c.activeTurnActor={side:'enemy',id:enemy.uid};
  c._executeCurrentActorTurnAuto(state,members);
  check('绝对守护群攻只积累一次',rt.resource===1 && h.hp===1 && members.every((a,i)=>a.hero===h || a.hero.hp===hp[i]));
  c._beginHeroTurn(state,h.id);
  check('绝对守护到期',!rt.absolute);
}
{
  const {cast,rt,h,m,allies,c,stats,runtime,state,enemy}=make('sk_light');
  cast('sk_a3');
  const shield=rt.shield;
  check('壁垒护盾',shield>=Math.round(stats(m).maxHp*.25));
  const a=allies[0];a.hero.hp=1;
  c._applyFinalHeroDamage(state,m,stats(m),100,'测试');
  check('实际吸收充能',rt.light===50 && a.hero.hp===1);
  c._applyFinalHeroDamage(state,m,stats(m),shield-100,'测试');
  check('破盾余辉',rt.light===shield*.5 && a.hero.hp===1+Math.round(shield*.15));
  cast('sk_a5',a);cast('sk_l3',a);
  check('复制护盾',rt.shield>0 && allies.every(t=>runtime(t).shield>0));
  const light=rt.light,hp=a.hero.hp;
  cast('sk_l2',a);
  check('灌注消耗一半',rt.light===light/2 && a.hero.hp>hp);
  const start=enemy.hp;
  cast('sk_l4');
  check('裁决消耗全部',rt.light===0 && enemy.hp<start);
  c._applyHeroShieldValue(m,a,100,2,'其他英雄护盾');
  c._applyFinalHeroDamage(state,m,stats(m),rt.shield-100,'测试');
  const prev=rt.light;
  c._applyFinalHeroDamage(state,m,stats(m),100,'测试');
  check('其他英雄施盾不充能',rt.light===prev);
}
{
  const {cast,allies,enemy,rt}=make('sk_iron');
  const a=allies[0];a.hero.hp=1;
  cast('sk_l2',a);cast('sk_l4');
  check('无圣光基础治疗及群伤',a.hero.hp>1 && enemy.hp<99999 && !rt.light);
}
{
  const {cast,rt,h,m,c,state,stats}=make('sk_light');
  cast('sk_a3');
  const first=rt.shield;
  c._beginHeroTurn(state,h.id);
  cast('sk_a5',m);
  const second=rt.shield-first;
  c._beginHeroTurn(state,h.id);
  c._beginHeroTurn(state,h.id);
  check('旧盾单独到期不误触余辉',rt.shield===second && rt.light===0);
  c._applyFinalHeroDamage(state,m,stats(m),second,'耗盾');
  check('新盾继续充能',rt.light===second/2);
}
{
  const {eng,h,c,rt,allies}=make('sk_oath');
  c.activeTurnActor={side:'hero',id:h.id};
  c._activeActorTurnStarted=true;
  const id=allies.at(-1).hero.id;
  check('无效目标不占回合',!eng.performPlayerAction('sk_a4',null,h.id).ok && c.activeTurnActor.id===h.id);
  check('手动选人',eng.performPlayerAction('sk_a4',null,id).ok && rt.oathId===id && rt.aidId===id);
}
for (const core of knightCores) for (const path of KNIGHT_PATHS) {
  const {eng,h,c,state}=make(core,50,false);
  h.equippedActiveIds=[...path.skills];
  eng.challengeNode(1);
  for(let i=0;i<180 && c.campaign.phase==='battle';i++) c.update(state,1);
  check(core+path.name+'自动战斗',state.roster.every(a=>Number.isFinite(a.hp)) && c.campaign.phase!=='battle');
}
check('16 个不同主动',new Set(knightActives).size===16);
console.log('Knight checks passed ('+checks+')');
