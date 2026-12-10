/**
 * ============================================================================
 * 敌方职业系统、敌方专属技能、关底词缀与敌方小队羁绊
 * ----------------------------------------------------------------------------
 * 数值重构要点（对应 BALANCE-AUDIT.md 阶段 0/1/2）：
 * 1. 禁止敌方技能按「目标最大生命百分比」治疗，全面改为按施法者攻击力结算；
 * 2. 敌方自然回血大幅下调（0.1%~0.3%/s），消除 40s 有效血池膨胀 2.5 倍的问题；
 * 3. 每支敌方编队强制限制最多 1 名续航位（healer/support 治疗者），杜绝无限僵持；
 * 4. 新增 4 种关底精英词缀（狂暴 / 铁壁 / 献祭 / 疾行），丰富 80 关战术考验。
 * ============================================================================
 */

export const ENEMY_SKILLS_MAP = {
  // ---- 铁卫 (vanguard) ----
  enemy_shield_bash: {
    id: 'enemy_shield_bash',
    name: '重盾撞击',
    type: 'active',
    targetType: 'single_enemy',
    cooldown: 6.0,
    damageMultiplier: 1.55,
    defScaling: 0.75,
  },
  enemy_bulwark_aura: {
    id: 'enemy_bulwark_aura',
    name: '铁壁战阵',
    type: 'passive',
    scope: 'party',
    desc: '敌方全队防御 +16%，最大生命 +8%',
    modifiers: [
      { stat: 'def', mode: 'pct', value: 0.16 },
      { stat: 'maxHp', mode: 'pct', value: 0.08 },
    ],
  },

  // ---- 狂徒 (bruiser) ----
  enemy_cleave: {
    id: 'enemy_cleave',
    name: '裂地横扫',
    type: 'active',
    targetType: 'front_row',
    cooldown: 6.5,
    damageMultiplier: 1.45,
  },
  enemy_blood_strike: {
    id: 'enemy_blood_strike',
    name: '嗜血猛击',
    type: 'active',
    targetType: 'self_heal',
    cooldown: 8.5,
    damageMultiplier: 1.85,
    healRatio: 0.18,
  },

  // ---- 刺客 (assassin) ----
  enemy_shadow_step: {
    id: 'enemy_shadow_step',
    name: '暗影突袭',
    type: 'active',
    targetType: 'back_row_single',
    cooldown: 6.0,
    damageMultiplier: 2.0,
    armorPen: 0.22,
  },
  enemy_venom_passive: {
    id: 'enemy_venom_passive',
    name: '致命毒刃',
    type: 'passive',
    scope: 'self',
    desc: '自身暴击率 +10%，暴击伤害 +20%',
    modifiers: [
      { stat: 'critRate', mode: 'flat', value: 0.1 },
      { stat: 'critDmg', mode: 'flat', value: 0.2 },
    ],
  },

  // ---- 法师 (arcanist) ----
  enemy_dark_nova: {
    id: 'enemy_dark_nova',
    name: '暗影冲击',
    type: 'active',
    targetType: 'all_enemies',
    cooldown: 7.5,
    damageMultiplier: 1.25,
    armorPen: 0.18,
  },
  enemy_void_bolt: {
    id: 'enemy_void_bolt',
    name: '虚空裂解',
    type: 'active',
    targetType: 'single_enemy',
    cooldown: 6.5,
    damageMultiplier: 2.15,
    armorPen: 0.3,
  },

  // ---- 祭司 (acolyte) —— 仅基于施法者攻击力结算，禁止 maxHp 百分比续航 ----
  enemy_mend: {
    id: 'enemy_mend',
    name: '暗影愈合',
    type: 'active',
    targetType: 'lowest_ally',
    cooldown: 6.0,
    healAtkMultiplier: 2.2,
    healMaxHpRatio: 0,
  },
  enemy_mass_heal: {
    id: 'enemy_mass_heal',
    name: '邪能祈祷',
    type: 'active',
    targetType: 'all_allies',
    cooldown: 12.0,
    healAtkMultiplier: 1.15,
    healMaxHpRatio: 0,
  },
  enemy_blessing_aura: {
    id: 'enemy_blessing_aura',
    name: '血祭祝福',
    type: 'passive',
    scope: 'party',
    desc: '敌方全队最大生命 +8%，防御 +8%',
    modifiers: [
      { stat: 'maxHp', mode: 'pct', value: 0.08 },
      { stat: 'def', mode: 'pct', value: 0.08 },
    ],
  },

  // ---- 战鼓指挥 (warlord) —— 专注攻击/攻速增益，不再叠加群体治疗 ----
  enemy_war_cry: {
    id: 'enemy_war_cry',
    name: '嗜血战吼',
    type: 'active',
    targetType: 'all_enemies',
    cooldown: 7.5,
    damageMultiplier: 1.15,
  },
  enemy_war_drums_aura: {
    id: 'enemy_war_drums_aura',
    name: '战鼓光环',
    type: 'passive',
    scope: 'party',
    desc: '敌方全队攻击 +14%，爆伤 +10%',
    modifiers: [
      { stat: 'atk', mode: 'pct', value: 0.14 },
      { stat: 'critDmg', mode: 'flat', value: 0.1 },
    ],
  },
};

export const ENEMY_CLASSES = {
  vanguard: {
    id: 'vanguard',
    name: '铁卫',
    role: 'tank',
    roleLabel: '前排坦克',
    preferredRow: 'front',
    threatWeight: 4.0,
    preferBackRow: false,
    hpMul: 1.5,
    atkMul: 0.8,
    defMul: 1.55,
    atkSpeed: 0.8,
    critRate: 0.05,
    critDmg: 1.45,
    lifesteal: 0.01,
    hpRegenRatio: 0.0025, // 仅 0.25%/s（已从 1.2%/s 下调）
    dmgReduction: 0.06,
    skillIds: ['enemy_shield_bash', 'enemy_bulwark_aura'],
  },

  bruiser: {
    id: 'bruiser',
    name: '狂徒',
    role: 'dps',
    roleLabel: '前排战斧',
    preferredRow: 'front',
    threatWeight: 2.2,
    preferBackRow: false,
    hpMul: 1.2,
    atkMul: 1.18,
    defMul: 1.0,
    atkSpeed: 0.92,
    critRate: 0.1,
    critDmg: 1.55,
    lifesteal: 0.04,
    hpRegenRatio: 0.0018,
    dmgReduction: 0.02,
    skillIds: ['enemy_cleave', 'enemy_blood_strike'],
  },

  assassin: {
    id: 'assassin',
    name: '刺客',
    role: 'dps',
    roleLabel: '切后刺客',
    preferredRow: 'back',
    threatWeight: 1.0,
    preferBackRow: true,
    hpMul: 0.8,
    atkMul: 1.28,
    defMul: 0.72,
    atkSpeed: 1.18,
    critRate: 0.17,
    critDmg: 1.65,
    lifesteal: 0.02,
    hpRegenRatio: 0.001,
    dmgReduction: 0,
    skillIds: ['enemy_shadow_step', 'enemy_venom_passive'],
  },

  arcanist: {
    id: 'arcanist',
    name: '法师',
    role: 'dps',
    roleLabel: '法术群攻',
    preferredRow: 'back',
    threatWeight: 1.05,
    preferBackRow: false,
    hpMul: 0.78,
    atkMul: 1.32,
    defMul: 0.68,
    atkSpeed: 0.88,
    critRate: 0.12,
    critDmg: 1.6,
    lifesteal: 0,
    hpRegenRatio: 0.001,
    dmgReduction: 0,
    skillIds: ['enemy_dark_nova', 'enemy_void_bolt'],
  },

  acolyte: {
    id: 'acolyte',
    name: '祭司',
    role: 'healer',
    roleLabel: '治疗祭司',
    preferredRow: 'back',
    threatWeight: 0.85,
    preferBackRow: false,
    hpMul: 0.9,
    atkMul: 0.9,
    defMul: 0.9,
    atkSpeed: 0.85,
    critRate: 0.06,
    critDmg: 1.45,
    lifesteal: 0,
    hpRegenRatio: 0.002,
    healPower: 0.15,
    dmgReduction: 0.02,
    skillIds: ['enemy_mend', 'enemy_mass_heal', 'enemy_blessing_aura'],
  },

  warlord: {
    id: 'warlord',
    name: '指挥',
    role: 'support',
    roleLabel: '战鼓辅助',
    preferredRow: 'back',
    threatWeight: 0.95,
    preferBackRow: false,
    hpMul: 0.98,
    atkMul: 1.0,
    defMul: 0.92,
    atkSpeed: 0.95,
    critRate: 0.08,
    critDmg: 1.5,
    lifesteal: 0.02,
    hpRegenRatio: 0.0015,
    healPower: 0,
    dmgReduction: 0,
    skillIds: ['enemy_war_cry', 'enemy_war_drums_aura'],
  },
};

/**
 * 关底精英词缀（每 5 关关底附加不同词缀，让相同职业编队呈现不同战术考验）
 */
export const ELITE_AFFIXES = [
  {
    id: 'frenzied',
    name: '狂暴',
    desc: '敌方全队攻击 +18%，暴击率 +6%',
    modifiers: [
      { stat: 'atk', mode: 'pct', value: 0.18 },
      { stat: 'critRate', mode: 'flat', value: 0.06 },
    ],
  },
  {
    id: 'fortified',
    name: '铁壁',
    desc: '敌方全队防御 +25%，最大生命 +15%',
    modifiers: [
      { stat: 'def', mode: 'pct', value: 0.25 },
      { stat: 'maxHp', mode: 'pct', value: 0.15 },
    ],
  },
  {
    id: 'swift',
    name: '疾行',
    desc: '敌方全队爆伤 +20%，攻击 +8%',
    modifiers: [
      { stat: 'critDmg', mode: 'flat', value: 0.2 },
      { stat: 'atk', mode: 'pct', value: 0.08 },
    ],
  },
  {
    id: 'sacrificial',
    name: '献祭',
    desc: '敌方全队攻击 +24%，最大生命 -10%（高爆发脆皮考验）',
    modifiers: [
      { stat: 'atk', mode: 'pct', value: 0.24 },
      { stat: 'maxHp', mode: 'pct', value: -0.1 },
    ],
  },
];

export const ENEMY_SYNERGIES = [
  {
    id: 'enemy_trinity',
    name: '敌方铁三角',
    desc: '敌方含坦克+输出+治疗：敌方全队攻击 +10%，最大生命 +8%',
    check: (units) => {
      const roles = new Set(units.map((u) => ENEMY_CLASSES[u.classId]?.role));
      return roles.has('tank') && roles.has('dps') && roles.has('healer');
    },
    modifiers: [
      { stat: 'atk', mode: 'pct', value: 0.1 },
      { stat: 'maxHp', mode: 'pct', value: 0.08 },
    ],
  },
  {
    id: 'enemy_phalanx',
    name: '钢铁前阵',
    desc: '敌方双前排驻守：敌方全队防御 +14%',
    check: (units) => units.filter((u) => u.formation.row === 'front').length >= 2,
    modifiers: [{ stat: 'def', mode: 'pct', value: 0.14 }],
  },
  {
    id: 'enemy_ambush',
    name: '暗影合围',
    desc: '敌方含刺客且输出 ≥ 2：敌方全队暴击率 +6%，爆伤 +10%',
    check: (units) =>
      units.some((u) => u.classId === 'assassin') &&
      units.filter((u) => ENEMY_CLASSES[u.classId]?.role === 'dps').length >= 2,
    modifiers: [
      { stat: 'critRate', mode: 'flat', value: 0.06 },
      { stat: 'critDmg', mode: 'flat', value: 0.1 },
    ],
  },
  {
    id: 'enemy_arcane_cabal',
    name: '秘法共鸣',
    desc: '敌方含法师+辅助/治疗：敌方全队攻击 +12%',
    check: (units) =>
      units.some((u) => u.classId === 'arcanist') &&
      units.some((u) => ['healer', 'support'].includes(ENEMY_CLASSES[u.classId]?.role)),
    modifiers: [{ stat: 'atk', mode: 'pct', value: 0.12 }],
  },
];

export function getEnemyClassSkills(classId) {
  const cfg = ENEMY_CLASSES[classId];
  if (!cfg || !cfg.skillIds) return [];
  return cfg.skillIds.map((id) => ENEMY_SKILLS_MAP[id]).filter(Boolean);
}
