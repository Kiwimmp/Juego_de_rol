import { AFFIX_POOL } from './items.js';

// Template and armor-slot pools share the combat stat definitions below.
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

// First three stats are preferred.
export const pools = {
  坚守: ["maxHp", "def", "magicDef", "effectResist", "controlResist", "cdr"],
  武斗: ["atk", "maxHp", "cdr", "critRate", "lifesteal", "armorPen"],
  强袭: ["atk", "critRate", "critDmg", "armorPen", "cdr", "lifesteal"],
  秘法: ["magicAtk", "critRate", "critDmg", "armorPen", "cdr", "maxHp"],
  术控: ["effectHit", "controlPower", "cdr", "magicAtk", "maxHp", "controlResist"],
  侵蚀: ["magicAtk", "dotDamageBonus", "effectHit", "cdr", "maxHp", "effectResist"],
  庇护: ["maxHp", "shieldPower", "cdr", "def", "magicDef", "controlResist"],
  复苏: ["hotPower", "healPower", "cdr", "magicAtk", "maxHp", "effectResist"],
  急救: ["healPower", "magicAtk", "cdr", "maxHp", "controlResist", "effectResist"],
  咒术: ["effectHit", "debuffPower", "cdr", "maxHp", "magicAtk", "effectResist"],
  战歌: ["buffPower", "buffDurationBonus", "cdr", "maxHp", "magicAtk", "controlResist"],
};

// Character, armor classes, then [branch, name, intrinsic, pool, silhouette, crest].
const weapons = {
  shield_knight: { armor: ["重甲", "战甲"], routes: [
    ["铁壁", "城墙大盾", "controlResist", "坚守", "shield", "castle"],
    ["守护", "誓约剑盾", "cdr", "坚守", "shield_bash", "sword"],
    ["圣盾", "光铸盾", "shieldPower", "庇护", "shield_reflect", "holy"],
  ] },
  berserker_guard: { armor: ["重甲", "战甲"], routes: [
    ["血怒", "赤血斧", "critRate", "武斗", "wpn_battle_axe", "droplet"],
    ["不灭", "坚忍锤", "maxHp", "坚守", "wpn_holy_mace", "heart"],
    ["复仇", "倒刺长枪", "critDmg", "强袭", "wpn_halberd", "whirlwind"],
  ] },
  shadow_assassin: { armor: ["轻甲", "战甲"], routes: [
    ["暗杀", "新月双匕", "critDmg", "强袭", "wpn_twin_daggers", "stars"],
    ["破绽", "穿隙刃", "armorPen", "强袭", "dagger", "broken_shield"],
    ["猎杀", "追猎短剑", "critRate", "武斗", "wpn_mithril_katana", "bullseye"],
  ] },
  combo_fighter: { armor: ["战甲", "轻甲"], routes: [
    ["蓄势", "沉铁拳套", "cdr", "武斗", "fist", "shockwave"],
    ["百裂", "疾风拳刃", "critRate", "强袭", "fist", "cleave"],
    ["破军", "破阵臂铠", "armorPen", "武斗", "fist", "broken_shield"],
  ] },
  frost_mage: { armor: ["法袍", "轻甲"], routes: [
    ["极寒", "霜封法球", "controlPower", "术控", "orb", "frost"],
    ["冰爆", "裂冰杖", "critDmg", "秘法", "wpn_crystal_wand", "ice_bolt"],
    ["冰晶", "晶簇书", "cdr", "术控", "tome", "frost"],
  ] },
  flame_mage: { armor: ["法袍", "轻甲"], routes: [
    ["蓄热", "余烬书", "dotDamageBonus", "侵蚀", "tome", "fire"],
    ["爆炎", "熔核杖", "critRate", "秘法", "wpn_arcane_staff", "fire_wave"],
    ["焚天", "焚天宝珠", "critDmg", "秘法", "meteor", "fire"],
  ] },
  thunder_mage: { armor: ["法袍", "轻甲"], routes: [
    ["超载", "聚电杖", "cdr", "秘法", "wpn_crystal_wand", "lightning"],
    ["雷链", "鸣雷珠", "critRate", "秘法", "orb", "lightning_storm"],
    ["天罚", "天罚权杖", "critDmg", "秘法", "wpn_holy_mace", "lightning"],
  ] },
  tide_mage: { armor: ["法袍", "战甲"], routes: [
    ["深海", "深海杖", "effectHit", "术控", "wpn_arcane_staff", "droplet"],
    ["潮汐", "环潮珠", "cdr", "庇护", "orb", "cycle"],
    ["泉涌", "清泉瓶", "healPower", "复苏", "flask", "heal"],
  ] },
  life_priest: { armor: ["法袍", "战甲"], routes: [
    ["生长", "藤木杖", "hotPower", "复苏", "wpn_crystal_wand", "tree"],
    ["绽放", "花冠铃", "healPower", "复苏", "bell", "heal"],
    ["庇护", "常青枝", "cdr", "复苏", "tree", "heart"],
  ] },
  holy_bishop: { armor: ["法袍", "重甲"], routes: [
    ["圣愈", "晨光权杖", "healPower", "急救", "wpn_holy_mace", "sunbeams"],
    ["祷言", "祷言书", "cdr", "急救", "tome", "holy"],
    ["神迹", "曙光圣器", "maxHp", "急救", "holy", "angel_wings"],
  ] },
  curse_warlock: { armor: ["法袍", "轻甲"], routes: [
    ["虚弱", "蚀骨书", "debuffPower", "咒术", "tome", "skull"],
    ["腐蚀", "枯萎杖", "effectHit", "咒术", "wpn_arcane_staff", "poison"],
    ["深渊", "深渊魔典", "cdr", "咒术", "tome", "plague"],
  ] },
  war_bard: { armor: ["法袍", "战甲"], routes: [
    ["战歌", "行军鼓", "buffPower", "战歌", "drum", "war_horn"],
    ["颂歌", "银弦琴", "buffDurationBonus", "战歌", "lyre", "stars"],
    ["乐章", "回响笛", "cdr", "战歌", "flute", "sound_waves"],
  ] },
};

const armor = [
  ['plate', '重甲', 0.8, ['堡垒甲','铁壁盔','坚守腿甲'], ['shieldPower','controlPower','dotDamageReduction'], ['plate','iron','greaves']],
  ['mail', '战甲', 0.6, ['征战甲','战冠','行军腿甲'], ['hpRegen','controlResist','cdr'], ['mail','crest','steel']],
  ['hide', '轻甲', 0.4, ['夜行甲','鹰眼兜帽','游猎腿甲'], ['debuffResist','effectResist','controlDurationReduction'], ['leather','hood','leather']],
  ['robe', '法袍', 0.2, ['织星袍','灵纹冠','秘纹长裤'], ['magicDef','healPower','cdr'], ['rune','abyss','cloth']],
];

export const templates = [];
for (const [owner, {routes}] of Object.entries(weapons)) {
  const stat = owner === 'shield_knight' ? 'maxHp'
    : ['berserker_guard','shadow_assassin','combo_fighter'].includes(owner) ? 'atk' : 'magicAtk';
  routes.forEach(([branch, name, fixed, pool, icon, crest], i) => {
    templates.push({id: owner + '_' + (i+1), slot:'weapon', owner, branch, name, fixed, pool, icon, crest,
      base: stat === 'maxHp' ? 55 : 9, shares: {[stat]: 0.8}});
  });
}
for (const [id, family, ratio, names, extras, icons] of armor) {
  ['armor','helm','pants'].forEach((slot,i) => {
    templates.push({id: id+'_'+slot, family, slot, name:names[i], extra:extras[i],
      icon:'eq_'+slot+'_'+icons[i], shares:i ? {def:ratio, magicDef:1-ratio} : {maxHp:1}});
  });
}
for (const [name, pool, icon, stat='maxHp'] of [
  ['锋刃戒','强袭','ring_fire','atk'], ['秘法戒','秘法','ring_gem','magicAtk'],
  ['壁垒戒','坚守','ring_plain'], ['回响戒','战歌','ring_eternal'],
  ['猎杀符','强袭','amulet_soul'], ['守护符','庇护','amulet_pendant'],
  ['时序符','术控','amulet_oracle'], ['慈悲符','急救','amulet_necklace'],
]) {
  const slot = icon.split('_')[0];
  templates.push({id:icon, slot, name, pool, icon:'eq_'+icon,
    base:slot==='amulet' ? 35 : stat==='maxHp' ? 30 : 5, shares:{[stat]:1}});
}
export const gearById = Object.fromEntries(templates.map(t=>[t.id,t]));
export function canWear(item, hero) {
  const t = gearById[item.templateId];
  if (!t) return true;
  const id = hero?.characterId || hero?.classId;
  return t.owner ? t.owner === id : !t.family || weapons[id]?.armor.includes(t.family);
}

export function pickTemplate(slot, heroes, rng) {
  const available = templates.filter(t=>t.slot===slot);
  const preferred = available.filter(t=>heroes.some(h=>canWear({templateId:t.id},h)));
  return rng.pick(preferred.length && rng.chance(0.7) ? preferred : available);
}

export function fixedValue(stat) {
  return ({critDmg:0.10, armorPen:0.03, maxHp:0.08, buffDurationBonus:0.35})[stat] ?? 0.05;
}

export function mainMods(t, slot, scale) {
  const mods = Object.entries(t.shares).map(([stat,share])=>({
    stat, mode:'flat', isPrimary:true, value:Math.max(1,Math.round((t.base ?? slot.baseValue)*share*scale)),
  }));
  if (t.fixed) {
    const {stat, mode, label} = gearAffixes.find(a=>a.stat===t.fixed);
    mods.push({stat, mode, label, value:fixedValue(stat), isFixed:true});
  }
  return mods;
}

const economy = AFFIX_POOL.filter(a=>['goldBonus','expBonus'].includes(a.stat));
const defense = ['maxHp','def','magicDef','effectResist','controlResist','dotDamageReduction'];
const slotDefense = {
  armor: ['shieldPower','dmgReduction','hpRegen','debuffResist'],
  helm: ['healPower','controlPower','cdr','debuffResist'],
  pants: ['controlDurationReduction','hpRegen','cdr','debuffResist'],
};

// Older saves can lack a template. Their next roll still respects the armor slot.
export function affixTemplate(item) {
  return gearById[item.templateId] || (slotDefense[item.slot] ? {slot:item.slot} : null);
}

// Five equal strength bands across the attainable range, independent of the source.
export function affixLevel(mod) {
  const cfg = gearAffixes.find(a => a.stat === mod.stat && a.mode === mod.mode);
  if (!cfg || mod.isPrimary || mod.isFixed) return null;
  const min = cfg.min * 0.97; // first rarity with random affixes
  const max = cfg.max * 1.39; // legendary reforge
  return Math.max(1, Math.min(5, 1 + Math.floor(5 * (mod.value - min) / (max - min))));
}
export function candidates(t) {
  if (!t) return AFFIX_POOL;
  if (slotDefense[t.slot]) {
    const allowed = new Set([...defense, ...slotDefense[t.slot]]);
    return gearAffixes.filter(a => allowed.has(a.stat))
      .map(a => ({...a, weight:a.stat === t.extra ? 3 : 1}));
  }
  const stats = pools[t.pool];
  return stats.map((stat,i)=>({...gearAffixes.find(a=>a.stat===stat), weight:i<3?3:1}))
    .filter(a=>a.stat!==t.fixed);
}
export function accepts(t, mod) {
  return [...candidates(t),...economy].some(a=>a.stat===mod.stat && a.mode===mod.mode);
}

// Sample the old pool for economic slots only, keeping their marginal odds.
export function rollGear(rng, t, count, tier, kept=[]) {
  const result = [...kept];
  const old = AFFIX_POOL.filter(a=>!kept.some(m=>m.stat===a.stat));
  const options = candidates(t).filter(a=>!kept.some(m=>m.stat===a.stat));
  let first = !slotDefense[t.slot]; // Armor specialties are weighted, never guaranteed.
  while (result.length<count) {
    const token = rng.weightedPick(old);
    old.splice(old.indexOf(token),1);
    let pick = token;
    if (!economy.includes(token)) {
      const preferred = options.filter(a=>a.weight===3);
      pick = rng.weightedPick(first && preferred.length ? preferred : options);
      options.splice(options.indexOf(pick),1);
      first = false;
    }
    const {stat, mode, label, min, max} = pick;
    const value = Math.round(rng.range(min,max)*(0.85+tier*0.12)*1000)/1000;
    result.push({stat, mode, label, value, isPrimary:false});
  }
  return result;
}
