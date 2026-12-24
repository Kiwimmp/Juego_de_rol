import { formatNum, formatPercent } from '../core/NumberUtils.js';
import {
  ATTRIBUTE_ALLOCATIONS,
  CLASSES,
  CLASS_STAT_PRIORITY,
  FORMATION_SLOTS,
  MAX_PARTY_DEPLOY,
} from '../data/classes.js';
import { CHARACTERS, CHARACTER_LIST } from '../data/characters.js';
import { SKILLS_MAP } from '../data/skills.js';
import { routes, currentPath, routeCore, hasRoutes } from '../data/routes.js';
import { getRecommendedBuildsForHero } from '../data/recommendedBuilds.js';
import { EQUIPMENT_SLOTS } from '../data/items.js';
import { ENHANCE_CONFIG } from '../data/forge.js';
import { calcItemScore, calcSkillLevelMultiplier, SKILL_MAX_LEVEL } from '../data/formulas.js';
import { gearById, canWear } from '../data/gear.js';
import { gearLabel } from '../../mobile-ui/gearView.js';
import { renderHeroPortraitSvg, renderItemIcon } from '../../mobile-ui/portraits.js';
import { resolveSkillVisual } from '../../mobile-ui/gameIcons.js';
import { SkillPreviewPlayer, getSkillVfxSpec } from '../../mobile-ui/pixelVfx.js';

const NINE_GRID_ORDER = [0, 3, 6, 1, 4, 7, 2, 5, 8];

const STAT_META = [
  { key: 'maxHp', label: '最大生命', fmt: (v) => formatNum(v, 0) },
  { key: 'atk', label: '物理攻击', fmt: (v) => formatNum(v, 0) },
  { key: 'magicAtk', label: '法术强度', fmt: (v) => formatNum(v, 0) },
  { key: 'def', label: '物理防御', fmt: (v) => formatNum(v, 0) },
  { key: 'magicDef', label: '魔法防御', fmt: (v) => formatNum(v, 0) },
  { key: 'cdr', label: '冷却缩减', fmt: (v) => formatPercent(v) },
  { key: 'critRate', label: '暴击率', fmt: (v) => formatPercent(v) },
  { key: 'critDmg', label: '暴击伤害', fmt: (v) => formatPercent(v, 0) },
  { key: 'armorPen', label: '穿甲', fmt: (v) => formatPercent(v) },
  { key: 'lifesteal', label: '生命偷取', fmt: (v) => formatPercent(v) },
  { key: 'dmgReduction', label: '伤害减免', fmt: (v) => formatPercent(v) },
  { key: 'healPower', label: '治疗加成', fmt: (v) => `+${formatPercent(v, 0)}` },
  { key: 'effectHit', label: '效果命中', fmt: (v) => `+${formatPercent(v, 1)}` },
  { key: 'effectResist', label: '效果抵抗', fmt: (v) => `+${formatPercent(v, 1)}` },
  { key: 'controlPower', label: '控制强度', fmt: (v) => `+${formatPercent(v, 1)}` },
  { key: 'controlResist', label: '控制抗性', fmt: (v) => `+${formatPercent(v, 1)}` },
  { key: 'dotDamageBonus', label: '持续伤害+', fmt: (v) => `+${formatPercent(v, 1)}` },
  { key: 'shieldPower', label: '护盾强度', fmt: (v) => `+${formatPercent(v, 1)}` },
];

export class DesktopHeroes {
  constructor(ui) {
    this.ui = ui;
    this.engine = ui.engine;
    this.activeStudioTab = 'skills';
    this.swapSourceSlot = null;
    this.previewPlayer = new SkillPreviewPlayer();
    this._previewVertical = true;
    this._previewMirror = false;

    this._bindEvents();
  }

  stopPreview() {
    this.previewPlayer.stop();
  }

  switchStudioTab(tab) {
    this.activeStudioTab = tab;
    document.querySelectorAll('#pc-hero-studio-tabs .studio-tab').forEach((b) =>
      b.classList.toggle('active', b.dataset.htab === tab)
    );
    document.querySelectorAll('#panel-heroes .studio-pane').forEach((p) =>
      p.classList.toggle('active', p.id === `htab-${tab}`)
    );
    this.ui.render(this.engine.getSnapshot(), true);
  }

  _bindEvents() {
    document.getElementById('pc-hero-strip')?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-hero-pick]');
      if (!btn) return;
      this.ui.selectedHeroId = btn.dataset.heroPick;
      this.swapSourceSlot = null;
      this.ui.render(this.engine.getSnapshot(), true);
    });

    document.getElementById('btn-open-catalog')?.addEventListener('click', () => this.openCatalogModal());
    document.getElementById('btn-quick-formation')?.addEventListener('click', () => this.switchStudioTab('formation'));

    document.getElementById('pc-hero-studio-tabs')?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-htab]');
      if (!btn) return;
      this.switchStudioTab(btn.dataset.htab);
    });

    // 经验灌注
    document.getElementById('pc-exp-infuse')?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-lv-act]');
      if (!btn || btn.disabled) return;
      const act = btn.dataset.lvAct;
      const hid = this.ui.selectedHeroId;
      let res;
      if (act === 'even') res = this.engine.levelUpPartyEvenly();
      else res = this.engine.levelUpHero(hid, Number(act));
      if (res?.ok || (res?.levelsGained || 0) > 0) {
        this.ui.showToast(`升级成功！`);
      } else {
        this.ui.showToast(res?.reason || '经验池不足', true);
      }
    });

    // 装备栏点击
    document.getElementById('pc-equip-grid')?.addEventListener('click', (e) => {
      const un = e.target.closest('button[data-unequip-slot]');
      if (un) {
        e.stopPropagation();
        const res = this.engine.unequipItem(this.ui.selectedHeroId, un.dataset.unequipSlot);
        if (!res.ok) this.ui.showToast(res.reason || '卸下失败', true);
        return;
      }
      const card = e.target.closest('[data-eq-slot]');
      if (card) {
        this.switchStudioTab('bag');
      }
    });

    // 流派与技能面板事件
    document.getElementById('pc-hero-skills-pane')?.addEventListener('click', (e) => {
      const sw = e.target.closest('button[data-switch-core]');
      if (sw) {
        const res = this.engine.equipKnightSkill(this.ui.selectedHeroId, sw.dataset.switchCore, 0);
        if (res.ok) this.ui.showToast(`已切换流派：${sw.dataset.pathName || ''}`);
        else this.ui.showToast(res.reason || '无法切换流派', true);
        return;
      }
      const bld = e.target.closest('button[data-apply-build]');
      if (bld) {
        const res = this.engine.applyRecommendedBuild(this.ui.selectedHeroId, Number(bld.dataset.applyBuild));
        if (res.ok) this.ui.showToast('已应用推荐配装');
        else this.ui.showToast(res.reason || '应用失败', true);
        return;
      }
      const skBtn = e.target.closest('button[data-inspect-skill]');
      if (skBtn) {
        this.openSkillModal(this.ui.selectedHeroId, skBtn.dataset.inspectSkill);
      }
    });

    // 阵型网格事件
    document.getElementById('party-editor-slots')?.addEventListener('click', (e) => {
      const rem = e.target.closest('button[data-remove-slot]');
      if (rem) {
        e.stopPropagation();
        const idx = Number(rem.dataset.removeSlot);
        const res = this.engine.removeFromSlot(idx);
        if (!res.ok) this.ui.showToast(res.reason || '无法撤回', true);
        this.swapSourceSlot = null;
        return;
      }
      const cell = e.target.closest('[data-form-slot]');
      if (!cell) return;
      const idx = Number(cell.dataset.formSlot);
      const snap = this.engine.getSnapshot();
      const occId = snap.state.party.slots[idx];

      if (this.swapSourceSlot !== null) {
        if (this.swapSourceSlot === idx) {
          this.swapSourceSlot = null;
          this.ui.render(snap, true);
          return;
        }
        const res = this.engine.swapSlots(this.swapSourceSlot, idx);
        this.swapSourceSlot = null;
        if (!res.ok) this.ui.showToast(res.reason || '调整阵型失败', true);
        return;
      }

      if (occId) {
        this.swapSourceSlot = idx;
        this.ui.render(snap, true);
      } else if (this.ui.selectedHeroId) {
        const res = this.engine.assignToSlot(idx, this.ui.selectedHeroId);
        if (!res.ok) this.ui.showToast(res.reason || '无法上阵', true);
      }
    });

    // 属性加点事件
    document.getElementById('hero-stat-points')?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-alloc-attr]');
      if (!btn || btn.disabled) return;
      const res = this.engine.allocateStatPoint(this.ui.selectedHeroId, btn.dataset.allocAttr, Number(btn.dataset.allocPts || 1));
      if (!res.ok) this.ui.showToast(res.reason || '加点失败', true);
    });

    document.getElementById('btn-recommend-stat')?.addEventListener('click', () => {
      const snap = this.engine.getSnapshot();
      const hero = snap.state.roster.find((h) => h.id === this.ui.selectedHeroId);
      if (!hero) return;
      const free = this.engine.party.getStatPointsInfo(hero)?.available || 0;
      if (free <= 0) return this.ui.showToast('暂无可分配属性点', true);
      const prio = CHARACTERS[hero.characterId]?.statPriority || CLASS_STAT_PRIORITY[hero.classId] || ['str', 'vit', 'agi'];
      const weights = [0.5, 0.3, 0.2];
      let rem = free;
      prio.slice(0, 3).forEach((attr, idx) => {
        const pts = idx === 2 ? rem : Math.min(rem, Math.max(1, Math.round(free * weights[idx])));
        if (pts > 0) {
          this.engine.allocateStatPoint(hero.id, attr, pts);
          rem -= pts;
        }
      });
      this.ui.showToast(`已按推荐优先级分配 ${free} 点属性`);
    });

    document.getElementById('btn-reset-stat-points')?.addEventListener('click', () => {
      const res = this.engine.resetStatPoints(this.ui.selectedHeroId);
      if (res.ok) this.ui.showToast('已免费返还全部属性点');
      else this.ui.showToast(res.reason || '洗点失败', true);
    });

    // 背包事件
    document.getElementById('btn-salvage-inferior')?.addEventListener('click', () => {
      const res = this.engine.salvageAllInferior();
      if (res.count > 0) this.ui.showToast(`已分解 ${res.count} 件无提升装备，获得 ${formatNum(res.gold, 0)} 金币`);
      else this.ui.showToast('没有可分解的无提升装备');
    });

    document.getElementById('inventory-list')?.addEventListener('click', (e) => {
      const eq = e.target.closest('button[data-equip]');
      if (eq) {
        const res = this.engine.equipItem(this.ui.selectedHeroId, eq.dataset.equip);
        if (res.ok) this.ui.showToast('装备穿戴成功');
        else this.ui.showToast(res.reason || '无法穿戴', true);
        return;
      }
      const sal = e.target.closest('button[data-salvage]');
      if (sal) {
        const res = this.engine.salvageItem(sal.dataset.salvage);
        if (res.ok) this.ui.showToast(`分解获得 ${formatNum(res.gold || 0, 0)} 金币`);
        else this.ui.showToast(res.reason || '分解失败', true);
      }
    });
  }

  openSkillModal(heroId, skillId) {
    const snap = this.engine.getSnapshot();
    const hero = snap.state.roster.find((h) => h.id === heroId);
    const sk = SKILLS_MAP[skillId];
    if (!hero || !sk) return;

    const lv = hero.skillLevels?.[skillId] || 1;
    const isRoute = hasRoutes(hero.characterId);
    const curPath = isRoute ? currentPath(hero) : null;
    const ownerPath = isRoute
      ? (routes[hero.characterId] || []).find((p) => p.passive === skillId || p.core === skillId || p.skills.includes(skillId))
      : null;
    const isEquipped = isRoute
      ? Boolean(curPath && (curPath.passive === skillId || curPath.core === skillId || curPath.skills.includes(skillId)))
      : (hero.equippedActiveIds || []).includes(skillId) || hero.equippedUltimateId === skillId || CHARACTERS[hero.characterId]?.passiveId === skillId;

    const up = this.engine.canUpgradeSkill(hero.id, skillId);
    const canGrow = sk.type === 'active' || sk.type === 'ultimate';
    const mulPct = Math.round(calcSkillLevelMultiplier(lv) * 100);
    const spec = getSkillVfxSpec(skillId, sk.name);
    const vis = resolveSkillVisual(sk, 'gi-skill-svg');

    let actionBtns = '';
    if (isRoute && ownerPath && ownerPath.core !== curPath?.core) {
      actionBtns += `<button type="button" class="accent" data-modal-switch="${ownerPath.core}">切换至【${this.ui.escape(ownerPath.name)}】</button>`;
    } else if (!isRoute && (sk.type === 'active' || sk.type === 'ultimate')) {
      actionBtns += `<button type="button" class="accent" data-modal-toggle-eq="${skillId}">${isEquipped ? '卸下技能' : '装配技能'}</button>`;
    }
    if (canGrow) {
      actionBtns += `<button type="button" data-modal-upgrade="${skillId}" ${up.ok ? '' : 'disabled'}>${
        up.ok ? `升级至 Lv.${lv + 1} (${formatNum(up.cost, 0)} 金币)` : this.ui.escape(up.reason || `最高 Lv.${SKILL_MAX_LEVEL}`)
      }</button>`;
    }

    this.ui.openModal(`技能详情 · ${sk.name}`, `
      <div class="skill-modal-layout">
        <div class="skill-preview-box">
          <canvas class="skill-preview-canvas" id="pc-skill-preview-canvas" width="160" height="160"></canvas>
          <div class="inline-actions">
            <button type="button" class="btn-xs ${this._previewVertical ? 'accent' : ''}" data-pv-dir="1">${this._previewVertical ? '竖向预览' : '横向预览'}</button>
            <button type="button" class="btn-xs ${this._previewMirror ? 'accent' : ''}" data-pv-mir="1">${this._previewMirror ? '已镜像' : '镜像'}</button>
          </div>
          <small class="muted-val mono">${spec?.label || sk.name}</small>
        </div>

        <div class="stack-sm">
          <div class="row-title" style="font-size:16px;">
            <span class="skill-tile-ico" style="--sk-accent:${vis.color}">${vis.icon}</span>
            <span>${this.ui.escape(sk.name)}</span>
            ${isEquipped ? '<span class="pill-badge" style="border-color:#10b981;color:#6ee7b7">✓ 已生效</span>' : ''}
            ${sk.cooldownTurns ? `<span class="pill-badge mono">冷却 ${sk.cooldownTurns} 回合</span>` : ''}
            ${canGrow ? `<span class="pill-badge mono">Lv.${lv}/${SKILL_MAX_LEVEL} · 倍率 ${mulPct}%</span>` : '<span class="pill-badge">核心机制</span>'}
          </div>
          <div class="row-card">
            <div class="row-info">
              <div class="row-desc" style="font-size:13px;color:#e2e8f0;line-height:1.6;">${this.ui.escape(sk.desc || '暂无技能描述')}</div>
            </div>
          </div>
          <div class="inline-actions" style="margin-top:4px;">${actionBtns}</div>
        </div>
      </div>
    `, (body) => {
      const canvas = body.querySelector('#pc-skill-preview-canvas');
      const play = () => {
        if (canvas && spec) {
          this.previewPlayer.play(canvas, spec, { vertical: this._previewVertical, mirror: this._previewMirror });
        }
      };
      play();

      body.addEventListener('click', (e) => {
        if (e.target.closest('[data-pv-dir]')) {
          this._previewVertical = !this._previewVertical;
          const b = e.target.closest('[data-pv-dir]');
          b.textContent = this._previewVertical ? '竖向预览' : '横向预览';
          b.classList.toggle('accent', this._previewVertical);
          play();
          return;
        }
        if (e.target.closest('[data-pv-mir]')) {
          this._previewMirror = !this._previewMirror;
          const b = e.target.closest('[data-pv-mir]');
          b.textContent = this._previewMirror ? '已镜像' : '镜像';
          b.classList.toggle('accent', this._previewMirror);
          play();
          return;
        }
        const sw = e.target.closest('[data-modal-switch]');
        if (sw) {
          const res = this.engine.equipKnightSkill(hero.id, sw.dataset.modalSwitch, 0);
          if (res.ok) {
            this.ui.showToast('流派切换成功');
            this.openSkillModal(hero.id, skillId);
          } else this.ui.showToast(res.reason || '切换失败', true);
          return;
        }
        const eq = e.target.closest('[data-modal-toggle-eq]');
        if (eq) {
          const res = this.engine.toggleEquipSkill(hero.id, eq.dataset.modalToggleEq);
          if (res.ok) {
            this.ui.showToast('技能装配已更新');
            this.openSkillModal(hero.id, skillId);
          } else this.ui.showToast(res.reason || '操作失败', true);
          return;
        }
        const upBtn = e.target.closest('[data-modal-upgrade]');
        if (upBtn) {
          const res = this.engine.upgradeSkill(hero.id, upBtn.dataset.modalUpgrade);
          if (res.ok) {
            this.ui.showToast(`${sk.name} 升级成功`);
            this.openSkillModal(hero.id, skillId);
          } else this.ui.showToast(res.reason || '升级失败', true);
        }
      });
    }, () => this.stopPreview());
  }

  openCatalogModal() {
    const snap = this.engine.getSnapshot();
    const { state } = snap;
    const catalog = snap.characterCatalog || this.engine.getCharacterCatalog();
    const shards = state.currencies.shards || 0;
    const ownedCount = state.roster.length;
    const allOwned = ownedCount >= CHARACTER_LIST.length;

    const cardsHtml = catalog
      .map((entry) => {
        const ch = entry.character || CHARACTERS[entry.characterId || entry.id];
        if (!ch) return '';
        const owned = Boolean(entry.owned);
        const cost = entry.recruitCost || 0;
        const canRecruit = !owned && state.currencies.gold >= cost;
        return `<div class="catalog-card ${owned ? 'owned' : ''}">
          ${renderHeroPortraitSvg(ch.id, null, false)}
          <div class="row-info">
            <div class="row-title">
              <span>${this.ui.escape(ch.name)}</span>
              <span class="pill-badge">${this.ui.escape(ch.roleLabel || ch.role)}</span>
              ${owned ? '<span class="pill-badge" style="color:#6ee7b7;border-color:#10b981">已拥有</span>' : ''}
            </div>
            <div class="row-desc">${this.ui.escape(ch.description || '')}</div>
          </div>
          ${
            owned
              ? `<button type="button" class="btn-xs" data-cat-view="${ch.id}">查看</button>`
              : `<button type="button" class="btn-xs accent" data-cat-recruit="${ch.id}" ${canRecruit ? '' : 'disabled'}>招募 (${formatNum(cost, 0)}金)</button>`
          }
        </div>`;
      })
      .join('');

    this.ui.openModal(`12 固定角色图鉴与招募 (${ownedCount}/${CHARACTER_LIST.length})`, `
      <div class="row-card">
        <div class="row-info">
          <div class="row-title">🎴 英雄碎片抽卡（10 碎片必出未拥有角色，绝不重复）</div>
          <div class="row-desc mono">当前碎片：${shards} / 10 · 金币：${formatNum(state.currencies.gold, 0)}</div>
        </div>
        <button type="button" class="accent" data-cat-gacha="1" ${!allOwned && shards >= 10 ? '' : 'disabled'}>
          ${allOwned ? '已集齐全部角色' : '碎片抽卡 (10碎片)'}
        </button>
      </div>
      <div class="catalog-grid">${cardsHtml}</div>
    `, (body) => {
      body.addEventListener('click', (e) => {
        if (e.target.closest('[data-cat-gacha]')) {
          const res = this.engine.gachaPull();
          if (res.ok) {
            this.ui.showToast(`🎴 抽卡获得【${res.hero?.name || '新英雄'}】！`);
            this.openCatalogModal();
          } else this.ui.showToast(res.reason || '无法抽卡', true);
          return;
        }
        const rec = e.target.closest('[data-cat-recruit]');
        if (rec) {
          const res = this.engine.recruitHero(rec.dataset.catRecruit);
          if (res.ok) {
            this.ui.showToast(`招募【${res.hero?.name || '新英雄'}】成功！`);
            this.ui.selectedHeroId = res.hero?.id || this.ui.selectedHeroId;
            this.openCatalogModal();
          } else this.ui.showToast(res.reason || '招募失败', true);
          return;
        }
        const vw = e.target.closest('[data-cat-view]');
        if (vw) {
          const h = this.engine.state.roster.find((x) => x.characterId === vw.dataset.catView);
          if (h) this.ui.selectedHeroId = h.id;
          this.ui.closeModal();
          this.ui.render(this.engine.getSnapshot(), true);
        }
      });
    });
  }

  render(snap) {
    const { state } = snap;
    if (!this.ui.selectedHeroId || !state.roster.some((h) => h.id === this.ui.selectedHeroId)) {
      this.ui.selectedHeroId = state.roster[0]?.id || null;
    }

    const deployedCount = state.party.slots.filter(Boolean).length;
    const rcEl = document.getElementById('roster-count-badge');
    if (rcEl) rcEl.textContent = `${state.roster.length}/${CHARACTER_LIST.length}`;
    const dcEl = document.getElementById('deploy-count-badge');
    if (dcEl) dcEl.textContent = `${deployedCount}/${MAX_PARTY_DEPLOY}`;
    const invCnt = document.getElementById('inv-count');
    if (invCnt) invCnt.textContent = String(state.inventory.length);

    // 顶部已拥有英雄头像条
    const stripSig = `${this.ui.selectedHeroId}|${state.party.slots.join(',')}|${state.roster.map((h) => `${h.id}:${h.level}`).join(',')}`;
    this.ui.renderIfChanged('pcHeroStrip', stripSig, () => {
      const el = document.getElementById('pc-hero-strip');
      if (!el) return;
      el.innerHTML = state.roster
        .map((h) => {
          const ch = CHARACTERS[h.characterId || h.classId];
          const deployed = state.party.slots.includes(h.id);
          return `<button type="button" class="hero-pill-btn ${h.id === this.ui.selectedHeroId ? 'active' : ''}" data-hero-pick="${h.id}">
            ${renderHeroPortraitSvg(h.characterId || h.classId, null, true)}
            <span class="hero-pill-meta">
              <strong>${this.ui.escape(h.name)}</strong>
              <small class="mono">Lv.${h.level} · ${this.ui.escape(ch?.roleLabel || '')}</small>
            </span>
            ${deployed ? '<span class="deploy-dot" title="已上阵"></span>' : ''}
          </button>`;
        })
        .join('');
    });

    const hero = state.roster.find((h) => h.id === this.ui.selectedHeroId);
    if (!hero) return;
    const stats = snap.heroStatsMap[hero.id] || this.engine.stats.getHeroStats(hero.id);
    const ch = CHARACTERS[hero.characterId || hero.classId] || CHARACTERS.shield_knight;

    // 左栏：英雄名片 + 核心面板 + 经验灌注
    const showSig = `${hero.id}:${hero.level}:${Math.round(stats.maxHp)}:${Math.round(stats.atk)}:${Math.round(stats.magicAtk)}:${Math.round(stats.def)}:${Math.round(stats.effectiveDps || 0)}:${routeCore(hero) || ''}`;
    this.ui.renderIfChanged('pcHeroShowcase', showSig, () => {
      const el = document.getElementById('pc-hero-showcase');
      if (!el) return;
      const curP = hasRoutes(hero.characterId) ? currentPath(hero) : null;
      el.innerHTML = `
        <div class="hero-showcase-head">
          ${renderHeroPortraitSvg(hero.characterId || hero.classId, null, false)}
          <div class="hero-showcase-info">
            <h2>${this.ui.escape(hero.name)} <span class="pill-badge mono">Lv.${hero.level}</span></h2>
            <div class="inline-actions">
              <span class="pill-badge">${this.ui.escape(ch.roleLabel || ch.role)}</span>
              ${curP ? `<span class="pill-badge" style="border-color:#60a5fa;color:#bfdbfe">流派 · ${this.ui.escape(curP.name)}</span>` : ''}
            </div>
            <div class="row-desc" style="margin-top:4px;">${this.ui.escape(ch.description || '')}</div>
          </div>
        </div>
        <div class="hero-summary-stats mono">
          <div class="hstat-pill"><small>生命</small><strong>${formatNum(stats.maxHp, 0)}</strong></div>
          <div class="hstat-pill"><small>物攻</small><strong>${formatNum(stats.atk, 0)}</strong></div>
          <div class="hstat-pill"><small>法强</small><strong>${formatNum(stats.magicAtk, 0)}</strong></div>
          <div class="hstat-pill"><small>物防</small><strong>${formatNum(stats.def, 0)}</strong></div>
          <div class="hstat-pill"><small>魔防</small><strong>${formatNum(stats.magicDef, 0)}</strong></div>
          <div class="hstat-pill"><small>有效DPS</small><strong>${formatNum(stats.effectiveDps || 0, 1)}</strong></div>
        </div>`;
    });

    const expPool = Math.floor(state.currencies.expPool || 0);
    const need = Math.max(1, Math.ceil(hero.expToNext - (hero.exp || 0)));
    const canUp1 = expPool >= need;
    const expSig = `${hero.id}:${hero.level}:${expPool >= need ? 1 : 0}:${Math.floor(expPool / Math.max(1, need))}`;
    this.ui.renderIfChanged('pcExpInfuse', expSig, () => {
      const el = document.getElementById('pc-exp-infuse');
      if (!el) return;
      el.innerHTML = `
        <div class="exp-infuse-head mono">
          <span>共享经验池：<strong>${formatNum(expPool, 0)}</strong></span>
          <span>升至 Lv.${hero.level + 1} 需 ${formatNum(need, 0)}</span>
        </div>
        <div class="exp-infuse-btns">
          <button type="button" class="btn-xs accent" data-lv-act="1" ${canUp1 ? '' : 'disabled'}>升 +1</button>
          <button type="button" class="btn-xs" data-lv-act="5" ${canUp1 ? '' : 'disabled'}>升 +5</button>
          <button type="button" class="btn-xs" data-lv-act="999" ${canUp1 ? '' : 'disabled'}>拉满</button>
          <button type="button" class="btn-xs" data-lv-act="even" ${expPool > 0 ? '' : 'disabled'}>全队均分</button>
        </div>`;
    });

    // 左栏：6 槽装备
    const eqSig = `${hero.id}|${EQUIPMENT_SLOTS.map((s) => {
      const it = hero.equipment[s.id];
      return it ? `${it.id}:${it.enhanceLevel || 0}` : 'empty';
    }).join(',')}`;
    this.ui.renderIfChanged('pcEquipGrid', eqSig, () => {
      let totalScore = 0;
      const el = document.getElementById('pc-equip-grid');
      if (!el) return;
      el.innerHTML = EQUIPMENT_SLOTS.map((slot) => {
        const item = hero.equipment[slot.id];
        if (!item) {
          return `<div class="equip-slot-card" data-eq-slot="${slot.id}">
            ${renderItemIcon(slot.id, null, hero.classId)}
            <div class="equip-slot-meta">
              <strong style="color:var(--muted)">${slot.name}</strong>
              <small>空槽 · 点击前往背包</small>
            </div>
          </div>`;
        }
        const score = calcItemScore(item, hero.classId, stats, hero.level);
        totalScore += score;
        const enh = item.enhanceLevel ? `+${item.enhanceLevel} ` : '';
        return `<div class="equip-slot-card filled" style="--eq-col:${item.color}" data-eq-slot="${slot.id}">
          ${renderItemIcon(slot.id, item, hero.classId)}
          <div class="equip-slot-meta">
            <strong style="color:${item.color}">${enh}${this.ui.escape(item.name)}</strong>
            <small class="mono">${this.ui.formatMods(item)}</small>
          </div>
          <button type="button" class="btn-xs" data-unequip-slot="${slot.id}" title="卸下">卸</button>
        </div>`;
      }).join('');
      const stEl = document.getElementById('equip-score-total');
      if (stEl) stEl.textContent = `装备评分 ${formatNum(totalScore, 0)}`;
    });

    // 右栏按当前 studio sub-tab 渲染
    if (this.activeStudioTab === 'skills') this._renderSkillsPane(hero);
    else if (this.activeStudioTab === 'formation') this._renderFormationPane(snap);
    else if (this.activeStudioTab === 'stats') this._renderStatsPane(hero, stats);
    else if (this.activeStudioTab === 'bag') this._renderBagPane(snap, hero, stats);
  }

  _renderSkillsPane(hero) {
    const isRoute = hasRoutes(hero.characterId);
    const sig = `${hero.id}:${hero.level}:${routeCore(hero) || ''}:${(hero.equippedActiveIds || []).join(',')}:${hero.equippedUltimateId || ''}:${JSON.stringify(hero.skillLevels || {})}`;
    this.ui.renderIfChanged('pcHeroSkillsPane', sig, () => {
      const el = document.getElementById('pc-hero-skills-pane');
      if (!el) return;

      const tile = (id, tag, equipped = false, locked = false) => {
        const sk = SKILLS_MAP[id];
        if (!sk) return '';
        const vis = resolveSkillVisual(sk, 'gi-skill-svg');
        const lv = hero.skillLevels?.[id] || 1;
        const sub = locked ? tag : sk.type === 'active' || sk.type === 'ultimate' ? `Lv.${lv} · CD${sk.cooldownTurns || 0}` : tag;
        return `<button type="button" class="skill-tile-btn ${equipped ? 'equipped' : ''} ${locked ? 'locked' : ''}" style="--sk-accent:${vis.color}" data-inspect-skill="${id}">
          <span class="skill-tile-ico">${vis.icon}</span>
          <span class="skill-tile-name">${this.ui.escape(sk.name)}</span>
          <span class="skill-tile-tag mono">${sub}</span>
        </button>`;
      };

      if (isRoute) {
        const pathList = routes[hero.characterId] || [];
        const curCore = routeCore(hero);
        el.innerHTML = `
          <div class="glass-card" style="margin-bottom:12px;">
            <div class="card-head">
              <h3>三大专属流派（一键切换 · 点击任意技能查看 PixelFX 实时特效与升级）</h3>
              <span class="muted-val">Lv.1 起即可自由切换</span>
            </div>
            <div class="paths-grid-3">
              ${pathList
                .map((p) => {
                  const isCur = p.core === curCore;
                  return `<div class="path-card ${isCur ? 'active' : ''}">
                    <div class="path-card-head">
                      <strong>${this.ui.escape(p.name)}</strong>
                      <button type="button" class="btn-xs ${isCur ? '' : 'accent'}" data-switch-core="${p.core}" data-path-name="${this.ui.escape(p.name)}" ${isCur ? 'disabled' : ''}>
                        ${isCur ? '✓ 当前流派' : '切换流派'}
                      </button>
                    </div>
                    <div class="skill-tile-grid">
                      ${tile(p.passive, '被动', isCur)}
                      ${tile(p.core, '核心', isCur)}
                      ${p.skills.map((sid, i) => tile(sid, `技能${i + 1}`, isCur)).join('')}
                    </div>
                  </div>`;
                })
                .join('')}
            </div>
          </div>`;
        return;
      }

      const ch = CHARACTERS[hero.characterId || hero.classId];
      const builds = getRecommendedBuildsForHero(hero) || [];
      const activePool = ch?.activeSkillIds || [];
      const ultPool = ch?.ultimateSkillIds || [];
      el.innerHTML = `
        <div class="glass-card" style="margin-bottom:12px;">
          <div class="card-head">
            <h3>核心被动 & 专属技能池（点击图标预览特效、装配或升级）</h3>
            <span class="pill-badge mono">已装主动 ${(hero.equippedActiveIds || []).length}/4 · 终极 ${hero.equippedUltimateId ? 1 : 0}/1</span>
          </div>
          <div class="skill-tile-grid wide">
            ${ch?.passiveId ? tile(ch.passiveId, '核心被动', true) : ''}
            ${activePool.map((sid) => {
              const sk = SKILLS_MAP[sid];
              const locked = hero.level < (sk?.unlockLevel || 1);
              return tile(sid, locked ? `Lv.${sk.unlockLevel}解锁` : '主动', (hero.equippedActiveIds || []).includes(sid), locked);
            }).join('')}
            ${ultPool.map((sid) => {
              const sk = SKILLS_MAP[sid];
              const locked = hero.level < (sk?.unlockLevel || 15);
              return tile(sid, locked ? `Lv.${sk.unlockLevel}解锁` : '终极技', hero.equippedUltimateId === sid, locked);
            }).join('')}
          </div>
        </div>
        ${
          builds.length
            ? `<div class="glass-card">
                <div class="card-head"><h3>建议流派配装（一键应用）</h3></div>
                <div class="paths-grid-3">
                  ${builds
                    .map(
                      (b, idx) => `<div class="path-card">
                        <div class="path-card-head">
                          <strong>${this.ui.escape(b.name)}</strong>
                          <button type="button" class="btn-xs accent" data-apply-build="${idx}">一键应用</button>
                        </div>
                        <div class="row-desc">${this.ui.escape(b.desc || '')}</div>
                      </div>`
                    )
                    .join('')}
                </div>
              </div>`
            : ''
        }`;
    });
  }

  _renderFormationPane(snap) {
    const { state } = snap;
    const deployed = state.party.slots.filter(Boolean).length;
    const dc = document.getElementById('deploy-count');
    if (dc) dc.textContent = `${deployed}/${MAX_PARTY_DEPLOY}`;
    const pwr = document.getElementById('party-power-summary');
    if (pwr) pwr.textContent = `总有效DPS ${formatNum(snap.partySummary?.effectiveDps || 0, 1)}`;

    const formSig = `${state.party.slots.join(',')}|${this.swapSourceSlot ?? 'x'}|${state.roster.map((h) => `${h.id}:${h.level}`).join(',')}`;
    this.ui.renderIfChanged('pcFormGrid', formSig, () => {
      const el = document.getElementById('party-editor-slots');
      if (!el) return;
      el.innerHTML = NINE_GRID_ORDER.map((slotIdx) => {
        const hid = state.party.slots[slotIdx];
        const hero = hid ? state.roster.find((h) => h.id === hid) : null;
        const meta = FORMATION_SLOTS[slotIdx];
        const isSwap = this.swapSourceSlot === slotIdx;
        if (!hero) {
          return `<div class="form-slot-card ${isSwap ? 'swap-src' : ''}" data-form-slot="${slotIdx}">
            <span class="muted-val mono">${meta.label}</span>
            <small class="muted-val">+ 点击上阵</small>
          </div>`;
        }
        return `<div class="form-slot-card filled ${isSwap ? 'swap-src' : ''}" data-form-slot="${slotIdx}">
          <button type="button" class="form-slot-remove" data-remove-slot="${slotIdx}" title="撤回替补">×</button>
          ${renderHeroPortraitSvg(hero.characterId || hero.classId, null, true)}
          <strong style="font-size:12px;">${this.ui.escape(hero.name)}</strong>
          <small class="mono muted-val">${meta.label} · Lv.${hero.level}</small>
        </div>`;
      }).join('');
    });

    const syns = snap.partySummary?.synergies || [];
    const synSig = syns.map((s) => `${s.id}:${s.active ? 1 : 0}`).join(',');
    this.ui.renderIfChanged('pcSynergyList', synSig, () => {
      const el = document.getElementById('synergy-aura-list');
      if (!el) return;
      el.innerHTML = syns.length
        ? syns
            .map(
              (s) => `<div class="row-card">
                <div class="row-info">
                  <div class="row-title">${this.ui.escape(s.name)} <span class="pill-badge" style="color:#6ee7b7;border-color:#10b981">已激活</span></div>
                  <div class="row-desc">${this.ui.escape(s.desc || '')}</div>
                </div>
              </div>`
            )
            .join('')
        : '<div class="muted-val">上阵不同职业搭配即可激活团队羁绊。</div>';
    });
  }

  _renderStatsPane(hero, stats) {
    const sp = this.engine.party.getStatPointsInfo(hero) || { available: 0, total: 0 };
    const free = sp.available;
    const total = sp.total;
    const badge = document.getElementById('hero-stat-points-badge');
    if (badge) badge.textContent = `剩余 ${free} / ${total}`;

    const allocSig = `${hero.id}:${free}:${JSON.stringify(hero.statAlloc || {})}`;
    this.ui.renderIfChanged('pcStatAlloc', allocSig, () => {
      const radar = document.getElementById('hero-stat-radar');
      if (radar) radar.innerHTML = this._buildRadarSvg(hero.statAlloc || {});
      const list = document.getElementById('hero-stat-points');
      if (!list) return;
      list.innerHTML = ATTRIBUTE_ALLOCATIONS.map((a) => {
        const val = hero.statAlloc?.[a.id] || 0;
        return `<div class="row-card">
          <div class="row-info">
            <div class="row-title">${a.name} <span class="pill-badge mono">${val} 点</span></div>
            <div class="row-desc">${a.desc}</div>
          </div>
          <div class="inline-actions">
            <button type="button" class="btn-xs accent" data-alloc-attr="${a.id}" data-alloc-pts="1" ${free >= 1 ? '' : 'disabled'}>+1</button>
            <button type="button" class="btn-xs" data-alloc-attr="${a.id}" data-alloc-pts="5" ${free >= 5 ? '' : 'disabled'}>+5</button>
          </div>
        </div>`;
      }).join('');
    });

    const detailSig = `${hero.id}:${Math.round(stats.maxHp)}:${Math.round(stats.atk)}:${Math.round(stats.magicAtk)}:${Math.round(stats.def)}:${Math.round((stats.critRate || 0) * 1000)}`;
    this.ui.renderIfChanged('pcStatDetails', detailSig, () => {
      const el = document.getElementById('pc-stat-detail-grid');
      if (!el) return;
      el.innerHTML = STAT_META.map(
        (m) => `<div class="stat-kv-card"><span class="muted-val">${m.label}</span><strong class="mono">${m.fmt(stats[m.key] || 0)}</strong></div>`
      ).join('');
    });
  }

  _renderBagPane(snap, hero, stats) {
    const { state } = snap;
    const capEl = document.getElementById('pc-bag-cap');
    if (capEl) capEl.textContent = `${state.inventory.length} / ${state.warehouseCap || 120}`;

    const bagSig = `${hero.id}|${state.inventory.map((i) => `${i.id}:${i.enhanceLevel || 0}`).join(',')}`;
    this.ui.renderIfChanged('pcBagList', bagSig, () => {
      const el = document.getElementById('inventory-list');
      if (!el) return;
      if (!state.inventory.length) {
        el.innerHTML = '<div class="muted-val">共享背包为空，挑战关卡或前往工坊打造获取装备。</div>';
        return;
      }
      el.innerHTML = state.inventory
        .map((item) => {
          const score = calcItemScore(item, hero.classId, stats, hero.level);
          const cur = hero.equipment[item.slot];
          const diff = score - (cur ? calcItemScore(cur, hero.classId, stats, hero.level) : 0);
          const diffHtml = diff >= 0 ? `<span class="delta-pos">+${formatNum(diff, 0)}</span>` : `<span class="delta-neg">${formatNum(diff, 0)}</span>`;
          const wearOk = canWear(item, hero);
          return `<div class="row-card">
            ${renderItemIcon(item.slot, item, hero.classId)}
            <div class="row-info">
              <div class="row-title" style="color:${item.color}">${this.ui.escape(item.name)} <span class="pill-badge">${gearLabel(gearById[item.templateId])}</span></div>
              <div class="row-desc mono">评分 ${formatNum(score, 0)} (${diffHtml}) · ${this.ui.formatMods(item)}</div>
            </div>
            <div class="inline-actions">
              <button type="button" class="btn-xs accent" data-equip="${item.id}" ${wearOk ? '' : 'disabled'}>${wearOk ? '穿戴' : '职业不符'}</button>
              <button type="button" class="btn-xs" data-salvage="${item.id}">+${formatNum(item.salvageGold || 0, 0)}金</button>
            </div>
          </div>`;
        })
        .join('');
    });
  }

  _buildRadarSvg(alloc) {
    const attrs = ATTRIBUTE_ALLOCATIONS;
    const n = attrs.length;
    const C = 120;
    const R = 74;
    const total = attrs.reduce((s, a) => s + (alloc?.[a.id] || 0), 0);
    const perAxis = Math.max(1, total / n);
    const ratio = (id) => Math.min(1, (alloc?.[id] || 0) / perAxis);
    const pt = (i, r) => {
      const ang = -Math.PI / 2 + (i * Math.PI * 2) / n;
      return [C + Math.cos(ang) * r, C + Math.sin(ang) * r];
    };
    const poly = (fn) => Array.from({ length: n }, (_, i) => pt(i, R * fn(i)).map((v) => v.toFixed(1)).join(',')).join(' ');
    const rings = [0.25, 0.5, 0.75, 1].map((k) => `<polygon class="radar-ring" points="${poly(() => k)}" />`).join('');
    const axes = Array.from({ length: n }, (_, i) => {
      const [x, y] = pt(i, R);
      return `<line class="radar-axis" x1="${C}" y1="${C}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" />`;
    }).join('');
    const shape = `<polygon class="radar-shape" points="${poly((i) => ratio(attrs[i].id))}" />`;
    const dots = Array.from({ length: n }, (_, i) => {
      const [x, y] = pt(i, R * ratio(attrs[i].id));
      return `<circle class="radar-dot" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.6" />`;
    }).join('');
    const labels = attrs
      .map((a, i) => {
        const [x, y] = pt(i, R + 17);
        const anchor = x < C - 8 ? 'end' : x > C + 8 ? 'start' : 'middle';
        return `<text class="radar-label" x="${x.toFixed(1)}" y="${(y - 2).toFixed(1)}" text-anchor="${anchor}">${a.name}</text>
          <text class="radar-value mono" x="${x.toFixed(1)}" y="${(y + 10).toFixed(1)}" text-anchor="${anchor}">${alloc?.[a.id] || 0}</text>`;
      })
      .join('');
    return `<svg class="radar-svg" viewBox="0 0 240 240" role="img" aria-label="六维属性雷达图">${rings}${axes}${shape}${dots}${labels}</svg>
      <div class="radar-caption">已分配 <span class="mono">${total}</span> 点</div>`;
  }
}
