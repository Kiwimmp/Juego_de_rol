/**
 * ============================================================================
 * 竖屏 RPG 沉浸式战斗界面组件库 (v7.24.0)
 * ----------------------------------------------------------------------------
 * 5 层无噪点毛玻璃架构 + 清晰组件化导出：
 *   1. BattleHeader     — 单行极简悬浮顶栏 + 收益详情 Popover
 *   2. BattlefieldArena — 去网格边框沉浸式主战场（地面站位光圈、极简角色卡、敌方意图、图标化 Buff/Debuff）
 *   3. TurnOrderBar     — 右侧悬浮紧凑行动顺位头像条
 *   4. BattleLogTicker  — 无边框半透明渐变居中战报字幕条
 *   5. ActionConsole    — 底部统一磨砂玻璃双栏战术操作台（左：当前角色立绘+4基础指令 / 右：4大技能槽）
 *   6. SkillButton      — 去文字化 3 态技能按钮（Ready 彩光 / Cooldown 灰度+大白数字 / NoMana 蓝罩+红滴）
 *   + backgroundTheme   — 支持预设场景（grassland / forest / fortress / abyss / auto）与任意外部图片 URL
 * ============================================================================
 */

import { CLASSES, FORMATION_SLOTS } from '../src/data/classes.js';
import { calcEffectiveCooldownTurns } from '../src/data/formulas.js';
import { formatNum } from '../src/core/NumberUtils.js';
import { parseStageIndex } from '../src/data/monsters.js';
import { renderEnemyEmblem, renderHeroPortraitSvg } from './portraits.js';

const ENEMY_MOBILE_ORDER = [6, 7, 8, 3, 4, 5, 0, 1, 2];
const ALLY_MOBILE_ORDER = [0, 1, 2, 3, 4, 5, 6, 7, 8];

const VALID_HERO_SPRITES = new Set(['novice', 'tank', 'warrior', 'assassin', 'archer', 'mage', 'priest', 'support']);
const VALID_ENEMY_SPRITES = new Set(['vanguard', 'bruiser', 'assassin', 'caster', 'healer', 'commander']);

function escapeHtml(str) {
  return String(str ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
}

function encodeSvgDataUri(svg) {
  return `url("data:image/svg+xml,${encodeURIComponent(svg.replace(/\s+/g, ' ').trim())}")`;
}

// ============================================================================
// 1. 动态场景背景主题（支持预设插画 + 任意外部 URL 传入）
// ============================================================================

const SCENE_SVGS = {
  grassland: encodeSvgDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 432 820" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="gSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#1e4d6b"/>
          <stop offset="32%" stop-color="#3a89a8"/>
          <stop offset="56%" stop-color="#89c9a8"/>
          <stop offset="100%" stop-color="#1b4332"/>
        </linearGradient>
        <radialGradient id="gSun" cx="76%" cy="18%" r="36%">
          <stop offset="0%" stop-color="#fef3c7" stop-opacity="0.72"/>
          <stop offset="45%" stop-color="#a7f3d0" stop-opacity="0.22"/>
          <stop offset="100%" stop-color="#3a89a8" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="gHill1" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#3b7a57"/>
          <stop offset="100%" stop-color="#1e4d36"/>
        </linearGradient>
        <linearGradient id="gGround" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#40916c"/>
          <stop offset="42%" stop-color="#2d6a4f"/>
          <stop offset="100%" stop-color="#143326"/>
        </linearGradient>
      </defs>
      <rect width="432" height="820" fill="url(#gSky)"/>
      <rect width="432" height="420" fill="url(#gSun)"/>
      <path d="M0 245 Q95 190 210 225 T432 210 L432 420 L0 420 Z" fill="#2d6a58" opacity="0.65"/>
      <path d="M0 295 Q130 240 265 280 T432 265 L432 480 L0 480 Z" fill="url(#gHill1)"/>
      <path d="M0 365 Q180 330 310 355 T432 342 L432 820 L0 820 Z" fill="url(#gGround)"/>
      <ellipse cx="216" cy="520" rx="195" ry="120" fill="#52b788" opacity="0.18"/>
      <path d="M180 820 Q206 590 218 355 Q232 590 265 820 Z" fill="#b7e4c7" opacity="0.09"/>
      <g fill="#1b4332" opacity="0.45">
        <path d="M22 360 L34 328 L46 360 Z"/>
        <path d="M40 364 L56 320 L72 364 Z"/>
        <path d="M368 354 L382 316 L396 354 Z"/>
        <path d="M390 358 L408 310 L424 358 Z"/>
      </g>
      <g stroke="#95d5b2" stroke-opacity="0.22" stroke-width="1.5" fill="none">
        <path d="M48 485 Q52 470 58 484 M112 560 Q116 544 122 558 M342 470 Q346 456 351 469 M305 635 Q310 618 317 632"/>
      </g>
    </svg>
  `),
  forest: encodeSvgDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 432 820" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="fSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#0a1f1c"/>
          <stop offset="40%" stop-color="#153b34"/>
          <stop offset="100%" stop-color="#091a16"/>
        </linearGradient>
        <linearGradient id="fRay" x1="0.2" y1="0" x2="0.6" y2="1">
          <stop offset="0%" stop-color="#a7f3d0" stop-opacity="0.28"/>
          <stop offset="100%" stop-color="#10b981" stop-opacity="0"/>
        </linearGradient>
        <linearGradient id="fFloor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#1b4332"/>
          <stop offset="48%" stop-color="#122e24"/>
          <stop offset="100%" stop-color="#081511"/>
        </linearGradient>
      </defs>
      <rect width="432" height="820" fill="url(#fSky)"/>
      <polygon points="105,0 175,0 245,540 130,540" fill="url(#fRay)"/>
      <polygon points="245,0 305,0 355,520 265,520" fill="url(#fRay)" opacity="0.7"/>
      <g fill="#0c2620" opacity="0.88">
        <rect x="18" y="0" width="26" height="430" rx="8"/>
        <rect x="66" y="0" width="16" height="390" rx="6"/>
        <rect x="348" y="0" width="18" height="400" rx="6"/>
        <rect x="386" y="0" width="28" height="440" rx="8"/>
        <circle cx="38" cy="70" r="88"/>
        <circle cx="135" cy="40" r="76"/>
        <circle cx="310" cy="48" r="82"/>
        <circle cx="404" cy="76" r="92"/>
      </g>
      <path d="M0 340 Q216 300 432 340 L432 820 L0 820 Z" fill="url(#fFloor)"/>
      <ellipse cx="216" cy="495" rx="180" ry="110" fill="#34d399" opacity="0.11"/>
      <g fill="#6ee7b7" opacity="0.55">
        <circle cx="96" cy="240" r="2.2"/><circle cx="164" cy="188" r="1.6"/>
        <circle cx="290" cy="215" r="2.4"/><circle cx="338" cy="292" r="1.8"/>
        <circle cx="135" cy="390" r="1.7"/><circle cx="284" cy="435" r="2"/>
      </g>
    </svg>
  `),
  fortress: encodeSvgDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 432 820" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="cSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#1c0b16"/>
          <stop offset="40%" stop-color="#4c1528"/>
          <stop offset="100%" stop-color="#130912"/>
        </linearGradient>
        <radialGradient id="cMoon" cx="50%" cy="22%" r="30%">
          <stop offset="0%" stop-color="#fb7185" stop-opacity="0.55"/>
          <stop offset="55%" stop-color="#be123c" stop-opacity="0.16"/>
          <stop offset="100%" stop-color="#1c0b16" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="cStone" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#2c1a27"/>
          <stop offset="55%" stop-color="#1b111c"/>
          <stop offset="100%" stop-color="#0e0911"/>
        </linearGradient>
      </defs>
      <rect width="432" height="820" fill="url(#cSky)"/>
      <rect width="432" height="440" fill="url(#cMoon)"/>
      <circle cx="216" cy="158" r="46" fill="#fda4af" opacity="0.24"/>
      <path d="M0 290 L38 290 L38 250 L62 250 L62 290 L118 290 L132 220 L152 290 L280 290 L300 220 L314 290 L370 290 L370 250 L394 250 L394 290 L432 290 L432 380 L0 380 Z" fill="#170a14" opacity="0.9"/>
      <path d="M0 345 L432 345 L432 820 L0 820 Z" fill="url(#cStone)"/>
      <ellipse cx="216" cy="510" rx="185" ry="115" fill="#f43f5e" opacity="0.12"/>
      <g fill="#fb923c" opacity="0.55">
        <circle cx="88" cy="285" r="2"/><circle cx="176" cy="242" r="1.6"/>
        <circle cx="272" cy="256" r="2.2"/><circle cx="348" cy="312" r="1.8"/>
      </g>
    </svg>
  `),
  abyss: encodeSvgDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 432 820" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="aSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#09071c"/>
          <stop offset="45%" stop-color="#1e1548"/>
          <stop offset="100%" stop-color="#080a19"/>
        </linearGradient>
        <radialGradient id="aNeb" cx="50%" cy="28%" r="44%">
          <stop offset="0%" stop-color="#a855f7" stop-opacity="0.38"/>
          <stop offset="55%" stop-color="#3b82f6" stop-opacity="0.15"/>
          <stop offset="100%" stop-color="#09071c" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="432" height="820" fill="url(#aSky)"/>
      <rect width="432" height="520" fill="url(#aNeb)"/>
      <circle cx="216" cy="490" r="155" fill="none" stroke="#818cf8" stroke-opacity="0.16" stroke-width="2" stroke-dasharray="8 8"/>
      <circle cx="216" cy="490" r="98" fill="none" stroke="#c084fc" stroke-opacity="0.14" stroke-width="1.5"/>
      <g fill="#e0e7ff" opacity="0.65">
        <circle cx="62" cy="96" r="1.6"/><circle cx="132" cy="148" r="2.1"/>
        <circle cx="294" cy="110" r="1.8"/><circle cx="364" cy="176" r="1.5"/>
        <circle cx="210" cy="78" r="2.3"/><circle cx="96" cy="260" r="1.4"/>
        <circle cx="330" cy="274" r="1.9"/>
      </g>
    </svg>
  `),
};

export const BATTLE_THEMES = Object.freeze({
  auto: { id: 'auto', name: '自动随章节', accent: '#38bdf8' },
  grassland: { id: 'grassland', name: '翠绿草原', accent: '#10b981', bgImage: SCENE_SVGS.grassland },
  forest: { id: 'forest', name: '幽暗森林', accent: '#34d399', bgImage: SCENE_SVGS.forest },
  fortress: { id: 'fortress', name: '猩红堡垒', accent: '#f43f5e', bgImage: SCENE_SVGS.fortress },
  abyss: { id: 'abyss', name: '星界迷宫', accent: '#a855f7', bgImage: SCENE_SVGS.abyss },
});

const ZONE_TO_THEME = {
  meadow: 'grassland',
  ruins: 'forest',
  swamp: 'forest',
  frost: 'abyss',
  volcano: 'fortress',
  citadel: 'abyss',
  crimson: 'fortress',
  abyss: 'abyss',
};

/**
 * 解析背景主题：支持预设 key（grassland/forest/fortress/abyss/auto）或任意自定义图片 URL
 */
export function resolveBackgroundTheme(backgroundTheme = 'auto', stageConfig = null, inTower = false) {
  const raw = String(backgroundTheme || 'auto').trim();
  if (/^(https?:\/\/|data:image\/|\.{0,2}\/)/i.test(raw)) {
    return { id: 'custom', name: '自定义场景', bgImage: `url("${raw.replace(/"/g, '%22')}")`, isCustomUrl: true };
  }
  if (raw !== 'auto' && BATTLE_THEMES[raw]?.bgImage) {
    return { ...BATTLE_THEMES[raw], isCustomUrl: false };
  }
  if (inTower) {
    return { ...BATTLE_THEMES.abyss, isCustomUrl: false };
  }
  const zoneId = stageConfig?.zoneId || stageConfig?.zone?.id || '';
  const mapped = ZONE_TO_THEME[zoneId] || 'grassland';
  return { ...BATTLE_THEMES[mapped], isCustomUrl: false };
}

export function applyBackgroundTheme(bgEl, backgroundTheme = 'auto', stageConfig = null, inTower = false) {
  if (!bgEl) return null;
  const resolved = resolveBackgroundTheme(backgroundTheme, stageConfig, inTower);
  if (bgEl.dataset.bgThemeApplied !== `${resolved.id}:${resolved.bgImage}`) {
    bgEl.dataset.bgThemeApplied = `${resolved.id}:${resolved.bgImage}`;
    bgEl.dataset.themeId = resolved.id;
    bgEl.style.backgroundImage = resolved.bgImage;
  }
  return resolved;
}

// ============================================================================
// 2. Game-icons.net 风格矢量 SVG 图标集（技能、指令、敌方意图、状态 Buff/Debuff）
// ============================================================================

const SVG_PATHS = {
  sword:
    '<path d="M19.5 4.5l-1.5 5-7.5 7.5-3.5-3.5 7.5-7.5 5-1.5zM6.5 14.5l3 3-3.5 2.5-1.5-1.5 2-4z"/>',
  cleave:
    '<path d="M4 18c2-8 7-13 15-14-3 5-5 9-6 14l-3-2-3 4-3-2z"/><path d="M14 5l5-1-1 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  axe:
    '<path d="M14 4c3 1 5 3.5 5 6.5S17 15 14 15l-2-2 1-9h1zM12 11l-7 8 2 1.8 7-7.8z"/>',
  dagger:
    '<path d="M19 5l-7 10-3-3L19 5zM8.5 13.5l2 2-3.5 3.5-2-2 3.5-3.5z"/>',
  bow:
    '<path d="M6 19c2-7 6-11 13-13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M6 19L19 6M14 6h5v5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  volley:
    '<path d="M5 17l7-7M10 19l8-8M7 10l5-5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M9 5h3v3M14 11h4v4M9 10h3v3" fill="none" stroke="currentColor" stroke-width="1.7"/>',
  shield:
    '<path d="M12 3l7 3v5c0 4.6-3 8.4-7 10-4-1.6-7-5.4-7-10V6l7-3z"/>',
  fire:
    '<path d="M12.5 3c.5 3.5-2.5 5-2.5 7.5 0 1.4 1 2.4 2.2 2.4 1.6 0 2.6-1.5 2.4-3.4 2.5 1.7 3.9 4 3.9 6.5A6.5 6.5 0 0 1 12 22a6.5 6.5 0 0 1-6.5-6.5c0-4.2 3.3-7.6 7-12.5z"/>',
  frost:
    '<path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M10 5l2 2 2-2M10 19l2-2 2 2" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" fill="none"/>',
  lightning:
    '<path d="M13 2L5 13h6l-1 9 9-12h-6l0-8z"/>',
  arcane:
    '<path d="M12 3l2.2 6.2L20.5 12l-6.3 2.8L12 21l-2.2-6.2L3.5 12l6.3-2.8L12 3z"/>',
  heal:
    '<path d="M9 4h6v5h5v6h-5v5H9v-5H4V9h5V4z"/>',
  poison:
    '<path d="M12 3c-4.4 0-8 3.2-8 7.3 0 2.4 1.2 4.5 3 5.8V19h10v-2.9c1.8-1.3 3-3.4 3-5.8C20 6.2 16.4 3 12 3zm-3 8.5a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm6 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3z"/>',
  buff:
    '<path d="M12 4l6 6h-4v10h-4V10H6l6-6z"/>',
  charge:
    '<path d="M13 2L6 13h5l-1 9 8-11h-5l0-9z"/>',
  auto:
    '<path d="M12 4a8 8 0 1 0 7.7 10h-2.2A5.8 5.8 0 1 1 12 6.2V9l4.5-3.5L12 2v2z"/>',
  dropletBan:
    '<path d="M12 3C9 7.2 6.5 10.2 6.5 13.5a5.5 5.5 0 0 0 11 0C17.5 10.2 15 7.2 12 3z"/><path d="M5 19L19 5" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>',
  crosshair:
    '<circle cx="12" cy="12" r="6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  crack:
    '<path d="M12 3l7 3v5c0 4.6-3 8.4-7 10-4-1.6-7-5.4-7-10V6l7-3z" opacity="0.45"/><path d="M13 5l-3 5 4 2-3 6" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>',
  ban:
    '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M6.5 17.5l11-11" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  aoe:
    '<path d="M12 2l2.5 5.5L20 6l-3 5 5 3-5.5 1.5L18 21l-6-3.5L6 21l1.5-5.5L2 14l5-3-3-5 5.5 1.5L12 2z"/>',
};

export function renderVectorIcon(kind, cls = 'vec-ico') {
  const body = SVG_PATHS[kind] || SVG_PATHS.arcane;
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${body}</svg>`;
}

/**
 * 为任意技能选择匹配的 Game-icons 风格矢量图标与主题强调色
 */
export function resolveSkillIconMeta(sk) {
  if (!sk) return { kind: 'arcane', color: '#60a5fa' };
  const name = sk.name || '';
  const id = sk.id || '';
  if ((sk.healAtkMultiplier || 0) > 0 || (sk.healMaxHpRatio || 0) > 0 || /治疗|圣光|复苏|生命|愈合|祝福|祈祷/.test(name)) {
    return { kind: 'heal', color: '#10b981' };
  }
  if ((sk.shieldAtkMultiplier || 0) > 0 || (sk.shieldMaxHpRatio || 0) > 0 || (sk.tauntSeconds || 0) > 0 || /盾|壁垒|坚守|守护|铁壁|圣佑/.test(name)) {
    return { kind: 'shield', color: '#38bdf8' };
  }
  if ((sk.dotPctAtk || 0) > 0 || /毒|瘟疫|淬毒|剧毒|腐化|诅咒|暗影/.test(name)) {
    return { kind: 'poison', color: '#a855f7' };
  }
  if (/火|焰|烈|爆|焚|熔|陨/.test(name)) {
    return { kind: 'fire', color: '#f97316' };
  }
  if (/冰|霜|寒|冻|雪/.test(name)) {
    return { kind: 'frost', color: '#38bdf8' };
  }
  if (/雷|电|霆|闪|震/.test(name)) {
    return { kind: 'lightning', color: '#facc15' };
  }
  if (/箭雨|万箭|齐射|散射|风暴/.test(name)) {
    return { kind: 'volley', color: '#22c55e' };
  }
  if (/箭|射|狙|穿云|弓/.test(name) || id.startsWith('arc_')) {
    return { kind: 'bow', color: '#34d399' };
  }
  if (/刃|刺|瞬|影|割|背刺|饮血|双刃/.test(name) || id.startsWith('asn_')) {
    return { kind: 'dagger', color: '#e879f9' };
  }
  if (/斧|裂|狂|血|斩|旋风/.test(name) || id.startsWith('war_')) {
    return { kind: 'cleave', color: '#ef4444' };
  }
  if (/破甲|重击|突刺|猛击|剑/.test(name)) {
    return { kind: 'sword', color: '#f59e0b' };
  }
  if (/奥术|星|魔|法|秘|灵/.test(name) || id.startsWith('mag_')) {
    return { kind: 'arcane', color: '#818cf8' };
  }
  if (/鼓舞|战歌|号角|奏|光环|增益/.test(name) || id.startsWith('sup_')) {
    return { kind: 'buff', color: '#06b6d4' };
  }
  return { kind: 'sword', color: '#60a5fa' };
}

// ============================================================================
// 3. 组件 1：BattleHeader（极简单行悬浮顶栏 + 收益详情 Popover）
// ============================================================================

export function renderBattleHeader(els, snap, helpers = {}) {
  const { state, stageConfig, towerInfo, partySummary, sweepCooldown, turnState } = snap;
  const inTower = Boolean(state.tower?.active);
  const onFrontier = state.stage.current >= state.stage.maxUnlocked;

  // 左侧主标题：单行极简核心进度（例如：20-3 猩红堡垒 (2/3)）
  if (els.titleEl) {
    if (inTower) {
      const nodeTag = towerInfo.activeNode ? ` · ${towerInfo.activeNode.name}` : '';
      els.titleEl.textContent = `迷宫 ${towerInfo.floor}层${nodeTag} (${towerInfo.nodesCleared}/6)`;
    } else if (stageConfig.isMajor) {
      els.titleEl.textContent = `${stageConfig.code} ${stageConfig.zoneName} ★大关`;
    } else {
      els.titleEl.textContent = `${stageConfig.code} ${stageConfig.zoneName} (${state.stage.stageWaves || 0}/${stageConfig.waves})`;
    }
  }

  // 非战斗页签复用的紧凑关卡胶囊
  if (els.stageChipEl) {
    els.stageChipEl.textContent = inTower
      ? `🧭 迷宫 ${towerInfo?.floor || 1}层`
      : `${stageConfig.code} · ${stageConfig.isMajor ? '★大关' : '小关'}`;
  }

  // 收益详情 Popover 内容（折叠次要信息：DPS / 钱经倍率 / 刷图系数 / 挑战前沿）
  if (els.stageSubEl) {
    const waveTxt = inTower
      ? `诅咒 ×${towerInfo.curses} (敌+${Math.round((towerInfo.curseMul - 1) * 100)}%) · 已清 ${towerInfo.nodesCleared} 格`
      : stageConfig.isMajor
        ? `${stageConfig.factionName} · 精英大关（掉装备/原料箱/碎片）`
        : `${stageConfig.factionName} · 钱×${stageConfig.rewardProfile.goldMul.toFixed(1)} · 经×${stageConfig.rewardProfile.expMul.toFixed(1)}`;
    els.stageSubEl.textContent = waveTxt;
  }

  if (els.rateBadgeEl) {
    els.rateBadgeEl.classList.toggle('tower', inTower);
    if (inTower) els.rateBadgeEl.textContent = '🧭 迷宫模式';
    else if (!onFrontier) els.rateBadgeEl.textContent = '刷图 0.8×';
    else els.rateBadgeEl.textContent = '开荒 1.0×';
  }

  if (els.frontierBtn) {
    const frontierCode = parseStageIndex(state.stage.maxUnlocked).code;
    els.frontierBtn.textContent = `⚔️ 挑战前沿 ${frontierCode}`;
    els.frontierBtn.disabled = inTower || onFrontier;
    els.frontierBtn.classList.toggle('hidden', inTower || onFrontier);
  }

  if (els.gainDpsEl && partySummary) {
    els.gainDpsEl.textContent = `DPS ${formatNum(partySummary.totalEffectiveDps, 1)}`;
  }

  // 右侧核心控制按钮
  const battleMode = turnState.battleMode || (state.options?.autoBattle !== false ? 'auto' : 'manual');
  if (els.autoBtn) {
    els.autoBtn.textContent = battleMode === 'auto' ? '全自动' : battleMode === 'semi' ? '半自动' : '全手动';
    els.autoBtn.classList.toggle('on', battleMode === 'auto');
    els.autoBtn.classList.toggle('semi', battleMode === 'semi');
    els.autoBtn.classList.toggle('manual', battleMode === 'manual');
  }

  if (els.sweepBtn) {
    const sweepUnlocked = helpers.sweepUnlocked ?? true;
    const cdSec = Math.ceil(sweepCooldown || 0);
    if (!sweepUnlocked) {
      els.sweepBtn.textContent = '🔒扫荡';
      els.sweepBtn.disabled = true;
    } else if (cdSec > 0) {
      els.sweepBtn.textContent = `⚡${cdSec}s`;
      els.sweepBtn.disabled = true;
    } else {
      els.sweepBtn.textContent = '扫荡';
      els.sweepBtn.disabled = inTower || onFrontier;
    }
  }
}

// ============================================================================
// 4. 组件 2：BattlefieldArena（无网格框、地面光圈、极简角色卡、敌方意图、图标化状态）
// ============================================================================

const INTENT_META = {
  attack: { icon: 'sword', cls: 'intent-atk', label: '即将攻击' },
  aoe: { icon: 'aoe', cls: 'intent-aoe', label: '群体攻击' },
  debuff: { icon: 'poison', cls: 'intent-debuff', label: '施加减益' },
  shield: { icon: 'shield', cls: 'intent-shield', label: '防御/增益' },
  heal: { icon: 'heal', cls: 'intent-heal', label: '治疗友军' },
};

function renderIntentBadgeHtml(intent) {
  const info = INTENT_META[intent?.type] || INTENT_META.attack;
  const tip = intent?.skillName ? `${info.label}：${intent.skillName}` : info.label;
  return `<span class="enemy-intent-badge ${info.cls}" title="${escapeHtml(tip)}">${renderVectorIcon(info.icon, 'intent-svg')}</span>`;
}

function renderStatusChip(iconKind, count, cls, tip) {
  const numHtml = count !== null && count !== undefined ? `<span class="st-num mono">${count}</span>` : '';
  return `<span class="status-ico-chip ${cls}" title="${escapeHtml(tip)}">${renderVectorIcon(iconKind, 'st-svg')}${numHtml}</span>`;
}

export function renderBattlefieldArena(els, snap, helpers) {
  const { activeSlots, enemies, turnState, towerInfo, state } = snap;
  const inTower = Boolean(state.tower?.active);
  const { renderIfChanged } = helpers;

  // ---- 敌方无框沉浸阵型（空位完全透明，存活单位脚下地面光圈 + 头顶行动意图） ----
  const enemyGrid = els.enemyGrid;
  const enemyRosterSig =
    enemies.length === 0
      ? `empty:${inTower && !towerInfo.inBattle ? 'lab' : 'wait'}`
      : enemies.map((e) => `${e.uid}:${typeof e.gridIndex === 'number' ? e.gridIndex : (e.formation?.index ?? 0)}`).join('|');

  renderIfChanged('mBattleEnemies', enemyRosterSig, () => {
    if (enemies.length === 0) {
      enemyGrid.innerHTML =
        inTower && !towerInfo.inBattle
          ? '<div class="arena-wait-pill">🧭 本格已结束 · 点击上方返回迷宫推进</div>'
          : '<div class="arena-wait-pill">搜寻下一支敌方小队...</div>';
      return;
    }
    const enemyByCell = new Map();
    for (const e of enemies) {
      const idx = typeof e.gridIndex === 'number' ? e.gridIndex : (e.formation?.index ?? 0);
      enemyByCell.set(idx, e);
    }
    enemyGrid.innerHTML = ENEMY_MOBILE_ORDER.map((cellIdx) => {
      const e = enemyByCell.get(cellIdx);
      if (!e) {
        return '<div class="arena-empty-spacer" aria-hidden="true"></div>';
      }
      const pct = Math.min(100, (e.hp / Math.max(1, e.maxHp)) * 100);
      const shortName = e.name.replace(/^\[队长\]\s*/, '');
      return `<div class="arena-unit enemy-unit ${e.isBoss ? 'is-boss' : ''}" data-menemy-uid="${e.uid}">
        <div class="unit-ground-halo enemy" aria-hidden="true"></div>
        <div class="unit-avatar-stage">
          <div class="unit-intent-slot" data-me-intent="${e.uid}">${renderIntentBadgeHtml(e.nextIntent)}</div>
          ${renderEnemyEmblem(e.role, e.isBoss, e.classId)}
          ${e.isBoss || e.isCaptain ? '<span class="unit-boss-mark" title="精英首领">★</span>' : ''}
        </div>
        <div class="unit-plate">
          <div class="unit-name-row">
            <span class="unit-name">${escapeHtml(shortName)}</span>
            <span class="unit-lv mono">Lv.${e.level || stageLevelFallback(e)}</span>
          </div>
          <div class="hc-bar hp">
            <div class="hp-fill-ghost" data-mehp-ghost="${e.uid}" style="width:${pct}%"></div>
            <div class="hc-fill enemy" data-mehp-bar="${e.uid}" style="width:${pct}%"></div>
            <span class="hc-bar-val mono" data-mehp-txt="${e.uid}">${formatNum(e.hp, 0)}</span>
          </div>
          <div class="unit-status-row" data-me-tags="${e.uid}"></div>
        </div>
      </div>`;
    }).join('');
  });

  // 敌方高频原地更新（血条、行动意图、图标化减益、锁定光圈）
  for (const e of enemies) {
    const card = enemyGrid.querySelector(`[data-menemy-uid="${e.uid}"]`);
    if (!card) continue;
    const pct = Math.min(100, (e.hp / Math.max(1, e.maxHp)) * 100);
    const isTurn = turnState.activeTurnActor?.side === 'enemy' && turnState.activeTurnActor.id === e.uid;
    const isTarget = turnState.selectedTargetEnemyUid === e.uid;
    card.classList.toggle('dead', !e.alive);
    card.classList.toggle('active-turn', isTurn);
    card.classList.toggle('targeted', isTarget);

    const txtEl = card.querySelector(`[data-mehp-txt="${e.uid}"]`);
    if (txtEl) txtEl.textContent = formatNum(e.hp, 0);
    const barEl = card.querySelector(`[data-mehp-bar="${e.uid}"]`);
    if (barEl) barEl.style.width = `${pct}%`;
    const ghostEl = card.querySelector(`[data-mehp-ghost="${e.uid}"]`);
    if (ghostEl) ghostEl.style.width = `${pct}%`;

    const intentEl = card.querySelector(`[data-me-intent="${e.uid}"]`);
    if (intentEl) {
      const iKey = e.alive ? `${e.nextIntent?.type || 'attack'}:${e.nextIntent?.skillName || ''}` : 'dead';
      if (intentEl.dataset.ikey !== iKey) {
        intentEl.dataset.ikey = iKey;
        intentEl.innerHTML = e.alive ? renderIntentBadgeHtml(e.nextIntent) : '';
      }
    }

    const tagBox = card.querySelector(`[data-me-tags="${e.uid}"]`);
    if (tagBox) {
      const tags = [];
      if (isTarget) tags.push(renderStatusChip('crosshair', null, 'st-target', '已锁定集火目标'));
      if ((e.dots || []).length > 0) tags.push(renderStatusChip('poison', e.dots.length, 'st-poison', `中毒/持续伤害 ×${e.dots.length}`));
      if ((e.defDownTimer || 0) > 0) tags.push(renderStatusChip('crack', e.defDownTimer, 'st-debuff', `破甲 ${e.defDownTimer} 回合`));
      if ((e.atkDownTimer || 0) > 0) tags.push(renderStatusChip('sword', e.atkDownTimer, 'st-weak', `降攻 ${e.atkDownTimer} 回合`));
      if ((e.healBlockTimer || 0) > 0) tags.push(renderStatusChip('ban', e.healBlockTimer, 'st-ban', `禁疗 ${e.healBlockTimer} 回合`));
      const tSig = tags.join('');
      if (tagBox.dataset.tsig !== tSig) {
        tagBox.dataset.tsig = tSig;
        tagBox.innerHTML = tSig;
      }
    }
  }

  // ---- 我方无框沉浸阵型（删除底部 5 格小字技能框，仅保留头像 + 极简双条 + 等级 + 1~2 就绪圆点） ----
  const deployed = activeSlots.filter((s) => s.hero);
  const partyGrid = els.partyGrid;
  const partySig = activeSlots
    .map((s) => (s.hero ? `${s.formation.index}:${s.hero.id}:${s.hero.classId}:${s.hero.jobId || ''}:${s.hero.level}` : `${s.formation.index}:e`))
    .join('|');

  renderIfChanged('mBattleParty', partySig, () => {
    partyGrid.innerHTML = ALLY_MOBILE_ORDER.map((cellIdx) => {
      const slot = activeSlots[cellIdx];
      if (!slot?.hero) {
        return '<div class="arena-empty-spacer" aria-hidden="true"></div>';
      }
      const { hero } = slot;
      return `<div class="arena-unit ally-unit" data-mhero-id="${hero.id}" data-mbcard="${hero.id}">
        <div class="unit-ground-halo ally" aria-hidden="true"></div>
        <div class="unit-avatar-stage">
          ${renderHeroPortraitSvg(hero.classId, hero.jobId, true)}
          <div class="unit-ready-dots" data-mready="${hero.id}" aria-hidden="true"></div>
          <span class="unit-lv-chip mono">${hero.level}</span>
        </div>
        <div class="unit-plate">
          <div class="unit-name-row">
            <span class="unit-name">${escapeHtml(hero.name)}</span>
          </div>
          <div class="hc-bar hp">
            <div class="hp-fill-ghost" data-mhpghost="${hero.id}" style="width:100%"></div>
            <div class="hc-fill ally" data-mhpbar="${hero.id}" style="width:100%"></div>
          </div>
          <div class="hc-bar mp">
            <div class="hc-fill mp-bar" data-mmpbar="${hero.id}" style="width:0%"></div>
            <div class="hc-fill shield-bar" data-mshbar="${hero.id}" style="width:0%"></div>
          </div>
          <div class="unit-status-row" data-mcds="${hero.id}"></div>
        </div>
      </div>`;
    }).join('');
  });

  // 我方高频原地更新（血条、行动/护盾蓝条、1~2 技能就绪圆点、图标化 Buff）
  for (const slot of deployed) {
    const { hero, stats, activeSkills, cooldowns, shield, tauntTimer, defendTimer, focusStacks, actionGauge } = slot;
    if (!stats) continue;
    const card = partyGrid.querySelector(`[data-mbcard="${hero.id}"]`);
    if (!card) continue;
    card.classList.toggle('dead', !hero.alive);
    card.classList.toggle(
      'active-turn',
      turnState.activeTurnActor?.side === 'hero' && turnState.activeTurnActor.id === hero.id
    );

    const hpPct = Math.min(100, (hero.hp / Math.max(1, stats.maxHp)) * 100);
    const mpPct = Math.min(100, Math.max(0, actionGauge || 0));
    const shPct = Math.min(100, (shield / Math.max(1, stats.maxHp)) * 100);

    const hpBar = card.querySelector(`[data-mhpbar="${hero.id}"]`);
    const hpGhost = card.querySelector(`[data-mhpghost="${hero.id}"]`);
    const mpBar = card.querySelector(`[data-mmpbar="${hero.id}"]`);
    const shBar = card.querySelector(`[data-mshbar="${hero.id}"]`);
    if (hpBar) hpBar.style.width = `${hpPct}%`;
    if (hpGhost) hpGhost.style.width = `${hpPct}%`;
    if (mpBar) mpBar.style.width = `${mpPct}%`;
    if (shBar) shBar.style.width = `${shPct}%`;

    // 头像旁 1~2 枚极小圆点：绿点=有主动技能就绪，金点=高阶技能/蓄力就绪
    const readyBox = card.querySelector(`[data-mready="${hero.id}"]`);
    if (readyBox) {
      const readyCount = activeSkills.filter((sk) => (cooldowns[sk.id] || 0) <= 0).length;
      const ultReady = activeSkills.length >= 3 && (cooldowns[activeSkills[activeSkills.length - 1].id] || 0) <= 0;
      const rKey = `${readyCount > 0 ? 1 : 0}:${ultReady || focusStacks > 0 ? 1 : 0}`;
      if (readyBox.dataset.rkey !== rKey) {
        readyBox.dataset.rkey = rKey;
        const dots = [];
        if (readyCount > 0) dots.push('<span class="rdot skill" title="技能就绪"></span>');
        if (ultReady || focusStacks > 0) dots.push('<span class="rdot ult" title="核心大招/蓄力就绪"></span>');
        readyBox.innerHTML = dots.join('');
      }
    }

    // 图标化 Buff 展示
    const statusBox = card.querySelector(`[data-mcds="${hero.id}"]`);
    if (statusBox) {
      const chips = [];
      if (shield > 0) chips.push(renderStatusChip('shield', null, 'st-shield', `护盾 ${formatNum(shield, 0)}`));
      if (defendTimer > 0) chips.push(renderStatusChip('shield', defendTimer, 'st-defend', `防御减伤 ${defendTimer} 回合`));
      if (tauntTimer > 0) chips.push(renderStatusChip('buff', tauntTimer, 'st-taunt', `嘲讽 ${tauntTimer} 回合`));
      if (focusStacks > 0) chips.push(renderStatusChip('charge', focusStacks, 'st-focus', '蓄力强化：下击+45%伤'));
      const sSig = chips.join('');
      if (statusBox.dataset.ssig !== sSig) {
        statusBox.dataset.ssig = sSig;
        statusBox.innerHTML = sSig;
      }
    }
  }
}

function stageLevelFallback(enemy) {
  return Math.max(1, (enemy.stage || 1) * 2);
}

// ============================================================================
// 5. 组件 3：TurnOrderBar（战场右侧边缘纵向悬浮紧凑头像行动条）
// ============================================================================

function getActorSpriteUrl(side, id, activeSlots, enemies) {
  if (side === 'hero') {
    const slot = activeSlots.find((s) => s.hero && s.hero.id === id);
    const cid = slot?.hero?.classId;
    const safe = VALID_HERO_SPRITES.has(cid) ? cid : 'novice';
    return `../assets/pixel/heroes/${safe}.png`;
  }
  const enemy = enemies.find((e) => e.uid === id);
  const cid = enemy?.classId;
  const role = enemy?.role || 'dps';
  const safe = VALID_ENEMY_SPRITES.has(cid)
    ? cid
    : role === 'tank'
      ? 'vanguard'
      : role === 'healer'
        ? 'healer'
        : role === 'support'
          ? 'commander'
          : 'bruiser';
  return `../assets/pixel/enemies/${safe}.png`;
}

export function renderTurnOrderBar(els, snap) {
  const { turnState, isBossEncounter, activeSlots, enemies } = snap;
  if (els.roundEl) {
    els.roundEl.textContent = isBossEncounter
      ? `R${turnState.round}/${turnState.bossMaxRounds}`
      : `R${turnState.round}`;
  }
  if (!els.listEl) return;

  const list = (turnState.turnOrder || []).slice(0, 6);
  const sig = list.map((u) => `${u.side}:${u.id}:${u.isCurrent ? 1 : 0}`).join('|');
  if (els.listEl.dataset.tosig === sig) return;
  els.listEl.dataset.tosig = sig;

  if (list.length === 0) {
    els.listEl.innerHTML = '<span class="to-empty">…</span>';
    return;
  }

  els.listEl.innerHTML = list
    .map((u) => {
      const spriteUrl = getActorSpriteUrl(u.side, u.id, activeSlots, enemies);
      const cleanName = String(u.name || '').replace(/^\[队长\]\s*/, '');
      return `<div class="to-avatar ${u.side} ${u.isCurrent ? 'current' : ''}" title="${escapeHtml(cleanName)}">
        <img class="pixel-sprite" src="${spriteUrl}" alt="${escapeHtml(cleanName)}" />
        ${u.isCurrent ? '<span class="to-active-caret" aria-hidden="true"></span>' : ''}
      </div>`;
    })
    .join('');
}

// ============================================================================
// 6. 组件 4：BattleLogTicker（无边框半透明渐变居中战报字幕条）
// ============================================================================

/**
 * 去除多余括号与标签噪音，统一格式化为简洁字幕：[R3] 莉亚 施放 饮血瞬杀
 */
export function formatBattleSubtitle(rawSummary, round = 1) {
  const raw = String(rawSummary || '').trim();
  if (!raw) return `[R${round}] 战斗进行中`;
  const roundMatch = raw.match(/\[(?:第(\d+)回合|R(\d+))\]/);
  const rNum = roundMatch ? Number(roundMatch[1] || roundMatch[2]) : round;
  let cleaned = raw
    .replace(/^\[(?:第\d+回合|R\d+)\]\s*/, '')
    .replace(/【(?:手动|自动|半自动|全自动|敌方)】\s*/g, '')
    .replace(/（[^）]*）|\([^)]*\)/g, '')
    .replace(/[【】]/g, ' ')
    .replace(/\[队长\]\s*/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) cleaned = '回合推进';
  return `[R${rNum}] ${cleaned}`;
}

export function renderBattleLogTicker(el, rawSummary, round = 1) {
  if (!el) return;
  const text = formatBattleSubtitle(rawSummary, round);
  if (el.textContent !== text) {
    el.textContent = text;
  }
}

// ============================================================================
// 7. 组件 5：SkillButton（去文字化 3 态状态机：Ready / Cooldown / NoMana）
// ============================================================================

/**
 * 渲染单枚矢量技能按钮（严格去文字化：彻底移除“可放”角标）
 * @param {object|null} sk 技能配置对象
 * @param {object} opts { cd, effCd, castable, hasMana, heroId, iconUrl }
 */
export function renderSkillButton(sk, opts = {}) {
  const { cd = 0, effCd = 0, castable = false, hasMana = true, heroId = '', iconUrl = null } = opts;

  if (!sk) {
    return `<button class="skbtn empty" data-bsk-empty="1" data-bsk-hero="${escapeHtml(heroId)}" title="前往英雄页装配主动技能">
      <span class="skbtn-frame"><span class="skbtn-plus">＋</span></span>
      <span class="skbtn-label">空槽</span>
    </button>`;
  }

  const meta = resolveSkillIconMeta(sk);
  const state = cd > 0 ? 'cooldown' : !hasMana ? 'no_mana' : 'ready';
  const canCastNow = state === 'ready' && castable;

  const iconHtml = iconUrl
    ? `<img class="skbtn-img" src="${escapeHtml(iconUrl)}" alt="${escapeHtml(sk.name)}" />`
    : renderVectorIcon(meta.kind, 'skbtn-svg');

  const overlayHtml =
    state === 'cooldown'
      ? `<span class="skbtn-cd-scrim" aria-label="冷却 ${cd} 回合"><span class="skbtn-cd-num mono">${cd}</span></span>`
      : state === 'no_mana'
        ? `<span class="skbtn-nomana-scrim" aria-label="能量不足"><span class="skbtn-nomana-badge">${renderVectorIcon('dropletBan', 'skbtn-nomana-svg')}</span></span>`
        : '';

  return `<button class="skbtn state-${state} ${canCastNow ? 'castable' : ''}"
    style="--sk-accent:${meta.color}"
    data-bsk-id="${escapeHtml(sk.id)}"
    data-bsk-state="${state}"
    data-bsk-castable="${canCastNow ? '1' : '0'}"
    title="${escapeHtml(`${sk.name} (CD ${effCd}回合) · ${sk.desc || ''}`)}">
    <span class="skbtn-frame">
      <span class="skbtn-icon">${iconHtml}</span>
      ${overlayHtml}
    </span>
    <span class="skbtn-label">${escapeHtml(sk.name)}</span>
  </button>`;
}

// ============================================================================
// 8. 组件 6：ActionConsole（底部磨砂玻璃双栏战术操作台）
// ============================================================================

export function renderActionConsole(els, snap, helpers) {
  const { activeSlots, turnState } = snap;
  const { renderIfChanged, lastHeroId } = helpers;
  const deployed = activeSlots.filter((s) => s.hero);
  const battleMode = turnState.battleMode || (snap.state.options?.autoBattle !== false ? 'auto' : 'manual');

  const activeHeroSlot =
    turnState.activeTurnActor?.side === 'hero'
      ? activeSlots.find((s) => s.hero && s.hero.id === turnState.activeTurnActor.id)
      : null;

  const displayHeroSlot =
    activeHeroSlot ||
    deployed.find((s) => s.hero.id === lastHeroId && s.hero.alive) ||
    deployed.find((s) => s.hero.alive) ||
    deployed[0] ||
    null;

  const isAwaiting = battleMode !== 'auto' && turnState.awaitingPlayerAction && Boolean(activeHeroSlot);

  // ---- 左栏：当前行动角色大图头像 + 4 个紧凑基础指令图标按钮（攻击/防御/蓄力/托管） ----
  const hero = displayHeroSlot?.hero || null;
  const cls = hero ? CLASSES[hero.classId] || CLASSES.novice : null;
  const focusStacks = displayHeroSlot?.focusStacks || 0;

  const leftSig = [
    battleMode,
    isAwaiting ? 'wait' : 'run',
    hero ? `${hero.id}:${hero.classId}:${hero.jobId || ''}:${hero.level}:${focusStacks}` : 'none',
  ].join('|');

  renderIfChanged('mCommandDock', leftSig, () => {
    const dock = els.commandDock;
    if (!dock) return;
    dock.classList.toggle('awaiting', isAwaiting);
    if (els.consoleEl) els.consoleEl.classList.toggle('awaiting', isAwaiting);

    const disabledAttr = isAwaiting ? '' : 'disabled';
    const autoActionAttr = isAwaiting ? 'data-mturn-skill="__auto__"' : 'data-console-toggle-auto="1"';
    const modeTag =
      isAwaiting
        ? '轮到行动'
        : battleMode === 'auto'
          ? '全自动'
          : battleMode === 'semi'
            ? '半自动'
            : '待命中';

    dock.innerHTML = `
      <div class="console-hero-focus">
        <div class="console-portrait-wrap ${isAwaiting ? 'acting' : ''}">
          ${hero ? renderHeroPortraitSvg(hero.classId, hero.jobId, false) : ''}
          ${focusStacks > 0 ? '<span class="console-focus-badge" title="蓄力中">⚡</span>' : ''}
        </div>
        <div class="console-hero-meta">
          <div class="console-hero-name">${hero ? escapeHtml(hero.name) : '待命'}</div>
          <div class="console-hero-sub mono">${hero ? `Lv.${hero.level} · ${cls?.name || ''}` : ''}</div>
          <span class="console-mode-pill ${isAwaiting ? 'hot' : ''}">${modeTag}</span>
        </div>
      </div>
      <div class="console-basic-cmds">
        <button class="cmd-ico-btn atk" data-mturn-skill="__basic__" ${disabledAttr} title="普通攻击（并使所有冷却 -1）">
          ${renderVectorIcon('sword', 'cmd-svg')}<span>攻击</span>
        </button>
        <button class="cmd-ico-btn def" data-mturn-skill="__defend__" ${disabledAttr} title="防御姿态（护盾 + 减伤40% + 冷却 -1）">
          ${renderVectorIcon('shield', 'cmd-svg')}<span>防御</span>
        </button>
        <button class="cmd-ico-btn foc" data-mturn-skill="__focus__" ${disabledAttr} title="蓄力（下击+45%伤/+20%暴 + 回血）">
          ${renderVectorIcon('charge', 'cmd-svg')}<span>蓄力</span>
        </button>
        <button class="cmd-ico-btn auto ${battleMode === 'auto' ? 'active' : ''}" ${autoActionAttr} title="${isAwaiting ? '本回合交给 AI 托管' : '切换托管模式'}">
          ${renderVectorIcon('auto', 'cmd-svg')}<span>托管</span>
        </button>
      </div>`;
  });

  // ---- 右栏：当前行动角色的 4 个大图标技能槽 ----
  const activeSkills = displayHeroSlot?.activeSkills || [];
  const cooldowns = displayHeroSlot?.cooldowns || {};
  const cdr = displayHeroSlot?.stats?.cdr || 0;
  const skillSig = [
    isAwaiting ? 'cast' : 'view',
    hero
      ? `${hero.id}:${Math.round(cdr * 100)}:${activeSkills.map((sk) => `${sk.id}:${cooldowns[sk.id] || 0}`).join(',')}`
      : 'none',
  ].join('|');

  renderIfChanged('mBattleSkillBar', skillSig, () => {
    const bar = els.skillBar;
    if (!bar) return;
    bar.innerHTML = [0, 1, 2, 3]
      .map((idx) => {
        const sk = activeSkills[idx] || null;
        if (!sk) return renderSkillButton(null, { heroId: hero?.id || '' });
        const cd = cooldowns[sk.id] || 0;
        const effCd = calcEffectiveCooldownTurns(sk, cdr);
        // 预留耗蓝判定：若技能定义 manaCost 且英雄当前能量不足则进入 no_mana 状态
        const manaCost = sk.manaCost || 0;
        const curMana = hero?.mana ?? Infinity;
        const hasMana = manaCost <= 0 || curMana >= manaCost;
        return renderSkillButton(sk, {
          cd,
          effCd,
          castable: isAwaiting && cd <= 0 && hasMana,
          hasMana,
          heroId: hero?.id || '',
          iconUrl: sk.iconUrl || null,
        });
      })
      .join('');
  });

  return { activeHeroSlot, displayHeroSlot, isAwaiting };
}
