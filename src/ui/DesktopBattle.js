import { formatNum, formatPercent } from '../core/NumberUtils.js';
import { SKILLS_MAP } from '../data/skills.js';
import { CONSUMABLE_LIST } from '../data/consumables.js';
import { renderCampaign } from '../../mobile-ui/campaign.js';
import {
  BATTLE_THEMES,
  resolveBackgroundTheme,
  renderTacticsArena,
  renderTurnOrderBar,
  renderActionConsole,
} from '../../mobile-ui/battleView.js';
import { BattlePixelVfxStage } from '../../mobile-ui/pixelVfx.js';
import { renderConsumableIcon, renderEnemyEmblem } from '../../mobile-ui/portraits.js';
import { chooseAlly, renderLinks } from '../../mobile-ui/knight.js';

const HOSTILE_TYPES = new Set([
  'single_enemy', 'all_enemies', 'front_row', 'back_row_single',
  'back_row', 'row_enemies', 'column_enemies', 'same_column', 'chain_enemies',
]);

const OPTION_META = [
  { key: 'autoEquip', label: '自动换装（按战力提升）' },
  { key: 'autoAdvance', label: '通关后自动推进关卡' },
  { key: 'autoChallengeBoss', label: '自动挑战大关首领' },
  { key: 'autoLevelUp', label: '自动从经验池均分升级' },
];

export class DesktopBattle {
  constructor(ui) {
    this.ui = ui;
    this.engine = ui.engine;
    this.activeIntelTab = 'log';
    this._pendingSkillId = null;
    this._hoverTargetUid = null;
    this._rangeHintSkillId = null;
    this._fieldAim = null;
    this._fieldAxis = 'column';
    this._dragCastSkillId = null;
    this._dragMoveCell = null;
    this._pressedCell = null;
    this._tacticAlert = '';
    this._tacticAlertTimer = null;
    this._lastHeroId = null;
    this._lastVfxTime = 0;
    this.roundGroups = [];
    this.maxRoundGroups = 24;

    const canvas = document.getElementById('pc-vfx-canvas');
    this.pixelVfx = canvas ? new BattlePixelVfxStage(canvas) : null;

    this._bindEvents();
  }

  _bindEvents() {
    // 选关路线与结算按钮
    document.getElementById('pc-route')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-route]');
      if (!btn || btn.disabled) return;
      const action = btn.dataset.route;
      if (action === 'formation') {
        this.ui.switchTab('heroes');
        this.ui.heroes.switchStudioTab('formation');
      } else if (['start', 'next', 'retry'].includes(action)) {
        const target = this.engine.state.stage.current + Number(action === 'next');
        if (!this.engine.challengeNode(target)) {
          this.ui.showToast('请检查关卡解锁状态与出战阵型', true);
        } else {
          this.clearBattleInputState();
        }
      } else if (action === 'sweep') {
        const res = this.engine.sweepStage();
        if (res.ok) {
          this.ui.showToast(`⚡ 扫荡完成：+${formatNum(res.gold, 0)} 金币 / +${formatNum(res.exp, 0)} 经验`);
        } else {
          this.ui.showToast(res.reason || '当前无法扫荡', true);
        }
      } else {
        this.engine.selectNode(Number(action));
      }
    });

    // 撤退返回选关
    document.getElementById('btn-retreat')?.addEventListener('click', () => {
      if (this.engine.state.tower?.active) {
        this.ui.switchTab('tower');
        return;
      }
      if (window.confirm('退出本次挑战？本关进度与未结算奖励将清空。')) {
        this.clearBattleInputState();
        this.engine.selectNode(this.engine.state.stage.current);
      }
    });

    // 托管模式三段切换（全自动 / 半自动 / 全手动）
    document.getElementById('btn-toggle-autobattle')?.addEventListener('click', () => {
      const cur = this.engine.state.options.autoBattle
        ? 'auto'
        : this.engine.state.options.semiAuto
          ? 'semi'
          : 'manual';
      const next = cur === 'auto' ? 'semi' : cur === 'semi' ? 'manual' : 'auto';
      this.engine.setBattleMode(next);
      this.clearBattleInputState();
      const tips = {
        auto: '🤖 全自动：AI 自动走位与释放技能',
        semi: '⚡ 半自动：普攻自动推进，技能就绪时暂停由你操作',
        manual: '🎮 全手动：每回合均可自由走位、普攻、放技、防御与蓄力',
      };
      this.ui.showToast(tips[next]);
    });

    // 窄屏展开/收起情报侧栏
    document.getElementById('btn-battle-drawer-toggle')?.addEventListener('click', (e) => {
      const aside = document.getElementById('pc-battle-intel');
      if (!aside) return;
      const collapsed = aside.classList.toggle('collapsed-mobile');
      e.currentTarget.setAttribute('aria-expanded', String(!collapsed));
    });

    // 迷宫横幅
    document.getElementById('pc-battle-tower-banner')?.addEventListener('click', (e) => {
      if (e.target.closest('[data-pctower-goto]')) {
        this.ui.switchTab('tower');
      } else if (e.target.closest('[data-pctower-exit]')) {
        const res = this.engine.exitTower();
        if (res.ok) this.ui.showToast('已退出异界迷宫，返回主线关卡');
      }
    });

    // 消耗品快捷栏
    document.getElementById('pc-consumables-bar')?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-cons]');
      if (!btn || btn.disabled) return;
      const res = this.engine.useConsumable(btn.dataset.cons);
      if (res.ok) this.ui.showToast(`使用【${res.cfg?.name || btn.dataset.cons}】成功`);
      else this.ui.showToast(res.reason || '当前无法使用道具', true);
    });

    // 底部左栏基础指令（攻击/防御/蓄力/托管）
    document.getElementById('pc-command-dock')?.addEventListener('click', (e) => {
      if (e.target.closest('[data-console-toggle-auto]')) {
        document.getElementById('btn-toggle-autobattle')?.click();
        return;
      }
      const btn = e.target.closest('button[data-mturn-skill]');
      if (!btn || btn.disabled) return;
      this.clearBattleInputState();
      const res = this.engine.performPlayerAction(btn.dataset.mturnSkill);
      if (!res.ok) this.ui.showToast(res.reason || '无法执行', true);
    });

    // 撤回移动
    document.getElementById('pc-btn-undo-move')?.addEventListener('click', () => {
      this.clearBattleInputState();
      const res = this.engine.undoMoveActiveHero();
      if (!res.ok) this.ui.showToast(res.reason || '当前无法撤回移动', true);
      else this.ui.render(this.engine.getSnapshot());
    });

    // 场地技多点/方向控制条
    document.getElementById('pc-field-actions')?.addEventListener('click', (e) => {
      const cmd = e.target.closest('button')?.dataset.field;
      if (!cmd) return;
      if (cmd === 'axis') {
        this._fieldAxis = this._fieldAxis === 'column' ? 'row' : 'column';
        if (this._fieldAim) this._fieldAim.axis = this._fieldAxis;
      } else if (cmd === 'reset') {
        this._fieldAim = null;
      } else {
        const res = this.engine.performPlayerAction(
          cmd === 'pass' ? '__pass__' : this._pendingSkillId,
          this._fieldAim
        );
        if (!res.ok) {
          this.flashTacticAlert(res.reason || '无法释放', this._pendingSkillId, 1800);
          return;
        }
        this.clearBattleInputState();
      }
      this.ui.render(this.engine.getSnapshot());
    });

    this._bindBoardAndSkillPointers();
    this._bindIntelSidebarEvents();
  }

  _bindBoardAndSkillPointers() {
    const resolveBoardPoint = (clientX, clientY) => {
      const cellsEl = document.getElementById('pc-tactics-cells');
      if (!cellsEl) return null;
      const rect = cellsEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const pad = 6;
      if (
        clientX < rect.left - pad || clientX > rect.right + pad ||
        clientY < rect.top - pad || clientY > rect.bottom + pad
      ) return null;
      const col = Math.min(4, Math.max(0, Math.floor(((clientX - rect.left) / rect.width) * 5)));
      const row = Math.min(5, Math.max(0, Math.floor(((clientY - rect.top) / rect.height) * 6)));
      const snap = this.engine.getSnapshot();
      const unit = (snap.grid?.units || []).find((u) => u.row === row && u.col === col) || null;
      const enemy = unit?.side === 'enemy' ? (snap.enemies || []).find((en) => en.uid === unit.id && en.alive) || null : null;
      const hero = unit?.side === 'hero' ? (snap.activeSlots || []).find((s) => s.hero?.id === unit.id && s.hero.alive)?.hero || null : null;
      return { row, col, unit, enemy, hero, snap };
    };

    const updateDragGhost = (visible, x = 0, y = 0, label = '', tag = '') => {
      const ghost = document.getElementById('pc-skill-drag-ghost');
      if (!ghost) return;
      if (!visible) {
        ghost.classList.add('hidden');
        return;
      }
      ghost.classList.remove('hidden');
      ghost.style.left = `${x}px`;
      ghost.style.top = `${Math.max(40, y - 34)}px`;
      ghost.innerHTML = `<span>${this.ui.escape(label)}</span>${tag ? `<span class="pill-badge">${this.ui.escape(tag)}</span>` : ''}`;
    };

    const executeHostileSkillAt = (sid, hit) => {
      const sk = SKILLS_MAP[sid];
      if (!sk) return false;
      if (hit?.enemy) {
        const prev = this.engine.getSkillPreview(sid, hit.enemy.uid);
        if (prev?.rangeInfo && prev.rangeInfo.targetInRange === false) {
          this.flashTacticAlert(`⚠️ 【${sk.name}】${prev.rangeInfo.reason || '距离不够'}`, sid, 2400);
          return false;
        }
        this.clearBattleInputState();
        const res = this.engine.performPlayerAction(sid, hit.enemy.uid);
        if (!res.ok) {
          this.flashTacticAlert(`⚠️ 【${sk.name}】${res.reason || '无法释放'}`, sid, 2400);
          return false;
        }
        return true;
      }
      if (sk.targetType === 'all_enemies' && hit) {
        this.clearBattleInputState();
        const res = this.engine.performPlayerAction(sid);
        if (!res.ok) {
          this.flashTacticAlert(`⚠️ 【${sk.name}】${res.reason || '无法释放'}`);
          return false;
        }
        return true;
      }
      return false;
    };

    // 技能栏：点击选择/直放 + 拖拽到敌格预览松手直放
    const skillBar = document.getElementById('pc-battle-skill-bar');
    let skillDrag = null;

    skillBar?.addEventListener('pointerdown', (e) => {
      const btn = e.target.closest('button[data-bsk-id]');
      if (!btn || btn.dataset.bskCastable !== '1') return;
      const sid = btn.dataset.bskId;
      const sk = SKILLS_MAP[sid];
      if (!sk || sk.field || !HOSTILE_TYPES.has(sk.targetType)) return;
      skillDrag = { pointerId: e.pointerId, sid, name: sk.name, startX: e.clientX, startY: e.clientY, active: false };
    });

    window.addEventListener('pointermove', (e) => {
      if (!skillDrag || e.pointerId !== skillDrag.pointerId) return;
      if (!skillDrag.active && Math.hypot(e.clientX - skillDrag.startX, e.clientY - skillDrag.startY) >= 12) {
        skillDrag.active = true;
        this._dragCastSkillId = skillDrag.sid;
        this._pendingSkillId = skillDrag.sid;
      }
      if (!skillDrag.active) return;
      const hit = resolveBoardPoint(e.clientX, e.clientY);
      if (hit?.enemy) {
        const prev = this.engine.getSkillPreview(skillDrag.sid, hit.enemy.uid);
        const ok = prev?.rangeInfo?.targetInRange !== false;
        this._hoverTargetUid = ok ? hit.enemy.uid : null;
        updateDragGhost(true, e.clientX, e.clientY, skillDrag.name, ok ? `松手释放 · ${hit.enemy.name}` : '距离不够');
      } else {
        this._hoverTargetUid = null;
        updateDragGhost(true, e.clientX, e.clientY, skillDrag.name, '拖到红框敌格释放');
      }
      this.ui.render(this.engine.getSnapshot());
    });

    window.addEventListener('pointerup', (e) => {
      if (!skillDrag || e.pointerId !== skillDrag.pointerId) return;
      const cur = skillDrag;
      skillDrag = null;
      if (!cur.active) return;
      updateDragGhost(false);
      this._dragCastSkillId = null;
      const hit = resolveBoardPoint(e.clientX, e.clientY);
      if (!executeHostileSkillAt(cur.sid, hit)) {
        this._pendingSkillId = null;
        this._hoverTargetUid = null;
      }
      this.ui.render(this.engine.getSnapshot());
    });

    skillBar?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-bsk-id]');
      if (!btn) return;
      const sid = btn.dataset.bskId;
      const sk = SKILLS_MAP[sid];
      if (!sk) return;

      if (btn.dataset.bskCastable !== '1') {
        const reason = btn.dataset.bskReason || '当前不可施放';
        const showRange = btn.dataset.bskCode === 'out_of_range';
        this.flashTacticAlert(`⚠️ 【${sk.name}】${reason}`, showRange ? sid : null, 2400);
        return;
      }

      if (chooseAlly(this.ui, sid)) {
        this._pendingSkillId = null;
        this._hoverTargetUid = null;
        return;
      }

      if (sk.field || HOSTILE_TYPES.has(sk.targetType)) {
        if (this._pendingSkillId === sid) {
          this.clearBattleInputState();
        } else {
          this._pendingSkillId = sid;
          this._hoverTargetUid = null;
          this._fieldAim = null;
          this._clearTacticAlert();
        }
        this.ui.render(this.engine.getSnapshot());
        return;
      }

      this.clearBattleInputState();
      const res = this.engine.performPlayerAction(sid);
      if (!res.ok) this.flashTacticAlert(`⚠️ 【${sk.name}】${res.reason || '无法释放'}`);
    });

    // 棋盘统一整格点击、拖拽英雄与悬停落点预览
    const boardEl = document.getElementById('pc-tactics-board');
    let boardPtr = null;

    boardEl?.addEventListener('click', (e) => {
      const inspectBtn = e.target.closest('[data-menemy-inspect]');
      if (inspectBtn) {
        e.stopPropagation();
        this.openEnemyDetail(inspectBtn.dataset.menemyInspect);
      }
    });

    boardEl?.addEventListener('pointerdown', (e) => {
      if (e.target.closest('[data-menemy-inspect]')) return;
      const hit = resolveBoardPoint(e.clientX, e.clientY);
      if (!hit) return;
      const combat = this.engine.combat;
      const awaitingManual = Boolean(
        combat.awaitingPlayerAction &&
        combat.activeTurnActor?.side === 'hero' &&
        !this.engine.state.options.autoBattle
      );

      if (this._pendingSkillId && awaitingManual) {
        const sid = this._pendingSkillId;
        const sk = SKILLS_MAP[sid];
        if (sk?.field) {
          const q = { row: hit.row, col: hit.col };
          let aim = { ...q, axis: this._fieldAxis };
          if (sid === 'gd_w4') aim = { points: [...(this._fieldAim?.points || []), q] };
          if (sid === 'gd_w1' && hit.enemy && this._fieldAim) aim = { ...this._fieldAim, targetId: hit.enemy.uid };
          if (sid === 'gd_h2' && !hit.unit && this._fieldAim) aim = { ...this._fieldAim, landing: q };
          const prev = this.engine.getSkillPreview(sid, aim);
          if (prev?.rangeInfo?.targetInRange) {
            this._fieldAim = aim;
            this._clearTacticAlert();
          } else {
            this.flashTacticAlert(prev?.reason || '请选择合法落点', sid, 1500);
          }
          this.ui.render(this.engine.getSnapshot());
          return;
        }
        if (hit.enemy || sk?.targetType === 'all_enemies') {
          executeHostileSkillAt(sid, hit);
        } else {
          this.clearBattleInputState();
        }
        this.ui.render(this.engine.getSnapshot());
        return;
      }

      if (awaitingManual && hit.hero && hit.hero.id === combat.activeTurnActor.id && hit.snap.tactical?.canMove) {
        boardPtr = { mode: 'hero_drag', pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, dragged: false };
        return;
      }

      if (hit.enemy) {
        if (awaitingManual) {
          const res = this.engine.performPlayerAction('__basic__', hit.enemy.uid);
          if (!res.ok) this.flashTacticAlert(`⚠️ ${res.reason || '无法攻击'}`);
        } else {
          this.openEnemyDetail(hit.enemy.uid);
        }
        this.ui.render(this.engine.getSnapshot());
        return;
      }

      if (awaitingManual) {
        const isMovable = (hit.snap.tactical?.movableCells || []).some((c) => c.row === hit.row && c.col === hit.col);
        if (isMovable) {
          const res = this.engine.moveActiveHero(hit.row, hit.col);
          if (!res.ok) this.ui.showToast(res.reason || '无法移动', true);
          this.ui.render(this.engine.getSnapshot());
          return;
        }
        const mf = hit.snap.tactical?.canUndoMove ? hit.snap.tactical.moveFrom : null;
        if (mf && mf.row === hit.row && mf.col === hit.col) {
          this.engine.undoMoveActiveHero();
          this.ui.render(this.engine.getSnapshot());
        }
      }
    });

    boardEl?.addEventListener('pointermove', (e) => {
      if (boardPtr?.mode === 'hero_drag' && e.pointerId === boardPtr.pointerId) {
        if (!boardPtr.dragged && Math.hypot(e.clientX - boardPtr.startX, e.clientY - boardPtr.startY) >= 10) {
          boardPtr.dragged = true;
        }
        if (boardPtr.dragged) {
          const hit = resolveBoardPoint(e.clientX, e.clientY);
          const snap = this.engine.getSnapshot();
          const ok = hit && (snap.tactical?.movableCells || []).some((c) => c.row === hit.row && c.col === hit.col);
          this._dragMoveCell = ok ? { row: hit.row, col: hit.col } : null;
          this.ui.render(snap);
        }
        return;
      }

      if (this._pendingSkillId && !SKILLS_MAP[this._pendingSkillId]?.field && !this._dragCastSkillId) {
        const hit = resolveBoardPoint(e.clientX, e.clientY);
        const nextUid = hit?.enemy ? hit.enemy.uid : null;
        if (nextUid !== this._hoverTargetUid) {
          if (nextUid) {
            const prev = this.engine.getSkillPreview(this._pendingSkillId, nextUid);
            this._hoverTargetUid = prev?.rangeInfo?.targetInRange === false ? null : nextUid;
          } else {
            this._hoverTargetUid = null;
          }
          this.ui.render(this.engine.getSnapshot());
        }
      }
    });

    window.addEventListener('pointerup', (e) => {
      if (!boardPtr || e.pointerId !== boardPtr.pointerId) return;
      const dest = boardPtr.dragged ? this._dragMoveCell : null;
      boardPtr = null;
      this._dragMoveCell = null;
      if (dest) {
        const res = this.engine.moveActiveHero(dest.row, dest.col);
        if (!res.ok) this.ui.showToast(res.reason || '无法移动', true);
        this.ui.render(this.engine.getSnapshot());
      }
    });
  }

  _bindIntelSidebarEvents() {
    document.getElementById('pc-intel-tabs')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-intel]');
      if (!btn) return;
      this.activeIntelTab = btn.dataset.intel;
      document.querySelectorAll('#pc-intel-tabs .intel-tab').forEach((b) =>
        b.classList.toggle('active', b.dataset.intel === this.activeIntelTab)
      );
      document.querySelectorAll('.battle-intel-col .intel-pane').forEach((p) =>
        p.classList.toggle('active', p.id === `intel-pane-${this.activeIntelTab}`)
      );
      this.ui.render(this.engine.getSnapshot(), true);
    });

    document.getElementById('btn-clear-log')?.addEventListener('click', () => {
      this.roundGroups = [];
      this._renderCombatLog();
    });

    document.getElementById('btn-reset-meters')?.addEventListener('click', () => {
      this.engine.resetCombatMeters();
      this.ui.showToast('战斗统计已清零');
    });

    document.getElementById('options-panel')?.addEventListener('change', (e) => {
      const input = e.target.closest('input[data-opt-key]');
      if (!input) return;
      this.engine.setOption(input.dataset.optKey, input.checked);
    });

    document.getElementById('pc-theme-pills')?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-bg-theme]');
      if (!btn) return;
      this.ui.setBattleTheme(btn.dataset.bgTheme);
    });

    document.getElementById('pc-vfx-options')?.addEventListener('change', (e) => {
      const input = e.target.closest('input[data-ui-pref]');
      if (!input) return;
      this.ui.setPref(input.dataset.uiPref, input.checked);
    });
  }

  clearBattleInputState() {
    this._pendingSkillId = null;
    this._hoverTargetUid = null;
    this._fieldAim = null;
    this._dragCastSkillId = null;
    this._dragMoveCell = null;
    this._clearTacticAlert();
  }

  flashTacticAlert(msg, rangeSkillId = null, ms = 2200) {
    this._tacticAlert = msg;
    this._rangeHintSkillId = rangeSkillId;
    if (this._tacticAlertTimer) clearTimeout(this._tacticAlertTimer);
    this._tacticAlertTimer = setTimeout(() => {
      this._tacticAlert = '';
      this._rangeHintSkillId = null;
      this.ui.render(this.engine.getSnapshot());
    }, ms);
    this.ui.render(this.engine.getSnapshot());
  }

  _clearTacticAlert() {
    this._tacticAlert = '';
    this._rangeHintSkillId = null;
    if (this._tacticAlertTimer) {
      clearTimeout(this._tacticAlertTimer);
      this._tacticAlertTimer = null;
    }
  }

  onCombatTurn(e) {
    const round = e.round || this.engine.combat.round || 1;
    const stageCode = this.engine.getSnapshot().stageConfig?.code || '';
    const last = this.roundGroups[0];
    const summary = e.summary || `${e.actorName || '单位'} 行动`;
    const item = { side: e.side || 'sys', text: summary };
    if (last && last.round === round && last.stageCode === stageCode) {
      last.entries.push(item);
    } else {
      this.roundGroups.unshift({ round, stageCode, entries: [item] });
      if (this.roundGroups.length > this.maxRoundGroups) this.roundGroups.pop();
    }
    this._renderCombatLog();
    this._playTurnVfx(e);
  }

  addSystemLog(text) {
    const round = this.engine.combat.round || 1;
    const stageCode = this.engine.getSnapshot().stageConfig?.code || '';
    const last = this.roundGroups[0];
    if (last && last.round === round && last.stageCode === stageCode) {
      last.entries.push({ side: 'sys', text });
    } else {
      this.roundGroups.unshift({ round, stageCode, entries: [{ side: 'sys', text }] });
      if (this.roundGroups.length > this.maxRoundGroups) this.roundGroups.pop();
    }
    this._renderCombatLog();
  }

  _playTurnVfx(e) {
    if (!this.ui.prefs.vfxEnabled || this.ui.activeTab !== 'battle') return;
    const now = performance.now();
    if (now - this._lastVfxTime < 45) return;
    this._lastVfxTime = now;

    const findCard = (side, id) =>
      side === 'hero'
        ? document.querySelector(`[data-mbcard="${id}"]`)
        : document.querySelector(`[data-menemy-uid="${id}"]`);

    const actorCard = findCard(e.side, e.actorId);
    if (actorCard) {
      this._pulseCard(actorCard, e.side === 'hero' ? 'vfx-lunge-up' : 'vfx-lunge-down', 280);
    }

    if (this.pixelVfx) {
      const impactDelay = this.pixelVfx.playTurn(
        e,
        (side, id) => {
          if (side === 'cell') {
            return document.querySelector(`#pc-tactics-cells .tactic-cell[data-cell="${id}"]`)?.getBoundingClientRect();
          }
          const card = findCard(side, id);
          if (!card) return null;
          return (card.querySelector('.unit-avatar-stage') || card).getBoundingClientRect();
        },
        this.engine.battleSpeed || 1
      );
      if (impactDelay > 0) {
        const encounter = this.engine.combat.enemies;
        setTimeout(() => {
          if (this.ui.activeTab === 'battle' && encounter === this.engine.combat.enemies) {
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
    const allowFlash = !this.ui.prefs.reduceMotion;
    actions.slice(0, 6).forEach((act, idx) => {
      const card = findCard(act.targetSide, act.targetId) || actorCard;
      if (!card) return;
      if (act.kind === 'damage') {
        if (act.amount > 0) {
          this._pulseCard(card, allowFlash ? (act.isCrit ? 'vfx-hit-crit' : 'vfx-hit-flash') : 'vfx-hit-shake', 260);
          this._spawnFloat(card, act.isCrit ? `💥-${formatNum(act.amount)}!` : `-${formatNum(act.amount)}`, act.isCrit ? 'crit' : e.side === 'enemy' ? 'enemy-dmg' : 'dmg', idx % 3);
        } else if (act.absorbed > 0) {
          this._pulseCard(card, 'vfx-shield-hit', 260);
          this._spawnFloat(card, `🛡${formatNum(act.absorbed)}`, 'shield', idx % 3);
        }
      } else if (act.kind === 'heal' && act.amount > 0) {
        this._pulseCard(card, 'vfx-heal-glow', 360);
        this._spawnFloat(card, `+${formatNum(act.amount)}`, 'heal', idx % 3);
      } else if (act.kind === 'shield' && act.amount > 0) {
        this._pulseCard(card, 'vfx-shield-glow', 360);
        this._spawnFloat(card, `🛡+${formatNum(act.amount)}`, 'shield', idx % 3);
      } else if (act.kind === 'buff' || act.kind === 'defend' || act.kind === 'focus') {
        this._pulseCard(card, 'vfx-buff-glow', 340);
      }
    });
  }

  _pulseCard(el, cls, ms) {
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
    setTimeout(() => el.classList.remove(cls), ms);
  }

  _spawnFloat(cardEl, text, cls, offsetIdx = 0) {
    const layer = document.getElementById('pc-float-layer');
    const board = document.getElementById('pc-tactics-board');
    if (!layer || !board) return;
    const br = board.getBoundingClientRect();
    const cr = cardEl.getBoundingClientRect();
    if (!br.width || !cr.width) return;
    const node = document.createElement('div');
    node.className = `float-dmg ${cls}`;
    node.textContent = text;
    node.style.left = `${cr.left - br.left + cr.width / 2 + (offsetIdx - 1) * 14}px`;
    node.style.top = `${Math.max(8, cr.top - br.top + 8)}px`;
    layer.appendChild(node);
    setTimeout(() => node.remove(), 860);
  }

  openEnemyDetail(enemyUid) {
    const snap = this.engine.getSnapshot();
    const e = (snap.enemies || []).find((x) => String(x.uid) === String(enemyUid));
    if (!e) return;
    const pct = Math.round((e.hp / Math.max(1, e.maxHp)) * 100);
    const statusesHtml = (e.statuses || []).length
      ? e.statuses.map((s) => `<span class="pill-badge">${this.ui.escape(s.name)}${s.stacks > 1 ? ` ×${s.stacks}` : ''} (${s.remainingTurns || s.duration || 1}回)</span>`).join(' ')
      : '<span class="muted-val">无异常状态</span>';
    const skillsHtml = (e.skills || []).length
      ? e.skills.map((s) => `<div class="row-card"><div class="row-info"><div class="row-title">${this.ui.escape(s.name)} <span class="pill-badge mono">CD ${s.cooldownTurns || s.cooldown || 2}回</span></div><div class="row-desc">${this.ui.escape(s.desc || '')}</div></div></div>`).join('')
      : '<div class="muted-val">该敌人仅使用普通攻击</div>';

    this.ui.openModal(`敌方详情 · ${e.name}`, `
      <div class="hero-showcase-head">
        ${renderEnemyEmblem(e.role, e.isBoss, e.classId, e.theme, e.eliteId)}
        <div class="hero-showcase-info">
          <h2>${this.ui.escape(e.name)} <span class="pill-badge mono">Lv.${e.level || 1}</span></h2>
          <div class="muted-val">${e.isBoss ? '首领单位' : e.isCaptain ? '精英队长' : '普通敌军'} · 下回合意图：${this.ui.escape(e.nextIntent?.label || '攻击')}</div>
        </div>
      </div>
      <div class="hero-summary-stats mono">
        <div class="hstat-pill"><small>生命值</small><strong>${formatNum(e.hp, 0)} / ${formatNum(e.maxHp, 0)} (${pct}%)</strong></div>
        <div class="hstat-pill"><small>攻击力</small><strong>${formatNum(e.atk, 0)}</strong></div>
        <div class="hstat-pill"><small>防御力</small><strong>${formatNum(e.def, 0)}</strong></div>
        <div class="hstat-pill"><small>魔法防御</small><strong>${formatNum(e.magicDef || e.def, 0)}</strong></div>
        <div class="hstat-pill"><small>坐标</small><strong>第 ${(e.gridRow ?? 0) + 1} 行 · 第 ${(e.gridCol ?? 0) + 1} 列</strong></div>
        <div class="hstat-pill"><small>暴击率</small><strong>${formatPercent(e.critRate || 0.05)}</strong></div>
      </div>
      <div><div class="intel-subhead">当前状态</div><div class="inline-actions">${statusesHtml}</div></div>
      <div><div class="intel-subhead">敌方技能</div><div class="stack-sm">${skillsHtml}</div></div>
    `);
  }

  render(snap) {
    const { state, stageConfig, turnState, towerInfo, campaign } = snap;
    const inTower = Boolean(state.tower?.active);
    const inBattle = inTower ? Boolean(towerInfo?.inBattle) : campaign?.phase === 'battle';

    // 场景背景
    const theme = resolveBackgroundTheme(this.ui.prefs.battleTheme, stageConfig, inTower);
    const bgEl = document.getElementById('pc-battle-backdrop');
    if (bgEl && bgEl.dataset.bgId !== theme.id) {
      bgEl.dataset.bgId = theme.id;
      bgEl.style.backgroundImage = theme.bgImage || '';
    }

    // 顶部舞台状态栏
    const stageTitle = document.getElementById('battle-stage-title');
    if (stageTitle) {
      stageTitle.textContent = inTower
        ? `异界迷宫 · 第 ${towerInfo.floor} 层`
        : `${stageConfig.code} · ${stageConfig.zoneName}`;
    }
    const wavePill = document.getElementById('battle-wave-pill');
    if (wavePill) {
      wavePill.textContent = inBattle
        ? (snap.isBossEncounter ? `首领战 · 第 ${turnState.round}/${turnState.bossMaxRounds} 回合` : `第 ${turnState.round} 回合`)
        : campaign?.phase === 'result'
          ? (campaign.outcome === 'victory' ? '挑战胜利' : '挑战结束')
          : '选关待命';
    }
    const dpsEl = document.getElementById('top-dps-pill');
    if (dpsEl) dpsEl.textContent = `有效DPS ${formatNum(snap.partySummary?.effectiveDps || 0, 1)}`;

    const autoBtn = document.getElementById('btn-toggle-autobattle');
    if (autoBtn) {
      const mode = turnState.battleMode || 'auto';
      autoBtn.textContent = mode === 'auto' ? '🤖 全自动' : mode === 'semi' ? '⚡ 半自动' : '🎮 全手动';
      autoBtn.classList.toggle('accent', mode === 'auto');
    }

    const retreatBtn = document.getElementById('btn-retreat');
    if (retreatBtn) retreatBtn.classList.toggle('hidden', !inBattle);

    // 迷宫横幅
    const towerBanner = document.getElementById('pc-battle-tower-banner');
    if (towerBanner) {
      towerBanner.classList.toggle('hidden', !inTower);
      if (inTower) {
        const bSig = `${towerInfo.floor}:${towerInfo.nodesCleared}:${towerInfo.inBattle ? 1 : 0}:${(towerInfo.pendingRelics || []).length}`;
        this.ui.renderIfChanged('pcTowerBanner', bSig, () => {
          towerBanner.innerHTML = `
            <span>🧭 异界迷宫第 ${towerInfo.floor} 层 · 已清 ${towerInfo.nodesCleared} 格 · 圣遗物 ×${(towerInfo.relics || []).length}</span>
            <span class="inline-actions">
              <button type="button" class="btn-xs accent" data-pctower-goto="1">返回棋盘</button>
              <button type="button" class="btn-xs" data-pctower-exit="1">退出迷宫</button>
            </span>`;
        });
      }
    }

    // 切换选关地图 vs 6×5 实战棋盘
    const routeWrap = document.getElementById('pc-route-wrap');
    const tacticsWrap = document.getElementById('pc-tactics-wrap');
    if (routeWrap) routeWrap.classList.toggle('hidden', inBattle || inTower);
    if (tacticsWrap) tacticsWrap.classList.toggle('hidden', !inBattle && !inTower);

    if (!inBattle && !inTower) {
      const routeEl = document.getElementById('pc-route');
      if (routeEl) {
        const rSig = [
          state.stage.current,
          state.stage.maxUnlocked,
          campaign?.phase || 'map',
          campaign?.outcome || '',
          campaign?.kills || 0,
          Math.ceil(snap.sweepCooldown || 0),
          snap.activeSlots.filter((s) => s.hero).map((s) => s.hero.id).join(','),
        ].join('|');
        this.ui.renderIfChanged('pcCampaignRoute', rSig, () => renderCampaign(routeEl, snap));
      }
    } else {
      this._renderActiveBattle(snap);
    }

    this._renderIntelSidebar(snap);
  }

  _renderActiveBattle(snap) {
    const { turnState, state } = snap;
    if (!turnState.awaitingPlayerAction && this._pendingSkillId) {
      this._pendingSkillId = null;
      this._hoverTargetUid = null;
      this._fieldAim = null;
    }

    // 顶部行动条
    renderTurnOrderBar(
      {
        roundEl: document.getElementById('pc-to-round'),
        listEl: document.getElementById('pc-to-list'),
      },
      snap
    );

    // 战斗道具快捷按钮
    const consSig = CONSUMABLE_LIST.map((c) => `${c.id}:${state.consumables?.[c.id] || 0}`).join(',');
    this.ui.renderIfChanged('pcConsumables', consSig, () => {
      const el = document.getElementById('pc-consumables-bar');
      if (!el) return;
      el.innerHTML = CONSUMABLE_LIST.map((c) => {
        const qty = state.consumables?.[c.id] || 0;
        return `<button type="button" class="cons-mini-btn" data-cons="${c.id}" ${qty > 0 ? '' : 'disabled'} title="${this.ui.escape(c.name)}：${this.ui.escape(c.desc)}">
          ${renderConsumableIcon(c.id)}
          <span class="mono">×${qty}</span>
        </button>`;
      }).join('');
    });

    // 技能预览计算
    const pendingSkill = this._pendingSkillId ? SKILLS_MAP[this._pendingSkillId] : null;
    const preview = this._pendingSkillId
      ? this.engine.getSkillPreview(
          this._pendingSkillId,
          pendingSkill?.field ? this._fieldAim : this._hoverTargetUid || null
        )
      : null;
    const rangePreview = !this._pendingSkillId && this._rangeHintSkillId
      ? this.engine.getSkillPreview(this._rangeHintSkillId)
      : null;
    const showTargetPreview = Boolean(
      preview && (pendingSkill?.field ? Boolean(this._fieldAim) : Boolean(this._hoverTargetUid) || pendingSkill?.targetType === 'all_enemies')
    );

    // 场地技辅助按钮条
    const fieldBar = document.getElementById('pc-field-actions');
    if (fieldBar) {
      const showField = Boolean(pendingSkill?.field && turnState.awaitingPlayerAction);
      fieldBar.classList.toggle('hidden', !showField);
      if (showField) {
        const fSig = `${pendingSkill.id}:${this._fieldAxis}:${JSON.stringify(this._fieldAim || null)}`;
        this.ui.renderIfChanged('pcFieldActions', fSig, () => {
          const needAxis = ['fl_s1', 'td_s1'].includes(pendingSkill.id);
          fieldBar.innerHTML = `
            ${needAxis ? `<button type="button" class="btn-xs" data-field="axis">方向：${this._fieldAxis === 'column' ? '竖向' : '横向'}</button>` : ''}
            <button type="button" class="btn-xs accent" data-field="cast" ${this._fieldAim ? '' : 'disabled'}>确认释放</button>
            <button type="button" class="btn-xs" data-field="reset">重选</button>`;
        });
      }
    }

    // 6×5 棋盘渲染（复用 battleView.js）
    renderTacticsArena(
      {
        cells: document.getElementById('pc-tactics-cells'),
        enemyGrid: document.getElementById('pc-battle-enemies'),
        partyGrid: document.getElementById('pc-battle-party'),
        hintEl: document.getElementById('pc-tactic-hint'),
        undoBtn: document.getElementById('pc-btn-undo-move'),
      },
      snap,
      {
        renderIfChanged: (k, s, fn) => this.ui.renderIfChanged(k, s, fn),
        preview,
        rangePreview,
        pendingSkillId: this._pendingSkillId,
        pendingSkillName: pendingSkill?.name || '',
        showTargetPreview,
        dragMoveCell: this._dragMoveCell,
        pressedCell: this._pressedCell,
        tacticAlert: this._tacticAlert,
        isDraggingSkill: Boolean(this._dragCastSkillId),
        fieldHint: pendingSkill?.field ? `🎯 【${pendingSkill.name}】点选棋盘落点后确认释放` : '',
      }
    );

    // 战报字幕条
    const ticker = document.getElementById('pc-battle-ticker');
    if (ticker && turnState.lastActionSummary) {
      ticker.textContent = turnState.lastActionSummary;
    }

    // 底部磨砂玻璃操作台（复用 battleView.js）
    const consoleState = renderActionConsole(
      {
        consoleEl: document.getElementById('pc-action-console'),
        commandDock: document.getElementById('pc-command-dock'),
        skillBar: document.getElementById('pc-battle-skill-bar'),
      },
      snap,
      {
        renderIfChanged: (k, s, fn) => this.ui.renderIfChanged(k, s, fn),
        lastHeroId: this._lastHeroId,
        pendingSkillId: this._pendingSkillId,
      }
    );
    if (consoleState?.displayHeroSlot?.hero) {
      this._lastHeroId = consoleState.displayHeroSlot.hero.id;
    }
    renderLinks(this.ui, consoleState);
  }

  _renderCombatLog() {
    const countEl = document.getElementById('log-count-badge');
    if (countEl) countEl.textContent = `${this.roundGroups.length} 回合`;
    const box = document.getElementById('combat-log');
    if (!box) return;
    if (!this.roundGroups.length) {
      box.innerHTML = '<div class="muted-val">暂无战斗记录，进入关卡后将按回合记录每位单位的行动明细。</div>';
      return;
    }
    box.innerHTML = this.roundGroups
      .map(
        (g) => `<div class="log-round-group">
          <div class="log-round-head mono"><span>第 ${g.round} 回合</span><span>${this.ui.escape(g.stageCode)}</span></div>
          ${g.entries.map((it) => `<div class="log-entry ${it.side}">${this.ui.escape(it.text)}</div>`).join('')}
        </div>`
      )
      .join('');
  }

  _renderIntelSidebar(snap) {
    if (this.activeIntelTab === 'meters') {
      const deployed = snap.activeSlots.filter((s) => s.hero);
      const totalDmg = Math.max(1, deployed.reduce((a, s) => a + (s.meter?.damage || 0), 0));
      const totalHeal = Math.max(1, deployed.reduce((a, s) => a + (s.meter?.healing || 0), 0));
      const totalTaken = Math.max(1, deployed.reduce((a, s) => a + (s.meter?.taken || 0), 0));
      const mSig = deployed.map((s) => `${s.hero.id}:${Math.round(s.meter?.damage || 0)}:${Math.round(s.meter?.healing || 0)}:${Math.round(s.meter?.taken || 0)}`).join('|');
      this.ui.renderIfChanged('pcMeters', mSig, () => {
        const el = document.getElementById('pc-meters-list');
        if (!el) return;
        el.innerHTML = deployed
          .map((s) => {
            const d = s.meter?.damage || 0;
            const h = s.meter?.healing || 0;
            const t = s.meter?.taken || 0;
            const dPct = Math.round((d / totalDmg) * 100);
            return `<div class="meter-row">
              <div class="meter-head"><strong>${this.ui.escape(s.hero.name)}</strong><span class="mono">${dPct}% 输出</span></div>
              <div class="meter-bar-track"><div class="meter-bar-fill dmg" style="width:${dPct}%"></div></div>
              <div class="meter-nums mono"><span>伤 ${formatNum(d, 0)}</span><span>疗 ${formatNum(h, 0)} (${Math.round((h / totalHeal) * 100)}%)</span><span>承 ${formatNum(t, 0)} (${Math.round((t / totalTaken) * 100)}%)</span></div>
            </div>`;
          })
          .join('') || '<div class="muted-val">暂无上阵英雄</div>';
      });

      const st = snap.state.statsTracker || {};
      const tSig = `${st.totalKills}:${st.bossKills}:${st.itemsDropped}:${st.totalGoldEarned}:${snap.state.stage.maxUnlocked}`;
      this.ui.renderIfChanged('pcTracker', tSig, () => {
        const el = document.getElementById('tracker-panel');
        if (!el) return;
        el.innerHTML = [
          ['最高解锁', snap.stageConfig.code],
          ['累计击杀', formatNum(st.totalKills || 0, 0)],
          ['首领击败', formatNum(st.bossKills || 0, 0)],
          ['装备掉落', formatNum(st.itemsDropped || 0, 0)],
          ['累计金币', formatNum(st.totalGoldEarned || 0, 0)],
          ['累计经验', formatNum(st.totalExpEarned || 0, 0)],
        ]
          .map(([k, v]) => `<div class="kv-item"><small>${k}</small><strong>${v}</strong></div>`)
          .join('');
      });
    } else if (this.activeIntelTab === 'strategy') {
      const optSig = OPTION_META.map((o) => (snap.state.options?.[o.key] ? '1' : '0')).join('');
      this.ui.renderIfChanged('pcOptions', optSig, () => {
        const el = document.getElementById('options-panel');
        if (!el) return;
        el.innerHTML = OPTION_META.map(
          (o) => `<label class="opt-toggle"><span>${o.label}</span><input type="checkbox" data-opt-key="${o.key}" ${snap.state.options?.[o.key] ? 'checked' : ''} /></label>`
        ).join('');
      });

      const themeSig = this.ui.prefs.battleTheme;
      this.ui.renderIfChanged('pcThemePills', themeSig, () => {
        const el = document.getElementById('pc-theme-pills');
        if (!el) return;
        el.innerHTML = Object.values(BATTLE_THEMES)
          .map((t) => `<button type="button" class="btn-xs theme-pill ${t.id === themeSig ? 'active' : ''}" data-bg-theme="${t.id}">${t.name}</button>`)
          .join('');
      });

      const prefSig = `${this.ui.prefs.vfxEnabled ? 1 : 0}:${this.ui.prefs.reduceMotion ? 1 : 0}`;
      this.ui.renderIfChanged('pcVfxOpts', prefSig, () => {
        const el = document.getElementById('pc-vfx-options');
        if (!el) return;
        el.innerHTML = `
          <label class="opt-toggle"><span>开启像素技能特效 (PixelFX)</span><input type="checkbox" data-ui-pref="vfxEnabled" ${this.ui.prefs.vfxEnabled ? 'checked' : ''} /></label>
          <label class="opt-toggle"><span>减少动态与闪光（护眼模式）</span><input type="checkbox" data-ui-pref="reduceMotion" ${this.ui.prefs.reduceMotion ? 'checked' : ''} /></label>`;
      });
    }
  }
}
