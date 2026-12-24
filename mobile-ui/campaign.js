import { renderItemIcon, renderHeroPortraitSvg, renderMaterialIcon } from './portraits.js';
import { getStageConfig, parseStageIndex } from '../src/data/monsters.js';
import { monsterSprite } from '../src/data/monsterThemes.js';
import { GEMS } from '../src/data/items.js';
import { MATERIALS } from '../src/data/lifeSkills.js';

const nodes = [[14,67],[38,43],[62,61],[85,32]];
const colors = {
  meadow:['#193a78','#7bcfd5','#286677','#153f48','#0c2634'],
  ruins:['#292960','#cd98da','#574876','#332f55','#191d37'],
  swamp:['#103958','#80d7ae','#2b786b','#15454b','#0a2432'],
  frost:['#34518a','#c8eefa','#6896b8','#275477','#163455'],
  volcano:['#551e45','#ffac59','#9d453b','#512438','#251830'],
  citadel:['#45488c','#ffdd96','#8673a0','#3a4270','#191e44'],
  crimson:['#40112e','#ff9677','#86354d','#4b1f3b','#21172d'],
  abyss:['#171445','#9685f6','#473091','#2c215a','#100f2a'],
};

// Low-resolution terrain. Every chapter has a stable skyline and route.
function landscape(canvas,cfg) {
  const c=canvas.getContext('2d'), [sky,haze,mountain,wood,ink]=colors[cfg.zoneId];
  const rect=(x,y,w,h,fill)=>{c.fillStyle=fill;c.fillRect(Math.floor(x),Math.floor(y),w,h);};
  let seed=cfg.chapter;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const grad=c.createLinearGradient(0,0,0,85);
  grad.addColorStop(0,sky);grad.addColorStop(1,haze);
  rect(0,0,224,150,grad);
  for(let i=0;i<60;i++) rect(rand()*224,rand()*44,1,1,'#ffffff90');
  const ry=12*(canvas.clientWidth/224)/(canvas.clientHeight/150 || 1);
  for(let y=-Math.floor(ry);y<=ry;y++){
    const r=Math.round(12*Math.sqrt(1-(y/ry)**2));rect(49-r,30+y,2*r,1,'#fff2bc');
  }
  for(let i=0;i<32;i++) rect(rand()*224,25+rand()*36,5+Math.floor(rand()*32),1+Math.floor(rand()*2),'#f8fffb33');
  for(let z=0;z<3;z++){
    const phase=rand()*6;
    for(let x=0;x<224;x++){
      const y=55+z*20+11*Math.sin(phase+x/19)+7*Math.cos(x/8)+rand()*3;
      rect(x,y,1,150,[mountain,wood,ink][z]);
      if(z===0 && y<48)rect(x,y,1,Math.floor((48-y)/2),'#ddffff77');
    }
  }
  for(let i=0;i<110;i++){
    const x=rand()*224,y=88+rand()*66,h=4+Math.floor(rand()*14);
    for(let j=0;j<h;j++){const r=Math.floor((j%5+j)/5);rect(x-r,y-h+j,1+2*r,1,y<101?ink:'#09172c88');}
  }
  for(let i=0;i<210;i++)rect(rand()*224,92+rand()*58,1+Math.floor(rand()*4),1,'#87d8c733');
  // Castle on the final ridge.
  for(const [x,y,w] of [[169,35,10],[180,22,12],[198,30,9],[208,38,7]]){
    rect(x,y,w,45,ink);rect(x,y,2,38,wood);
    for(let j=0;j<10;j++){const r=Math.floor(j*w/15);rect(x+w/2-r,y-10+j,2*r+1,1,ink);}
    rect(x+w/2,y-17,1,9,ink);rect(x+w/2+1,y-17,7,3,'#ffb566');
    for(let j=0;j<3;j++)rect(x+3,y+4+j*7,2,3,'#ffda88');
  }
  rect(170,47,44,32,ink);
  c.beginPath();c.moveTo(0,118);c.bezierCurveTo(55,105,47,47,102,70);
  c.bezierCurveTo(165,109,155,83,190,48);
  for(const [color,width] of [['#070e26',8],['#866e55',5],['#edc78d',2]]){
    c.strokeStyle=color;c.lineWidth=width;c.stroke();
  }
}

const PIXEL_BASE = typeof window !== 'undefined' && !window.location?.pathname?.includes('/mobile-ui/') ? './assets/pixel' : '../assets/pixel';
const img=m=>`<img alt="${m.name}" src="${PIXEL_BASE}/enemies/${monsterSprite(m.theme,m.classId,m.eliteId)}.png">`;
const btn=(action,text,disabled=false,cls='')=>`<button class="${cls}" data-route="${action}" ${disabled?'disabled':''}>${text}</button>`;
function rewards(r) {
  const icon = id => `<img alt="" src="${PIXEL_BASE}/ui/${id}.png">`;
  const loot = r.items.map(it => [it.name.replace(/ Lv\..*$/, ''), renderItemIcon(it.slot,it), it.color, 'Lv.'+it.itemLevel]);
  for (const [id,n] of Object.entries(r.materials)) {
    loot.push([MATERIALS[id].name, renderMaterialIcon(id), '#55d6aa', '×'+n]);
  }
  if (r.shards) loot.push(['英雄碎片',icon('shard'),'#cd91ff','×'+r.shards]);
  if (r.gem) loot.push([GEMS[r.gem].name,'💎','#84cfff','×1']);
  return `<div class="reward-title"><strong>通关奖励</strong><small>已发放 ✓</small></div>
    <div class="reward-wallet">${[['gold','金币',r.gold],['exp','经验',r.exp]].map(([id,name,n])=>
      `<div>${icon(id)}<div><small>${name}</small><b>+${n.toLocaleString()}</b></div></div>`).join('')}</div>
    ${loot.length ? `<div class="reward-grid" style="--rows:${Math.ceil(loot.length/6)}">${loot.map(([name,art,color,qty],i)=>
      `<button style="--tone:${color};--i:${i}" aria-label="${name} ${qty}" data-drop="${name} ${qty}">${art}<b>${qty}</b></button>`).join('')}</div>
      <output>装备 ${r.items.length} 件　·　点击图标查看名称</output>` : ''}`;
}

export function renderCampaign(panel,snap) {
  const {campaign:r,stageConfig:cfg,state,activeSlots}=snap;
  const {current,maxUnlocked}=state.stage;
  const base=current-cfg.subStage+1;
  const stages=nodes.map((_,i)=>getStageConfig(base+i));
  const boss=stages[3].eliteSquad.members.find(m=>m.isCaptain);
  const win=r.outcome==='victory', result=r.phase==='result';
  const monsters=cfg.isMajor?cfg.eliteSquad.members:
    [...new Map(cfg.patrolPool.flatMap(s=>s.members).map(m=>[monsterSprite(m.theme,m.classId),m])).values()];
  const team=activeSlots.filter(s=>s.hero);
  const sweepInfo=(snap.unlocks||[]).find(u=>u.id==='sweep');
  const sweepUnlocked=sweepInfo?sweepInfo.unlocked:true;
  const sweepCd=Math.ceil(snap.sweepCooldown||0);
  const canSweep=sweepUnlocked&&sweepCd<=0&&current<maxUnlocked;
  const sweepLabel=!sweepUnlocked?'🔒 扫荡':sweepCd>0?`⚡ ${sweepCd}s`:'⚡ 扫荡';
  const prize=cfg.isMajor?'装备 · 最高阶材料 · 碎片机会':`${cfg.rewardProfile?.materialLabel||'材料'} · 金币 · 经验`;
  panel.classList.toggle('has-loot',win && Boolean(r.items.length || Object.keys(r.materials).length || r.shards || r.gem));
  panel.classList.toggle('has-result',result);
  panel.innerHTML=`
    <div class="route-heading">
      ${btn(base-1,'‹',base===1||result)}
      <div><small>第 ${cfg.chapter} 章　·　${cfg.factionName}</small><strong>${cfg.zoneName}</strong></div>
      ${btn(base+4,'›',base+4>maxUnlocked||result)}
    </div>
    <div class="route-land">
      <canvas width="224" height="150"></canvas>
      ${result?`<div class="route-verdict ${win?'won':''}"><small>${cfg.code}　·　${win?(r.first?'首次通关':'再次通关'):'挑战结束'}</small>
        <strong>${win?'挑战胜利':r.outcome==='timeout'?'回合耗尽':'挑战失败'}</strong>
        <div class="reward-party">${team.map(({hero})=>renderHeroPortraitSvg(hero.characterId || hero.classId,null,true)).join('')}</div>
        <span>击败 ${r.kills} 名敌人${win&&r.first?'　·　解锁 '+parseStageIndex(current+1).code:''}</span></div>`:
        stages.map((s,i)=>{
          const locked=s.stage>maxUnlocked, done=s.stage<maxUnlocked;
          const unit=i===3?boss:s.patrolPool[i%s.patrolPool.length].members.at(-1);
          return `<button data-route="${s.stage}" style="left:${nodes[i][0]}%;top:${nodes[i][1]}%" class="route-stop ${s.stage===current?'chosen':''} ${i===3?'boss':''}" ${locked?'disabled':''}>
          ${img(unit)}<b>${done?'✓ ':locked?'🔒':i===3?'★ ':''}${s.code}</b></button>`;
        }).join('')}
    </div>
    <div class="route-info">
      ${result?(win?rewards(r):
        `<strong>本次未通关</strong><span>${r.outcome==='timeout'?'在回合上限内击败全部敌人':'调整阵型或提升英雄等级后再战'}</span><small>重试将从第一波开始，队伍恢复满血</small>`):
        `<div class="route-meta"><strong>${cfg.code}　${cfg.isMajor?boss.name:'巡逻遭遇战'}</strong><small>${cfg.isMajor?'精英 · 6 敌':'单波 · 随机编队'}</small></div>
        <div class="route-lineup">${monsters.map(img).join('')}</div>
        <div class="route-meta"><span>${prize}</span><small>${current<maxUnlocked?'已通关 · 80% 金币经验':'未通关 · 全额收益'}</small></div>`}
    </div>
    <div class="route-actions">
      ${result?btn(current,'返回选关')+btn('retry',win?'再战':'重试',false,win?'':'primary')+(win?btn('next','下一关 ›',false,'primary'):''):
      btn('formation','阵型 · '+team.length)+btn('start',current<maxUnlocked?'再次挑战':'开始挑战',!team.length,'primary')+btn('sweep',sweepLabel,!canSweep,'sweep-route')}
    </div>`;
  for (const drop of panel.querySelectorAll('[data-drop]')) {
    drop.onclick = () => { panel.querySelector('output').textContent = drop.dataset.drop; };
  }
  landscape(panel.querySelector('canvas'),cfg);
}
