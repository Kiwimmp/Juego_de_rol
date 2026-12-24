import { chooseAlly, renderLinks } from './knight.js';
import { KNIGHT_PATHS, knightCore, knightPassive, knightPath, knightPathResource } from '../src/data/knight.js';
import { ASSASSIN_PATHS, assassinCore, assassinPassive, assassinPath, assassinPathResource } from '../src/data/assassin.js';
import { currentPath, routes, routeCore, routeCores, hasRoutes } from '../src/data/routes.js';
import { getRecommendedBuildsForHero } from '../src/data/recommendedBuilds.js';
import { renderCampaign } from './campaign.js';
import { gearById, canWear, gearAffixes, accepts, affixTemplate, affixLevel, templates, fixedValue, SLOT_AFFIX_DESCRIPTIONS, RATE_PRIMARY_STATS, CLASS_EQUIP_PROFILES, WEAPON_PRIMARY_LABELS } from '../src/data/gear.js';
import { gearLabel } from './gearView.js';
import { Events } from '../src/core/EventBus.js';
import { formatDuration, formatNum, formatPercent } from '../src/core/NumberUtils.js';
import {
  ATTRIBUTE_ALLOCATIONS,
  CLASSES,
  FORMATION_SLOTS,
  MAX_EQUIPPED_ACTIVES,
  MAX_EQUIPPED_ULTIMATES,
  MAX_PARTY_DEPLOY,
  RECRUIT_CONFIG,
} from '../src/data/classes.js';
import { CHARACTERS, CHARACTER_LIST } from '../src/data/characters.js';
import { COMBAT_STATS_REGISTRY } from '../src/data/combatStats.js';
import { CONSUMABLE_LIST } from '../src/data/consumables.js';
import { STATUS_EFFECTS } from '../src/data/statusEffects.js';
import {
  calcCraftRecipe,
  calcEnhanceSpec,
  CRAFT_TIERS,
  ENHANCE_CONFIG,
  MERGE_CONFIG,
} from '../src/data/forge.js';
import {
  BALANCE_CONSTANTS,
  SKILL_LEVEL_REQUIREMENTS,
  SKILL_MAX_LEVEL,
  calcBaseSkillCooldownTurns,
  calcEffectiveCooldownTurns,
  calcItemScore,
  calcRecruitCost,
  calcReforgeCost,
  calcSkillLevelMultiplier,
} from '../src/data/formulas.js';
import { EQUIPMENT_SLOTS, GEMS, GEM_LIST, getItemLevelBand, ITEM_RARITIES } from '../src/data/items.js';
import {
  calcLifeUpgradeCost,
  FORGE_TRADE_MATERIALS,
  LIFE_ACTIVITY_LIST,
  MATERIALS,
} from '../src/data/lifeSkills.js';
import { getStageConfig, parseStageIndex } from '../src/data/monsters.js';
import { ARTIFACT_LIST, ARTIFACTS, RELIC_RARITIES, RELICS } from '../src/data/relics.js';
import {
  calcMaterialSellPrice,
  calcShopGoodPrice,
  SHOP_EXCHANGES,
  SHOP_GOLD_GOODS,
} from '../src/data/shop.js';
import { SKILLS_MAP } from '../src/data/skills.js';
import { getPassiveFactsForHero } from '../src/data/passiveFacts.js';
import {
  getEffectiveSkillForHero,
  getHeroSkillTreeNodes,
  getSpecBranches,
} from '../src/data/skillTrees.js';
import { UNLOCK_LIST, getUnlockInfo, isUnlocked } from '../src/data/unlocks.js';
import { GACHA_COST_SHARDS } from '../src/systems/GachaSystem.js';
import {
  renderMaterialIcon,
  CLASS_PALETTES,
  renderConsumableIcon,
  renderEnemyEmblem,
  renderHeroPortraitSvg,
  renderItemIcon,
  renderLabNodeIcon,
} from './portraits.js';
import { BattlePixelVfxStage, getSkillVfxSpec, isDirectionalFx, SkillPreviewPlayer } from './pixelVfx.js';
import {
  ArenaShaker,
  FEEL_CONSTANTS,
  FlashLimiter,
  HitStopController,
  HudCounterAnimator,
  JuiceSettings,
  SoundEngine,
  triggerHaptic,
} from './juice.js';
import {
  BATTLE_THEMES,
  applyBackgroundTheme,
  renderActionConsole,
  renderBattleHeader,
  renderBattleLogTicker,
  renderTacticsArena,
  renderTurnOrderBar,
} from './battleView.js';
import {
  hydrateStaticGameIcons,
  renderAttributeIcon,
  renderGameIcon,
  resolveEquipVisual,
  resolveSkillVisual,
  resolveTreeNodeVisual,
} from './gameIcons.js';

// 与实战战场 ALLY_MOBILE_ORDER 严格同步：上排=前排(0/1/2) · 中排(3/4/5) · 下排=后排(6/7/8)
const NINE_GRID_ORDER = [0, 1, 2, 3, 4, 5, 6, 7, 8];
const SPEEDS = [1, 2, 3];

const OPTION_META = [
  { key: 'autoBattle', label: '全自动托管出招' },
  { key: 'semiAuto', label: '半自动(仅手操技能)' },
  { key: 'autoEquip', label: '边际自动换装' },
  { key: 'autoLevelUp', label: '经验池自动均分' },
];

const STAT_LABELS = {
  maxHp: '生命',
  atk: '物攻',
  def: '物抗',
  magicAtk: '法伤',
  magicDef: '魔抗',
  cdr: '冷却缩减',
  critRate: '暴击',
  critDmg: '爆伤',
  armorPen: '穿甲',
  lifesteal: '吸血',
  hpRegen: '回血',
  goldBonus: '金币',
  expBonus: '经验',
};

const FORGE_KEY_MATS = [
  'enhance_stone',
  'iron_ore',
  'mithril_ore',
  'leather',
  'thick_hide',
  'herb',
  'pearl',
  'refine_crystal',
  'abyss_core',
];

/** 一键智能配点方案（V8.0 12 固定角色六维权重） */
const SMART_ALLOC_WEIGHTS = {
  shield_knight: [['vit', 0.45], ['end', 0.4], ['spi', 0.15]],
  wild_colossus: [['vit', 0.45], ['str', 0.35], ['end', 0.2]],
  shadow_assassin: [['str', 0.4], ['per', 0.35], ['agi', 0.25]],
  gunblade_dancer: [['str', 0.4], ['agi', 0.35], ['per', 0.25]],
  frost_mage: [['spi', 0.45], ['per', 0.3], ['end', 0.25]],
  flame_mage: [['spi', 0.5], ['per', 0.35], ['agi', 0.15]],
  thunder_mage: [['spi', 0.45], ['agi', 0.3], ['per', 0.25]],
  tide_mage: [['spi', 0.45], ['vit', 0.3], ['end', 0.25]],
  life_priest: [['spi', 0.5], ['vit', 0.3], ['end', 0.2]],
  holy_bishop: [['spi', 0.55], ['vit', 0.25], ['end', 0.2]],
  curse_warlock: [['spi', 0.45], ['per', 0.3], ['agi', 0.25]],
  war_bard: [['spi', 0.4], ['agi', 0.3], ['vit', 0.3]],
};

/**
 * 竖屏手游风 UI 控制器
 * - 全量签名脏检查 (_renderIfChanged) + 原地血条/进度条刷新，点击事件绝不丢失；
 * - 持久化折叠卡片状态 (this.openAcc)，支持多面板按需展开；
 * - 角色卡片化插画 + 八维雷达图 + 上限进度条 + 一键智能/批量加点。
 */
export class MobileUI {
  constructor(engine) {
    this.engine = engine;
    this._holdUntil = 0;
    engine.combat.presentationPaused = () => !engine.combat.towerStage &&
      engine.combat.campaign?.phase === 'battle' && this.activeTab === 'battle' &&
      performance.now() < this._holdUntil;
    this.activeTab = 'battle';
    this.selectedHeroId = null;
    this.selectedGridSlot = null;
    this.smithView = 'enhance';
    this.mergeIds = [];
    this.mergePage = 0;
    this.selectedCraftSlot = 'weapon';
    this.craftTemplateId = null;
    this.craftTier = CRAFT_TIERS[0];
    this.selectedBranchIdx = 0;
    this.allocStep = 1; // 1 | 5 | 10 | 'max'
    this.meterMode = 'damage'; // damage | healing | taken
    this.selectedGemId = 'ruby';
    this.gemGroup = 'weapon';
    this.gemPage = 0;
    this.fusionBaseId = null;
    this.fusionFeedId = null;
    this.fusionPicks = new Set();
    this.roundLogs = [];
    this.maxRounds = 20;
    this.juice = new JuiceSettings();
    this.vfxEnabled = this.juice.state.vfxEnabled;
    this.vfxOrientation = 'vertical_aim'; // 'vertical_aim' | 'vertical_90' | 'horizontal'
    this.vfxMirror = false;
    this.backgroundTheme = this._loadBackgroundTheme();
    this.previewVertical = true;
    this.previewMirror = false;
    this._previewSkillId = null;
    this._killStreak = 0;
    this._killStreakTimer = null;
    this.flashLimiter = new FlashLimiter(this.juice);
    this.sound = new SoundEngine(this.juice);
    this.hitStop = new HitStopController(this.juice);
    this.hudAnim = new HudCounterAnimator(this.juice);
    this._lastBannerKey = '';
    this._lastVfxTime = 0;
    this._bannerHideTimer = null;
    this.activeBattleOverlay = null; // null | 'log' | 'meters' | 'chapter' | 'battlecfg'
    this.activeHeroOverlay = null; // null | 'formation' | 'recruit' | 'equip' | 'skills' | 'alloc' | 'tree'
    this.equipSlotFilter = 'all';
    this.skillCategory = 'all'; // 'all' | 'active' | 'ultimate' | 'passive' | 'equipped'
    this.expandedCatalogIds = new Set();
    this._sigs = {};
    this._renderPending = false;
    this._toastTimer = null;
    this._pendingSkillId = null;
    this._pendingTurnKey = '';
    this._hoverTargetUid = null;
    this._dragCastSkillId = null;
    this._dragHeroActive = false;
    this._dragMoveCell = null;
    this._pressedCell = null;
    this._suppressNextSkillClick = false;
    this._rangeHintSkillId = null;
    this._tacticAlert = '';
    this._tacticAlertTimer = null;
    this._gridSeqSeen = 0;

    /** 默认展开的折叠卡，其余折叠保持竖屏清爽 */
    this.openAcc = new Set([
      'hero_alloc',
      'shop_buy',
      'life_farming',
      'tower_relics',
      'tower_artifacts',
    ]);

    this._initStatic();
    this.pixelVfx = new BattlePixelVfxStage(document.getElementById('m-pixel-vfx-canvas'));
    this.skillPreview = new SkillPreviewPlayer();
    this.shaker = new ArenaShaker(document.querySelector('.battle-stage-canvas'), this.juice);
    this._bindEvents();
    this._subscribeEvents();
    this._syncAccordionClasses();
    this.render(engine.getSnapshot(), true);
  }

  _renderIfChanged(key, sig, fn) {
    if (this._sigs[key] === sig) return false;
    this._sigs[key] = sig;
    fn();
    return true;
  }

  _loadBackgroundTheme() {
    try {
      return localStorage.getItem('idle_rpg_bg_theme_v1') || 'auto';
    } catch {
      return 'auto';
    }
  }

  setBackgroundTheme(themeOrUrl = 'auto') {
    const val = String(themeOrUrl || 'auto').trim() || 'auto';
    this.backgroundTheme = val;
    try {
      localStorage.setItem('idle_rpg_bg_theme_v1', val);
    } catch {
      // 忽略无痕/受限环境持久化错误
    }
    const snap = this.engine.getSnapshot();
    applyBackgroundTheme(
      document.getElementById('m-battle-scene-bg'),
      this.backgroundTheme,
      snap.stageConfig,
      Boolean(snap.state.tower?.active)
    );
  }

  _toggleGainPopover(forceState = null) {
    const pop = document.getElementById('m-gain-popover');
    const btn = document.getElementById('m-btn-gain-info');
    if (!pop || !btn) return;
    const willOpen = forceState !== null ? Boolean(forceState) : pop.classList.contains('hidden');
    pop.classList.toggle('hidden', !willOpen);
    btn.classList.toggle('open', willOpen);
    btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
  }

  _initStatic() {
    hydrateStaticGameIcons(document);
    const optsHtml = OPTION_META.map(
      (opt) => `
      <label class="sheet-opt">
        <input type="checkbox" data-mopt="${opt.key}" ${this.engine.state.options[opt.key] ? 'checked' : ''} />
        <span>${opt.label}</span>
      </label>`
    ).join('');
    document.getElementById('m-options-panel').innerHTML = optsHtml;
    const cfgOpts = document.getElementById('m-cfg-options');
    if (cfgOpts) cfgOpts.innerHTML = optsHtml;

    document.getElementById('m-craft-slot-tabs').innerHTML = EQUIPMENT_SLOTS.map(
      (s) =>
        `<button class="seg-btn ${s.id === this.selectedCraftSlot ? 'active' : ''}" data-craft-slot="${s.id}">${s.name}</button>`
    ).join('');
  }

  _syncAccordionClasses() {
    document.querySelectorAll('.m-acc[data-acc-box]').forEach((box) => {
      box.classList.toggle('open', this.openAcc.has(box.dataset.accBox));
    });
  }

  _toggleAccordion(key) {
    if (this.openAcc.has(key)) this.openAcc.delete(key);
    else this.openAcc.add(key);
    this._syncAccordionClasses();
  }

  _showToast(msg, variant = false) {
    const el = document.getElementById('m-toast');
    el.textContent = msg;
    const cls = variant === true ? 'error' : typeof variant === 'string' ? variant : '';
    el.className = `m-toast ${cls}`.trim();
    if (variant === true) this.sound?.error();
    if (this._toastTimer) clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => el.classList.add('hidden'), cls === 'legendary' || cls === 'epic' ? 3200 : 2400);
  }

  _flashTacticAlert(msg, rangeSkillId = null, durationMs = 2800) {
    this._tacticAlert = msg || '';
    if (rangeSkillId !== undefined) this._rangeHintSkillId = rangeSkillId;
    if (this._tacticAlertTimer) clearTimeout(this._tacticAlertTimer);
    if (this._tacticAlert || this._rangeHintSkillId) {
      this._tacticAlertTimer = setTimeout(() => {
        this._tacticAlert = '';
        this._rangeHintSkillId = null;
        this._tacticAlertTimer = null;
        this.render(this.engine.getSnapshot());
      }, durationMs);
    }
    this.render(this.engine.getSnapshot());
  }

  _clearTacticAlert() {
    if (this._tacticAlertTimer) {
      clearTimeout(this._tacticAlertTimer);
      this._tacticAlertTimer = null;
    }
    this._tacticAlert = '';
    this._rangeHintSkillId = null;
  }

  /** 按栈顺序（game-ui-ux 规范）弹出并关闭最顶层弹窗/浮层 */
  _popTopModal() {
    const isOpen = (id) => {
      const el = document.getElementById(id);
      return Boolean(el && !el.classList.contains('hidden'));
    };
    if (isOpen('m-enemy-detail')) { this._closeEnemyDetail(); return true; }
    if (isOpen('m-skill-detail')) { this._closeSkillDetail(); return true; }
    if (isOpen('m-item-detail')) { this._closeItemDetail(); return true; }
    if (isOpen('m-tree-detail')) { this._closeTreeNodeDetail(); return true; }
    if (isOpen('m-forge-overlay')) { this._closeForgeOverlay(); return true; }
    if (this.activeHeroOverlay) { this._closeHeroOverlay(); return true; }
    if (this.activeBattleOverlay) { this._closeBattleOverlay(); return true; }
    if (isOpen('m-settings-backdrop')) {
      document.getElementById('m-settings-backdrop').classList.add('hidden');
      return true;
    }
    if (isOpen('m-battle-fab-popover') || isOpen('m-hero-fab-popover')) {
      this._closeAllFabPopovers();
      return true;
    }
    if (isOpen('m-gain-popover')) {
      this._toggleGainPopover(false);
      return true;
    }
    return false;
  }

  _inCombat() {
    const tower = this.engine.state.tower;
    return tower?.active ? Boolean(tower.inBattle) : this.engine.combat.campaign?.phase === 'battle';
  }

  _switchTab(tabId) {
    if (tabId !== 'battle' && this._inCombat()) return;
    this._pendingSkillId = null;
    this._closeForgeOverlay();
    this.smithView = 'enhance';
    this.mergeIds = [];
    this.activeTab = tabId;
    if (tabId !== 'battle') {
      this.pixelVfx?.clear();
      this.shaker?.reset();
      this.hitStop?.cancel((f) => this.pixelVfx?.setFrozen(f));
    }
    this._closeAllFabPopovers();
    this._toggleGainPopover(false);
    this._closeEnemyDetail();
    this._closeBattleOverlay();
    this._closeHeroOverlay();
    const shell = document.getElementById('m-app-shell');
    if (shell) {
      shell.classList.toggle('battle-mode', tabId === 'battle');
      shell.classList.toggle('forge-mode', tabId === 'forge');
      shell.classList.toggle('heroes-mode', tabId === 'heroes');
    }
    document.querySelectorAll('#m-bottom-nav .bnav-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.mtab === tabId);
    });
    document.querySelectorAll('.m-tab').forEach((sec) => {
      sec.classList.toggle('active', sec.id === `mtab-${tabId}`);
    });
    document.getElementById('m-viewport').scrollTop = 0;
    this.render(this.engine.getSnapshot(), true);
  }

  _toggleFabPopover(which, forceState = null) {
    const pop = document.getElementById(`m-${which}-fab-popover`);
    const btn = document.getElementById(`m-${which}-fab-toggle`);
    if (!pop || !btn) return;
    const willOpen = forceState !== null ? Boolean(forceState) : pop.classList.contains('hidden');
    pop.classList.toggle('hidden', !willOpen);
    btn.classList.toggle('open', willOpen);
    btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    const ico = btn.querySelector('.fhb-icon');
    if (ico) ico.textContent = willOpen ? '✕' : '☰';
  }

  _closeAllFabPopovers() {
    this._toggleFabPopover('battle', false);
    this._toggleFabPopover('hero', false);
  }

  _openBattleOverlay(kind) {
    this._closeAllFabPopovers();
    // 统一设置入口：战斗菜单中的「场景背景 & 战斗设置」直接打开全功能全局设置抽屉 #m-settings-sheet
    if (kind === 'battlecfg') {
      const sheetBackdrop = document.getElementById('m-settings-backdrop');
      if (sheetBackdrop) {
        sheetBackdrop.classList.remove('hidden');
        this._renderSettingsSheet(this.engine.getSnapshot());
      }
      return;
    }
    const titles = {
      log: '📜 每回合战斗明细与掉落',
      meters: '📊 实时输出 / 治疗 / 承伤统计',
      chapter: '🗺️ 章节进度 & 玩法解锁',
      battlecfg: '🎛️ 挂机与战斗设置',
    };
    this.activeBattleOverlay = kind;
    const backdrop = document.getElementById('m-battle-overlay');
    document.getElementById('m-overlay-title').textContent = titles[kind] || '详情';
    ['log', 'meters', 'chapter', 'battlecfg'].forEach((k) => {
      document.getElementById(`m-ov-pane-${k}`).classList.toggle('hidden', k !== kind);
    });
    backdrop.classList.remove('hidden');
    const snap = this.engine.getSnapshot();
    if (kind === 'log') this._renderLogs();
    else if (kind === 'meters') this._renderMetersChart(snap);
    else if (kind === 'battlecfg') this._renderBattleCfgOverlay(snap);
    else if (kind === 'chapter') {
      delete this._sigs.mChapter;
      delete this._sigs.mUnlocks;
      this._renderBattleTab(snap);
    }
  }

  _closeBattleOverlay() {
    this.activeBattleOverlay = null;
    const backdrop = document.getElementById('m-battle-overlay');
    if (backdrop) backdrop.classList.add('hidden');
  }

  _openHeroOverlay(kind, opts = {}) {
    this._closeAllFabPopovers();
    const hero = this.engine.state.roster.find((h) => h.id === this.selectedHeroId);
    const hName = hero ? `${hero.name} · ` : '';
    const titles = {
      formation: '🧭 九宫格战术阵型与羁绊',
      recruit: '🎴 12 固定角色图鉴、招募与抽卡',
      equip: `🛡️ ${hName}装备与共享背包`,
      skills: `⚡ ${hName}技能装配与升级`,
      alloc: `✨ ${hName}角色属性与加点`,
      tree: `🧭 ${hName}建议配装`,
    };
    if (kind === 'equip') {
      this.equipSlotFilter = opts.slotFilter || 'all';
    }
    if (kind === 'skills' && opts.category) {
      this.skillCategory = opts.category;
    }
    this._closeItemDetail();
    this._closeSkillDetail();
    this.activeHeroOverlay = kind;
    document.body.classList.add('hero-overlay-open');
    const backdrop = document.getElementById('m-hero-overlay');
    document.getElementById('m-hero-overlay-title').textContent = titles[kind] || '英雄详情';
    ['formation', 'recruit', 'equip', 'skills', 'alloc', 'tree'].forEach((k) => {
      document.getElementById(`m-hov-pane-${k}`)?.classList.toggle('hidden', k !== kind);
    });
    backdrop.classList.remove('hidden');
    // 强制刷新对应浮层内容
    delete this._sigs.mEquipBag;
    delete this._sigs.mAlloc;
    delete this._sigs.mVisualStats;
    delete this._sigs.mFormation;
    delete this._sigs.mLoadout;
    delete this._sigs.mSkillTree;
    delete this._sigs.mCatalog;
    this._renderHeroesTab(this.engine.getSnapshot());
    if (kind === 'skills' && opts.skillId) {
      this._openSkillDetail(opts.skillId);
    }
  }

  _closeHeroOverlay() {
    this.activeHeroOverlay = null;
    this._closeItemDetail();
    this._closeSkillDetail();
    document.body.classList.remove('hero-overlay-open');
    const backdrop = document.getElementById('m-hero-overlay');
    if (backdrop) backdrop.classList.add('hidden');
  }

  _doSweep() {
    const res = this.engine.sweepStage(this.engine.state.stage.current);
    if (res.ok) {
      const dropTxt = res.item ? ` · 掉[${res.item.name}]` : '';
      const matTxt = res.materials && Object.keys(res.materials).length
        ? ` · 材料 ${Object.entries(res.materials).map(([id, n]) => `${MATERIALS[id]?.name || id}×${n}`).join(' ')}`
        : '';
      this._showToast(`⚡ 扫荡完成：+${formatNum(res.gold, 0)}金 +${formatNum(res.exp, 0)}经${dropTxt}${matTxt}`);
    } else {
      this._showToast(res.reason || '当前无法扫荡', true);
    }
    return res;
  }

  _bindEvents() {
    // 全局触感点击音效 + Esc 键按浮层栈逐层返回 (game-ui-ux)
    document.getElementById('m-app-shell')?.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button:not(:disabled), .hero-tcg-card, .eq-cell, .stage-gear-slot, .stage-skill-slot')) {
        this.sound?.uiTap();
        triggerHaptic(this.juice, FEEL_CONSTANTS.HAPTIC_UI_MS);
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (this._popTopModal()) e.preventDefault();
      }
    });

    // 底部 5 页签切换
    document.getElementById('m-bottom-nav').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-mtab]');
      if (btn) this._switchTab(btn.dataset.mtab);
    });

    // 全局折叠手风琴点击（委托到视口，支持动态生成的庄园折叠卡）
    document.getElementById('m-viewport').addEventListener('click', (e) => {
      const accBtn = e.target.closest('button[data-acc-toggle]');
      if (accBtn) {
        this._toggleAccordion(accBtn.dataset.accToggle);
      }
    });

    // 顶栏倍速循环按钮
    document.getElementById('m-btn-speed').addEventListener('click', () => {
      const cur = this.engine.battleSpeed || 1;
      const next = SPEEDS[(SPEEDS.indexOf(cur) + 1) % SPEEDS.length];
      this.engine.setTimeScale(next);
      document.getElementById('m-btn-speed').textContent = `${next}x`;
      this._showToast(`战斗速度已切至 ${next}x`);
    });

    // 设置抽屉开关
    const backdrop = document.getElementById('m-settings-backdrop');
    document.getElementById('m-btn-settings').addEventListener('click', () => {
      backdrop.classList.remove('hidden');
      this._renderSettingsSheet(this.engine.getSnapshot());
    });
    document.getElementById('m-btn-close-settings').addEventListener('click', () => {
      backdrop.classList.add('hidden');
    });
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) backdrop.classList.add('hidden');
    });

    document.getElementById('m-options-panel').addEventListener('change', (e) => {
      const inp = e.target.closest('input[data-mopt]');
      if (inp) {
        this.engine.setOption(inp.dataset.mopt, inp.checked);
        const mirror = document.querySelector(`#m-cfg-options input[data-mopt="${inp.dataset.mopt}"]`);
        if (mirror) mirror.checked = inp.checked;
      }
    });

    // ---- 挂机与战斗设置浮层交互 ----
    document.getElementById('m-cfg-mode-group').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-cfg-mode]');
      if (!btn) return;
      const mode = btn.dataset.cfgMode;
      this.engine.setBattleMode(mode);
      const tips = {
        auto: '🤖 已切至全自动托管',
        semi: '⚡ 已切至半自动（技能就绪暂停手操）',
        manual: '🎮 已切至全手动战术指挥',
      };
      this._showToast(tips[mode] || '托管模式已更新');
      this._renderBattleCfgOverlay(this.engine.getSnapshot());
    });

    document.getElementById('m-cfg-speed-group').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-cfg-speed]');
      if (!btn) return;
      const spd = Number(btn.dataset.cfgSpeed);
      this.engine.setTimeScale(spd);
      document.getElementById('m-btn-speed').textContent = `${spd}x`;
      this._showToast(`战斗速度已切至 ${spd}x`);
      this._renderBattleCfgOverlay(this.engine.getSnapshot());
    });

    document.getElementById('m-cfg-options')?.addEventListener('change', (e) => {
      const inp = e.target.closest('input[data-mopt]');
      if (inp) {
        this.engine.setOption(inp.dataset.mopt, inp.checked);
        const mirror = document.querySelector(`#m-options-panel input[data-mopt="${inp.dataset.mopt}"]`);
        if (mirror) mirror.checked = inp.checked;
      }
    });

    document.getElementById('m-cfg-vfx').addEventListener('change', (e) => {
      this.vfxEnabled = Boolean(e.target.checked);
      this.juice.set({ vfxEnabled: this.vfxEnabled });
      if (!this.vfxEnabled) {
        this.pixelVfx?.clear();
        this.shaker?.reset();
      }
      this._showToast(this.vfxEnabled ? '✨ 已开启 PixelFX 技能像素特效与飘字' : '已关闭视觉特效（性能/极简模式）');
    });

    document.getElementById('m-cfg-sfx').addEventListener('change', (e) => {
      this.juice.set({ sfxEnabled: Boolean(e.target.checked) });
      if (e.target.checked) this.sound.uiTap();
      this._showToast(e.target.checked ? '🔊 已开启合成音效' : '🔇 已静音');
    });

    document.getElementById('m-cfg-sfx-vol').addEventListener('input', (e) => {
      const pct = Number(e.target.value) || 0;
      this.juice.set({ sfxVolume: pct / 100 });
      const lbl = document.getElementById('m-cfg-sfx-vol-val');
      if (lbl) lbl.textContent = `${pct}%`;
    });

    document.getElementById('m-cfg-shake-scale').addEventListener('input', (e) => {
      const pct = Number(e.target.value) || 0;
      this.juice.set({ shakeScale: pct / 100 });
      const lbl = document.getElementById('m-cfg-shake-scale-val');
      if (lbl) lbl.textContent = `${pct}%`;
      if (pct === 0) this.shaker?.reset();
    });

    document.getElementById('m-cfg-hitstop').addEventListener('change', (e) => {
      this.juice.set({ hitStop: Boolean(e.target.checked) });
      if (!e.target.checked) this.hitStop?.cancel((f) => this.pixelVfx?.setFrozen(f));
    });

    document.getElementById('m-cfg-flashes').addEventListener('change', (e) => {
      this.juice.set({ flashes: Boolean(e.target.checked) });
    });

    document.getElementById('m-cfg-reduce-motion').addEventListener('change', (e) => {
      const rm = Boolean(e.target.checked);
      this.juice.set({ reduceMotion: rm });
      if (rm) {
        this.shaker?.reset();
        this.hitStop?.cancel((f) => this.pixelVfx?.setFrozen(f));
      }
      this._showToast(rm ? '♿ 已开启减弱动态效果（关闭震屏/顿帧/循环动画）' : '✨ 已恢复完整动态演出');
    });

    document.getElementById('m-cfg-vfx-orient').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-vfx-orient]');
      if (!btn) return;
      this.vfxOrientation = btn.dataset.vfxOrient;
      this.pixelVfx?.setConfig({ orientation: this.vfxOrientation });
      const labels = {
        vertical_aim: '↕ 竖向瞄准（沿施法者→目标方向竖向飞行）',
        vertical_90: '↑↓ 纯垂直 90°（我方直上 / 敌方直下）',
        horizontal: '↔ 横向原版（经典横版方向）',
      };
      this._showToast(`弹道/特效方向：${labels[this.vfxOrientation] || this.vfxOrientation}`);
      this._renderBattleCfgOverlay(this.engine.getSnapshot());
    });

    document.getElementById('m-cfg-vfx-mirror').addEventListener('change', (e) => {
      this.vfxMirror = Boolean(e.target.checked);
      this.pixelVfx?.setConfig({ mirror: this.vfxMirror });
      this._showToast(this.vfxMirror ? '⇄ 已开启特效水平镜像翻转' : '已恢复默认特效朝向');
    });

    // 战斗场景背景主题（预设 + 自定义 URL）
    document.getElementById('m-cfg-bg-theme')?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-bg-theme]');
      if (!btn) return;
      const theme = btn.dataset.bgTheme;
      this.setBackgroundTheme(theme);
      const urlInput = document.getElementById('m-cfg-bg-url');
      if (urlInput) urlInput.value = '';
      this._showToast(`🏞️ 场景背景已切换：${BATTLE_THEMES[theme]?.name || theme}`);
      this._renderBattleCfgOverlay(this.engine.getSnapshot());
    });
    document.getElementById('m-cfg-bg-url-apply')?.addEventListener('click', () => {
      const urlInput = document.getElementById('m-cfg-bg-url');
      const url = (urlInput?.value || '').trim();
      if (!url) {
        this.setBackgroundTheme('auto');
        this._showToast('🏞️ 已恢复随章节自动切换场景');
      } else {
        this.setBackgroundTheme(url);
        this._showToast('🏞️ 已应用自定义战斗场景背景图');
      }
      this._renderBattleCfgOverlay(this.engine.getSnapshot());
    });

    document.getElementById('m-cfg-offline-1h')?.addEventListener('click', () => {
      const r = this.engine.simulateOffline(3600);
      if (r) {
        this._showToast(
          `离线 +1h：推至 ${parseStageIndex(r.newStage).code}，+经验池 ${formatNum(r.exp)}，+金币 ${formatNum(r.gold + r.extraSalvageGold)}`
        );
      }
    });

    document.getElementById('m-btn-offline-1h').addEventListener('click', () => {
      const r = this.engine.simulateOffline(3600);
      if (r) {
        this._showToast(
          `离线 +1h：推至 ${parseStageIndex(r.newStage).code}，+经验池 ${formatNum(r.exp)}，+金币 ${formatNum(r.gold + r.extraSalvageGold)}`
        );
      }
    });
    document.getElementById('m-btn-export').addEventListener('click', () => {
      window.prompt('复制以下 Base64 存档字符串：', this.engine.exportSave());
    });
    document.getElementById('m-btn-import').addEventListener('click', () => {
      const str = window.prompt('粘贴 Base64 存档字符串：');
      if (!str) return;
      try {
        this.engine.importSave(str);
        this.selectedGridSlot = null;
        this._sigs = {};
        this._showToast('存档导入成功');
      } catch (err) {
        this._showToast(`导入失败：${err.message}`, true);
      }
    });
    document.getElementById('m-btn-reset').addEventListener('click', () => {
      if (window.confirm('确认清空全部存档并重新开始？')) {
        this.engine.resetSave();
        this.roundLogs = [];
        this._lastBannerKey = '';
        this.selectedHeroId = null;
        this.selectedGridSlot = null;
        this._sigs = {};
        backdrop.classList.add('hidden');
        this._showToast('已重置存档');
      }
    });

    // ---- 顶栏收益详情 Popover 与集成菜单开关 & 点击外部收起 ----
    document.getElementById('m-btn-gain-info')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this._closeAllFabPopovers();
      this._toggleGainPopover();
    });
    document.getElementById('m-battle-fab-toggle').addEventListener('click', (e) => {
      e.stopPropagation();
      this._toggleGainPopover(false);
      this._toggleFabPopover('battle');
    });
    const heroFabToggle = document.getElementById('m-hero-fab-toggle');
    if (heroFabToggle) {
      heroFabToggle.addEventListener('click', (e) => {
        e.stopPropagation();
        this._toggleFabPopover('hero');
      });
    }
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.fab-menu-anchor')) {
        this._closeAllFabPopovers();
      }
      if (!e.target.closest('.gain-info-anchor')) {
        this._toggleGainPopover(false);
      }
    });

    // ---- 冒险页：汉堡菜单内浮层触发 & 半透明毛玻璃浮层开关 ----
    document.querySelectorAll('button[data-boverlay]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const kind = btn.dataset.boverlay;
        if (this.activeBattleOverlay === kind) this._closeBattleOverlay();
        else this._openBattleOverlay(kind);
      });
    });
    const ovBackdrop = document.getElementById('m-battle-overlay');
    document.getElementById('m-btn-close-overlay').addEventListener('click', () => this._closeBattleOverlay());
    ovBackdrop.addEventListener('click', (e) => {
      if (e.target === ovBackdrop) this._closeBattleOverlay();
    });

    // ---- 冒险页事件 ----
    const select = stage => {
      this._closeBattleOverlay();
      this._toggleGainPopover(false);
      this.engine.selectNode(stage);
    };
    document.getElementById('m-route').addEventListener('click', e => {
      const btn = e.target.closest('[data-route]');
      if (!btn || btn.disabled) return;
      const action = btn.dataset.route;
      if (action === 'formation') {
        this._switchTab('heroes');
        this._openHeroOverlay('formation');
      } else if (['start','next','retry'].includes(action)) {
        this._toggleGainPopover(false);
        if (!this.engine.challengeNode(this.engine.state.stage.current + Number(action === 'next')))
          this._showToast('请检查关卡解锁状态和出战阵型');
      } else if (action === 'sweep') {
        this._doSweep();
      } else select(Number(action));
    });
    document.getElementById('m-stage-prev').onclick = () => select(this.engine.state.stage.current-1);
    document.getElementById('m-stage-next').onclick = () => select(this.engine.state.stage.current+1);
    document.getElementById('m-btn-major').onclick = () => select(Math.ceil(this.engine.state.stage.current/4)*4);
    document.getElementById('m-btn-frontier').onclick = () => select(this.engine.state.stage.maxUnlocked);
    document.getElementById('m-retreat').onclick = () => {
      if (confirm('退出本次挑战？本关进度和未结算奖励将清空。')) select(this.engine.state.stage.current);
    };

    document.getElementById('m-btn-sweep').addEventListener('click', () => {
      this._doSweep();
    });

    document.getElementById('m-battle-tower-banner').addEventListener('click', (e) => {
      if (e.target.closest('button[data-mtower-goto]')) {
        this._switchTab('tower');
        return;
      }
      if (e.target.closest('button[data-mtower-exit]')) {
        const res = this.engine.exitTower();
        if (res.ok) this._showToast('已退出试炼塔，返回主线关卡');
      }
    });

    document.getElementById('m-consumables-bar').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-mcons]');
      if (!btn || btn.disabled) return;
      const res = this.engine.useConsumable(btn.dataset.mcons);
      if (res.ok) this._showToast(`使用【${res.cfg?.name || btn.dataset.mcons}】成功！`);
      else this._showToast(res.reason || '无法使用消耗品', true);
    });

    document.getElementById('m-btn-autobattle').addEventListener('click', () => {
      const curMode = this.engine.state.options.autoBattle
        ? 'auto'
        : this.engine.state.options.semiAuto
          ? 'semi'
          : 'manual';
      const next = curMode === 'auto' ? 'semi' : curMode === 'semi' ? 'manual' : 'auto';
      this.engine.setBattleMode(next);
      const tips = {
        auto: '🤖 全自动：AI 自动释放技能，真空期自动普攻/低血防御',
        semi: '⚡ 半自动：真空期自动普攻/防御，技能就绪时暂停由你释放',
        manual: '🎮 全手动：每回合均可自由选择技能 / 攻击 / 防御 / 蓄力 / 道具',
      };
      this._showToast(tips[next]);
    });

    document.getElementById('m-command-dock').addEventListener('click', (e) => {
      const autoToggle = e.target.closest('button[data-console-toggle-auto]');
      if (autoToggle) {
        document.getElementById('m-btn-autobattle')?.click();
        return;
      }
      const btn = e.target.closest('button[data-mturn-skill]');
      if (!btn || btn.disabled) return;
      this._pendingSkillId = null;
      const res = this.engine.performPlayerAction(btn.dataset.mturnSkill);
      if (!res.ok) this._showToast(res.reason || '无法执行', true);
    });

    const HOSTILE_TYPES = new Set([
      'single_enemy', 'all_enemies', 'front_row', 'back_row_single',
      'back_row', 'row_enemies', 'column_enemies', 'same_column', 'chain_enemies',
    ]);

    const resolveBoardPoint = (clientX, clientY) => {
      const cellsEl = document.getElementById('m-tactics-cells');
      if (!cellsEl) return null;
      const rect = cellsEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const pad = 6;
      if (
        clientX < rect.left - pad || clientX > rect.right + pad ||
        clientY < rect.top - pad || clientY > rect.bottom + pad
      ) {
        return null;
      }
      const col = Math.min(4, Math.max(0, Math.floor(((clientX - rect.left) / rect.width) * 5)));
      const row = Math.min(5, Math.max(0, Math.floor(((clientY - rect.top) / rect.height) * 6)));
      const snap = this.engine.getSnapshot();
      const units = snap.grid?.units || [];
      const unit = units.find((u) => u.row === row && u.col === col) || null;
      const enemy = unit?.side === 'enemy' ? (snap.enemies || []).find((en) => en.uid === unit.id && en.alive) || null : null;
      const hero = unit?.side === 'hero' ? (snap.activeSlots || []).find((s) => s.hero?.id === unit.id && s.hero.alive)?.hero || null : null;
      return { row, col, unit, enemy, hero, snap };
    };

    const updateDragGhost = (visible, x = 0, y = 0, label = '', tag = '', tone = '') => {
      const ghost = document.getElementById('m-skill-drag-ghost');
      if (!ghost) return;
      if (!visible) {
        ghost.classList.add('hidden');
        return;
      }
      ghost.className = `skill-drag-ghost ${tone}`.trim();
      ghost.style.left = `${x}px`;
      ghost.style.top = `${Math.max(44, y - 42)}px`;
      ghost.innerHTML = `<span>${this._escape(label)}</span>${tag ? `<span class="sdg-tag">${this._escape(tag)}</span>` : ''}`;
    };

    const executeHostileSkillAt = (sid, hit) => {
      const sk = SKILLS_MAP[sid];
      if (!sk) return false;
      if (hit?.enemy) {
        const prev = this.engine.getSkillPreview(sid, hit.enemy.uid);
        if (prev?.rangeInfo && prev.rangeInfo.targetInRange === false) {
          const reason = prev.rangeInfo.reason || '距离不够';
          this.sound?.error();
          this._flashTacticAlert(`⚠️ 【${sk.name}】${reason}`, sid, 2800);
          return false;
        }
        this._pendingSkillId = null;
        this._hoverTargetUid = null;
        this._clearTacticAlert();
        const res = this.engine.performPlayerAction(sid, hit.enemy.uid);
        if (!res.ok) {
          this.sound?.error();
          this._flashTacticAlert(
            `⚠️ 【${sk.name}】${res.reason || '无法释放'}`,
            res.code === 'out_of_range' || res.code === 'target_out_of_range' ? sid : null
          );
          return false;
        }
        return true;
      }
      if (sk.targetType === 'all_enemies' && hit) {
        this._pendingSkillId = null;
        this._hoverTargetUid = null;
        this._clearTacticAlert();
        const res = this.engine.performPlayerAction(sid);
        if (!res.ok) {
          this.sound?.error();
          this._flashTacticAlert(`⚠️ 【${sk.name}】${res.reason || '无法释放'}`);
          return false;
        }
        return true;
      }
      return false;
    };

    // 战斗技能栏：支持点击瞄准 + C3 直接从技能图标拖拽到棋盘格实时预览松手释放
    const skillBarEl = document.getElementById('m-battle-skill-bar');
    let skillDrag = null;
    skillBarEl.addEventListener('pointerdown', (e) => {
      const btn = e.target.closest('button[data-bsk-id]');
      if (!btn || btn.dataset.bskCastable !== '1') return;
      const sid = btn.dataset.bskId;
      const sk = SKILLS_MAP[sid];
      if (!sk || sk.field || !HOSTILE_TYPES.has(sk.targetType)) return;
      skillDrag = {
        pointerId: e.pointerId,
        sid,
        sk,
        startX: e.clientX,
        startY: e.clientY,
        dragging: false,
      };
    });

    window.addEventListener('pointermove', (e) => {
      if (!skillDrag || e.pointerId !== skillDrag.pointerId) return;
      const dx = e.clientX - skillDrag.startX;
      const dy = e.clientY - skillDrag.startY;
      if (!skillDrag.dragging) {
        if (Math.hypot(dx, dy) < 12) return;
        skillDrag.dragging = true;
        this._suppressNextSkillClick = true;
        this._dragCastSkillId = skillDrag.sid;
        this._pendingSkillId = skillDrag.sid;
        this._clearTacticAlert();
      }
      const hit = resolveBoardPoint(e.clientX, e.clientY);
      this._pressedCell = hit ? { row: hit.row, col: hit.col } : null;
      if (hit?.enemy) {
        const prev = this.engine.getSkillPreview(skillDrag.sid, hit.enemy.uid);
        if (prev?.rangeInfo && prev.rangeInfo.targetInRange === false) {
          this._hoverTargetUid = null;
          this._tacticAlert = `⚠️ 【${skillDrag.sk.name}】${prev.rangeInfo.reason || '距离不够'}`;
          updateDragGhost(true, e.clientX, e.clientY, skillDrag.sk.name, '距离不够', 'warn');
        } else {
          this._hoverTargetUid = hit.enemy.uid;
          this._tacticAlert = '';
          const colTag = prev?.displacement?.collided ? '碰撞!' : prev?.displacement?.displaced?.steps ? '位移' : '松手释放';
          updateDragGhost(true, e.clientX, e.clientY, skillDrag.sk.name, colTag, 'valid');
        }
      } else if (hit && skillDrag.sk.targetType === 'all_enemies') {
        this._hoverTargetUid = null;
        this._tacticAlert = '';
        updateDragGhost(true, e.clientX, e.clientY, skillDrag.sk.name, '全体释放', 'valid');
      } else {
        this._hoverTargetUid = null;
        this._tacticAlert = '';
        updateDragGhost(true, e.clientX, e.clientY, skillDrag.sk.name, '松手取消', 'cancel');
      }
      this.render(this.engine.getSnapshot());
    });

    const finishSkillDrag = (e, cancelled = false) => {
      if (!skillDrag || (e.pointerId != null && e.pointerId !== skillDrag.pointerId)) return;
      const cur = skillDrag;
      skillDrag = null;
      updateDragGhost(false);
      if (!cur.dragging) return;
      this._dragCastSkillId = null;
      this._pressedCell = null;
      if (!cancelled) {
        const hit = resolveBoardPoint(e.clientX, e.clientY);
        const casted = executeHostileSkillAt(cur.sid, hit);
        if (!casted) {
          this._pendingSkillId = null;
          this._hoverTargetUid = null;
        }
      } else {
        this._pendingSkillId = null;
        this._hoverTargetUid = null;
      }
      setTimeout(() => { this._suppressNextSkillClick = false; }, 0);
      this.render(this.engine.getSnapshot());
    };
    window.addEventListener('pointerup', (e) => finishSkillDrag(e, false));
    window.addEventListener('pointercancel', (e) => finishSkillDrag(e, true));

    skillBarEl.addEventListener('click', (e) => {
      if (this._suppressNextSkillClick) {
        this._suppressNextSkillClick = false;
        return;
      }
      const btn = e.target.closest('button[data-bsk-id]');
      if (!btn) return;
      const sid = btn.dataset.bskId;
      const sk = SKILLS_MAP[sid];
      if (btn.dataset.bskCastable === '1') {
        this._clearTacticAlert();
        if (chooseAlly(this, sid)) { this._pendingSkillId = null; this._hoverTargetUid = null; return; }
        if(sk?.field && sk.gridRange && !['charge','forward'].includes(sk.gridShape)){
          this._fieldAim=null;this._fieldAxis='row';this._hoverTargetUid=null;
          this._pendingSkillId=this._pendingSkillId===sid?null:sid;
          this.render(this.engine.getSnapshot());return;
        }
        if (sk && !sk.field && HOSTILE_TYPES.has(sk.targetType)) {
          if (this._pendingSkillId === sid) {
            this._pendingSkillId = null;
            this._hoverTargetUid = null;
            this.render(this.engine.getSnapshot());
            return;
          }
          this._pendingSkillId = sid;
          this._hoverTargetUid = null;
          this.render(this.engine.getSnapshot());
          return;
        }
        const res = this.engine.performPlayerAction(sid);
        if (!res.ok) {
          this.sound?.error();
          this._flashTacticAlert(
            `⚠️ 【${sk?.name || '技能'}】${res.reason || '无法释放'}`,
            res.code === 'out_of_range' || res.code === 'target_out_of_range' ? sid : null
          );
        }
        return;
      }
      const code = btn.dataset.bskCode || '';
      const reason = btn.dataset.bskReason || '';
      if (sk && reason) {
        const msg = `⚠️ 【${sk.name}】${reason}`;
        if (code === 'out_of_range') {
          this.sound?.error();
          this._pendingSkillId = null;
          this._hoverTargetUid = null;
          this._flashTacticAlert(msg, sid, 3200);
        } else if (code !== 'waiting') {
          this.sound?.error();
          this._flashTacticAlert(msg, null, 2400);
        } else {
          this._showToast(msg, false);
        }
      } else if (sk) {
        this._showToast(`⚡【${sk.name}】${sk.desc}`);
      }
    });

    // 仅保留敌方右上角 i 徽标打开敌方详情（彻底移除单击仇恨/集火锁定）
    document.getElementById('m-enemy-grid').addEventListener('click', (e) => {
      const inspectBtn = e.target.closest('[data-menemy-inspect]');
      if (inspectBtn) {
        e.stopPropagation();
        this._openEnemyDetail(inspectBtn.dataset.menemyInspect);
      }
    });

    // 撤回本回合移动按钮
    document.getElementById('m-btn-undo-move')?.addEventListener('click', () => {
      this._pendingSkillId = null;
      this._hoverTargetUid = null;
      this._clearTacticAlert();
      const res = this.engine.undoMoveActiveHero();
      if (!res.ok) this._showToast(res.reason || '当前无法撤回移动', true);
      else this.render(this.engine.getSnapshot());
    });

    // 4×5 战棋统一整格交互（格人合一）：
    // - 默认态：点蓝格/拖英雄走 1 步；点敌格直接普攻；长按敌格看详情；点原格撤回移动
    // - 瞄准态（C3 混合双轨）：单体点 1 次敌格直发；范围/位移按住敌格实时预览落点、滑到他格切换、滑到空格取消、松手直发
    const boardEl = document.getElementById('m-tactics-board');
    const actionBar=document.getElementById('field-actions');
    actionBar?.addEventListener('click',e=>{
      const cmd=e.target.closest('button')?.dataset.field;
      if(!cmd)return;
      if(cmd==='axis'){
        this._fieldAxis=this._fieldAxis==='column'?'row':'column';
        if(this._fieldAim)this._fieldAim.axis=this._fieldAxis;
      }else if(cmd==='reset')this._fieldAim=null;
      else {
        const res=this.engine.performPlayerAction(cmd==='pass'?'__pass__':this._pendingSkillId,this._fieldAim);
        if(!res.ok){this._flashTacticAlert(res.reason,this._pendingSkillId,1800);return;}
        this._pendingSkillId=this._fieldAim=this._hoverTargetUid=null;
      }
      this.render(this.engine.getSnapshot());
    });
    let boardPointer = null;
    let longPressTimer = null;
    let longPressFired = false;

    const clearLongPress = () => {
      if (longPressTimer) {
        clearTimeout(longPressTimer);
        longPressTimer = null;
      }
    };

    boardEl?.addEventListener('pointerdown', (e) => {
      if (e.target.closest('[data-menemy-inspect]')) return;
      const hit = resolveBoardPoint(e.clientX, e.clientY);
      if (!hit) return;
      clearLongPress();
      longPressFired = false;
      this._pressedCell = { row: hit.row, col: hit.col };
      const combat = this.engine.combat;
      const awaitingManual = Boolean(combat.awaitingPlayerAction && combat.activeTurnActor?.side === 'hero' && !this.engine.state.options.autoBattle);

      if (this._pendingSkillId && awaitingManual) {
        const sid = this._pendingSkillId;
        const sk = SKILLS_MAP[sid];
        if(sk?.field){
          const q={row:hit.row,col:hit.col};
          let aim={...q,axis:this._fieldAxis};
          if(sid==='gd_w4')aim={points:[...(this._fieldAim?.points||[]),q]};
          if(sid==='gd_w1'&&hit.enemy&&this._fieldAim)aim={...this._fieldAim,targetId:hit.enemy.uid};
          if(sid==='gd_h2'&&!hit.unit&&this._fieldAim)aim={...this._fieldAim,landing:q};
          const prev=this.engine.getSkillPreview(sid,aim);
          if(prev?.rangeInfo?.targetInRange){this._fieldAim=aim;this._clearTacticAlert();}
          else this._flashTacticAlert(prev?.reason||'请选择合法落点',sid,1400);
          this._pressedCell=null;this.render(this.engine.getSnapshot());return;
        }
        boardEl.setPointerCapture?.(e.pointerId);
        boardPointer = { mode: 'aim', pointerId: e.pointerId, sid, startX: e.clientX, startY: e.clientY };
        if (hit.enemy) {
          const prev = this.engine.getSkillPreview(sid, hit.enemy.uid);
          if (prev?.rangeInfo && prev.rangeInfo.targetInRange === false) {
            this._hoverTargetUid = null;
            this.sound?.error();
            this._flashTacticAlert(`⚠️ 【${sk?.name || '技能'}】${prev.rangeInfo.reason || '距离不够'}`, sid, 2800);
          } else {
            this._hoverTargetUid = hit.enemy.uid;
            this._clearTacticAlert();
            this.render(this.engine.getSnapshot());
          }
        } else {
          this._hoverTargetUid = null;
          this.render(this.engine.getSnapshot());
        }
        return;
      }

      if (awaitingManual && hit.hero && hit.hero.id === combat.activeTurnActor.id && hit.snap.tactical?.canMove) {
        boardEl.setPointerCapture?.(e.pointerId);
        boardPointer = { mode: 'hero_drag', pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, dragged: false };
        this.render(hit.snap);
        return;
      }

      if (hit.enemy) {
        const uid = hit.enemy.uid;
        boardPointer = { mode: 'enemy_tap', pointerId: e.pointerId, uid, row: hit.row, col: hit.col, startX: e.clientX, startY: e.clientY };
        longPressTimer = setTimeout(() => {
          longPressFired = true;
          this._pressedCell = null;
          this._openEnemyDetail(uid);
        }, 420);
        this.render(hit.snap);
        return;
      }

      boardPointer = { mode: 'cell_tap', pointerId: e.pointerId, row: hit.row, col: hit.col, startX: e.clientX, startY: e.clientY };
      this.render(hit.snap);
    });

    boardEl?.addEventListener('pointermove', (e) => {
      if (boardPointer && e.pointerId === boardPointer.pointerId) {
        const hit = resolveBoardPoint(e.clientX, e.clientY);
        if (boardPointer.mode === 'aim') {
          this._pressedCell = hit ? { row: hit.row, col: hit.col } : null;
          const sid = boardPointer.sid;
          const sk = SKILLS_MAP[sid];
          if (hit?.enemy) {
            const prev = this.engine.getSkillPreview(sid, hit.enemy.uid);
            if (prev?.rangeInfo && prev.rangeInfo.targetInRange === false) {
              this._hoverTargetUid = null;
              this._tacticAlert = `⚠️ 【${sk?.name || '技能'}】${prev.rangeInfo.reason || '距离不够'}`;
            } else {
              this._hoverTargetUid = hit.enemy.uid;
              this._tacticAlert = '';
            }
          } else {
            this._hoverTargetUid = null;
            this._tacticAlert = '';
          }
          this.render(this.engine.getSnapshot());
          return;
        }
        if (boardPointer.mode === 'hero_drag') {
          if (!boardPointer.dragged && Math.hypot(e.clientX - boardPointer.startX, e.clientY - boardPointer.startY) >= 10) {
            boardPointer.dragged = true;
            this._dragHeroActive = true;
          }
          if (boardPointer.dragged) {
            const snap = this.engine.getSnapshot();
            const isMovable = hit && (snap.tactical?.movableCells || []).some((c) => c.row === hit.row && c.col === hit.col);
            this._dragMoveCell = isMovable ? { row: hit.row, col: hit.col } : null;
            this.render(snap);
          }
          return;
        }
        if (Math.hypot(e.clientX - boardPointer.startX, e.clientY - boardPointer.startY) > 12) {
          clearLongPress();
          boardPointer = null;
          this._pressedCell = null;
          this.render(this.engine.getSnapshot());
        }
        return;
      }

      // 桌面端鼠标悬停：瞄准时悬停敌格实时预览十字/九宫/击退落点
      if (this._pendingSkillId && !SKILLS_MAP[this._pendingSkillId]?.field && e.pointerType === 'mouse' && !this._dragCastSkillId) {
        const hit = resolveBoardPoint(e.clientX, e.clientY);
        const nextUid = hit?.enemy ? hit.enemy.uid : null;
        if (nextUid !== this._hoverTargetUid) {
          if (nextUid) {
            const prev = this.engine.getSkillPreview(this._pendingSkillId, nextUid);
            this._hoverTargetUid = prev?.rangeInfo?.targetInRange === false ? null : nextUid;
          } else {
            this._hoverTargetUid = null;
          }
          this.render(this.engine.getSnapshot());
        }
      }
    });

    const finishBoardPointer = (e, cancelled = false) => {
      clearLongPress();
      if (!boardPointer || (e.pointerId != null && e.pointerId !== boardPointer.pointerId)) return;
      const cur = boardPointer;
      boardPointer = null;
      this._pressedCell = null;
      const hit = cancelled ? null : resolveBoardPoint(e.clientX, e.clientY);

      if (cur.mode === 'aim') {
        if (!cancelled) {
          const sk = SKILLS_MAP[cur.sid];
          if (hit?.enemy) {
            executeHostileSkillAt(cur.sid, hit);
          } else if (sk?.targetType === 'all_enemies' && hit) {
            executeHostileSkillAt(cur.sid, hit);
          } else {
            // 滑到空白格或棋盘外松手 -> 取消瞄准
            this._pendingSkillId = null;
            this._hoverTargetUid = null;
            this._clearTacticAlert();
          }
        } else {
          this._hoverTargetUid = null;
        }
        this.render(this.engine.getSnapshot());
        return;
      }

      if (cur.mode === 'hero_drag') {
        const dest = !cancelled && cur.dragged ? this._dragMoveCell : null;
        this._dragHeroActive = false;
        this._dragMoveCell = null;
        if (dest) {
          const res = this.engine.moveActiveHero(dest.row, dest.col);
          if (res.ok) this._clearTacticAlert();
          else this._showToast(res.reason || '无法移动', true);
        }
        this.render(this.engine.getSnapshot());
        return;
      }

      if (cancelled || longPressFired) {
        longPressFired = false;
        this.render(this.engine.getSnapshot());
        return;
      }

      const combat = this.engine.combat;
      const awaitingManual = Boolean(combat.awaitingPlayerAction && combat.activeTurnActor?.side === 'hero' && !this.engine.state.options.autoBattle);

      if (cur.mode === 'enemy_tap' && hit?.enemy && hit.enemy.uid === cur.uid) {
        if (awaitingManual) {
          this._clearTacticAlert();
          const res = this.engine.performPlayerAction('__basic__', cur.uid);
          if (!res.ok) this._flashTacticAlert(`⚠️ ${res.reason || '无法攻击'}`);
        } else {
          this._openEnemyDetail(cur.uid);
        }
        this.render(this.engine.getSnapshot());
        return;
      }

      if (cur.mode === 'cell_tap' && hit && hit.row === cur.row && hit.col === cur.col && awaitingManual) {
        const snap = this.engine.getSnapshot();
        const isMovable = (snap.tactical?.movableCells || []).some((c) => c.row === hit.row && c.col === hit.col);
        if (isMovable) {
          const res = this.engine.moveActiveHero(hit.row, hit.col);
          if (res.ok) this._clearTacticAlert();
          else this._showToast(res.reason || '无法移动', true);
          this.render(this.engine.getSnapshot());
          return;
        }
        const mf = snap.tactical?.canUndoMove ? snap.tactical.moveFrom : null;
        if (mf && mf.row === hit.row && mf.col === hit.col) {
          const res = this.engine.undoMoveActiveHero();
          if (res.ok) this._clearTacticAlert();
          this.render(this.engine.getSnapshot());
          return;
        }
        if (snap.tactical?.canMove) {
          this._flashTacticAlert('🔵 点击蓝色相邻空格可免费移动 1 步，或直接点击敌方格子普攻', null, 2000);
        }
      }
      this.render(this.engine.getSnapshot());
    };

    boardEl?.addEventListener('pointerup', (e) => finishBoardPointer(e, false));
    boardEl?.addEventListener('pointercancel', (e) => finishBoardPointer(e, true));
    boardEl?.addEventListener('pointerleave', () => {
      if (!boardPointer && this._hoverTargetUid && !this._dragCastSkillId) {
        this._hoverTargetUid = null;
        this.render(this.engine.getSnapshot());
      }
    });

    document.getElementById('m-enemy-detail')?.addEventListener('click', (e) => {
      if (e.target.closest('[data-enemy-close]')) {
        this._closeEnemyDetail();
      }
    });

    document.getElementById('m-chapter-stepper').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-mjump]');
      if (btn && !btn.disabled) select(Number(btn.dataset.mjump));
    });

    document.getElementById('m-meter-tabs').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-meter-mode]');
      if (!btn) return;
      this.meterMode = btn.dataset.meterMode;
      document.querySelectorAll('#m-meter-tabs .seg-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.meterMode === this.meterMode);
      });
      this._renderMetersChart(this.engine.getSnapshot());
    });

    document.getElementById('m-btn-reset-meters').addEventListener('click', () => this.engine.resetCombatMeters());
    document.getElementById('m-btn-clear-log').addEventListener('click', () => {
      this.roundLogs = [];
      this._renderLogs();
    });

    // ---- 英雄页事件（悬浮按钮 & 半透明毛玻璃浮层） ----
    document.getElementById('mtab-heroes').addEventListener('click', (e) => {
      const gearSlotBtn = e.target.closest('[data-hgear-slot]');
      if (gearSlotBtn) {
        this._openHeroOverlay('equip', { slotFilter: gearSlotBtn.dataset.hgearSlot });
        return;
      }
      const skillIdBtn = e.target.closest('[data-hskill-id]');
      if (skillIdBtn) {
        this._openHeroOverlay('skills', { skillId: skillIdBtn.dataset.hskillId });
        return;
      }
      const skillEmptyBtn = e.target.closest('[data-hskill-empty]');
      if (skillEmptyBtn) {
        this._openHeroOverlay('skills', { category: skillEmptyBtn.dataset.hskillEmpty });
        return;
      }
      const ovTrigger = e.target.closest('[data-hoverlay]');
      if (ovTrigger) {
        const kind = ovTrigger.dataset.hoverlay;
        if (this.activeHeroOverlay === kind) this._closeHeroOverlay();
        else this._openHeroOverlay(kind);
      }
    });

    const heroOvBackdrop = document.getElementById('m-hero-overlay');
    document.getElementById('m-btn-close-hero-overlay').addEventListener('click', () => this._closeHeroOverlay());
    heroOvBackdrop.addEventListener('click', (e) => {
      if (e.target === heroOvBackdrop) this._closeHeroOverlay();
    });

    document.getElementById('m-btn-jump-tree').addEventListener('click', () => {
      this._openHeroOverlay('tree');
    });

    document.getElementById('m-hero-carousel').addEventListener('click', (e) => {
      const card = e.target.closest('[data-select-tcg]');
      if (!card) return;
      this.selectedHeroId = card.dataset.selectTcg;
      this.selectedBranchIdx = 0;
      this.render(this.engine.getSnapshot(), true);
    });

    // 底部常驻经验灌注按钮
    document.getElementById('m-hero-exp-dock').addEventListener('click', (e) => {
      const lvBtn = e.target.closest('button[data-mlv]');
      if (lvBtn && this.selectedHeroId) {
        const raw = lvBtn.dataset.mlv;
        const res = this.engine.levelUpHero(this.selectedHeroId, raw === 'max' ? 'max' : Number(raw));
        if (res.ok) this._showToast(`${res.hero.name} 升至 Lv.${res.hero.level} (+${res.levelsGained})`);
        else this._showToast(res.reason, true);
        return;
      }
      if (e.target.closest('button[data-mlv-even]')) {
        const ups = this.engine.levelUpPartyEvenly();
        if (ups.length > 0) {
          const total = ups.reduce((s, x) => s + x.levelsGained, 0);
          this._showToast(`全队均分升级完成，共提升 +${total} 级`);
        } else {
          this._showToast('经验池暂不足以升级', true);
        }
      }
    });

    // 九宫格点选换位与上/下阵
    document.getElementById('m-nine-grid').addEventListener('click', (e) => {
      const cell = e.target.closest('[data-mgrid-idx]');
      if (!cell) return;
      const idx = Number(cell.dataset.mgridIdx);
      if (this.selectedGridSlot === null) {
        this.selectedGridSlot = idx;
      } else if (this.selectedGridSlot === idx) {
        this.selectedGridSlot = null;
      } else {
        this.engine.swapSlots(this.selectedGridSlot, idx);
        this._showToast(
          `已互换【${FORMATION_SLOTS[this.selectedGridSlot].label}】⇄【${FORMATION_SLOTS[idx].label}】`
        );
        this.selectedGridSlot = null;
      }
      this.render(this.engine.getSnapshot(), true);
    });

    document.getElementById('m-form-tip').addEventListener('click', (e) => {
      const depBtn = e.target.closest('button[data-mgrid-deploy]');
      if (depBtn && this.selectedHeroId) {
        const idx = Number(depBtn.dataset.mgridDeploy);
        const res = this.engine.assignToSlot(idx, this.selectedHeroId);
        if (res.ok) {
          this.selectedGridSlot = null;
          this._showToast(`已将选中英雄编入【${FORMATION_SLOTS[idx].label}】`);
        } else {
          this._showToast(res.reason || '上阵失败', true);
        }
        return;
      }
      const rmBtn = e.target.closest('button[data-mgrid-remove]');
      if (rmBtn) {
        const idx = Number(rmBtn.dataset.mgridRemove);
        if (this.engine.removeFromSlot(idx)) {
          this.selectedGridSlot = null;
          this._showToast('已将该格英雄下阵至替补席');
        } else {
          this._showToast('至少需保留 1 名英雄出战', true);
        }
      }
    });

    // 属性点步长切换 + 便捷加点/减点退回 + 一键智能配点 + 洗点
    document.getElementById('m-alloc-step-group').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-alloc-step]');
      if (!btn) return;
      this.allocStep = btn.dataset.allocStep === 'max' ? 'max' : Number(btn.dataset.allocStep);
      document.querySelectorAll('#m-alloc-step-group .seg-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.allocStep === String(this.allocStep));
      });
      this.render(this.engine.getSnapshot(), true);
    });

    document.getElementById('m-alloc-rows').addEventListener('click', (e) => {
      const addBtn = e.target.closest('button[data-malloc-attr]');
      if (addBtn && this.selectedHeroId) {
        const hero = this.engine.party.getHeroById(this.engine.state, this.selectedHeroId);
        if (!hero) return;
        const sp = this.engine.party.getStatPointsInfo(hero);
        const amt = this.allocStep === 'max' ? sp.available : this.allocStep;
        const res = this.engine.allocateStatPoint(this.selectedHeroId, addBtn.dataset.mallocAttr, amt);
        if (!res.ok) this._showToast(res.reason, true);
        return;
      }
      const subBtn = e.target.closest('button[data-mrefund-attr]');
      if (subBtn && this.selectedHeroId) {
        const hero = this.engine.party.getHeroById(this.engine.state, this.selectedHeroId);
        if (!hero) return;
        const cur = hero.statAlloc?.[subBtn.dataset.mrefundAttr] || 0;
        const amt = this.allocStep === 'max' ? cur : Math.min(cur, this.allocStep);
        if (amt <= 0) return;
        const res = this.engine.allocateStatPoint(this.selectedHeroId, subBtn.dataset.mrefundAttr, -amt);
        if (!res.ok) this._showToast(res.reason, true);
      }
    });

    document.getElementById('m-btn-smart-alloc').addEventListener('click', () => {
      if (!this.selectedHeroId) return;
      const hero = this.engine.party.getHeroById(this.engine.state, this.selectedHeroId);
      if (!hero) return;
      const sp = this.engine.party.getStatPointsInfo(hero);
      if (sp.available <= 0) {
        this._showToast('当前没有可分配的自由属性点', true);
        return;
      }
      const plan = SMART_ALLOC_WEIGHTS[hero.characterId || hero.classId] || SMART_ALLOC_WEIGHTS.shield_knight;
      const totalAvail = sp.available;
      let distributed = 0;
      plan.forEach(([attrId, weight], idx) => {
        const rem = this.engine.party.getStatPointsInfo(hero).available;
        if (rem <= 0) return;
        const pts = idx === plan.length - 1 ? rem : Math.max(1, Math.round(totalAvail * weight));
        const res = this.engine.allocateStatPoint(hero.id, attrId, Math.min(rem, pts));
        if (res.ok) distributed += res.added;
      });
      this._showToast(`✨ 已按【${(CLASSES[hero.classId] || CHARACTERS.shield_knight).name}】方案智能分配 ${distributed} 点！`);
    });

    document.getElementById('m-btn-reset-alloc').addEventListener('click', () => {
      if (!this.selectedHeroId) return;
      if (this.engine.resetStatPoints(this.selectedHeroId)) {
        this._showToast('已重置该角色全部自由属性点');
      }
    });

    // 技能图标仓库：流派一键切换（圣盾骑士）、分类切换、顶部已装槽点击、网格图标点击与二级详情弹窗
    document.getElementById('m-hov-pane-skills').addEventListener('click', (e) => {
      const pathBtn = e.target.closest('button[data-sk-path-core]');
      if (!pathBtn) return;
      const hero = this.engine.state.roster.find((h) => h.id === this.selectedHeroId);
      if (!hero) return;
      const coreId = pathBtn.dataset.skPathCore;
      const res = this.engine.equipKnightSkill(hero.id, coreId, 0);
      if (!res.ok) {
        this._showToast(res.reason || '切换流派失败', true);
        return;
      }
      const allPaths = routes[hero.characterId];
      const p = allPaths.find((x) => x.core === coreId);
      this._showToast(`已切换为【${p?.name || '新流派'}】并自动装配专属技能`);
      delete this._sigs.mLoadout;
      delete this._sigs.mHeroShowcase;
      delete this._sigs.mVisualStats;
      this._renderHeroesTab(this.engine.getSnapshot());
    });

    document.getElementById('m-sk-tabs').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-sk-cat]');
      if (!btn) return;
      this.skillCategory = btn.dataset.skCat;
      delete this._sigs.mLoadout;
      this._renderHeroesTab(this.engine.getSnapshot());
    });

    document.getElementById('m-sk-equipped').addEventListener('click', (e) => {
      const filled = e.target.closest('[data-sk-equipped-id]');
      if (filled) {
        this._openSkillDetail(filled.dataset.skEquippedId);
        return;
      }
      const empty = e.target.closest('[data-sk-empty-type]');
      if (empty) {
        const type = empty.dataset.skEmptyType;
        this.skillCategory = type;
        delete this._sigs.mLoadout;
        this._renderHeroesTab(this.engine.getSnapshot());
        const lbl = type === 'ultimate' ? '终极' : type === 'passive' ? '核心被动' : '主动';
        this._showToast(`请点击下方${lbl}技能图标进行查看或装配`);
      }
    });

    document.getElementById('m-sk-grid').addEventListener('click', (e) => {
      const cell = e.target.closest('[data-sk-id]');
      if (!cell) return;
      this._openSkillDetail(cell.dataset.skId);
    });

    document.getElementById('m-skill-detail').addEventListener('click', (e) => {
      if (e.target.closest('[data-skill-close]')) {
        this._closeSkillDetail();
        return;
      }
      const replayBtn = e.target.closest('[data-skill-replay]');
      if (replayBtn) {
        this._refreshSkillPreview(replayBtn.dataset.skillReplay);
        return;
      }
      const orientBtn = e.target.closest('[data-skill-orient]');
      if (orientBtn) {
        this.previewVertical = !this.previewVertical;
        orientBtn.textContent = this.previewVertical ? '↕ 竖向' : '↔ 横向';
        orientBtn.classList.toggle('active', this.previewVertical);
        this._refreshSkillPreview(this._previewSkillId);
        return;
      }
      const mirrorBtn = e.target.closest('[data-skill-mirror]');
      if (mirrorBtn) {
        this.previewMirror = !this.previewMirror;
        mirrorBtn.classList.toggle('active', this.previewMirror);
        this._refreshSkillPreview(this._previewSkillId);
        return;
      }
      const btn = e.target.closest('button[data-skill-action]');
      if (!btn || !this.selectedHeroId) return;
      const action = btn.dataset.skillAction;
      const skillId = btn.dataset.skillId;
      if (action === 'open-tree') {
        this._closeSkillDetail();
        this._openHeroOverlay('tree');
        return;
      }
      if (action === 'upgrade') {
        const res = this.engine.upgradeSkill(this.selectedHeroId, skillId);
        if (res.ok) {
          const skName = SKILLS_MAP[skillId]?.name || skillId;
          this._showToast(`⬆【${skName}】升至 Lv.${res.newLevel} (-${formatNum(res.cost, 0)} 金币)`);
          delete this._sigs.mLoadout;
          delete this._sigs.mHeroShowcase;
          this._renderHeroesTab(this.engine.getSnapshot());
          this._openSkillDetail(skillId);
        } else {
          this._showToast(res.reason || '技能升级失败', true);
        }
        return;
      }
      if (action === 'equip' || action === 'unequip') {
        const res = this.engine.toggleEquipSkill(this.selectedHeroId, skillId);
        if (res.ok) {
          const msg = res.isRouteCore
            ? `已切换路线核心【${res.skill.name}】`
            : `${res.equipped ? '已装配使用' : '已卸下'}【${res.skill.name}】`;
          this._showToast(msg);
          this._closeSkillDetail();
          delete this._sigs.mLoadout;
          delete this._sigs.mHeroShowcase;
          delete this._sigs.mSkillTree;
          this._renderHeroesTab(this.engine.getSnapshot());
        } else {
          this._showToast(res.reason || '操作失败', true);
        }
      }
    });

    // 建议配装（替代旧技能树）
    document.getElementById('m-skill-tree-body').addEventListener('click', (e) => {
      const tabBtn = e.target.closest('button[data-rec-build-idx]');
      if (tabBtn) {
        this.selectedBranchIdx = Number(tabBtn.dataset.recBuildIdx) || 0;
        delete this._sigs.mSkillTree;
        this._renderHeroesTab(this.engine.getSnapshot());
        return;
      }
      const applyBtn = e.target.closest('button[data-rec-apply-idx]');
      if (applyBtn && this.selectedHeroId) {
        const idx = Number(applyBtn.dataset.recApplyIdx) || 0;
        const res = this.engine.applyRecommendedBuild(this.selectedHeroId, idx);
        if (res.ok) {
          this._showToast(`⚡ 已套用【${res.build?.name || '推荐流派'}】已解锁技能（${res.matchedCount}/${res.totalRecommended} 主动）`);
          delete this._sigs.mLoadout;
          delete this._sigs.mHeroShowcase;
          delete this._sigs.mSkillTree;
          this._renderHeroesTab(this.engine.getSnapshot());
        } else {
          this._showToast(res.reason || '无法套用配装技能', true);
        }
        return;
      }
      const skBtn = e.target.closest('[data-rec-skill-id]');
      if (skBtn) {
        this._openSkillDetail(skBtn.dataset.recSkillId);
        return;
      }
      const jumpEquipBtn = e.target.closest('button[data-rec-open-slot]');
      if (jumpEquipBtn) {
        this._openHeroOverlay('equip', { slotFilter: jumpEquipBtn.dataset.recOpenSlot });
      }
    });

    document.getElementById('m-eq-tabs').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-eq-cat]');
      if (!btn) return;
      this.invCategory = btn.dataset.eqCat;
      delete this._sigs.mEquipBag;
      this._renderHeroesTab(this.engine.getSnapshot());
    });
    document.getElementById('m-eq-grid').addEventListener('click', (e) => {
      const cell = e.target.closest('[data-eq-key]');
      if (!cell) return;
      const entry = (this._eqEntries || []).find((x) => x.key === cell.dataset.eqKey);
      if (!entry) return;
      if (this.batchMode) {
        if (entry.kind !== 'equip') return;
        if (entry.locked) {
          this._showToast('已锁定的装备不能批量分解', true);
          return;
        }
        this.batchSelected = this.batchSelected || new Set();
        if (this.batchSelected.has(entry.key)) this.batchSelected.delete(entry.key);
        else this.batchSelected.add(entry.key);
        this._renderHeroesTab(this.engine.getSnapshot());
        return;
      }
      this._openItemDetail(entry);
    });
    document.getElementById('m-eq-gear').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-gear-slot]');
      if (!btn || !this.selectedHeroId) return;
      const hero = this.engine.state.roster.find((h) => h.id === this.selectedHeroId);
      const it = hero?.equipment?.[btn.dataset.gearSlot];
      if (!it) {
        this._showToast('该部位尚未装备', true);
        return;
      }
      this._openItemDetail({ kind: 'equipped', key: `eq:${it.id}`, item: it, name: it.name, sub: `${it.slotName} · 已装备`, icon: renderItemIcon(it.slot, it, hero.classId), color: it.color, qty: 1 });
    });
    document.getElementById('m-eq-sort').addEventListener('click', () => {
      const res = this.engine.sortInventory();
      this._showToast(`已整理仓库（${res.count} 件，按品质/评分排序）`);
    });
    document.getElementById('m-eq-expand').addEventListener('click', () => {
      const res = this.engine.expandWarehouse();
      this._showToast(res.ok ? `仓库扩容至 ${res.cap} 格（-${formatNum(res.cost)} 金币）` : res.reason, !res.ok);
    });
    document.getElementById('m-eq-claim-all').addEventListener('click', () => {
      const res = this.engine.claimAllOverflow();
      this._showToast(res.ok ? `已领取 ${res.claimed} 件待处理装备` : res.reason, !res.ok);
      delete this._sigs.mEquipBag;
      this._renderHeroesTab(this.engine.getSnapshot());
    });
    document.getElementById('m-eq-batch').addEventListener('click', () => {
      this.batchMode = true;
      this.batchSelected = new Set();
      this._renderHeroesTab(this.engine.getSnapshot());
    });
    document.getElementById('m-eq-batch-cancel').addEventListener('click', () => {
      this.batchMode = false;
      this.batchSelected = new Set();
      this._renderHeroesTab(this.engine.getSnapshot());
    });
    document.getElementById('m-eq-batch-all').addEventListener('click', () => {
      this.batchSelected = new Set((this._eqEntries || []).filter((x) => x.kind === 'equip' && !x.locked).map((x) => x.key));
      this._renderHeroesTab(this.engine.getSnapshot());
    });
    document.getElementById('m-eq-rarity-chips').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-rarity]');
      if (!btn) return;
      this.batchSelected = this.batchSelected || new Set();
      const targets = (this._eqEntries || []).filter((x) => x.kind === 'equip' && !x.locked && x.item.rarity === btn.dataset.rarity);
      const allSel = targets.length > 0 && targets.every((x) => this.batchSelected.has(x.key));
      for (const x of targets) {
        if (allSel) this.batchSelected.delete(x.key);
        else this.batchSelected.add(x.key);
      }
      this._renderHeroesTab(this.engine.getSnapshot());
    });
    document.getElementById('m-eq-batch-confirm').addEventListener('click', () => {
      const keys = [...(this.batchSelected || [])];
      const ids = keys.map((k) => k.replace(/^eq:/, ''));
      if (ids.length === 0) {
        this._showToast('请先选择要分解的装备', true);
        return;
      }
      const res = this.engine.salvageItems(ids);
      this._showToast(res.ok ? `分解 ${res.count} 件，+${formatNum(res.gold)} 金币` : res.reason, !res.ok);
      this.batchMode = false;
      this.batchSelected = new Set();
      delete this._sigs.mEquipBag;
      this._renderHeroesTab(this.engine.getSnapshot());
    });
    document.getElementById('m-item-detail').addEventListener('click', (e) => {
      if (e.target.closest('[data-item-close]')) {
        this._closeItemDetail();
        return;
      }
      const btn = e.target.closest('button[data-item-action]');
      if (!btn) return;
      const action = btn.dataset.itemAction;
      const id = btn.dataset.itemId;
      const heroId = this.selectedHeroId;
      if (action === 'lock') {
        const res = this.engine.toggleItemLock(id);
        this._showToast(res.ok ? (res.locked ? '已锁定装备' : '已解锁装备') : res.reason, !res.ok);
        this._closeItemDetail();
        delete this._sigs.mEquipBag;
        this._renderHeroesTab(this.engine.getSnapshot());
        return;
      } else if (action === 'unequip') {
        this.engine.unequipItem(heroId, btn.dataset.slot);
        this._showToast('已卸下装备');
      } else if (action === 'equip') {
        const res = this.engine.equipItem(heroId, id);
        this._showToast(res && res.ok === false ? res.reason || '装备失败' : '已装备', res && res.ok === false);
      } else if (action === 'salvage') {
        const g = this.engine.salvageItem(id);
        this._showToast(`分解 +${formatNum(g)} 金币`);
      } else if (action === 'claim') {
        const res = this.engine.claimOverflowItem(id);
        this._showToast(res.ok ? '已领取到仓库' : res.reason, !res.ok);
      } else if (action === 'salvage-overflow') {
        const res = this.engine.salvageOverflowItem(id);
        this._showToast(res.ok ? `分解 +${formatNum(res.gold)} 金币` : res.reason, !res.ok);
      } else if (action === 'open-forge') {
        this._closeItemDetail();
        this._switchTab('forge');
        return;
      } else if (action === 'open-recruit') {
        this._closeItemDetail();
        this._openHeroOverlay('recruit');
        return;
      } else if (action === 'use-consumable') {
        const res = this.engine.useConsumable(id);
        this._showToast(res.ok ? '已使用' : res.reason, !res.ok);
      }
      this._closeItemDetail();
      this._renderHeroesTab(this.engine.getSnapshot());
    });

    // 12 固定角色图鉴、指定招募与不重复碎片抽卡
    document.getElementById('m-btn-gacha').addEventListener('click', () => {
      const res = this.engine.gachaPull();
      if (res.ok) {
        this.selectedHeroId = res.hero.id;
        delete this._sigs.mCatalog;
        this._showToast(`🎴 碎片抽卡成功：获得固定角色【${res.hero.name}】！`);
      } else {
        this._showToast(res.reason || '无法抽卡', true);
      }
    });
    document.getElementById('m-char-catalog')?.addEventListener('click', (e) => {
      const recBtn = e.target.closest('button[data-mrecruit-char]');
      if (recBtn) {
        const charId = recBtn.dataset.mrecruitChar;
        const res = this.engine.recruitHero(charId);
        if (res.ok) {
          this.selectedHeroId = res.hero.id;
          delete this._sigs.mCatalog;
          this._showToast(`✨ 成功招募固定角色【${res.hero.name}】！`);
        } else {
          this._showToast(res.reason || '招募失败', true);
        }
        return;
      }
      const selBtn = e.target.closest('button[data-mcatalog-select]');
      if (selBtn) {
        this.selectedHeroId = selBtn.dataset.mcatalogSelect;
        this._closeHeroOverlay();
        this.render(this.engine.getSnapshot(), true);
        return;
      }
      const depBtn = e.target.closest('button[data-mcatalog-deploy]');
      if (depBtn) {
        const emptyIdx = this.engine.state.party.slots.indexOf(null);
        if (emptyIdx < 0) {
          this._showToast('九宫格已满，请先在阵型中替换', true);
          return;
        }
        const res = this.engine.assignToSlot(emptyIdx, depBtn.dataset.mcatalogDeploy);
        if (!res.ok) this._showToast(res.reason, true);
        else {
          delete this._sigs.mCatalog;
          this._showToast(`已上阵至【${FORMATION_SLOTS[emptyIdx].label}】`);
        }
        return;
      }
      const prevBtn = e.target.closest('button[data-mcatalog-preview]');
      if (prevBtn) {
        const cid = prevBtn.dataset.mcatalogPreview;
        if (this.expandedCatalogIds.has(cid)) this.expandedCatalogIds.delete(cid);
        else this.expandedCatalogIds.add(cid);
        delete this._sigs.mCatalog;
        this._renderHeroesTab(this.engine.getSnapshot());
      }
    });

    // ---- 庄园页事件 ----
    document.getElementById('m-life-list').addEventListener('click', (e) => {
      const up = e.target.closest('button[data-mlife-up]');
      if (up) {
        e.stopPropagation();
        const res = this.engine.upgradeLifeFacility(up.dataset.mlifeUp);
        if (res.ok) this._showToast(`设施升级至 Lv.${res.level}！`);
        else this._showToast(res.reason, true);
        return;
      }
      const task = e.target.closest('button[data-mlife-task]');
      if (task && !task.disabled) {
        const res = this.engine.selectLifeTask(task.dataset.mlifeAct, task.dataset.mlifeTask);
        if (res.ok) this._showToast(`已切换：${res.task.name}`);
      }
    });

    // ---- 工坊页事件 ----
    const forge = document.getElementById('mtab-forge');
    const overlay = document.getElementById('m-forge-overlay');
    const selectCraftSlot = (slot) => {
      if (slot !== this.selectedCraftSlot) this.craftTemplateId = null;
      this.selectedCraftSlot = slot;
      forge.querySelectorAll('[data-craft-slot]').forEach((b) => {
        b.classList.toggle('active', b.dataset.craftSlot === slot);
      });
      this._renderForgeTab(this.engine.getSnapshot());
    };
    const enhance = (slot) => {
      const res = this.engine.enhanceEquippedItem(this.selectedHeroId, slot);
      if (!res.ok) this._showToast(res.reason, true);
      else if (res.success) this._showToast(`强化成功！+${res.newLevel}`);
      else this._showToast(`强化失败，保底祝福 +${formatPercent(ENHANCE_CONFIG.PITY_BONUS_PER_FAIL, 0)}`, true);
    };
    forge.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn || btn.disabled) return;
      const { forgeOpen: key, slot, turn, bagId, wear, strike } = btn.dataset;
      if (e.composedPath().some(el => el.id === 'smith-craft' || el.id === 'smith-gems')) return;
      if (btn.closest('.smith-tools') || key === 'craft' || key === 'gems' || btn.dataset.back) {
        this.smithView = btn.dataset.back || key;
        if (key === 'merge') return this._handleMerge(btn);
        if (key === 'craft' && slot) return selectCraftSlot(slot);
        if (key === 'gems' && btn.dataset.target) {
          this.gemTargetId = btn.dataset.target;
          this.gemGroup = slot === 'weapon' ? 'weapon' : 'other';
          this.gemPage = null;
        }
        this._renderForgeTab(this.engine.getSnapshot());
        return;
      }
      if (this.smithView === 'merge') return this._handleMerge(btn);
      if (strike) {
        enhance(strike);
        return;
      }
      if (wear) {
        const ok = this.engine.equipItem(this.selectedHeroId, wear);
        this._showToast(ok ? '已穿戴，可在铁砧上强化' : '无法穿戴该装备', !ok);
        if (!ok) return;
      }
      if (!key) {
        if (turn) this.forgePage += Number(turn);
        this.forgeBagId = bagId || null;
        if (slot) this.forgeSlot = slot;
        this._renderForgeTab(this.engine.getSnapshot());
        return;
      }
      const titles = {
        mats: '锻造原料库存', heroes: '选择英雄', enhance: '装备强化与洗练',
        fusion: '装备融合 · 保留词条',
      };
      document.getElementById('m-forge-title').textContent = titles[key];
      overlay.querySelectorAll('[data-forge-pane]').forEach((pane) => {
        pane.classList.toggle('hidden', pane.dataset.forgePane !== key);
        pane.scrollTop = 0;
      });
      forge.dataset.tool = key;
      this.forgeTrigger = btn;
      forge.inert = true;
      overlay.classList.remove('hidden');
      overlay.querySelector('.overlay-close-btn').focus();
      if (key === 'enhance' && slot) {
        overlay.querySelector(`[data-menh="${slot}"]`)?.closest('.m-row-card')
          .scrollIntoView({ block: 'center' });
      }
    });
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay || e.target.closest('.overlay-close-btn')) this._closeForgeOverlay();
    });
    document.getElementById('m-forge-hero-tabs').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-mforge-hero]');
      if (btn) {
        this._closeForgeOverlay();
        this.forgeSlot = this.forgeBagId = null;
        this.selectedHeroId = btn.dataset.mforgeHero;
        this.render(this.engine.getSnapshot(), true);
      }
    });
    document.getElementById('m-forge-enhance-list').addEventListener('click', (e) => {
      const enh = e.target.closest('button[data-menh]');
      if (enh && this.selectedHeroId) {
        this.forgeSlot = enh.dataset.menh;
        this.forgeBagId = null;
        enhance(this.forgeSlot);
        return;
      }
      const rf = e.target.closest('button[data-mrf]');
      if (rf && this.selectedHeroId) {
        const res = this.engine.reforgeEquippedItem(this.selectedHeroId, rf.dataset.mrf);
        this._showToast(res.ok ? `洗练成功！` : res.reason, !res.ok);
      }
    });
    document.getElementById('m-craft-slot-tabs').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-craft-slot]');
      if (!btn) return;
      selectCraftSlot(btn.dataset.craftSlot);
    });
    document.getElementById('craft-picker').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-template]');
      if (!btn) return;
      this.craftTemplateId = btn.dataset.template || null;
      this._renderForgeTab(this.engine.getSnapshot());
    });
    document.getElementById('m-forge-craft-list').addEventListener('click', (e) => {
      const tier = e.target.closest('[data-tier]');
      if (tier) {
        this.craftTier = CRAFT_TIERS.find(t => t.id === tier.dataset.tier);
        this._renderForgeTab(this.engine.getSnapshot());
        return;
      }
      const btn = e.target.closest('button[data-mcraft]');
      if (!btn || btn.disabled) return;
      const res = this.engine.craftEquipment(this.selectedCraftSlot, this.craftTier.id, this.craftTemplateId);
      if (res.ok) {
        const destination = res.placed.action === 'equipped' ? `${res.placed.heroName}已穿戴` : '已放入背包';
        this._showToast(`打造成功 · ${res.item.name} · ${destination}`);
      } else this._showToast(res.reason, true);
    });
    document.getElementById('smith-gems').addEventListener('click', e => {
      const btn = e.target.closest('button');
      if (!btn || btn.disabled) return;
      const { group, gemPage, target, inspect, drill, hole, eject, socket } = btn.dataset;
      let res;
      if (group) {
        this.gemGroup = group;
        this.gemPage = 0;
        this.gemTargetId = null;
      } else if (gemPage) {
        this.gemPage += Number(gemPage);
        this.gemTargetId = null;
      } else if (target) this.gemTargetId = target;
      else if (inspect) this.selectedGemId = inspect;
      else if (drill) res = this.engine.drillItem(drill);
      else if (eject !== undefined) res = this.engine.unsocketGem(this.gemTargetId, Number(eject));
      else if (socket || hole !== undefined) {
        res = this.engine.socketGem(this.gemTargetId, this.selectedGemId, hole === undefined ? null : Number(hole));
      }
      if (res) {
        const msg = drill ? '钻孔成功' : eject !== undefined ? '已卸下并返还' : '镶嵌成功';
        this._showToast(res.ok ? msg + (res.gem?.name || '') : res.reason, !res.ok);
      }
      this._renderForgeTab(this.engine.getSnapshot());
    });

    // 工坊 v7.1：同部位装备融合
    const fusionPanel = document.getElementById('m-fusion-panel');
    fusionPanel.addEventListener('change', (e) => {
      const selBase = e.target.closest('select[data-mfuse-base]');
      if (selBase) {
        this.fusionBaseId = selBase.value || null;
        this.fusionFeedId = null;
        this.fusionPicks.clear();
        this.render(this.engine.getSnapshot(), true);
        return;
      }
      const selFeed = e.target.closest('select[data-mfuse-feed]');
      if (selFeed) {
        this.fusionFeedId = selFeed.value || null;
        this.fusionPicks.clear();
        this.render(this.engine.getSnapshot(), true);
        return;
      }
      const cb = e.target.closest('input[data-mfuse-affix]');
      if (cb) {
        const idx = Number(cb.dataset.mfuseAffix);
        if (cb.checked) {
          if (this.fusionPicks.size >= 4) {
            cb.checked = false;
            this._showToast('最多选择 4 条保留副词条', true);
            return;
          }
          this.fusionPicks.add(idx);
        } else {
          this.fusionPicks.delete(idx);
        }
        const cntEl = fusionPanel.querySelector('[data-mfuse-pick-cnt]');
        if (cntEl) cntEl.textContent = `${this.fusionPicks.size}/4`;
      }
    });
    fusionPanel.addEventListener('click', (e) => {
      const exec = e.target.closest('button[data-mfuse-exec]');
      if (!exec || exec.disabled) return;
      const res = this.engine.fuseItems(this.fusionBaseId, this.fusionFeedId, [...this.fusionPicks]);
      this.fusionPicks.clear();
      if (res.ok) {
        this.fusionBaseId = null;
        this.fusionFeedId = null;
        this._showToast(`🔗 融合成功！获得 [${res.item.name}]`);
      } else {
        this.fusionFeedId = null;
        this._showToast(res.reason || '融合失败', true);
      }
      this.render(this.engine.getSnapshot(), true);
    });

    // ---- 异界迷宫页事件 (v7.8) ----
    document.getElementById('m-tower-hero-card').addEventListener('click', (e) => {
      if (e.target.closest('button[data-mtower-enter]')) {
        const res = this.engine.enterTower();
        if (res.ok) {
          this._showToast(`🧭 已进入异界迷宫第 ${res.floor} 层！点击高亮格子推进`);
        } else {
          this._showToast(res.reason || '无法进入异界迷宫', true);
        }
        return;
      }
      if (e.target.closest('button[data-mtower-advance]')) {
        const res = this.engine.advanceTowerFloor();
        if (res.ok) this._showToast(`🚪 进入异界迷宫第 ${res.floor} 层（诅咒 ×${res.curses}）！`);
        else this._showToast(res.reason || '尚未满足跨层条件', true);
        return;
      }
      if (e.target.closest('button[data-mtower-battle]')) {
        this._switchTab('battle');
        return;
      }
      if (e.target.closest('button[data-mtower-exit]')) {
        const res = this.engine.exitTower();
        if (res.ok) this._showToast('🚪 已退出异界迷宫，临时佣兵已遣返，返回主线');
      }
    });
    document.getElementById('m-tower-pending').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-mrelic-pick]');
      if (!btn) return;
      const rid = btn.dataset.mrelicPick;
      const res = this.engine.chooseTowerRelic(rid);
      if (res.ok) this._showToast(`✨ 已选择圣遗物【${RELICS[rid]?.name || rid}】！`);
      else this._showToast(res.reason || '选择失败', true);
    });
    document.getElementById('m-tower-wagon').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-mwagon-pick]');
      if (!btn) return;
      const idx = Number(btn.dataset.mwagonPick);
      const res = this.engine.chooseTowerWagon(idx);
      if (res.ok) {
        if (res.skipped) this._showToast('已跳过灵魂马车');
        else this._showToast(`🛒 招募临时佣兵【${res.hero.name}】加入迷宫队伍！`);
      } else {
        this._showToast(res.reason || '招募失败', true);
      }
    });
    document.getElementById('m-tower-board-card').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-mlab-node]');
      if (!btn || btn.disabled) return;
      const res = this.engine.selectTowerNode(btn.dataset.mlabNode);
      if (!res.ok) {
        this._showToast(res.reason || '无法前往该格', true);
        return;
      }
      if (res.kind === 'combat') {
        this._showToast(res.summary);
        this._switchTab('battle');
      } else if (res.summary) {
        this._showToast(res.summary);
      }
    });

    // ---- 集市页事件 ----
    document.getElementById('m-shop-buy-list').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-mbuy]');
      if (!btn) return;
      const res = this.engine.buyShopGood(btn.dataset.mbuy);
      this._showToast(res.ok ? `购买成功：${res.rewardDesc}` : res.reason, !res.ok);
    });
    document.getElementById('m-shop-exchange-list').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-mex]');
      if (!btn) return;
      const res = this.engine.exchangeShop(btn.dataset.mex, Number(btn.dataset.times || 1));
      this._showToast(res.ok ? `置换成功：${res.extraInfo}` : res.reason, !res.ok);
    });
    document.getElementById('m-shop-sell-list').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-msell]');
      if (!btn) return;
      const qty = btn.dataset.qty === 'all' ? 'all' : Number(btn.dataset.qty || 1);
      const res = this.engine.sellMaterial(btn.dataset.msell, qty);
      if (res.ok) this._showToast(`出售 ${MATERIALS[btn.dataset.msell].name}×${res.count}，+${formatNum(res.totalGold)} 金币`);
      else this._showToast(res.reason, true);
    });
  }

  _subscribeEvents() {
    const { bus } = this.engine;
    bus.on(Events.STATE_CHANGED, (snap) => {
      this._latestSnapshot = snap;
      if (this._renderPending) return;
      this._renderPending = true;
      requestAnimationFrame(() => {
        this._renderPending = false;
        this.render(this._latestSnapshot, false);
      });
    });

    bus.on(Events.SKILL_UPGRADED, () => {
      delete this._sigs.mLoadout;
      delete this._sigs.mHeroShowcase;
      if (this.activeTab === 'heroes') this.render(this.engine.getSnapshot(), false);
    });
    bus.on(Events.TALENT_UPDATED, () => {
      delete this._sigs.mSkillTree;
      delete this._sigs.mHeroShowcase;
      delete this._sigs.mVisualStats;
      delete this._sigs.mLoadout;
      if (this.activeTab === 'heroes') this.render(this.engine.getSnapshot(), false);
    });
    bus.on(Events.COMBAT_SPAWN, (e) => {
      const label = e.isBoss ? `★ 精英首领战 · ${e.squadName || ''}` : `⚔️ 新波次：${e.squadName || '敌方小队'}`;
      this._pushRoundEvent(label, e.isBoss ? 'warn' : '');
      const opening = !this.engine.combat.towerStage && this.engine.combat.campaign?.phase === 'battle'
        && !this.engine.state.stage.stageWaves;
      this._holdUntil = 0;
      this._triggerRoundBanner(1, e.isBoss ? '★ 精英首领来袭' : e.squadInfo?.name || '新波次来袭',
        Boolean(e.isBoss), opening ? getStageConfig(e.stage) : null);
      if (this.activeTab === 'battle') {
        this.sound?.roundTick(Boolean(e.isBoss));
        if (e.isBoss) this.shaker?.addTrauma(FEEL_CONSTANTS.TRAUMA_MEDIUM);
      }
    });
    bus.on(Events.COMBAT_TURN, (e) => {
      if (this.activeTab === 'battle' && !this.engine.combat.towerStage && this.engine.combat.campaign) {
        const speed = this.engine.battleSpeed || 1;
        const skill = this.vfxEnabled && (e.actionType === 'skill' || e.skillId);
        this._holdUntil = performance.now() + (skill ? 650 : 170) / Math.sqrt(speed);
      }
      this._recordRoundActor(e);
      this._playTurnVfx(e);
    });
    bus.on(Events.COMBAT_KILL, (e) => {
      this._pushRoundEvent(`💀 击败 ${e.enemyName}：经验池+${formatNum(e.expGain)} 金币+${formatNum(e.goldGain)}`, 'good');
      if (this.activeTab === 'battle') {
        this._bumpKillStreak();
        this.sound?.kill(this._killStreak);
        if (this.vfxEnabled) {
          const spd = this.engine.battleSpeed || 1;
          this.shaker?.addTrauma(e.isBoss ? FEEL_CONSTANTS.TRAUMA_BOSS : FEEL_CONSTANTS.TRAUMA_MEDIUM);
          this._triggerImpactFlash('kill');
          this.hitStop?.trigger(
            e.isBoss ? FEEL_CONSTANTS.HIT_STOP_BOSS_MS : FEEL_CONSTANTS.HIT_STOP_KILL_MS,
            spd,
            (f) => this.pixelVfx?.setFrozen(f)
          );
          triggerHaptic(this.juice, FEEL_CONSTANTS.HAPTIC_KILL_MS);
          // 在阵亡敌人角色立绘中心播放像素碎裂/掉落特效
          const deadCard = e.enemyUid ? document.querySelector(`[data-menemy-uid="${e.enemyUid}"]`) : null;
          if (deadCard && this.pixelVfx && !this.activeBattleOverlay) {
            const anchorEl = deadCard.querySelector('.unit-avatar-stage') || deadCard;
            const r = anchorEl.getBoundingClientRect();
            const pt = this.pixelVfx.domPointToFrame(r.left + r.width * 0.5, r.top + r.height * 0.5);
            if (pt) {
              this.pixelVfx.spawnAt(
                { fx: e.isBoss ? 'spawn/shatter-death' : 'spawn/coin-drop', pal: e.isBoss ? 'fire' : 'gold' },
                pt.x,
                pt.y,
                { speedMul: spd >= 5 ? 1.8 : 1.1 }
              );
            }
          }
        }
      }
    });
    bus.on(Events.LOOT_DROPPED, ({ item, action, equippedTo }) => {
      const dst = action === 'equipped' ? `装→${equippedTo}` : action === 'salvaged' ? '分解' : action === 'overflow' ? '待处理' : '入包';
      this._pushRoundEvent(`🎁 掉落 [${item.name}] (${dst})`, 'warn');
      this.sound?.loot(item.rarity);
      if (item.rarity === 'legendary' || item.rarity === 'epic') {
        const prefix = item.rarity === 'legendary' ? '👑 传说掉落' : '✨ 史诗掉落';
        this._showToast(`${prefix}：[${item.name}] (${dst})`, item.rarity);
        if (this.activeTab === 'battle' && this.vfxEnabled && this.pixelVfx && !this.activeBattleOverlay) {
          this.pixelVfx.spawnAt(
            { fx: 'pickups/loot-beam', pal: item.rarity === 'legendary' ? 'gold' : 'arcane' },
            this.pixelVfx.w * 0.5,
            this.pixelVfx.h * 0.42,
            { speedMul: 1.0 }
          );
        }
      }
    });
    bus.on(Events.INVENTORY_FULL, ({ item, capacity, overflow }) => {
      this._showToast(`装备仓库已满（${capacity}）：[${item.name}] 进入待处理区（${overflow} 件）`, true);
      this._pushRoundEvent(`📦 仓库已满：${item.name} 待处理 ×${overflow}`, 'warn');
    });

    bus.on(Events.HERO_LEVEL_UP, ({ heroId, heroName, level, levelsGained }) => {
      this._pushRoundEvent(`⬆️ ${heroName} 升至 Lv.${level} (+${levelsGained})`, 'good');
      this.sound?.levelUp();
      if (this.activeTab === 'battle' && this.vfxEnabled && this.pixelVfx && !this.activeBattleOverlay && heroId) {
        const card = document.querySelector(`[data-mbcard="${heroId}"]`);
        if (card) {
          const r = card.getBoundingClientRect();
          const pt = this.pixelVfx.domPointToFrame(r.left + r.width * 0.5, r.top + r.height * 0.5);
          if (pt) this.pixelVfx.spawnAt({ fx: 'ui/level-up', pal: 'gold' }, pt.x, pt.y, { speedMul: 1.0 });
        }
      }
    });
    bus.on(Events.COMBAT_PARTY_WIPE, ({ reason, killer }) => {
      this._pushRoundEvent(
        reason === 'timeout' ? `⏳ 超过最大回合数，挑战失败` : `☠️ 全队不敌【${killer}】，重整旗鼓`,
        'danger'
      );
    });
    if (Events.STAGE_SWEPT) {
      bus.on(Events.STAGE_SWEPT, (e) => {
        this._pushRoundEvent(
          `⚡ 扫荡 ${parseStageIndex(e.stage).code}：+${formatNum(e.goldGain, 0)}金 +${formatNum(e.expGain, 0)}经`,
          'good'
        );
      });
    }
    if (Events.TOWER_FLOOR_CLEARED) {
      bus.on(Events.TOWER_FLOOR_CLEARED, (e) => {
        const msg = `🧭 迷宫第${e.floor}层【${e.nodeName || '守卫'}】胜利！获碎片+${e.shards || 0}${e.artifact ? ` · 永久神器【${e.artifact.name}】` : ''}`;
        this._pushRoundEvent(msg, 'warn');
        if (this.activeTab === 'battle') {
          this._showToast('✨ 节点胜利！点顶部「返回迷宫」选圣遗物并推进下一格');
        }
      });
    }
    if (Events.TOWER_NODE_ENTERED) {
      bus.on(Events.TOWER_NODE_ENTERED, (e) => {
        if (e.summary) this._pushRoundEvent(e.summary, '');
      });
    }
    if (Events.TOWER_WAGON_CHOSEN) {
      bus.on(Events.TOWER_WAGON_CHOSEN, (e) => {
        if (e.hero) this._pushRoundEvent(`🛒 灵魂马车招募临时佣兵【${e.hero.name}】Lv.${e.hero.level}`, 'good');
      });
    }
    if (Events.GACHA_PULLED) {
      bus.on(Events.GACHA_PULLED, (e) => {
        this._pushRoundEvent(`🎴 碎片招募新勇者【${e.hero?.name || '勇者'}】`, 'warn');
      });
    }
  }

  _getCurrentRoundBucket(roundOverride = null) {
    const state = this.engine.state;
    const combat = this.engine.combat;
    const inTower = Boolean(state.tower?.active);
    const stageLabel = inTower
      ? `🧭 迷宫 ${state.tower.floor || 1}层`
      : parseStageIndex(state.stage.current).code;
    const wave = inTower ? state.tower.nodesCleared || 0 : state.stage.stageWaves || 0;
    const round = roundOverride ?? combat.round ?? 1;
    const key = `${stageLabel}:W${wave}:R${round}`;
    if (this.roundLogs[0] && this.roundLogs[0].key === key) {
      return this.roundLogs[0];
    }
    const bucket = {
      key,
      round,
      stageLabel,
      isBoss: Boolean(combat.isBossEncounter),
      time: formatDuration(state.meta.playTimeSeconds),
      actors: [],
      events: [],
    };
    this.roundLogs.unshift(bucket);
    if (this.roundLogs.length > this.maxRounds) this.roundLogs.pop();
    return bucket;
  }

  _recordRoundActor(e) {
    const bucket = this._getCurrentRoundBucket(e.round);
    bucket.actors.push({
      side: e.side || 'hero',
      actorName: e.actorName || '未知',
      actionType: e.actionType || 'basic',
      skillName: e.skillName || null,
      isAuto: e.isAuto,
      actions: Array.isArray(e.actions) ? e.actions : [],
      summary: e.summary || '',
    });
    if (this.activeTab === 'battle') this._renderLogs();
  }

  _pushRoundEvent(text, cls = '') {
    const bucket = this._getCurrentRoundBucket();
    bucket.events.push({ text, cls });
    if (bucket.events.length > 10) bucket.events.shift();
    if (this.activeTab === 'battle') this._renderLogs();
  }

  _formatActorDetailHtml(a) {
    const tagMap = {
      skill: `<span class="log-act-tag skill">技能·${this._escape(a.skillName || '绝技')}</span>`,
      basic: `<span class="log-act-tag">普攻</span>`,
      defend: `<span class="log-act-tag defend">🛡️防御</span>`,
      focus: `<span class="log-act-tag focus">⚡蓄力</span>`,
      item: `<span class="log-act-tag item">🧪道具</span>`,
    };
    const tagHtml = tagMap[a.actionType] || tagMap.basic;
    if (!a.actions || a.actions.length === 0) {
      return `${tagHtml}<span>${this._escape(a.summary.replace(/^\[第\d+回合\]\s*/, ''))}</span>`;
    }
    const parts = a.actions.map((act) => {
      const target = this._escape(act.targetName || '');
      if (act.kind === 'damage') {
        const crit = act.isCrit ? ' <span class="log-num-crit">💥暴击</span>' : '';
        const abs = act.absorbed > 0 ? ` <span class="log-num-shield">(盾吸${formatNum(act.absorbed)})</span>` : '';
        return `→ ${target} <span class="log-num-dmg">-${formatNum(act.amount)}</span>${crit}${abs}`;
      }
      if (act.kind === 'heal') {
        return `→ ${target} <span class="log-num-heal">+${formatNum(act.amount)} 治疗</span>`;
      }
      if (act.kind === 'buff' && act.note) return `→ ${target} <span class="log-num-shield">${this._escape(act.note)}</span>`;
      if (act.kind === 'shield') {
        return `→ ${target} <span class="log-num-shield">+${formatNum(act.amount)} 护盾</span>`;
      }
      if (act.kind === 'defend') {
        return `<span class="log-num-shield">护盾+${formatNum(act.amount)} · 减伤40% · CD-1</span>`;
      }
      if (act.kind === 'focus') {
        return `<span class="log-num-crit">下击+45%伤/+20%暴${act.amount > 0 ? ` · 回血+${formatNum(act.amount)}` : ''} · CD-1</span>`;
      }
      if (act.kind === 'item') {
        return `<span class="log-num-heal">使用【${target}】</span>`;
      }
      return '';
    });
    return `${tagHtml}<span>${parts.filter(Boolean).join('；')}</span>`;
  }

  _renderLogs() {
    const totalRounds = this.roundLogs.length;
    const totalTurns = this.roundLogs.reduce((s, r) => s + r.actors.length, 0);
    const badge = document.getElementById('m-fab-log-badge');
    if (badge) badge.textContent = totalRounds > 0 ? `${totalRounds}回` : '0';
    document.getElementById('m-acc-log-meta').textContent = `${totalRounds} 回合 · ${totalTurns} 行动`;
    if (this.activeBattleOverlay !== 'log') return;

    const box = document.getElementById('m-combat-log');
    if (totalRounds === 0) {
      box.innerHTML = '<div class="empty-hint">暂无战斗记录，进入回合后将按回合分组展示每个人做了什么</div>';
      return;
    }
    box.innerHTML = this.roundLogs
      .map((r, idx) => {
        const actorsHtml =
          r.actors.length === 0
            ? '<div class="log-event-row">等待角色出手...</div>'
            : r.actors
                .map(
                  (a) => `<div class="log-actor-row ${a.side}">
                    <span class="log-actor-name">${a.side === 'enemy' ? '👹' : '⚔️'} ${this._escape(a.actorName)}</span>
                    <div class="log-actor-detail">${this._formatActorDetailHtml(a)}</div>
                  </div>`
                )
                .join('');
        const eventsHtml = r.events
          .map((ev) => `<div class="log-event-row ${ev.cls}">${this._escape(ev.text)}</div>`)
          .join('');
        return `<div class="log-round-card ${idx === 0 ? 'latest' : ''}">
          <div class="log-round-head">
            <span>${r.isBoss ? '★ ' : '⚔️ '}第 ${r.round} 回合 · ${this._escape(r.stageLabel)}</span>
            <span class="lr-meta mono">${r.actors.length}行动 · ${r.time}</span>
          </div>
          <div class="log-round-body">${actorsHtml}${eventsHtml}</div>
        </div>`;
      })
      .join('');
  }

  _pulseCardClass(el, cls, durationMs = 340) {
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
    setTimeout(() => el.classList.remove(cls), durationMs);
  }

  _triggerImpactFlash(kind = 'crit') {
    if (!this.flashLimiter?.tryAcquire()) return;
    const el = document.getElementById('m-impact-flash');
    if (!el) return;
    el.classList.remove('flash-crit', 'flash-kill');
    void el.offsetWidth;
    el.classList.add(kind === 'kill' ? 'flash-kill' : 'flash-crit');
  }

  _bumpKillStreak() {
    this._killStreak += 1;
    if (this._killStreakTimer) clearTimeout(this._killStreakTimer);
    this._killStreakTimer = setTimeout(() => {
      this._killStreak = 0;
      const pill = document.getElementById('m-combo-pill');
      if (pill) pill.classList.add('hidden');
    }, FEEL_CONSTANTS.STREAK_RESET_MS);
    const pill = document.getElementById('m-combo-pill');
    if (pill && this._killStreak >= 2) {
      pill.textContent = `🔥 ${this._killStreak}连破`;
      pill.classList.remove('hidden', 'pop');
      void pill.offsetWidth;
      pill.classList.add('pop');
    }
  }

  _triggerRoundBanner(roundNum, subtitle = '', isBoss = false, opening = null) {
    if (!this.vfxEnabled || this.activeTab !== 'battle') return;
    const roundPill = document.getElementById('m-turn-round');
    const clashBar = document.getElementById('m-clash-divider');
    this._pulseCardClass(roundPill, 'bump', 500);
    this._pulseCardClass(clashBar, 'pulse', 580);
    if (roundNum > 1) this.sound?.roundTick(isBoss);

    if (this.activeBattleOverlay) return;
    const banner = document.getElementById('m-round-banner');
    if (!banner) return;
    const spd = this.engine.battleSpeed || 1;
    const durMs = opening ? 1450 : spd >= 10 ? 400 : spd >= 5 ? 540 : 820;
    if (!this.engine.combat.towerStage && this.engine.combat.campaign?.phase === 'battle') {
      this._holdUntil = Math.max(performance.now(), this._holdUntil) + durMs;
    }
    banner.classList.toggle('stage-opening', Boolean(opening));
    banner.style.setProperty('--rb-dur', `${durMs}ms`);
    banner.innerHTML = `
      <div class="rb-beam"></div>
      <div class="rb-core">
        <span class="rb-eyebrow mono">${opening ? '◆　'+opening.code+'　·　'+opening.zoneName+'　◆' : '— ROUND '+roundNum+' —'}</span>
        <span class="rb-title">${opening ? (isBoss ? '精英决战' : '挑战开始') : '第 '+roundNum+' 回合'}</span>
        ${subtitle ? `<span class="rb-sub">${this._escape(subtitle)}</span>` : ''}
      </div>`;
    banner.classList.remove('hidden', 'play', 'boss');
    if (isBoss) banner.classList.add('boss');
    void banner.offsetWidth;
    banner.classList.add('play');
    if (this._bannerHideTimer) clearTimeout(this._bannerHideTimer);
    this._bannerHideTimer = setTimeout(() => {
      banner.classList.remove('play');
      banner.classList.add('hidden');
    }, durMs + 30);
  }

  _spawnFloatingText(targetEl, text, cls = 'dmg', offsetIdx = 0) {
    const layer = document.getElementById('m-vfx-layer');
    if (!layer || !targetEl) return;
    const layerRect = layer.getBoundingClientRect();
    const rect = targetEl.getBoundingClientRect();
    if (layerRect.width <= 0 || rect.width <= 0) return;
    const jitterX = (Math.random() - 0.5) * 24;
    const x = rect.left - layerRect.left + rect.width * 0.5 + jitterX;
    const y = rect.top - layerRect.top + rect.height * 0.38 - offsetIdx * 12;
    const span = document.createElement('span');
    span.className = `vfx-float ${cls}`;
    span.textContent = text;
    span.style.left = `${x}px`;
    span.style.top = `${y}px`;
    layer.appendChild(span);
    const remove = () => span.remove();
    span.addEventListener('animationend', remove, { once: true });
    setTimeout(remove, 760);
  }

  _playTurnVfx(e) {
    if (!this.vfxEnabled || this.activeTab !== 'battle') return;
    const now = performance.now();
    const minGap = (this.engine.battleSpeed || 1) >= 3 ? 55 : 35;
    if (now - this._lastVfxTime < minGap) return;
    this._lastVfxTime = now;

    const findCard = (side, id) =>
      side === 'hero'
        ? document.querySelector(`[data-mbcard="${id}"]`)
        : document.querySelector(`[data-menemy-uid="${id}"]`);

    const actorCard = findCard(e.side, e.actorId);
    if (actorCard) {
      this._pulseCardClass(actorCard, e.side === 'hero' ? 'vfx-lunge-up' : 'vfx-lunge-down', 300);
    }

    // 播放 PixelFX 像素帧特效（精准对齐角色立绘正中而非底部血条名牌）
    if (this.pixelVfx && !this.activeBattleOverlay) {
      const impactDelay = this.pixelVfx.playTurn(
        e,
        (side, id) => {
          if(side==='cell')return document.querySelector('.tactic-cell[data-cell="'+id+'"]')?.getBoundingClientRect();
          const card = findCard(side, id);
          if (!card) return null;
          const avatarEl = card.querySelector('.unit-avatar-stage') || card;
          return avatarEl.getBoundingClientRect();
        },
        this.engine.battleSpeed || 1
      );
      if (impactDelay > 0) {
        const encounter = this.engine.combat.enemies;
        const campaign = this.engine.combat.campaign;
        setTimeout(() => {
          if (this.activeTab === 'battle' && this.vfxEnabled && encounter === this.engine.combat.enemies &&
              (campaign === this.engine.combat.campaign || this.engine.combat.campaign?.phase === 'result')) {
            this._playImpactFeedback(e, findCard, actorCard);
          }
        }, impactDelay);
        return;
      }
    }
    this._playImpactFeedback(e, findCard, actorCard);
  }

  _playImpactFeedback(e, findCard, actorCard) {
    const actions = Array.isArray(e.actions) ? e.actions : [];
    const spd = this.engine.battleSpeed || 1;
    let hasCrit = false;
    let hasDamage = false;
    let hasHeal = false;
    let hasShield = false;

    actions.slice(0, 6).forEach((act, idx) => {
      const targetCard = findCard(act.targetSide, act.targetId) || actorCard;
      if (!targetCard) return;
      if (act.kind === 'damage') {
        hasDamage = true;
        if (act.isCrit) hasCrit = true;
        if (act.amount > 0) {
          const hitCls = this.juice.allowFlashes()
            ? act.isCrit
              ? 'vfx-hit-crit'
              : 'vfx-hit-flash'
            : 'vfx-hit-shake';
          this._pulseCardClass(targetCard, hitCls, 260);
          const txt = act.isCrit ? `💥-${formatNum(act.amount)}!` : `-${formatNum(act.amount)}`;
          const cls = act.isCrit ? 'crit' : e.side === 'enemy' ? 'enemy-dmg' : 'dmg';
          this._spawnFloatingText(targetCard, txt, cls, idx % 3);
        } else if (act.absorbed > 0) {
          hasShield = true;
          this._pulseCardClass(targetCard, 'vfx-shield-hit', 260);
          this._spawnFloatingText(targetCard, `🛡️盾吸${formatNum(act.absorbed)}`, 'shield', idx % 3);
        }
      } else if (act.kind === 'heal' && act.amount > 0) {
        hasHeal = true;
        this._pulseCardClass(targetCard, 'vfx-heal-glow', 400);
        this._spawnFloatingText(targetCard, act.note === '复活' ? `✨复活+${formatNum(act.amount)}` : `+${formatNum(act.amount)}`, 'heal', idx % 3);
      } else if (act.kind === 'hot') {
        hasHeal = true;
        this._pulseCardClass(targetCard, 'vfx-heal-glow', 380);
        this._spawnFloatingText(targetCard, `🌿再生`, 'heal', idx % 3);
      } else if (act.kind === 'buff') {
        if (['完美格挡','誓约救援'].includes(act.note)) this._spawnFloatingText(targetCard, act.note, 'shield', idx%3);
        this._pulseCardClass(targetCard, 'vfx-buff-glow', 380);
      } else if (act.kind === 'debuff') {
        this._pulseCardClass(targetCard, 'vfx-hit-shake', 260);
      } else if (act.kind === 'shield' && act.amount > 0) {
        hasShield = true;
        this._pulseCardClass(targetCard, 'vfx-shield-glow', 400);
        this._spawnFloatingText(targetCard, `🛡️+${formatNum(act.amount)}`, 'shield', idx % 3);
      } else if (act.kind === 'defend') {
        hasShield = true;
        this._pulseCardClass(targetCard, 'vfx-shield-glow', 400);
        this._spawnFloatingText(targetCard, `🛡️防御`, 'shield', 0);
      } else if (act.kind === 'focus') {
        this._pulseCardClass(targetCard, 'vfx-buff-glow', 400);
        this._spawnFloatingText(targetCard, `⚡蓄力`, 'buff', 0);
      } else if (act.kind === 'item') {
        hasHeal = true;
        this._pulseCardClass(targetCard, 'vfx-heal-glow', 400);
        this._spawnFloatingText(targetCard, `🧪${act.targetName || '道具'}`, 'heal', 0);
      }
    });

    // 音频 + Trauma 震屏 + 暴击顿帧 + 光敏限频边缘闪光
    if (e.actionType === 'skill' || e.actionType === 'ultimate') {
      const spec = getSkillVfxSpec(e.skillId, e.skillName, e.side);
      this.sound?.skillCast(spec.fx);
    }
    if (hasDamage) {
      this.sound?.hit(hasCrit, e.side === 'enemy');
    } else if (hasHeal) {
      this.sound?.heal();
    } else if (hasShield) {
      this.sound?.shield();
    }

    if (hasCrit) {
      this.shaker?.addTrauma(actions.length >= 3 ? FEEL_CONSTANTS.TRAUMA_LARGE : FEEL_CONSTANTS.TRAUMA_MEDIUM);
      this._triggerImpactFlash('crit');
      this.hitStop?.trigger(FEEL_CONSTANTS.HIT_STOP_CRIT_MS, spd, (f) => this.pixelVfx?.setFrozen(f));
      triggerHaptic(this.juice, FEEL_CONSTANTS.HAPTIC_CRIT_MS);
    } else if (hasDamage && actions.length >= 3) {
      this.shaker?.addTrauma(FEEL_CONSTANTS.TRAUMA_SMALL);
    }
  }

  _renderBattleCfgOverlay(snap) {
    const mode = snap.turnState?.battleMode || (snap.state.options?.autoBattle !== false ? 'auto' : 'manual');
    const spd = snap.timeScale || 1;
    document.querySelectorAll('#m-cfg-mode-group .seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.cfgMode === mode);
    });
    const modeDescs = {
      auto: '技能就绪自动最优释放，技能真空期智能普攻或低血防御',
      semi: '技能真空期自动普攻/防御，英雄技能就绪时暂停由你手操',
      manual: '每回合暂停由你自由决策：技能 / 普攻 / 防御 / 蓄力 / 道具',
    };
    const descEl = document.getElementById('m-cfg-mode-desc');
    if (descEl) descEl.textContent = modeDescs[mode] || '';
    document.querySelectorAll('#m-cfg-speed-group .seg-btn').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.cfgSpeed) === spd);
    });
    for (const opt of OPTION_META) {
      const cb = document.querySelector(`#m-cfg-options input[data-mopt="${opt.key}"]`);
      if (cb) cb.checked = Boolean(snap.state.options[opt.key]);
    }
    const vfxCb = document.getElementById('m-cfg-vfx');
    if (vfxCb) vfxCb.checked = Boolean(this.vfxEnabled);
    document.querySelectorAll('#m-cfg-vfx-orient .seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.vfxOrient === this.vfxOrientation);
    });
    const mirrorCb = document.getElementById('m-cfg-vfx-mirror');
    if (mirrorCb) mirrorCb.checked = Boolean(this.vfxMirror);
    const js = this.juice.state;
    const sfxCb = document.getElementById('m-cfg-sfx');
    if (sfxCb) sfxCb.checked = Boolean(js.sfxEnabled);
    const sfxVol = Math.round((Number(js.sfxVolume) || 0) * 100);
    const sfxSlider = document.getElementById('m-cfg-sfx-vol');
    if (sfxSlider) sfxSlider.value = String(sfxVol);
    const sfxVal = document.getElementById('m-cfg-sfx-vol-val');
    if (sfxVal) sfxVal.textContent = `${sfxVol}%`;
    const shakePct = Math.round((Number(js.shakeScale) || 0) * 100);
    const shakeSlider = document.getElementById('m-cfg-shake-scale');
    if (shakeSlider) shakeSlider.value = String(shakePct);
    const shakeVal = document.getElementById('m-cfg-shake-scale-val');
    if (shakeVal) shakeVal.textContent = `${shakePct}%`;
    const hsCb = document.getElementById('m-cfg-hitstop');
    if (hsCb) hsCb.checked = Boolean(js.hitStop);
    const flCb = document.getElementById('m-cfg-flashes');
    if (flCb) flCb.checked = Boolean(js.flashes);
    const rmCb = document.getElementById('m-cfg-reduce-motion');
    if (rmCb) rmCb.checked = Boolean(js.reduceMotion);
    const isPresetBg = Object.prototype.hasOwnProperty.call(BATTLE_THEMES, this.backgroundTheme);
    document.querySelectorAll('#m-cfg-bg-theme .seg-btn').forEach((b) => {
      b.classList.toggle('active', isPresetBg && b.dataset.bgTheme === this.backgroundTheme);
    });
    const bgUrlInput = document.getElementById('m-cfg-bg-url');
    if (bgUrlInput && !isPresetBg && document.activeElement !== bgUrlInput) {
      bgUrlInput.value = this.backgroundTheme;
    }
  }

  _heroHasAlert(hero) {
    const sp = this.engine.party.getStatPointsInfo(hero);
    return sp.available >= 2;
  }

  render(snap, forceRebuild = false) {
    if (forceRebuild) this._sigs = {};

    const { state, stageConfig, activeSlots, partySummary, towerInfo } = snap;
    if (!this.selectedHeroId || !state.roster.some((h) => h.id === this.selectedHeroId)) {
      const firstActive = activeSlots.find((s) => s.hero)?.hero;
      this.selectedHeroId = firstActive ? firstActive.id : state.roster[0]?.id || null;
    }

    // 顶部 HUD 轻量纯文本更新
    const inTower = Boolean(state.tower?.active);
    document.getElementById('m-hud-stage').textContent = inTower
      ? `🧭 迷宫 ${towerInfo?.floor || 1}层`
      : `${stageConfig.code} · ${stageConfig.isMajor ? '★大关' : '小关'}`;
    this.hudAnim.update(document.getElementById('m-hud-dps'), 'dps', partySummary.totalEffectiveDps, (v) => `DPS ${formatNum(v, 1)}`);
    this.hudAnim.update(document.getElementById('m-hud-gold'), 'gold', state.currencies.gold, (v) => formatNum(v, 0));
    this.hudAnim.update(document.getElementById('m-hud-exp'), 'exp', state.currencies.expPool || 0, (v) => formatNum(v, 0));
    document.getElementById('m-hud-stone').textContent = formatNum(state.materials.enhance_stone || 0, 0);
    document.getElementById('m-hud-shards').textContent = formatNum(state.currencies.shards || 0, 0);
    document.getElementById('m-btn-speed').textContent = `${snap.timeScale || 1}x`;

    // 底部导航锁定状态 & 红点提示
    const anyHeroAlert = state.roster.some((h) => this._heroHasAlert(h));
    document.getElementById('m-dot-heroes').classList.toggle('hidden', !anyHeroAlert);
    const towerNeedsAttention =
      (towerInfo?.pendingRelics?.length || 0) > 0 ||
      (towerInfo?.pendingWagon?.length || 0) > 0 ||
      Boolean(towerInfo?.floorCleared) ||
      (inTower && !towerInfo?.inBattle);
    document.getElementById('m-dot-tower').classList.toggle('hidden', !towerNeedsAttention);

    document.querySelectorAll('#m-bottom-nav .bnav-btn[data-unlock-key]').forEach((btn) => {
      const unlocked = isUnlocked(state, btn.dataset.unlockKey);
      btn.classList.toggle('locked', !unlocked);
    });

    if (this.activeTab === 'battle') this._renderBattleTab(snap);
    else if (this.activeTab === 'heroes') this._renderHeroesTab(snap);
    else if (this.activeTab === 'life') this._renderLifeTab(snap);
    else if (this.activeTab === 'forge') this._renderForgeTab(snap);
    else if (this.activeTab === 'shop') this._renderShopTab(snap);
    else if (this.activeTab === 'tower') this._renderTowerTab(snap);

    if (!document.getElementById('m-settings-backdrop').classList.contains('hidden')) {
      this._renderSettingsSheet(snap);
    }
  }

  // ==================== 1. 冒险页（5 层沉浸毛玻璃战斗界面：组件化委托 battleView.js） ====================
  /** 战棋位移/碰撞事件 → 短暂 DOM 反馈（位移本身由 CSS --row/--col 过渡完成） */
  _consumeGridEvents(snap) {
    const events = snap.grid?.events || [];
    if (!events.length) return;
    const fresh = events.filter((e) => (e.seq || 0) > (this._gridSeqSeen || 0));
    if (!fresh.length) return;
    this._gridSeqSeen = Math.max(this._gridSeqSeen || 0, ...fresh.map((e) => e.seq || 0));
    if(this.vfxEnabled&&this.pixelVfx&&!this.activeBattleOverlay){
      for(const ev of fresh.filter(e=>e.kind==='terrain'))for(const q of ev.cells){
        const cell=document.querySelector('.tactic-cell[data-cell="'+q.row+','+q.col+'"]');
        if(!cell)continue;
        const r=cell.getBoundingClientRect();
        const p=this.pixelVfx.domPointToFrame(r.left+r.width/2,r.top+r.height/2);
        if(p)this.pixelVfx.spawnAt({fx:ev.fx},p.x,p.y,{speedMul:1.2});
      }
    }
    const paths=new Map();
    for(const ev of fresh)for(const d of ev.moved||[]){
      const key=d.side+':'+d.id;
      if(!paths.has(key))paths.set(key,[d.from]);
      paths.get(key).push(d.to);
    }
    for(const [key,path] of paths){
      const slot=document.querySelector('[data-unit="'+key+'"]'), last=path.at(-1);
      const board=document.getElementById('m-tactics-cells')?.getBoundingClientRect();
      if(!slot?.animate||!board)continue;
      slot.animate(path.map(q=>({translate:((q.col-last.col)*board.width/5)+'px '+((q.row-last.row)*board.height/6)+'px'})),
        {duration:Math.min(520,path.length*95),easing:'ease-out'});
    }
    for (const ev of fresh) {
      if (!['push', 'pull', 'charge', 'swap','recoil'].includes(ev.kind)) continue;
      const affected = new Set();
      for (const m of ev.moved || []) affected.add(`${m.side}:${m.id}`);
      if (ev.collided) {
        affected.add(`${ev.collided.side}:${ev.collided.id}`);
        if (ev.collided.blocker) affected.add(`${ev.collided.blocker.side}:${ev.collided.blocker.id}`);
      }
      for (const key of affected) {
        const [side, id] = key.split(':');
        const card = document.querySelector(side === 'hero' ? `[data-mbcard="${id}"]` : `[data-menemy-uid="${id}"]`);
        const slot = card?.closest('.tactic-unit-slot');
        if (!slot) continue;
        slot.classList.add('grid-hit');
        if (ev.collided && key === `${ev.collided.side}:${ev.collided.id}`) slot.classList.add('grid-collision');
        setTimeout(() => slot.classList.remove('grid-hit', 'grid-collision'), 500);
      }
      if (ev.collided) {
        const cell = document.querySelector(`.tactic-cell[data-cell="${ev.collided.row},${ev.collided.col}"]`);
        if (cell) {
          cell.classList.add('cell-collision');
          setTimeout(() => cell.classList.remove('cell-collision'), 500);
        }
      }
    }
  }

  _renderBattleTab(snap) {
    // Let the final impact finish before hiding the battle canvas.
    if (snap.campaign?.phase === 'result' && this._routeRef !== snap.campaign) {
      const remaining = this._holdUntil - performance.now();
      if (remaining > 0 || (remaining > -950 && this.vfxEnabled && this.pixelVfx?.active.length)) {
        document.getElementById('m-action-console').inert = true;
        document.getElementById('m-retreat').classList.add('hidden');
        return;
      }
    }
    const { state, stageConfig, activeSlots, enemySquadInfo, isBossEncounter, turnState, towerInfo } = snap;
    document.getElementById('m-app-shell').classList.toggle('in-combat', this._inCombat());
    const inTower = Boolean(state.tower?.active);

    // 底层全屏动态场景背景（支持 grassland / forest / fortress / abyss / auto 或外部图片 URL）
    applyBackgroundTheme(
      document.getElementById('m-battle-scene-bg'),
      this.backgroundTheme,
      stageConfig,
      inTower
    );

    // 层 1：BattleHeader（单行极简进度 + 收益详情 Popover + 右侧控制组）
    renderBattleHeader(
      {
        titleEl: document.getElementById('m-stage-title'),
        stageChipEl: document.getElementById('m-hud-stage'),
        stageSubEl: document.getElementById('m-stage-sub'),
        rateBadgeEl: document.getElementById('m-farm-rate-badge'),
        frontierBtn: document.getElementById('m-btn-frontier'),
        gainDpsEl: document.getElementById('m-gain-dps'),
        autoBtn: document.getElementById('m-btn-autobattle'),
        sweepBtn: document.getElementById('m-btn-sweep'),
      },
      snap,
      { sweepUnlocked: isUnlocked(state, 'sweep') }
    );

    const phase = inTower ? 'tower' : snap.campaign?.phase;
    const choosing = phase === 'map' || phase === 'result';
    const blocked = inTower || phase === 'battle';
    const route = document.getElementById('m-route');
    route.parentElement.classList.toggle('route-mode', choosing);
    route.classList.toggle('hidden', !choosing);
    document.getElementById('m-retreat').classList.toggle('hidden', phase !== 'battle');
    document.getElementById('m-stage-prev').disabled = blocked || state.stage.current <= 1;
    document.getElementById('m-stage-next').disabled = blocked || state.stage.current >= state.stage.maxUnlocked;
    document.getElementById('m-btn-major').disabled = blocked || stageConfig.chapter*4 > state.stage.maxUnlocked;
    const frontier = document.getElementById('m-btn-frontier');
    frontier.disabled ||= blocked;
    frontier.textContent = '前往最高关卡 ' + parseStageIndex(state.stage.maxUnlocked).code;
    document.getElementById('m-btn-sweep').classList.toggle('hidden',phase !== 'map');
    if (choosing) {
      document.getElementById('m-stage-title').textContent = phase === 'map' ? '选关' : '结算';
      if (phase === 'result' && this._routeRef !== snap.campaign) {
        this._closeEnemyDetail();
        this._closeBattleOverlay();
        this._toggleGainPopover(false);
      }
      const key = [phase,state.stage.current,state.stage.maxUnlocked,Math.ceil(snap.sweepCooldown||0), ...activeSlots.map(s=>s.hero?.id)].join('|');
      if (this._routeRef !== snap.campaign || this._routeKey !== key) {
        this._routeRef = snap.campaign;
        this._routeKey = key;
        renderCampaign(route,snap);
      }
    }

    if (choosing) {
      document.getElementById('m-enemy-squad-name').textContent = stageConfig.factionName;
      document.getElementById('m-enemy-buffs').textContent = stageConfig.eliteAffix?.name || '无特殊词缀';
    } else if (enemySquadInfo) {
      document.getElementById('m-enemy-squad-name').textContent =
        `${enemySquadInfo.isElite ? '★ ' : ''}${enemySquadInfo.name}`;
      const buffTxt = [
        ...(enemySquadInfo.eliteAffix ? [enemySquadInfo.eliteAffix.name] : []),
        ...(enemySquadInfo.activeSynergies || []).map((s) => s.name),
      ].join(' · ');
      document.getElementById('m-enemy-buffs').textContent = buffTxt || '无特殊词缀';
    }

    // 异界迷宫进行中浮条
    const towerBannerEl = document.getElementById('m-battle-tower-banner');
    const towerBannerSig = inTower
      ? `1:${towerInfo.floor}:${towerInfo.inBattle ? 1 : 0}:${towerInfo.pendingRelics.length}:${towerInfo.pendingWagon.length}:${towerInfo.floorCleared ? 1 : 0}`
      : '0';
    this._renderIfChanged('mBattleTowerBanner', towerBannerSig, () => {
      towerBannerEl.classList.toggle('hidden', !inTower);
      if (inTower) {
        const ctaLabel =
          towerInfo.pendingRelics.length > 0
            ? '✨ 选圣遗物'
            : towerInfo.pendingWagon.length > 0
              ? '🛒 选马车佣兵'
              : towerInfo.floorCleared
                ? '🚪 去下一层'
                : !towerInfo.inBattle
                  ? '🧭 返回迷宫选格'
                  : '🧭 看棋盘';
        towerBannerEl.innerHTML = `
          <span>🧭 迷宫 <strong>${towerInfo.floor}层</strong> · 遗物 ${towerInfo.relics.length}</span>
          <div class="inline-gap">
            <button class="mini-btn gold-btn" data-mtower-goto="1">${ctaLabel}</button>
            <button class="mini-btn danger" data-mtower-exit="1">退迷宫</button>
          </div>`;
      }
    });

    const battleMode = turnState.battleMode || (state.options?.autoBattle !== false ? 'auto' : 'manual');
    const cfgBadge = document.getElementById('m-fab-cfg-badge');
    if (cfgBadge) {
      cfgBadge.textContent = battleMode === 'auto' ? '全自动' : battleMode === 'semi' ? '半自动' : '全手动';
    }
    const battleFabBadge = document.getElementById('m-battle-fab-badge');
    if (battleFabBadge) {
      const showModeHint = battleMode !== 'auto';
      battleFabBadge.classList.toggle('hidden', !showModeHint);
      if (showModeHint) battleFabBadge.textContent = battleMode === 'semi' ? '半' : '手';
    }
    if (this.activeBattleOverlay === 'battlecfg') {
      this._renderBattleCfgOverlay(snap);
    }

    // 检测回合推进并触发回合切换斩击横幅特效
    const roundKey = `${inTower ? `T${towerInfo.floor}:${towerInfo.nodesCleared}` : `${state.stage.current}:${state.stage.stageWaves || 0}`}:R${turnState.round}`;
    if (!choosing && this._lastBannerKey && this._lastBannerKey !== roundKey && turnState.round > 1) {
      const sub = isBossEncounter
        ? `★ 剩余 ${Math.max(0, (turnState.bossMaxRounds || 0) - turnState.round + 1)} 回合`
        : `${inTower ? `迷宫 ${towerInfo.floor}层` : stageConfig.code} · 回合推进`;
      this._triggerRoundBanner(turnState.round, sub, isBossEncounter);
    }
    this._lastBannerKey = roundKey;

    const deployed = activeSlots.filter((s) => s.hero);
    const squadCountEl = document.getElementById('m-party-squad-name');
    if (squadCountEl) squadCountEl.textContent = `${deployed.length}/${MAX_PARTY_DEPLOY}`;

    // 4×5 轻战棋：回合/行动者变化时清除未释放的技能瞄准
    const activeActor = turnState.activeTurnActor;
    const tacticsTurnKey = `${turnState.round}:${turnState.turnCount}:${activeActor?.side || ''}:${activeActor?.id || ''}`;
    if (this._pendingTurnKey !== tacticsTurnKey) {
      this._pendingTurnKey = tacticsTurnKey;
      this._pendingSkillId = null;
      this._hoverTargetUid = null;
      this._dragCastSkillId = null;
      this._dragHeroActive = false;
      this._dragMoveCell = null;
      this._pressedCell = null;
      this._clearTacticAlert();
    }
    if (this._pendingSkillId && (!turnState.awaitingPlayerAction || activeActor?.side !== 'hero')) {
      this._pendingSkillId = null;
      this._hoverTargetUid = null;
    }
    if (this._rangeHintSkillId && (!turnState.awaitingPlayerAction || activeActor?.side !== 'hero')) {
      this._rangeHintSkillId = null;
    }
    const pendingSkill = this._pendingSkillId ? SKILLS_MAP[this._pendingSkillId] : null;
    const tacticsPreview = pendingSkill
      ? this.engine.getSkillPreview(this._pendingSkillId, pendingSkill.field?this._fieldAim:this._hoverTargetUid || null)
      : null;
    const showTargetPreview = Boolean(
      pendingSkill &&
      tacticsPreview &&
      (pendingSkill.field || this._hoverTargetUid || pendingSkill.targetType === 'all_enemies')
    );
    const rangePreview = !this._pendingSkillId && this._rangeHintSkillId && turnState.awaitingPlayerAction
      ? this.engine.getSkillPreview(this._rangeHintSkillId)
      : null;

    // 层 2A：V1 1:1 正方形 4×5 轻战棋战场（格人合一 + C3 混合双轨预览）
    renderTacticsArena(
      {
        enemyGrid: document.getElementById('m-enemy-grid'),
        partyGrid: document.getElementById('m-party-grid'),
        cells: document.getElementById('m-tactics-cells'),
        hintEl: document.getElementById('m-tactics-hint'),
        undoBtn: document.getElementById('m-btn-undo-move'),
      },
      snap,
      {
        renderIfChanged: (k, s, fn) => this._renderIfChanged(k, s, fn),
        pendingSkillId: this._pendingSkillId,
        pendingSkillName: pendingSkill?.name || '',
        fieldHint:pendingSkill?.field?({gd_w4:'依次点选空位（最多三格）',gd_w1:'选空位后可指定射击目标',gd_h2:'选锁定目标后可指定相邻空位',td_t3:'点选中心并切换行列'}[pendingSkill.id]||'点格预览，确认释放'):'',
        preview: tacticsPreview,
        showTargetPreview,
        isDraggingSkill: Boolean(this._dragCastSkillId),
        dragMoveCell: this._dragMoveCell,
        pressedCell: this._pressedCell,
        rangePreview,
        tacticAlert: this._tacticAlert,
      }
    );
    const fieldBar=document.getElementById('field-actions');
    const btn=(id,label)=>'<button data-field="'+id+'">'+label+'</button>';
    const controls=snap.grid?.followUp?btn('pass','结束回合'):pendingSkill?.field?
      ((pendingSkill.id==='td_t3'?btn('axis',this._fieldAxis==='column'?'整列':'整行'):'')+
       (this._fieldAim?btn('reset','重选')+btn('cast','释放'+(this._fieldAim.points?.length||'')) :'')):'';
    if(fieldBar&&fieldBar.innerHTML!==controls)fieldBar.innerHTML=controls;
    this._consumeGridEvents(snap);

    // 层 2B：TurnOrderBar（右侧边缘悬浮紧凑头像行动条）
    renderTurnOrderBar(
      {
        roundEl: document.getElementById('m-turn-round'),
        listEl: document.getElementById('m-turn-order'),
      },
      snap
    );

    // 层 3：BattleLogTicker（无边框半透明渐变居中战报字幕条）
    renderBattleLogTicker(document.getElementById('m-last-action'), turnState.lastActionSummary, turnState.round);

    // 层 4：ActionConsole + SkillButton（底部磨砂玻璃双栏操作台 + 4 态技能按钮）
    document.getElementById('m-action-console').inert = Boolean(this.engine.combat.presentationPaused());
    const consoleState = renderActionConsole(
      {
        consoleEl: document.getElementById('m-action-console'),
        commandDock: document.getElementById('m-command-dock'),
        skillBar: document.getElementById('m-battle-skill-bar'),
      },
      snap,
      {
        renderIfChanged: (k, s, fn) => this._renderIfChanged(k, s, fn),
        lastHeroId: this._lastBattleHeroId,
        pendingSkillId: this._pendingSkillId,
      }
    );
    renderLinks(this,consoleState);
    if (consoleState?.activeHeroSlot) {
      this._lastBattleHeroId = consoleState.activeHeroSlot.hero.id;
    }

    // 浮层 3：章节进度 (3+1) + 右下角悬浮角标
    const maxCode = parseStageIndex(state.stage.maxUnlocked).code;
    document.getElementById('m-acc-chapter-meta').textContent = `最高 ${maxCode}`;
    const chapBadge = document.getElementById('m-fab-chap-badge');
    if (chapBadge) chapBadge.textContent = maxCode;
    const chapSig = `${state.stage.current}|${state.stage.maxUnlocked}|${phase}`;
    this._renderIfChanged('mChapter', chapSig, () => {
      document.getElementById('m-chapter-faction').textContent = stageConfig.factionName;
      const baseStage = (stageConfig.chapter - 1) * 4 + 1;
      const captain = getStageConfig(baseStage + 3).eliteSquad.members.find(m => m.isCaptain);
      document.getElementById('m-chapter-stepper').innerHTML = `<div class="m-chapter-grid">${[1, 2, 3, 4]
        .map((sub) => {
          const sIdx = baseStage + sub - 1;
          const isMaj = sub === 4;
          const cur = sIdx === state.stage.current;
          const unl = sIdx <= state.stage.maxUnlocked;
          return `<button class="m-chap-node ${isMaj ? 'major' : ''} ${cur ? 'current' : ''}" data-mjump="${sIdx}" ${unl && !blocked ? '' : 'disabled'}>
            <span>${isMaj ? `★${stageConfig.chapter}-4` : `${stageConfig.chapter}-${sub}`}</span>
            <small>${isMaj ? captain.name : (unl ? '钱/经' : '锁定')}</small>
          </button>`;
        })
        .join('')}</div>`;
    });

    // 浮层 2：可视化战损占比图（打开时实时刷新）
    if (this.activeBattleOverlay === 'meters') {
      this._renderMetersChart(snap);
    }

    // 浮层 3 下半区：玩法解锁路线 (v7)
    const unlockSig = String(state.stage.maxUnlocked);
    this._renderIfChanged('mUnlocks', unlockSig, () => {
      const infos = UNLOCK_LIST.map((u) => getUnlockInfo(state, u.id));
      const doneCnt = infos.filter((u) => u.unlocked).length;
      document.getElementById('m-acc-unlocks-meta').textContent = `${doneCnt}/${infos.length} 已开放`;
      document.getElementById('m-unlocks-list').innerHTML = infos
        .map((u) => {
          const st = parseStageIndex(u.stage);
          return `<div class="unlock-chip ${u.unlocked ? 'done' : ''}">
            <div class="turn-strip-top">
              <strong>${u.icon} ${u.name}</strong>
              <span class="m-acc-meta mono">${u.unlocked ? '✓' : st.code}</span>
            </div>
            <div class="m-row-desc">${u.desc}</div>
          </div>`;
        })
        .join('');
    });
  }

  _renderMetersChart(snap) {
    const deployed = snap.activeSlots.filter((s) => s.hero);
    const key = this.meterMode;
    const total = deployed.reduce((s, m) => s + (m.meter?.[key] || 0), 0);
    const maxVal = Math.max(1, ...deployed.map((m) => m.meter?.[key] || 0));

    document.getElementById('m-meters-chart').innerHTML = deployed
      .map((m) => {
        const val = m.meter?.[key] || 0;
        const share = total > 0 ? Math.round((val / total) * 100) : 0;
        const widthPct = Math.max(2, Math.round((val / maxVal) * 100));
        const cls = CLASSES[m.hero.classId] || CHARACTERS.shield_knight;
        return `<div class="meter-bar-row">
          <div class="meter-bar-head">
            <span><strong>${this._escape(m.hero.name)}</strong> <span class="hint-txt">(${cls.name})</span></span>
            <span class="mono">${formatNum(val, 0)} (${share}%)</span>
          </div>
          <div class="meter-bar-track"><div class="meter-bar-fill ${key}" style="width:${widthPct}%"></div></div>
        </div>`;
      })
      .join('');
  }

  // ==================== 2. 英雄页（12 固定角色单屏养成体系） ====================
  _renderHeroesTab(snap) {
    const { state, activeSlots, heroStatsMap, partySummary } = snap;
    const catalog = snap.characterCatalog || this.engine.getCharacterCatalog();

    // 2.1 横向角色卡片栏
    const carouselSig = [
      this.selectedHeroId,
      state.party.slots.join(','),
      state.roster
        .map((h) => `${h.id}:${h.characterId || h.classId}:${h.level}:${this._heroHasAlert(h) ? 1 : 0}`)
        .join('|'),
    ].join('#');

    this._renderIfChanged('mHeroCarousel', carouselSig, () => {
      document.getElementById('m-hero-carousel').innerHTML = state.roster
        .map((h) => {
          const slotIdx = state.party.slots.indexOf(h.id);
          const ch = CHARACTERS[h.characterId || h.classId] || CHARACTERS.shield_knight;
          const alert = this._heroHasAlert(h);
          return `<div class="hero-tcg-card ${h.id === this.selectedHeroId ? 'selected' : ''} ${slotIdx >= 0 ? 'deployed' : ''}" data-select-tcg="${h.id}">
            ${alert ? '<span class="tcg-dot"></span>' : ''}
            <span class="tcg-lv-badge mono">Lv.${h.level}</span>
            ${renderHeroPortraitSvg(h.characterId || h.classId, null, false)}
            <div class="tcg-name">${this._escape(h.name)}</div>
            <div class="tcg-cls">${ch.roleLabel}</div>
          </div>`;
        })
        .join('');
    });

    const hero = state.roster.find((h) => h.id === this.selectedHeroId);
    if (!hero) return;
    const charId = hero.characterId || hero.classId;
    const ch = CHARACTERS[charId] || CHARACTERS.shield_knight;
    const stats = heroStatsMap[hero.id] || {};
    const expPool = state.currencies.expPool || 0;

    // 2.2 角色主立绘大卡 + 经验灌注
    const p1 = this.engine.progression.previewHeroLevelUp(state, hero.id, 1);
    const p5 = this.engine.progression.previewHeroLevelUp(state, hero.id, 5);
    const pMax = this.engine.progression.previewHeroLevelUp(state, hero.id, 'max');
    const minNeed = Math.min(
      ...activeSlots.filter((s) => s.hero).map((s) => Math.max(1, s.hero.expToNext - (s.hero.exp || 0)))
    );
    const canEven = expPool >= minNeed;

    const gearSig = EQUIPMENT_SLOTS.map((s) => {
      const it = hero.equipment[s.id];
      return it ? `${s.id}:${it.id}:${it.enhanceLevel || 0}` : `${s.id}:e`;
    }).join(',');

    const kpiCells = (() => {
      const power = { label: '战力', value: formatNum(stats.powerScore || 0, 0) };
      const hp = { label: '最大生命', value: formatNum(stats.maxHp || 0, 0) };
      const def = { label: '物抗', value: formatNum(stats.def || 0, 0) };
      const mdef = { label: '魔抗', value: formatNum(stats.magicDef || 0, 0) };
      const atk = { label: '物攻', value: formatNum(stats.atk || 0, 0) };
      const matk = { label: '法伤', value: formatNum(stats.magicAtk || 0, 0) };
      const crit = { label: '爆伤', value: formatPercent(stats.critDmg || 1.5, 0), color: '#fde68a' };
      const cdr = { label: '冷却', value: formatPercent(stats.cdr || 0, 0), color: '#67e8f9' };
      const dps = { label: 'DPS', value: formatNum(stats.effectiveDps || 0, 1), color: '#fde68a' };
      if (charId === 'shield_knight' && knightCore(hero) === 'sk_guard_core') {
        return [power, hp, { label: '法伤(双抗转)', value: formatNum(stats.magicAtk || 0, 0), color: '#7dd3fc' }, def];
      }
      if (ch.role === 'tank') return [power, hp, def, mdef];
      if (ch.role === 'healer') return [power, { label: '治疗', value: `+${formatPercent(stats.healPower || 0, 0)}`, color: '#86efac' }, matk, cdr];
      if (ch.role === 'support') return [power, matk, cdr, def];
      if (ch.damageType === 'magic' || ch.damageType === 'magical') return [power, matk, crit, cdr];
      return [power, atk, crit, dps];
    })();

    const tp = this.engine.party.getTalentPointsInfo(hero);
    const sp = this.engine.party.getStatPointsInfo(hero);
    const actIds = hero.equippedActiveIds || [];
    const ultId = routeCore(hero) || hero.equippedUltimateId || null;
    const skillLvSig = Object.entries(hero.skillLevels || {})
      .map(([k, v]) => `${k}:${v}`)
      .join(',');

    const showcaseSig = [
      hero.id,
      charId,
      hero.level,
      Math.round(stats.powerScore || 0),
      Math.round(stats.effectiveDps || 0),
      Math.round((stats.cdr || 0) * 100),
      gearSig,
      'A:' + actIds.join(','),
      'U:' + (ultId || ''),
      'SL:' + skillLvSig,
      'alloc:' + sp.available,
      'tp:' + tp.available,
    ].join('|');

    this._renderIfChanged('mHeroShowcase', showcaseSig, () => {
      const gearSlot = (slotId) => {
        const slot = EQUIPMENT_SLOTS.find((x) => x.id === slotId);
        const it = hero.equipment[slotId];
        if (!it) {
          return `<button class="stage-gear-slot side" data-hgear-slot="${slot.id}" title="点击挑选【${slot.name}】装备">
            ${renderItemIcon(slot.id, null, charId)}
            <span class="sg-lbl">${slot.name}</span>
          </button>`;
        }
        return `<button class="stage-gear-slot side equipped" style="border-color:${it.color}" data-hgear-slot="${slot.id}" title="${this._escape(it.name)} · 点击更换">
          ${it.enhanceLevel ? `<span class="sg-enh mono">+${it.enhanceLevel}</span>` : ''}
          ${renderItemIcon(slot.id, it, charId)}
          <span class="sg-lbl" style="color:${it.color}">${slot.name}</span>
        </button>`;
      };

      const isKnightHero = charId === 'shield_knight';
      const isAssassinHero = charId === 'shadow_assassin';
      const isPathHero = hasRoutes(charId);
      const activePassiveId = currentPath(hero)?.passive || ch.passiveId;
      const resCfg = currentPath(hero)?.resource || ch.resourceConfig;
      const kPath = currentPath(hero);
      const eqProfile = CLASS_EQUIP_PROFILES[charId];
      const skillSlot = (id, typeKey) => {
        const sk = id ? SKILLS_MAP[id] : null;
        if (sk) {
          const vis = this._getSkillVisual(sk);
          const lv = typeKey === 'passive' ? 0 : this.engine.party.getSkillLevel(hero, sk.id);
          const badge = typeKey === 'passive' ? (id === activePassiveId ? (isPathHero ? '被动' : (hasRoutes(charId) ? '常驻' : '核心')) : '核心') : typeKey === 'ultimate' ? `终·${lv}` : `L${lv}`;
          return `<button class="stage-skill-slot filled type-${typeKey}" style="--sk-color:${vis.color}" data-hskill-id="${sk.id}" title="${this._escape(sk.name + ' · 点击查看详情/升级')}">
            <span class="sss-lv mono">${badge}</span>
            <span class="sss-ico">${vis.icon}</span>
            <span class="sss-name">${this._escape(sk.name)}</span>
          </button>`;
        }
        return `<button class="stage-skill-slot empty type-${typeKey}" data-hskill-empty="${typeKey}" title="点击挑选${typeKey === 'ultimate' ? '终极' : '主动'}技能">
          <span class="sss-plus">${typeKey === 'ultimate' ? '★' : '＋'}</span>
        </button>`;
      };

      document.getElementById('m-hero-showcase').innerHTML = `
        <div class="stage-main-row">
          <div class="stage-gear-col">${['weapon', 'armor', 'helm'].map(gearSlot).join('')}</div>
          <div class="stage-center">
            <div class="stage-pedestal">
              ${renderHeroPortraitSvg(charId, null, false)}
            </div>
            <div class="stage-identity fixed-role" title="${this._escape(ch.description)}">
              <span class="stage-hero-name">${this._escape(hero.name)}</span>
              <span class="m-acc-meta mono">Lv.${hero.level}</span>
              <span class="stage-role-pill">${this._escape(kPath ? kPath.name : ch.roleLabel)}</span>
            </div>
            ${resCfg ? `<div class="stage-res-pill mono" style="border-color:${resCfg.color}66;color:${resCfg.color}">◆ ${this._escape(resCfg.name)} (0~${resCfg.max})</div>` : ''}
            <div class="stage-corner-actions">
              <button class="stage-mini-btn" data-hoverlay="alloc">${renderGameIcon('passive', 'gi-inline-svg')} 属性${sp.available > 0 ? '<i class="dot-hot"></i>' : ''}</button>
              <button class="stage-mini-btn" data-hoverlay="tree">${renderGameIcon('tree', 'gi-inline-svg')} 建议配装</button>
            </div>
          </div>
          <div class="stage-gear-col">${['pants', 'ring', 'amulet'].map(gearSlot).join('')}</div>
        </div>
        <div class="stage-kpi-card">
          <div class="stage-kpi-head"><span>⚔️ 核心战力速览</span><small class="stage-kpi-sub hint-txt">${this._escape(eqProfile ? `${eqProfile.roleGroupName} · 武器:${eqProfile.weaponCategory} · ${eqProfile.armorFamilies.join('/')}` : `${ch.roleLabel} · ${ch.damageType === 'magic' ? '法术体系' : '物理体系'}`)}</small></div>
          <div class="stage-kpi-grid mono">
            ${kpiCells
              .map(
                (c) => `<div class="stage-kpi-cell"><span>${c.label}</span><strong${c.color ? ` style="color:${c.color}"` : ''}>${c.value}</strong></div>`
              )
              .join('')}
          </div>
        </div>
        <div class="stage-skill-strip">
          <div class="stage-skill-head">
            <span>⚡ 技能装配 <small class="mono">${actIds.length}/${MAX_EQUIPPED_ACTIVES} 主 · ${kPath ? kPath.name : (hasRoutes(charId) ? (SKILLS_MAP[ultId]?.name || 'Lv.25 分流') : ((ultId ? 1 : 0) + '/1 终'))}</small></span>
            <button class="sk-more" data-hoverlay="skills">${isPathHero ? '流派与技能 ›' : '装配与升级 ›'}</button>
          </div>
          <div class="stage-skill-slots">
            ${skillSlot(activePassiveId, 'passive')}
            ${[0, 1, 2, 3].map((i) => skillSlot(actIds[i], 'active')).join('')}
            ${skillSlot(ultId, hasRoutes(charId) ? 'passive' : 'ultimate')}
          </div>
        </div>`;
    });

    const expDockSig = `${hero.id}:${hero.level}:${Math.round(p1.nextCost)}:${p1.canLevels}:${p5.canLevels}:${pMax.canLevels}:${canEven ? 1 : 0}`;
    this._renderIfChanged('mHeroExpDock', expDockSig, () => {
      document.getElementById('m-hero-exp-dock').innerHTML = `
        <div class="turn-strip-top">
          <span class="hint-txt">📘 共享经验池灌注</span>
          <span class="mono hint-txt">下一级需 ${formatNum(p1.nextCost, 0)} EXP</span>
        </div>
        <div class="exp-btn-row">
          <button class="mini-btn accent" data-mlv="1" ${p1.canLevels >= 1 ? '' : 'disabled'}>升+1</button>
          <button class="mini-btn accent" data-mlv="5" ${p5.canLevels >= 1 ? '' : 'disabled'}>升+${Math.max(1, p5.canLevels)}</button>
          <button class="mini-btn gold-btn" data-mlv="max" ${pMax.canLevels >= 1 ? '' : 'disabled'}>拉满+${pMax.canLevels}</button>
        </div>`;
    });

    // 2.3 浮层：九宫格战术阵型 + 顶部全局角标
    const activeCount = state.party.slots.filter(Boolean).length;
    const synCnt = partySummary.activeSynergies.length;
    const formBadge = document.getElementById('m-hfab-form-badge');
    if (formBadge) formBadge.textContent = synCnt > 0 ? `${activeCount}/${MAX_PARTY_DEPLOY}·${synCnt}羁` : `${activeCount}/${MAX_PARTY_DEPLOY}`;
    const formSig = [
      state.party.slots.join(','),
      String(this.selectedGridSlot),
      hero.id,
      state.roster.map((h) => `${h.id}:${h.characterId || h.classId}:${h.level}`).join('|'),
      partySummary.activeSynergies.map((s) => s.id).join(','),
    ].join('#');

    this._renderIfChanged('mFormation', formSig, () => {
      document.getElementById('m-nine-grid').innerHTML = NINE_GRID_ORDER.map((idx) => {
        const { formation, hero: cellHero } = activeSlots[idx];
        const isCenter = idx === 4;
        const isSel = this.selectedGridSlot === idx;
        return `<div class="m-grid-cell ${isCenter ? 'center' : ''} ${cellHero ? 'occupied' : ''} ${isSel ? 'swap-src' : ''}" data-mgrid-idx="${idx}">
          <span class="cell-label">${formation.label.replace(/\(.*\)/, '')}</span>
          ${
            cellHero
              ? `${renderHeroPortraitSvg(cellHero.characterId || cellHero.classId, null, true)}<span class="cell-hero-name">${this._escape(cellHero.name)}</span>`
              : `<span class="hint-txt" style="margin:auto">+ 空位</span>`
          }
          <span class="cell-buff">${formation.row === 'front' ? '战棋前排初始位' : '战棋后排初始位'}</span>
        </div>`;
      }).join('');

      const tipEl = document.getElementById('m-form-tip');
      if (this.selectedGridSlot !== null) {
        const f = FORMATION_SLOTS[this.selectedGridSlot];
        const occ = activeSlots[this.selectedGridSlot].hero;
        tipEl.innerHTML = `
          <span>已选【${f.label}】(${f.buffDesc}) · 点另一格换位</span>
          <div class="inline-gap">
            <button class="mini-btn accent" data-mgrid-deploy="${this.selectedGridSlot}">编入 ${this._escape(hero.name)}</button>
            ${occ ? `<button class="mini-btn danger" data-mgrid-remove="${this.selectedGridSlot}" ${activeCount <= 1 ? 'disabled' : ''}>下阵</button>` : ''}
          </div>`;
      } else {
        tipEl.innerHTML = `<span>点击任意格子选中后，再点另一格即可换位；也可将【${this._escape(hero.name)}】编入选中格。</span>`;
      }

      const lifeAuras = LIFE_ACTIVITY_LIST.filter((a) => (state.life[a.id]?.level || 1) > 1).map((a) => {
        const bonusLv = state.life[a.id].level - 1;
        return `<div class="syn-chip life"><strong>[庄园] ${a.name}</strong>：${a.auraLabel} +${formatPercent(bonusLv * a.auraPerLevel, 1)}</div>`;
      });
      const syns = [
        ...partySummary.activeSynergies.map((s) => `<div class="syn-chip"><strong>[羁绊] ${s.name}</strong>：${s.desc}</div>`),
        ...partySummary.activePartyAuras.map((a) => `<div class="syn-chip aura"><strong>[光环] ${a.skillName}</strong>：${a.desc}</div>`),
        ...lifeAuras,
      ];
      document.getElementById('m-synergy-list').innerHTML =
        syns.length > 0 ? syns.join('') : '<div class="empty-hint">暂无已激活羁绊或光环</div>';
    });

    // 2.4 浮层：自由属性点快捷分配
    const allocBadge = document.getElementById('m-hfab-alloc-badge');
    if (allocBadge) {
      allocBadge.textContent = sp.available > 0 ? `余${sp.available}` : `${sp.spent}`;
      allocBadge.classList.toggle('hot', sp.available > 0);
    }
    const allocBanner = document.getElementById('m-alloc-avail-banner');
    if (allocBanner) {
      allocBanner.textContent = `剩余可用属性点：${sp.available} / 总计 ${sp.total}（已投 ${sp.spent}）`;
    }

    const allocSig = `${hero.id}:${sp.available}:${this.allocStep}|${ATTRIBUTE_ALLOCATIONS.map((a) => hero.statAlloc?.[a.id] || 0).join(',')}`;
    this._renderIfChanged('mAlloc', allocSig, () => {
      document.getElementById('m-stat-radar').innerHTML = this._buildRadarSvg(hero.statAlloc || {});
      document.getElementById('m-btn-smart-alloc').disabled = sp.available <= 0;
      document.getElementById('m-btn-reset-alloc').disabled = sp.spent <= 0;
      const stepLabel = this.allocStep === 'max' ? `全投(+${sp.available})` : `+${Math.min(sp.available || this.allocStep, this.allocStep)}`;

      document.getElementById('m-alloc-rows').innerHTML = ATTRIBUTE_ALLOCATIONS.map((attr) => {
        const cur = hero.statAlloc?.[attr.id] || 0;
        const subLabel = this.allocStep === 'max' ? '清' : `-${Math.min(cur || this.allocStep, this.allocStep)}`;
        return `<div class="alloc-tile">
          <div class="alloc-tile-top">
            <span class="alloc-name">${renderAttributeIcon(attr.id)} ${attr.name} <span class="alloc-axis">(${attr.axis})</span></span>
            <span class="m-acc-meta mono">${cur}</span>
          </div>
          <div class="alloc-desc">${attr.desc.replace('每点：', '')}</div>
          <div class="alloc-btn-pair">
            <button class="alloc-sub-btn mono" data-mrefund-attr="${attr.id}" ${cur > 0 ? '' : 'disabled'}>${subLabel}</button>
            <button class="alloc-plus-btn mono" data-malloc-attr="${attr.id}" ${sp.available > 0 ? '' : 'disabled'}>${stepLabel}</button>
          </div>
        </div>`;
      }).join('');
    });

    // 2.5 浮层：美化可视化属性面板（核心指标卡片 + 上限进度条）
    const visSig = `${hero.id}:${Math.round(stats.powerScore || 0)}:${Math.round((stats.cdr || 0) * 1000)}:${Math.round((stats.critRate || 0) * 1000)}`;
    this._renderIfChanged('mVisualStats', visSig, () => {
      const capBars = [
        { label: '冷却缩减 (CDR)', val: stats.cdr || 0, cap: BALANCE_CONSTANTS.MAX_CDR, cls: 'gold' },
        { label: '暴击率', val: stats.critRate || 0, cap: BALANCE_CONSTANTS.MAX_CRIT_RATE, cls: '' },
        { label: '穿甲', val: stats.armorPen || 0, cap: 0.85, cls: 'purple' },
        { label: '固定减伤', val: stats.dmgReduction || 0, cap: BALANCE_CONSTANTS.MAX_DMG_REDUCTION, cls: 'green' },
        { label: '生命偷取', val: stats.lifesteal || 0, cap: BALANCE_CONSTANTS.MAX_LIFESTEAL, cls: 'purple' },
      ];
      const capHtml = capBars
        .map((c) => {
          const pct = Math.min(100, Math.round((c.val / c.cap) * 100));
          const isMax = c.val >= c.cap - 1e-4;
          return `<div class="cap-bar-item">
            <div class="cap-bar-head">
              <span>${c.label}</span>
              <span class="mono" style="color:${isMax ? '#fde68a' : '#e2e8f0'}">${formatPercent(c.val, 1)} / ${formatPercent(c.cap, 0)} ${isMax ? 'MAX' : ''}</span>
            </div>
            <div class="cap-bar-track"><div class="cap-bar-fill ${c.cls}" style="width:${pct}%"></div></div>
          </div>`;
        })
        .join('');

      document.getElementById('m-visual-stats').innerHTML = `
        <div class="core-stat-grid mono">
          <div class="core-stat-tile"><small>最大生命</small><strong>${formatNum(stats.maxHp || 0, 0)}</strong></div>
          <div class="core-stat-tile"><small>物攻</small><strong>${formatNum(stats.atk || 0, 0)}</strong></div>
          <div class="core-stat-tile"><small>法伤</small><strong>${formatNum(stats.magicAtk || 0, 0)}</strong></div>
          <div class="core-stat-tile"><small>物抗</small><strong>${formatNum(stats.def || 0, 0)}</strong></div>
          <div class="core-stat-tile"><small>魔抗</small><strong>${formatNum(stats.magicDef || 0, 0)}</strong></div>
          <div class="core-stat-tile"><small>暴击伤害</small><strong>${formatPercent(stats.critDmg || 1.5, 0)}</strong></div>
          <div class="core-stat-tile"><small>治疗加成</small><strong>+${formatPercent(stats.healPower || 0, 0)}</strong></div>
          <div class="core-stat-tile"><small>每回合回血</small><strong>${formatNum((stats.hpRegen || 0) * 1.4, 1)}</strong></div>
        </div>
        <div class="cap-bars-grid">${capHtml}</div>
        <div class="hint-txt mono" style="text-align:center">金币加成 +${formatPercent(stats.goldBonus || 0, 0)} · 经验加成 +${formatPercent(stats.expBonus || 0, 0)} · 仇恨 ${stats.threat || 0}</div>`;
    });

    // 2.6 浮层：技能图标仓库 (1核心被动 + 4主动 + 1终极 + Lv.1~10 独立升级)
    const unlockedIds = this.engine.party.getUnlockedSkillIds(hero);
    const heroCdr = stats.cdr || 0;
    const skillBadge = document.getElementById('m-hfab-skill-badge');
    if (skillBadge) skillBadge.textContent = `${actIds.length}/${MAX_EQUIPPED_ACTIVES}`;

    const loadoutSig = `${hero.id}:${charId}:${hero.level}:${this.skillCategory || 'all'}:${Math.round(heroCdr * 1000)}:${Math.floor(state.currencies.gold)}|${unlockedIds.join(',')}|A:${actIds.join(',')}|U:${ultId || ''}|SL:${skillLvSig}`;
    this._renderIfChanged('mLoadout', loadoutSig, () => {
      const skPane = document.getElementById('m-hov-pane-skills');
      skPane?.classList.remove('kn-pane');
      skPane?.querySelector('.kn-book')?.remove();
      this._renderSkillsPane(hero, stats, unlockedIds);
    });

    // 2.7 浮层：建议配装（已移除技能树点数，技能随等级自动解锁，改为 3 套流派配装推荐）
    const treeBadge = document.getElementById('m-hfab-tree-badge');
    if (treeBadge) {
      treeBadge.textContent = '3套';
      treeBadge.classList.remove('hot');
    }

    const ownedTplSig = [
      ...Object.values(hero.equipment || {}).filter(Boolean).map((it) => `E:${it.templateId || ''}`),
      ...(state.inventory || []).map((it) => `B:${it.templateId || ''}`),
    ].join(',');
    const treeSig = [
      hero.id,
      charId,
      hero.level,
      this.selectedBranchIdx || 0,
      'A:' + actIds.join(','),
      'U:' + (ultId || ''),
      ownedTplSig,
    ].join('|');

    this._treeHeroId = hero.id;
    this._renderIfChanged('mSkillTree', treeSig, () => {
      const trPane = document.getElementById('m-hov-pane-tree');
      trPane?.classList.remove('kn-pane');
      trPane?.querySelector('.kn-book')?.remove();
      document.getElementById('m-tree-points-info').textContent = `${hero.name} Lv.${hero.level} · 技能达等级自动解锁 · 3 套流派配装参考`;
      this._renderRecommendedBuildsPane(hero, state);
    });

    // 2.8 浮层：装备与仓库（4 列图标网格 + 详情弹卡 + 容量上限）
    const warehouse = this.engine.getWarehouseInfo();
    const equipBadge = document.getElementById('m-hfab-equip-badge');
    if (equipBadge) equipBadge.textContent = `包${warehouse.used}/${warehouse.cap}`;

    const eqSig = [
      hero.id,
      hero.level,
      state.inventory.map((i) => `${i.id}:${i.enhanceLevel || 0}:${(i.gems || []).join('/')}`).join(','),
      (state.overflow || []).map((i) => i.id).join(','),
      warehouse.cap,
      this.invCategory || 'all',
      this.batchMode ? 1 : 0,
      this.batchSelected ? this.batchSelected.size : 0,
      Math.round(state.currencies.gold),
    ].join('|');

    this._renderIfChanged('mEquipBag', eqSig, () => {
      this._renderEquipPane(state, hero, stats);
    });

    // 2.9 浮层：12 固定角色图鉴、指定招募与不重复碎片抽卡
    const shards = state.currencies.shards || 0;
    const permCount = this.engine.party.getPermanentRoster(state).length;
    const unownedCount = Math.max(0, CHARACTER_LIST.length - permCount);
    const gachaCheck = this.engine.gacha.canPull(state);
    document.getElementById('m-gacha-shards-txt').textContent = `${shards}/${GACHA_COST_SHARDS}`;
    const gachaDesc = document.getElementById('m-gacha-desc');
    if (gachaDesc) {
      gachaDesc.textContent =
        unownedCount <= 0
          ? `全部 ${CHARACTER_LIST.length} 名固定角色已集齐，抽卡已自动关闭（不会扣除碎片）`
          : `10 碎片随机获取 1 名未拥有角色 · 剩余未拥有 ${unownedCount}/${CHARACTER_LIST.length} 人（绝不重复）`;
    }
    const gachaBtn = document.getElementById('m-btn-gacha');
    gachaBtn.disabled = !gachaCheck.ok;
    gachaBtn.textContent =
      unownedCount <= 0
        ? '✓ 已集齐'
        : shards >= GACHA_COST_SHARDS
          ? `🎴 抽卡 (${GACHA_COST_SHARDS})`
          : `碎片 ${shards}/${GACHA_COST_SHARDS}`;

    const nextRecCost = this.engine.party.getNextRecruitCost(state);
    const gachaReady = gachaCheck.ok;
    const recBadge = document.getElementById('m-hfab-rec-badge');
    if (recBadge) {
      recBadge.textContent = `${permCount}/${CHARACTER_LIST.length}`;
      recBadge.classList.toggle('hot', gachaReady);
    }

    const recHint = document.getElementById('m-recruit-hint');
    if (recHint) {
      recHint.textContent =
        unownedCount <= 0
          ? `已集齐全部 ${CHARACTER_LIST.length} 名固定角色（已上阵 ${activeCount}/${MAX_PARTY_DEPLOY}）`
          : `已拥有 ${permCount}/${CHARACTER_LIST.length} · 下一位指定招募费用：${formatNum(nextRecCost, 0)} 金币`;
    }

    const catalogSig = [
      permCount,
      activeCount,
      Math.floor(state.currencies.gold),
      [...this.expandedCatalogIds].sort().join(','),
      catalog.map((c) => `${c.character.id}:${c.owned ? 1 : 0}:${c.deployed ? 1 : 0}:${c.level}`).join('|'),
    ].join('#');

    this._renderIfChanged('mCatalog', catalogSig, () => {
      const box = document.getElementById('m-char-catalog');
      if (!box) return;
      box.innerHTML = catalog
        .map((entry) => {
          const c = entry.character;
          const expanded = this.expandedCatalogIds.has(c.id);
          const canBuy = !entry.owned && state.currencies.gold >= entry.recruitCost;
          const statusBadge = entry.deployed
            ? `<span class="cat-badge deployed">已上阵 · Lv.${entry.level}</span>`
            : entry.owned
              ? `<span class="cat-badge owned">已拥有 · Lv.${entry.level}</span>`
              : `<span class="cat-badge unowned">未拥有</span>`;
          const actionBtns = entry.owned
            ? `<button class="mini-btn" data-mcatalog-select="${entry.hero.id}">查看</button>${
                !entry.deployed && activeCount < MAX_PARTY_DEPLOY
                  ? `<button class="mini-btn accent" data-mcatalog-deploy="${entry.hero.id}">上阵</button>`
                  : ''
              }`
            : `<button class="mini-btn gold-btn" data-mrecruit-char="${c.id}" ${canBuy ? '' : 'disabled'}>招募 ${formatNum(entry.recruitCost, 0)}</button>`;

          let previewHtml = '';
          if (expanded) {
            const passiveSk = SKILLS_MAP[c.passiveId];
            const actList = c.activeSkillIds.map((id, i) => ({ sk: SKILLS_MAP[id], lv: [1, 1, 10, 20, 30, 40][i] })).filter((x) => x.sk);
            const ultList = c.ultimateSkillIds.map((id, i) => ({ sk: SKILLS_MAP[id], lv: [15, 40][i] })).filter((x) => x.sk);
            previewHtml = `<div class="cat-skill-preview">
              ${passiveSk ? `<div class="cat-sk-row passive"><strong>[核心被动] ${this._escape(passiveSk.name)}</strong><span>${this._escape(passiveSk.desc)}</span></div>` : ''}
              ${actList.map(({ sk, lv }) => `<div class="cat-sk-row"><strong>[主·Lv.${lv}] ${this._escape(sk.name)}</strong><span>${this._escape(sk.desc)}</span></div>`).join('')}
              ${ultList.map(({ sk, lv }) => `<div class="cat-sk-row ult"><strong>[终·Lv.${lv}] ${this._escape(sk.name)}</strong><span>${this._escape(sk.desc)}</span></div>`).join('')}
            </div>`;
          }

          return `<div class="cat-card ${entry.owned ? 'owned' : 'locked'}">
            <div class="cat-card-top">
              ${renderHeroPortraitSvg(c.id, null, true)}
              <div class="cat-card-meta">
                <div class="cat-card-title">
                  <strong>${this._escape(c.name)}</strong>
                  <span class="cat-role-tag">${this._escape(c.roleLabel)}</span>
                  ${statusBadge}
                </div>
                <div class="cat-card-desc">${this._escape(c.description)}${c.resourceConfig ? ` · <span style="color:${c.resourceConfig.color}">资源:${c.resourceConfig.name}</span>` : ''}</div>
              </div>
            </div>
            <div class="cat-card-foot">
              <button class="mini-btn" data-mcatalog-preview="${c.id}">${expanded ? '收起技能 ▴' : '技能预览 ▾'}</button>
              <div class="inline-gap">${actionBtns}</div>
            </div>
            ${previewHtml}
          </div>`;
        })
        .join('');
    });
  }

  // ==================== 3. 庄园页（4 大核心养成产线） ====================
  _renderLifeTab(snap) {
    const { state } = snap;
    this._renderUnlockBanner('m-life-lock-banner', state, 'life');

    let expM = 0;
    let goldM = 0;
    let stoneM = 0;

    for (const cfg of LIFE_ACTIVITY_LIST) {
      const slot = state.life[cfg.id];
      const task = cfg.tasks.find((t) => t.id === slot.taskId) || cfg.tasks[0];
      const dur = this.engine.life.getCycleDuration(cfg, task, slot.level);
      const mul = 1 + this.engine.life.getDoubleChance(cfg, slot.level);
      const y = this.engine.life.estimateTaskYield(state, task);
      expM += (y.exp * mul * 60) / dur;
      goldM += (y.gold * mul * 60) / dur;
      stoneM += (((y.stoneMin + y.stoneMax) / 2) * mul * 60) / dur;
    }

    document.getElementById('m-life-summary').innerHTML = `
      <div class="kpi-card"><small>🌾 经验池/分</small><strong class="mono" style="color:#60a5fa">${formatNum(expM, 0)}</strong></div>
      <div class="kpi-card"><small>🎣 金币/分</small><strong class="mono" style="color:#fbbf24">${formatNum(goldM, 0)}</strong></div>
      <div class="kpi-card"><small>⛏️ 强化石/分</small><strong class="mono" style="color:#67e8f9">${stoneM.toFixed(1)}</strong></div>`;

    const lifeSig =
      `${state.stage.maxUnlocked}|` +
      LIFE_ACTIVITY_LIST.map((cfg) => {
        const slot = state.life[cfg.id];
        const cost = calcLifeUpgradeCost(cfg, slot.level);
        return `${cfg.id}:${slot.level}:${slot.taskId}:${slot.level < cfg.maxLevel && state.currencies.gold >= cost ? 1 : 0}`;
      }).join(',');

    this._renderIfChanged('mLifeCards', lifeSig, () => {
      document.getElementById('m-life-list').innerHTML = LIFE_ACTIVITY_LIST.map((cfg) => {
        const accKey = `life_${cfg.id}`;
        const slot = state.life[cfg.id];
        const task = cfg.tasks.find((t) => t.id === slot.taskId) || cfg.tasks[0];
        const cost = calcLifeUpgradeCost(cfg, slot.level);
        const canUp = slot.level < cfg.maxLevel && state.currencies.gold >= cost;
        const auraVal = formatPercent(Math.max(0, slot.level - 1) * cfg.auraPerLevel, 1);

        const tasksHtml = cfg.tasks
          .map((t) => {
            const locked = slot.level < t.unlockLevel;
            const active = t.id === task.id;
            const y = this.engine.life.estimateTaskYield(state, t);
            const out = [];
            if (y.exp > 0) out.push(`经+${formatNum(y.exp, 0)}`);
            if (y.gold > 0) out.push(`金+${formatNum(y.gold, 0)}`);
            if (y.stoneMax > 0) out.push(`石×${y.stoneMin}~${y.stoneMax}`);
            return `<button class="life-task-row ${active ? 'active' : ''}" data-mlife-act="${cfg.id}" data-mlife-task="${t.id}" ${locked ? 'disabled' : ''}>
              <span><strong>${t.name}</strong> <span class="hint-txt">(${out.join('/')})</span></span>
              <span class="m-acc-meta mono">${locked ? `Lv.${t.unlockLevel}` : `${this.engine.life.getCycleDuration(cfg, t, slot.level).toFixed(1)}s`}</span>
            </button>`;
          })
          .join('');

        return `<div class="m-acc ${this.openAcc.has(accKey) ? 'open' : ''}" data-acc-box="${accKey}">
          <button class="m-acc-head" data-acc-toggle="${accKey}">
            <span class="m-acc-title">${cfg.icon} ${cfg.name} <span class="hint-txt mono">Lv.${slot.level}</span></span>
            <span class="m-acc-meta">${cfg.primaryOutputLabel}</span>
            <span class="m-acc-chevron">▾</span>
          </button>
          <div style="padding:0 12px 9px;display:flex;flex-direction:column;gap:5px;">
            <div class="turn-strip-top mono hint-txt">
              <span data-mlife-prog="${cfg.id}"></span>
              <button class="mini-btn accent" data-mlife-up="${cfg.id}" ${canUp ? '' : 'disabled'}>升级 (${formatNum(cost, 0)})</button>
            </div>
            <div class="hp-track"><div class="hp-fill life" data-mlife-bar="${cfg.id}"></div></div>
          </div>
          <div class="m-acc-body">
            <div class="hint-txt" style="margin-bottom:7px">${cfg.desc} · 光环：${cfg.auraLabel} +${auraVal}</div>
            <div class="stack-xs">${tasksHtml}</div>
          </div>
        </div>`;
      }).join('');
    });

    for (const cfg of LIFE_ACTIVITY_LIST) {
      const slot = state.life[cfg.id];
      const task = cfg.tasks.find((t) => t.id === slot.taskId) || cfg.tasks[0];
      const dur = this.engine.life.getCycleDuration(cfg, task, slot.level);
      const pct = Math.min(100, (slot.progress / dur) * 100);
      const pEl = document.querySelector(`[data-mlife-prog="${cfg.id}"]`);
      const bEl = document.querySelector(`[data-mlife-bar="${cfg.id}"]`);
      if (pEl) pEl.textContent = `${task.name} (${slot.progress.toFixed(1)}/${dur.toFixed(1)}s)`;
      if (bEl) bEl.style.width = `${pct}%`;
    }
  }


  // ---- V8 职业技能树：3 分支 × 5 节点纵向结构（无通用主干，与技能等级完全解耦） ----
  _formatTalentEffect(eff, rank) {
    if (!eff) return '';
    const v = (eff.valuePerRank || 0) * rank;
    const pct = (x) => `${(x * 100).toFixed(1).replace(/\.0$/, '')}%`;
    const skId = eff.skillId || eff.skillIds?.[0] || null;
    const skName = skId ? (SKILLS_MAP[skId]?.name || skId) : '';
    switch (eff.type) {
      case 'stat_modifier': {
        const regCfg = COMBAT_STATS_REGISTRY[eff.stat];
        const lbl = STAT_LABELS[eff.stat] || regCfg?.name || eff.stat;
        const isPct =
          eff.mode === 'pct' ||
          regCfg?.valueType === 'percent' ||
          regCfg?.valueType === 'multiplier' ||
          ['critRate', 'critDmg', 'dmgReduction', 'healPower', 'armorPen', 'lifesteal', 'cdr'].includes(eff.stat);
        const valStr = isPct ? `+${pct(v)}` : `+${formatNum(v, 0)}`;
        return `${lbl} ${valStr}`;
      }
      case 'skill_multiplier':
        return `${skName || '指定技能'}倍率 +${pct(v)}`;
      case 'skill_cooldown':
        return `${skName || '指定技能'}冷却 -${Math.floor(v + 1e-6)} 回合`;
      case 'resource_gain':
        return `职业资源获取 +${Number(v.toFixed(2))}`;
      case 'resource_cost':
        return `${skName || '指定技能'}资源消耗 ${v < 0 ? '-' : '+'}${Number(Math.abs(v).toFixed(2))}`;
      case 'extra_hits':
        return `${skName || '指定技能'}额外段数 +${Math.floor(v + 1e-6)}`;
      case 'heal_multiplier':
        return `治疗效果 +${pct(v)}`;
      case 'shield_multiplier':
        return `护盾效果 +${pct(v)}`;
      case 'buff_strength':
        return `增益强度 +${pct(v)}`;
      case 'debuff_strength':
        return `减益强度 +${pct(v)}`;
      case 'buff_duration':
        return `增益持续 +${Math.floor(v + 1e-6)} 回合`;
      case 'status_apply_chance':
        return `状态施加概率 +${pct(v)}`;
      case 'status_duration':
        return `状态持续 +${Math.floor(v + 1e-6)} 回合`;
      case 'status_max_stacks':
        return `状态上限 +${Math.floor(v + 1e-6)} 层`;
      case 'status_stack_gain':
        return `额外叠层 +${Math.floor(v + 1e-6)} 层`;
      case 'status_damage':
        return `持续伤害威力 +${pct(v)}`;
      case 'status_consumption_bonus':
        return `引爆/消耗每层倍率 +${pct(v)}`;
      case 'status_dispel_count':
        return `额外驱散 +${Math.floor(v + 1e-6)} 项`;
      case 'status_spread_count':
        return `扩散目标 +${Math.floor(v + 1e-6)}`;
      case 'control_power':
        return `控制强度 +${pct(v)}`;
      case 'control_resist':
        return `控制抗性 +${pct(v)}`;
      case 'dot_multiplier':
        return `持续伤害加成 +${pct(v)}`;
      case 'hot_multiplier':
        return `持续治疗加成 +${pct(v)}`;
      case 'status_trigger_modifier': {
        const stName = STATUS_EFFECTS[eff.statusId]?.name || eff.statusId;
        const ch = (eff.baseChancePerRank || 0.15) * rank;
        return `附加【${stName}】(${pct(ch)})`;
      }
      case 'passive_modifier':
        return `核心机制强化 +${pct(v)}`;
      default:
        return `${eff.type} +${Number(v.toFixed(2))}`;
    }
  }

  _renderRecommendedBuildsPane(hero, state) {
    const body = document.getElementById('m-skill-tree-body');
    if (!body || !hero) return;
    const charId = hero.characterId || hero.classId;
    const usesRoutes = hasRoutes(charId);
    const builds = getRecommendedBuildsForHero(charId);
    if (!builds.length) {
      body.innerHTML = '<div class="empty-hint">暂无该英雄的建议配装</div>';
      return;
    }

    const activeIdx = Math.max(0, Math.min(builds.length - 1, Number(this.selectedBranchIdx) || 0));
    const b = builds[activeIdx];
    const unlockedSet = new Set(this.engine.party.getUnlockedSkillIds(hero));
    const eqActSet = new Set(hero.equippedActiveIds || []);
    const eqCoreOrUlt = usesRoutes ? routeCore(hero) : hero.equippedUltimateId || null;

    const equippedTplSet = new Set(
      Object.values(hero.equipment || {})
        .filter(Boolean)
        .map((it) => it.templateId)
    );
    const bagTplSet = new Set((state.inventory || []).map((it) => it.templateId));

    const tabsHtml = builds
      .map(
        (item, idx) => `<button class="rec-build-tab ${idx === activeIdx ? 'active' : ''}" data-rec-build-idx="${idx}">
          <span>${this._escape(item.name)}</span>
          <small>${this._escape(item.tag.split('·')[0].trim())}</small>
        </button>`
      )
      .join('');

    const renderSkillChip = (sid, isCoreSlot) => {
      const sk = SKILLS_MAP[sid];
      if (!sk) return '';
      const vis = this._getSkillVisual(sk);
      const unlocked = unlockedSet.has(sid);
      const equipped = isCoreSlot ? eqCoreOrUlt === sid : eqActSet.has(sid);
      const unlockLv = this.engine.party.getSkillUnlockLevel(charId, sid);
      const badge = equipped
        ? '<span class="rec-sk-badge eq">已装</span>'
        : unlocked
          ? '<span class="rec-sk-badge ok">可用</span>'
          : `<span class="rec-sk-badge lock">Lv.${unlockLv}</span>`;
      const roleTag = isCoreSlot ? (usesRoutes ? '路线核心' : '终极') : '主动';
      return `<button class="rec-sk-card ${equipped ? 'equipped' : ''} ${unlocked ? '' : 'locked'}" style="--sk-color:${vis.color}" data-rec-skill-id="${sid}" title="${this._escape(sk.name)} · 点击查看详情">
        ${badge}
        <span class="rec-sk-ico">${vis.icon}</span>
        <span class="rec-sk-name">${this._escape(sk.name)}</span>
        <span class="rec-sk-sub">${roleTag}</span>
      </button>`;
    };

    const gearList = [
      b.weapon ? { ...b.weapon, slotLabel: '专属武器', note: `固有：${b.weapon.fixedText}` } : null,
      ...b.armorPieces.map((a) => ({
        ...a,
        slotLabel: EQUIPMENT_SLOTS.find((s) => s.id === a.slot)?.name || a.slot,
        note: `${b.armorFamily}${a.extraText ? ` · 偏好${a.extraText}` : ''}`,
      })),
      b.ring ? { ...b.ring, slotLabel: '推荐戒指', note: `${b.ring.pool}池` } : null,
      b.amulet ? { ...b.amulet, slotLabel: '推荐护符', note: `${b.amulet.pool}池` } : null,
    ].filter(Boolean);

    const gearCardsHtml = gearList
      .map((g) => {
        const vis = resolveEquipVisual(g.slot, { templateId: g.id }, charId, 'rec-gear-svg');
        const isWorn = equippedTplSet.has(g.id);
        const inBag = !isWorn && bagTplSet.has(g.id);
        const stateBadge = isWorn
          ? '<span class="rec-gear-state worn">已穿戴</span>'
          : inBag
            ? '<span class="rec-gear-state bag">背包有</span>'
            : '<span class="rec-gear-state craft">可打造</span>';
        return `<button class="rec-gear-row ${isWorn ? 'worn' : inBag ? 'in-bag' : ''}" data-rec-open-slot="${g.slot}" title="点击前往该部位背包/装备">
          <span class="rec-gear-ico">${vis.icon}</span>
          <span class="rec-gear-info">
            <strong>${this._escape(g.name)} <small>${this._escape(g.slotLabel)}</small></strong>
            <span class="rec-gear-note">${this._escape(g.note)}</span>
          </span>
          ${stateBadge}
        </button>`;
      })
      .join('');

    const skillIds = [...b.activeSkillIds.map((id) => ({ id, core: false }))];
    if (b.coreOrUltId) skillIds.push({ id: b.coreOrUltId, core: true });

    body.innerHTML = `
      <div class="rec-build-tabs">${tabsHtml}</div>
      <div class="rec-build-card">
        <div class="rec-build-head">
          <div>
            <strong>${this._escape(b.name)}流派</strong>
            <span class="rec-build-tag">${this._escape(b.tag)}</span>
          </div>
          <button class="mini-btn accent" data-rec-apply-idx="${activeIdx}">⚡ 一键套用技能</button>
        </div>
        <p class="rec-build-summary">${this._escape(b.summary)}</p>

        <div class="rec-sec-title">⚡ 推荐技能组合 <small>（点击图标查看详情 / 等级到达自动解锁）</small></div>
        <div class="rec-sk-grid">${skillIds.map((x) => renderSkillChip(x.id, x.core)).join('')}</div>

        <div class="rec-sec-title">🛡️ 推荐配装清单 <small>（${this._escape(b.armorFamily)}体系 · 点击条目可跳转换装）</small></div>
        <div class="rec-gear-grid">${gearCardsHtml}</div>

        <div class="rec-sec-title">💎 词条 · 宝石 · 加点优先级</div>
        <div class="rec-meta-box">
          <div class="rec-meta-row"><span>核心副词条</span><div class="rec-pills">${b.preferredStats.map((s) => `<span class="rec-pill hi">${this._escape(s)}</span>`).join('')}${b.secondaryStats.slice(0, 2).map((s) => `<span class="rec-pill">${this._escape(s)}</span>`).join('')}</div></div>
          <div class="rec-meta-row"><span>推荐宝石</span><div class="rec-pills">${b.gems.map((g) => `<span class="rec-pill gem">${this._escape(g.name)}</span>`).join('')}</div></div>
          <div class="rec-meta-row"><span>属性加点</span><div class="rec-pills"><span class="rec-pill stat">${this._escape(b.statPriority.join(' › '))}</span></div></div>
        </div>
      </div>`;
  }

  _renderSkillTreeGraph() {
    const hero = this.engine.state.roster.find((h) => h.id === this._treeHeroId);
    if (hero) this._renderRecommendedBuildsPane(hero, this.engine.state);
  }

  _selectTreeNode(nodeId) {
    const v = this._treeViewMap?.get(nodeId);
    if (!v) return;
    this._treeSelectedNodeId = nodeId;
    this._renderSkillTreeGraph();
    this._renderTreeNodeDetail(v);
  }

  _getRelatedSkillsForTreeNode(hero, node, allNodes = []) {
    if (!hero || !node) return [];
    const charId = hero.characterId || hero.classId;
    const ch = CHARACTERS[charId];
    if (!ch) return [];
    const ids = new Set();
    const effects = node.effects || [];

    for (const ef of effects) {
      if (ef.skillId && SKILLS_MAP[ef.skillId]) ids.add(ef.skillId);
      if (Array.isArray(ef.skillIds)) {
        for (const sid of ef.skillIds) if (SKILLS_MAP[sid]) ids.add(sid);
      }
      if (ef.type === 'passive_modifier' || ef.type === 'resource_gain') {
        if (ch.passiveId && SKILLS_MAP[ch.passiveId]) ids.add(ch.passiveId);
      }
    }

    // 若节点只影响通用治疗/护盾/增益，关联该角色对应标签的核心技能
    if (ids.size === 0) {
      const allCharSkills = [
        ...(ch.activeSkillIds || []),
        ...(ch.ultimateSkillIds || []),
      ]
        .map((id) => SKILLS_MAP[id])
        .filter(Boolean);
      const wantHeal = effects.some((ef) => ef.type === 'heal_multiplier');
      const wantShield = effects.some((ef) => ef.type === 'shield_multiplier');
      const wantBuff = effects.some((ef) => ef.type === 'buff_strength' || ef.type === 'buff_duration');
      for (const sk of allCharSkills) {
        const effTypes = (sk.effects || []).map((x) => x.type);
        if (
          (wantHeal && (effTypes.includes('heal') || effTypes.includes('heal_over_time'))) ||
          (wantShield && effTypes.includes('shield')) ||
          (wantBuff && (effTypes.includes('stat_buff') || effTypes.includes('stat_debuff') || effTypes.includes('damage_reduction') || effTypes.includes('damage_amplification')))
        ) {
          ids.add(sk.id);
          if (ids.size >= 2) break;
        }
      }
    }

    // 若为纯属性起始节点（如第 1 层），展示本流派后续核心关联技能 + 核心被动，方便直接预览特效与技能详情
    if (ids.size === 0) {
      const branchId = node.branchId || node.branch;
      const branchPeers = allNodes.filter((n) => (n.branchId || n.branch) === branchId && n.id !== node.id);
      for (const peer of branchPeers) {
        for (const ef of peer.effects || []) {
          if (ef.skillId && SKILLS_MAP[ef.skillId]) {
            ids.add(ef.skillId);
            if (ids.size >= 2) break;
          }
        }
        if (ids.size >= 2) break;
      }
      if (ids.size < 2 && ch.passiveId && SKILLS_MAP[ch.passiveId]) {
        ids.add(ch.passiveId);
      }
    }

    return [...ids].slice(0, 3);
  }

  _renderTreeNodeDetail(v) {
    const el = document.getElementById('m-tree-detail');
    if (!el) return;
    const hero = this.engine.state.roster.find((h) => h.id === this._treeHeroId);
    const node = v.node;
    const maxR = node.maxRank || 3;
    const maxed = v.rank >= maxR;
    const cost = node.costPerRank || 1;
    const reqLv = node.requiredLevel ?? node.unlockLevel ?? 10;
    const pips = Array.from({ length: maxR }, (_, i) => `<i class="${i < v.rank ? 'on' : ''}"></i>`).join('');

    const allNodes = hero ? getHeroSkillTreeNodes(hero.characterId || hero.classId) : [];
    const prereqNames = (node.prerequisites || [])
      .map((pid) => allNodes.find((x) => x.id === pid)?.name || pid)
      .join('、');

    const req = !v.levelOk
      ? `需要角色达到 Lv.${reqLv} 解锁`
      : !v.prereqOk
        ? `前置条件：需将【${prereqNames}】升至满阶 (3/3)`
        : maxed
          ? '该节点已升至满阶'
          : `升至 ${v.rank + 1}/${maxR} 阶消耗 ${cost} 点技能树点数`;

    const effects = node.effects || [];
    const curEffects = v.rank > 0 ? effects.map((ef) => this._formatTalentEffect(ef, v.rank)).join(' · ') : '尚未投入点数';
    const nextEffects = !maxed ? effects.map((ef) => this._formatTalentEffect(ef, v.rank + 1)).join(' · ') : '已达满阶效果';

    const relatedSkillIds = this._getRelatedSkillsForTreeNode(hero, node, allNodes);
    const skillsHtml = relatedSkillIds
      .map((sid) => {
        const baseSk = SKILLS_MAP[sid];
        if (!baseSk) return '';
        const effSk = hero ? getEffectiveSkillForHero(hero, baseSk) : baseSk;
        const vis = this._getSkillVisual(effSk);
        const lvTxt =
          effSk.type === 'passive'
            ? '核心被动'
            : `${effSk.type === 'ultimate' ? '终极' : '主动'} · Lv.${hero ? this.engine.party.getSkillLevel(hero, effSk.id) : 1}`;
        return `<button class="tree-skill-preview-card" type="button" data-tree-skill-detail="${effSk.id}" style="--sk-color:${vis.color}">
          <span class="tsp-ico">${vis.icon}</span>
          <span class="tsp-body">
            <span class="tsp-head"><strong>${this._escape(effSk.name)}</strong><em class="tsp-tag">${lvTxt} · 点看详情与特效 ›</em></span>
            <span class="tsp-desc">${this._escape(effSk.desc || '')}</span>
          </span>
        </button>`;
      })
      .join('');

    el.innerHTML = `
      <div class="tree-detail-backdrop" data-tree-close></div>
      <div class="tree-detail-card">
        <div class="tree-detail-head">
          <strong>${this._escape(node.name)}</strong>
          <span class="tag">${this._escape(v.branchName)} · 第 ${v.tier} 层${v.tier === 5 ? ' · 核心' : ''}</span>
          <button class="tree-detail-close" data-tree-close>✕</button>
        </div>
        <div class="tree-detail-pips">${pips}<span class="mono">${v.rank}/${maxR}</span></div>
        <div class="tree-detail-desc">${this._escape(node.desc || '')}</div>
        <div class="tree-rank-scale-pill">当前效果：<strong>${this._escape(curEffects)}</strong></div>
        ${!maxed ? `<div class="tree-rank-scale-pill next">下阶效果：<strong>${this._escape(nextEffects)}</strong></div>` : ''}
        ${skillsHtml ? `<div class="tree-skill-list">${skillsHtml}</div>` : ''}
        <div class="tree-detail-req">${this._escape(req)}</div>
        <div class="tree-detail-foot">
          <span class="hint-txt">点击下方技能卡可预览特效与详情 · 双击节点加点</span>
          <button class="mini-btn ${v.canUp && !maxed ? 'accent' : ''}" data-tree-upgrade="${node.id}" ${v.canUp && !maxed ? '' : 'disabled'}>
            ${maxed ? '已满阶' : v.canUp ? `升 1 阶 · ${cost} 点` : '条件不足'}
          </button>
        </div>
      </div>`;
    el.classList.remove('hidden');
  }

  _closeTreeNodeDetail() {
    const el = document.getElementById('m-tree-detail');
    if (el) {
      el.classList.add('hidden');
      el.innerHTML = '';
    }
    this._treeSelectedNodeId = null;
  }

  _tryUpgradeTreeNode(nodeId) {
    if (!this._treeHeroId) return;
    const res = this.engine.upgradeTalentNode(this._treeHeroId, nodeId);
    if (!res.ok) {
      this._showToast(res.reason, true);
      return;
    }
    this._showToast(`【${res.node.name}】升至 ${res.newRank}/${res.node.maxRank}`);
    const hero = this.engine.state.roster.find((h) => h.id === this._treeHeroId);
    this._treeTp = this.engine.party.getTalentPointsInfo(hero);
    this._treeBranches = this.engine.getBranchProgress(hero.id);
    this._renderSkillTreeGraph();
    const v = this._treeViewMap.get(nodeId);
    if (v) this._renderTreeNodeDetail(v);
  }

  _autoAllocateTree() {
    const hero = this.engine.state.roster.find((h) => h.id === this._treeHeroId);
    if (!hero) return;
    let guard = 0;
    while (guard++ < 40) {
      const tp = this.engine.party.getTalentPointsInfo(hero);
      if (tp.available <= 0) break;
      this._treeTp = tp;
      this._treeBranches = this.engine.getBranchProgress(hero.id);
      this._renderSkillTreeGraph();
      const candidates = [...this._treeViewMap.values()]
        .filter((v) => v.canUp && v.rank < (v.node.maxRank || 3))
        .sort((a, b) => a.x - b.x || a.tier - b.tier);
      if (!candidates.length) break;
      const res = this.engine.upgradeTalentNode(hero.id, candidates[0].node.id);
      if (!res.ok) break;
    }
    this._treeTp = this.engine.party.getTalentPointsInfo(hero);
    this._treeBranches = this.engine.getBranchProgress(hero.id);
    this._renderSkillTreeGraph();
    this._showToast('已自动加点（可随时免费重置）');
  }

  // ---- 装备与仓库：4 列图标网格 + 详情弹卡 + 容量 ----
  _renderEquipPane(state, hero, stats) {
    const info = this.engine.getWarehouseInfo();
    const cat = this.invCategory || 'all';
    const tabs = [
      { id: 'all', name: '全部', color: '#94a3b8' },
      { id: 'equip', name: '装备', color: '#f59e0b' },
      { id: 'material', name: '材料', color: '#22c55e' },
      { id: 'consumable', name: '消耗品', color: '#06b6d4' },
      { id: 'shard', name: '碎片', color: '#a855f7' },
    ];
    document.getElementById('m-eq-tabs').innerHTML = tabs
      .map(
        (t) => `<button class="eq-tab ${cat === t.id ? 'active' : ''}" style="--eq-color:${t.color}" data-eq-cat="${t.id}">${t.name}</button>`
      )
      .join('');

    const eqProfile = CLASS_EQUIP_PROFILES[hero.characterId || hero.classId];
    const eqPane = document.getElementById('m-hov-pane-equip');
    let profBanner = eqPane?.querySelector('.eq-class-profile-banner');
    if (eqPane && eqProfile) {
      if (!profBanner) {
        profBanner = document.createElement('div');
        profBanner.className = 'eq-class-profile-banner';
        eqPane.insertBefore(profBanner, document.getElementById('m-eq-gear'));
      }
      const statNames = (eqProfile.weaponStats || []).map((k) => WEAPON_PRIMARY_LABELS[k] || k).join('/');
      profBanner.innerHTML = `<span class="eq-prof-group">${this._escape(eqProfile.roleGroupName)}</span><span>武器：<strong>${this._escape(eqProfile.weaponCategory)}</strong>（${this._escape(statNames)}）</span><span>防具：<strong>${this._escape(eqProfile.armorFamilies.join('/'))}</strong></span>`;
    } else if (profBanner) {
      profBanner.remove();
    }

    document.getElementById('m-eq-gear').innerHTML = EQUIPMENT_SLOTS.map((slot) => {
      const it = hero.equipment[slot.id];
      return `<button class="eq-gear-slot ${it ? 'filled' : ''}" data-gear-slot="${slot.id}" style="border-color:${it ? it.color : 'rgba(148,163,184,.25)'}">
        <span class="eq-gear-ico">${it ? renderItemIcon(slot.id, it, hero.classId) : '＋'}</span>
        <span class="eq-gear-name">${slot.name}</span>
        ${it && it.enhanceLevel ? `<span class="eq-gear-plus">+${it.enhanceLevel}</span>` : ''}
      </button>`;
    }).join('');

    const pct = Math.min(100, (info.used / Math.max(1, info.cap)) * 100);
    document.getElementById('m-eq-cap-text').textContent = `${info.used}/${info.cap}${info.overflow ? ` · 待处理 ${info.overflow}` : ''}`;
    const fill = document.getElementById('m-eq-cap-fill');
    fill.style.width = `${pct}%`;
    fill.classList.toggle('full', info.full);
    const warn = document.getElementById('m-eq-cap-warn');
    warn.classList.toggle('hidden', !info.full && info.overflow === 0);
    warn.textContent = info.full ? '已满' : info.overflow ? `待处理 ${info.overflow}` : '';
    const claimAll = document.getElementById('m-eq-claim-all');
    claimAll.classList.toggle('hidden', info.overflow === 0);
    claimAll.textContent = `领取全部 (${info.overflow})`;

    const entries = [];
    for (const it of state.inventory) {
      entries.push({ kind: 'equip', key: `eq:${it.id}`, item: it, name: it.name.replace(/ Lv\..*$/, ''), sub: it.slotName, icon: renderItemIcon(it.slot, it), color: it.color, qty: 1, locked: Boolean(it.locked) });
    }
    for (const it of state.overflow || []) {
      entries.push({ kind: 'overflow', key: `ov:${it.id}`, item: it, name: it.name.replace(/ Lv\..*$/, ''), sub: it.slotName, icon: renderItemIcon(it.slot, it), color: '#ef4444', qty: 1, locked: Boolean(it.locked) });
    }
    for (const [id, qty] of Object.entries(state.materials || {})) {
      if (qty <= 0) continue;
      entries.push({ kind: 'material', key: `mat:${id}`, id, qty, name: MATERIALS[id]?.name || id, sub: '材料', icon: renderMaterialIcon(id), color: '#22c55e' });
    }
    for (const [id, qty] of Object.entries(state.consumables || {})) {
      if (qty <= 0) continue;
      entries.push({ kind: 'consumable', key: `con:${id}`, id, qty, name: CONSUMABLE_LIST.find((c) => c.id === id)?.name || id, sub: '消耗品', icon: renderConsumableIcon(id), color: '#06b6d4' });
    }
    const shards = state.currencies.shards || 0;
    if (shards > 0) {
      entries.push({ kind: 'shard', key: 'shard', qty: shards, name: '英雄碎片', sub: '抽卡资源', icon: '<img class="eq-icon-img" src="../assets/pixel/ui/shard.png" alt="shard">', color: '#a855f7' });
    }
    this._eqEntries = entries;

    const shown = cat === 'all' ? entries : entries.filter((e) => e.kind === cat || (cat === 'equip' && e.kind === 'overflow'));
    document.getElementById('m-eq-grid').innerHTML = shown.length
      ? shown
          .map(
            (e) => {
              const sel = this.batchSelected?.has(e.key) ? 'selected' : '';
              const locked = e.locked ? 'locked' : '';
              return `<button class="eq-cell ${sel} ${locked}" style="border-color:${e.color}" data-eq-key="${e.key}" data-locked="${e.locked ? 1 : 0}">
                <span class="eq-cell-ico">${e.icon}</span>
                <span class="eq-cell-name">${this._escape(e.name)}</span>
                ${e.qty > 1 ? `<span class="eq-cell-qty">${formatNum(e.qty, 0)}</span>` : ''}
                ${e.kind === 'overflow' ? '<span class="eq-cell-tag">待</span>' : ''}
                ${e.locked ? '<span class="eq-cell-lock">🔒</span>' : ''}
              </button>`;
            }
          )
          .join('')
      : '<div class="eq-empty">该分类暂无物品</div>';

    this.batchSelected = this.batchSelected || new Set();
    const batchPanel = document.getElementById('m-eq-batch-panel');
    const normalBar = document.getElementById('m-eq-bottom-bar');
    batchPanel.classList.toggle('hidden', !this.batchMode);
    normalBar.classList.toggle('hidden', Boolean(this.batchMode));
    if (this.batchMode) {
      const counts = {};
      for (const it of state.inventory) if (!it.locked) counts[it.rarity] = (counts[it.rarity] || 0) + 1;
      document.getElementById('m-eq-rarity-chips').innerHTML = ITEM_RARITIES.map(
        (r) => `<button class="eq-rarity-chip" style="--rc:${r.color}" data-rarity="${r.id}">${r.name} ${counts[r.id] || 0}</button>`
      ).join('');
      document.getElementById('m-eq-batch-confirm').textContent = `分解选中 (${this.batchSelected.size})`;
    }
  }

  _affixQuality(mod) {
    const level = affixLevel(mod);
    if (!level) return {color:'#93c5fd', label:'词条'};
    return {color:ITEM_RARITIES[level - 1].color, label:`Lv.${level}`};
  }

  _openItemDetail(entry) {
    if (!entry) return;
    const el = document.getElementById('m-item-detail');
    if (!el) return;
    const hero = this.engine.state.roster.find((h) => h.id === this.selectedHeroId);
    const heroStats = hero ? this.engine.stats.heroStatsMap?.[hero.id] : null;
    let icon = entry.icon;
    let sub = entry.sub || '';
    let body = '';
    let actions = '';
    let lockBadge = '';

    if (entry.kind === 'equip' || entry.kind === 'overflow' || entry.kind === 'equipped') {
      const it = entry.item;
      const cur = hero?.equipment?.[it.slot];
      const sc = hero ? calcItemScore(it, hero.classId, heroStats, hero.level) : 0;
      const curSc = cur ? calcItemScore(cur, hero.classId, heroStats, hero.level) : 0;
      const diff = sc - curSc;
      const tLevel = Math.max(1, Math.floor((it.itemLevel || 1) / 10) + 1);
      sub = `${it.slotName} · T${tLevel} · ${it.rarityName || it.rarity}`;
      const template = gearById[it.templateId];
      const main = it.modifiers.filter(m=>m.isPrimary || m.isFixed);
      sub += ' · ' + gearLabel(template);
      const affixes = (it.modifiers || []).filter((m) => !m.isPrimary && !m.isFixed);
      const rarityCfg = ITEM_RARITIES.find((r) => r.id === it.rarity);
      const maxAffix = rarityCfg ? rarityCfg.affixCount : affixes.length;
      const primaryHtml = main.map(m=>`<div class="item-main-stat"><span>${m.isFixed?'固有特性':'主属性'}</span><strong>${this._formatMods({...it,modifiers:[m]})}</strong></div>`).join('');
      const affixHtml = affixes
        .map((m) => {
          const q = this._affixQuality(m);
          const label = this._formatMods({...it,modifiers:[m]});
          return `<div class="item-affix"><span class="affix-dot" style="background:${q.color}"></span><span>${label}</span><span class="affix-tag" style="color:${q.color}">[${q.label}]</span></div>`;
        })
        .join('');
      const gems = (it.gems || []).filter(Boolean).length
        ? (it.gems || []).filter(Boolean).map((g) => GEMS[g]?.name || g).join(' / ')
        : '<span class="hint-txt">空槽</span>';
      const socketHtml = `<div class="item-sockets"><span>宝石槽</span><div>${gems}</div><span class="mono">${(it.gems || []).filter(Boolean).length}/${it.sockets || 0}</span></div>`;
      const compareHtml =
        cur && cur.id !== it.id
          ? `<div class="item-compare">
              <div class="item-sec-title">对比 · 已装备</div>
              <div class="item-compare-row"><span style="color:${cur.color}">${this._escape(cur.name)}</span><span class="mono">评分 ${formatNum(curSc, 0)}</span></div>
              <div class="item-compare-mods mono">${this._formatMods(cur)}</div>
              <div class="item-compare-diff ${diff >= 0 ? 'delta-pos' : 'delta-neg'}">${diff >= 0 ? '+' : ''}${formatNum(diff, 0)} 评分</div>
            </div>`
          : '';
      lockBadge = it.locked ? ' 🔒' : '';
      const slotAffixTip = SLOT_AFFIX_DESCRIPTIONS[it.slot]
        ? `<div class="item-detail-desc" style="font-size:10.5px;opacity:.85">🏷️ 词条范围：${this._escape(SLOT_AFFIX_DESCRIPTIONS[it.slot])}</div>`
        : '';
      body = `
        <div class="item-score-row"><span>评分</span><strong>${formatNum(sc, 0)}</strong><span class="${diff >= 0 ? 'delta-pos' : 'delta-neg'}">${cur ? (diff >= 0 ? '+' : '') + formatNum(diff, 0) : '未装备'}</span><span class="mono">装等 ${it.itemLevel || 1}</span></div>
        ${primaryHtml}
        ${slotAffixTip}
        <div class="item-sec-title">随机词条 (${affixes.length}/${maxAffix})</div>
        <div class="item-affix-list">${affixHtml || '<span class="hint-txt">无附加词条</span>'}</div>
        ${socketHtml}
        ${compareHtml}
        <div class="item-detail-kv"><span>分解价值</span><strong>+${formatNum(it.salvageGold || 0, 0)} 金币</strong></div>`;

      const lockBtn = `<button class="item-act" data-item-action="lock" data-item-id="${it.id}">${it.locked ? '🔓 解锁' : '🔒 锁定'}</button>`;
      if (entry.kind === 'equipped') {
        actions = `<button class="item-act accent" data-item-action="unequip" data-slot="${it.slot}">卸下</button>${lockBtn}`;
      } else if (entry.kind === 'overflow') {
        actions = `<button class="item-act accent" data-item-action="claim" data-item-id="${it.id}">领取到仓库</button>
          <button class="item-act" data-item-action="salvage-overflow" data-item-id="${it.id}">分解 +${formatNum(it.salvageGold || 0, 0)}</button>${lockBtn}`;
      } else {
        actions = `<button class="item-act accent" data-item-action="equip" data-item-id="${it.id}" ${canWear(it,hero)?'':'disabled'}>${canWear(it,hero)?'装备':'职业不符'}</button>
          <button class="item-act" data-item-action="salvage" data-item-id="${it.id}" ${it.locked ? 'disabled' : ''}>分解 +${formatNum(it.salvageGold || 0, 0)}</button>${lockBtn}`;
      }
    } else if (entry.kind === 'material') {
      body = `<div class="item-detail-desc">${MATERIALS[entry.id]?.desc || ''}</div>
        <div class="item-detail-kv"><span>持有</span><strong>${formatNum(entry.qty, 0)}</strong></div>`;
      actions = `<button class="item-act accent" data-item-action="open-forge">去工坊</button>`;
    } else if (entry.kind === 'consumable') {
      const cfg = CONSUMABLE_LIST.find((c) => c.id === entry.id);
      body = `<div class="item-detail-desc">${cfg?.desc || ''}</div>
        <div class="item-detail-kv"><span>持有</span><strong>${formatNum(entry.qty, 0)}</strong></div>`;
      actions = `<button class="item-act accent" data-item-action="use-consumable" data-item-id="${entry.id}">使用</button>`;
    } else if (entry.kind === 'shard') {
      body = `<div class="item-detail-desc">用于英雄碎片抽卡（10 碎片 / 抽）。</div>
        <div class="item-detail-kv"><span>持有</span><strong>${formatNum(entry.qty, 0)}</strong></div>`;
      actions = `<button class="item-act accent" data-item-action="open-recruit">去招募</button>`;
    }

    el.innerHTML = `
      <div class="item-detail-backdrop" data-item-close></div>
      <div class="item-detail-card">
        <div class="item-detail-head">
          <span class="item-detail-ico">${icon}</span>
          <div class="item-detail-title"><strong>${this._escape(entry.kind === 'equip' || entry.kind === 'overflow' || entry.kind === 'equipped' ? entry.item.name : entry.name)}${lockBadge}</strong><small>${this._escape(sub)}</small></div>
          <button class="item-detail-close" data-item-close>✕</button>
        </div>
        <div class="item-detail-body">${body}</div>
        <div class="item-detail-actions">${actions}<button class="item-act" data-item-close>关闭</button></div>
      </div>`;
    el.classList.remove('hidden');
  }

  _closeItemDetail() {
    const el = document.getElementById('m-item-detail');
    if (el) {
      el.classList.add('hidden');
      el.innerHTML = '';
    }
  }

  // ---- 技能图标仓库：统一使用正版 Game-icons.net 矢量图标体系（与战斗技能栏 100% 同源） ----
  _getSkillVisual(sk) {
    return resolveSkillVisual(sk, 'gi-skill-svg');
  }

  _formatSkillTargetLabel(sk) {
    if (!sk) return '';
    if (routeCores(sk.characterId).includes(sk.id)) return '三选一 · 装配后生效';
    if (sk.type === 'passive') return '常驻被动 · 始终生效';
    const map = {
      single_enemy: '敌方单体',
      all_enemies: '全体敌人',
      front_row: '敌方前排',
      back_row: '敌方后排',
      back_row_single: '敌方后排单体',
      same_column: '同列敌人',
      column_enemies: '同列敌人',
      row_enemies: '指定一排敌人',
      chain_enemies: '连锁多名敌人',
      lowest_ally: '血量最低队友',
      single_ally: '指定队友',
      ally_single: '指定队友',
      all_allies: '我方全体',
      other_allies: '其他队友',
      self: '自身',
      dead_ally: '阵亡队友',
      self_heal: '敌方单体(自回)',
    };
    return map[sk.targetType] || '敌方目标';
  }

  _renderSkillsPane(hero, stats, unlockedIds) {
    const charId = hero.characterId || hero.classId;
    const ch = CHARACTERS[charId] || CHARACTERS.shield_knight;
    const isKnightHero = charId === 'shield_knight';
    const isAssassinHero = charId === 'shadow_assassin';
    const isPathHero = hasRoutes(charId);
    const heroPaths = routes[charId];
    const curHeroPath = currentPath(hero);
    const usesRoutes = hasRoutes(charId);
    const eqAct = hero.equippedActiveIds || [];
    const eqCore = usesRoutes ? routeCore(hero) : null;
    const eqUlt = usesRoutes ? eqCore : hero.equippedUltimateId || null;
    const activePassiveId = currentPath(hero)?.passive || ch.passiveId;
    const heroCdr = stats?.cdr || 0;
    const cat = this.skillCategory || 'all';
    const unlockedSet = new Set(unlockedIds);

    // 0. 流派重做英雄专属：三流派一键切换条（圣盾骑士 / 暗影刺客）
    const skPane = document.getElementById('m-hov-pane-skills');
    let pathBar = skPane?.querySelector('.sk-path-switcher');
    if (isPathHero && heroPaths && curHeroPath && skPane) {
      if (!pathBar) {
        pathBar = document.createElement('div');
        pathBar.className = 'sk-path-switcher';
        skPane.insertBefore(pathBar, document.getElementById('m-sk-equipped'));
      }
      pathBar.innerHTML = heroPaths.map((p) => {
        const active = p.core === curHeroPath.core;
        const shortTag = (p.tag || '').split(' · ').slice(0, 2).join('·');
        return `<button class="sk-path-pill ${active ? 'active' : ''}" data-sk-path-core="${p.core}" title="${this._escape(p.tag || p.name)}">
          <strong>${this._escape(p.name)}</strong>
          <small>${this._escape(shortTag || p.shortName)}</small>
        </button>`;
      }).join('');
    } else if (pathBar) {
      pathBar.remove();
    }

    // 1. 顶部 6 格已装技能栏（1 流派/核心被动 + 4 主动 + 1 终极/流派核心）
    const renderEquippedSlot = (id, label, kind) => {
      const sk = id ? SKILLS_MAP[id] : null;
      if (!sk) {
        const emptyHint = kind === 'ultimate' ? (usesRoutes ? (isPathHero ? '流派' : 'Lv.25') : '空槽') : '空槽';
        return `<button class="sk-gear-slot ${kind}" data-sk-empty-type="${kind}" title="点击选择${kind === 'ultimate' ? (usesRoutes ? '流派核心' : '终极技能') : '主动技能'}">
          <span class="sk-slot-tag">${label}</span>
          <span class="sk-slot-empty">${kind === 'ultimate' ? '★' : '＋'}</span>
          <span class="sk-slot-name" style="color:var(--muted)">${emptyHint}</span>
        </button>`;
      }
      const vis = this._getSkillVisual(sk);
      const isNonLevelPassive = kind === 'passive' || (usesRoutes && routeCores(charId).includes(sk.id));
      const lv = isNonLevelPassive ? 0 : this.engine.party.getSkillLevel(hero, sk.id);
      return `<button class="sk-gear-slot filled ${kind}" style="--sk-color:${vis.color};border-color:${vis.color}" data-sk-equipped-id="${sk.id}" title="${this._escape(sk.name)} · 点击查看详情/升级">
        <span class="sk-slot-tag">${lv > 0 ? `${label}·L${lv}` : label}</span>
        <span class="sk-slot-ico">${vis.icon}</span>
        <span class="sk-slot-name">${this._escape(sk.name)}</span>
      </button>`;
    };
    document.getElementById('m-sk-equipped').innerHTML = [
      renderEquippedSlot(activePassiveId, isPathHero ? '被动' : (usesRoutes ? '常驻' : '核心'), 'passive'),
      ...[0, 1, 2, 3].map((i) => renderEquippedSlot(eqAct[i], `主${i + 1}`, 'active')),
      renderEquippedSlot(eqUlt, isPathHero ? '核心' : (usesRoutes ? '路线' : '终极'), 'ultimate'),
    ].join('');

    // 2. 槽位进度条 & CDR 徽章
    const totalUsed = eqAct.length + (eqUlt ? 1 : 0);
    const totalCap = MAX_EQUIPPED_ACTIVES + MAX_EQUIPPED_ULTIMATES;
    document.getElementById('m-sk-cap-text').textContent = isPathHero && curHeroPath
      ? `${curHeroPath.name} · 主 ${eqAct.length}/${MAX_EQUIPPED_ACTIVES} · 核心 1/1`
      : usesRoutes
        ? `主 ${eqAct.length}/${MAX_EQUIPPED_ACTIVES} · 路线 ${eqUlt ? 1 : 0}/1`
        : `主 ${eqAct.length}/${MAX_EQUIPPED_ACTIVES} · 终 ${eqUlt ? 1 : 0}/${MAX_EQUIPPED_ULTIMATES}`;
    const capFill = document.getElementById('m-sk-cap-fill');
    if (capFill) capFill.style.width = `${Math.min(100, (totalUsed / totalCap) * 100)}%`;
    document.getElementById('m-sk-cdr-text').textContent = `CDR ${formatPercent(heroCdr, 0)}`;

    // 3. 收集本角色全部专属技能（三流派英雄按 3 流派列出：当前流派置顶，含全部被动+核心+12 技能）
    const pathPassiveIds = isPathHero && heroPaths ? new Set(heroPaths.map((p) => p.passive)) : null;
    const orderedIds = isPathHero && heroPaths && curHeroPath
      ? (() => {
          const others = heroPaths.filter((p) => p.core !== curHeroPath.core);
          return [curHeroPath, ...others].flatMap((p) => [p.passive, p.core, ...(p.skills || [])]);
        })()
      : usesRoutes
        ? [ch.passiveId, ...(ch.activeSkillIds || []), ...routeCores(charId)]
        : [ch.passiveId, ...(ch.activeSkillIds || []), ...(ch.ultimateSkillIds || [])];

    const allSkills = orderedIds
      .map((id) => SKILLS_MAP[id])
      .filter(Boolean)
      .map((sk) => {
        const isPermanentPassive = isPathHero ? pathPassiveIds.has(sk.id) : sk.id === ch.passiveId;
        const isRouteCore = usesRoutes && routeCores(charId).includes(sk.id);
        const isUlt = sk.type === 'ultimate';
        const isPassive = isPermanentPassive;
        const isSpecialSlot = isUlt || isRouteCore;
        const unlocked = isPermanentPassive || unlockedSet.has(sk.id);
        const equipped = isPermanentPassive
          ? (isPathHero ? sk.id === activePassiveId : true)
          : isRouteCore
            ? eqCore === sk.id
            : isUlt
              ? eqUlt === sk.id
              : eqAct.includes(sk.id);
        const unlockLv = this.engine.party.getSkillUnlockLevel(charId, sk.id);
        const lv = isPermanentPassive || isRouteCore ? 0 : this.engine.party.getSkillLevel(hero, sk.id);
        return { sk, isPassive, isRouteCore, isUlt, isSpecialSlot, unlocked, equipped, unlockLv, lv };
      });

    const actCount = allSkills.filter((e) => e.sk.type === 'active').length;
    const specCount = allSkills.filter((e) => e.isSpecialSlot).length;
    const pasCount = allSkills.filter((e) => e.isPassive).length;

    // 4. 分类筛选标签
    const tabs = [
      { id: 'all', name: `全部(${allSkills.length})`, color: '#94a3b8' },
      { id: 'equipped', name: isPathHero ? '当前流派' : '已装', color: '#22c55e' },
      { id: 'active', name: `主动(${actCount})`, color: '#3b82f6' },
      { id: 'ultimate', name: isPathHero ? `核心(${specCount})` : (usesRoutes ? `路线(${specCount})` : `终极(${specCount})`), color: '#f59e0b' },
      { id: 'passive', name: isPathHero ? `被动(${pasCount})` : (usesRoutes ? `常驻(${pasCount})` : `核心(${pasCount})`), color: '#a855f7' },
    ];
    document.getElementById('m-sk-tabs').innerHTML = tabs
      .map(
        (t) => `<button class="eq-tab ${cat === t.id ? 'active' : ''}" style="--eq-color:${t.color}" data-sk-cat="${t.id}">${t.name}</button>`
      )
      .join('');

    const filtered = allSkills.filter((entry) => {
      if (cat === 'active') return entry.sk.type === 'active';
      if (cat === 'ultimate') return entry.isSpecialSlot;
      if (cat === 'passive') return entry.isPassive;
      if (cat === 'equipped') return entry.equipped;
      return true;
    });

    document.getElementById('m-sk-grid').innerHTML = filtered.length
      ? filtered
          .map(({ sk, isPassive, isRouteCore, isUlt, isSpecialSlot, unlocked, equipped, unlockLv, lv }) => {
            const vis = this._getSkillVisual(sk);
            const effSk = getEffectiveSkillForHero(hero, sk);
            const effT = sk.type === 'active' ? calcEffectiveCooldownTurns(effSk, heroCdr) : 0;
            const badgeHtml = isPassive
              ? `<span class="sk-cell-badge cap">${usesRoutes ? '常驻' : '核心'}</span>`
              : isRouteCore
                ? equipped
                  ? '<span class="sk-cell-badge eq">已选</span>'
                  : !unlocked
                    ? `<span class="sk-cell-badge lock">Lv.${unlockLv}</span>`
                    : '<span class="sk-cell-badge cap">路线</span>'
                : equipped
                  ? `<span class="sk-cell-badge eq">装·L${lv}</span>`
                  : !unlocked
                    ? `<span class="sk-cell-badge lock">Lv.${unlockLv}</span>`
                    : `<span class="sk-cell-badge lv">L${lv}</span>`;
            const rightTag = isPassive
              ? '<span class="sk-cell-cd passive">被动</span>'
              : isRouteCore
                ? '<span class="sk-cell-cd ult">核心</span>'
                : isUlt
                  ? `<span class="sk-cell-cd ult mono">${sk.epCost || 100}EP</span>`
                  : `<span class="sk-cell-cd mono">${effT}回</span>`;
            return `<button class="eq-cell sk-cell ${equipped ? 'equipped' : ''} ${isSpecialSlot ? 'ult-cell' : ''} ${unlocked ? '' : 'locked'}" style="border-color:${unlocked ? vis.color : 'rgba(148,163,184,0.28)'}" data-sk-id="${sk.id}">
              ${badgeHtml}
              ${rightTag}
              <span class="eq-cell-ico"><span class="sk-cell-emblem" style="--sk-color:${vis.color}">${vis.icon}</span></span>
              <span class="eq-cell-name">${this._escape(sk.name)}</span>
            </button>`;
          })
          .join('')
      : '<div class="eq-empty">该分类暂无技能</div>';
  }

  _openSkillDetail(skillId) {
    const baseSk = SKILLS_MAP[skillId];
    const el = document.getElementById('m-skill-detail');
    const hero = this.engine.state.roster.find((h) => h.id === this.selectedHeroId);
    if (!baseSk || !el || !hero) return;

    const charId = hero.characterId || hero.classId;
    const ch = CHARACTERS[charId] || CHARACTERS.shield_knight;
    const isKnightHero = charId === 'shield_knight';
    const isAssassinHero = charId === 'shadow_assassin';
    const isPathHero = hasRoutes(charId);
    const usesRoutes = hasRoutes(charId);
    const sk = getEffectiveSkillForHero(hero, baseSk);
    const stats = this.engine.stats.heroStatsMap?.[hero.id] || {};
    const heroCdr = stats.cdr || 0;
    const isRouteCore = usesRoutes && routeCores(charId).includes(sk.id);
    const isPassive = isPathHero ? routes[charId].some(p=>p.passive===sk.id) : sk.id === ch.passiveId;
    const isUlt = sk.type === 'ultimate';
    const isPassiveStyle = isPassive || isRouteCore;
    const canGrow =
      !isPassiveStyle &&
      (!usesRoutes || Boolean(baseSk.damageMultiplier || baseSk.shieldMaxHpRatio || baseSk.defScaling || baseSk.healAtkMultiplier));
    const resCfg = currentPath(hero)?.resource || ch.resourceConfig;
    const passiveFacts = isPassiveStyle ? getPassiveFactsForHero(hero, sk, resCfg) : null;
    const unlockLv = this.engine.party.getSkillUnlockLevel(charId, sk.id);
    const unlocked = isPassive || hero.level >= unlockLv;
    const eqAct = hero.equippedActiveIds || [];
    const eqCore = usesRoutes ? routeCore(hero) : null;
    const eqUlt = usesRoutes ? eqCore : hero.equippedUltimateId || null;
    const activePassiveId = currentPath(hero)?.passive || ch.passiveId;
    const equipped = isPassive ? sk.id === activePassiveId : isRouteCore ? eqCore === sk.id : isUlt ? eqUlt === sk.id : eqAct.includes(sk.id);
    const vis = this._getSkillVisual(sk);
    const curLv = !canGrow ? 1 : this.engine.party.getSkillLevel(hero, sk.id);
    const curMul = calcSkillLevelMultiplier(curLv);
    const nextMul = curLv < SKILL_MAX_LEVEL ? calcSkillLevelMultiplier(curLv + 1) : curMul;
    const upCheck = !canGrow ? { ok: false } : this.engine.canUpgradeSkill(hero.id, sk.id);
    const nextCost = !canGrow ? 0 : this.engine.party.getSkillUpgradeCost(hero, sk.id);
    const nextReqLv = curLv < SKILL_MAX_LEVEL ? Math.max(unlockLv, SKILL_LEVEL_REQUIREMENTS[curLv + 1] || 1) : 60;

    const statusHtml = isPassive
      ? '<span class="sk-status-pill equipped">★ 核心被动 · 始终生效</span>'
      : isRouteCore
        ? equipped
          ? '<span class="sk-status-pill equipped">✓ 当前路线核心</span>'
          : unlocked
            ? '<span class="sk-status-pill ready">已解锁 · 可切换核心</span>'
            : `<span class="sk-status-pill locked">🔒 Lv.${unlockLv} 解锁路线核心</span>`
        : equipped
          ? '<span class="sk-status-pill equipped">✓ 已装配</span>'
          : unlocked
            ? '<span class="sk-status-pill ready">已解锁 · 未装配</span>'
            : `<span class="sk-status-pill locked">🔒 Lv.${unlockLv} 解锁</span>`;

    const lvBadgeHtml = canGrow
      ? `<span class="sk-status-pill rank">Lv.${curLv}/${SKILL_MAX_LEVEL} · 倍率 ${Math.round(curMul * 100)}%${curLv < SKILL_MAX_LEVEL ? ` → ${Math.round(nextMul * 100)}%` : ' (满)'}</span>`
      : !isPassiveStyle
        ? '<span class="sk-status-pill rank">战术机制技 · 无需升级</span>'
        : '';

    const slotUsage = isPassive
      ? '固定生效'
      : isRouteCore
        ? `路线 ${eqCore ? 1 : 0}/1`
        : isUlt
          ? `终极 ${eqUlt ? 1 : 0}/${MAX_EQUIPPED_ULTIMATES}`
          : `主动 ${eqAct.length}/${MAX_EQUIPPED_ACTIVES}`;

    let scoreRowExtra = '';
    if (isRouteCore) {
      scoreRowExtra = `<span>类型 <strong>${isPathHero ? '流派核心（Lv.1 自由切换）' : 'Lv.25 路线核心被动'}</strong></span>`;
    } else if (isUlt) {
      scoreRowExtra = `<span class="mono">消耗 <strong>${sk.epCost || 100} EP</strong></span>`;
    } else if (sk.type === 'active') {
      const baseT = sk.isTurnCooldown ? (sk.cooldownTurns || 1) : calcBaseSkillCooldownTurns(sk);
      const effT = calcEffectiveCooldownTurns(sk, heroCdr);
      const cdTxt = effT < baseT ? `${effT}回合 (原${baseT})` : `${effT}回合`;
      scoreRowExtra = `<span class="mono">冷却 <strong>${cdTxt}</strong></span>`;
    } else {
      scoreRowExtra = `<span>范围 <strong>职业核心机制</strong></span>`;
    }

    // V8 技能效果标签拆解（经技能等级与技能树修正后的实际参数）
    const chips = [];
    const resName = ch.resourceConfig?.name || '职业资源';
    if (!isPassive) {
      if (sk.resourceCost) {
        const rcTxt = sk.resourceCost.consumeAll
          ? `消耗全部${resName}${sk.resourceCost.minAmount ? ` (≥${sk.resourceCost.minAmount})` : ''}`
          : `消耗 ${sk.resourceCost.amount || 0} ${resName}`;
        chips.push({ cls: 'debuff', txt: rcTxt });
      }
      if ((sk.resourceGain || 0) > 0) chips.push({ cls: 'buff', txt: `获得 +${sk.resourceGain} ${resName}` });
      if ((sk.epGain || 0) > 0) chips.push({ cls: 'buff', txt: `获得 +${sk.epGain} EP` });
    }
    for (const ef of sk.effects || []) {
      const mulPct = Math.round((ef.multiplier || 0) * 100);
      if (ef.type === 'damage') {
        chips.push({ cls: 'dmg', txt: `${ef.damageType === 'magical' ? '法伤' : '物攻'} ${mulPct}%` });
        if ((ef.armorPen || 0) > 0) chips.push({ cls: 'debuff', txt: `穿透 ${Math.round(ef.armorPen * 100)}%` });
        if ((ef.defScaling || 0) > 0) chips.push({ cls: 'shield', txt: `+防御 ${Math.round(ef.defScaling * 100)}%` });
        if ((ef.executeThreshold || 0) > 0) chips.push({ cls: 'dmg', txt: `<${Math.round(ef.executeThreshold * 100)}%血 增伤+${Math.round((ef.executeBonus || 0) * 100)}%` });
      } else if (ef.type === 'multi_hit_damage') {
        chips.push({ cls: 'dmg', txt: `${ef.hits || 2}段 × ${mulPct}%` });
      } else if (ef.type === 'heal') {
        const parts = [];
        if (mulPct > 0) parts.push(`${mulPct}%法伤`);
        if ((ef.maxHpRatio || 0) > 0) parts.push(`${Math.round(ef.maxHpRatio * 100)}%最大生命`);
        chips.push({ cls: 'heal', txt: `治疗 ${parts.join(' + ') || ''}` });
      } else if (ef.type === 'heal_over_time') {
        chips.push({ cls: 'heal', txt: `持续治疗 ${mulPct}%法伤 × ${ef.turns || 3}回合` });
      } else if (ef.type === 'shield') {
        const parts = [];
        if ((ef.maxHpRatio || 0) > 0) parts.push(`${Math.round(ef.maxHpRatio * 100)}%生命`);
        if (mulPct > 0) parts.push(`${mulPct}%法伤`);
        chips.push({ cls: 'shield', txt: `护盾 ${parts.join(' + ')}` });
      } else if (ef.type === 'taunt') {
        chips.push({ cls: 'buff', txt: `嘲讽 ${ef.turns || 2}回合` });
      } else if (ef.type === 'damage_redirect') {
        chips.push({ cls: 'shield', txt: `分担伤害 ${Math.round((ef.ratio || 0.5) * 100)}%` });
      } else if (ef.type === 'counter_attack') {
        chips.push({ cls: 'dmg', txt: `反击 ${ef.charges || 2}次` });
      } else if (ef.type === 'stat_buff') {
        chips.push({ cls: 'buff', txt: `${ef.label || '属性增益'} (${ef.turns || 2}回合)` });
      } else if (ef.type === 'stat_debuff') {
        chips.push({ cls: 'debuff', txt: `${ef.label || '属性削弱'} (${ef.turns || 2}回合)` });
      } else if (ef.type === 'damage_reduction') {
        chips.push({ cls: 'shield', txt: `减伤 ${Math.round((ef.value || 0) * 100)}%` });
      } else if (ef.type === 'damage_amplification') {
        chips.push({ cls: 'debuff', txt: `易伤 +${Math.round((ef.value || 0) * 100)}%` });
      } else if (ef.type === 'revive') {
        chips.push({ cls: 'heal', txt: `复活 ${Math.round((ef.hpRatio || 0.25) * 100)}%生命 (限1次/场)` });
      } else if (ef.type === 'death_prevention') {
        chips.push({ cls: 'buff', txt: `免死保护 (限1次/场)` });
      } else if (ef.type === 'energy_gain') {
        chips.push({ cls: 'buff', txt: `回复 +${ef.amount || 25} EP` });
      } else if (ef.type === 'cooldown_reduce') {
        chips.push({ cls: 'buff', txt: `冷却 -${ef.amount || 1}回合` });
      }
    }

    // 核心被动：把「一段描写」拆成常驻属性 / 触发规则 / 职业资源，避免看不出具体作用
    const passiveFactsHtml = passiveFacts
      ? `<div class="sk-passive-facts">
          ${passiveFacts.stats.length
            ? `<div class="sk-pf-row"><span class="sk-pf-tag stat">常驻</span><div class="sk-pf-vals">${passiveFacts.stats.map((s) => `<span class="sk-mech-chip buff">${this._escape(s)}</span>`).join('')}</div></div>`
            : ''}
          ${passiveFacts.triggers.map((t) => `<div class="sk-pf-row"><span class="sk-pf-tag trigger">触发</span><div class="sk-pf-text">${this._escape(t)}</div></div>`).join('')}
          ${passiveFacts.resource ? `<div class="sk-pf-row"><span class="sk-pf-tag resource">资源</span><div class="sk-pf-text">${this._escape(passiveFacts.resource)}</div></div>` : ''}
        </div>`
      : '';

    // 升级与解锁提示
    let lockHintHtml = '';
    if (!unlocked) {
      lockHintHtml = `<div class="sk-lock-hint">🔒 角色达到 <strong>Lv.${unlockLv}</strong> 自动解锁该技能（当前 Lv.${hero.level}）</div>`;
    } else if (canGrow && curLv < SKILL_MAX_LEVEL) {
      lockHintHtml = `<div class="sk-upgrade-info mono">⬆ 技能升级 Lv.${curLv} → Lv.${curLv + 1}：倍率 +6% · 需角色 Lv.${nextReqLv} · 费用 ${formatNum(nextCost, 0)} 金币</div>`;
    }

    // 底部操作按钮：独立金币升级 + 装配/卸下/切换路线核心
    let upgradeActionHtml = '';
    if (canGrow && unlocked) {
      if (curLv >= SKILL_MAX_LEVEL) {
        upgradeActionHtml = `<button class="item-act" disabled>已满级 Lv.${SKILL_MAX_LEVEL}</button>`;
      } else {
        upgradeActionHtml = `<button class="item-act gold" data-skill-action="upgrade" data-skill-id="${sk.id}" ${upCheck.ok ? '' : 'disabled'} title="${this._escape(upCheck.reason || '')}">⬆ 升级 (${formatNum(nextCost, 0)}金)</button>`;
      }
    }

    let primaryActionHtml = '';
    let slotWarnHtml = '';
    if (isPassive || !unlocked) {
      primaryActionHtml = '';
    } else if (isRouteCore) {
      primaryActionHtml = equipped
        ? '<button class="item-act" disabled>当前路线核心</button>'
        : `<button class="item-act accent" data-skill-action="equip" data-skill-id="${sk.id}">切换为当前核心</button>`;
    } else if (equipped) {
      primaryActionHtml = `<button class="item-act danger" data-skill-action="unequip" data-skill-id="${sk.id}">卸下技能</button>`;
    } else {
      const full = !isUlt && eqAct.length >= MAX_EQUIPPED_ACTIVES;
      if (full) {
        slotWarnHtml = `<div class="sk-lock-hint">当前主动槽位已满（${slotUsage}），请先卸下一个主动技能。</div>`;
      }
      primaryActionHtml = `<button class="item-act accent" data-skill-action="equip" data-skill-id="${sk.id}" ${full ? 'disabled' : ''}>${isUlt && eqUlt ? '替换终极技' : '装配使用'}</button>`;
    }

    const vfxSpec = getSkillVfxSpec(sk.id, sk.name, 'hero');
    const isDir = isDirectionalFx(vfxSpec.fx);
    this._previewSkillId = sk.id;
    this.previewVertical = this.vfxOrientation !== 'horizontal';
    this.previewMirror = this.vfxMirror;
    const typeText = isPassive ? '核心被动' : isRouteCore ? '路线核心' : isUlt ? '终极技能' : '主动技能';
    const sub = `${typeText} · ${ch.name} · ${this._formatSkillTargetLabel(sk)}`;
    el.innerHTML = `
      <div class="item-detail-backdrop" data-skill-close></div>
      <div class="item-detail-card">
        <div class="item-detail-head">
          <span class="item-detail-ico sk-detail-ico" style="--sk-color:${vis.color}">${vis.icon}</span>
          <div class="item-detail-title">
            <strong style="color:${vis.color}">${this._escape(sk.name)}</strong>
            <small>${this._escape(sub)}</small>
          </div>
          <button class="item-detail-close" data-skill-close>✕</button>
        </div>
        <div class="item-detail-body">
          <div class="sk-preview-stage">
            <span class="sk-preview-caption">✨ 像素特效 · ${this._escape(vfxSpec.label || vfxSpec.fx)}</span>
            <canvas class="sk-preview-canvas" id="m-skill-preview-canvas"></canvas>
            <div class="sk-preview-controls">
              ${isDir ? `<button class="sk-preview-btn ${this.previewVertical ? 'active' : ''}" data-skill-orient="1" title="切换竖向/横向预览">${this.previewVertical ? '↕ 竖向' : '↔ 横向'}</button>` : ''}
              <button class="sk-preview-btn ${this.previewMirror ? 'active' : ''}" data-skill-mirror="1" title="切换水平镜像翻转">⇄ 镜像</button>
              <button class="sk-preview-btn" data-skill-replay="${sk.id}" title="重新播放技能特效">↻ 重播</button>
            </div>
          </div>
          <div class="item-score-row">${statusHtml}${lvBadgeHtml}${scoreRowExtra}<span class="mono">${slotUsage}</span></div>
          <div class="item-detail-desc">${this._escape(sk.desc || '')}</div>
          ${passiveFactsHtml}
          ${chips.length ? `<div class="sk-detail-tags">${chips.map((c) => `<span class="sk-mech-chip ${c.cls}">${this._escape(c.txt)}</span>`).join('')}</div>` : ''}
          ${lockHintHtml}
          ${slotWarnHtml}
        </div>
        <div class="item-detail-actions">${upgradeActionHtml}${primaryActionHtml}<button class="item-act" data-skill-close>关闭</button></div>
      </div>`;
    el.classList.remove('hidden');
    if (isPassiveStyle) {
      // 核心被动/路线核心没有施放动作，不需要像素特效预览；突出机制说明
      el.querySelector('.sk-preview-stage')?.remove();
    } else {
      this._refreshSkillPreview(sk.id);
    }
  }

  _refreshSkillPreview(skillId) {
    const sk = SKILLS_MAP[skillId];
    const canvas = document.getElementById('m-skill-preview-canvas');
    if (sk && canvas && this.skillPreview) {
      this.skillPreview.play(canvas, getSkillVfxSpec(sk.id, sk.name, 'hero'), {
        vertical: this.previewVertical,
        mirror: this.previewMirror,
      });
    }
  }

  _closeSkillDetail() {
    this._previewSkillId = null;
    this.skillPreview?.stop();
    const el = document.getElementById('m-skill-detail');
    if (el) {
      el.classList.add('hidden');
      el.innerHTML = '';
    }
  }

  // ==================== 4. 工坊页（锻造 + 宝石钻孔 + 装备融合） ====================
  _closeForgeOverlay() {
    if (!this.forgeTrigger) return;
    document.getElementById('m-forge-overlay').classList.add('hidden');
    const forge = document.getElementById('mtab-forge');
    delete forge.dataset.tool;
    forge.inert = false;
    this.forgeTrigger.focus({ preventScroll: true });
    this.forgeTrigger = null;
  }

  _handleMerge(btn) {
    const { forgeOpen, material, remove, rarity, page, combine } = btn.dataset;
    const state = this.engine.state;
    const available = state.inventory.filter(it => !it.locked);
    if (forgeOpen) {
      this.mergeFocus = 0;
      this.mergeIds = [];
      this.mergePage = 0;
      const options = ITEM_RARITIES.slice(0, -1);
      const count = r => available.filter(it => it.rarity === r.id).length;
      this.mergeRarity = (options.find(r => count(r) >= MERGE_CONFIG.REQUIRED_COUNT)
        || options.find(r => count(r)) || options[0]).id;
    } else if (rarity && rarity !== this.mergeRarity) {
      this.mergeRarity = rarity;
      this.mergeIds = [];
      this.mergePage = 0;
    } else if (btn.dataset.focus !== undefined) {
      this.mergeFocus = Number(btn.dataset.focus);
    } else if (material || remove) {
      const id = material || remove;
      const index = this.mergeIds.indexOf(id);
      if (index >= 0) {
        this.mergeIds[index] = null;
        this.mergeFocus = index;
      } else if (this.mergeFocus >= 0) {
        this.mergeIds[this.mergeFocus] = id;
        this.mergeFocus = -1;
      }
    } else if (page) {
      this.mergePage += Number(page);
    } else if (combine) {
      const result = this.engine.mergeInventoryByRarity(this.mergeRarity, this.mergeIds);
      if (result.ok) {
        this.mergeIds = [];
        this._showToast(`升品成功 · ${result.item.name} · ${result.placed.heroName || '已放入背包'}`);
      } else this._showToast(result.reason, true);
    }
    this._renderForgeTab(this.engine.getSnapshot());
  }

  _renderMerge(state) {
    const options = ITEM_RARITIES.slice(0,-1);
    const available = state.inventory.filter(it => !it.locked);
    const items = available.filter(it => it.rarity === this.mergeRarity);
    const selected = Array.from({length:MERGE_CONFIG.REQUIRED_COUNT}, (_,i) =>
      items.find(it => it.id === this.mergeIds[i]));
    this.mergeIds = selected.map(it => it?.id || null);
    if (this.mergeFocus < 0 || selected[this.mergeFocus]) this.mergeFocus = selected.findIndex(it => !it);
    const plan = this.engine.forge.previewMerge(state, this.mergeRarity, this.mergeIds.filter(Boolean));
    const canPay = plan.ok && state.currencies.gold >= plan.goldCost;
    const size = 6;
    const pages = Math.max(1, Math.ceil(items.length / size));
    this.mergePage = Math.max(0, Math.min(this.mergePage, pages - 1));
    const page = items.slice(this.mergePage * size, (this.mergePage+1) * size);
    const counts = options.map(r => available.filter(it => it.rarity === r.id).length);
    const sig = [this.mergeRarity, this.mergeFocus, this.mergePage, counts, this.mergeIds, plan.newIlvl, plan.goldCost, canPay,
      ...page.map(it => it.id)].join('|');
    this._renderIfChanged('smithTarget', 'merge|' + sig, () => {
      const first = selected[0];
      const next = ITEM_RARITIES[options.findIndex(r => r.id === this.mergeRarity) + 1];
      const title = first ? gearById[first.templateId]?.name || (first.slotName + ' · 随机款式') : '';
      const circles = Array.from({length:MERGE_CONFIG.REQUIRED_COUNT}, (_, i) => {
        const it = selected[i];
        const tag = ['主装备','材料Ⅰ','材料Ⅱ'][i];
        return `<button class="merge-node" aria-pressed="${this.mergeFocus === i}"
          ${it ? `data-remove="${it.id}"` : `data-focus="${i}"`} aria-label="${it ? '移除' + this._escape(it.name) : '选择' + tag}">
          ${it ? renderItemIcon(it.slot,it) : '＋'}<small>${tag}${it ? ' Lv.' + it.itemLevel : ''}</small>
        </button>`;
      }).join('');
      document.getElementById('smith-anvil').innerHTML = `
        <svg class="merge-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path d="M50 20 L18 73 H82 Z" vector-effect="non-scaling-stroke"/>
        </svg>
        ${circles}
        <div class="merge-result">
          <b>${first ? this._escape(title) : '三合一升品'}</b>
          <span>${options.find(r => r.id === this.mergeRarity).name} → <em style="color:${next.color}">${next.name}</em>${plan.ok ? ' Lv.' + plan.newIlvl : ''}</span>
        </div>`;
      document.getElementById('smith-cost').innerHTML = `
        <div>${plan.ok ? `消耗三件 · 不继承强化、宝石及词条 <span class="${canPay ? '' : 'short'}">金币 ${formatNum(plan.goldCost,0)}</span>`
          : '主装备决定款式 · 点圆圈选位或移除'}</div>
        <div class="smith-actions">
          <button class="smith-action" data-combine="1" ${canPay ? '' : 'disabled'}>${plan.ok ? '确认升品' : '选择材料'} ${selected.filter(Boolean).length}/3</button>
          <button data-back="enhance">返回</button>
        </div>`;
      document.getElementById('merge-rack').innerHTML = `
        <div class="merge-filters">${options.map((r,i) => `<button data-rarity="${r.id}" style="color:${r.color}"
          aria-pressed="${r.id === this.mergeRarity}">${r.name} ×${counts[i]}</button>`).join('')}</div>
        <div class="smith-grid">${page.map(it => {
          const index = this.mergeIds.indexOf(it.id);
          return `<button data-material="${it.id}" aria-pressed="${index >= 0}" title="${this._escape(it.name)}"
            style="--quality:${it.color}" ${plan.ok && index < 0 ? 'disabled' : ''}>
            ${renderItemIcon(it.slot,it)}<b>${this._escape(gearById[it.templateId]?.name || it.slotName)}</b><small>${index >= 0 ? '✓ ' + (index + 1) : 'Lv.' + it.itemLevel}</small></button>`;
        }).join('') || '<span class="merge-empty">暂无该品质的可用装备</span>'}</div>
        <div class="smith-pages">
          <span>背包 · ${items.length} 件</span>
          <button data-page="-1" ${this.mergePage ? '' : 'disabled'}>‹</button>
          <span>${this.mergePage+1} / ${pages}</span>
          <button data-page="1" ${this.mergePage+1 >= pages ? 'disabled' : ''}>›</button>
        </div>`;
    });
  }

  _renderSmith(state, hero) {
    const charId = hero.characterId || hero.classId;
    const size = EQUIPMENT_SLOTS.length;
    const pages = Math.max(1, Math.ceil(state.inventory.length / size));
    this.forgePage = Math.max(0, Math.min(this.forgePage || 0, pages - 1));
    const bag = state.inventory.slice(this.forgePage * size, (this.forgePage + 1) * size);
    const previewItem = bag.find(it => it.id === this.forgeBagId);
    if (!previewItem) this.forgeBagId = null;
    const slot = EQUIPMENT_SLOTS.find(s => s.id === (previewItem?.slot || this.forgeSlot))
      || EQUIPMENT_SLOTS.find(s => hero.equipment[s.id]) || EQUIPMENT_SLOTS[0];
    const item = previewItem || hero.equipment[slot.id];
    const spec = calcEnhanceSpec(item);
    const maxed = spec.currentLevel >= ENHANCE_CONFIG.MAX_LEVEL;
    const gold = state.currencies.gold >= spec.goldCost;
    const stones = (state.materials.enhance_stone || 0) >= spec.stoneCost;
    const rackSig = [hero.id, this.forgePage, state.inventory.length, slot.id, previewItem?.id,
      ...EQUIPMENT_SLOTS.map(s => hero.equipment[s.id]), ...bag]
      .map(x => x?.id ? `${x.id}:${x.enhanceLevel}` : x).join('|');
    this._renderIfChanged('smithRack', rackSig, () => {
      document.getElementById('smith-hero').textContent = hero.name + ' ▾';
      document.getElementById('smith-count').textContent = `背包 · ${state.inventory.length} 件`;
      document.getElementById('smith-page').textContent = `${this.forgePage + 1} / ${pages}`;
      document.querySelector('#mtab-forge [data-turn="-1"]').disabled = this.forgePage === 0;
      document.querySelector('#mtab-forge [data-turn="1"]').disabled = this.forgePage + 1 >= pages;
      const cell = (s, it, fromBag) => {
        if (!it && fromBag) return '<span></span>';
        const selected = fromBag ? it === previewItem : !previewItem && s.id === slot.id;
        return `<button data-slot="${s.id}" ${fromBag ? `data-bag-id="${it.id}"` : ''}
          aria-pressed="${selected}" aria-label="${this._escape(it?.name || s.name + '空位')}"
          style="--quality:${it?.color || '#82756b'}">
          ${renderItemIcon(s.id, it, charId)}<small>${it ? '+' + (it.enhanceLevel || 0) : s.name}</small>
        </button>`;
      };
      document.getElementById('smith-worn').innerHTML = EQUIPMENT_SLOTS.map(s => cell(s, hero.equipment[s.id], false)).join('');
      document.getElementById('smith-bag').innerHTML = EQUIPMENT_SLOTS.map((_, i) => cell({id:bag[i]?.slot}, bag[i], true)).join('');
    });

    const sig = [hero.id, slot.id, item?.id, !!previewItem, spec.currentLevel, item?.enhancePity,
      item?.sockets, item?.gems, item?.modifiers?.find(m => m.isPrimary)?.value, gold, stones, state.materials.enhance_stone].join('|');
    this._renderIfChanged('smithTarget', sig, () => {
      const stats = (item?.modifiers || []).filter(m => m.isPrimary).map(m => {
        const value = lv => Math.round(m.value * (1 + lv * ENHANCE_CONFIG.PRIMARY_BONUS_PER_LEVEL));
        return `<span>${m.label || STAT_LABELS[m.stat] || m.stat} ${value(spec.currentLevel)}
          ${maxed ? '' : '<b> → ' + value(spec.nextLevel) + '</b>'}</span>`;
      }).join('');
      document.getElementById('smith-anvil').innerHTML = `
        <svg class="smith-hammer" viewBox="0 0 96 96" aria-hidden="true">
          <g transform="rotate(35 48 48)" stroke="#0b1730" stroke-width="2" stroke-linejoin="round">
            <path fill="#c69764" d="M42 25H54L56 88H40Z"/>
            <path fill="#734839" d="M40 55H56V87H40Z"/>
            <path stroke="#d79960" d="M41 60L55 56M41 68L55 64M41 76L55 72M41 84L55 80"/>
            <path fill="#8099c3" d="M11 9H31L37 14H61L68 9H85V42H68L61 37H37L31 42H11Z"/>
            <path fill="#cce4ff" d="M11 9H31L37 14H61L68 9H85L80 18H16Z"/>
            <path fill="#435780" d="M11 42L16 34H80L85 42H68L61 37H37L31 42Z"/>
            <path fill="#ffd077" d="M48 15L58 25L48 35L38 25Z"/>
          </g>
        </svg>
        <button class="smith-target" data-forge-open="${item ? 'gems' : 'craft'}" data-target="${item?.id || ''}" data-slot="${slot.id}">
          ${renderItemIcon(slot.id,item,charId)}
          <strong>${item ? this._escape(item.name) + ' +' + spec.currentLevel : slot.name + ' · 未穿戴'}</strong>
          <div>${stats || '点击选择打造款式'}</div>
          ${item ? `<small>${previewItem ? '背包' : this._escape(hero.name)} · 查看孔位 ›</small>` : ''}
        </button>`;
      const cost = document.getElementById('smith-cost');
      if (!item) {
        cost.innerHTML = `<div>从背包选择${slot.name}穿戴后强化，或定向打造</div>
          <button class="smith-action" data-forge-open="craft" data-slot="${slot.id}">打造${slot.name}</button>`;
        return;
      }
      const rate = Math.min(1, spec.baseRate + (item.enhancePity || 0));
      const action = previewItem
        ? `<button class="smith-action" data-wear="${item.id}" data-slot="${slot.id}" ${canWear(item,hero) ? '' : 'disabled'}>${canWear(item,hero) ? (hero.equipment[slot.id] ? '替换' : '穿戴') + ' · ' + this._escape(hero.name) : '职业不符'}</button>`
        : `<button class="smith-action" data-strike="${slot.id}" ${maxed || !gold || !stones ? 'disabled' : ''}>${maxed ? '已满级' : '强化至 +' + spec.nextLevel}</button>
           <button data-forge-open="enhance" data-slot="${slot.id}">洗练</button>`;
      cost.innerHTML = `<div class="smith-stats">${maxed ? '已达强化上限' : `
        <span>成功率 ${formatPercent(rate,0)}</span>
        <span class="${gold ? '' : 'short'}">金币 ${formatNum(spec.goldCost,0)}</span>
        <span class="${stones ? '' : 'short'}">强化石 ${spec.stoneCost} / ${formatNum(state.materials.enhance_stone || 0,0)}</span>`}</div>
        <div class="smith-actions">${action}</div>`;
    });
  }

  _renderGemPage(state) {
    const unlocked = isUnlocked(state,'sockets');
    const weapons = this.gemGroup === 'weapon';
    const targets = [];
    const add = (it, owner) => {
      if (it && (it.slot === 'weapon') === weapons) targets.push({it,owner});
    };
    for (const h of state.roster) {
      for (const {id} of EQUIPMENT_SLOTS) add(h.equipment[id],h.name);
    }
    for (const it of state.inventory) add(it,'背包');
    const size = 4;
    const pages = Math.max(1,Math.ceil(targets.length/size));
    const index = targets.findIndex(x => x.it.id === this.gemTargetId);
    this.gemPage = index >= 0 ? Math.floor(index/size) : Math.max(0,Math.min(this.gemPage || 0,pages-1));
    const visible = targets.slice(this.gemPage*size,(this.gemPage+1)*size);
    const item = (targets[index] || visible[0])?.it;
    this.gemTargetId = item?.id;
    const gem = GEMS[this.selectedGemId];
    const holes = item?.sockets || 0;
    const gems = item?.gems || [];
    const used = gems.filter(Boolean).length;
    const stone = 3 + holes * 2;
    const gold = Math.floor(80 * Math.pow(1.12, Math.max(0,(item?.itemLevel || 1)-1)));
    const drill = unlocked && item && !item.socketsLocked && holes < 3;
    const enough = (state.materials.enhance_stone || 0) >= stone && state.currencies.gold >= gold;
    const qty = state.gems?.[gem.id] || 0;
    const reason = !unlocked ? '5-1 解锁' : !item ? '未选装备' : gems.includes(gem.id) ? '已镶嵌'
      : !qty ? '库存不足' : used >= holes ? '无空孔' : '';
    const sig = [unlocked, weapons, this.gemPage, pages, item?.id, holes, gems.join('.'), drill, enough,
      gem.id, ...GEM_LIST.map(g => state.gems?.[g.id]), ...visible.map(x => x.it.id + x.owner)].join('|');
    this._renderIfChanged('smithGems', sig, () => {
      const colors = {ruby:'#ff5264',sapphire:'#4faaff',emerald:'#35e5b4',topaz:'#ffc24a',amethyst:'#c27aff',diamond:'#cbf2ff'};
      const jewel = id => `<svg viewBox="0 0 42 46" class="cut-gem" style="color:${colors[id]}" aria-hidden="true">
        <path fill="currentColor" d="M21 1L39 13V32L21 45L3 32V13Z"/>
        <path fill="#fff" opacity=".58" d="M3 13L21 1L12 17L3 32ZM12 17L30 17L21 1Z"/>
        <path fill="#09143e" opacity=".42" d="M3 32L12 17L21 45L30 17L39 32L21 45ZM39 13L30 17L39 32Z"/>
        <path fill="#fff" opacity=".32" d="M21 45L12 17L30 17Z"/>
      </svg>`;
      document.getElementById('smith-gems').innerHTML = `
        <section class="gem-source">
          <div class="gem-heading">
            <button data-group="weapon" aria-pressed="${weapons}">武器</button>
            <button data-group="other" aria-pressed="${!weapons}">防具与饰品</button>
            <button data-gem-page="-1" aria-label="上一页" ${this.gemPage ? '' : 'disabled'}>‹</button>
            <span>${this.gemPage+1}/${pages}</span>
            <button data-gem-page="1" aria-label="下一页" ${this.gemPage+1 < pages ? '' : 'disabled'}>›</button>
          </div>
          <div class="gem-strip">${visible.map(({it,owner}) => `
            <button data-target="${it.id}" aria-pressed="${it === item}">
              ${renderItemIcon(it.slot,it)}
              <b>${this._escape(gearById[it.templateId]?.name || it.slotName)}</b>
              <small>${this._escape(owner)} · ${it.itemLevel}级</small>
            </button>`).join('') || '<span>暂无可选装备</span>'}</div>
        </section>
        <section class="gem-sockets">
          <strong>${item ? this._escape(item.name) + ' · 孔位 ' + used + '/' + holes : '宝石孔位'}</strong>
          <div class="gem-holes">${Array.from({length:3},(_,i) => {
            const id = gems[i];
            const open = i < holes;
            const label = id ? '卸下' + GEMS[id].name : open ? '空孔 ' + (i+1) : '未钻孔';
            return `<button ${id ? 'data-eject' : 'data-hole'}="${i}" ${!open || !unlocked ? 'disabled' : ''}>
              <i>${id ? jewel(id) : open ? '＋' : '—'}</i><small>${label}</small>
            </button>`;
          }).join('')}</div>
          ${drill ? `<button data-drill="${item.id}" ${enough ? '' : 'disabled'}>钻孔 · 强化石 ${stone} · 金币 ${formatNum(gold,0)}</button>`
            : `<small>${!unlocked ? '推关至 5-1 解锁钻孔与镶嵌' : item ? '点空孔镶嵌，点已镶嵌的宝石卸下' : '先选择上方装备'}</small>`}
        </section>
        <section class="gem-store">
          <strong>宝石仓库 <small>点选查看详情</small></strong>
          <div class="gem-strip">${GEM_LIST.map(g => `
            <button data-inspect="${g.id}" aria-label="${g.name}" aria-pressed="${g.id === gem.id}">
              ${jewel(g.id)}<small>×${state.gems?.[g.id] || 0}</small>
            </button>`).join('')}</div>
          <div class="gem-detail" aria-live="polite">${jewel(gem.id)}
            <div><b style="color:${colors[gem.id]}">${gem.name}</b> · 持有 ${qty}<br>${gem.desc}</div>
            <button data-socket="1" ${reason ? 'disabled' : ''}>${reason || '镶嵌'}</button>
          </div>
        </section>`;
    });
  }

  _renderCraftPicker(state, hero) {
    const slot = this.selectedCraftSlot;
    const chosen = gearById[this.craftTemplateId];
    const currentClass = hero?.characterId || hero?.classId;
    const level = state.stage.maxUnlocked;
    const pickerSig = [slot, chosen?.id, currentClass, level].join('|');
    this._renderIfChanged('craftPicker', pickerSig, () => {
      const options = templates.filter(t => t.slot === slot);
      const owners = [...new Set(options.map(t => t.owner).filter(Boolean))];
      const owner = chosen?.owner || (owners.includes(currentClass) ? currentClass : owners[0]);
      const shown = options.filter(t => t.owner === owner);
      const categories = owners.length ? `
        <div class="craft-label">专属职业 <strong>${CHARACTERS[owner].name}</strong></div>
        <div class="craft-owners">${owners.map(id => {
          const first = options.find(t => t.owner === id);
          return `<button class="eq-cell sk-cell" aria-pressed="${id === owner}"
            data-template="${id === owner && chosen ? chosen.id : first.id}" title="${CHARACTERS[id].name}">
            ${renderHeroPortraitSvg(id, null, true)}<span>${CHARACTERS[id].name}</span></button>`;
        }).join('')}</div>` : '';
      const cards = shown.map(t => `
        <button class="eq-cell sk-cell ${chosen === t ? 'equipped' : ''}" data-template="${t.id}" aria-pressed="${chosen === t}">
          <span class="eq-cell-ico">${renderItemIcon(slot, {templateId:t.id}, t.owner)}</span>
          <b class="eq-cell-name">${t.name}</b>
          <small>${t.branch || t.family || t.pool}</small>
        </button>`).join('');
      const fixed = chosen?.fixed && gearAffixes.find(a => a.stat === chosen.fixed);
      const stats = chosen && Object.keys(chosen.shares).map(id => STAT_LABELS[id] || id).join(' / ');
      const preferred = gearAffixes.find(a => a.stat === chosen?.extra);
      const detail = chosen
        ? `${stats}${preferred ? ' · 偏好' + preferred.label + ' · 词条 Lv.1–5' : ''}${fixed ? ' · ' + fixed.label + ' +' + formatPercent(fixedValue(fixed.stat), 0) : ''}`
        : '随机款式 · 优先出战角色';
      document.getElementById('craft-picker').innerHTML = `
        ${categories}
        <div class="craft-label">装备款式
          <button class="mini-btn" data-template="" aria-pressed="${!chosen}">随机款式</button>
        </div>
        <div class="eq-grid craft-cards" style="grid-template-columns:repeat(${shown.length},1fr)">${cards}</div>
        <div class="craft-detail" aria-live="polite">
          <span class="sk-cdr-pill">装等 Lv.${level}</span>
          <strong>${chosen ? gearLabel(chosen) + ' · ' + chosen.name : '随机打造'}</strong>
          <div>${detail}</div>
        </div>`;
    });

    const tier = this.craftTier;
    const rec = calcCraftRecipe(slot, tier.id, level);
    const enoughGold = state.currencies.gold >= rec.goldCost;
    const materials = Object.entries(rec.materials);
    const recipeSig = [pickerSig, tier.id, enoughGold, ...materials.map(([id]) => state.materials[id] || 0)].join('|');
    this._renderIfChanged('mForgeCraft', recipeSig, () => {
      const ok = enoughGold && this.engine.life.hasMaterials(state, rec.materials);
      const mats = materials.map(([id, need]) => {
        const have = state.materials[id] || 0;
        return `<span class="${have >= need ? 'delta-pos' : 'delta-neg'}">${MATERIALS[id].name} ${have}/${need}</span>`;
      }).join('');
      document.getElementById('m-forge-craft-list').innerHTML = `
        <div class="craft-tiers">${CRAFT_TIERS.map(t => `
          <button class="mini-btn" style="--tier:${ITEM_RARITIES[t.minRarityIndex].color}"
            aria-pressed="${t === tier}" data-tier="${t.id}">${t.name}</button>`).join('')}</div>
        <div class="craft-materials">${mats}<span class="${enoughGold ? '' : 'delta-neg'}">金币 ${rec.goldCost}</span></div>
        <button class="eq-action-btn gold" data-mcraft="${tier.id}" ${ok ? '' : 'disabled'}>
          ${chosen ? '打造 · ' + chosen.name : '随机打造'} · 保底${ITEM_RARITIES[tier.minRarityIndex].name}
        </button>`;
    });
  }

  _renderForgeTab(snap) {
    const { state } = snap;
    this._renderUnlockBanner('m-forge-lock-banner', state, 'forge');
    const matSig = FORGE_KEY_MATS.map((id) => state.materials[id] || 0).join(',');
    this._renderIfChanged('mForgeMats', matSig, () => {
      document.getElementById('m-forge-mat-bar').innerHTML = FORGE_KEY_MATS.map((id) => {
        const m = MATERIALS[id];
        const qty = state.materials[id] || 0;
        return `<div class="forge-material"><span>${renderMaterialIcon(id)}${m.name}</span><strong style="color:${qty > 0 ? '#93c5fd' : 'var(--muted)'}">${formatNum(qty, 0)}</strong></div>`;
      }).join('');
    });

    const heroTabSig = `${this.selectedHeroId}|${state.roster.map((h) => `${h.id}:${h.level}`).join(',')}`;
    this._renderIfChanged('mForgeHeroTabs', heroTabSig, () => {
      document.getElementById('m-forge-hero-tabs').innerHTML = state.roster
        .map(
          (h) => `<button class="mini-btn ${h.id === this.selectedHeroId ? 'accent' : ''}" data-mforge-hero="${h.id}">${renderHeroPortraitSvg(h.characterId || h.classId, null, true)}${this._escape(h.name)} · Lv.${h.level}</button>`
        )
        .join('');
    });

    const hero = state.roster.find((h) => h.id === this.selectedHeroId);
    if (hero) {
      const view = this.smithView;
      const forge = document.getElementById('mtab-forge');
      forge.dataset.view = view;
      forge.querySelectorAll('.smith-tools button').forEach(b =>
        b.setAttribute('aria-pressed', String(b.dataset.forgeOpen === view)));
      for (const [id, show] of Object.entries({
        'smith-anvil': view === 'enhance' || view === 'merge',
        'smith-cost': view === 'enhance' || view === 'merge',
        'smith-standard': view === 'enhance', 'merge-rack': view === 'merge',
        'smith-craft': view === 'craft', 'smith-gems': view === 'gems',
      })) document.getElementById(id).classList.toggle('hidden', !show);
      if (view === 'merge') return this._renderMerge(state);
      if (view === 'craft') return this._renderCraftPicker(state, hero);
      if (view === 'gems') return this._renderGemPage(state);
      this._renderSmith(state, hero);
      const enhSig =
        `${hero.id}|${state.materials.enhance_stone || 0}|` +
        EQUIPMENT_SLOTS.map((slot) => {
          const it = hero.equipment[slot.id];
          if (!it) return `${slot.id}:e`;
          const sp = calcEnhanceSpec(it);
          const rf = calcReforgeCost(it);
          return `${it.id}:${it.modifiers.map(m=>m.stat+m.value)}:${sp.currentLevel}:${it.enhancePity || 0}:${state.currencies.gold >= sp.goldCost && (state.materials.enhance_stone || 0) >= sp.stoneCost ? 1 : 0}:${state.currencies.gold >= rf ? 1 : 0}`;
        }).join('|');

      this._renderIfChanged('mForgeEnh', enhSig, () => {
        document.getElementById('m-forge-enhance-list').innerHTML = EQUIPMENT_SLOTS.map((slot) => {
          const it = hero.equipment[slot.id];
          if (!it) return `<div class="m-row-card"><span class="hint-txt">${slot.name}：未穿戴</span></div>`;
          const sp = calcEnhanceSpec(it);
          const rate = Math.min(1, sp.baseRate + (it.enhancePity || 0));
          const maxed = sp.currentLevel >= ENHANCE_CONFIG.MAX_LEVEL;
          const canEnh = !maxed && state.currencies.gold >= sp.goldCost && (state.materials.enhance_stone || 0) >= sp.stoneCost;
          const rf = calcReforgeCost(it);
          const canRf = it.rarity !== 'common' && state.currencies.gold >= rf;

          return `<div class="m-row-card">
            <div class="m-row-info">
              <div class="m-row-title" style="color:${it.color}">${renderItemIcon(slot.id, it, hero.classId)}[${slot.name}] +${sp.currentLevel} ${this._escape(it.name)}${this._renderSocketPips(it)}</div>
              <div class="m-row-desc mono">${getItemLevelBand(it.itemLevel).label} · ${maxed ? '已满级 (+20)' : `石×${sp.stoneCost} 金${formatNum(sp.goldCost, 0)} · 率${formatPercent(rate, 0)}`}</div>
              <div class="smith-affixes">${it.modifiers.filter(m => !m.isPrimary && !m.isFixed).map(m => {
                const q = this._affixQuality(m);
                return `<span style="color:${q.color}">${q.label} ${this._formatMods({...it,modifiers:[m]})}</span>`;
              }).join('')}</div>
            </div>
            <div class="inline-gap">
              <button class="mini-btn accent" data-menh="${slot.id}" ${canEnh ? '' : 'disabled'}>+1</button>
              <button class="mini-btn" data-mrf="${slot.id}" ${canRf ? '' : 'disabled'}>洗练<br>${formatNum(rf,0)}金</button>
            </div>
          </div>`;
        }).join('');
      });
    }

    // v7.1 同部位装备融合
    const fuseUnlocked = isUnlocked(state, 'fusion');
    document.getElementById('m-forge-fusion-meta').textContent = fuseUnlocked ? '同部位自选词条' : '第7章(7-1)解锁';

    const allItems = [];
    for (const h of state.roster) {
      for (const s of EQUIPMENT_SLOTS) {
        if (h.equipment[s.id]) allItems.push({ it: h.equipment[s.id], tag: h.name });
      }
    }
    for (const it of state.inventory) allItems.push({ it, tag: '背包' });

    if (this.fusionBaseId && !allItems.some((x) => x.it.id === this.fusionBaseId)) this.fusionBaseId = null;
    if (this.fusionFeedId && !allItems.some((x) => x.it.id === this.fusionFeedId)) this.fusionFeedId = null;

    const baseEntry = allItems.find((x) => x.it.id === this.fusionBaseId) || null;
    const sameSlotFeeds = baseEntry
      ? allItems.filter((x) => x.it.id !== baseEntry.it.id && x.it.slot === baseEntry.it.slot)
      : [];
    if (this.fusionFeedId && !sameSlotFeeds.some((x) => x.it.id === this.fusionFeedId)) this.fusionFeedId = null;
    const feedEntry = sameSlotFeeds.find((x) => x.it.id === this.fusionFeedId) || null;

    const fuseSig = `${fuseUnlocked ? 1 : 0}|${this.fusionBaseId || ''}|${this.fusionFeedId || ''}|${allItems.map((x) => x.it.id).join(',')}|${Math.floor(state.currencies.gold / 50)}`;
    this._renderIfChanged('mForgeFusion', fuseSig, () => {
      const panel = document.getElementById('m-fusion-panel');
      if (!fuseUnlocked) {
        panel.innerHTML = `<div class="empty-hint">🔒 推关至第 7 章 (7-1) 解锁同部位装备融合</div>`;
        return;
      }
      const baseOpts = [
        '<option value="">选择主装备...</option>',
        ...allItems.map(
          ({ it, tag }) =>
            `<option value="${it.id}" ${it.id === this.fusionBaseId ? 'selected' : ''}>[${tag}·${it.slotName}] ${this._escape(it.name)}</option>`
        ),
      ].join('');
      const feedOpts = [
        `<option value="">${baseEntry ? '选择同部位素材装备...' : '请先选主装备'}</option>`,
        ...sameSlotFeeds.map(
          ({ it, tag }) =>
            `<option value="${it.id}" ${it.id === this.fusionFeedId ? 'selected' : ''}>[${tag}·${it.slotName}] ${this._escape(it.name)}</option>`
        ),
      ].join('');

      let detailHtml = '<div class="empty-hint">选择两件同部位装备后，可自选最多 4 条副词条保留</div>';
      if (baseEntry && feedEntry) {
        const rIdx = (it) => Math.max(0, ITEM_RARITIES.findIndex((r) => r.id === it.rarity));
        const rA = rIdx(baseEntry.it);
        const rB = rIdx(feedEntry.it);
        const rate = Math.max(0.3, Math.min(0.85, 0.6 - Math.abs(rA - rB) * 0.1));
        const goldCost = Math.floor(
          120 * Math.pow(1.12, Math.max(0, Math.max(baseEntry.it.itemLevel, feedEntry.it.itemLevel) - 1))
        );
        const affixes = [
          ...(baseEntry.it.modifiers || []).filter((m) => !m.isPrimary && !m.isFixed).map((m) => ({ m, src: '主' })),
          ...(feedEntry.it.modifiers || []).filter((m) => !m.isPrimary && !m.isFixed).map((m) => ({ m, src: '材' })),
        ];
        const affixRows = affixes
          .map(({ m, src }, idx) => {
            const label = m.label || STAT_LABELS[m.stat] || m.stat;
            const val =
              m.mode === 'pct' || m.isFixed || m.isPrimary === false || ['cdr', 'critRate', 'critDmg', 'armorPen', 'lifesteal', 'goldBonus', 'expBonus'].includes(m.stat)
                ? `+${formatPercent(m.value, 1)}`
                : `+${formatNum(m.value, 0)}`;
            return `<label class="fusion-affix-opt">
              <input type="checkbox" data-mfuse-affix="${idx}" ${accepts(affixTemplate(baseEntry.it),m)?'':'disabled'} ${this.fusionPicks.has(idx) ? 'checked' : ''} />
              <span class="m-acc-meta">${src}</span>
              <span class="mono">${label} ${val} · ${this._affixQuality(m).label}</span>
            </label>`;
          })
          .join('');
        detailHtml = `
          <div class="turn-strip-top hint-txt mono">
            <span>自选保留副词条 (<strong data-mfuse-pick-cnt>${this.fusionPicks.size}/4</strong>)</span>
            <span>成功率 <strong style="color:#fde68a">${Math.round(rate * 100)}%</strong> · ${formatNum(goldCost, 0)}金</span>
          </div>
          <div class="fusion-affix-list">${affixRows || '<div class="empty-hint">两件装备均无副词条</div>'}</div>
          <button class="mini-btn gold-btn" style="width:100%" data-mfuse-exec="1" ${state.currencies.gold >= goldCost ? '' : 'disabled'}>
            🔗 执行装备融合 (失败消耗素材装备)
          </button>`;
      }

      panel.innerHTML = `
        <div class="fusion-select-row">
          <select data-mfuse-base="1">${baseOpts}</select>
          <select data-mfuse-feed="1" ${baseEntry ? '' : 'disabled'}>${feedOpts}</select>
        </div>
        ${detailHtml}`;
    });
  }

  // ==================== 5. 集市页（商店） ====================
  _renderShopTab(snap) {
    const { state } = snap;
    this._renderUnlockBanner('m-shop-lock-banner', state, 'shop');
    const maxStage = state.stage.maxUnlocked;

    const buySig = `${maxStage}|${SHOP_GOLD_GOODS.map((g) => (state.currencies.gold >= calcShopGoodPrice(g, maxStage) ? 1 : 0)).join('')}`;
    this._renderIfChanged('mShopBuy', buySig, () => {
      document.getElementById('m-shop-buy-list').innerHTML = SHOP_GOLD_GOODS.map((g) => {
        const price = calcShopGoodPrice(g, maxStage);
        return `<div class="m-row-card">
          <div class="m-row-info">
            <div class="m-row-title">${g.name}</div>
            <div class="m-row-desc">${g.desc}</div>
          </div>
          <button class="mini-btn accent mono" data-mbuy="${g.id}" ${state.currencies.gold >= price ? '' : 'disabled'}>${formatNum(price, 0)}</button>
        </div>`;
      }).join('');
    });

    const exSig = SHOP_EXCHANGES.map((ex) => Object.keys(ex.give).map((k) => state.materials[k] || 0).join(':')).join('|');
    this._renderIfChanged('mShopEx', exSig, () => {
      document.getElementById('m-shop-exchange-list').innerHTML = SHOP_EXCHANGES.map((ex) => {
        const can1 = this.engine.life.hasMaterials(state, ex.give);
        const giveTxt = Object.entries(ex.give)
          .map(([k, v]) => `<span class="${(state.materials[k] || 0) >= v ? 'delta-pos' : 'delta-neg'}">${MATERIALS[k].name}${state.materials[k] || 0}/${v}</span>`)
          .join('+');
        return `<div class="m-row-card">
          <div class="m-row-info">
            <div class="m-row-title">${ex.name}</div>
            <div class="m-row-desc mono">${giveTxt}</div>
          </div>
          <button class="mini-btn accent" data-mex="${ex.id}" data-times="1" ${can1 ? '' : 'disabled'}>置换</button>
        </div>`;
      }).join('');
    });

    const sellSig = `${maxStage}|${FORGE_TRADE_MATERIALS.map((m) => state.materials[m.id] || 0).join(',')}`;
    this._renderIfChanged('mShopSell', sellSig, () => {
      document.getElementById('m-shop-sell-list').innerHTML = FORGE_TRADE_MATERIALS.map((m) => {
        const own = state.materials[m.id] || 0;
        const unit = calcMaterialSellPrice(m, maxStage);
        return `<div class="m-row-card">
          <div class="m-row-info">
            <div class="m-row-title">${m.name} <span class="m-acc-meta mono">×${formatNum(own, 0)}</span></div>
            <div class="m-row-desc mono">单价 ${formatNum(unit, 0)} 金币</div>
          </div>
          <div class="inline-gap">
            <button class="mini-btn" data-msell="${m.id}" data-qty="1" ${own >= 1 ? '' : 'disabled'}>×1</button>
            <button class="mini-btn accent" data-msell="${m.id}" data-qty="all" ${own >= 1 ? '' : 'disabled'}>全卖</button>
          </div>
        </div>`;
      }).join('');
    });
  }

  // ==================== 6. 异界迷宫页（v7.8 剑与远征式走格棋盘 / 圣遗物 / 温泉复活马车） ====================
  _renderTowerTab(snap) {
    const { state, towerInfo, activeSlots } = snap;
    this._renderUnlockBanner('m-tower-lock-banner', state, 'tower');
    if (!towerInfo) return;

    const unlocked = isUnlocked(state, 'tower');
    const active = Boolean(towerInfo.active);
    const heroSig = [
      unlocked ? 1 : 0,
      active ? 1 : 0,
      towerInfo.floor,
      towerInfo.best,
      towerInfo.curses,
      towerInfo.nodesCleared,
      towerInfo.inBattle ? 1 : 0,
      towerInfo.floorCleared ? 1 : 0,
      towerInfo.pendingRelics.length,
      towerInfo.mercenaryCount,
    ].join('|');

    this._renderIfChanged('mTowerHero', heroSig, () => {
      let actionBtns = '';
      if (!active) {
        actionBtns = `<button class="mini-btn gold-btn" style="flex:1" data-mtower-enter="1" ${unlocked ? '' : 'disabled'}>${unlocked ? '🧭 进入异界迷宫' : '🔒 推关至第 6 章 (6-1) 解锁'}</button>`;
      } else {
        const parts = [];
        if (towerInfo.inBattle) {
          parts.push(`<button class="mini-btn accent" style="flex:1" data-mtower-battle="1">⚔️ 回到战斗</button>`);
        } else if (towerInfo.floorCleared) {
          parts.push(
            `<button class="mini-btn gold-btn" style="flex:1" data-mtower-advance="1" ${towerInfo.pendingRelics.length ? 'disabled' : ''}>🚪 进入第 ${towerInfo.floor + 1} 层</button>`
          );
        }
        parts.push(`<button class="mini-btn danger" data-mtower-exit="1">退出迷宫</button>`);
        actionBtns = parts.join('');
      }

      document.getElementById('m-tower-hero-card').innerHTML = `
        <div class="turn-strip-top">
          <div>
            <strong style="font-size:15px">🧭 异界迷宫</strong>
            <div class="hint-txt">走格分支探索 · 三选一遗物 · 温泉回血 / 圣坛复活 / 马车补佣兵</div>
          </div>
          <span class="m-acc-meta mono">最高 ${towerInfo.best} 层</span>
        </div>
        <div class="kpi-strip-3 mono">
          <div class="kpi-card"><small>当前层数</small><strong>${active ? `第 ${towerInfo.floor} 层` : '待进入'}</strong></div>
          <div class="kpi-card"><small>已清格 / 佣兵</small><strong>${towerInfo.nodesCleared}格 / ${towerInfo.mercenaryCount}佣</strong></div>
          <div class="kpi-card"><small>迷宫诅咒</small><strong style="color:#fca5a5">×${towerInfo.curses} (+${Math.round((towerInfo.curseMul - 1) * 100)}%)</strong></div>
        </div>
        <div class="inline-gap" style="justify-content:stretch">${actionBtns}</div>`;
    });

    // 迷宫小队实时战损状态条（血量跨格继承，方便决定走温泉/复活/马车）
    const partyStripEl = document.getElementById('m-tower-party-strip');
    const deployed = activeSlots.filter((s) => s.hero);
    const partySig = active
      ? deployed.map((s) => `${s.hero.id}:${s.hero.alive ? 1 : 0}:${Math.round(s.hero.hp)}/${Math.round(s.stats?.maxHp || 1)}`).join('|')
      : 'off';
    this._renderIfChanged('mTowerParty', partySig, () => {
      partyStripEl.classList.toggle('hidden', !active);
      if (!active) return;
      partyStripEl.innerHTML = deployed
        .map(({ hero, stats }) => {
          const pct = hero.alive ? Math.min(100, Math.round((hero.hp / Math.max(1, stats?.maxHp || 1)) * 100)) : 0;
          return `<div class="lab-hero-chip ${hero.alive ? '' : 'dead'} ${hero.isMercenary ? 'merc' : ''}">
            <div class="turn-strip-top" style="font-size:10px">
              <strong>${hero.isMercenary ? '佣·' : ''}${this._escape(hero.name.slice(0, 5))}</strong>
              <span class="mono">${hero.alive ? `${pct}%` : '💀'}</span>
            </div>
            <div class="hp-track"><div class="hp-fill ally" style="width:${pct}%"></div></div>
          </div>`;
        })
        .join('');
    });

    // 圣遗物三选一
    const pending = towerInfo.pendingRelics || [];
    const pendingSig = pending.join(',');
    this._renderIfChanged('mTowerPending', pendingSig, () => {
      const box = document.getElementById('m-tower-pending');
      box.classList.toggle('hidden', pending.length === 0);
      if (pending.length === 0) return;
      box.innerHTML = `
        <div class="turn-strip-top">
          <strong style="color:#fde68a">✨ 圣遗物三选一（本局迷宫持续叠加）</strong>
          <span class="m-acc-meta">点击选择</span>
        </div>
        <div class="relic-pick-grid">${pending
          .map((rid) => {
            const r = RELICS[rid];
            if (!r) return '';
            const rar = RELIC_RARITIES[r.rarity] || RELIC_RARITIES.common;
            return `<button class="relic-pick-btn" data-mrelic-pick="${r.id}" style="border-color:${rar.color}">
              <div>
                <div style="font-weight:700;color:${rar.color}">[${rar.name}] ${r.name}</div>
                <div class="m-row-desc">${r.desc}</div>
              </div>
              <span class="mini-btn gold-btn">选择</span>
            </button>`;
          })
          .join('')}</div>`;
    });

    // 灵魂马车三选一临时佣兵
    const wagon = towerInfo.pendingWagon || [];
    const wagonSig = wagon.map((w) => `${w.name}:${w.classId}:${w.level}`).join('|');
    this._renderIfChanged('mTowerWagon', wagonSig, () => {
      const box = document.getElementById('m-tower-wagon');
      box.classList.toggle('hidden', wagon.length === 0);
      if (wagon.length === 0) return;
      box.innerHTML = `
        <div class="turn-strip-top">
          <strong style="color:#7dd3fc">🛒 灵魂马车 · 三选一临时佣兵</strong>
          <button class="mini-btn" data-mwagon-pick="-1">跳过</button>
        </div>
        <div class="hint-txt">佣兵自带满级自由加点与专精技能，自动补位上阵（离迷宫自动遣返）</div>
        <div class="stack-xs">${wagon
          .map(
            (w, idx) => `<button class="wagon-pick-btn" data-mwagon-pick="${idx}">
              ${renderHeroPortraitSvg(w.classId, null, true)}
              <div style="flex:1;min-width:0">
                <div style="font-weight:700;color:#e0f2fe">${this._escape(w.name)} <span class="m-acc-meta mono">Lv.${w.level}</span></div>
                <div class="m-row-desc">${w.className} (${w.roleLabel}) · ${w.specFocus}</div>
              </div>
              <span class="mini-btn accent">招募</span>
            </button>`
          )
          .join('')}</div>`;
    });

    // 六层菱形六角棋盘（自下而上推进：Row 5 Boss 在顶，Row 0 起点在底）
    const boardEl = document.getElementById('m-tower-board-card');
    const reachSet = new Set(towerInfo.reachableIds || []);
    const boardSig = active && towerInfo.board
      ? [
          towerInfo.floor,
          towerInfo.currentRow,
          towerInfo.currentCol,
          towerInfo.activeNodeId || '',
          towerInfo.reachableIds.join(','),
          towerInfo.board.flat().map((n) => `${n.id}:${n.visited ? 1 : 0}:${n.cleared ? 1 : 0}`).join('|'),
        ].join('#')
      : 'off';

    this._renderIfChanged('mTowerBoard', boardSig, () => {
      boardEl.classList.toggle('hidden', !active || !towerInfo.board);
      if (!active || !towerInfo.board) return;

      const rowsTopDown = [...towerInfo.board].reverse();
      const rowsHtml = rowsTopDown
        .map((rowNodes) => {
          const rowIdx = rowNodes[0]?.row ?? 0;
          const cells = rowNodes
            .map((n) => {
              const isReach = reachSet.has(n.id);
              const isCur = n.row === towerInfo.currentRow && n.col === towerInfo.currentCol;
              const isPastMissed = n.row <= towerInfo.currentRow && !n.visited;
              const badge = isCur ? '🚩' : n.cleared ? '✓' : isReach ? '▶' : '';
              const subTxt = n.cleared
                ? '已通关'
                : isReach
                  ? '点击前往'
                  : n.type === 'fountain'
                    ? '回血50%'
                    : n.type === 'revive'
                      ? '复活/药水'
                      : n.type === 'wagon'
                        ? '三选佣兵'
                        : `Lv.${n.stage}`;
              return `<button class="lab-node-btn type-${n.type} ${isReach ? 'reachable' : ''} ${isCur ? 'current' : ''} ${n.cleared ? 'cleared' : ''} ${isPastMissed ? 'dimmed' : ''}" data-mlab-node="${n.id}" ${isReach ? '' : 'disabled'}>
                ${badge ? `<span class="lab-node-badge">${badge}</span>` : ''}
                <span class="lab-node-ico">${renderLabNodeIcon(n.type)}</span>
                <span class="lab-node-name">${n.name}</span>
                <span class="lab-node-sub mono">${subTxt}</span>
              </button>`;
            })
            .join('');
          return `<div class="lab-board-row" data-lab-row="${rowIdx}">${cells}</div>`;
        })
        .join('');

      const statusTip =
        pending.length > 0
          ? '✨ 请先在上方完成圣遗物三选一'
          : wagon.length > 0
            ? '🛒 请先在上方选择马车临时佣兵'
            : towerInfo.inBattle
              ? '⚔️ 当前正在战斗中，可点击上方「回到战斗」'
              : towerInfo.floorCleared
                ? `👑 第 ${towerInfo.floor} 层首领已击败！可进入下一层`
                : towerInfo.currentRow < 0
                  ? '👇 从底部起点选择一个高亮格子开始探索迷宫'
                  : '👆 点击上方高亮相连的格子继续向首领推进';

      boardEl.innerHTML = `
        <div class="turn-strip-top">
          <strong>🗺️ 第 ${towerInfo.floor} 层棋盘 (自下而上推进)</strong>
          <span class="m-acc-meta mono">行 ${Math.max(0, towerInfo.currentRow + 1)}/6</span>
        </div>
        <div class="hint-txt">${statusTip}</div>
        <div class="lab-board-wrap">${rowsHtml}</div>`;
    });

    // 本局已选圣遗物
    document.getElementById('m-acc-relics-meta').textContent = `${towerInfo.relics.length} 件`;
    this._renderIfChanged('mTowerRelics', towerInfo.relics.join(','), () => {
      document.getElementById('m-tower-relics-list').innerHTML =
        towerInfo.relics.length === 0
          ? '<div class="empty-hint">暂无本局圣遗物（每次击败迷宫守卫即可三选一）</div>'
          : towerInfo.relics
              .map((rid) => {
                const r = RELICS[rid];
                if (!r) return '';
                const rar = RELIC_RARITIES[r.rarity] || RELIC_RARITIES.common;
                return `<div class="m-row-card">
                  <div class="m-row-info">
                    <div class="m-row-title" style="color:${rar.color}">[${rar.name}] ${r.name}</div>
                    <div class="m-row-desc">${r.desc}</div>
                  </div>
                </div>`;
              })
              .join('');
    });

    // 永久神器库
    const ownedArts = new Set(towerInfo.artifacts || []);
    document.getElementById('m-acc-artifacts-meta').textContent = `${ownedArts.size}/${ARTIFACT_LIST.length}`;
    this._renderIfChanged('mTowerArts', [...ownedArts].join(','), () => {
      document.getElementById('m-tower-artifacts-list').innerHTML = ARTIFACT_LIST.map((art) => {
        const has = ownedArts.has(art.id);
        return `<div class="m-row-card" style="opacity:${has ? 1 : 0.5}">
          <div class="m-row-info">
            <div class="m-row-title" style="color:${has ? '#fde68a' : 'var(--muted)'}">${has ? '👑 ' : '🔒 '}${art.name}</div>
            <div class="m-row-desc">${art.desc}</div>
          </div>
          <span class="m-acc-meta">${has ? '已激活' : '未获得'}</span>
        </div>`;
      }).join('');
    });
  }

  _renderUnlockBanner(elId, state, unlockKey) {
    const el = document.getElementById(elId);
    if (!el) return;
    const info = getUnlockInfo(state, unlockKey);
    el.classList.toggle('hidden', info.unlocked);
    if (!info.unlocked) {
      const targetCode = parseStageIndex(info.stage).code;
      el.innerHTML = `<span>🔒 【${info.name}】需推关至 ${targetCode} 解锁（还差 ${info.remaining} 关）</span><span class="mono">${info.desc}</span>`;
    }
  }

  _renderSocketPips(item) {
    const total = item?.sockets || 0;
    if (total <= 0) return '';
    const used = (item.gems || []).filter(Boolean).length;
    const pips = Array.from({ length: total }, (_, i) => (item.gems?.[i] ? '●' : '○')).join('');
    return `<span class="socket-pips" style="color:${used > 0 ? '#e879f9' : '#94a3b8'}" title="宝石孔位 ${used}/${total}">${pips}</span>`;
  }

  _renderSettingsSheet(snap) {
    const t = snap.state.statsTracker;
    const rows = [
      ['挂机时长', formatDuration(snap.state.meta.playTimeSeconds)],
      ['总击杀', formatNum(t.totalKills, 0)],
      ['大关通关', formatNum(t.bossKills, 0)],
      ['试炼塔最高', `${snap.state.tower?.best || 0} 层`],
      ['扫荡 / 抽卡', `${snap.sweepCount || 0} / ${t.gachaPulls || 0}`],
      ['倒地/团灭', `${t.heroDeaths}/${t.partyWipes}`],
      ['累计伤害', formatNum(t.totalDamageDealt, 1)],
      ['累计金币', formatNum(t.totalGoldEarned, 0)],
    ];
    document.getElementById('m-tracker-grid').innerHTML = rows
      .map(([k, v]) => `<div class="sheet-kv-item"><span>${k}</span><strong>${v}</strong></div>`)
      .join('');
    for (const opt of OPTION_META) {
      const cb = document.querySelector(`#m-options-panel input[data-mopt="${opt.key}"]`);
      if (cb) cb.checked = Boolean(snap.state.options[opt.key]);
    }
    this._renderBattleCfgOverlay(snap);
  }

  // ==================== 敌方详细属性与技能浮层卡 (Enemy Detail Card) ====================
  _openEnemyDetail(enemyUid) {
    const el = document.getElementById('m-enemy-detail');
    if (!el) return;
    const snap = this.engine.getSnapshot();
    const enemy = (snap.enemies || []).find((e) => e.uid === enemyUid);
    if (!enemy) {
      this._closeEnemyDetail();
      return;
    }
    const isTargeted = snap.turnState?.selectedTargetEnemyUid === enemy.uid;
    const hpPct = Math.min(100, (enemy.hp / Math.max(1, enemy.maxHp)) * 100);
    const cleanName = String(enemy.name || '').replace(/^\[队长\]\s*/, '');
    const formLabel = enemy.formation?.label || '前排';
    const dmgMulPct = Math.round(((enemy.formation?.dmgDealtMul || 1) - 1) * 100);
    const takenMulPct = Math.round(((enemy.formation?.dmgTakenMul || 1) - 1) * 100);
    const intent = enemy.nextIntent || { type: 'attack', label: '普通攻击', skillName: '普攻' };
    const intentText = intent.skillName && intent.skillName !== '普攻'
      ? `${intent.label} · 即将施放【${intent.skillName}】`
      : `${intent.label}`;

    const debuffs = [];
    for (const st of enemy.statuses || []) {
      debuffs.push(`${st.icon || '✦'} ${st.name}${st.stacks > 1 ? ` ×${st.stacks}` : ''} (${st.remainingTurns}回)`);
    }
    if ((enemy.dots || []).length > 0 && !(enemy.statuses || []).some((s) => s.category === 'dot')) debuffs.push(`☠️ 持续伤害 ×${enemy.dots.length}`);
    if ((enemy.defDownTimer || 0) > 0 && !(enemy.statuses || []).some((s) => s.statusId === 'def_down')) debuffs.push(`🛡️ 破甲 -${Math.round((enemy.defDownPct || 0) * 100)}% (${enemy.defDownTimer}回)`);
    if ((enemy.atkDownTimer || 0) > 0 && !(enemy.statuses || []).some((s) => s.statusId === 'atk_down')) debuffs.push(`⚔️ 降攻 -${Math.round((enemy.atkDownPct || 0) * 100)}% (${enemy.atkDownTimer}回)`);
    if ((enemy.healBlockTimer || 0) > 0 && !(enemy.statuses || []).some((s) => s.statusId === 'grievous_wound')) debuffs.push(`🚫 禁疗 (${enemy.healBlockTimer}回)`);
    const resistInfo = [];
    if ((enemy.effectResist || 0) > 0) resistInfo.push(`效抗 ${Math.round(enemy.effectResist * 100)}%`);
    if ((enemy.controlResist || 0) > 0) resistInfo.push(`控抗 ${Math.round(enemy.controlResist * 100)}%`);
    if ((enemy.statusImmunities || []).length > 0) resistInfo.push(`免疫: ${enemy.statusImmunities.join('/')}`);

    const skillsHtml = (enemy.activeSkills || []).length === 0
      ? '<div class="hint-txt">仅普通攻击</div>'
      : (enemy.activeSkills || [])
          .map((sk) => {
            const vis = this._getSkillVisual(sk);
            const cd = enemy.skillCooldowns?.[sk.id] || 0;
            return `<div class="enemy-detail-skill" style="--sk-color:${vis.color}">
              <span class="eds-ico">${vis.icon}</span>
              <div class="eds-info">
                <div class="eds-head">
                  <strong>${this._escape(sk.name)}</strong>
                  <span class="eds-cd mono ${cd <= 0 ? 'ready' : ''}">${cd <= 0 ? '下回就绪' : `CD ${cd}回`}</span>
                </div>
                <div class="eds-desc">${this._escape(sk.desc || '')}</div>
              </div>
            </div>`;
          })
          .join('');

    const affix = snap.enemySquadInfo?.eliteAffix;
    const synergies = snap.enemySquadInfo?.activeSynergies || [];

    el.innerHTML = `
      <div class="item-detail-backdrop" data-enemy-close></div>
      <div class="item-detail-card enemy-detail-card">
        <div class="item-detail-head">
          ${renderEnemyEmblem(enemy.role, enemy.isBoss, enemy.classId, enemy.theme, enemy.eliteId)}
          <div class="item-detail-title">
            <strong style="color:${enemy.isBoss ? '#fde047' : '#fca5a5'}">${enemy.isBoss || enemy.isCaptain ? '★ ' : ''}${this._escape(cleanName)}</strong>
            <small>Lv.${enemy.level || Math.max(1, (enemy.stage || 1) * 2)} · ${this._escape(enemy.className || enemy.roleLabel || '敌军')} · ${this._escape(formLabel)}</small>
          </div>
          <button class="item-detail-close" data-enemy-close>✕</button>
        </div>
        <div class="item-detail-body">
          <div class="enemy-detail-hp">
            <div class="edh-row mono">
              <span>${enemy.alive ? '存活中' : '已阵亡'}</span>
              <strong>${formatNum(enemy.hp, 0)} / ${formatNum(enemy.maxHp, 0)} (${Math.round(hpPct)}%)</strong>
            </div>
            <div class="hc-bar hp"><div class="hc-fill enemy" style="width:${hpPct}%"></div></div>
          </div>
          <div class="enemy-intent-banner">
            <span>🔮 下回合意图：</span>
            <strong>${this._escape(intentText)}</strong>
          </div>
          <div class="enemy-stat-grid mono">
            <div class="es-cell"><span>攻击</span><strong>${formatNum(enemy.atk || 0, 0)}</strong></div>
            <div class="es-cell"><span>物防</span><strong>${formatNum(enemy.def || 0, 0)}</strong></div>
            <div class="es-cell"><span>魔抗</span><strong>${formatNum(enemy.magicDef ?? enemy.def ?? 0, 0)}</strong></div>
            <div class="es-cell"><span>暴击</span><strong>${formatPercent(enemy.critRate || 0, 0)}</strong></div>
            <div class="es-cell"><span>爆伤</span><strong>${formatPercent(enemy.critDmg || 1.5, 0)}</strong></div>
            ${dmgMulPct !== 0 || takenMulPct !== 0
              ? `<div class="es-cell"><span>阵位修正</span><strong>伤${dmgMulPct >= 0 ? `+${dmgMulPct}` : dmgMulPct}% / 承${takenMulPct >= 0 ? `+${takenMulPct}` : takenMulPct}%</strong></div>`
              : `<div class="es-cell"><span>棋盘坐标</span><strong>${Number.isInteger(enemy.gridRow) ? `第${enemy.gridRow + 1}行 · 第${enemy.gridCol + 1}列` : formLabel}</strong></div>`}
          </div>
          ${resistInfo.length > 0 ? `<div class="enemy-affix-note">🛡️ 抗性情报：${this._escape(resistInfo.join(' · '))}</div>` : ''}
          ${debuffs.length > 0 ? `<div class="enemy-debuff-bar">${debuffs.map((d) => `<span class="sk-mech-chip debuff">${this._escape(d)}</span>`).join('')}</div>` : ''}
          ${affix || synergies.length > 0 ? `<div class="enemy-affix-note">${affix ? `⚡ 精英词缀：<strong>${this._escape(affix.name)}</strong>（${this._escape(affix.desc || '')}）` : ''}${synergies.length ? ` · 羁绊：${synergies.map((s) => this._escape(s.name)).join(' / ')}` : ''}</div>` : ''}
          <div class="enemy-detail-skills-title">敌方技能情报</div>
          <div class="enemy-detail-skills">${skillsHtml}</div>
        </div>
        <div class="item-detail-actions">
          <button class="item-act accent" data-enemy-close>关闭</button>
        </div>
      </div>`;
    el.classList.remove('hidden');
  }

  _closeEnemyDetail() {
    const el = document.getElementById('m-enemy-detail');
    if (el) {
      el.classList.add('hidden');
      el.innerHTML = '';
    }
  }

  _buildRadarSvg(alloc) {
    const attrs = ATTRIBUTE_ALLOCATIONS;
    const n = attrs.length;
    const C = 115;
    const R = 68;
    const total = attrs.reduce((s, a) => s + (alloc?.[a.id] || 0), 0);
    const perAxis = Math.max(1, total / n);
    const ratio = (id) => Math.min(1, (alloc?.[id] || 0) / perAxis);
    const pt = (i, r) => {
      const ang = -Math.PI / 2 + (i * Math.PI * 2) / n;
      return [C + Math.cos(ang) * r, C + Math.sin(ang) * r];
    };
    const poly = (fn) =>
      Array.from({ length: n }, (_, i) => pt(i, R * fn(i)).map((v) => v.toFixed(1)).join(',')).join(' ');

    const rings = [0.25, 0.5, 0.75, 1].map((k) => `<polygon class="r-ring" points="${poly(() => k)}" />`).join('');
    const axes = Array.from({ length: n }, (_, i) => {
      const [x, y] = pt(i, R);
      return `<line class="r-axis" x1="${C}" y1="${C}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" />`;
    }).join('');
    const shape = `<polygon class="r-shape" points="${poly((i) => ratio(attrs[i].id))}" />`;
    const dots = Array.from({ length: n }, (_, i) => {
      const [x, y] = pt(i, R * ratio(attrs[i].id));
      return `<circle class="r-dot" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.8" />`;
    }).join('');
    const labels = attrs
      .map((a, i) => {
        const [x, y] = pt(i, R + 17);
        const anchor = x < C - 8 ? 'end' : x > C + 8 ? 'start' : 'middle';
        return `<text class="r-lbl" x="${x.toFixed(1)}" y="${(y - 2).toFixed(1)}" text-anchor="${anchor}">${a.name}</text>
          <text class="r-val mono" x="${x.toFixed(1)}" y="${(y + 10).toFixed(1)}" text-anchor="${anchor}">${alloc?.[a.id] || 0}</text>`;
      })
      .join('');

    return `<svg class="m-radar-svg" viewBox="0 0 230 230" role="img" aria-label="六维属性雷达图">
      ${rings}${axes}${shape}${dots}${labels}
    </svg>
    <div class="hint-txt">已投入 <strong class="mono" style="color:#fde68a">${total}</strong> 点 · 均衡分配为正六边形</div>`;
  }

  _formatMods(item) {
    const enhanceMul = 1 + (item.enhanceLevel || 0) * ENHANCE_CONFIG.PRIMARY_BONUS_PER_LEVEL;
    return (item.modifiers || [])
      .map((m) => {
        const name = (m.isFixed ? '固有·' : '') + (m.label || STAT_LABELS[m.stat] || m.stat);
        const isRate = m.mode === 'pct' || m.isFixed || m.isPrimary === false || RATE_PRIMARY_STATS.has(m.stat) || ['goldBonus', 'expBonus'].includes(m.stat);
        const valNum = m.isPrimary && enhanceMul > 1
          ? (isRate ? Math.round(m.value * enhanceMul * 1000) / 1000 : Math.round(m.value * enhanceMul))
          : m.value;
        const val = isRate ? `+${formatPercent(valNum, 1)}` : `+${formatNum(valNum, 0)}`;
        return `${name}${val}`;
      })
      .join(' / ');
  }

  _escape(str) {
    return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
}
