export const ASSASSIN_PATHS = [
  {name:'基础',core:'sa_passive',skills:['sa_a1','sa_a2','sa_a3','sa_a6']},
  {name:'暗杀',core:'sa_execution',skills:['sa_a4','sa_d2','sa_d3','sa_u1']},
  {name:'破绽',core:'sa_breach',skills:['sa_a5','sa_b2','sa_b3','sa_u2']},
  {name:'猎杀',core:'sa_hunt',skills:['sa_h1','sa_h2','sa_h3','sa_h4']},
];
export const assassinActives=ASSASSIN_PATHS.flatMap(p=>p.skills);

export function assassinSkills(active,passive) {
  const ch='shadow_assassin';
  const core=(id,name,desc)=>Object.freeze({...passive(ch,id,name,{passiveKind:id,desc}),unlockLevel:25});
  const mark={type:'apply_status',statusId:'hunting_mark',duration:3,guaranteed:true};
  const weaken=(stat,pct)=>({type:'stat_debuff',stat,pct,duration:2,guaranteed:true});
  function strike(id,name,level,cd,targetType,mul,desc,extra=[],options={},cost=0) {
    return active(ch,id,name,level,{cooldownTurns:cd,targetType,damageMultiplier:mul,
      armorPen:options.armorPen||0,resourceCost:cost?{amount:cost}:null,tags:['damage'],
      effects:[{type:'damage',multiplier:mul,scalable:true,...options},...extra],desc});
  }
  return [
    passive('shadow_assassin', 'sa_passive', '猎杀本能', {
      triggerEvent: 'OnActionEnd',
      passiveKind: 'hunting_instinct',
      params: { gainOnAttack: 1, markDamageBonus: 0.12 },
      modifiers: [{ stat: 'critRate', mode: 'flat', value: 0.06 }],
      desc: '攻击带有「猎杀标记」的目标伤害 +12% 且每次行动额外积累 1 点杀意；普攻或不耗杀意的攻击获得 1 点杀意（上限 3）；常驻暴击率 +6%。',
    }),
    active('shadow_assassin', 'sa_a1', '暗影突袭', 5, {
      targetType: 'single_enemy',
      cooldownTurns: 1,
      resourceGain: 1,
      damageMultiplier: 1.43,
      tags: ['damage', 'builder', 'mark'],
      effects: [
        { type: 'damage', multiplier: 1.43, scalable: true },
        { type: 'apply_status', statusId: 'hunting_mark', duration: 3, guaranteed: true },
        { type: 'resource_gain', amount: 1 },
      ],
      desc: '单次造成 143% 物攻伤害，为目标施加【猎杀标记】（3 回合），并额外积累 1 点杀意。',
    }),
    active('shadow_assassin', 'sa_a2', '致命准备', 10, {
      targetType: 'self',
      cooldownTurns: 2,
      resourceGain: 1,
      tags: ['next_atk_buff'],
      effects: [
        { type: 'damage_amplification', buffId: 'sa_prep_amp', name: '致命准备', value: 0.25, duration: 2, consumeOnAttack: true },
        { type: 'resource_gain', amount: 1 },
      ],
      desc: '进入伏击架势：自身下一次主动攻击伤害提高 25%，并获得 1 点杀意。',
    }),
    active('shadow_assassin', 'sa_a3', '背刺', 15, {
      targetType: 'back_row_single',
      cooldownTurns: 3,
      damageMultiplier: 2.86,
      tags: ['damage', 'backline', 'burst'],
      effects: [
        { type: 'damage', multiplier: 2.86, scalable: true },
      ],
      desc: '绕后切入敌方后排，单次造成 286% 高额物攻伤害。',
    }),
    active('shadow_assassin', 'sa_a4', '暗影隐匿', 30, {
      targetType: 'self',
      cooldownTurns: 3,
      resourceGain: 1,
      tags: ['stealth', 'crit_buff'],
      effects: [
        { type: 'damage_reduction', buffId: 'sa_stealth_dr', name: '暗影隐匿', value: 0.3, duration: 2 },
        { type: 'stat_buff', buffId: 'sa_stealth_crit', name: '致命潜伏', stat: 'critRate', flat: 0.3, duration: 2, consumeOnAttack: true },
        { type: 'resource_gain', amount: 1 },
      ],
      desc: '潜入暗影获得 30% 减伤（2 回合），下一次主动攻击暴击率提高 30%，并获 1 点杀意。',
    }),
    active('shadow_assassin', 'sa_a5', '破绽打击', 30, {
      targetType: 'single_enemy',
      cooldownTurns: 2,
      damageMultiplier: 1.98,
      armorPen: 0.3,
      tags: ['damage', 'armor_pen', 'mark'],
      effects: [
        { type: 'damage', multiplier: 1.98, armorPen: 0.3, scalable: true },
        { type: 'apply_status', statusId: 'hunting_mark', duration: 3, guaranteed: true },
      ],
      desc: '洞悉敌方弱点，单次造成 198% 物攻伤害（30% 穿甲），并刷新目标的【猎杀标记】（3 回合）。',
    }),
    active('shadow_assassin', 'sa_a6', '瞬狱杀', 20, {
      targetType: 'single_enemy',
      cooldownTurns: 2,
      resourceCost: { amount: 3 },
      damageMultiplier: 4.18,
      armorPen: 0.15,
      tags: ['damage', 'burst', 'consume_resource'],
      effects: [
        { type: 'damage', multiplier: 4.18, armorPen: 0.15, scalable: true },
      ],
      desc: '消耗 3 点杀意，单次斩出 418% 极致物攻伤害（15% 穿甲）。',
    }),
    active('shadow_assassin', 'sa_u1', '死亡宣判', 45, {
      resourceCost: { amount: 1 },
      cooldownTurns: 5,
      targetType: 'single_enemy',
      damageMultiplier: 4.95,
      tags: ['damage', 'execute', 'burst'],
      effects: [
        { type: 'damage', multiplier: 4.95, executeThreshold: 0.3, executeExtraMul: 0.45, scalable: true },
      ],
      desc: '消耗 1 点杀意，单次 495% 物攻斩杀；目标生命低于 30% 时伤害额外提高 45%。',
    }),
    active('shadow_assassin', 'sa_u2', '无影绝杀', 45, {
      resourceCost: { amount: 2 },
      cooldownTurns: 4,
      targetType: 'back_row_single',
      damageMultiplier: 3.96,
      armorPen: 0.5,
      tags: ['damage', 'backline', 'armor_pen'],
      effects: [
        { type: 'damage', multiplier: 3.96, armorPen: 0.5, scalable: true },
      ],
      desc: '消耗 2 点杀意，瞬移切后单次 396% 物攻伤害，附带 50% 高额护甲穿透。',
    }),
  
  core('sa_execution','连环暗杀','击杀时返还 1 点杀意，并刷新本次使用的主动技能。群攻击杀只触发一次。'),
  core('sa_breach','洞察破绽','连续两次攻击同一主目标，第二击后使其物防降低 30%，持续 2 回合。换目标重新计数。'),
  core('sa_hunt','如影随形','每次行动首次击中已标记的敌人，若其存活，消耗标记并追加一次 100% 物攻追击。追击不再产杀意。'),
  strike('sa_d2','封喉',35,3,'single_enemy',1.65,'造成 165% 物攻伤害，有 80% 基础概率沉默 1 回合。',
    [{type:'apply_status',statusId:'silence',duration:1,baseChance:.8}]),
  strike('sa_d3','残月刃',40,3,'single_enemy',2.1,'造成 210% 物攻伤害，目标生命低于 50% 时伤害提高 60%。',[],{executeThreshold:.5,executeExtraMul:.6}),
  strike('sa_b2','裂甲横扫',35,3,'front_row',1.25,'对前排造成 125% 物攻伤害，降低 20% 物防 2 回合。',[weaken('def',.2)]),
  strike('sa_b3','断筋',40,3,'single_enemy',2.2,'造成 220% 物攻伤害，降低目标 25% 物攻 2 回合，穿甲 35%。',[weaken('atk',.25)],{armorPen:.35}),
  strike('sa_h1','撒网',30,4,'all_enemies',.85,'对全体造成 85% 物攻伤害并施加猎杀标记 3 回合。',[mark]),
  strike('sa_h2','追踪飞刃',35,2,'back_row_single',1.8,'对后排单体造成 180% 物攻伤害，施加猎杀标记 3 回合。',[mark]),
  strike('sa_h3','猎影突进',40,2,'single_enemy',2.75,'消耗 2 点杀意，造成 275% 物攻伤害并施加猎杀标记 3 回合。',[mark],{},2),
  strike('sa_h4','夜幕围猎',45,5,'all_enemies',2.25,'消耗 3 点杀意，对全体造成 225% 物攻伤害，穿甲 20%。',[],{armorPen:.2},3),
  ];
}
