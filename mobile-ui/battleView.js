import { monsterSprite } from '../src/data/monsterThemes.js';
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

import { CHARACTERS } from '../src/data/characters.js';
import { CLASSES, FORMATION_SLOTS } from '../src/data/classes.js';
import { calcEffectiveCooldownTurns } from '../src/data/formulas.js';
import { formatNum } from '../src/core/NumberUtils.js';
import { parseStageIndex } from '../src/data/monsters.js';
import { renderEnemyEmblem, renderHeroPortraitSvg } from './portraits.js';
import { renderGameIcon, resolveSkillVisual } from './gameIcons.js';

const ENEMY_MOBILE_ORDER = [6, 7, 8, 3, 4, 5, 0, 1, 2];
const ALLY_MOBILE_ORDER = [0, 1, 2, 3, 4, 5, 6, 7, 8];

const VALID_HERO_SPRITES = new Set([...Object.keys(CHARACTERS), 'novice', 'tank', 'warrior', 'assassin', 'archer', 'mage', 'priest', 'support']);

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
// 2. 统一 Game-icons.net 矢量图标封装（委托 ./gameIcons.js）
// ============================================================================

export function renderVectorIcon(kind, cls = 'vec-ico') {
  return renderGameIcon(kind, cls);
}

/**
 * 为任意技能选择匹配的 Game-icons.net 矢量图标与主题强调色（与技能仓库完全同源）
 */
export function resolveSkillIconMeta(sk) {
  const vis = resolveSkillVisual(sk, 'skbtn-svg');
  return { kind: vis.key, color: vis.color, roleTag: vis.roleTag };
}

// ============================================================================
// 3. 组件 1：BattleHeader（极简单行悬浮顶栏 + 收益详情 Popover）
// ============================================================================

export function renderBattleHeader(els, snap, helpers = {}) {
  const { state, stageConfig, towerInfo, partySummary, sweepCooldown, turnState } = snap;
  const inTower = Boolean(state.tower?.active);
  const onFrontier = state.stage.current >= state.stage.maxUnlocked;

  // 左侧主标题：单行极简核心进度（例如：20-3 猩红堡垒 (2/3) — 显示当前正在打的第 1/3 ~ 3/3 波）
  if (els.titleEl) {
    if (inTower) {
      const nodeTag = towerInfo.activeNode ? ` · ${towerInfo.activeNode.name}` : '';
      els.titleEl.textContent = `迷宫 ${towerInfo.floor}层${nodeTag} (${towerInfo.nodesCleared}/6)`;
    } else if (stageConfig.isMajor) {
      els.titleEl.textContent = `${stageConfig.code} ${stageConfig.zoneName} ★大关`;
    } else {
      const curWave = Math.min(stageConfig.waves, (state.stage.stageWaves || 0) + 1);
      els.titleEl.textContent = `${stageConfig.code} ${stageConfig.zoneName} (${curWave}/${stageConfig.waves})`;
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
        ? `${stageConfig.factionName} · ${stageConfig.eliteSquad.members.find(m => m.isCaptain).name} · 6只（装备/原料箱/碎片）`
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
      els.sweepBtn.textContent = '🔒 扫荡';
      els.sweepBtn.disabled = true;
    } else if (cdSec > 0) {
      els.sweepBtn.textContent = `⚡ ${cdSec}s`;
      els.sweepBtn.disabled = true;
    } else {
      els.sweepBtn.textContent = '⚡ 扫荡';
      els.sweepBtn.disabled = inTower || onFrontier;
    }
  }

  // 左侧战场情报（回合 / 波次 / 存活）：补齐空旷的战场中段信息
  if (els.bfRoundEl || els.bfWaveEl || els.bfAliveEl) {
    const round = turnState?.round || 1;
    const allyAlive = (snap.activeSlots || []).filter((s) => s.hero?.alive).length;
    const enemyAlive = (snap.enemies || []).filter((e) => e.alive).length;
    const waveCur = Math.min(stageConfig.waves || 3, (state.stage.stageWaves || 0) + 1);
    if (els.bfRoundEl) els.bfRoundEl.textContent = String(round);
    if (els.bfWaveEl) els.bfWaveEl.textContent = inTower ? `第${towerInfo?.floor || 1}层` : `${waveCur}/${stageConfig.waves || 3}`;
    if (els.bfAliveEl) els.bfAliveEl.textContent = `${allyAlive}:${enemyAlive}`;
  }
}

// ============================================================================
// 4. 组件 2：BattlefieldArena（无网格框、地面光圈、极简角色卡、敌方意图、图标化状态）
// ============================================================================

const INTENT_META = {
  attack: { icon: 'sword', cls: 'intent-atk', label: '即将攻击' },
  aoe: { icon: 'aoe', cls: 'intent-aoe', label: '群体攻击' },
  debuff: { icon: 'skull', cls: 'intent-debuff', label: '施加减益' },
  shield: { icon: 'shield', cls: 'intent-shield', label: '防御/增益' },
  heal: { icon: 'heal', cls: 'intent-heal', label: '治疗友军' },
};

function renderIntentBadgeHtml(intent) {
  const info = INTENT_META[intent?.type] || INTENT_META.attack;
  const tip = intent?.skillName ? `${info.label}：${intent.skillName}` : info.label;
  return `<span class="enemy-intent-badge ${info.cls}" title="${escapeHtml(tip)}">${renderVectorIcon(info.icon, 'intent-svg')}</span>`;
}

const STATUS_ICON_MAP = {
  freeze: { icon: 'snowflake', cls: 'st-freeze' },
  stun: { icon: 'lightning', cls: 'st-stun' },
  paralysis: { icon: 'lightning', cls: 'st-paralysis' },
  silence: { icon: 'ban', cls: 'st-silence' },
  disarm: { icon: 'ban', cls: 'st-disarm' },
  taunt: { icon: 'taunt', cls: 'st-taunt' },
  burn: { icon: 'fire', cls: 'st-burn' },
  poison: { icon: 'poison', cls: 'st-poison' },
  bleed: { icon: 'droplet', cls: 'st-bleed' },
  grievous_wound: { icon: 'ban', cls: 'st-ban' },
  atk_down: { icon: 'sword', cls: 'st-weak' },
  def_down: { icon: 'broken_shield', cls: 'st-debuff' },
  magic_def_down: { icon: 'broken_shield', cls: 'st-debuff' },
  vulnerability: { icon: 'bullseye', cls: 'st-debuff' },
  dmg_dealt_down: { icon: 'sword', cls: 'st-weak' },
  frost: { icon: 'snowflake', cls: 'st-frost' },
  wet: { icon: 'droplet', cls: 'st-wet' },
  hunting_mark: { icon: 'bullseye', cls: 'st-mark' },
  heal_over_time: { icon: 'heal', cls: 'st-hot' },
  hard_control_protection: { icon: 'shield', cls: 'st-buff' },
  atk_up: { icon: 'buff_up', cls: 'st-buff' },
  def_up: { icon: 'shield', cls: 'st-buff' },
  crit_up: { icon: 'sunbeams', cls: 'st-buff' },
  dmg_reduction_up: { icon: 'shield_reflect', cls: 'st-defend' },
  dmg_amp_up: { icon: 'fire', cls: 'st-focus' },
  heal_received_up: { icon: 'heal', cls: 'st-hot' },
  resist_up: { icon: 'shield', cls: 'st-buff' },
};

function renderStatusChip(iconKind, count, cls, tip) {
  const numHtml = count !== null && count !== undefined ? `<span class="st-num mono">${count}</span>` : '';
  return `<span class="status-ico-chip ${cls}" title="${escapeHtml(tip)}">${renderVectorIcon(iconKind, 'st-svg')}${numHtml}</span>`;
}

function renderStatusSnapshotChip(st) {
  const meta = STATUS_ICON_MAP[st.statusId] || { icon: st.isBeneficial ? 'buff_up' : 'skull', cls: st.isBeneficial ? 'st-buff' : 'st-debuff' };
  const num = st.stacks > 1 ? `×${st.stacks}` : st.remainingTurns;
  const tip = `${st.name}${st.stacks > 1 ? ` ×${st.stacks}` : ''}（剩余 ${st.remainingTurns} 回合）`;
  return renderStatusChip(meta.icon, num, meta.cls, tip);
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
          <button class="unit-inspect-btn" type="button" data-menemy-inspect="${e.uid}" title="查看敌方详细属性与技能">i</button>
          <div class="unit-intent-slot" data-me-intent="${e.uid}">${renderIntentBadgeHtml(e.nextIntent)}</div>
          ${renderEnemyEmblem(e.role, e.isBoss, e.classId, e.theme, e.eliteId)}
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
      if (isTarget) tags.push(renderStatusChip('bullseye', null, 'st-target', '已锁定集火目标'));
      const statuses = Array.isArray(e.statuses) ? e.statuses : [];
      for (const st of statuses.slice(0, 5)) {
        tags.push(renderStatusSnapshotChip(st));
      }
      if ((e.dots || []).length > 0 && !statuses.some((s) => s.category === 'dot')) {
        tags.push(renderStatusChip('poison', e.dots.length, 'st-poison', `持续伤害 ×${e.dots.length}`));
      }
      if ((e.defDownTimer || 0) > 0 && !statuses.some((s) => s.statusId === 'def_down')) {
        tags.push(renderStatusChip('broken_shield', e.defDownTimer, 'st-debuff', `破甲 ${e.defDownTimer} 回合`));
      }
      if ((e.atkDownTimer || 0) > 0 && !statuses.some((s) => s.statusId === 'atk_down')) {
        tags.push(renderStatusChip('sword', e.atkDownTimer, 'st-weak', `降攻 ${e.atkDownTimer} 回合`));
      }
      if ((e.healBlockTimer || 0) > 0 && !statuses.some((s) => s.statusId === 'grievous_wound')) {
        tags.push(renderStatusChip('ban', e.healBlockTimer, 'st-ban', `禁疗 ${e.healBlockTimer} 回合`));
      }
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
      return `<div class="arena-unit ally-unit" data-mbcard="${hero.id}">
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

  // 我方高频原地更新（血条、终极能量 EP 条、技能/大招就绪圆点、图标化 Buff / HoT）
  for (const slot of deployed) {
    const {
      hero,
      stats,
      activeSkills,
      ultimateSkill,
      cooldowns,
      shield,
      tauntTimer,
      defendTimer,
      focusStacks,
      ep = 0,
      buffs = [],
      hots = [],
      counterCharges = 0,
      deathPreventionTimer = 0,
    } = slot;
    if (!stats) continue;
    const card = partyGrid.querySelector(`[data-mbcard="${hero.id}"]`);
    if (!card) continue;
    card.classList.toggle('dead', !hero.alive);
    card.classList.toggle(
      'active-turn',
      turnState.activeTurnActor?.side === 'hero' && turnState.activeTurnActor.id === hero.id
    );

    const hpPct = Math.min(100, (hero.hp / Math.max(1, stats.maxHp)) * 100);
    const epPct = Math.min(100, Math.max(0, ep || 0));
    const shPct = Math.min(100, (shield / Math.max(1, stats.maxHp)) * 100);

    const hpBar = card.querySelector(`[data-mhpbar="${hero.id}"]`);
    const hpGhost = card.querySelector(`[data-mhpghost="${hero.id}"]`);
    const mpBar = card.querySelector(`[data-mmpbar="${hero.id}"]`);
    const shBar = card.querySelector(`[data-mshbar="${hero.id}"]`);
    if (hpBar) hpBar.style.width = `${hpPct}%`;
    if (hpGhost) hpGhost.style.width = `${hpPct}%`;
    if (mpBar) mpBar.style.width = `${epPct}%`;
    if (shBar) shBar.style.width = `${shPct}%`;

    // 头像旁 1~2 枚极小圆点：绿点=有主动技能就绪，金点=终极技能 EP=100 就绪
    const readyBox = card.querySelector(`[data-mready="${hero.id}"]`);
    if (readyBox) {
      const readyCount = activeSkills.filter((sk) => (cooldowns[sk.id] || 0) <= 0).length;
      const ultReady = Boolean(ultimateSkill && ep >= 100);
      const rKey = `${readyCount > 0 ? 1 : 0}:${ultReady || focusStacks > 0 ? 1 : 0}`;
      if (readyBox.dataset.rkey !== rKey) {
        readyBox.dataset.rkey = rKey;
        const dots = [];
        if (readyCount > 0) dots.push('<span class="rdot skill" title="主动技能就绪"></span>');
        if (ultReady || focusStacks > 0) dots.push('<span class="rdot ult" title="终极技能/蓄力就绪"></span>');
        readyBox.innerHTML = dots.join('');
      }
    }

    // 图标化状态（含 StatusSystem 异常/控制/HoT/Buff）展示
    const statusBox = card.querySelector(`[data-mcds="${hero.id}"]`);
    if (statusBox) {
      const chips = [];
      if (shield > 0) chips.push(renderStatusChip('shield', null, 'st-shield', `护盾 ${formatNum(shield, 0)}`));
      if (defendTimer > 0) chips.push(renderStatusChip('shield_reflect', defendTimer, 'st-defend', `防御减伤 ${defendTimer} 回合`));
      if (tauntTimer > 0) chips.push(renderStatusChip('taunt', tauntTimer, 'st-taunt', `嘲讽 ${tauntTimer} 回合`));
      if (counterCharges > 0) chips.push(renderStatusChip('crossed_swords', counterCharges, 'st-focus', `反击姿态 ×${counterCharges}`));
      if (deathPreventionTimer > 0) chips.push(renderStatusChip('sunbeams', deathPreventionTimer, 'st-ult', `免死保护 ${deathPreventionTimer} 回合`));
      const unitStatuses = Array.isArray(slot.statuses) ? slot.statuses : [];
      const harmful = unitStatuses.filter((s) => !s.isBeneficial);
      for (const hs of harmful.slice(0, 3)) {
        chips.push(renderStatusSnapshotChip(hs));
      }
      if (hots.length > 0) {
        chips.push(renderStatusChip('heal', hots[0].remainingTurns || hots[0].duration || 1, 'st-hot', `持续治疗 ${hots.map((h) => `${h.name}(${h.remainingTurns || h.duration || 1})`).join('、')}`));
      }
      if (buffs.length > 0) {
        chips.push(renderStatusChip('buff_up', buffs.length, 'st-buff', `增益 ${buffs.map((b) => `${b.name}(${b.remainingTurns || b.duration || 1})`).join('、')}`));
      }
      if (focusStacks > 0) chips.push(renderStatusChip('lightning', focusStacks, 'st-focus', '蓄力强化：下击+45%伤'));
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
    const cid = slot?.hero?.characterId || slot?.hero?.classId;
    const mapped = CHARACTERS[cid]?.visual?.spriteId || cid;
    const safe = VALID_HERO_SPRITES.has(mapped) ? mapped : 'tank';
    return `../assets/pixel/heroes/${safe}.png`;
  }
  const enemy = enemies.find((e) => e.uid === id);
  const safe = monsterSprite(enemy?.theme, enemy?.classId, enemy?.eliteId);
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
 * @param {object} opts { cd, effCd, castable, hasMana, iconUrl }
 */
export function renderSkillButton(sk, opts = {}) {
  const { cd = 0, effCd = 0, castable = false, hasMana = true, iconUrl = null } = opts;

  if (!sk) {
    return `<button class="skbtn empty" disabled title="未装配技能">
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
        ? `<span class="skbtn-nomana-scrim" aria-label="能量不足"><span class="skbtn-nomana-badge">${renderVectorIcon('droplet', 'skbtn-nomana-svg')}</span></span>`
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
  const cls = hero ? CLASSES[hero.classId] || CHARACTERS[hero.characterId || hero.classId] || CHARACTERS.shield_knight : null;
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
      <div class="console-hero-vitals" data-console-vitals>
        <div class="chv-labels mono">
          <span class="chv-hp-txt" data-chv-hp>HP 0/0</span>
          <span class="chv-sh-txt hidden" data-chv-sh>🛡 0</span>
        </div>
        <div class="hc-bar chv-bar">
          <div class="hc-fill ally" data-chv-hpbar style="width:100%"></div>
          <div class="hc-fill shield-bar" data-chv-shbar style="width:0%"></div>
        </div>
        <div class="chv-res-row mono">
          <span class="chv-ep-pill" data-chv-ep>EP 0/100</span>
          <span class="chv-res-pill" data-chv-res>资源 0/0</span>
        </div>
      </div>
      <div class="console-basic-cmds">
        <button class="cmd-ico-btn atk" data-mturn-skill="__basic__" ${disabledAttr} title="普通攻击（稳定输出）">
          ${renderVectorIcon('sword', 'cmd-svg')}<span>攻击</span>
        </button>
        <button class="cmd-ico-btn def" data-mturn-skill="__defend__" ${disabledAttr} title="防御姿态（护盾 + 减伤40% + 冷却 -1）">
          ${renderVectorIcon('shield', 'cmd-svg')}<span>防御</span>
        </button>
        <button class="cmd-ico-btn foc" data-mturn-skill="__focus__" ${disabledAttr} title="蓄力（下击+45%伤/+20%暴 + 回血）">
          ${renderVectorIcon('lightning', 'cmd-svg')}<span>蓄力</span>
        </button>
        <button class="cmd-ico-btn auto ${battleMode === 'auto' ? 'active' : ''}" ${autoActionAttr} title="${isAwaiting ? '本回合交给 AI 托管' : '切换托管模式'}">
          ${renderVectorIcon('cycle', 'cmd-svg')}<span>托管</span>
        </button>
      </div>`;
  });

  // 原地实时更新当前焦点英雄的血量、护盾、终极能量 EP 与职业专属资源（不重建按钮）
  if (els.commandDock && displayHeroSlot?.hero && displayHeroSlot?.stats) {
    const h = displayHeroSlot.hero;
    const maxHp = Math.max(1, displayHeroSlot.stats.maxHp || 1);
    const curHp = Math.max(0, Math.round(h.hp || 0));
    const shieldAmt = Math.max(0, Math.round(displayHeroSlot.shield || 0));
    const hpPct = Math.min(100, (curHp / maxHp) * 100);
    const shPct = Math.min(100, (shieldAmt / maxHp) * 100);
    const hpTxt = els.commandDock.querySelector('[data-chv-hp]');
    const shTxt = els.commandDock.querySelector('[data-chv-sh]');
    const hpBar = els.commandDock.querySelector('[data-chv-hpbar]');
    const shBar = els.commandDock.querySelector('[data-chv-shbar]');
    const epEl = els.commandDock.querySelector('[data-chv-ep]');
    const resEl = els.commandDock.querySelector('[data-chv-res]');
    if (hpTxt) hpTxt.textContent = `HP ${formatNum(curHp, 0)}/${formatNum(maxHp, 0)}`;
    if (shTxt) {
      shTxt.classList.toggle('hidden', shieldAmt <= 0);
      if (shieldAmt > 0) shTxt.textContent = `🛡 ${formatNum(shieldAmt, 0)}`;
    }
    if (hpBar) hpBar.style.width = `${hpPct}%`;
    if (shBar) shBar.style.width = `${shPct}%`;
    if (epEl) {
      const ep = Math.round(displayHeroSlot.ep || 0);
      epEl.textContent = `EP ${ep}/100`;
      epEl.classList.toggle('full', ep >= 100);
    }
    if (resEl) {
      const rName = displayHeroSlot.resourceName || '资源';
      const rCur = Math.round(displayHeroSlot.resource || 0);
      const rMax = Math.round(displayHeroSlot.resourceMax || 0);
      resEl.textContent = `${rName} ${rCur}/${rMax}`;
      resEl.style.setProperty('--res-col', displayHeroSlot.resourceColor || '#38bdf8');
    }
  }

  // ---- 右栏：当前行动角色的 4 个主动技能槽 + 1 个独立终极技能槽 ----
  const activeSkills = displayHeroSlot?.activeSkills || [];
  const ultimateSkill = displayHeroSlot?.ultimateSkill || null;
  const cooldowns = displayHeroSlot?.cooldowns || {};
  const cdr = displayHeroSlot?.stats?.cdr || 0;
  const curEp = Math.round(displayHeroSlot?.ep || 0);
  const curRes = Math.round(displayHeroSlot?.resource || 0);
  const sMods = displayHeroSlot?.statusMods || {};
  const isSilenced = Boolean(sMods.isSilenced);
  const isDisarmed = Boolean(sMods.isDisarmed);
  const skillSig = [
    isAwaiting ? 'cast' : 'view',
    isSilenced ? 'sil' : '',
    isDisarmed ? 'dis' : '',
    hero
      ? `${hero.id}:${Math.round(cdr * 100)}:${curEp >= 100 ? 1 : 0}:${curRes}:${activeSkills.map((sk) => `${sk.id}:${cooldowns[sk.id] || 0}`).join(',')}|${ultimateSkill?.id || ''}`
      : 'none',
  ].join('|');

  renderIfChanged('mBattleSkillBar', skillSig, () => {
    const bar = els.skillBar;
    if (!bar) return;
    const silenceTags = new Set(['heal', 'hot', 'burst_heal', 'team_heal', 'emergency_heal', 'buff', 'support', 'debuff', 'shield', 'team_shield', 'dispel', 'revive', 'ice', 'fire', 'lightning', 'tide', 'water']);
    const activeHtml = [0, 1, 2, 3]
      .map((idx) => {
        const sk = activeSkills[idx] || null;
        if (!sk) return renderSkillButton(null);
        const cd = cooldowns[sk.id] || 0;
        const effCd = sk.isTurnCooldown
          ? Math.max(1, Math.round((sk.cooldownTurns || 1) * (1 - Math.min(0.6, cdr))))
          : calcEffectiveCooldownTurns(sk, cdr);
        const resCost = sk.resourceCost;
        const hasRes = !resCost || (resCost.consumeAll ? curRes >= (resCost.minAmount || 0) : curRes >= (resCost.amount || 0));
        const isPhysAtk = sk.damageType === 'physical' && ((sk.damageMultiplier || 0) > 0 || (sk.effects || []).some((e) => e.type === 'damage' || e.type === 'multi_hit_damage'));
        const isSpellOrUtil = sk.damageType === 'magic' || (sk.tags || []).some((t) => silenceTags.has(t));
        const blockedByControl = (isDisarmed && isPhysAtk) || (isSilenced && isSpellOrUtil);
        return renderSkillButton(sk, {
          cd,
          effCd,
          castable: isAwaiting && cd <= 0 && hasRes && !blockedByControl,
          hasMana: hasRes && !blockedByControl,
          iconUrl: sk.iconUrl || null,
        });
      })
      .join('');

    let ultHtml = '';
    if (ultimateSkill) {
      const hasEp = curEp >= (ultimateSkill.epCost || 100);
      ultHtml = `<div class="skbtn-ult-wrap ${hasEp ? 'ep-ready' : ''}">${renderSkillButton(ultimateSkill, {
        cd: 0,
        effCd: 0,
        castable: isAwaiting && hasEp,
        hasMana: hasEp,
        iconUrl: ultimateSkill.iconUrl || null,
      })}</div>`;
    } else {
      ultHtml = `<div class="skbtn-ult-wrap"><button class="skbtn empty ult-locked" disabled title="Lv.15 解锁终极技能">
        <span class="skbtn-frame"><span class="skbtn-plus">★</span></span>
        <span class="skbtn-label">Lv.15终极</span>
      </button></div>`;
    }
    bar.innerHTML = activeHtml + ultHtml;
  });

  return { activeHeroSlot, displayHeroSlot, isAwaiting };
}
