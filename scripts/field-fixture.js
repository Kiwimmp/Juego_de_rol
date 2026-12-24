import assert from 'node:assert/strict';
import { GameEngine } from '../src/GameEngine.js';
import { FIELD_PATHS } from '../src/data/fieldPaths.js';
import { SKILLS_MAP } from '../src/data/skills.js';
import { BALANCE_CONSTANTS } from '../src/data/formulas.js';
import { SKILL_ICON_MAP } from '../mobile-ui/gameIcons.js';
import { GAME_ICON_PATHS } from '../mobile-ui/gameIconsData.js';
import { getSkillVfxSpec, loadPixelfxModule } from '../mobile-ui/pixelVfx.js';
import { collectUnits } from '../src/systems/BattleGrid.js';

export function make(path,auto=false) {
  const id=Object.keys(FIELD_PATHS).find(k=>FIELD_PATHS[k].some(p=>p.id===path));
  const g=new GameEngine({seed:210,enablePersistence:false,campaign:true});
  g.init();
  const {state:s,combat:c}=g;
  let h=s.roster.find(a=>a.characterId===id);
  if(!h){h=g.party.createHero(s,id,1);s.roster.push(h);s.party.slots[0]=h.id;}
  assert.equal(h.level,1);
  assert.ok(g.equipKnightSkill(h.id,path+'_core').ok);
  assert.deepEqual(h.equippedActiveIds,[1,2,3,4].map(n=>path+n));
  assert.equal(g.stats.getCorePassiveSkill(h).id,path+'_passive');
  if(auto)for(const a of s.roster){a.level=10;g.party.onHeroLevelUp(a);}
  g.stats.recalculateAll(s);
  g.challengeNode(1);
  const ms=g.party.getActiveMembers(s),m=ms.find(a=>a.hero===h);
  const rt=c._ensureRuntime(h.id),st=g.stats.getHeroStats(h.id);
  if(!auto){
    ms.filter(a=>a!==m).forEach((a,i)=>Object.assign(c._ensureRuntime(a.hero.id),{gridRow:5,gridCol:i}));
    c.enemies.forEach((e,i)=>Object.assign(e,{gridRow:2,gridCol:2+i,hp:1e6,maxHp:1e6,atk:10,def:0,magicDef:0,critRate:0}));
    Object.assign(rt,{gridRow:3,gridCol:2,skillCooldowns:{}});
    h.hp=st.maxHp;
    g.setBattleMode('manual');
    c.activeTurnActor={side:'hero',id:h.id};
    c.awaitingPlayerAction=c._activeActorTurnStarted=true;
  }
  const [a,b,d]=c.enemies;
  const preview=(n,q)=>{c.activeTurnActor={side:'hero',id:h.id};return g.getSkillPreview(path+n,q);};
  function cast(n,q){
    const id=path+n;rt.skillCooldowns[id]=0;
    const p=preview(n,q);
    assert.ok(p.ok&&p.rangeInfo.targetInRange,id+' '+p.reason);
    const summary=c._executeHeroAction(s,m,st,ms,{type:'skill',skill:SKILLS_MAP[id]},q,'验证',false);
    assert.ok(summary.includes(SKILLS_MAP[id].name),summary);
    const units=collectUnits(c,ms);
    assert.equal(new Set(units.map(u=>u.row+','+u.col)).size,units.length,id+' 重叠');
    assert.ok(c.enemies.every(e=>Number.isFinite(e.hp))&&Number.isFinite(h.hp),id);
    return p;
  }
  return {g,c,s,m,ms,h,rt,st,a,b,d,cast,preview,f:rt.field,
    basic:(e=a)=>c._heroDealDamage(s,m,st,e,{skillMultiplier:1},null),
    take:()=>c._enemyDealDamage(s,a,m,{skillMultiplier:1},null),
    begin:()=>c._beginHeroTurn(s,h.id),end:()=>c._finishActorTurn(rt,h.id)};
}
export async function verify(id){
  for(const path of FIELD_PATHS[id]){
    for(const key of [path.passive,path.core,...path.skills]){
      assert.ok(GAME_ICON_PATHS[SKILL_ICON_MAP[key].key],key);
      const fx=await loadPixelfxModule(getSkillVfxSpec(key).fx);
      assert.ok(fx?.create||fx?.draw,key);
    }
    const {c,s,h}=make(path.id,true);
    for(let i=0;i<600&&c.campaign.phase==='battle';i++){
      c.update(s,BALANCE_CONSTANTS.TURN_STEP_SECONDS);
      assert.ok(c.enemies.every(e=>Number.isFinite(e.hp))&&Number.isFinite(h.hp));
    }
    assert.equal(c.campaign.phase,'result',path.name);
    assert.equal(c.terrain.length,0);
  }
  console.log(id+' • three paths, 12 skills, icons, FX and auto battles passed');
}
