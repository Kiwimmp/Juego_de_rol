import { AFFIX_POOL } from './items.js';

// 统一战斗属性词条池（与 StatSystem / combatStats.js 严格对齐）
export const gearAffixes = [
  ...AFFIX_POOL,
  { stat: 'dmgReduction', label: '伤害减免', mode: 'flat', min: 0.01, max: 0.03 },
  { stat: 'controlDurationReduction', label: '受控时长缩减', mode: 'flat', min: 0.02, max: 0.05 },
  { stat: 'debuffResist', label: '减益抵抗', mode: 'flat', min: 0.02, max: 0.05 },
  { stat: 'hpRegen', label: '生命恢复', mode: 'pct', min: 0.05, max: 0.15 },
  { stat: 'effectResist', label: '效果抵抗', mode: 'flat', min: 0.02, max: 0.05 },
  { stat: 'controlResist', label: '控制抵抗', mode: 'flat', min: 0.02, max: 0.05 },
  { stat: 'armorPen', label: '穿透', mode: 'flat', min: 0.01, max: 0.03 },
  { stat: 'effectHit', label: '效果命中', mode: 'flat', min: 0.02, max: 0.05 },
  { stat: 'controlPower', label: '控制强度', mode: 'flat', min: 0.02, max: 0.05 },
  { stat: 'dotDamageBonus', label: '持续伤害', mode: 'flat', min: 0.02, max: 0.05 },
  { stat: 'shieldPower', label: '护盾强度', mode: 'flat', min: 0.02, max: 0.05 },
  { stat: 'hotPower', label: '持续治疗', mode: 'flat', min: 0.02, max: 0.05 },
  { stat: 'healPower', label: '治疗加成', mode: 'flat', min: 0.02, max: 0.05 },
  { stat: 'debuffPower', label: '减益强度', mode: 'flat', min: 0.02, max: 0.05 },
  { stat: 'buffPower', label: '增益强度', mode: 'flat', min: 0.02, max: 0.05 },
  { stat: 'buffDurationBonus', label: '增益时长', mode: 'flat', min: 0.02, max: 0.05 },
  { stat: 'dotDamageReduction', label: '持续伤害减免', mode: 'flat', min: 0.02, max: 0.05 },
];

/** 比例型主属性（冷却缩减、暴击率、暴击伤害、护盾/治疗加成等）使用平滑成长曲线而非 1.13^lv 爆炸 */
export const RATE_PRIMARY_STATS = new Set([
  'cdr',
  'critRate',
  'critDmg',
  'armorPen',
  'lifesteal',
  'shieldPower',
  'healPower',
  'hotPower',
  'effectHit',
  'controlPower',
]);

const RATE_PRIMARY_BASE = Object.freeze({
  critRate: 0.045,
  critDmg: 0.14,
  cdr: 0.04,
  shieldPower: 0.06,
  healPower: 0.06,
});

const RATE_PRIMARY_CAP = Object.freeze({
  critRate: 0.22,
  critDmg: 0.65,
  cdr: 0.18,
  shieldPower: 0.28,
  healPower: 0.28,
});

/** 6 大核心武器主属性中文名（供锻造/图鉴/详情展示） */
export const WEAPON_PRIMARY_LABELS = Object.freeze({
  atk: '物攻',
  magicAtk: '法伤',
  maxHp: '最大生命',
  cdr: '冷却缩减',
  critRate: '暴击率',
  critDmg: '暴击伤害',
  def: '物防',
  magicDef: '魔抗',
  shieldPower: '护盾强度',
  healPower: '治疗加成',
});

/** 职业装备体系分类：武器种类 + 可穿防具系 + 职业装备大类 */
export const EQUIP_ROLE_GROUPS = Object.freeze({
  vanguard: { id: 'vanguard', name: '铁卫重装', desc: '重甲/战甲/圣甲 · 生存、双抗、护盾与反击' },
  striker: { id: 'striker', name: '影刃武斗', desc: '轻甲/战甲 · 物攻、暴击、暴伤与穿甲' },
  arcanist: { id: 'arcanist', name: '奥术元素', desc: '法袍/轻甲 · 法伤、双暴、冷却与控制/灼烧' },
  sanctuary: { id: 'sanctuary', name: '圣域辅疗', desc: '法袍/圣甲/战甲 · 法伤、冷却、治疗与护盾增益' },
});

/** 不同部位允许出现的词条说明（用于 UI 展示与词条分化校验） */
export const SLOT_AFFIX_DESCRIPTIONS = Object.freeze({
  weapon: '进攻与核心流派词条（物攻/法伤/双暴/冷却/穿甲/专精），不出刷图经济词条',
  armor: '纯生存与承伤词条（生命/双抗/减伤/护盾/回血/抗性）',
  helm: '战术与精神词条（冷却/控制/效果命中与抵抗/暴击/治疗）',
  pants: '韧性与收益词条（受控缩减/冷却/回血/双抗/金币与经验加成）',
  ring: '进攻与节奏词条（物攻/法伤/暴击/暴伤/冷却/穿甲/吸血/增减益）',
  amulet: '流派特化与功能词条（生命/护盾/治疗/冷却/命中抗性/持续伤害/经济）',
});

// 前三项为高权重核心词条（weight=3），后三项为次选词条（weight=1）
export const pools = {
  圣盾: ['maxHp', 'shieldPower', 'cdr', 'def', 'magicDef', 'controlResist'],
  铁壁: ['def', 'maxHp', 'controlPower', 'cdr', 'controlResist', 'dmgReduction'],
  守护: ['def', 'magicDef', 'magicAtk', 'maxHp', 'cdr', 'healPower'],
  坚守: ['maxHp', 'def', 'magicDef', 'effectResist', 'controlResist', 'cdr'],
  武斗: ['atk', 'maxHp', 'cdr', 'critRate', 'lifesteal', 'armorPen'],
  强袭: ['atk', 'critRate', 'critDmg', 'armorPen', 'cdr', 'lifesteal'],
  秘法: ['magicAtk', 'critRate', 'critDmg', 'armorPen', 'cdr', 'maxHp'],
  术控: ['effectHit', 'controlPower', 'cdr', 'magicAtk', 'maxHp', 'controlResist'],
  侵蚀: ['magicAtk', 'dotDamageBonus', 'effectHit', 'cdr', 'maxHp', 'effectResist'],
  庇护: ['maxHp', 'shieldPower', 'cdr', 'def', 'magicDef', 'controlResist'],
  复苏: ['hotPower', 'healPower', 'cdr', 'magicAtk', 'maxHp', 'effectResist'],
  急救: ['healPower', 'magicAtk', 'cdr', 'maxHp', 'controlResist', 'effectResist'],
  咒术: ['effectHit', 'debuffPower', 'cdr', 'maxHp', 'magicAtk', 'effectResist'],
  战歌: ['buffPower', 'buffDurationBonus', 'cdr', 'maxHp', 'magicAtk', 'controlResist'],
};

/**
 * 12 职业装备分类与 36 把流派专属武器
 * route 格式：[branch, name, primaryStat, fixedAffix, pool, icon, crest]
 * 完整区分 6 大武器主属性：物攻(atk)、法伤(magicAtk)、最大生命(maxHp)、冷却缩减(cdr)、暴击率(critRate)、暴击伤害(critDmg)
 */
const weapons = {
  shield_knight: {
    roleGroup: 'vanguard',
    weaponCategory: '盾械',
    armor: ['重甲', '战甲', '圣甲'],
    routes: [
      ['铁壁', '城墙大盾', 'maxHp', 'controlResist', '铁壁', 'shield', 'castle'],
      ['守护', '誓约剑盾', 'magicAtk', 'cdr', '守护', 'shield_bash', 'sword'],
      ['圣盾', '光铸盾', 'maxHp', 'shieldPower', '圣盾', 'shield_reflect', 'holy'],
    ],
  },
  wild_colossus: {
    roleGroup: 'vanguard',
    weaponCategory: '重兵',
    armor: ['重甲', '战甲'],
    routes: [
      ['碎骨', '裂岳重拳', 'atk', 'critRate', '武斗', 'wpn_battle_axe', 'droplet'],
      ['血怒', '赤髓战锤', 'maxHp', 'hpRegen', '坚守', 'wpn_holy_mace', 'heart'],
      ['泰坦', '泰坦石柱', 'critDmg', 'atk', '强袭', 'wpn_halberd', 'whirlwind'],
    ],
  },
  shadow_assassin: {
    roleGroup: 'striker',
    weaponCategory: '利刃',
    armor: ['轻甲', '战甲'],
    routes: [
      ['放血', '新月双匕', 'critDmg', 'armorPen', '强袭', 'wpn_twin_daggers', 'stars'],
      ['刺杀', '穿隙刃', 'critRate', 'armorPen', '强袭', 'dagger', 'broken_shield'],
      ['分身', '追猎短剑', 'atk', 'cdr', '武斗', 'wpn_mithril_katana', 'bullseye'],
    ],
  },
  gunblade_dancer: {
    roleGroup: 'striker',
    weaponCategory: '铳刃',
    armor: ['战甲', '轻甲'],
    routes: [
      ['华尔兹', '双星铳刃', 'cdr', 'atk', '武斗', 'fist', 'shockwave'],
      ['猎杀', '追魂刺铳', 'critRate', 'critDmg', '强袭', 'fist', 'cleave'],
      ['重炮', '轰鸣重炮', 'atk', 'armorPen', '武斗', 'fist', 'broken_shield'],
    ],
  },
  frost_mage: {
    roleGroup: 'arcanist',
    weaponCategory: '元素法器',
    armor: ['法袍', '轻甲'],
    routes: [
      ['极寒', '霜封法球', 'cdr', 'controlPower', '术控', 'orb', 'frost'],
      ['冰爆', '裂冰杖', 'critDmg', 'magicAtk', '秘法', 'wpn_crystal_wand', 'ice_bolt'],
      ['冰晶', '晶簇书', 'magicAtk', 'cdr', '术控', 'tome', 'frost'],
    ],
  },
  flame_mage: {
    roleGroup: 'arcanist',
    weaponCategory: '元素法器',
    armor: ['法袍', '轻甲'],
    routes: [
      ['业火', '业火残卷', 'magicAtk', 'dotDamageBonus', '侵蚀', 'tome', 'fire'],
      ['爆裂', '过载熔核杖', 'critRate', 'magicAtk', '秘法', 'wpn_arcane_staff', 'fire_wave'],
      ['焦土', '焦土火山珠', 'critDmg', 'magicAtk', '秘法', 'meteor', 'fire'],
    ],
  },
  thunder_mage: {
    roleGroup: 'arcanist',
    weaponCategory: '元素法器',
    armor: ['法袍', '轻甲'],
    routes: [
      ['超载', '聚电杖', 'cdr', 'magicAtk', '秘法', 'wpn_crystal_wand', 'lightning'],
      ['雷链', '鸣雷珠', 'critRate', 'magicAtk', '秘法', 'orb', 'lightning_storm'],
      ['天罚', '天罚权杖', 'magicAtk', 'critDmg', '秘法', 'wpn_holy_mace', 'lightning'],
    ],
  },
  tide_mage: {
    roleGroup: 'sanctuary',
    weaponCategory: '元素法器',
    armor: ['法袍', '战甲', '圣甲'],
    routes: [
      ['喷涌', '涌泉权杖', 'magicAtk', 'effectHit', '术控', 'wpn_arcane_staff', 'droplet'],
      ['潮汐', '逆潮法环', 'cdr', 'shieldPower', '庇护', 'orb', 'cycle'],
      ['浸润', '甘露净瓶', 'maxHp', 'healPower', '复苏', 'flask', 'heal'],
    ],
  },
  life_priest: {
    roleGroup: 'sanctuary',
    weaponCategory: '圣域法器',
    armor: ['法袍', '战甲', '圣甲'],
    routes: [
      ['生长', '藤木杖', 'magicAtk', 'hotPower', '复苏', 'wpn_crystal_wand', 'tree'],
      ['绽放', '花冠铃', 'maxHp', 'healPower', '复苏', 'bell', 'heal'],
      ['庇护', '常青枝', 'cdr', 'hotPower', '复苏', 'tree', 'heart'],
    ],
  },
  holy_bishop: {
    roleGroup: 'sanctuary',
    weaponCategory: '圣域法器',
    armor: ['法袍', '重甲', '圣甲'],
    routes: [
      ['圣愈', '晨光权杖', 'magicAtk', 'healPower', '急救', 'wpn_holy_mace', 'sunbeams'],
      ['祷言', '祷言书', 'cdr', 'healPower', '急救', 'tome', 'holy'],
      ['神迹', '曙光圣器', 'maxHp', 'shieldPower', '急救', 'holy', 'angel_wings'],
    ],
  },
  curse_warlock: {
    roleGroup: 'arcanist',
    weaponCategory: '诅咒魔典',
    armor: ['法袍', '轻甲'],
    routes: [
      ['虚弱', '蚀骨书', 'magicAtk', 'debuffPower', '咒术', 'tome', 'skull'],
      ['腐蚀', '枯萎杖', 'cdr', 'effectHit', '咒术', 'wpn_arcane_staff', 'poison'],
      ['深渊', '深渊魔典', 'critRate', 'debuffPower', '咒术', 'tome', 'plague'],
    ],
  },
  war_bard: {
    roleGroup: 'sanctuary',
    weaponCategory: '战歌乐器',
    armor: ['法袍', '战甲', '圣甲'],
    routes: [
      ['战歌', '行军鼓', 'maxHp', 'buffPower', '战歌', 'drum', 'war_horn'],
      ['颂歌', '银弦琴', 'magicAtk', 'buffDurationBonus', '战歌', 'lyre', 'stars'],
      ['乐章', '回响笛', 'cdr', 'buffPower', '战歌', 'flute', 'sound_waves'],
    ],
  },
};

export const CLASS_EQUIP_PROFILES = Object.freeze(
  Object.fromEntries(
    Object.entries(weapons).map(([charId, cfg]) => [
      charId,
      Object.freeze({
        charId,
        roleGroup: cfg.roleGroup,
        roleGroupName: EQUIP_ROLE_GROUPS[cfg.roleGroup]?.name || '通用',
        weaponCategory: cfg.weaponCategory,
        armorFamilies: Object.freeze([...cfg.armor]),
        weaponStats: Object.freeze([...new Set(cfg.routes.map((r) => r[2]))]),
      }),
    ])
  )
);

// 5 大防具分类（重甲/战甲/轻甲/法袍 + 新增圣甲）× 3 部位 = 15 件防具
const armor = [
  ['plate', '重甲', 0.8, ['堡垒甲', '铁壁盔', '坚守腿甲'], ['shieldPower', 'controlPower', 'dotDamageReduction'], ['plate', 'iron', 'greaves'], ['plate_armor', 'plate_helm', 'plate_pants']],
  ['mail', '战甲', 0.6, ['征战甲', '战冠', '行军腿甲'], ['hpRegen', 'controlResist', 'cdr'], ['mail', 'crest', 'steel'], ['mail_armor', 'mail_helm', 'mail_pants']],
  ['hide', '轻甲', 0.4, ['夜行甲', '鹰眼兜帽', '游猎腿甲'], ['debuffResist', 'effectHit', 'controlDurationReduction'], ['leather', 'hood', 'leather'], ['hide_armor', 'hide_helm', 'hide_pants']],
  ['robe', '法袍', 0.2, ['织星袍', '灵纹冠', '秘纹长裤'], ['magicDef', 'healPower', 'cdr'], ['rune', 'abyss', 'cloth'], ['robe_armor', 'robe_helm', 'robe_pants']],
  ['sacred', '圣甲', 0.5, ['圣辉铠', '圣辉冠', '圣纹腿甲'], ['shieldPower', 'healPower', 'cdr'], ['plate', 'crest', 'greaves'], ['plate_armor', 'mail_helm', 'plate_pants']],
];

export const templates = [];

// 1. 36 把职业流派专属武器
for (const [owner, { routes, weaponCategory, roleGroup }] of Object.entries(weapons)) {
  routes.forEach(([branch, name, primaryStat, fixed, pool, icon, crest], i) => {
    const base = primaryStat === 'maxHp' ? 55 : RATE_PRIMARY_STATS.has(primaryStat) ? RATE_PRIMARY_BASE[primaryStat] : 9;
    templates.push({
      id: `${owner}_${i + 1}`,
      artId: `${owner}_${i + 1}`,
      slot: 'weapon',
      owner,
      roleGroup,
      category: weaponCategory,
      branch,
      name,
      primaryStat,
      fixed,
      pool,
      icon,
      crest,
      base,
      shares: { [primaryStat]: primaryStat === 'maxHp' || primaryStat === 'atk' || primaryStat === 'magicAtk' ? 0.85 : 1 },
    });
  });
}

// 2. 15 件防具（5 大甲系 × 护甲/头盔/腿甲）
for (const [id, family, ratio, names, extras, icons, artIds] of armor) {
  ['armor', 'helm', 'pants'].forEach((slot, i) => {
    templates.push({
      id: `${id}_${slot}`,
      artId: artIds[i],
      family,
      category: family,
      slot,
      name: names[i],
      extra: extras[i],
      icon: `eq_${slot}_${icons[i]}`,
      shares: i ? { def: ratio, magicDef: 1 - ratio } : { maxHp: 1 },
    });
  });
}

// 3. 20 件细分饰品（10 枚戒指 + 10 枚护符），区分主属性、词条池与推荐职业大类
const accessoryDefs = [
  // 戒指（10 种：物攻/法伤/生命/冷却/暴击/暴伤/物防/魔抗）
  ['ring_fire', 'ring_fire', 'ring', '锋刃戒', '强袭', 'atk', 'striker'],
  ['ring_gem', 'ring_gem', 'ring', '秘法戒', '秘法', 'magicAtk', 'arcanist'],
  ['ring_plain', 'ring_plain', 'ring', '壁垒戒', '坚守', 'maxHp', 'vanguard'],
  ['ring_eternal', 'ring_eternal', 'ring', '回响戒', '战歌', 'cdr', 'sanctuary'],
  ['ring_crit', 'ring_fire', 'ring', '裂魂戒', '强袭', 'critRate', 'striker'],
  ['ring_critdmg', 'ring_gem', 'ring', '裁决戒', '秘法', 'critDmg', 'arcanist'],
  ['ring_iron', 'ring_plain', 'ring', '铁心戒', '铁壁', 'def', 'vanguard'],
  ['ring_aegis', 'ring_eternal', 'ring', '圣辉戒', '守护', 'magicDef', 'vanguard'],
  ['ring_fury', 'ring_fire', 'ring', '血怒戒', '武斗', 'atk', 'vanguard'],
  ['ring_curse', 'ring_gem', 'ring', '星咏戒', '咒术', 'magicAtk', 'arcanist'],
  // 护符（10 种：暴伤/生命/冷却/治疗/物防/护盾/法伤/物攻/暴击/魔抗）
  ['amulet_soul', 'amulet_soul', 'amulet', '猎杀符', '强袭', 'critDmg', 'striker'],
  ['amulet_pendant', 'amulet_pendant', 'amulet', '守护符', '庇护', 'maxHp', 'vanguard'],
  ['amulet_oracle', 'amulet_oracle', 'amulet', '时序符', '术控', 'cdr', 'arcanist'],
  ['amulet_necklace', 'amulet_necklace', 'amulet', '慈悲符', '急救', 'healPower', 'sanctuary'],
  ['amulet_counter', 'amulet_pendant', 'amulet', '反震符', '铁壁', 'def', 'vanguard'],
  ['amulet_aegis', 'amulet_necklace', 'amulet', '灵盾符', '圣盾', 'shieldPower', 'vanguard'],
  ['amulet_burn', 'amulet_oracle', 'amulet', '噬咒符', '侵蚀', 'magicAtk', 'arcanist'],
  ['amulet_rage', 'amulet_soul', 'amulet', '狂血符', '武斗', 'atk', 'striker'],
  ['amulet_swift', 'amulet_soul', 'amulet', '迅捷符', '强袭', 'critRate', 'striker'],
  ['amulet_ward', 'amulet_pendant', 'amulet', '秘抗符', '守护', 'magicDef', 'sanctuary'],
];

for (const [id, artId, slot, name, pool, stat, roleGroup] of accessoryDefs) {
  const isRate = RATE_PRIMARY_STATS.has(stat);
  const base = isRate
    ? RATE_PRIMARY_BASE[stat]
    : slot === 'amulet'
      ? stat === 'maxHp' ? 35 : stat === 'def' || stat === 'magicDef' ? 5 : 6
      : stat === 'maxHp' ? 30 : stat === 'def' || stat === 'magicDef' ? 4 : 5;
  templates.push({
    id,
    artId,
    slot,
    name,
    pool,
    primaryStat: stat,
    roleGroup,
    category: EQUIP_ROLE_GROUPS[roleGroup]?.name || '通用饰品',
    icon: `eq_${artId}`,
    base,
    shares: { [stat]: 1 },
  });
}

export const gearById = Object.fromEntries(templates.map((t) => [t.id, t]));

export function canWear(item, hero) {
  const t = gearById[item.templateId];
  if (!t) return true;
  const id = hero?.characterId || hero?.classId;
  if (t.owner) return t.owner === id;
  if (t.family) return Boolean(weapons[id]?.armor.includes(t.family));
  return true;
}

export function pickTemplate(slot, heroes, rng) {
  const available = templates.filter((t) => t.slot === slot);
  const preferred = available.filter((t) =>
    heroes.some((h) => {
      if (!canWear({ templateId: t.id }, h)) return false;
      if (t.owner || t.family) return true;
      // 饰品优先匹配出战队伍的职业大类，提高有效掉落率
      const prof = CLASS_EQUIP_PROFILES[h.characterId || h.classId];
      return !t.roleGroup || prof?.roleGroup === t.roleGroup;
    })
  );
  return rng.pick(preferred.length && rng.chance(0.72) ? preferred : available);
}

export function fixedValue(stat) {
  return ({
    critDmg: 0.10,
    armorPen: 0.03,
    maxHp: 0.08,
    atk: 0.06,
    magicAtk: 0.06,
    buffDurationBonus: 0.35,
  })[stat] ?? 0.05;
}

export function mainMods(t, slot, scale) {
  const mods = Object.entries(t.shares).map(([stat, share]) => {
    if (RATE_PRIMARY_STATS.has(stat)) {
      const baseRate = t.base ?? RATE_PRIMARY_BASE[stat] ?? 0.04;
      const grown = baseRate * (1 + Math.log1p(Math.max(0, scale - 1)) * 0.24) * share;
      const cap = RATE_PRIMARY_CAP[stat] ?? 0.3;
      const value = Math.round(Math.min(cap, Math.max(baseRate * 0.85, grown)) * 1000) / 1000;
      return { stat, mode: 'flat', isPrimary: true, value };
    }
    return {
      stat,
      mode: 'flat',
      isPrimary: true,
      value: Math.max(1, Math.round((t.base ?? slot.baseValue) * share * scale)),
    };
  });
  if (t.fixed) {
    const { stat, mode, label } = gearAffixes.find((a) => a.stat === t.fixed);
    mods.push({ stat, mode, label, value: fixedValue(stat), isFixed: true });
  }
  return mods;
}

const economy = AFFIX_POOL.filter((a) => ['goldBonus', 'expBonus'].includes(a.stat));
const defense = ['maxHp', 'def', 'magicDef', 'effectResist', 'controlResist', 'dotDamageReduction'];
const slotDefense = {
  armor: ['shieldPower', 'dmgReduction', 'hpRegen', 'debuffResist'],
  helm: ['healPower', 'controlPower', 'effectHit', 'cdr', 'debuffResist'],
  pants: ['controlDurationReduction', 'hpRegen', 'cdr', 'debuffResist', 'dmgReduction'],
};
// 各防具系部位特色词条（保持防具纯防御/功能/控制抗性/冷却/治疗/护盾定位，不含攻击/暴击词条）
const familySlotExtras = {
  '重甲:armor': ['dmgReduction'],
  '战甲:helm': ['controlResist'],
  '轻甲:helm': ['cdr'],
  '圣甲:armor': ['healPower'],
  '圣甲:pants': ['shieldPower'],
  '法袍:helm': ['effectHit'],
};
// 仅裤子与护符允许刷出金币/经验经济词条；武器、胸甲、头盔、戒指专注纯战斗词条
const ECONOMY_ALLOWED_SLOTS = new Set(['pants', 'amulet']);

export function affixTemplate(item) {
  return gearById[item.templateId] || (slotDefense[item.slot] ? { slot: item.slot } : null);
}

// Five equal strength bands across the attainable range, independent of the source.
export function affixLevel(mod) {
  const cfg = gearAffixes.find((a) => a.stat === mod.stat && a.mode === mod.mode);
  if (!cfg || mod.isPrimary || mod.isFixed) return null;
  const min = cfg.min * 0.97;
  const max = cfg.max * 1.39;
  return Math.max(1, Math.min(5, 1 + Math.floor((5 * (mod.value - min)) / (max - min))));
}

export function candidates(t) {
  if (!t) return AFFIX_POOL;
  if (slotDefense[t.slot]) {
    const famExtras = t.family ? familySlotExtras[`${t.family}:${t.slot}`] || [] : [];
    const allowed = new Set([...defense, ...slotDefense[t.slot], ...famExtras]);
    return gearAffixes
      .filter((a) => allowed.has(a.stat))
      .map((a) => ({ ...a, weight: a.stat === t.extra || famExtras.includes(a.stat) ? 3 : 1 }));
  }
  const stats = pools[t.pool] || pools.坚守;
  return stats
    .map((stat, i) => ({ ...gearAffixes.find((a) => a.stat === stat), weight: i < 3 ? 3 : 1 }))
    .filter((a) => a && a.stat !== t.fixed);
}

export function accepts(t, mod) {
  const econ = t && ECONOMY_ALLOWED_SLOTS.has(t.slot) ? economy : [];
  return [...candidates(t), ...econ].some((a) => a.stat === mod.stat && a.mode === mod.mode);
}

export function rollGear(rng, t, count, tier, kept = []) {
  const result = [...kept];
  const allowEconomy = Boolean(t && ECONOMY_ALLOWED_SLOTS.has(t.slot));
  const old = AFFIX_POOL.filter((a) => !kept.some((m) => m.stat === a.stat));
  const options = candidates(t).filter((a) => !kept.some((m) => m.stat === a.stat));
  let first = !slotDefense[t.slot];
  while (result.length < count && options.length > 0) {
    const token = old.length ? rng.weightedPick(old) : null;
    if (token) old.splice(old.indexOf(token), 1);
    let pick = null;
    if (allowEconomy && token && economy.includes(token)) {
      pick = token;
    } else {
      const preferred = options.filter((a) => a.weight === 3);
      pick = rng.weightedPick(first && preferred.length ? preferred : options);
      options.splice(options.indexOf(pick), 1);
      first = false;
    }
    const { stat, mode, label, min, max } = pick;
    const value = Math.round(rng.range(min, max) * (0.85 + tier * 0.12) * 1000) / 1000;
    result.push({ stat, mode, label, value, isPrimary: false });
  }
  return result;
}
