/**
 * 角色卡面：按职业生成的内联 SVG 头像（零依赖、随职业配色与徽记变化）
 */

import { CHARACTERS } from './characters.js';

const PALETTE = {
  // 12 固定角色专属配色与徽记
  shield_knight: { a: '#3b82f6', b: '#1e3a8a', hood: '#1e40af', rim: '#93c5fd', icon: '🛡', sprite: 'tank' },
  berserker_guard: { a: '#ef4444', b: '#7f1d1d', hood: '#991b1b', rim: '#fca5a5', icon: '🪓', sprite: 'warrior' },
  shadow_assassin: { a: '#a855f7', b: '#3b0764', hood: '#5b21b6', rim: '#c4b5fd', icon: '🗡', sprite: 'assassin' },
  combo_fighter: { a: '#10b981', b: '#064e3b', hood: '#047857', rim: '#6ee7b7', icon: '🥊', sprite: 'archer' },
  frost_mage: { a: '#38bdf8', b: '#0c4a6e', hood: '#0369a1', rim: '#bae6fd', icon: '❄', sprite: 'mage' },
  flame_mage: { a: '#f97316', b: '#7c2d12', hood: '#c2410c', rim: '#fed7aa', icon: '🔥', sprite: 'mage' },
  thunder_mage: { a: '#eab308', b: '#713f12', hood: '#a16207', rim: '#fef08a', icon: '⚡', sprite: 'mage' },
  tide_mage: { a: '#06b6d4', b: '#164e63', hood: '#0e7490', rim: '#a5f3fc', icon: '🌊', sprite: 'mage' },
  life_priest: { a: '#22c55e', b: '#14532d', hood: '#15803d', rim: '#bbf7d0', icon: '🌿', sprite: 'priest' },
  holy_bishop: { a: '#facc15', b: '#78350f', hood: '#b45309', rim: '#fef08a', icon: '✚', sprite: 'priest' },
  curse_warlock: { a: '#c084fc', b: '#3b0764', hood: '#6b21a8', rim: '#e9d5ff', icon: '☠', sprite: 'support' },
  war_bard: { a: '#14b8a6', b: '#134e4a', hood: '#0f766e', rim: '#99f6e4', icon: '🎵', sprite: 'support' },
  // 兼容旧职业键
  novice: { a: '#64748b', b: '#1e293b', hood: '#334155', rim: '#94a3b8', icon: '✦', sprite: 'novice' },
  tank: { a: '#3b82f6', b: '#1e3a8a', hood: '#1e40af', rim: '#93c5fd', icon: '🛡', sprite: 'tank' },
  warrior: { a: '#ef4444', b: '#7f1d1d', hood: '#991b1b', rim: '#fca5a5', icon: '⚔', sprite: 'warrior' },
  assassin: { a: '#a855f7', b: '#3b0764', hood: '#5b21b6', rim: '#c4b5fd', icon: '🗡', sprite: 'assassin' },
  archer: { a: '#22c55e', b: '#14532d', hood: '#166534', rim: '#86efac', icon: '🏹', sprite: 'archer' },
  mage: { a: '#06b6d4', b: '#164e63', hood: '#155e75', rim: '#67e8f9', icon: '🔮', sprite: 'mage' },
  priest: { a: '#f59e0b', b: '#78350f', hood: '#b45309', rim: '#fde68a', icon: '✚', sprite: 'priest' },
  support: { a: '#14b8a6', b: '#134e4a', hood: '#115e59', rim: '#5eead4', icon: '🎵', sprite: 'support' },
};

let portraitUid = 0;

/**
 * @param {string} classId 职业 id（novice/tank/...）
 * @param {number} size 显示尺寸 px
 */
export function heroPortraitSvg(classId, size = 64) {
  const c = PALETTE[classId] || PALETTE.novice;
  const gid = `hp-${classId}-${++portraitUid}`;
  return `<svg class="hero-portrait" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true">
    <defs>
      <linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="${c.a}" />
        <stop offset="1" stop-color="${c.b}" />
      </linearGradient>
    </defs>
    <circle cx="32" cy="32" r="31" fill="url(#${gid})" />
    <circle cx="32" cy="32" r="29.5" fill="none" stroke="rgba(255,255,255,.28)" stroke-width="1.2" />
    <path d="M32 11c-10 0-16.5 8-16.5 18v9.5h33V29c0-10-6.5-18-16.5-18z" fill="${c.hood}" />
    <path d="M22 27c2.5-6 7-9 10-9s7.5 3 10 9" fill="none" stroke="rgba(255,255,255,.25)" stroke-width="1.4" stroke-linecap="round" />
    <ellipse cx="32" cy="31.5" rx="10.2" ry="9" fill="#f3d6b8" />
    <circle cx="27.6" cy="31.2" r="1.8" fill="#1f2937" />
    <circle cx="36.4" cy="31.2" r="1.8" fill="#1f2937" />
    <path d="M28.2 36c2.4 1.7 5.2 1.7 7.6 0" stroke="#b45309" stroke-width="1.3" fill="none" stroke-linecap="round" />
    <circle cx="32" cy="50.5" r="7.2" fill="rgba(2,6,23,.5)" stroke="${c.rim}" stroke-width="1.4" />
    <text x="32" y="54" text-anchor="middle" font-size="8.5">${c.icon}</text>
  </svg>`;
}

export function classColor(classId) {
  return (PALETTE[classId] || PALETTE.novice).a;
}

/**
 * 像素立绘（由本机 LibreSprite 绘制的 32×32 PNG）
 * 文件位于 assets/sprites/，CSS 使用 image-rendering: pixelated 放大。
 */
export function heroSpriteImg(classId, size = 48) {
  const ch = CHARACTERS[classId];
  const spriteId = ch?.visual?.spriteId || PALETTE[classId]?.sprite || 'tank';
  return `<img class="pixel-portrait" src="assets/sprites/hero_${spriteId}.png" width="${size}" height="${size}" alt="" draggable="false" />`;
}

const ENEMY_SPRITE_MAP = {
  vanguard: 'enemy_boar',
  bruiser: 'enemy_goblin',
  assassin: 'enemy_wolf',
  arcanist: 'enemy_treant',
  acolyte: 'enemy_slime',
  warlord: 'enemy_skeleton',
  frenzied: 'enemy_wolf',
};

export function enemySpriteImg(classId, size = 44) {
  const file = ENEMY_SPRITE_MAP[classId] || 'enemy_goblin';
  return `<img class="pixel-portrait" src="assets/sprites/${file}.png" width="${size}" height="${size}" alt="" draggable="false" />`;
}
