import { knightCore, allySkills, otherOnly } from '../data/knight.js';
import { DAMAGE_SCALE } from '../data/formulas.js';
import { SKILLS_MAP } from '../data/skills.js';
import { alliesBehindCaster, getGridShapeSpec } from './BattleGrid.js';

const isKnight=m=>m.hero.characterId==='shield_knight';
const stats=(c,m)=>c.statSystem.getHeroStats(m.hero.id);
const runtime=(c,m)=>c._ensureRuntime(m.hero.id);
const fraction=(c,m)=>m.hero.hp/stats(c,m).maxHp;
const alive=members=>members.filter(m=>m.hero.alive);
const lowest=(c,members)=>alive(members).sort((a,b)=>fraction(c,a)-fraction(c,b))[0];

export function startKnights(c,members) {
  for (const m of members.filter(isKnight)) {
    const rt=runtime(c,m);
    if (rt.knightReady) continue;
    rt.knightReady=true;
    rt.light=0;
    rt.oathId=knightCore(m.hero)==='sk_oath' ? alive(members).filter(a=>a.hero.id!==m.hero.id)
      .sort((a,b)=>stats(c,a).maxHp-stats(c,b).maxHp)[0]?.hero.id : null;
  }
}

export function tickKnight(rt) {
  for (const key of ['fortress','roar','absolute','aidTurns'])
    if (rt[key]>0) rt[key]--;
}

export function knightTargets(c,members,m,id) {
  if (!allySkills.includes(id)) return [];
  let targets=alive(members).filter(a=>!otherOnly.includes(id)||a.hero.id!==m.hero.id);
  // 4×5 轻战棋：带 gridShape:'behind' 的保护类技能优先选「身后同行」队友；无命中时回退常规选人
  const shapeSpec=getGridShapeSpec(SKILLS_MAP[id]);
  if (shapeSpec?.shape==='behind') {
    const behind=alliesBehindCaster(c,members,m,{steps:shapeSpec.steps??1,sameRow:shapeSpec.sameRow!==false});
    const shaped=targets.filter(a=>behind.includes(a));
    if (shaped.length) targets=shaped;
  }
  if (id==='sk_l3') return targets.filter(a=>runtime(c,a).shield>0).sort((a,b)=>runtime(c,b).shield-runtime(c,a).shield);
  const chosen=runtime(c,m).chosenId;
  return targets.sort((a,b)=>fraction(c,a)-fraction(c,b) ||
    Number(b.hero.id===chosen)-Number(a.hero.id===chosen));
}

function note(c,m,text,amount=0,kind='buff') {
  c._turnActions?.push({kind,targetSide:'hero',targetId:m.hero.id,targetName:m.hero.name,note:text,amount});
}

function heal(c,m,target,amount,label) {
  if (!target?.hero.alive || amount<=0) return;
  const mods=c.statusSystem.getEffectiveModifiers(target.hero.id);
  const gain=Math.max(0,Math.min(stats(c,target).maxHp-target.hero.hp,
    Math.round(amount*(1-(mods.healingReceivedDownPct||0)))));
  target.hero.hp+=gain;
  c.heroMeters[m.hero.id].healing+=gain;
  if (gain) note(c,target,label,gain,'heal');
}

// 盾按施加顺序吸收，只有骑士本人施加的部分会产生圣光。
export function recordShield(rt,previous,owner,turns) {
  const added=rt.shield-previous;
  if (added<=0) return;
  const layers=rt.knightLayers ||= [];
  const missing=previous-layers.reduce((n,x)=>n+x.left,0);
  if (missing>0) layers.push({left:missing,turns:rt.shieldTimer||1});
  layers.push({left:added,initial:added,owner,turns});
}
// 每面盾单独计时，旧盾到期不触发余辉。
export function tickShields(rt) {
  const layers=rt.knightLayers;
  if (!layers?.some(l=>l.owner)) return false;
  rt.knightLayers=layers.filter(l=>--l.turns>0);
  rt.shield=rt.knightLayers.reduce((n,l)=>n+l.left,0);
  rt.shieldTimer=Math.max(0,...rt.knightLayers.map(l=>l.turns));
  return true;
}

export function absorbLight(c,state,rt,amount) {
  while (amount>0 && rt.knightLayers?.length) {
    const layer=rt.knightLayers[0];
    const used=Math.min(amount,layer.left);
    amount-=used;
    layer.left-=used;
    if (!layer.left) rt.knightLayers.shift();
    if (!layer.owner) continue;
    const members=c.party.getActiveMembers(state);
    const m=members.find(a=>a.hero.id===layer.owner && a.hero.alive);
    if (!m || knightCore(m.hero)!=='sk_light') continue;
    const source=runtime(c,m);
    source.light=Math.min(Math.floor(stats(c,m).maxHp*.4),(source.light||0)+used*.5);
    if (!layer.left) heal(c,m,lowest(c,members),layer.initial*.15,'圣光余辉');
  }
}

function control(c,m,e,id,duration,chance=1) {
  if (!e?.alive || (id==='stun' && e.isBoss)) return false;
  return c.statusSystem.applyStatus(e,id,{sourceUnitId:m.hero.id,casterStats:stats(c,m),targetStats:e,
    duration,baseChance:chance,guaranteed:chance===1}).ok;
}
function stagger(c,m,e) {
  if (!e?.alive) return;
  e.stagger=(e.stagger||0)+1;
  e.staggerTurns=3;
  if (e.stagger<2) return;
  e.stagger=0;
  if (!e.isBoss) control(c,m,e,'stun',1);
  else {
    const intent=c.predictEnemyIntent(e);
    if (intent.interruptible) {
      // 反击发生在敌人出招中，只中止剩余目标，不把打断延迟到下一次行动。
      if (c.resolveGains) e.stopAttack=true;
      else e.interruptedSkill=intent.skillId;
    }
  }
}

// 一次敌人行动中，群攻与多次替伤共用一次坚毅增长机会。
export function blockHit(c,state,m,enemy) {
  const rt=runtime(c,m);
  const knight=isKnight(m);
  const ready=knight && (rt.resource>=3 || rt.roar);
  if (!ready && !rt.sharedBlock) {
    if (knight && !c.resolveGains?.has(m.hero.id)) {
      c.resolveGains?.add(m.hero.id);
      rt.resource=Math.min(3,(rt.resource||0)+1);
    }
    return false;
  }
  rt.sharedBlock=false;
  note(c,m,'完美格挡');
  if (knight) {
    rt.resource=0;
    rt.roar=0;
    c.resolveGains?.add(m.hero.id);
    const core=knightCore(m.hero);
    if (core==='sk_oath' && rt.oathId) c._ensureRuntime(rt.oathId).sharedBlock=true;
    if (core==='sk_iron' || rt.fortress) {
      for (const e of rt.fortress ? c.enemies : [enemy]) {
        if (e.alive) c._heroDealDamage(state,m,stats(c,m),e,
          {skillMultiplier:0,defScaling:1.5,sourceType:'counter',skillName:'盾牌反击'},null);
      }
      if (core==='sk_iron') stagger(c,m,enemy);
    }
  }
  return true;
}

export function redirectKnight(c,state,target,enemy,damage,label) {
  const k=c.party.getActiveMembers(state).find(m=>isKnight(m)&&m.hero.alive&&m.hero.id!==target.hero.id);
  if (!k || !damage) return damage;
  const rt=runtime(c,k), tr=runtime(c,target), id=target.hero.id;
  const linked=rt.oathId===id && knightCore(k.hero)==='sk_oath';
  const intercept=rt.interceptId===id;
  let ratio=linked ? .3 : 0;
  if (rt.aidTurns && rt.aidId===id) ratio=.5;
  if (rt.absolute || intercept) ratio=1;
  if (intercept && !rt.absolute) rt.interceptId=null;
  let part=Math.round(damage*ratio);
  if (linked && !rt.rescued && damage-part>=target.hero.hp+(tr.shield||0)) {
    rt.rescued=true;
    part=damage;
    note(c,k,'誓约救援');
  }
  if (part>0 && !blockHit(c,state,k,enemy))
    c._applyFinalHeroDamage(state,k,stats(c,k),part,label,true);
  return damage-part;
}

export function castKnight(c,state,ctx,enemies) {
  const {member:m,rt,skill:s,heroStats:st,activeMembers}=ctx;
  const targets=knightTargets(c,activeMembers,m,s.id);
  const target=targets.find(a=>a.hero.id===s.allyId)||targets[0];
  const team=alive(activeMembers);
  const clean=()=>c.statusSystem.dispelStatuses(target.hero.id,{maxCount:1,harmfulOnly:true,sourceUnitId:m.hero.id});
  const shield=(a,value)=>c._applyHeroShieldValue(a,m,value,3,s.name);
  const hit=(e,mul)=>c._heroDealDamage(state,m,st,e,{skillMultiplier:mul,sourceType:'action',element:s.element},s);
  const light=(rt.light||0)>=1 ? rt.light : 0;
  if (target && ['sk_a4','sk_g1','sk_g2'].includes(s.id)) {
    rt.chosenId=target.hero.id;
    if (knightCore(m.hero)==='sk_oath') rt.oathId=target.hero.id;
  }
  switch(s.id) {
    case 'sk_a1':
      hit(enemies[0],s.damageMultiplier);
      control(c,m,enemies[0],'stun',1,.5);
      break;
    case 'sk_a2':
      control(c,m,enemies[0],'taunt',2);
      rt.resource=Math.min(3,(rt.resource||0)+1);
      break;
    case 'sk_a4': rt.aidId=target.hero.id; rt.aidTurns=2; break;
    case 'sk_a3': shield(m,st.maxHp*s.shieldMaxHpRatio); break;
    case 'sk_i1': rt.resource=3; control(c,m,enemies[0],'taunt',1); break;
    case 'sk_i2':
      for (const e of enemies) { hit(e,s.damageMultiplier); stagger(c,m,e); }
      break;
    case 'sk_i3':
      rt.roar=1;
      for (const e of enemies) control(c,m,e,'taunt',1);
      break;
    case 'sk_i4': rt.fortress=2; break;
    case 'sk_g1': clean(); break;
    case 'sk_g2': rt.interceptId=target.hero.id; break;
    case 'sk_g3': {
      const total=m.hero.hp+target.hero.hp;
      const share=Math.round(total*st.maxHp/(st.maxHp+stats(c,target).maxHp));
      m.hero.hp=Math.min(total-1,Math.max(1,share));
      target.hero.hp=total-m.hero.hp;
      break;
    }
    case 'sk_g4': rt.absolute=1; break;
    case 'sk_a5': shield(target,st.maxHp*s.shieldMaxHpRatio); break;
    case 'sk_l2':
      clean();
      rt.light=light/2;
      heal(c,m,target,light?light/2:st.maxHp*.06*(s.healScale||1),s.name);
      break;
    case 'sk_l3': {
      const copy=runtime(c,target).shield*.6;
      for (const a of team) if (a.hero.id!==target.hero.id) c._applyHeroShieldValue(a,m,copy,3,s.name,true);
      break;
    }
    case 'sk_l4':
      rt.light=0;
      for (const e of enemies) hit(e,light?light/st.atk/DAMAGE_SCALE:s.damageMultiplier);
      for (const a of team) heal(c,m,a,light*.3,s.name);
      break;
  }
  if (!s.damageMultiplier && !s.shieldMaxHpRatio) note(c,target||m,s.name);
  return {didAttack:!!s.damageMultiplier,appliedDebuff:false,totalStatusConsumed:0,hasTargets:true};
}

export function knightAuto(c,state,m,members,legal) {
  const available=c.statSystem.getEquippedActiveSkills(m.hero).filter(s=>legal(c,state,m,s).ok);
  const rt=runtime(c,m);
  const ally=lowest(c,members.filter(a=>a.hero.id!==m.hero.id));
  const hurt=lowest(c,members);
  const critical=ally && fraction(c,ally)<.4;
  const enemies=c.enemies.filter(e=>e.alive);
  const heavy=enemies.find(e=>e.isBoss && c.predictEnemyIntent(e).interruptible)
    || enemies.find(e=>c.predictEnemyIntent(e).interruptible);
  const grouped=enemies.length>=2;
  const priority=[
    critical && 'sk_g4', critical && fraction(c,m)>.65 && 'sk_g3',
    fraction(c,hurt)<.6 && 'sk_l2',critical && 'sk_g2',critical && 'sk_a5',
    heavy?.stagger && 'sk_i2',heavy && rt.resource<3 && 'sk_i1',
    critical && 'sk_a4',rt.light>=stats(c,m).maxHp*.2 && 'sk_l4',
    grouped && !rt.fortress && 'sk_i4',grouped && 'sk_i3',
    'sk_l3','sk_i2','sk_a1','sk_a2','sk_a3','sk_a5','sk_a4','sk_i1','sk_l4','sk_g2',
    ally && fraction(c,ally)<.8 && ally.hero.id!==rt.oathId && 'sk_g1', 'sk_i3','sk_i4',
  ];
  for (const id of priority) {
    const s=available.find(x=>x.id===id);
    if (!s) continue;
    const target=knightTargets(c,members,m,id)[0];
    return {type:'skill',skill:{...s,allyId:target?.hero.id},targetEnemy:heavy||enemies[0],reason:'骑士战术'};
  }
  return {type:'basic',reason:'等待时机'};
}
