/**
 * ============================================================================
 * 竖屏手游角色卡立绘、敌方怪物与装备像素精灵渲染器 (CC0 Pixel Art)
 * ----------------------------------------------------------------------------
 * 使用来自 Dungeon Crawl Stone Soup / RLTiles (CC0 Public Domain) 的 32×32 像素精灵，
 * 搭配暗黑幻想卡片渐变背景、职业光环边框与 Lv.70 SSR 皇冠金框。
 * ============================================================================
 */

import { resolveWeaponVisual } from './gameIcons.js';

export const CLASS_PALETTES = {
  novice: { bg1: '#1e293b', bg2: '#0f172a', glow: '#38bdf8', accent: '#94a3b8', tier: 'N' },
  tank: { bg1: '#172554', bg2: '#0b132b', glow: '#3b82f6', accent: '#60a5fa', tier: 'SR' },
  warrior: { bg1: '#450a0a', bg2: '#1a0b0e', glow: '#ef4444', accent: '#f97316', tier: 'SR' },
  assassin: { bg1: '#2e1065', bg2: '#0f0720', glow: '#a855f7', accent: '#e879f9', tier: 'SR' },
  archer: { bg1: '#052e16', bg2: '#071a12', glow: '#10b981', accent: '#34d399', tier: 'SR' },
  mage: { bg1: '#1e1b4b', bg2: '#0b0a24', glow: '#6366f1', accent: '#38bdf8', tier: 'SR' },
  priest: { bg1: '#422006', bg2: '#1a1207', glow: '#facc15', accent: '#fde047', tier: 'SR' },
  support: { bg1: '#083344', bg2: '#071923', glow: '#06b6d4', accent: '#f59e0b', tier: 'SR' },
};

const VALID_HERO_SPRITES = new Set(['novice', 'tank', 'warrior', 'assassin', 'archer', 'mage', 'priest', 'support']);
const VALID_ENEMY_SPRITES = new Set(['vanguard', 'bruiser', 'assassin', 'caster', 'healer', 'commander']);
const VALID_ITEM_SPRITES = new Set(['weapon', 'armor', 'helm', 'ring', 'amulet', 'pants']);
const VALID_WEAPON_SPRITES = new Set([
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
export function renderHeroPortraitSvg(classId = 'novice', jobId = null, compact = false) {
  const safeId = VALID_HERO_SPRITES.has(classId) ? classId : 'novice';
  const p = CLASS_PALETTES[safeId] || CLASS_PALETTES.novice;
  const isSSR = Boolean(jobId);
  const borderColor = isSSR ? '#fbbf24' : p.glow;
  const style = `background:radial-gradient(circle at 50% 45%, ${isSSR ? 'rgba(251,191,36,0.34)' : `${p.glow}44`}, transparent 70%), linear-gradient(180deg, ${p.bg1}, ${p.bg2});border-color:${borderColor};`;

  return `<div class="hero-portrait-svg pixel-portrait ${compact ? 'compact' : ''} ${isSSR ? 'ssr' : ''}" style="${style}">
    ${isSSR ? '<span class="ssr-crown" aria-hidden="true">👑</span>' : ''}
    <img class="pixel-sprite" src="../assets/pixel/heroes/${safeId}.png" alt="${safeId}" loading="lazy" />
  </div>`;
}

/**
 * 渲染敌方怪物像素头像
 */
export function renderEnemyEmblem(role = 'dps', isBoss = false, classId = null) {
  const colorMap = { tank: '#60a5fa', dps: '#f87171', healer: '#4ade80', support: '#fbbf24' };
  const borderColor = isBoss ? '#f59e0b' : colorMap[role] || '#f87171';
  const safeEnemy = VALID_ENEMY_SPRITES.has(classId)
    ? classId
    : role === 'tank'
      ? 'vanguard'
      : role === 'healer'
        ? 'healer'
        : role === 'support'
          ? 'commander'
          : 'bruiser';
  return `<span class="enemy-emblem pixel-enemy-emblem ${isBoss ? 'boss' : ''}" style="border-color:${borderColor}">
    <img class="pixel-sprite" src="../assets/pixel/enemies/${safeEnemy}.png" alt="${safeEnemy}" loading="lazy" />
  </span>`;
}

/**
 * 渲染装备槽位图标：
 * - 武器槽位统一采用与技能图标完全一致的 Game-icons.net 暗黑幻想发光矢量徽章；
 * - 其余槽位沿用现有像素图标。
 */
export function renderItemIcon(slotId, item = null, heroClassId = null) {
  const safeSlot = VALID_ITEM_SPRITES.has(slotId) ? slotId : 'weapon';
  if (safeSlot === 'weapon') {
    const vis = resolveWeaponVisual(item, heroClassId, 'gi-wpn-svg');
    const stateCls = item ? 'filled' : 'empty';
    return `<span class="wpn-emblem ${stateCls}" style="--wpn-color:${vis.color}" data-wpn-type="${vis.typeId}">${vis.icon}</span>`;
  }
  return `<img class="pixel-item-ico" src="../assets/pixel/items/${safeSlot}.png" alt="${safeSlot}" loading="lazy" />`;
}

/**
 * 渲染战斗消耗品像素图标（LibreSprite 绘制）
 */
export function renderConsumableIcon(consId) {
  const safeId = VALID_CONS_SPRITES.has(consId) ? consId : 'potion';
  return `<img class="pixel-item-ico" src="../assets/pixel/consumables/${safeId}.png" alt="${safeId}" loading="lazy" />`;
}

/**
 * 渲染异界迷宫棋盘节点像素图标（LibreSprite 绘制）
 */
export function renderLabNodeIcon(nodeType) {
  const safeId = VALID_LAB_SPRITES.has(nodeType) ? nodeType : 'battle';
  return `<img class="pixel-lab-ico" src="../assets/pixel/labyrinth/${safeId}.png" alt="${safeId}" loading="lazy" />`;
}
