import { formatNum, formatPercent } from '../core/NumberUtils.js';
import {
  calcCraftRecipe,
  calcEnhanceSpec,
  CRAFT_TIERS,
  ENHANCE_CONFIG,
  MERGE_CONFIG,
} from '../data/forge.js';
import { calcReforgeCost } from '../data/formulas.js';
import { EQUIPMENT_SLOTS, GEM_LIST, ITEM_RARITIES } from '../data/items.js';
import {
  calcLifeUpgradeCost,
  FORGE_TRADE_MATERIALS,
  LIFE_ACTIVITY_LIST,
  MATERIALS,
} from '../data/lifeSkills.js';
import { ARTIFACTS, RELICS } from '../data/relics.js';
import {
  calcMaterialSellPrice,
  calcShopGoodPrice,
  SHOP_EXCHANGES,
  SHOP_GOLD_GOODS,
} from '../data/shop.js';
import { gearById } from '../data/gear.js';
import { showTemplatePicker, gearLabel } from '../../mobile-ui/gearView.js';
import {
  renderHeroPortraitSvg,
  renderItemIcon,
  renderLabNodeIcon,
  renderMaterialIcon,
} from '../../mobile-ui/portraits.js';

const FORGE_KEY_MATS = [
  'enhance_stone', 'iron_ore', 'mithril_ore', 'leather',
  'thick_hide', 'herb', 'pearl', 'refine_crystal', 'abyss_core',
];

export class DesktopModules {
  constructor(ui) {
    this.ui = ui;
    this.engine = ui.engine;
    this.activeForgeTab = 'enhance';
    this.selectedCraftSlot = 'weapon';
    this._forgeItemId = null;

    this._bindEvents();
  }

  _bindEvents() {
    // 庄园
    document.getElementById('life-activities-grid')?.addEventListener('click', (e) => {
      const up = e.target.closest('button[data-life-upgrade]');
      if (up && !up.disabled) {
        const res = this.engine.upgradeLifeFacility(up.dataset.lifeUpgrade);
        if (res.ok) this.ui.showToast('设施升级成功！');
        else this.ui.showToast(res.reason || '升级失败', true);
        return;
      }
      const task = e.target.closest('button[data-life-task]');
      if (task && !task.disabled) {
        const res = this.engine.selectLifeTask(task.dataset.lifeAct, task.dataset.lifeTask);
        if (res.ok) this.ui.showToast('已切换产出任务');
      }
    });

    // 工坊页签
    document.getElementById('pc-forge-tabs')?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-ftab]');
      if (!btn) return;
      this.activeForgeTab = btn.dataset.ftab;
      document.querySelectorAll('#pc-forge-tabs .studio-tab').forEach((b) =>
        b.classList.toggle('active', b.dataset.ftab === this.activeForgeTab)
      );
      document.querySelectorAll('#panel-forge .studio-pane').forEach((p) =>
        p.classList.toggle('active', p.id === `ftab-${this.activeForgeTab}`)
      );
      this.ui.render(this.engine.getSnapshot(), true);
    });

    document.getElementById('forge-hero-tabs')?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-hero-pick]');
      if (!btn) return;
      this.ui.selectedHeroId = btn.dataset.heroPick;
      this.ui.render(this.engine.getSnapshot(), true);
    });

    document.getElementById('forge-enhance-list')?.addEventListener('click', (e) => {
      const enh = e.target.closest('button[data-forge-enhance]');
      if (enh && !enh.disabled) {
        const res = this.engine.enhanceEquippedItem(this.ui.selectedHeroId, enh.dataset.forgeEnhance);
        if (res.ok) this.ui.showToast(res.success ? `强化成功！当前 +${res.newLevel}` : '强化未成功，已累积保底成功率', !res.success);
        else this.ui.showToast(res.reason || '无法强化', true);
        return;
      }
      const rf = e.target.closest('button[data-forge-reforge]');
      if (rf && !rf.disabled) {
        const res = this.engine.reforgeEquippedItem(this.ui.selectedHeroId, rf.dataset.forgeReforge);
        if (res.ok) this.ui.showToast('词条洗练完成！');
        else this.ui.showToast(res.reason || '洗练失败', true);
      }
    });

    document.getElementById('pc-craft-slots')?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-craft-slot]');
      if (!btn) return;
      this.selectedCraftSlot = btn.dataset.craftSlot;
      this.ui.render(this.engine.getSnapshot(), true);
    });

    document.getElementById('forge-craft-tiers')?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-craft-tier]');
      if (!btn || btn.disabled) return;
      const tpl = document.getElementById('gear-template')?.value || null;
      const res = this.engine.craftEquipment(this.selectedCraftSlot, btn.dataset.craftTier, tpl || null);
      if (res.ok) this.ui.showToast(`打造成功：【${res.item?.name || '新装备'}】已放入背包`);
      else this.ui.showToast(res.reason || '打造失败', true);
    });

    document.getElementById('forge-merge-list')?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-merge-rarity]');
      if (!btn || btn.disabled) return;
      const res = this.engine.mergeInventoryByRarity(btn.dataset.mergeRarity);
      if (res.ok) this.ui.showToast(`合成成功：【${res.item?.name || '高阶装备'}】`);
      else this.ui.showToast(res.reason || '合成失败', true);
    });

    document.getElementById('forge-gem-panel')?.addEventListener('change', (e) => {
      if (e.target.id === 'forge-item-select') {
        this._forgeItemId = e.target.value;
        this.ui.render(this.engine.getSnapshot(), true);
      }
    });

    document.getElementById('forge-gem-panel')?.addEventListener('click', (e) => {
      const drill = e.target.closest('button[data-drill-item]');
      if (drill && !drill.disabled) {
        const res = this.engine.drillItem(drill.dataset.drillItem);
        if (res.ok) this.ui.showToast('装备钻孔成功！');
        else this.ui.showToast(res.reason || '钻孔失败', true);
        return;
      }
      const sock = e.target.closest('button[data-socket-gem]');
      if (sock && !sock.disabled) {
        const targetId = document.getElementById('forge-item-select')?.value;
        const res = this.engine.socketGem(targetId, sock.dataset.socketGem);
        if (res.ok) this.ui.showToast('宝石镶嵌成功！');
        else this.ui.showToast(res.reason || '镶嵌失败', true);
        return;
      }
      const fuse = e.target.closest('button[data-fuse-items]');
      if (fuse && !fuse.disabled) {
        const baseId = document.getElementById('forge-item-select')?.value;
        const feedId = document.getElementById('forge-fuse-feed')?.value;
        const res = this.engine.fuseItems(baseId, feedId);
        if (res.ok) this.ui.showToast(res.success ? '装备融合成功！' : '融合失败，材料已消耗', !res.success);
        else this.ui.showToast(res.reason || '无法融合', true);
      }
    });

    // 集市
    document.getElementById('shop-buy-list')?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-shop-buy]');
      if (!btn || btn.disabled) return;
      const res = this.engine.buyShopGood(btn.dataset.shopBuy);
      if (res.ok) this.ui.showToast(`购买成功：${res.summary || '物品已入库'}`);
      else this.ui.showToast(res.reason || '购买失败', true);
    });

    document.getElementById('shop-exchange-list')?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-shop-exchange]');
      if (!btn || btn.disabled) return;
      const res = this.engine.exchangeShop(btn.dataset.shopExchange, Number(btn.dataset.times || 1));
      if (res.ok) this.ui.showToast('原料置换成功！');
      else this.ui.showToast(res.reason || '材料不足', true);
    });

    document.getElementById('shop-sell-list')?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-sell-mat]');
      if (!btn || btn.disabled) return;
      const id = btn.dataset.sellMat;
      const qty = btn.dataset.sellQty === 'all' ? (this.engine.state.materials[id] || 0) : Number(btn.dataset.sellQty || 1);
      const res = this.engine.sellMaterial(id, qty);
      if (res.ok) this.ui.showToast(`出售获得 ${formatNum(res.gold || 0, 0)} 金币`);
      else this.ui.showToast(res.reason || '出售失败', true);
    });

    // 异界迷宫
    document.getElementById('btn-tower-enter')?.addEventListener('click', () => {
      const res = this.engine.enterTower();
      if (res.ok) this.ui.showToast('已进入异界迷宫第 1 层！');
      else this.ui.showToast(res.reason || '尚未解锁异界迷宫', true);
    });

    document.getElementById('btn-tower-advance')?.addEventListener('click', () => {
      const res = this.engine.advanceTowerFloor();
      if (res.ok) this.ui.showToast(`已进入异界迷宫第 ${this.engine.state.tower.floor} 层`);
      else this.ui.showToast(res.reason || '无法前往下一层', true);
    });

    document.getElementById('btn-tower-exit')?.addEventListener('click', () => {
      const res = this.engine.exitTower();
      if (res.ok) this.ui.showToast('已退出异界迷宫');
    });

    document.getElementById('tower-board-panel')?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-lab-node]');
      if (!btn || btn.disabled) return;
      const res = this.engine.selectTowerNode(btn.dataset.labNode);
      if (!res.ok) {
        this.ui.showToast(res.reason || '无法前往该节点', true);
        return;
      }
      if (res.startedBattle) {
        this.ui.switchTab('battle');
        this.ui.showToast('⚔️ 遭遇迷宫守军，进入战术战斗！');
      } else if (res.message) {
        this.ui.showToast(res.message);
      }
    });

    document.getElementById('tower-relic-pending')?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-tower-relic]');
      if (!btn) return;
      const res = this.engine.chooseTowerRelic(btn.dataset.towerRelic);
      if (res.ok) this.ui.showToast('已装备圣遗物！');
      else this.ui.showToast(res.reason || '选择失败', true);
    });

    document.getElementById('tower-wagon-panel')?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-wagon-idx]');
      if (!btn) return;
      const res = this.engine.chooseTowerWagon(Number(btn.dataset.wagonIdx));
      if (res.ok) this.ui.showToast(Number(btn.dataset.wagonIdx) < 0 ? '已跳过灵魂马车' : '临时佣兵已加入本局迷宫！');
      else this.ui.showToast(res.reason || '选择失败', true);
    });
  }

  renderLifeTab(snap) {
    const { state } = snap;
    let expPerMin = 0;
    let goldPerMin = 0;
    let stonePerMin = 0;
    for (const cfg of LIFE_ACTIVITY_LIST) {
      const slot = state.life[cfg.id];
      const task = cfg.tasks.find((t) => t.id === slot.taskId) || cfg.tasks[0];
      const dur = this.engine.life.getCycleDuration(cfg, task, slot.level);
      const avgMul = 1 + this.engine.life.getDoubleChance(cfg, slot.level);
      const y = this.engine.life.estimateTaskYield(state, task);
      expPerMin += (y.exp * avgMul * 60) / dur;
      goldPerMin += (y.gold * avgMul * 60) / dur;
      stonePerMin += (((y.stoneMin + y.stoneMax) / 2) * avgMul * 60) / dur;
    }

    const lt = state.lifeTracker || { totalExp: 0, totalGold: 0, totalStones: 0 };
    const sumEl = document.getElementById('life-core-summary');
    if (sumEl) {
      sumEl.innerHTML = `
        <div class="row-card">
          <div class="row-info">
            <div class="row-title"><img class="pixel-ico-sm" src="./assets/pixel/ui/exp.png" alt="" /> 经验池产出</div>
            <div class="row-desc mono">累计 ${formatNum(lt.totalExp, 0)} EXP</div>
          </div>
          <span class="pill-badge mono" style="color:#93c5fd">${formatNum(expPerMin, 0)}/分</span>
        </div>
        <div class="row-card">
          <div class="row-info">
            <div class="row-title"><img class="pixel-ico-sm" src="./assets/pixel/ui/gold.png" alt="" /> 金币产出</div>
            <div class="row-desc mono">累计 ${formatNum(lt.totalGold, 0)} 金币</div>
          </div>
          <span class="pill-badge mono" style="color:#fcd34d">${formatNum(goldPerMin, 0)}/分</span>
        </div>
        <div class="row-card">
          <div class="row-info">
            <div class="row-title">${renderMaterialIcon('enhance_stone')} 强化石产出</div>
            <div class="row-desc mono">库存 ×${formatNum(state.materials.enhance_stone || 0, 0)}</div>
          </div>
          <span class="pill-badge mono" style="color:#6ee7b7">${stonePerMin.toFixed(1)}/分</span>
        </div>`;
    }

    const structSig = `${state.stage.maxUnlocked}|${LIFE_ACTIVITY_LIST.map((cfg) => {
      const slot = state.life[cfg.id];
      const cost = calcLifeUpgradeCost(cfg, slot.level);
      return `${cfg.id}:${slot.level}:${slot.taskId}:${slot.level < cfg.maxLevel && state.currencies.gold >= cost ? 1 : 0}`;
    }).join(',')}`;

    this.ui.renderIfChanged('pcLifeCards', structSig, () => {
      const grid = document.getElementById('life-activities-grid');
      if (!grid) return;
      grid.innerHTML = LIFE_ACTIVITY_LIST.map((cfg) => {
        const slot = state.life[cfg.id];
        const task = cfg.tasks.find((t) => t.id === slot.taskId) || cfg.tasks[0];
        const dbl = this.engine.life.getDoubleChance(cfg, slot.level);
        const upCost = calcLifeUpgradeCost(cfg, slot.level);
        const canUp = slot.level < cfg.maxLevel && state.currencies.gold >= upCost;
        const auraVal = formatPercent(Math.max(0, slot.level - 1) * cfg.auraPerLevel, 1);

        const tasksHtml = cfg.tasks
          .map((t) => {
            const locked = slot.level < t.unlockLevel;
            const active = t.id === task.id;
            const y = this.engine.life.estimateTaskYield(state, t);
            const parts = [];
            if (y.exp > 0) parts.push(`经验 +${formatNum(y.exp, 0)}`);
            if (y.gold > 0) parts.push(`金币 +${formatNum(y.gold, 0)}`);
            if (y.stoneMax > 0) parts.push(`强化石 ×${y.stoneMin}~${y.stoneMax}`);
            return `<button type="button" class="life-task-btn ${active ? 'active' : ''}" data-life-act="${cfg.id}" data-life-task="${t.id}" ${locked ? 'disabled' : ''}>
              <span><strong>${t.name}</strong> <span class="muted-val">(${parts.join(' / ')})</span></span>
              <span class="pill-badge mono">${locked ? `Lv.${t.unlockLevel}解锁` : `${this.engine.life.getCycleDuration(cfg, t, slot.level).toFixed(1)}s`}</span>
            </button>`;
          })
          .join('');

        return `<div class="glass-card">
          <div class="card-head">
            <h3>${cfg.icon} ${cfg.name} <span class="pill-badge mono">Lv.${slot.level}/${cfg.maxLevel}</span></h3>
            <button type="button" class="btn-xs accent" data-life-upgrade="${cfg.id}" ${canUp ? '' : 'disabled'}>升级 (${formatNum(upCost, 0)}金)</button>
          </div>
          <div class="row-desc">${cfg.desc} · ${cfg.auraLabel} +${auraVal} · 双倍暴击 ${formatPercent(dbl, 0)}</div>
          <div class="row-desc mono" data-life-prog="${cfg.id}" style="margin-top:6px;"></div>
          <div class="life-progress-track"><div class="life-progress-fill" data-life-bar="${cfg.id}"></div></div>
          <div class="stack-sm">${tasksHtml}</div>
        </div>`;
      }).join('');
    });

    for (const cfg of LIFE_ACTIVITY_LIST) {
      const slot = state.life[cfg.id];
      const task = cfg.tasks.find((t) => t.id === slot.taskId) || cfg.tasks[0];
      const dur = this.engine.life.getCycleDuration(cfg, task, slot.level);
      const pct = Math.min(100, (slot.progress / dur) * 100);
      const progEl = document.querySelector(`[data-life-prog="${cfg.id}"]`);
      const barEl = document.querySelector(`[data-life-bar="${cfg.id}"]`);
      if (progEl) progEl.textContent = `产出中：${task.name} (${slot.progress.toFixed(1)}s / ${dur.toFixed(1)}s)`;
      if (barEl) barEl.style.width = `${pct}%`;
    }
  }

  renderForgeTab(snap) {
    const { state } = snap;
    const matSig = FORGE_KEY_MATS.map((id) => state.materials[id] || 0).join(',');
    this.ui.renderIfChanged('pcForgeMats', matSig, () => {
      const el = document.getElementById('forge-mat-bar');
      if (!el) return;
      el.innerHTML = FORGE_KEY_MATS.map((id) => {
        const m = MATERIALS[id];
        const qty = state.materials[id] || 0;
        return `<span class="mat-pill">${renderMaterialIcon(id)} <span>${m.name}</span> <strong style="color:${qty > 0 ? '#93c5fd' : 'var(--muted)'}">${formatNum(qty, 0)}</strong></span>`;
      }).join('');
    });

    if (this.activeForgeTab === 'enhance') {
      const tabSig = `${this.ui.selectedHeroId}|${state.roster.map((h) => `${h.id}:${h.level}`).join(',')}`;
      this.ui.renderIfChanged('pcForgeHeroes', tabSig, () => {
        const el = document.getElementById('forge-hero-tabs');
        if (!el) return;
        el.innerHTML = state.roster
          .map((h) => `<button type="button" class="hero-pill-btn ${h.id === this.ui.selectedHeroId ? 'active' : ''}" data-hero-pick="${h.id}">
            ${renderHeroPortraitSvg(h.characterId || h.classId, null, true)}
            <span class="hero-pill-meta"><strong>${this.ui.escape(h.name)}</strong><small class="mono">Lv.${h.level}</small></span>
          </button>`)
          .join('');
      });

      const hero = state.roster.find((h) => h.id === this.ui.selectedHeroId) || state.roster[0];
      if (hero) {
        const enhSig = `${hero.id}|${state.materials.enhance_stone || 0}|${Math.floor(state.currencies.gold)}|` +
          EQUIPMENT_SLOTS.map((s) => {
            const it = hero.equipment[s.id];
            return it ? `${it.id}:${it.enhanceLevel || 0}:${it.enhancePity || 0}:${it.score}` : 'empty';
          }).join('|');
        this.ui.renderIfChanged('pcForgeEnhance', enhSig, () => {
          const el = document.getElementById('forge-enhance-list');
          if (!el) return;
          el.innerHTML = EQUIPMENT_SLOTS.map((slot) => {
            const item = hero.equipment[slot.id];
            if (!item) {
              return `<div class="row-card">${renderItemIcon(slot.id, null, hero.classId)}<div class="row-info"><div class="row-title">${slot.name}</div><div class="row-desc">未穿戴装备</div></div></div>`;
            }
            const spec = calcEnhanceSpec(item);
            const pity = item.enhancePity || 0;
            const rate = Math.min(1, spec.baseRate + pity);
            const maxed = spec.currentLevel >= ENHANCE_CONFIG.MAX_LEVEL;
            const canEnh = !maxed && state.currencies.gold >= spec.goldCost && (state.materials.enhance_stone || 0) >= spec.stoneCost;
            const rfCost = calcReforgeCost(item);
            const canRf = item.rarity !== 'common' && state.currencies.gold >= rfCost;
            return `<div class="row-card">
              ${renderItemIcon(slot.id, item, hero.classId)}
              <div class="row-info">
                <div class="row-title" style="color:${item.color}"><span class="pill-badge mono" style="color:#fcd34d">+${spec.currentLevel}</span> ${this.ui.escape(item.name)}</div>
                <div class="row-desc mono">${this.ui.formatMods(item)}</div>
                <div class="row-desc mono">${maxed ? '已强化满级' : `强化石×${spec.stoneCost} + ${formatNum(spec.goldCost, 0)}金 · 成功率 ${formatPercent(rate, 0)}`}</div>
              </div>
              <div class="inline-actions">
                <button type="button" class="btn-xs accent" data-forge-enhance="${slot.id}" ${canEnh ? '' : 'disabled'}>强化 +1</button>
                <button type="button" class="btn-xs" data-forge-reforge="${slot.id}" ${canRf ? '' : 'disabled'}>洗练(${formatNum(rfCost, 0)})</button>
              </div>
            </div>`;
          }).join('');
        });
      }
    } else if (this.activeForgeTab === 'craft') {
      const ilvl = document.getElementById('forge-craft-ilvl');
      if (ilvl) ilvl.textContent = `产出装等 Lv.${state.stage.maxUnlocked}`;
      this.ui.renderIfChanged('pcCraftSlots', this.selectedCraftSlot, () => {
        const el = document.getElementById('pc-craft-slots');
        if (!el) return;
        el.innerHTML = EQUIPMENT_SLOTS.map(
          (s) => `<button type="button" class="btn-xs ${s.id === this.selectedCraftSlot ? 'active' : ''}" data-craft-slot="${s.id}">${s.name}</button>`
        ).join('');
      });
      const tiersEl = document.getElementById('forge-craft-tiers');
      if (tiersEl) showTemplatePicker(tiersEl, this.selectedCraftSlot);
      const craftSig = `${this.selectedCraftSlot}|${state.stage.maxUnlocked}|${matSig}|${Math.floor(state.currencies.gold)}`;
      this.ui.renderIfChanged('pcCraftTiers', craftSig, () => {
        if (!tiersEl) return;
        tiersEl.innerHTML = CRAFT_TIERS.map((tier) => {
          const recipe = calcCraftRecipe(this.selectedCraftSlot, tier.id, state.stage.maxUnlocked);
          const hasMats = this.engine.life.hasMaterials(state, recipe.materials);
          const hasGold = state.currencies.gold >= recipe.goldCost;
          const matText = Object.entries(recipe.materials)
            .map(([id, need]) => {
              const own = state.materials[id] || 0;
              return `<span class="${own >= need ? 'delta-pos' : 'delta-neg'}">${MATERIALS[id].name} ${own}/${need}</span>`;
            })
            .join(' · ');
          return `<div class="row-card">
            <div class="row-info">
              <div class="row-title">${tier.name}</div>
              <div class="row-desc">${tier.desc}</div>
              <div class="row-desc mono">消耗：${matText} · ${formatNum(recipe.goldCost, 0)} 金币</div>
            </div>
            <button type="button" class="btn-xs accent" data-craft-tier="${tier.id}" ${hasMats && hasGold ? '' : 'disabled'}>打造</button>
          </div>`;
        }).join('');
      });
    } else if (this.activeForgeTab === 'merge') {
      const mSig = `${Math.floor(state.currencies.gold)}|${state.inventory.map((i) => i.rarity).join(',')}`;
      this.ui.renderIfChanged('pcForgeMerge', mSig, () => {
        const el = document.getElementById('forge-merge-list');
        if (!el) return;
        el.innerHTML = ITEM_RARITIES.slice(0, -1)
          .map((r, idx) => {
            const nextR = ITEM_RARITIES[idx + 1];
            const matching = state.inventory.filter((it) => it.rarity === r.id);
            const avgIlvl = matching.length ? Math.round(matching.reduce((s, it) => s + it.itemLevel, 0) / matching.length) : state.stage.maxUnlocked;
            const goldCost = Math.floor(MERGE_CONFIG.GOLD_MULTIPLIER * Math.pow(1.13, Math.max(0, avgIlvl - 1)) * (idx + 1));
            const ok = matching.length >= MERGE_CONFIG.REQUIRED_COUNT && state.currencies.gold >= goldCost;
            return `<div class="row-card">
              <div class="row-info">
                <div class="row-title"><span style="color:${r.color}">${r.name}×3</span> → <span style="color:${nextR.color}">${nextR.name}×1</span> <span class="pill-badge mono">现有 ${matching.length}</span></div>
                <div class="row-desc mono">消耗 3 件同品质装备 + ${formatNum(goldCost, 0)} 金币</div>
              </div>
              <button type="button" class="btn-xs accent" data-merge-rarity="${r.id}" ${ok ? '' : 'disabled'}>三合一合成</button>
            </div>`;
          })
          .join('');
      });
    } else if (this.activeForgeTab === 'gem') {
      const allItems = [];
      for (const h of state.roster) {
        for (const it of Object.values(h.equipment || {})) if (it) allItems.push({ item: it, label: `${h.name}·${it.slotName}` });
      }
      for (const it of state.inventory) allItems.push({ item: it, label: `背包·${it.slotName}` });
      const gSig = `${this._forgeItemId || ''}|${allItems.map((x) => `${x.item.id}:${x.item.sockets || 0}:${(x.item.gems || []).join('.')}`).join(',')}|${GEM_LIST.map((g) => state.gems?.[g.id] || 0).join(',')}`;
      this.ui.renderIfChanged('pcForgeGems', gSig, () => {
        const el = document.getElementById('forge-gem-panel');
        if (!el) return;
        const sel = this._forgeItemId && allItems.some((x) => x.item.id === this._forgeItemId) ? this._forgeItemId : allItems[0]?.item.id || '';
        const opts = allItems.map((x) => `<option value="${x.item.id}" ${x.item.id === sel ? 'selected' : ''}>${x.label} · ${x.item.name} (${(x.item.gems || []).filter(Boolean).length}/${x.item.sockets || 0}孔)</option>`).join('');
        const gemsHtml = GEM_LIST.map((g) => {
          const n = state.gems?.[g.id] || 0;
          return `<span class="mat-pill">💎 ${g.name} ×${n} <button type="button" class="btn-xs" data-socket-gem="${g.id}" ${n > 0 && sel ? '' : 'disabled'}>镶嵌</button></span>`;
        }).join('');
        el.innerHTML = `
          <div class="row-card">
            <div class="row-info">
              <div class="row-title">目标装备</div>
              <select id="forge-item-select" style="width:100%;margin-top:6px;padding:6px;background:#0b1326;border:1px solid var(--rim);border-radius:8px;">${opts || '<option value="">暂无可用装备</option>'}</select>
            </div>
            <button type="button" class="btn-xs accent" data-drill-item="${sel}" ${sel ? '' : 'disabled'}>钻孔 +1</button>
          </div>
          <div class="row-card"><div class="row-info"><div class="row-title">宝石库存</div><div class="mat-chip-row" style="margin-top:6px;">${gemsHtml}</div></div></div>
          <div class="row-card">
            <div class="row-info">
              <div class="row-title">装备融合（同部位主副融合）</div>
              <select id="forge-fuse-feed" style="width:100%;margin-top:6px;padding:6px;background:#0b1326;border:1px solid var(--rim);border-radius:8px;">${opts || '<option value="">暂无材料装备</option>'}</select>
            </div>
            <button type="button" class="btn-xs accent" data-fuse-items="1" ${allItems.length >= 2 ? '' : 'disabled'}>融合</button>
          </div>`;
      });
    }
  }

  renderShopTab(snap) {
    const { state } = snap;
    const maxStage = state.stage.maxUnlocked;

    const buySig = `${maxStage}|${Math.floor(state.currencies.gold)}`;
    this.ui.renderIfChanged('pcShopBuy', buySig, () => {
      const el = document.getElementById('shop-buy-list');
      if (!el) return;
      el.innerHTML = SHOP_GOLD_GOODS.map((g) => {
        const price = calcShopGoodPrice(g, maxStage);
        return `<div class="row-card">
          <div class="row-info"><div class="row-title">${g.name}</div><div class="row-desc">${g.desc}</div></div>
          <button type="button" class="btn-xs accent" data-shop-buy="${g.id}" ${state.currencies.gold >= price ? '' : 'disabled'}>${formatNum(price, 0)} 金</button>
        </div>`;
      }).join('');
    });

    const exSig = SHOP_EXCHANGES.map((ex) => Object.keys(ex.give).map((k) => state.materials[k] || 0).join(':')).join('|');
    this.ui.renderIfChanged('pcShopEx', exSig, () => {
      const el = document.getElementById('shop-exchange-list');
      if (!el) return;
      el.innerHTML = SHOP_EXCHANGES.map((ex) => {
        const can1 = this.engine.life.hasMaterials(state, ex.give);
        const give5 = Object.fromEntries(Object.entries(ex.give).map(([k, v]) => [k, v * 5]));
        const can5 = this.engine.life.hasMaterials(state, give5);
        const giveText = Object.entries(ex.give)
          .map(([k, v]) => `<span class="${(state.materials[k] || 0) >= v ? 'delta-pos' : 'delta-neg'}">${MATERIALS[k].name} ${state.materials[k] || 0}/${v}</span>`)
          .join(' + ');
        return `<div class="row-card">
          <div class="row-info"><div class="row-title">${ex.name}</div><div class="row-desc mono">${giveText}</div></div>
          <div class="inline-actions">
            <button type="button" class="btn-xs accent" data-shop-exchange="${ex.id}" data-times="1" ${can1 ? '' : 'disabled'}>换×1</button>
            <button type="button" class="btn-xs" data-shop-exchange="${ex.id}" data-times="5" ${can5 ? '' : 'disabled'}>×5</button>
          </div>
        </div>`;
      }).join('');
    });

    const sellSig = `${maxStage}|${FORGE_TRADE_MATERIALS.map((m) => state.materials[m.id] || 0).join(',')}`;
    this.ui.renderIfChanged('pcShopSell', sellSig, () => {
      const el = document.getElementById('shop-sell-list');
      if (!el) return;
      el.innerHTML = FORGE_TRADE_MATERIALS.map((m) => {
        const own = state.materials[m.id] || 0;
        const unit = calcMaterialSellPrice(m, maxStage);
        return `<div class="row-card">
          ${renderMaterialIcon(m.id)}
          <div class="row-info"><div class="row-title">${m.name} <span class="pill-badge mono">×${formatNum(own, 0)}</span></div><div class="row-desc mono">单价 ${formatNum(unit, 0)} 金币</div></div>
          <div class="inline-actions">
            <button type="button" class="btn-xs" data-sell-mat="${m.id}" data-sell-qty="1" ${own >= 1 ? '' : 'disabled'}>×1</button>
            <button type="button" class="btn-xs accent" data-sell-mat="${m.id}" data-sell-qty="all" ${own >= 1 ? '' : 'disabled'}>全卖</button>
          </div>
        </div>`;
      }).join('');
    });
  }

  renderTowerTab(snap) {
    const t = snap.towerInfo || this.engine.getTowerInfo();
    const unlocked = (snap.unlocks || []).find((u) => u.id === 'tower')?.unlocked;
    const active = Boolean(t.active);

    const lockEl = document.getElementById('tower-lock-hint');
    if (lockEl) lockEl.textContent = unlocked ? '' : '通关至第 6 章（节点 21）解锁异界迷宫远征。';
    const metaEl = document.getElementById('tower-meta');
    if (metaEl) {
      metaEl.textContent = `第 ${t.floor} 层（最高 ${t.best} 层） · 已清 ${t.nodesCleared} 格 · 佣兵 ${t.mercenaryCount} 人 · 诅咒 ${t.curses} 层 (+${Math.round((t.curseMul - 1) * 100)}%)`;
    }

    const enterBtn = document.getElementById('btn-tower-enter');
    const advBtn = document.getElementById('btn-tower-advance');
    const exitBtn = document.getElementById('btn-tower-exit');
    if (enterBtn) enterBtn.disabled = !unlocked || active;
    if (advBtn) {
      advBtn.classList.toggle('hidden', !(active && t.floorCleared));
      advBtn.disabled = Boolean(t.pendingRelics?.length);
    }
    if (exitBtn) exitBtn.disabled = !active;

    const boardSig = `${active}:${t.floor}:${t.currentRow}:${t.nodesCleared}:${(t.reachableIds || []).join(',')}`;
    this.ui.renderIfChanged('pcTowerBoard', boardSig, () => {
      const panel = document.getElementById('tower-board-panel');
      if (!panel) return;
      if (!active || !t.board) {
        panel.innerHTML = '<div class="muted-val">点击上方「进入异界迷宫」开启六层菱形棋盘探索。沿途可三选一获取圣遗物，或在温泉回血、复活、招募灵魂马车佣兵。</div>';
        return;
      }
      const reachSet = new Set(t.reachableIds || []);
      panel.innerHTML = `<div class="desk-lab-board">${[...t.board]
        .reverse()
        .map(
          (rowNodes) => `<div class="desk-lab-row">${rowNodes
            .map((n) => {
              const isReach = reachSet.has(n.id);
              const isMissed = n.row <= t.currentRow && !n.visited;
              return `<button type="button" class="desk-lab-node ${isReach ? 'reachable' : ''} ${n.cleared ? 'cleared' : ''} ${isMissed ? 'dimmed' : ''}" data-lab-node="${n.id}" ${isReach ? '' : 'disabled'}>
                ${renderLabNodeIcon(n.type)}
                <strong>${n.name}</strong>
                <small class="mono">${n.cleared ? '已通过' : isReach ? '前往' : `Lv.${n.stage}`}</small>
              </button>`;
            })
            .join('')}</div>`
        )
        .join('')}</div>`;
    });

    const pendingSig = `${(t.pendingRelics || []).join(',')}|${(t.pendingWagon || []).length}|${(t.relics || []).join(',')}|${(t.artifacts || []).join(',')}|${t.curses}`;
    this.ui.renderIfChanged('pcTowerSide', pendingSig, () => {
      const rp = document.getElementById('tower-relic-pending');
      if (rp) {
        rp.innerHTML = (t.pendingRelics || []).length
          ? t.pendingRelics.map((id) => {
              const r = RELICS[id];
              return r ? `<div class="row-card"><div class="row-info"><div class="row-title">${r.name}</div><div class="row-desc">${r.desc}</div></div><button type="button" class="btn-xs accent" data-tower-relic="${r.id}">选择</button></div>` : '';
            }).join('')
          : '<div class="muted-val">迷宫战斗胜利后触发三选一圣遗物。</div>';
      }

      const wp = document.getElementById('tower-wagon-panel');
      if (wp) {
        wp.innerHTML = (t.pendingWagon || []).length
          ? t.pendingWagon.map((w, idx) => `<div class="row-card"><div class="row-info"><div class="row-title">${this.ui.escape(w.name)} <span class="pill-badge mono">Lv.${w.level}</span></div><div class="row-desc">${this.ui.escape(w.className)} · ${this.ui.escape(w.roleLabel || '')}</div></div><button type="button" class="btn-xs accent" data-wagon-idx="${idx}">招募</button></div>`).join('') +
            '<button type="button" class="btn-xs" data-wagon-idx="-1">跳过马车</button>'
          : '<div class="muted-val">抵达「灵魂马车」格后可招募临时强力佣兵。</div>';
      }

      const ci = document.getElementById('tower-curse-info');
      if (ci) ci.innerHTML = `<div class="row-card"><div class="row-info"><div class="row-title">迷宫诅咒 ×${t.curses}</div><div class="row-desc">敌方生命与攻击 +${Math.round((t.curseMul - 1) * 100)}%</div></div></div>`;

      const rl = document.getElementById('tower-relic-list');
      if (rl) {
        rl.innerHTML = (t.relics || []).length
          ? t.relics.map((id) => RELICS[id] ? `<div class="row-card"><div class="row-info"><div class="row-title">${RELICS[id].name}</div><div class="row-desc">${RELICS[id].desc}</div></div></div>` : '').join('')
          : '<div class="muted-val">本局暂未获得圣遗物</div>';
      }

      const al = document.getElementById('tower-artifact-list');
      if (al) {
        al.innerHTML = (t.artifacts || []).length
          ? t.artifacts.map((id) => ARTIFACTS[id] ? `<div class="row-card"><div class="row-info"><div class="row-title">👑 ${ARTIFACTS[id].name}</div><div class="row-desc">${ARTIFACTS[id].desc}</div></div></div>` : '').join('')
          : '<div class="muted-val">每通关 3 层解锁一件永久神器</div>';
      }
    });
  }

  openSettingsModal() {
    this.ui.openModal('设置与存档管理', `
      <div class="row-card">
        <div class="row-info">
          <div class="row-title">视觉与动效偏好</div>
          <div class="row-desc">可在护眼模式下关闭闪光与强动效，不影响战斗结算。</div>
        </div>
        <div class="inline-actions">
          <label class="opt-toggle" style="padding:5px 9px;"><span>像素特效</span><input type="checkbox" data-set-pref="vfxEnabled" ${this.ui.prefs.vfxEnabled ? 'checked' : ''} /></label>
          <label class="opt-toggle" style="padding:5px 9px;"><span>减少动效</span><input type="checkbox" data-set-pref="reduceMotion" ${this.ui.prefs.reduceMotion ? 'checked' : ''} /></label>
        </div>
      </div>

      <div class="row-card">
        <div class="row-info">
          <div class="row-title">⏱️ 离线庄园收益演算</div>
          <div class="row-desc">立即结算 1 小时庄园挂机收益（金币 / 经验池 / 强化石）。</div>
        </div>
        <button type="button" class="accent" data-set-offline="3600">领取 +1h 收益</button>
      </div>

      <div class="stack-sm">
        <div class="row-title">💾 存档导入与导出</div>
        <textarea id="pc-save-io" class="save-textarea mono" placeholder="点击「导出存档」生成存档串，或在此粘贴存档串后点击「导入存档」"></textarea>
        <div class="inline-actions">
          <button type="button" data-set-export="1">导出存档</button>
          <button type="button" class="accent" data-set-import="1">导入存档</button>
          <button type="button" class="danger" data-set-reset="1">重置存档</button>
        </div>
      </div>

      <div class="row-card">
        <div class="row-info">
          <div class="row-title">版本切换</div>
          <div class="row-desc">桌面端与竖屏手游版共享同一份本地存档与核心引擎。</div>
        </div>
        <a href="./mobile-ui/" class="btn-glass" style="text-decoration:none;color:var(--text);">📱 打开竖屏手游版</a>
      </div>
    `, (body) => {
      body.addEventListener('change', (e) => {
        const inp = e.target.closest('input[data-set-pref]');
        if (inp) this.ui.setPref(inp.dataset.setPref, inp.checked);
      });
      body.addEventListener('click', (e) => {
        if (e.target.closest('[data-set-offline]')) {
          const rep = this.engine.simulateOffline(3600);
          this.ui.showToast(`离线 +1h 收益：+${formatNum(rep.gold || 0, 0)} 金币 / +${formatNum(rep.exp || 0, 0)} 经验`);
          return;
        }
        if (e.target.closest('[data-set-export]')) {
          const code = this.engine.exportSave();
          const ta = body.querySelector('#pc-save-io');
          if (ta) { ta.value = code; ta.select(); }
          navigator.clipboard?.writeText(code).catch(() => {});
          this.ui.showToast('存档串已生成（并尝试复制到剪贴板）');
          return;
        }
        if (e.target.closest('[data-set-import]')) {
          const code = body.querySelector('#pc-save-io')?.value?.trim();
          if (!code) return this.ui.showToast('请先粘贴存档串', true);
          try {
            this.engine.importSave(code);
            this.ui.showToast('存档导入成功！');
            this.ui.closeModal();
          } catch (err) {
            this.ui.showToast(`导入失败：${err.message || '存档格式无效'}`, true);
          }
          return;
        }
        if (e.target.closest('[data-set-reset]')) {
          if (window.confirm('确定清空当前存档并重新开始冒险？此操作不可撤销。')) {
            this.engine.resetSave();
            this.ui.closeModal();
            this.ui.showToast('存档已重置');
          }
        }
      });
    });
  }
}
