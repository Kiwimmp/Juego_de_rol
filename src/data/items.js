/**
 * 装备系统配置表：槽位、稀有度权重、主属性与随机副词条池
 */

export const EQUIPMENT_SLOTS = [
  { id: 'weapon', name: '武器', primaryStat: 'atk', baseValue: 9, scalePerLevel: 1.13 },
  { id: 'armor', name: '护甲', primaryStat: 'maxHp', baseValue: 55, scalePerLevel: 1.13 },
  { id: 'helm', name: '头盔', primaryStat: 'def', baseValue: 5, scalePerLevel: 1.12 },
  { id: 'ring', name: '戒指', primaryStat: 'atk', baseValue: 5, scalePerLevel: 1.12 },
  { id: 'amulet', name: '护符', primaryStat: 'maxHp', baseValue: 35, scalePerLevel: 1.12 },
  { id: 'pants', name: '裤子', primaryStat: 'def', baseValue: 4, scalePerLevel: 1.12 },
];

export const ITEM_RARITIES = [
  { id: 'common', name: '普通', color: '#9ca3af', weight: 52, statMul: 1.0, affixCount: 0, salvageGold: 5 },
  { id: 'uncommon', name: '优秀', color: '#22c55e', weight: 28, statMul: 1.25, affixCount: 1, salvageGold: 14 },
  { id: 'rare', name: '精良', color: '#3b82f6', weight: 13, statMul: 1.55, affixCount: 2, salvageGold: 35 },
  { id: 'epic', name: '史诗', color: '#a855f7', weight: 5.5, statMul: 1.95, affixCount: 3, salvageGold: 90 },
  { id: 'legendary', name: '传说', color: '#f59e0b', weight: 1.5, statMul: 2.5, affixCount: 4, salvageGold: 240 },
];

/**
 * 副词条池：支持 flat（随装等成长）和 pct（比例型）
 */
export const AFFIX_POOL = [
  { id: 'atk_pct', stat: 'atk', mode: 'pct', label: '攻击力', min: 0.04, max: 0.14, weight: 18 },
  { id: 'hp_pct', stat: 'maxHp', mode: 'pct', label: '最大生命', min: 0.05, max: 0.16, weight: 18 },
  { id: 'def_pct', stat: 'def', mode: 'pct', label: '防御力', min: 0.04, max: 0.14, weight: 15 },
  { id: 'crit_rate', stat: 'critRate', mode: 'flat', label: '暴击率', min: 0.015, max: 0.055, weight: 12 },
  { id: 'crit_dmg', stat: 'critDmg', mode: 'flat', label: '暴击伤害', min: 0.08, max: 0.25, weight: 12 },
  { id: 'magic_atk_pct', stat: 'magicAtk', mode: 'pct', label: '法伤', min: 0.04, max: 0.14, weight: 10 },
  { id: 'magic_def_pct', stat: 'magicDef', mode: 'pct', label: '魔抗', min: 0.04, max: 0.14, weight: 10 },
  { id: 'cdr', stat: 'cdr', mode: 'flat', label: '冷却缩减', min: 0.025, max: 0.08, weight: 10 },
  { id: 'lifesteal', stat: 'lifesteal', mode: 'flat', label: '生命偷取', min: 0.01, max: 0.035, weight: 7 },
  { id: 'gold_bonus', stat: 'goldBonus', mode: 'flat', label: '金币掉落', min: 0.05, max: 0.18, weight: 8 },
  { id: 'exp_bonus', stat: 'expBonus', mode: 'flat', label: '经验获取', min: 0.05, max: 0.15, weight: 8 },
];

export const ITEM_NAME_PREFIXES = {
  weapon: ['铁铸长剑', '猎魔战刃', '符文重剑', '秘银太刀', '破晓巨刃'],
  armor: ['皮甲', '锁子甲', '精钢板甲', '符文战铠', '龙鳞圣甲'],
  helm: ['旅人兜帽', '铁面盔', '骑士头盔', '秘法冠冕', '深渊王冠'],
  ring: ['铜戒', '赤玉指环', '鹰眼之戒', '血誓魔戒', '永恒星环'],
  amulet: ['木雕护符', '银月吊坠', '守护徽记', '灵魂晶核', '神谕圣印'],
  pants: ['粗布长裤', '皮甲护腿', '板甲战裤', '符文腿铠', '龙鳞护腿'],
};

/**
 * 宝石（钻孔镶嵌）：每种宝石提供固定词条，宝石等级由后续合成决定，当前统一 Lv.1
 */
export const GEMS = {
  ruby: { id: 'ruby', name: '赤红宝石', stat: 'atk', mode: 'pct', perLevel: 0.02, desc: '攻击力 +2%' },
  sapphire: { id: 'sapphire', name: '湛蓝宝石', stat: 'maxHp', mode: 'pct', perLevel: 0.02, desc: '最大生命 +2%' },
  emerald: { id: 'emerald', name: '翠绿宝石', stat: 'critRate', mode: 'flat', perLevel: 0.012, desc: '暴击率 +1.2%' },
  topaz: { id: 'topaz', name: '雷光宝石', stat: 'critDmg', mode: 'flat', perLevel: 0.05, desc: '暴击伤害 +5%' },
  amethyst: { id: 'amethyst', name: '虚空宝石', stat: 'armorPen', mode: 'flat', perLevel: 0.012, desc: '穿甲 +1.2%' },
  diamond: { id: 'diamond', name: '钻石', stat: 'cdr', mode: 'flat', perLevel: 0.012, desc: '冷却缩减 +1.2%' },
};

export const GEM_LIST = Object.values(GEMS);

/** 各稀有度默认孔数（普通~传说） */
export const SOCKET_COUNT_BY_RARITY = [0, 1, 1, 2, 3];

/** 装备等级要求区间：1-10 / 11-20 / 21-30 … */
export function getItemLevelBand(itemLevel) {
  const lv = Math.max(1, Math.floor(itemLevel || 1));
  const min = Math.floor((lv - 1) / 10) * 10 + 1;
  return { min, max: min + 9, label: `Lv.${min}-${min + 9}` };
}

export const LOOT_CONFIG = Object.freeze({
  /** 3+1 规则：小关专注金币与经验，不掉落装备 */
  MINOR_DROP_CHANCE: 0,
  /** 大关精英小队普通成员掉落率（3 名普通精英×0.65 + 队长100% + 通关3连装备箱 ≈ 6件/大关，支撑4人20槽同步成长） */
  MAJOR_MEMBER_DROP_CHANCE: 0.65,
  /** 兼容旧脚本字段名 */
  NORMAL_DROP_CHANCE: 0.65,
  /** 大关队长 / 通关宝箱装备掉落率（100% 必掉） */
  BOSS_DROP_CHANCE: 1.0,
  /** 大关精英小队保底至少掉落「优秀 (uncommon)」品质 */
  BOSS_MIN_RARITY_INDEX: 1,
  /** 背包上限，超过自动分解低分装备 */
  INVENTORY_CAPACITY: 120,
});
