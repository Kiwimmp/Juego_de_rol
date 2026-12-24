import { monsterSprite } from '../src/data/monsterThemes.js';
/**
 * ============================================================================
 * 竖屏手游角色卡立绘、敌方怪物与装备像素精灵渲染器 (CC0 Pixel Art)
 * ----------------------------------------------------------------------------
 * 使用项目自绘的 32×32 像素精灵，
 * 搭配暗黑幻想卡片渐变背景、职业光环边框与 Lv.70 SSR 皇冠金框。
 * ============================================================================
 */

import { CHARACTERS } from '../src/data/characters.js';
import { MATERIALS } from '../src/data/lifeSkills.js';
import { resolveEquipVisual } from './gameIcons.js';

const PIXEL_BASE = typeof window !== 'undefined' && !window.location?.pathname?.includes('/mobile-ui/') ? './assets/pixel' : '../assets/pixel';

export const CLASS_PALETTES = {
  // V8.0 12 固定角色配色
  shield_knight: { bg1: '#172554', bg2: '#0b132b', glow: '#3b82f6', accent: '#60a5fa', tier: '坦克', sprite: 'tank' },
  wild_colossus: { bg1: '#450a0a', bg2: '#1a0b0e', glow: '#ef4444', accent: '#f97316', tier: '坦克', sprite: 'wild_colossus' },
  shadow_assassin: { bg1: '#2e1065', bg2: '#0f0720', glow: '#a855f7', accent: '#e879f9', tier: '物理', sprite: 'assassin' },
  gunblade_dancer: { bg1: '#052e16', bg2: '#071a12', glow: '#10b981', accent: '#34d399', tier: '物理', sprite: 'gunblade_dancer' },
  frost_mage: { bg1: '#0c4a6e', bg2: '#082f49', glow: '#38bdf8', accent: '#7dd3fc', tier: '法术', sprite: 'mage' },
  flame_mage: { bg1: '#7c2d12', bg2: '#270f07', glow: '#f97316', accent: '#fb923c', tier: '法术', sprite: 'mage' },
  thunder_mage: { bg1: '#422006', bg2: '#1a1207', glow: '#eab308', accent: '#fde047', tier: '法术', sprite: 'mage' },
  tide_mage: { bg1: '#083344', bg2: '#071923', glow: '#06b6d4', accent: '#22d3ee', tier: '法术', sprite: 'mage' },
  life_priest: { bg1: '#14532d', bg2: '#052e16', glow: '#22c55e', accent: '#86efac', tier: '治疗', sprite: 'priest' },
  holy_bishop: { bg1: '#422006', bg2: '#1a1207', glow: '#facc15', accent: '#fde047', tier: '治疗', sprite: 'priest' },
  curse_warlock: { bg1: '#3b0764', bg2: '#140524', glow: '#c084fc', accent: '#d8b4fe', tier: '辅助', sprite: 'support' },
  war_bard: { bg1: '#134e4a', bg2: '#071f1d', glow: '#14b8a6', accent: '#5eead4', tier: '辅助', sprite: 'support' },
  // 兼容旧键
  novice: { bg1: '#1e293b', bg2: '#0f172a', glow: '#38bdf8', accent: '#94a3b8', tier: 'N', sprite: 'novice' },
  tank: { bg1: '#172554', bg2: '#0b132b', glow: '#3b82f6', accent: '#60a5fa', tier: 'SR', sprite: 'tank' },
  warrior: { bg1: '#450a0a', bg2: '#1a0b0e', glow: '#ef4444', accent: '#f97316', tier: 'SR', sprite: 'warrior' },
  assassin: { bg1: '#2e1065', bg2: '#0f0720', glow: '#a855f7', accent: '#e879f9', tier: 'SR', sprite: 'assassin' },
  archer: { bg1: '#052e16', bg2: '#071a12', glow: '#10b981', accent: '#34d399', tier: 'SR', sprite: 'archer' },
  mage: { bg1: '#1e1b4b', bg2: '#0b0a24', glow: '#6366f1', accent: '#38bdf8', tier: 'SR', sprite: 'mage' },
  priest: { bg1: '#422006', bg2: '#1a1207', glow: '#facc15', accent: '#fde047', tier: 'SR', sprite: 'priest' },
  support: { bg1: '#083344', bg2: '#071923', glow: '#06b6d4', accent: '#f59e0b', tier: 'SR', sprite: 'support' },
};

const VALID_HERO_SPRITES = new Set([...Object.keys(CHARACTERS), 'novice', 'tank', 'warrior', 'assassin', 'archer', 'mage', 'priest', 'support']);
const VALID_ITEM_SPRITES = new Set(['weapon', 'armor', 'helm', 'ring', 'amulet', 'pants']);
const VALID_WEAPON_SPRITES = new Set([
  'wild_colossus_1','gunblade_dancer_1',
  'iron_sword',
  'hunter_blade',
  'rune_greatsword',
  'mithril_katana',
  'dawn_greatsword',
  'battle_axe',
  'twin_daggers',
  'elven_bow',
  'arcane_staff',
  'holy_mace',
]);
const VALID_CONS_SPRITES = new Set(['potion', 'bomb', 'trap']);
const VALID_LAB_SPRITES = new Set(['battle', 'elite', 'boss', 'fountain', 'revive', 'wagon']);

const WEAPON_BY_RARITY = {
  common: 'iron_sword',
  uncommon: 'hunter_blade',
  rare: 'rune_greatsword',
  epic: 'mithril_katana',
  legendary: 'dawn_greatsword',
};

const WEAPON_BY_CLASS = {
  shield_knight: 'iron_sword',
  wild_colossus: 'wild_colossus_1',
  shadow_assassin: 'twin_daggers',
  gunblade_dancer: 'gunblade_dancer_1',
  frost_mage: 'arcane_staff',
  flame_mage: 'arcane_staff',
  thunder_mage: 'arcane_staff',
  tide_mage: 'arcane_staff',
  life_priest: 'holy_mace',
  holy_bishop: 'holy_mace',
  curse_warlock: 'arcane_staff',
  war_bard: 'holy_mace',
  warrior: 'battle_axe',
  assassin: 'twin_daggers',
  archer: 'elven_bow',
  mage: 'arcane_staff',
  priest: 'holy_mace',
  support: 'holy_mace',
  tank: 'iron_sword',
  novice: 'iron_sword',
};

/**
 * 解析武器装备对应的像素武器图标键名（支持稀有度前缀、武器子类型名称与职业原型）
 */
export function resolveWeaponSpriteKey(item = null, heroClassId = null) {
  if (item?.weaponIcon && VALID_WEAPON_SPRITES.has(item.weaponIcon)) {
    return item.weaponIcon;
  }
  const name = item?.name || '';
  if (/破晓/.test(name)) return 'dawn_greatsword';
  if (/秘银|太刀/.test(name)) return 'mithril_katana';
  if (/符文|重剑/.test(name)) return 'rune_greatsword';
  if (/猎魔|战刃/.test(name)) return 'hunter_blade';
  if (/铁铸|长剑/.test(name)) return 'iron_sword';
  if (/斧/.test(name)) return 'battle_axe';
  if (/匕|双刃/.test(name)) return 'twin_daggers';
  if (/弓/.test(name)) return 'elven_bow';
  if (/法杖/.test(name)) return 'arcane_staff';
  if (/权杖|圣锤/.test(name)) return 'holy_mace';
  if (item?.rarity && WEAPON_BY_RARITY[item.rarity]) {
    return WEAPON_BY_RARITY[item.rarity];
  }
  if (heroClassId && WEAPON_BY_CLASS[heroClassId]) {
    return WEAPON_BY_CLASS[heroClassId];
  }
  return null;
}

/**
 * 渲染英雄像素立绘卡片（带职业背景光环、SSR 金边与像素缩放保真）
 */
export function renderHeroPortraitSvg(classId = 'shield_knight', _legacyJobId = null, compact = false) {
  const ch = CHARACTERS[classId];
  const p = CLASS_PALETTES[classId] || CLASS_PALETTES.shield_knight;
  const rawSprite = ch?.visual?.spriteId || p.sprite || classId;
  const safeSprite = VALID_HERO_SPRITES.has(rawSprite) ? rawSprite : 'tank';
  const borderColor = p.glow;
  const style = `background:radial-gradient(circle at 50% 45%, ${p.glow}44, transparent 70%), linear-gradient(180deg, ${p.bg1}, ${p.bg2});border-color:${borderColor};`;

  return `<div class="hero-portrait-svg pixel-portrait ${compact ? 'compact' : ''}" style="${style}">
    <img class="pixel-sprite" src="${PIXEL_BASE}/heroes/${safeSprite}.png" alt="${classId}" loading="lazy" />
  </div>`;
}

/**
 * 渲染敌方怪物像素头像
 */
export function renderEnemyEmblem(role = 'dps', isBoss = false, classId = null, theme = null, eliteId = null) {
  const colorMap = { tank: '#60a5fa', dps: '#f87171', healer: '#4ade80', support: '#fbbf24' };
  const borderColor = isBoss ? '#f59e0b' : colorMap[role] || '#f87171';
  const safeEnemy = monsterSprite(theme, classId, eliteId);
  return `<span class="enemy-emblem pixel-enemy-emblem ${isBoss ? 'boss' : ''}" style="border-color:${borderColor}">
    <img class="pixel-sprite" src="${PIXEL_BASE}/enemies/${safeEnemy}.png" alt="${safeEnemy}" loading="lazy" />
  </span>`;
}

/**
 * 渲染全部 6 大装备槽位图标（武器/护甲/头盔/裤子/戒指/护符）：
 * 全部统一采用与技能图标完全一致的 Game-icons.net 暗黑幻想发光矢量徽章体系。
 */
export function renderItemIcon(slotId, item = null, heroClassId = null) {
  const safeSlot = VALID_ITEM_SPRITES.has(slotId) ? slotId : 'weapon';
  const vis = resolveEquipVisual(safeSlot, item, heroClassId, 'gi-wpn-svg');
  const stateCls = item ? 'filled' : 'empty';
  return `<span class="wpn-emblem eq-emblem ${stateCls}" style="--wpn-color:${vis.color}" data-wpn-type="${vis.typeId}">${vis.icon}</span>`;
}

/**
 * 渲染战斗消耗品像素图标（LibreSprite 绘制）
 */
export function renderConsumableIcon(consId) {
  const safeId = VALID_CONS_SPRITES.has(consId) ? consId : 'potion';
  return `<img class="pixel-item-ico" src="${PIXEL_BASE}/consumables/${safeId}.png" alt="${safeId}" loading="lazy" />`;
}

/**
 * 渲染异界迷宫棋盘节点像素图标（LibreSprite 绘制）
 */
export function renderLabNodeIcon(nodeType) {
  const safeId = VALID_LAB_SPRITES.has(nodeType) ? nodeType : 'battle';
  return `<img class="pixel-lab-ico" src="${PIXEL_BASE}/labyrinth/${safeId}.png" alt="${safeId}" loading="lazy" />`;
}

export function renderMaterialIcon(id) {
  const material = MATERIALS[id];
  if (!material?.id) return '📦';
  return `<img class="material-sprite" src="${PIXEL_BASE}/materials/${material.id}.png" alt="">`;
}
