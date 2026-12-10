/**
 * ============================================================================
 * 职业专精、九宫格站位（最多上场 6 人）、自由属性点与小队羁绊配置表
 * ----------------------------------------------------------------------------
 * - 开局统一为 4 名「勇者 (novice)」，无预设配队；
 * - 角色达到 Lv.20 可选择 7 大职业专精方向：
 *   坦克 (tank) / 战士 (warrior) / 刺客 (assassin) / 射手 (archer)
 *   法师 (mage) / 牧师·治疗 (priest) / 辅助 (support)
 * - 九宫格站位 (0..8)：最多同时上阵 6 人，不同格位带不同加成与削弱，
 *   正中心格位 (index = 4) 严格无任何加成与削弱。
 * ============================================================================
 */

export const GRID_SIZE = 9;
export const MAX_PARTY_DEPLOY = 6;
export const SPECIALIZATION_UNLOCK_LEVEL = 20;
export const MAX_EQUIPPED_ACTIVES = 4;
export const MAX_EQUIPPED_PASSIVES = 2;

/**
 * 3×3 九宫格站位定义（按 行=上/中/下，列=前/中/后 排布）
 * 渲染顺序：
 *   [前排上(0)] [中排上(3)] [后排上(6)]
 *   [前排中(1)] [中心位(4)] [后排中(7)]
 *   [前排下(2)] [中排下(5)] [后排下(8)]
 */
export const FORMATION_SLOTS = [
  {
    index: 0,
    row: 'front',
    col: 0,
    lane: 0,
    label: '前排·上',
    buffDesc: '防御 +20% / 生命 +10% · 伤害 -12%',
    threatMul: 1.75,
    dmgTakenMul: 0.94,
    dmgDealtMul: 0.88,
    modifiers: [
      { stat: 'def', mode: 'pct', value: 0.2 },
      { stat: 'maxHp', mode: 'pct', value: 0.1 },
    ],
  },
  {
    index: 1,
    row: 'front',
    col: 0,
    lane: 1,
    label: '前排·中(锋矢)',
    buffDesc: '防御 +28% / 承伤 -10% · 伤害 -15%',
    threatMul: 2.0,
    dmgTakenMul: 0.9,
    dmgDealtMul: 0.85,
    modifiers: [{ stat: 'def', mode: 'pct', value: 0.28 }],
  },
  {
    index: 2,
    row: 'front',
    col: 0,
    lane: 2,
    label: '前排·下',
    buffDesc: '防御 +20% / 生命 +10% · 伤害 -12%',
    threatMul: 1.75,
    dmgTakenMul: 0.94,
    dmgDealtMul: 0.88,
    modifiers: [
      { stat: 'def', mode: 'pct', value: 0.2 },
      { stat: 'maxHp', mode: 'pct', value: 0.1 },
    ],
  },
  {
    index: 3,
    row: 'mid',
    col: 1,
    lane: 0,
    label: '中排·上(侧翼)',
    buffDesc: '冷却缩减 +10% / 暴击 +5% · 防御 -12%',
    threatMul: 1.05,
    dmgTakenMul: 1.0,
    dmgDealtMul: 1.0,
    modifiers: [
      { stat: 'cdr', mode: 'flat', value: 0.1 },
      { stat: 'critRate', mode: 'flat', value: 0.05 },
      { stat: 'def', mode: 'pct', value: -0.12 },
    ],
  },
  {
    index: 4,
    row: 'mid',
    col: 1,
    lane: 1,
    label: '中心位(标准)',
    buffDesc: '无加成 · 无削弱（纯标准面板）',
    threatMul: 1.0,
    dmgTakenMul: 1.0,
    dmgDealtMul: 1.0,
    modifiers: [],
  },
  {
    index: 5,
    row: 'mid',
    col: 1,
    lane: 2,
    label: '中排·下(策应)',
    buffDesc: '治疗 +14% / 回血 +15% · 伤害 -8%',
    threatMul: 0.95,
    dmgTakenMul: 1.0,
    dmgDealtMul: 0.92,
    modifiers: [
      { stat: 'healPower', mode: 'flat', value: 0.14 },
      { stat: 'hpRegen', mode: 'pct', value: 0.15 },
    ],
  },
  {
    index: 6,
    row: 'back',
    col: 2,
    lane: 0,
    label: '后排·上(高地)',
    buffDesc: '伤害 +15% / 爆伤 +15% · 生命 -15% / 防御 -15%',
    threatMul: 0.5,
    dmgTakenMul: 1.05,
    dmgDealtMul: 1.15,
    modifiers: [
      { stat: 'critDmg', mode: 'flat', value: 0.15 },
      { stat: 'maxHp', mode: 'pct', value: -0.15 },
      { stat: 'def', mode: 'pct', value: -0.15 },
    ],
  },
  {
    index: 7,
    row: 'back',
    col: 2,
    lane: 1,
    label: '后排·中(中枢)',
    buffDesc: '伤害 +10% / 治疗 +10% · 生命 -12% / 承伤 +8%',
    threatMul: 0.45,
    dmgTakenMul: 1.08,
    dmgDealtMul: 1.1,
    modifiers: [
      { stat: 'healPower', mode: 'flat', value: 0.1 },
      { stat: 'maxHp', mode: 'pct', value: -0.12 },
    ],
  },
  {
    index: 8,
    row: 'back',
    col: 2,
    lane: 2,
    label: '后排·下(法阵)',
    buffDesc: '伤害 +15% / 冷却缩减 +16% · 生命 -15% / 防御 -15%',
    threatMul: 0.5,
    dmgTakenMul: 1.05,
    dmgDealtMul: 1.15,
    modifiers: [
      { stat: 'cdr', mode: 'flat', value: 0.08 },
      { stat: 'cdr', mode: 'flat', value: 0.08 },
      { stat: 'maxHp', mode: 'pct', value: -0.15 },
      { stat: 'def', mode: 'pct', value: -0.15 },
    ],
  },
];

/**
 * 自由属性点分配维度（8 大细分属性，对应雷达图 8 条轴）
 * 规则：每升 1 级获得 2 点属性点，且每 10 级额外多获 5 点属性点。
 *
 * 设计：把原来的 5 项拆成 8 条互相独立的成长轴——
 *   六维：力量=物攻 / 体质=生命 / 坚韧=双抗 / 敏捷=暴击冷却 / 感知=爆伤穿甲 / 精神=法伤治疗
 */
export const ATTRIBUTE_ALLOCATIONS = [
  {
    id: 'str',
    name: '力量',
    icon: 'crossed_swords',
    axis: '物攻',
    desc: '每点：物攻 +2.2，物攻加成 +1.1%',
    effects: [
      { stat: 'atk', mode: 'flat', value: 2.2 },
      { stat: 'atk', mode: 'pct', value: 0.011 },
    ],
  },
  {
    id: 'vit',
    name: '体质',
    icon: 'heart',
    axis: '生命',
    desc: '每点：生命 +20，生命加成 +1.2%，回血 +0.3/s',
    effects: [
      { stat: 'maxHp', mode: 'flat', value: 20 },
      { stat: 'maxHp', mode: 'pct', value: 0.012 },
      { stat: 'hpRegen', mode: 'flat', value: 0.3 },
    ],
  },
  {
    id: 'end',
    name: '坚韧',
    icon: 'shield',
    axis: '双抗',
    desc: '每点：物抗 +1.8 / 魔抗 +1.4，双抗加成 +1%，固定减伤 +0.16%',
    effects: [
      { stat: 'def', mode: 'flat', value: 1.8 },
      { stat: 'def', mode: 'pct', value: 0.011 },
      { stat: 'magicDef', mode: 'flat', value: 1.4 },
      { stat: 'magicDef', mode: 'pct', value: 0.01 },
      { stat: 'dmgReduction', mode: 'flat', value: 0.0016 },
    ],
  },
  {
    id: 'agi',
    name: '敏捷',
    icon: 'tornado',
    axis: '暴击冷却',
    desc: '每点：暴击率 +0.35%，冷却缩减 +0.2%，生命偷取 +0.05%',
    effects: [
      { stat: 'critRate', mode: 'flat', value: 0.0035 },
      { stat: 'cdr', mode: 'flat', value: 0.002 },
      { stat: 'lifesteal', mode: 'flat', value: 0.0005 },
    ],
  },
  {
    id: 'per',
    name: '感知',
    icon: 'bullseye',
    axis: '爆伤穿甲',
    desc: '每点：暴击伤害 +0.65%，穿甲 +0.25%',
    effects: [
      { stat: 'critDmg', mode: 'flat', value: 0.0065 },
      { stat: 'armorPen', mode: 'flat', value: 0.0025 },
    ],
  },
  {
    id: 'spi',
    name: '精神',
    icon: 'arcane',
    axis: '法伤治疗',
    desc: '每点：法伤 +2.0 / +1%，治疗 +1.1%，冷却缩减 +0.3%，回血 +0.35/s',
    effects: [
      { stat: 'magicAtk', mode: 'flat', value: 2.0 },
      { stat: 'magicAtk', mode: 'pct', value: 0.01 },
      { stat: 'healPower', mode: 'flat', value: 0.011 },
      { stat: 'cdr', mode: 'flat', value: 0.003 },
      { stat: 'hpRegen', mode: 'flat', value: 0.35 },
    ],
  },
];

/** 生成一份全 0 的属性分配表（随 ATTRIBUTE_ALLOCATIONS 自动扩展） */
export function createEmptyStatAlloc() {
  return Object.fromEntries(ATTRIBUTE_ALLOCATIONS.map((a) => [a.id, 0]));
}

/** 旧八维（含 dex/wil）迁移到六维：灵巧→敏捷，意志→精神 */
export function migrateStatAlloc(alloc) {
  const out = { ...createEmptyStatAlloc(), ...(alloc || {}) };
  if (out.dex) {
    out.agi = (out.agi || 0) + out.dex;
    delete out.dex;
  }
  if (out.wil) {
    out.spi = (out.spi || 0) + out.wil;
    delete out.wil;
  }
  for (const key of Object.keys(out)) {
    if (!(key in createEmptyStatAlloc())) delete out[key];
  }
  return out;
}

/**
 * 各职业推荐加点优先级（从主到次），用于「一键推荐分配」
 * 顺序按 50% / 30% / 20% 权重轮转投放。
 */
export const CLASS_STAT_PRIORITY = {
  novice: ['str', 'vit', 'agi'],
  tank: ['vit', 'end', 'str'],
  warrior: ['str', 'vit', 'agi'],
  assassin: ['agi', 'str', 'per'],
  archer: ['agi', 'per', 'str'],
  mage: ['spi', 'per', 'agi'],
  priest: ['spi', 'vit', 'end'],
  support: ['spi', 'per', 'agi'],
};

/**
 * 角色总属性点公式：每升 1 级 +2 点，每逢 10 级额外多 +5 点
 */
export function calcTotalStatPoints(level) {
  const lv = Math.max(1, Math.floor(level));
  return (lv - 1) * 2 + Math.floor(lv / 10) * 5;
}

/**
 * 角色总天赋点公式：每升 1 级 +1 点，20 级专职起额外赠 3 点起步天赋
 */
export function calcTotalTalentPoints(level) {
  const lv = Math.max(1, Math.floor(level));
  return Math.max(0, lv - 1) + (lv >= SPECIALIZATION_UNLOCK_LEVEL ? 3 : 0);
}

/**
 * 基础职业「勇者」+ 7 大 20 级专精职业定义
 */
export const CLASSES = {
  // ---- 开局初始职业：勇者（1~19 级通用，20 级可专精为下方 7 大职业之一） ----
  novice: {
    id: 'novice',
    name: '勇者',
    role: 'balanced',
    roleLabel: '初始勇者',
    isSpecialization: false,
    preferredRow: 'front',
    threatWeight: 1.5,
    desc: '踏上旅途的初始勇者，攻守均衡。达到 Lv.20 可选择 7 大职业专精方向。',
    specFocus: '均衡成长（Lv.20 解锁专精转职）',
    base: {
      maxHp: 155,
      atk: 15,
      def: 8,
      atkSpeed: 1.0,
      critRate: 0.08,
      critDmg: 1.5,
      lifesteal: 0.02,
      hpRegen: 2.2,
      healPower: 0.05,
      dmgReduction: 0.02,
    },
    perLevel: {
      maxHp: 22,
      atk: 3.0,
      def: 1.6,
      atkSpeed: 0.007,
      hpRegen: 0.4,
    },
    specBonuses: [],
    statWeights: { atk: 4.5, maxHp: 0.5, def: 2.2, critRate: 280, atkSpeed: 130, atkPct: 260, maxHpPct: 160 },
  },

  // ==================== 7 大职业专精 (Lv.20 可选) ====================
  tank: {
    id: 'tank',
    name: '坦克',
    role: 'tank',
    roleLabel: '重装坦克',
    isSpecialization: true,
    preferredRow: 'front',
    threatWeight: 4.2,
    desc: '极致血防与仇恨掌控，擅长护盾、反伤与全队减伤光环，稳守九宫格前排。',
    specFocus: '生命 +30% / 防御 +35% / 固定减伤 +10%',
    base: {
      maxHp: 225,
      atk: 12,
      def: 14,
      atkSpeed: 0.85,
      critRate: 0.05,
      critDmg: 1.4,
      lifesteal: 0.02,
      hpRegen: 4.5,
      healPower: 0.05,
      dmgReduction: 0.1,
    },
    perLevel: { maxHp: 36, atk: 2.2, def: 3.1, atkSpeed: 0.005, hpRegen: 0.85 },
    specBonuses: [
      { stat: 'maxHp', mode: 'pct', value: 0.3 },
      { stat: 'def', mode: 'pct', value: 0.35 },
      { stat: 'dmgReduction', mode: 'flat', value: 0.1 },
    ],
    statWeights: { maxHp: 1.0, def: 5.0, atk: 1.6, hpRegen: 6.0, maxHpPct: 340, defPct: 320, atkPct: 80 },
  },

  warrior: {
    id: 'warrior',
    name: '战士',
    role: 'dps',
    roleLabel: '狂战武者',
    isSpecialization: true,
    preferredRow: 'front',
    threatWeight: 2.2,
    desc: '攻防一体、高吸血高横扫的前排斗士，越战越勇，清场与单挑皆优。',
    specFocus: '攻击 +22% / 生命 +15% / 吸血 +6%',
    base: {
      maxHp: 185,
      atk: 18,
      def: 9,
      atkSpeed: 1.0,
      critRate: 0.1,
      critDmg: 1.6,
      lifesteal: 0.06,
      hpRegen: 2.8,
      healPower: 0,
      dmgReduction: 0.04,
    },
    perLevel: { maxHp: 28, atk: 3.8, def: 1.8, atkSpeed: 0.008, hpRegen: 0.55 },
    specBonuses: [
      { stat: 'atk', mode: 'pct', value: 0.22 },
      { stat: 'maxHp', mode: 'pct', value: 0.15 },
      { stat: 'lifesteal', mode: 'flat', value: 0.06 },
    ],
    statWeights: { atk: 5.0, maxHp: 0.6, def: 2.1, lifesteal: 380, critRate: 300, atkSpeed: 140, atkPct: 290 },
  },

  assassin: {
    id: 'assassin',
    name: '刺客',
    role: 'dps',
    roleLabel: '影刃刺客',
    isSpecialization: true,
    preferredRow: 'mid',
    threatWeight: 1.1,
    desc: '极致暴击、爆伤与穿甲，擅长绕过前排直接斩杀敌方后排治疗与脆皮核心。',
    specFocus: '暴击率 +14% / 爆伤 +35% / 爆伤 +15% / 冷却缩减 +6%',
    base: {
      maxHp: 120,
      atk: 19,
      def: 5,
      atkSpeed: 1.22,
      critRate: 0.18,
      critDmg: 1.78,
      lifesteal: 0.04,
      hpRegen: 1.3,
      healPower: 0,
      dmgReduction: 0,
    },
    perLevel: { maxHp: 16, atk: 4.0, def: 1.0, atkSpeed: 0.011, hpRegen: 0.25 },
    specBonuses: [
      { stat: 'critRate', mode: 'flat', value: 0.14 },
      { stat: 'critDmg', mode: 'flat', value: 0.35 },
      { stat: 'cdr', mode: 'flat', value: 0.1 },
      { stat: 'cdr', mode: 'flat', value: 0.06 },
    ],
    statWeights: { atk: 5.4, critRate: 440, critDmg: 170, atkSpeed: 200, lifesteal: 220, atkPct: 330 },
  },

  archer: {
    id: 'archer',
    name: '射手',
    role: 'dps',
    roleLabel: '神射游侠',
    isSpecialization: true,
    preferredRow: 'back',
    threatWeight: 0.95,
    desc: '极限爆伤与精准连射，兼顾单体穿甲狙击与多箭齐发，持续输出冠绝全队。',
    specFocus: '爆伤 +24% / 暴击率 +10% / 攻击 +14%',
    base: {
      maxHp: 115,
      atk: 17,
      def: 5,
      atkSpeed: 1.3,
      critRate: 0.15,
      critDmg: 1.68,
      lifesteal: 0.02,
      hpRegen: 1.2,
      healPower: 0,
      dmgReduction: 0,
    },
    perLevel: { maxHp: 15, atk: 3.7, def: 1.0, atkSpeed: 0.013, hpRegen: 0.25 },
    specBonuses: [
      { stat: 'cdr', mode: 'flat', value: 0.12 },
      { stat: 'critRate', mode: 'flat', value: 0.1 },
      { stat: 'atk', mode: 'pct', value: 0.14 },
    ],
    statWeights: { atk: 5.2, atkSpeed: 240, critRate: 400, critDmg: 145, atkPct: 320 },
  },

  mage: {
    id: 'mage',
    name: '法师',
    role: 'dps',
    roleLabel: '奥术法师',
    isSpecialization: true,
    preferredRow: 'back',
    threatWeight: 1.05,
    desc: '最高基础法强与毁灭性群体法术，自带高额防御穿透，专克高防铁桶阵。',
    specFocus: '攻击 +32% / 爆伤 +24% / 冷却缩减 +10%',
    base: {
      maxHp: 108,
      atk: 22,
      def: 4,
      atkSpeed: 0.9,
      critRate: 0.12,
      critDmg: 1.68,
      lifesteal: 0,
      hpRegen: 1.2,
      healPower: 0,
      dmgReduction: 0,
    },
    perLevel: { maxHp: 14, atk: 4.5, def: 0.9, atkSpeed: 0.006, hpRegen: 0.2 },
    specBonuses: [
      { stat: 'atk', mode: 'pct', value: 0.32 },
      { stat: 'critDmg', mode: 'flat', value: 0.24 },
      { stat: 'cdr', mode: 'flat', value: 0.1 },
    ],
    statWeights: { atk: 6.0, atkPct: 380, critRate: 360, critDmg: 155, atkSpeed: 120 },
  },

  priest: {
    id: 'priest',
    name: '牧师',
    role: 'healer',
    roleLabel: '牧师 / 治疗',
    isSpecialization: true,
    preferredRow: 'back',
    threatWeight: 0.8,
    desc: '专精单体急救、群体圣疗与全队再生，大幅拉高六人小队在大关高压战中的容错率。',
    specFocus: '治疗加成 +35% / 生命 +16% / 回血 +30% / 冷却缩减 +10%',
    base: {
      maxHp: 138,
      atk: 14,
      def: 7,
      atkSpeed: 0.96,
      critRate: 0.08,
      critDmg: 1.5,
      lifesteal: 0,
      hpRegen: 3.0,
      healPower: 0.3,
      dmgReduction: 0.03,
    },
    perLevel: { maxHp: 21, atk: 3.0, def: 1.5, atkSpeed: 0.007, hpRegen: 0.5 },
    specBonuses: [
      { stat: 'healPower', mode: 'flat', value: 0.35 },
      { stat: 'maxHp', mode: 'pct', value: 0.16 },
      { stat: 'hpRegen', mode: 'pct', value: 0.3 },
      { stat: 'cdr', mode: 'flat', value: 0.1 },
    ],
    statWeights: { atk: 4.5, atkSpeed: 170, maxHp: 0.65, def: 2.5, atkPct: 280, maxHpPct: 190 },
  },

  support: {
    id: 'support',
    name: '辅助',
    role: 'support',
    roleLabel: '战歌辅助',
    isSpecialization: true,
    preferredRow: 'back',
    threatWeight: 0.88,
    desc: '光环大师与战局调度核心，以强力团队增益与辅助治疗成倍放大全队 6 人综合战力。',
    specFocus: '全队光环专精 · 冷却缩减 +12% / 爆伤 +15% / 金币经验 +12%',
    base: {
      maxHp: 132,
      atk: 14,
      def: 7,
      atkSpeed: 1.06,
      critRate: 0.1,
      critDmg: 1.5,
      lifesteal: 0.02,
      hpRegen: 2.4,
      healPower: 0.15,
      dmgReduction: 0.02,
    },
    perLevel: { maxHp: 19, atk: 3.0, def: 1.4, atkSpeed: 0.009, hpRegen: 0.4 },
    specBonuses: [
      { stat: 'critDmg', mode: 'flat', value: 0.15 },
      { stat: 'cdr', mode: 'flat', value: 0.12 },
      { stat: 'goldBonus', mode: 'flat', value: 0.12 },
      { stat: 'expBonus', mode: 'flat', value: 0.12 },
    ],
    statWeights: { atk: 4.0, atkSpeed: 180, maxHp: 0.55, def: 2.2, goldBonus: 180, expBonus: 180 },
  },
};

export const CLASS_LIST = Object.values(CLASSES);
export const SPECIALIZATION_LIST = CLASS_LIST.filter((c) => c.isSpecialization);

/**
 * 小队羁绊（适配九宫格与最多 6 人上阵）
 */
export const PARTY_SYNERGIES = [
  {
    id: 'holy_trinity',
    name: '经典铁三角',
    desc: '出战含【坦克 + 输出 + 治疗】：全队攻击 +12%，最大生命 +12%',
    check: (members) => {
      const roles = new Set(members.map((m) => CLASSES[m.classId]?.role));
      return roles.has('tank') && roles.has('dps') && roles.has('healer');
    },
    modifiers: [
      { stat: 'atk', mode: 'pct', value: 0.12 },
      { stat: 'maxHp', mode: 'pct', value: 0.12 },
    ],
  },
  {
    id: 'front_phalanx',
    name: '前排坚阵',
    desc: '九宫格前排驻守 ≥ 2 人：全队防御 +14%，最大生命 +8%',
    check: (members, slotMap) => [0, 1, 2].filter((i) => Boolean(slotMap[i])).length >= 2,
    modifiers: [
      { stat: 'def', mode: 'pct', value: 0.14 },
      { stat: 'maxHp', mode: 'pct', value: 0.08 },
    ],
  },
  {
    id: 'diverse_squad',
    name: '多元专精团',
    desc: '出战包含 ≥ 4 种不同专精职业：全队金币 +15%，经验 +15%',
    check: (members) =>
      new Set(members.filter((m) => CLASSES[m.classId]?.isSpecialization).map((m) => m.classId)).size >= 4,
    modifiers: [
      { stat: 'goldBonus', mode: 'flat', value: 0.15 },
      { stat: 'expBonus', mode: 'flat', value: 0.15 },
    ],
  },
  {
    id: 'all_out_offense',
    name: '狂怒锋刃',
    desc: '出战输出专精 ≥ 3 人：全队爆伤 +10%，暴击率 +6%',
    check: (members) => members.filter((m) => CLASSES[m.classId]?.role === 'dps').length >= 3,
    modifiers: [
      { stat: 'critDmg', mode: 'flat', value: 0.1 },
      { stat: 'critRate', mode: 'flat', value: 0.06 },
    ],
  },
  {
    id: 'harmony_support',
    name: '双辅永动',
    desc: '同时上阵【牧师】与【辅助】：全队每秒回血 +20%，攻击 +8%',
    check: (members) => {
      const roles = new Set(members.map((m) => CLASSES[m.classId]?.role));
      return roles.has('healer') && roles.has('support');
    },
    modifiers: [
      { stat: 'hpRegen', mode: 'pct', value: 0.2 },
      { stat: 'atk', mode: 'pct', value: 0.08 },
    ],
  },
  {
    id: 'full_six_banner',
    name: '六人满编战旗',
    desc: '九宫格出战满 6 人：全队攻击 +8%，防御 +8%',
    check: (members) => members.length >= MAX_PARTY_DEPLOY,
    modifiers: [
      { stat: 'atk', mode: 'pct', value: 0.08 },
      { stat: 'def', mode: 'pct', value: 0.08 },
    ],
  },
];

export const RECRUIT_CONFIG = Object.freeze({
  MAX_ROSTER_SIZE: 16,
  BASE_COST: 120,
  COST_GROWTH: 1.75,
  BENCH_EXP_RATIO: 0.3,
});
