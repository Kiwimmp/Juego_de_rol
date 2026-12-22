// 顺序同时定义技能树分支、默认装配顺序和每五级的解锁批次。
export const KNIGHT_PATHS = [
  {name:'基础',core:'sk_passive',skills:['sk_a1','sk_a2','sk_a4','sk_a3'],color:'#88bbff'},
  {name:'铁壁',core:'sk_iron',skills:['sk_i1','sk_i2','sk_i3','sk_i4'],color:'#ffbb71'},
  {name:'誓约',core:'sk_oath',skills:['sk_g1','sk_g2','sk_g3','sk_g4'],color:'#76dfce'},
  {name:'圣光',core:'sk_light',skills:['sk_a5','sk_l2','sk_l3','sk_l4'],color:'#ffdd85'},
];
export const knightActives = KNIGHT_PATHS.flatMap(p=>p.skills);
export const knightCores = KNIGHT_PATHS.slice(1).map(p=>p.core);
export const allySkills = ['sk_a4','sk_g1','sk_g2','sk_g3','sk_a5','sk_l2','sk_l3'];
export const otherOnly = ['sk_a4','sk_g1','sk_g2','sk_g3'];
export function knightLevel(id) {
  if (id==='sk_passive') return 1;
  if (knightCores.includes(id)) return 25;
  const i=knightActives.indexOf(id);
  return i<0 ? Infinity : (i<4 ? 5 : 30) + (i%4)*5;
}
export function knightCore(hero) {
  return hero?.characterId==='shield_knight' && hero.level>=25 ?
    (knightCores.includes(hero.knightCore) ? hero.knightCore : 'sk_iron') : null;
}
export function initKnight(hero) {
  if (hero.characterId!=='shield_knight') return;
  if (!hero.knightVersion) {
    // 老技能学习投入转给功能最接近的新技能，旧字段保留供旧存档追溯。
    for (const [old,id] of [['sk_a6','sk_l2'],['sk_u1','sk_l3'],['sk_u2','sk_g4']])
      if (hero.skillLevels[old]) hero.skillLevels[id]=Math.max(hero.skillLevels[id]||1,hero.skillLevels[old]);
    const points = ['ironwall','guardian','aegis'].map(path=>Object.entries(hero.talentRanks||{})
      .reduce((n,[id,r])=>n+(id.startsWith('sk_'+path+'_')?r:0),0));
    hero.knightCore ||= knightCores[points.indexOf(Math.max(...points))];
    hero.knightVersion=1;
  }
  hero.equippedUltimateId=null;
  hero.equippedActiveIds=[...new Set(hero.equippedActiveIds||[])].filter(id=>knightActives.includes(id)&&hero.level>=knightLevel(id)).slice(0,4);
}

export function knightSkills(active,passive) {
  const ch='shield_knight';
  const core=(id,name,desc)=>Object.freeze({...passive(ch,id,name,{passiveKind:id,desc}),unlockLevel:knightLevel(id)});
  function skill(id,name,cd,targetType,desc,tags,damageMultiplier=0,shieldMaxHpRatio=0) {
    return active(ch,id,name,knightLevel(id),{cooldownTurns:cd,targetType,desc,tags,damageMultiplier,shieldMaxHpRatio,
      effects:damageMultiplier?[{type:'damage',multiplier:damageMultiplier,scalable:true}]:[]});
  }
  return [
    core('sk_passive','不屈之心','每次敌方行动受击或替伤积累 1 层坚毅。3 层后格挡下一击及其附带效果，清空坚毅。'),
    skill('sk_a1','盾牌打击',2,'single_enemy','造成 125% 物攻伤害，有 50% 基础概率眩晕 1 回合。',['damage','control'],1.25),
    skill('sk_a2','挑衅',3,'single_enemy','嘲讽指定敌人 2 回合，立即获得 1 层坚毅。',['taunt']),
    skill('sk_a4','骑士援护',3,'lowest_ally','为指定队友分担 50% 伤害，持续 2 回合。誓约骑士同时转移链接。',['redirect']),
    skill('sk_a3','钢铁壁垒',4,'self','获得自身最大生命 25% 的护盾，持续 3 回合。',['shield'],0,.25),
    core('sk_iron','以牙还牙','完美格挡后以 150% 物防反击，施加 1 层失衡。失衡持续 3 回合，满 2 层眩晕 1 回合，首领改为打断蓄力。'),
    skill('sk_i1','盾墙架势',3,'single_enemy','立即获得完美格挡，嘲讽指定敌人 1 回合。',['taunt','protect']),
    skill('sk_i2','震地猛击',3,'front_row','对敌方前排造成 100% 物攻伤害，施加 1 层失衡。',['damage','control'],1),
    skill('sk_i3','挑战怒吼',5,'all_enemies','嘲讽敌方全体 1 回合，本回合首次受击必定格挡。',['taunt','protect']),
    skill('sk_i4','不动要塞',6,'self','2 回合内，完美格挡后以 150% 物防反击全体。铁壁核心额外向攻击者施加失衡。',['protect']),
    core('sk_oath','骑士誓约','与生命上限最低的队友链接，分担 30% 伤害。格挡时赠予对方一次格挡。每战可代受一次致命伤害。'),
    skill('sk_g1','誓约转移',1,'lowest_ally','指定保护目标，净化 1 个负面效果。誓约核心同时转移永久链接。',['cleanse']),
    skill('sk_g2','挺身而出',3,'lowest_ally','代替指定队友承受下一击。誓约核心同时转移链接。',['redirect']),
    skill('sk_g3','生命共享',4,'lowest_ally','按生命上限重新分配双方现有生命，双方至少保留 1 点生命。',['heal']),
    skill('sk_g4','绝对守护',8,'self','1 回合内替全体队友承受伤害，自身生命不会低于 1。',['protect']),
    core('sk_light','圣光循环','技能护盾吸收量的 50% 转为圣光，上限为自身最大生命的 40%。破盾时为生命比例最低的友方恢复初始盾量的 15%。'),
    skill('sk_a5','圣盾祝福',2,'lowest_ally','为指定友方施加骑士最大生命 20% 的护盾，持续 3 回合。',['shield'],0,.2),
    skill('sk_l2','圣光灌注',2,'lowest_ally','净化 1 个负面效果。消耗一半圣光等量治疗。无圣光时恢复骑士最大生命的 6%。',['heal','cleanse']),
    skill('sk_l3','圣盾共鸣',4,'lowest_ally','复制指定友方剩余护盾的 60% 给其他友方，持续 3 回合。',['shield']),
    skill('sk_l4','圣光裁决',6,'all_enemies','消耗全部圣光，对敌全体造成等量基础伤害，全队各恢复消耗量的 30%。无圣光时改为 80% 物攻群伤。',['damage','heal'],.8),
  ];
}
