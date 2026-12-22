import { KNIGHT_PATHS as paths, knightCore, allySkills } from '../src/data/knight.js';
import { SKILLS_MAP as skills } from '../src/data/skills.js';
import { knightTargets } from '../src/systems/KnightCombat.js';

function dialog(ui,title,body,click) {
  const d=document.createElement('dialog');
  d.className='kn-dialog';
  d.setAttribute('aria-label',title);
  d.innerHTML='<header><strong>'+title+'</strong><button data-close aria-label="关闭">×</button></header>'+body;
  d.onclose=()=>d.remove();
  d.onclick=e=>{
    const b=e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-close')) d.close();
    else click(b,d);
  };
  document.body.append(d);
  d.showModal();
  return d;
}

const icon=(ui,id)=>ui._getSkillVisual(skills[id]).icon;
const equipped=(h,id)=>h.equippedActiveIds.includes(id)||knightCore(h)===id||id==='sk_passive';

export function showKnightSkill(ui,h,id) {
  const s=skills[id], locked=h.level<s.unlockLevel, active=s.type==='active';
  const lv=h.skillLevels[id]||1;
  const upgrade=ui.engine.canUpgradeSkill(h.id,id);
  const canGrow=s.damageMultiplier || s.shieldMaxHpRatio || id==='sk_l2';
  let actions='';
  if (locked) actions='<p>英雄达到 Lv.'+s.unlockLevel+' 解锁</p>';
  else if (!active && !equipped(h,id)) actions='<button class="kn-use" data-use="0">切换为当前核心</button>';
  else if (active) {
    const current=h.equippedActiveIds.indexOf(id);
    const slots=h.equippedActiveIds.slice();
    if (current<0 && slots.length<4) slots.push(null);
    if (slots.length>1 || current<0) actions='<p>'+(current<0?'选择要替换的技能':'选择要交换的位置')+'</p><div class="kn-pick">'+slots.map((old,i)=>
      '<button data-use="'+i+'" '+(current===i?'disabled':'')+'>'+(old?icon(ui,old)+skills[old].name:'空槽')+'</button>').join('')+'</div>';
    if (canGrow) actions+='<button class="kn-use" data-up '+(upgrade.ok?'':'disabled')+'>'+
      (upgrade.ok?'升级至 Lv.'+(lv+1)+' · '+upgrade.cost+' 金币':ui._escape(upgrade.reason))+'</button>';
  }
  dialog(ui,s.name,'<div class="kn-detail">'+icon(ui,id)+'<div><b>'+
    (active?'冷却 '+s.cooldownTurns+' 回合'+(canGrow?' · 技能 Lv.'+lv:''):id==='sk_passive'?'常驻被动':'路线核心')+
    (equipped(h,id)?' · 已装备':'')+'</b><p>'+s.desc+'</p></div></div>'+actions,(b,d)=>{
    const res=b.hasAttribute('data-up') ? ui.engine.upgradeSkill(h.id,id) : ui.engine.equipKnightSkill(h.id,id,+b.dataset.use);
    if (!res.ok) return ui._showToast(res.reason,true);
    d.close();
    ui._renderHeroesTab(ui.engine.getSnapshot());
    if (b.hasAttribute('data-up')) showKnightSkill(ui,h,id);
  });
}

export function drawKnightTree(ui,h,pane) {
  const el=document.getElementById('m-hov-pane-'+pane);
  const knight=h.characterId==='shield_knight';
  el.classList.toggle('kn-pane',knight);
  let root=el.querySelector('.kn-book');
  if (!knight) { root?.remove(); return false; }
  if (!root) {root=document.createElement('div');root.className='kn-book';el.append(root);}
  const core=knightCore(h);
  const [base,...branches]=paths;
  function node(id) {
    const s=skills[id], locked=h.level<s.unlockLevel, slot=h.equippedActiveIds.indexOf(id);
    const selected=equipped(h,id);
    const badge=slot>=0 ? slot+1 : id==='sk_passive'?'常驻':selected?'已选':'';
    const level=id==='sk_passive'?'基础':'Lv.'+s.unlockLevel;
    return `<button class="tree-node-wrap kn-node ${locked?'future':''}" data-view="${id}"
      aria-label="${s.name} · ${level} · ${locked?'未解锁':slot>=0?'主动槽 '+badge:badge||'可装配'}">
      <span class="tree-node ${locked?'locked':selected?'maxed':'active'}">
        <span class="tree-node-glyph">${icon(ui,id)}</span>
        ${badge?'<small>'+badge+'</small>':''}
      </span>
      <span class="tree-node-name">${s.name}</span>
      <span class="kn-level">${level}</span>
    </button>`;
  }
  const slots=[core,...Array.from({length:4},(_,i)=>h.equippedActiveIds[i])];
  root.innerHTML=`
    <div class="kn-hint"><b>Lv.${h.level}</b> 达到等级即可装配 · 主动技能可跨路线</div>
    <div class="kn-base">${[base.core,...base.skills].map(node).join('')}</div>
    <div class="tree-branch-tabs">${branches.map(p=>
      `<div class="tree-branch-tab ${p.core===core?'combo-on':''}">${p.name}</div>`).join('')}</div>
    <div class="kn-branches">${branches.map(p=>
      `<div class="kn-track">${[p.core,...p.skills].map(node).join('')}</div>`).join('')}</div>
    <div class="kn-slots">${slots.map((id,i)=>id?
      `<button data-view="${id}"><small>${i?'主动 '+i:'路线核心'}</small>${icon(ui,id)}<span>${skills[id].name}</span></button>`:
      `<button disabled><small>${i?'主动 '+i:'路线核心'}</small>＋<span>Lv.${i?i*5:25}</span></button>`).join('')}</div>`;
  root.onclick=e=>{
    const button=e.target.closest('button[data-view]');
    if (button) showKnightSkill(ui,h,button.dataset.view);
  };
  return true;
}

export function chooseAlly(ui,id) {
  if (!allySkills.includes(id)) return false;
  const {combat:c,party,state,stats}=ui.engine;
  const members=party.getActiveMembers(state);
  const m=members.find(a=>a.hero.id===c.activeTurnActor?.id);
  if (!m) return false;
  const targets=knightTargets(c,members,m,id);
  if (!targets.length) {ui._showToast(id==='sk_l3'?'场上还没有护盾':'没有可选队友',true);return true;}
  const d=dialog(ui,skills[id].name,'<p>'+skills[id].desc+'</p><div class="kn-allies">'+targets.map((a,i)=>{
    const rt=c.heroRuntime[a.hero.id];
    const hp=Math.ceil(100*a.hero.hp/stats.getHeroStats(a.hero.id).maxHp);
    return '<button data-choice="'+i+'">'+ui._escape(a.hero.name)+'<span>'+hp+'%'+(rt.shield?' · 盾 '+rt.shield:'')+'</span></button>';
  }).join('')+'</div>',(b,modal)=>{
    modal.close();
    const res=ui.engine.performPlayerAction(id,null,targets[+b.dataset.choice].hero.id);
    if (!res.ok) ui._showToast(res.reason,true);
  });
  d.classList.add('kn-target');
}

export function renderLinks(ui,consoleState) {
  const c=ui.engine.combat;
  if (!consoleState?.isAwaiting) document.querySelector('.kn-target[open]')?.close();
  const k=Object.values(c.heroRuntime).find(r=>r.knightReady);
  for (const card of document.querySelectorAll('[data-mbcard]')) {
    const id=card.dataset.mbcard, rt=c.heroRuntime[id];
    let chip=card.querySelector('.kn-chip');
    const label=rt?.sharedBlock?'格挡':k?.interceptId===id?'代受':k?.aidTurns && k.aidId===id?'援护':
      k?.oathId===id?'誓约':rt?.absolute?'守护':rt?.roar||rt?.resource===3 && rt.knightReady?'格挡':rt?.fortress?'要塞':'';
    if (!label) {chip?.remove();continue;}
    if (!chip) {chip=document.createElement('span');chip.className='kn-chip';card.querySelector('.unit-avatar-stage').append(chip);}
    chip.textContent=label;
  }
}
