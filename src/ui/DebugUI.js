import { Events } from '../core/EventBus.js';
import { formatNum, formatPercent } from '../core/NumberUtils.js';
import { ENHANCE_CONFIG } from '../data/forge.js';
import { renderGameIcon, resolveSkillVisual } from '../../mobile-ui/gameIcons.js';
import { DesktopBattle } from './DesktopBattle.js';
import { DesktopHeroes } from './DesktopHeroes.js';
import { DesktopModules } from './DesktopModules.js';

const STAT_LABELS = {
  maxHp: '生命', atk: '攻击', magicAtk: '法强', def: '防御', magicDef: '魔防',
  cdr: '冷却缩减', critRate: '暴击', critDmg: '爆伤', armorPen: '穿甲',
  lifesteal: '吸血', hpRegen: '回血', goldBonus: '金币', expBonus: '经验',
};

const PREFS_KEY = 'idle_rpg_pc_prefs_v1';

/**
 * PC 桌面网页版主控制器（同时导出为 DesktopUI 与 DebugUI 保持全仓兼容）
 */
export class DesktopUI {
  constructor(engine) {
    this.engine = engine;
    this.activeTab = 'battle';
    this.selectedHeroId = null;
    this._sigs = {};
    this._renderPending = false;
    this._toastTimer = null;
    this._modalOnClose = null;
    this.prefs = this._loadPrefs();

    this._applyPrefs();
    this._mountNavIcons();

    this.battle = new DesktopBattle(this);
    this.heroes = new DesktopHeroes(this);
    this.modules = new DesktopModules(this);

    this._bindGlobalControls();
    this._subscribeEngineEvents();
    this.render(engine.getSnapshot(), true);
  }

  _loadPrefs() {
    try {
      const raw = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
      return {
        battleTheme: raw.battleTheme || 'auto',
        vfxEnabled: raw.vfxEnabled !== false,
        reduceMotion: Boolean(raw.reduceMotion),
      };
    } catch {
      return { battleTheme: 'auto', vfxEnabled: true, reduceMotion: false };
    }
  }

  _savePrefs() {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(this.prefs));
    } catch {
      // ignore storage quota errors
    }
  }

  _applyPrefs() {
    document.body?.classList.toggle('reduce-motion', Boolean(this.prefs.reduceMotion));
  }

  setPref(key, value) {
    this.prefs[key] = value;
    this._savePrefs();
    this._applyPrefs();
    this.render(this.engine.getSnapshot(), true);
  }

  setBattleTheme(themeId) {
    this.prefs.battleTheme = themeId;
    this._savePrefs();
    this.render(this.engine.getSnapshot(), true);
  }

  _mountNavIcons() {
    document.querySelectorAll('[data-nav-icon]').forEach((el) => {
      el.innerHTML = renderGameIcon(el.dataset.navIcon, 'nav-svg');
    });
    document.querySelectorAll('[data-ui-icon]').forEach((el) => {
      el.innerHTML = renderGameIcon(el.dataset.uiIcon, 'ui-svg');
    });
  }

  _bindGlobalControls() {
    document.getElementById('main-nav')?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-tab]');
      if (!btn) return;
      this.switchTab(btn.dataset.tab);
    });

    document.getElementById('speed-controls')?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-speed]');
      if (!btn) return;
      const spd = this.engine.setTimeScale(Number(btn.dataset.speed));
      document.querySelectorAll('#speed-controls button').forEach((b) =>
        b.classList.toggle('active', Number(b.dataset.speed) === spd)
      );
    });

    document.getElementById('btn-open-settings')?.addEventListener('click', () => {
      this.modules.openSettingsModal();
    });

    // 弹窗关闭与 Esc 键支持
    document.getElementById('pc-modal-close')?.addEventListener('click', () => this.closeModal());
    document.getElementById('pc-modal-backdrop')?.addEventListener('click', (e) => {
      if (e.target.id === 'pc-modal-backdrop') this.closeModal();
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const bd = document.getElementById('pc-modal-backdrop');
        if (bd && !bd.classList.contains('hidden')) {
          this.closeModal();
        } else if (this.battle._pendingSkillId) {
          this.battle.clearBattleInputState();
          this.render(this.engine.getSnapshot());
        }
      }
    });
  }

  _subscribeEngineEvents() {
    const bus = this.engine.bus;
    const schedule = () => {
      if (this._renderPending) return;
      this._renderPending = true;
      requestAnimationFrame(() => {
        this._renderPending = false;
        this.render(this.engine.getSnapshot());
      });
    };

    bus.on(Events.STATE_CHANGED, schedule);
    bus.on(Events.STATS_RECALCULATED, schedule);
    bus.on(Events.COMBAT_TURN, (e) => this.battle.onCombatTurn(e));
    bus.on(Events.COMBAT_WAVE_CLEARED, (e) => {
      if (e?.outcome === 'victory') {
        this.battle.addSystemLog(`🏆 关卡胜利！击杀 ${e.kills || 0} 名敌人`);
      }
    });
    bus.on(Events.SAVE_LOADED, ({ offlineReport } = {}) => {
      if (offlineReport && (offlineReport.gold > 0 || offlineReport.exp > 0)) {
        this.showToast(`欢迎回来！离线收益：+${formatNum(offlineReport.gold, 0)} 金币 / +${formatNum(offlineReport.exp, 0)} 经验`);
      }
    });
  }

  switchTab(tab) {
    this.activeTab = tab;
    document.querySelectorAll('#main-nav .pc-nav-btn').forEach((b) =>
      b.classList.toggle('active', b.dataset.tab === tab)
    );
    document.querySelectorAll('.pc-main > .tab-panel').forEach((p) =>
      p.classList.toggle('active', p.id === `panel-${tab}`)
    );
    this.render(this.engine.getSnapshot(), true);
  }

  openModal(title, html, onMount = null, onClose = null) {
    this.closeModal();
    const bd = document.getElementById('pc-modal-backdrop');
    const titleEl = document.getElementById('pc-modal-title');
    const bodyEl = document.getElementById('pc-modal-body');
    if (!bd || !bodyEl) return;
    if (titleEl) titleEl.textContent = title;
    bodyEl.innerHTML = html;
    this._modalOnClose = onClose;
    bd.classList.remove('hidden');
    bd.setAttribute('aria-hidden', 'false');
    if (typeof onMount === 'function') onMount(bodyEl);
  }

  closeModal() {
    if (typeof this._modalOnClose === 'function') {
      const fn = this._modalOnClose;
      this._modalOnClose = null;
      fn();
    }
    const bd = document.getElementById('pc-modal-backdrop');
    if (bd) {
      bd.classList.add('hidden');
      bd.setAttribute('aria-hidden', 'true');
    }
  }

  showToast(message, isError = false) {
    const bar = document.getElementById('toast-bar');
    if (!bar) return;
    bar.textContent = message;
    bar.classList.remove('hidden');
    bar.classList.toggle('error', Boolean(isError));
    if (this._toastTimer) clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => bar.classList.add('hidden'), 2600);
  }

  // 兼容 mobile-ui/knight.js 所需的两个方法别名
  _showToast(msg, isError = false) { this.showToast(msg, isError); }
  _escape(str) { return this.escape(str); }
  _getSkillVisual(sk) { return resolveSkillVisual(sk, 'gi-skill-svg'); }
  _renderHeroesTab(snap) { this.heroes.render(snap); }

  renderIfChanged(key, sig, fn) {
    if (this._sigs[key] === sig) return;
    this._sigs[key] = sig;
    fn();
  }

  escape(str) {
    return String(str ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
    );
  }

  formatMods(item) {
    const enhMul = 1 + (item.enhanceLevel || 0) * ENHANCE_CONFIG.PRIMARY_BONUS_PER_LEVEL;
    return (item.modifiers || [])
      .map((m) => {
        const name = (m.isFixed ? '固有·' : '') + (m.label || STAT_LABELS[m.stat] || m.stat);
        const valNum = m.isPrimary && enhMul > 1 ? Math.round(m.value * enhMul) : m.value;
        const isPct = m.mode === 'pct' || m.isFixed || m.isPrimary === false ||
          ['cdr', 'critRate', 'critDmg', 'armorPen', 'lifesteal', 'goldBonus', 'expBonus'].includes(m.stat);
        return `${name}${isPct ? `+${formatPercent(valNum, 1)}` : `+${formatNum(valNum, 0)}`}`;
      })
      .join(' / ');
  }

  render(snap, force = false) {
    if (force) this._sigs = {};
    const { state, stageConfig } = snap;

    // 顶部栏货币与关卡状态
    const stagePill = document.getElementById('top-stage-pill');
    if (stagePill) stagePill.textContent = `${stageConfig.code} · ${stageConfig.zoneName}`;
    const goldEl = document.getElementById('gold-display');
    if (goldEl) goldEl.textContent = formatNum(state.currencies.gold || 0, 0);
    const expEl = document.getElementById('exp-pool-display');
    if (expEl) expEl.textContent = formatNum(state.currencies.expPool || 0, 0);
    const shardEl = document.getElementById('shards-display');
    if (shardEl) shardEl.textContent = String(state.currencies.shards || 0);
    const stoneEl = document.getElementById('stones-display');
    if (stoneEl) stoneEl.textContent = formatNum(state.materials?.enhance_stone || 0, 0);

    // 倍速按钮状态
    const spd = snap.timeScale || this.engine.getBattleSpeed();
    document.querySelectorAll('#speed-controls button').forEach((b) =>
      b.classList.toggle('active', Number(b.dataset.speed) === spd)
    );

    // 导航红点与解锁锁头
    const hasFreePts = state.roster.some((h) => (this.engine.party.getStatPointsInfo(h)?.available || 0) > 0);
    const canGacha = (state.currencies.shards || 0) >= 10 && state.roster.length < 12;
    document.getElementById('nav-dot-heroes')?.classList.toggle('hidden', !(hasFreePts || canGacha));
    const towerUnlocked = (snap.unlocks || []).find((u) => u.id === 'tower')?.unlocked;
    document.getElementById('nav-lock-tower')?.classList.toggle('hidden', Boolean(towerUnlocked));

    // 按当前激活页签渲染
    if (this.activeTab === 'battle') this.battle.render(snap);
    else if (this.activeTab === 'heroes') this.heroes.render(snap);
    else if (this.activeTab === 'life') this.modules.renderLifeTab(snap);
    else if (this.activeTab === 'forge') this.modules.renderForgeTab(snap);
    else if (this.activeTab === 'shop') this.modules.renderShopTab(snap);
    else if (this.activeTab === 'tower') this.modules.renderTowerTab(snap);
  }
}

export { DesktopUI as DebugUI };
