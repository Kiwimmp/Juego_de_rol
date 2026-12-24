import { currentPath } from '../data/routes.js';
import { FIELD_PATHS, FIELD_SKILLS } from '../data/fieldPaths.js';
import { DAMAGE_SCALE } from '../data/formulas.js';
import { collectUnits, getHeroPosition, getEnemyPosition, inBounds, manhattan, shapeCells, unitAtCell, setUnitPosition, contains, pos, same, step } from './BattleGrid.js';

const fields=c=>c.fieldMembers||[];
const stats=(c,m)=>c.statSystem.getHeroStats(m.hero.id);
const runtime=(c,m)=>c._ensureRuntime(m.hero.id);
const owner=(c,id)=>fields(c).find(m=>m.hero.id===id);
const enemies=c=>c.enemies.filter(e=>e.alive);
const at=getEnemyPosition;
const inArea=(c,cells)=>enemies(c).filter(e=>contains(cells,at(e)));
const live=c=>fields(c).filter(m=>m.hero.alive);
const stacks=(e,key)=>e?.marks?.[key]?.count||0;
const fireAt=(c,p)=>c.terrain?.some(t=>t.kind==='fire'&&same(t,p));
const source=(c,m)=>({side:'hero',id:m.hero.id,member:m,stats:stats(c,m)});
const pathOf=m=>FIELD_PATHS[m?.hero.characterId]?currentPath(m.hero)?.id:null;
function mark(e,key,m,cap=1,turns=3,n=1) {
  e.marks??={};
  const count=Math.min(cap,stacks(e,key)+n);
  e.marks[key]={count,turns,owner:m.hero.id};
  return count;
}

export function clear(c) {
  for(const m of fields(c)){
    const rt=c.heroRuntime[m.hero.id], f=rt?.field;
    if(f?.baseHp){
      const st=stats(c,m);
      if(st){st.maxHp=f.baseHp;m.hero.hp=Math.min(m.hero.hp,st.maxHp);}
    }
    if(rt) delete rt.field;
  }
  for(const e of c.enemies||[])delete e.marks;
  c.terrain=[]; c.fieldMembers=[]; c.fieldState=null;
}
export function setup(c,state,members,newBattle=true) {
  if(newBattle)clear(c);
  c.terrain=[];c.fieldMembers=members;c.fieldState=state;
  for(const m of members){
    const path=pathOf(m);
    if(!path)continue;
    const rt=runtime(c,m);
    rt.field={path,baseHp:rt.field?.baseHp,mountain:rt.field?.mountain||0,cd:[],pushed:[],retaliated:[]};
  }
  c.fieldRooted=u=>{
    if(u.side==='enemy')return live(c).some(m=>runtime(c,m).field?.gravity&&contains(shapeCells('square',getHeroPosition(c,m)),u));
    const m=owner(c,u.id);
    if(!m)return false;
    const p=pathOf(m);
    return p==='wc_b'||p==='wc_t'||(p==='wc_r'&&m.hero.hp<stats(c,m).maxHp*.4);
  };
  c.statusSystem.fieldImmune=(id,status,hard)=>{
    const m=owner(c,id), p=pathOf(m);
    return p==='wc_b'&&status==='stun'||hard&&(p==='wc_r'&&m.hero.hp<stats(c,m).maxHp*.4||p==='wc_t'&&runtime(c,m).field?.gravity);
  };
}

function magic(c,m){return Math.round(stats(c,m).magicAtk*(1+.1*(runtime(c,m).field?.spring||0)));}
function spring(c,m){
  const f=runtime(c,m).field;
  if(f?.path==='td_m'){f.spring=Math.min(3,(f.spring||0)+1);f.fresh=2;}
}
function shield(c,m,target,value,cap=Infinity){
  const max=cap-(runtime(c,target).shield||0);
  if(max<=0||value<=0)return;
  const amount=Math.min(value,max/(1+(stats(c,m).shieldPower||0)));
  if(c._applyHeroShieldValue(target,m,amount,2,'流派护盾')>0)spring(c,m);
}
function heal(c,m,target,value,overflow=false){
  if(value<=0||!target.hero.alive)return;
  const meter=c.heroMeters[m.hero.id], before=meter.overheal||0;
  c._applyHeroHeal(c.fieldState,m,{...stats(c,m),critRate:0},target,{name:'流派恢复',healMaxHpRatio:value/stats(c,target).maxHp});
  if(overflow)shield(c,m,target,(meter.overheal||0)-before);
  spring(c,m);
}
function damage(c,m,e,mult,skill,pen=0,hp=false,crit=0) {
  if(!e?.alive||!mult)return;
  const st=stats(c,m);
  const a={...st,magicAtk:magic(c,m),critRate:(st.critRate||0)+crit};
  if(hp)a.atk=st.maxHp/DAMAGE_SCALE;
  if(pathOf(m)==='wc_r')mult*=1+.05*Math.floor(10*(st.maxHp-m.hero.hp)/st.maxHp);
  return c._heroDealDamage(c.fieldState,m,a,e,{skillMultiplier:mult,armorPen:pen,sourceType:'field',
    damageType:m.hero.characterId.endsWith('_mage')?'magic':'physical'},skill);
}
function detonate(c,m,e,n,skill){
  const bone=pathOf(m)==='wc_b', key=bone?'bone':'blood', cap=bone?5:3;
  const boosted=skill?.id==='wc_b4';
  if(mark(e,key,m,cap,3,n)<cap)return;
  delete e.marks[key];
  const hp=stats(c,m).maxHp;
  damage(c,m,e,bone ? .16*(boosted?1.3:1):.1,skill,bone ? .3:0,true);
  if(bone)mark(e,'weaken',m,1,1);
  if(!bone||boosted)heal(c,m,m,bone ? .08*hp:.15*Math.max(0,hp-m.hero.hp));
}
function burn(c,m,e){
  if(!e.alive)return;
  const old=stacks(e,'burn');
  if(mark(e,'burn',m,5)===5&&old<5)spread(c,e);
}
export function spread(c,e){
  const m=owner(c,e.marks?.burn?.owner);
  if(m)for(const other of enemies(c))if(manhattan(at(e),at(other))===1)burn(c,m,other);
}
function periodic(c,e,key){
  const m=owner(c,e.marks?.[key]?.owner);
  if(m){
    const bonus=1+(stats(c,m).dotDamageBonus||0);
    const resist=1-Math.min(.75,Math.max(0,e.dotDamageReduction||0));
    damage(c,m,e,stacks(e,key)*(key==='burn' ? .15 : .2)*bonus*resist,null);
  }
}
function quake(c,m){
  runtime(c,m).field.recovery=2;
  for(const e of inArea(c,shapeCells('cross',getHeroPosition(c,m))))damage(c,m,e,.09,null,0,true);
}
function move(c,m,to,kind='charge'){
  const units=collectUnits(c,fields(c)), me=units.find(u=>u.id===m.hero.id);
  if(!me||!inBounds(to.row,to.col)||unitAtCell(units,to.row,to.col))return false;
  const from=pos(me);
  setUnitPosition(c,me,to.row,to.col);
  runtime(c,m).movedThisTurn=true;
  c._recordGridEvent({kind,side:'hero',id:me.id,from,to,path:[from,to],moved:[{side:'hero',id:me.id,from,to}]});
  return true;
}
function shift(c,m,e,origin,kind='push',distance=1,skill=null,destination=null){
  if(!e.alive)return {};
  const units=collectUnits(c,fields(c)), u=units.find(t=>t.id===e.uid);
  if(!u||c.fieldRooted(u))return {};
  const from=pos(u),path=[from];
  let to=from, collided=null;
  for(let i=0;i<distance;i++){
    const q=destination|| (kind==='wave'?{row:to.row-1,col:to.col}:step(to,origin,kind==='pull'?1:-1));
    if(same(q,to))break;
    const blocker=unitAtCell(units,q.row,q.col);
    if(blocker||!inBounds(q.row,q.col)){
      collided={side:'enemy',id:u.id,...to,blocker:blocker?{side:blocker.side,id:blocker.id,...pos(blocker)}:null,wall:!blocker};
      break;
    }
    to=q;path.push(q);
  }
  const moved=!same(from,to)?[{side:'enemy',id:u.id,from,to}]:[];
  setUnitPosition(c,u,to.row,to.col);
  if(collided)c._applyGridCollision(c.fieldState,source(c,m),skill,{
    collided:collided.blocker?.side==='enemy'?collided:{...collided,blocker:null},moved,path});
  c._recordGridEvent({kind:kind==='pull'?'pull':'push',target:{side:'enemy',id:u.id},moved,path,collided});
  if(moved.length&&pathOf(m)==='td_s'){
    mark(e,'mist',m,1,2);
    const f=runtime(c,m).field;
    if(!f.healed){
      f.healed=true;
      const low=live(c).sort((a,b)=>a.hero.hp/stats(c,a).maxHp-b.hero.hp/stats(c,b).maxHp)[0];
      if(low)heal(c,m,low,magic(c,m)*.3*DAMAGE_SCALE);
    }
  }
  return {collided,moved};
}
export function gridEvent(c,event){
  if(!fields(c).length)return;
  const ids=new Set();
  for(const d of event.moved||[event]){
    if(d.side!=='enemy'||!d.to)continue;
    const e=enemies(c).find(e=>e.uid===d.id);
    if(!e)continue;
    for(const p of event.path?.slice(1)||[d.to]){
      const fire=c.terrain.find(t=>t.kind==='fire'&&same(t,p)),m=owner(c,fire?.owner);
      if(m)damage(c,m,e,.25,null);
    }
    if(event.kind==='push')ids.add(e.uid);
  }
  if(event.collided){
    for(const u of [event.collided,event.collided.blocker])if(u?.side==='enemy')ids.add(u.id);
  }
  for(const m of live(c))if(pathOf(m)==='td_t')for(const e of enemies(c))if(ids.has(e.uid))mark(e,'drown',m,4);
}

function reduce(rt,type,n,id){
  const cds=rt.skillCooldowns;
  let keys=Object.keys(cds).filter(k=>cds[k]>0).sort((a,b)=>cds[b]-cds[a]);
  if(type==='longest')keys=keys.slice(0,1);
  if(type==='single')keys=[id];
  for(const k of keys)cds[k]=Math.max(0,(cds[k]||0)-n);
}
export function flush(rt){
  if(rt.field)for(const args of rt.field.cd.splice(0))reduce(rt,...args);
}
function combo(f,e,skill){
  const old=f.last===e.uid?f.combo||0:0;
  f.last=e.uid;f.combo=Math.min(5,old+1);
  if([2,4].includes(old)&&!f.reduced){
    f.reduced=true;f.cd.push(['all',1]);
    if(skill?.id==='gd_w3')f.followUp=2;
  }
}
function hit(c,m,e,mult,skill=null,near=false){
  if(!e?.alive)return;
  const rt=runtime(c,m), f=rt.field, path=f.path, id=skill?.id;
  const d=near?1:manhattan(getHeroPosition(c,m),at(e)), hp=path.startsWith('wc_')&&!!skill;
  let pen=0, crit=0;
  if(path==='gd_w'){
    if(d===1){mult*=1.25;pen=.2;}
    if(f.last===e.uid)mult*=1+.08*f.combo;
  }else if(path==='gd_h'){
    if(d>=2&&d<=3)crit=.2;
    mult*=1+stacks(e,'lock')*.06;
  }else if(path==='gd_c'){
    if(d>=2&&d<=4)mult*=1+d*.08;
    if(f.last!==e.uid){f.last=e.uid;f.combo=0;}
    if(f.combo===2){
      pen=.3;f.combo=0;
      if(!f.reduced){f.cd.push(['all',1]);f.reduced=true;}
    }
    f.combo++;
  }else if(path==='fl_b'&&skill){
    mult*=1+.09*(f.heat||0);if(f.pen)pen=.3;
  }
  const result=damage(c,m,e,mult*(skill?.dmgScale||1),skill,pen,hp,crit);
  if(!result)return;
  if(path==='wc_b'||path==='wc_r'){
    const bonus=f.extra||f.bloodBonus&&!f.bloodTargets?.has(e.uid);
    detonate(c,m,e,bonus?2:1,skill);
    if(f.bloodBonus)(f.bloodTargets??=new Set()).add(e.uid);
  }
  if(path==='gd_w'){
    if(d>=2&&d<=3){mark(e,'flaw',m,3,2);f.light=2;}
    combo(f,e,skill);
  }
  if(path==='gd_h'){
    if(d===1)shield(c,m,m,result.effective*.15,stats(c,m).maxHp*.3);
    for(const t of c.enemies)if(t!==e&&t.marks)delete t.marks.lock;
    const old=stacks(e,'lock'), n=mark(e,'lock',m,5,3,f.extra?2:1);
    if([3,5].some(v=>old<v&&n>=v))f.cd.push(['longest',2]);
  }
  if(path==='gd_c'&&d===1&&!f.pushed.includes(e.uid)){
    f.pushed.push(e.uid);shift(c,m,e,getHeroPosition(c,m),'push',1,skill);
  }
  if(path==='fl_i'&&skill&&id!=='fl_i4')burn(c,m,e);
  if(path==='td_m'&&skill)mark(e,'wet',m,5);
  f.extra=false;
  return result;
}
function splash(c,m,e,skill){
  const f=runtime(c,m).field;
  if(!f.shell||!e)return;
  f.shell=false;
  for(const t of enemies(c))if(manhattan(at(t),at(e))===1)damage(c,m,t,.4,skill);
}
export function basic(c,m,e){
  const res=hit(c,m,e,1);splash(c,m,e);flush(runtime(c,m));return res;
}

function place(c,m,kind,cells,turns,skill){
  for(const p of cells){
    const t=c.terrain.find(t=>t.kind===kind&&same(t,p));
    const data={...pos(p),kind,owner:m.hero.id,turns,skill};
    if(t)Object.assign(t,data);else c.terrain.push(data);
  }
  if(kind!=='fire')return;
  const connected=new Set(c.terrain.filter(t=>t.kind==='fire'&&contains(cells,t)));
  for(const t of connected){
    t.turns=2;
    for(const n of c.terrain)if(n.kind==='fire'&&manhattan(n,t)===1)connected.add(n);
  }
}
function tickGround(c,m){
  const tiles=c.terrain.filter(t=>t.owner===m.hero.id);
  // Expire existing tiles before eruptions renew connected fire.
  for(const t of tiles)t.turns--;
  for(const t of tiles){
    if(t.kind==='volcano'){
      const around=shapeCells('square',t).filter(p=>!c.terrain.some(o=>o.kind==='volcano'&&same(o,p)));
      const cells=[];
      while(around.length&&cells.length<2)cells.push(...around.splice(c.rng.int(0,around.length-1),1));
      place(c,m,'fire',cells,2,t.skill);
      c._recordGridEvent({kind:'terrain',fx:'fire/flame-pillar',cells});
    }
  }
  for(const kind of ['shower','current','rain']){
    const cells=tiles.filter(t=>t.kind===kind);
    if(!cells.length)continue;
    const skill=cells[0].skill;
    const affected=inArea(c,cells);
    c._recordGridEvent({kind:'terrain',fx:kind==='shower'?'fire/fireball':kind==='current'?'water/wave-crash':'water/rain-splash',
      cells:affected.map(e=>pos(at(e)))});
    for(const e of affected){
      hit(c,m,e,FIELD_SKILLS[skill.id].mult,skill);
      if(kind==='current')shift(c,m,e,null,'wave',1,skill);
    }
    if(kind==='rain')for(const a of live(c))if(contains(cells,getHeroPosition(c,a)))heal(c,m,a,magic(c,m)*.4*DAMAGE_SCALE*(skill.healScale||1));
  }
  c.terrain=c.terrain.filter(t=>t.turns>0);
}
export function begin(c,m,rt){
  const f=rt.field;if(!f||!m)return;
  f.reduced=false;f.pushed=[];f.retaliated=[];f.wallHit=false;f.extra=false;
  f.immobile=!!f.overload;f.overload=false;f.moves=f.mobile?1:0;f.moveRange=f.mobile?2:1;
  for(const k of ['gravity','wall','guard','recovery','unyielding','mobile','tideWall','fresh','light'])if(f[k])f[k]--;
  if(!f.fresh)f.spring=0;
  if(f.path==='fl_s'&&fireAt(c,getHeroPosition(c,m)))heal(c,m,m,.05*stats(c,m).maxHp);
  tickGround(c,m);
}
export function end(c,rt,id){
  if(!rt||!c.fieldState)return;
  const m=owner(c,id),f=rt.field;
  if(m&&m.hero.alive&&f){
    if(f.path==='wc_t'&&!rt.movedThisTurn){
      const st=stats(c,m);
      f.baseHp??=st.maxHp;f.mountain=Math.min(3,f.mountain+1);
      st.maxHp=Math.round(f.baseHp*(1+.08*f.mountain));
      heal(c,m,m,.05*st.maxHp);
    }
    if(f.path==='td_t'&&enemies(c).filter(e=>stacks(e,'drown')).length>=2){
      const ids=Object.keys(rt.skillCooldowns).filter(k=>rt.skillCooldowns[k]>0);
      if(ids.length)reduce(rt,'single',1,c.rng.pick(ids));
    }
    f.immobile=false;f.extra=false;
  }else if(rt.uid&&rt.alive){
    const tile=c.terrain.find(t=>t.kind==='fire'&&same(t,at(rt))),caster=owner(c,tile?.owner);
    if(caster)damage(c,caster,rt,.25,null);
    periodic(c,rt,'burn');periodic(c,rt,'drown');
    for(const [key,v] of Object.entries(rt.marks||{}))if(--v.turns<=0)delete rt.marks[key];
  }
}
export function defense(c,m){
  const f=runtime(c,m).field;
  if(f?.wall)return .3;
  if(f?.guard)return .2;
  return f?.path==='fl_s'&&fireAt(c,getHeroPosition(c,m)) ? .25:0;
}
export function attacked(c,m,e,shieldBefore){
  const f=runtime(c,m).field;
  if(!f||!m.hero.alive||!e.alive)return;
  if(f.wall&&!f.retaliated.includes(e.uid)){f.retaliated.push(e.uid);detonate(c,m,e,1,null);}
  if(f.path==='wc_t'){
    f.hits=((f.hits||0)+1)%4;
    if(!f.hits)quake(c,m);
  }
  if(f.tideWall&&shieldBefore&&!f.wallHit&&manhattan(at(e),getHeroPosition(c,m))===1){
    f.wallHit=true;shift(c,m,e,getHeroPosition(c,m));
  }
}
export function cast(c,m,skill,plan){
  const rt=runtime(c,m),f=rt.field,id=skill.id,def=FIELD_SKILLS[id], me=getHeroPosition(c,m);
  const {center,points,areaCells:cells}=plan, st=stats(c,m), power=magic(c,m)*DAMAGE_SCALE;
  if(['fl_s3','fl_i3','td_m3','td_t3'].includes(id))c._turnActions.push({
    kind:'terrain',targetSide:'cell',targetId:center.row+','+center.col,amount:0,
  });
  const targets=plan.targets.map(u=>c.enemies.find(e=>e.uid===u.id));
  const primary=targets.find(e=>e.uid===plan.targetUid)||targets[0];
  const allies=live(c).filter(a=>contains(cells,getHeroPosition(c,a)));
  const strike=(e,x=def.mult,near=false)=>hit(c,m,e,x,skill,near);
  const all=()=>targets.forEach(e=>strike(e));
  const ground=kind=>place(c,m,kind,cells,3,skill);
  const push=e=>shift(c,m,e,me,'push',1,skill);
  const pull=(e,p=center)=>shift(c,m,e,p,'pull',1,skill);
  f.healed=false;
  f.bloodBonus=id!=='wc_r2'&&f.path==='wc_r'&&f.extra;
  if(f.bloodBonus)f.extra=false;
  if(points.length)f.light=0;
  if(f.path==='td_m'&&targets.some(e=>stacks(e,'wet')>=3)&&!f.reduced){
    heal(c,m,m,power*.25);f.reduced=true;f.cd.push(['single',1,id]);
  }
  switch(id){
    case 'wc_b1': case 'td_m1': strike(primary);strike(primary);break;
    case 'wc_b2': f.wall=2;break;
    case 'wc_b3':
      for(const q of points){
        const units=collectUnits(c,fields(c)),u=unitAtCell(units,q.row,q.col);
        if(u?.side==='enemy'){
          const space=shapeCells('cross',q).filter(p=>!unitAtCell(units,p.row,p.col)).sort((a,b)=>Number(contains(points,a))-Number(contains(points,b)))[0];
          if(!space)break;
          shift(c,m,u.ref,me,'push',1,skill,space);
          c._applyGridCollision(c.fieldState,source(c,m),skill,{collided:{side:'enemy',id:u.id,...q}});
        }
        if(!move(c,m,q))break;
      }
      all();break;
    case 'wc_r2': m.hero.hp=Math.max(1,m.hero.hp-Math.round(.12*m.hero.hp));f.extra=true;
      if(rt.moveUsed)rt.moveUsed=false;else f.moves=(f.moves||0)+1;break;
    case 'wc_r3': all();targets.forEach(push);f.guard=2;break;
    case 'wc_r4': for(let i=0;i<3;i++)all();f.unyielding=1;break;
    case 'wc_t2': f.gravity=2;break;
    case 'wc_t3': move(c,m,center);all();targets.forEach(e=>pull(e));break;
    case 'wc_t4': for(const e of targets)if(at(e).row<me.row)strike(e);quake(c,m);break;
    case 'gd_w1': move(c,m,center);strike(primary);strike(primary);break;
    case 'gd_w2': case 'gd_c1': {
      const back=step(me,at(primary),-1);
      strike(primary);
      if(id==='gd_w2'&&push(primary).collided){combo(f,primary,skill);f.followUp=1;}
      if(!move(c,m,back,'recoil')&&id==='gd_c1')shield(c,m,m,st.maxHp*.1);
      break;
    }
    case 'gd_w3':move(c,m,points[0]);strike(primary);break;
    case 'gd_w4':{
      const seen=new Set();
      for(const p of points){
        move(c,m,p);
        for(const e of inArea(c,shapeCells('square',p))){
          strike(e,def.mult,p===points.at(-1)&&seen.has(e.uid));seen.add(e.uid);
        }
      }
      break;
    }
    case 'gd_h1':strike(primary);if(manhattan(me,center)===1)strike(primary,.55);break;
    case 'gd_h2':move(c,m,points[0]);f.extra=true;break;
    case 'gd_h3':{
      const stagger=stacks(primary,'lock')>=2;
      if(points.length)move(c,m,points[0]);strike(primary);
      if(stagger)c.statusSystem.applyStatus(primary,'gunblade_imbalance',{sourceUnitId:m.hero.id,duration:1,guaranteed:true});
      break;
    }
    case 'gd_h4':
      for(let i=0;i<3&&primary.alive;i++){
        const units=collectUnits(c,fields(c));
        const p=points[i]||shapeCells('cross',center).find(q=>!unitAtCell(units,q.row,q.col));
        if(p)move(c,m,p);strike(primary);
      }
      f.followUp=2;break;
    case 'gd_c2':move(c,m,center);shield(c,m,m,st.maxHp*.15);f.shell=true;break;
    case 'gd_c3':all();for(const e of targets)if(!f.pushed.includes(e.uid))push(e);f.followUp='side';break;
    case 'gd_c4':for(const e of targets){strike(e);strike(e);}f.mobile=2;break;
    case 'fl_i1':for(const e of targets)strike(e,e===primary?1:.3);break;
    case 'fl_i2':{
      const duration=primary.marks.burn.turns;
      periodic(c,primary,'burn');
      if(primary.alive){burn(c,m,primary);primary.marks.burn.turns=Math.max(3,duration+1);}
      break;
    }
    case 'fl_i3':ground('shower');break;
    case 'fl_i4':for(const e of targets){strike(e,1.6+.4*stacks(e,'burn'));if(e.marks)delete e.marks.burn;}break;
    case 'fl_b2':f.pen=true;break;
    case 'fl_b3':strike(primary);push(primary);break;
    case 'fl_b4':for(const e of targets)strike(e,2.1+(same(at(e),center) ? .4:0));break;
    case 'fl_s1':place(c,m,'fire',cells,2,skill);all();break;
    case 'fl_s2':c.terrain=c.terrain.filter(t=>t.kind!=='fire'||!contains(cells,t));shield(c,m,m,cells.length*.1*st.maxHp);break;
    case 'fl_s3':ground('volcano');break;
    case 'fl_s4':{
      const seen=new Set();
      for(const t of c.terrain.filter(t=>t.kind==='fire'))for(const e of inArea(c,shapeCells('cross',t))){
        strike(e,seen.has(e.uid) ? .5:1);seen.add(e.uid);
      }
      c.terrain=c.terrain.filter(t=>t.kind!=='fire');break;
    }
    case 'td_s1':strike(primary);pull(primary,me);break;
    case 'td_s2':
      shield(c,m,allies.find(a=>same(getHeroPosition(c,a),center)),power*1.1);
      for(const e of targets){
        const units=collectUnits(c,fields(c));
        const q=shapeCells('cross',center).find(p=>!unitAtCell(units,p.row,p.col));
        if(q)shift(c,m,e,center,'pull',1,skill,q);strike(e);
      }
      break;
    case 'td_s3':case 'td_s4':
      for(const e of targets){pull(e);strike(e);if(id==='td_s3')mark(e,'mist',m,1,2);}
      if(id==='td_s4')for(const a of allies)heal(c,m,a,power*1.2*(skill.healScale||1),true);
      break;
    case 'td_t1':case 'td_t4':
      all();
      for(const e of targets.sort((a,b)=>a.gridRow-b.gridRow))shift(c,m,e,me,'wave',id==='td_t4'?2:1,skill);
      if(id==='td_t4')for(const e of targets)periodic(c,e,'drown');
      break;
    case 'td_t2':shield(c,m,m,power);f.tideWall=2;break;
    case 'td_t3':ground('current');break;
    case 'td_m2':
      for(const a of allies){heal(c,m,a,power*.8);shield(c,m,a,power*.8);}
      for(const e of targets)mark(e,'wet',m,5,3,2);
      break;
    case 'td_m3':ground('rain');break;
    case 'td_m4':{
      const n=stacks(primary,'wet');all();
      for(let i=0;i<n;i++)strike(primary,.35);
      break;
    }
    default:all();
  }
  f.bloodBonus=false;f.bloodTargets=null;
  if(f.path==='fl_b'){
    f.heat=(f.heat||0)+1+Number(!rt.movedThisTurn)+Number(id==='fl_b2');
    if(id!=='fl_b2')f.pen=false;
    if(f.heat>=6){f.heat=0;f.overload=true;f.cd.push(['all',Infinity]);}
  }
  if(f.path==='td_s'){
    if(f.flow===3){f.flow=0;f.cd.push(['single',2,id]);}else f.flow=(f.flow||0)+1;
  }
  if(id!=='gd_c2')splash(c,m,primary,skill);
  return {ok:true,didAttack:!!def.mult&&!!targets.length};
}

const names={burn:'灼烧',weaken:'碎骨虚弱',bone:'碎骨印记',blood:'血印',mist:'水雾',lock:'锁定',flaw:'破绽',wet:'潮湿',drown:'溺水'};
export function statusChips(e){
  return Object.entries(e.marks||{}).map(([k,v])=>({name:names[k],statusId:k,category:['burn','drown'].includes(k)?'dot':'debuff',stacks:v.count,remainingTurns:v.turns}));
}
export function resource(c,rt){
  const f=rt.field;if(!f)return rt.resource||0;
  const byMark=k=>Math.max(0,...enemies(c).map(e=>stacks(e,k)));
  return ({wc_b:byMark('bone'),wc_r:byMark('blood'),wc_t:f.hits,gd_w:f.combo,gd_h:byMark('lock'),gd_c:f.combo,
    fl_i:byMark('burn'),fl_b:f.heat,fl_s:c.terrain.filter(t=>t.kind==='fire').length,
    td_s:f.flow,td_t:byMark('drown'),td_m:f.spring})[f.path]||0;
}
