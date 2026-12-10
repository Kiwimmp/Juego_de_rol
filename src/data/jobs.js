/**
 * ============================================================================
 * 进阶职业（转职）配置表
 * ----------------------------------------------------------------------------
 * - 转职前置：角色达到 JOB_UNLOCK_LEVEL，且对应专精的某条分支点满 5 阶（capstone）
 * - 转职后：保留等级 / 装备 / 属性点 / 技能树，额外获得该进阶职业的永久加成
 * - 每个进阶职业绑定一条分支，因此"分支选择"就是"转职路线"
 * ============================================================================
 */

export const JOB_UNLOCK_LEVEL = 70;

export const JOB_ADVANCEMENTS = [
  // ---- 坦克 ----
  {
    id: 'paladin',
    name: '圣盾骑士',
    fromSpec: 'tank',
    branch: 'guard',
    desc: '守护流终极形态：护盾与团队减伤强化，站桩不死。',
    modifiers: [
      { stat: 'maxHp', mode: 'pct', value: 0.1 },
      { stat: 'def', mode: 'pct', value: 0.1 },
    ],
  },
  {
    id: 'warlord',
    name: '战地统御者',
    fromSpec: 'tank',
    branch: 'bulwark',
    desc: '壁垒流终极形态：嘲讽与自身防御强化，把火力全部吃下。',
    modifiers: [
      { stat: 'maxHp', mode: 'pct', value: 0.08 },
      { stat: 'dmgReduction', mode: 'flat', value: 0.03 },
    ],
  },
  {
    id: 'sunder_lord',
    name: '碎甲领主',
    fromSpec: 'tank',
    branch: 'suppress',
    desc: '压制流终极形态：破甲与减攻强化，让敌阵整体崩解。',
    modifiers: [
      { stat: 'armorPen', mode: 'flat', value: 0.08 },
      { stat: 'atk', mode: 'pct', value: 0.08 },
    ],
  },

  // ---- 战士 ----
  {
    id: 'sword_saint',
    name: '剑圣',
    fromSpec: 'warrior',
    branch: 'berserk',
    desc: '狂战流终极形态：暴击与斩杀强化，残局收割机器。',
    modifiers: [
      { stat: 'atk', mode: 'pct', value: 0.12 },
      { stat: 'critRate', mode: 'flat', value: 0.04 },
    ],
  },
  {
    id: 'blood_reaver',
    name: '血怒者',
    fromSpec: 'warrior',
    branch: 'bloodlust',
    desc: '嗜血流终极形态：吸血与续航强化，越打越难死。',
    modifiers: [
      { stat: 'lifesteal', mode: 'flat', value: 0.06 },
      { stat: 'atk', mode: 'pct', value: 0.08 },
    ],
  },
  {
    id: 'army_breaker',
    name: '破军',
    fromSpec: 'warrior',
    branch: 'breaker',
    desc: '破阵流终极形态：群攻与穿甲强化，一刀削穿整排。',
    modifiers: [
      { stat: 'armorPen', mode: 'flat', value: 0.1 },
      { stat: 'atk', mode: 'pct', value: 0.08 },
    ],
  },

  // ---- 刺客 ----
  {
    id: 'shadow_king',
    name: '影王',
    fromSpec: 'assassin',
    branch: 'shadow',
    desc: '影袭流终极形态：爆发与爆伤强化，绕后即秒。',
    modifiers: [
      { stat: 'atk', mode: 'pct', value: 0.1 },
      { stat: 'critDmg', mode: 'flat', value: 0.2 },
    ],
  },
  {
    id: 'plague_king',
    name: '毒王',
    fromSpec: 'assassin',
    branch: 'venom',
    desc: '剧毒流终极形态：剧毒与禁疗强化，让敌人无法被救。',
    modifiers: [
      { stat: 'atk', mode: 'pct', value: 0.08 },
      { stat: 'armorPen', mode: 'flat', value: 0.1 },
    ],
  },
  {
    id: 'gale_blade',
    name: '疾风刺客',
    fromSpec: 'assassin',
    branch: 'swift',
    desc: '疾影流终极形态：爆伤与暴击强化，快到看不清。',
    modifiers: [
      { stat: 'critDmg', mode: 'flat', value: 0.1 },
      { stat: 'critRate', mode: 'flat', value: 0.05 },
    ],
  },

  // ---- 射手 ----
  {
    id: 'deadeye',
    name: '神箭手',
    fromSpec: 'archer',
    branch: 'snipe',
    desc: '狙击流终极形态：穿甲与爆伤强化，专杀后排核心。',
    modifiers: [
      { stat: 'armorPen', mode: 'flat', value: 0.1 },
      { stat: 'critDmg', mode: 'flat', value: 0.2 },
    ],
  },
  {
    id: 'rain_lord',
    name: '箭雨领主',
    fromSpec: 'archer',
    branch: 'rain',
    desc: '箭雨流终极形态：群攻与攻击强化，清场专业户。',
    modifiers: [
      { stat: 'atk', mode: 'pct', value: 0.1 },
      { stat: 'critRate', mode: 'flat', value: 0.03 },
    ],
  },
  {
    id: 'ranger_lord',
    name: '游侠',
    fromSpec: 'archer',
    branch: 'hunt',
    desc: '游猎流终极形态：爆伤与机动强化，多段连射。',
    modifiers: [
      { stat: 'critDmg', mode: 'flat', value: 0.12 },
      { stat: 'atk', mode: 'pct', value: 0.06 },
    ],
  },

  // ---- 法师 ----
  {
    id: 'pyromancer',
    name: '炎帝',
    fromSpec: 'mage',
    branch: 'pyro',
    desc: '烈焰流终极形态：爆发与灼烧强化。',
    modifiers: [
      { stat: 'atk', mode: 'pct', value: 0.12 },
      { stat: 'critDmg', mode: 'flat', value: 0.2 },
    ],
  },
  {
    id: 'arcane_master',
    name: '奥术宗师',
    fromSpec: 'mage',
    branch: 'arcane',
    desc: '奥术流终极形态：穿防与单体强化。',
    modifiers: [
      { stat: 'armorPen', mode: 'flat', value: 0.12 },
      { stat: 'atk', mode: 'pct', value: 0.1 },
    ],
  },
  {
    id: 'frost_queen',
    name: '冰霜女王',
    fromSpec: 'mage',
    branch: 'frost',
    desc: '冰霜流终极形态：控制与削弱强化。',
    modifiers: [
      { stat: 'dmgReduction', mode: 'flat', value: 0.05 },
      { stat: 'atk', mode: 'pct', value: 0.08 },
    ],
  },

  // ---- 牧师 ----
  {
    id: 'saint',
    name: '圣者',
    fromSpec: 'priest',
    branch: 'holy',
    desc: '圣愈流终极形态：单体强疗与急救强化。',
    modifiers: [
      { stat: 'healPower', mode: 'flat', value: 0.2 },
      { stat: 'maxHp', mode: 'pct', value: 0.1 },
    ],
  },
  {
    id: 'wishgranter',
    name: '祈愿者',
    fromSpec: 'priest',
    branch: 'prayer',
    desc: '祷言流终极形态：群疗与持续回复强化。',
    modifiers: [
      { stat: 'healPower', mode: 'flat', value: 0.15 },
      { stat: 'hpRegen', mode: 'pct', value: 0.3 },
    ],
  },
  {
    id: 'inquisitor',
    name: '审判官',
    fromSpec: 'priest',
    branch: 'judgement',
    desc: '惩戒流终极形态：审判与治疗转伤害强化。',
    modifiers: [
      { stat: 'atk', mode: 'pct', value: 0.12 },
      { stat: 'armorPen', mode: 'flat', value: 0.05 },
    ],
  },

  // ---- 辅助 ----
  {
    id: 'war_commander',
    name: '战歌统帅',
    fromSpec: 'support',
    branch: 'war',
    desc: '战歌流终极形态：全队攻击与爆伤再强化。',
    modifiers: [
      { stat: 'atk', mode: 'pct', value: 0.08 },
      { stat: 'critDmg', mode: 'flat', value: 0.08 },
    ],
  },
  {
    id: 'warden',
    name: '守护者',
    fromSpec: 'support',
    branch: 'guard',
    desc: '守护流终极形态：团队减伤与护盾强化。',
    modifiers: [
      { stat: 'dmgReduction', mode: 'flat', value: 0.05 },
      { stat: 'maxHp', mode: 'pct', value: 0.08 },
    ],
  },
  {
    id: 'harvest_king',
    name: '丰饶之王',
    fromSpec: 'support',
    branch: 'harvest',
    desc: '丰饶流终极形态：金币与经验收益强化。',
    modifiers: [
      { stat: 'goldBonus', mode: 'flat', value: 0.15 },
      { stat: 'expBonus', mode: 'flat', value: 0.15 },
    ],
  },
];

const JOB_MAP = Object.fromEntries(JOB_ADVANCEMENTS.map((j) => [j.id, j]));

export function getJobById(jobId) {
  return JOB_MAP[jobId] || null;
}

export function getJobsForSpec(specId) {
  return JOB_ADVANCEMENTS.filter((j) => j.fromSpec === specId);
}
