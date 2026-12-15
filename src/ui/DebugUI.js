import { gearById, canWear } from '../data/gear.js';
import { showTemplatePicker, gearLabel, preview } from '../../mobile-ui/gearView.js';
import { Events } from '../core/EventBus.js';
import { formatDuration, formatNum, formatPercent } from '../core/NumberUtils.js';
import {
  ATTRIBUTE_ALLOCATIONS,
  CLASSES,
  CLASS_STAT_PRIORITY,
  FORMATION_SLOTS,
  MAX_EQUIPPED_ACTIVES,
  MAX_EQUIPPED_ULTIMATES,
  MAX_PARTY_DEPLOY,
  RECRUIT_CONFIG,
} from '../data/classes.js';
import { CHARACTERS, CHARACTER_LIST } from '../data/characters.js';
import { SKILLS_MAP } from '../data/skills.js';
import { getEffectiveSkillForHero, getHeroSkillTreeNodes, getSpecBranches } from '../data/skillTrees.js';
import {
  calcCraftRecipe,
  calcEnhanceSpec,
  CRAFT_TIERS,
  ENHANCE_CONFIG,
  MERGE_CONFIG,
} from '../data/forge.js';
import {
  SKILL_LEVEL_REQUIREMENTS,
  SKILL_MAX_LEVEL,
  calcBaseSkillCooldownTurns,
  calcEffectiveCooldownTurns,
  calcItemScore,
  calcReforgeCost,
  calcSkillLevelMultiplier,
} from '../data/formulas.js';
import { EQUIPMENT_SLOTS, ITEM_RARITIES } from '../data/items.js';
import {
  calcLifeUpgradeCost,
  FORGE_TRADE_MATERIALS,
  LIFE_ACTIVITY_LIST,
  MATERIALS,
} from '../data/lifeSkills.js';
import { parseStageIndex } from '../data/monsters.js';
import { CONSUMABLE_LIST } from '../data/consumables.js';
import { GEM_LIST } from '../data/items.js';
import { ARTIFACTS, RELICS } from '../data/relics.js';
import { enemySpriteImg, heroSpriteImg } from '../data/heroArt.js';
import {
  calcMaterialSellPrice,
  calcShopGoodPrice,
  SHOP_EXCHANGES,
  SHOP_GOLD_GOODS,
} from '../data/shop.js';

const STAT_META = [
  { key: 'maxHp', label: '最大生命', fmt: (v) => formatNum(v, 0) },
  { key: 'atk', label: '攻击力', fmt: (v) => formatNum(v, 0) },
  { key: 'def', label: '防御力', fmt: (v) => formatNum(v, 0) },
  { key: 'magicAtk', label: '法伤', fmt: (v) => formatNum(v, 0) },
  { key: 'magicDef', label: '魔抗', fmt: (v) => formatNum(v, 0) },
  { key: 'cdr', label: '冷却缩减 (上限60%)', fmt: (v) => formatPercent(v) },
  { key: 'critRate', label: '暴击率', fmt: (v) => formatPercent(v) },
  { key: 'critDmg', label: '暴击伤害', fmt: (v) => formatPercent(v, 0) },
  { key: 'armorPen', label: '穿甲', fmt: (v) => formatPercent(v) },
  { key: 'lifesteal', label: '生命偷取', fmt: (v) => formatPercent(v) },
  { key: 'hpRegen', label: '每秒回血', fmt: (v) => formatNum(v, 1) },
  { key: 'dmgReduction', label: '固定减伤', fmt: (v) => formatPercent(v) },
  { key: 'healPower', label: '治疗加成', fmt: (v) => `+${formatPercent(v, 0)}` },
  { key: 'effectHit', label: '效果命中', fmt: (v) => `+${formatPercent(v, 1)}` },
  { key: 'effectResist', label: '效果抵抗', fmt: (v) => `+${formatPercent(v, 1)}` },
  { key: 'controlPower', label: '控制强度', fmt: (v) => `+${formatPercent(v, 1)}` },
  { key: 'controlResist', label: '控制抗性', fmt: (v) => `+${formatPercent(v, 1)}` },
  { key: 'dotDamageBonus', label: '持续伤害+', fmt: (v) => `+${formatPercent(v, 1)}` },
  { key: 'hotPower', label: '持续治疗+', fmt: (v) => `+${formatPercent(v, 1)}` },
  { key: 'shieldPower', label: '护盾强度', fmt: (v) => `+${formatPercent(v, 1)}` },
  { key: 'buffPower', label: '增益强度', fmt: (v) => `+${formatPercent(v, 1)}` },
  { key: 'debuffPower', label: '减益强度', fmt: (v) => `+${formatPercent(v, 1)}` },
  { key: 'goldBonus', label: '金币加成', fmt: (v) => `+${formatPercent(v, 0)}` },
  { key: 'expBonus', label: '经验加成', fmt: (v) => `+${formatPercent(v, 0)}` },
];

const OPTION_META = [
  { key: 'autoBattle', label: '自动托管（智能选技能顺序）' },
  { key: 'autoEquip', label: '按边际收益自动换装' },
  { key: 'autoChallengeBoss', label: '自动挑战大关精英' },
  { key: 'autoAdvance', label: '通关后自动推进关卡' },
  { key: 'autoLevelUp', label: '自动从经验池均分升级' },
];

const STAT_LABELS = {
  maxHp: '生命',
  atk: '攻击',
  def: '防御',
  atkSpeed: '速度',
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

/** 九宫格 3×3 渲染顺序：行=上/中/下，列=前排(0,1,2)/中排(3,4,5)/后排(6,7,8) */
const NINE_GRID_ORDER = [0, 3, 6, 1, 4, 7, 2, 5, 8];

/**
 * 五模块主界面控制器（全量签名脏检查 + 进度条原地更新，彻底杜绝点击吞事件）
 */
export class DebugUI {
  constructor(engine) {
    this.engine = engine;
    this.activeTab = 'battle';
    this.logs = [];
    this.maxLogs = 90;
    this._renderPending = false;
    this.selectedHeroId = null;
    this.swapSourceSlot = null;
    this.selectedCraftSlot = 'weapon';
    /** 各交互容器的渲染签名缓存：仅当结构或可点击状态变化时才重建 DOM */
    this._sigs = {};
    this._toastTimer = null;

    this._initStaticControls();
    this._bindEvents();
    this._subscribeEngineEvents();
    this.render(engine.getSnapshot(), true);
  }

  /** 把所有 .card 变为可折叠卡片（不破坏内部事件与渲染锚点） */
  _setupCollapsibleCards() {
    document.querySelectorAll('.card').forEach((card) => {
      if (card.dataset.collapseReady) return;
      const header = card.querySelector(':scope > .card-header');
      if (!header) return;

      const body = document.createElement('div');
      body.className = 'card-body';
      while (header.nextSibling) body.appendChild(header.nextSibling);
      card.appendChild(body);

      const chev = document.createElement('span');
      chev.className = 'card-chevron';
      chev.textContent = '▾';
      header.appendChild(chev);
      header.classList.add('card-head-clickable');

      card.dataset.collapseReady = '1';
      header.addEventListener('click', (e) => {
        if (e.target.closest('button, input, select, textarea, a, label')) return;
        card.classList.toggle('collapsed');
      });

      // 次要信息默认折叠，保持首屏清爽
      const title = header.querySelector('h2')?.textContent || '';
      if (/共享背包|全局数值统计|挂机自动化|特殊材料|永久神器|诅咒层数|已激活羁绊/.test(title)) {
        card.classList.add('collapsed');
      }
    });
  }

  _renderIfChanged(key, sig, fn) {
    if (this._sigs[key] === sig) return false;
    this._sigs[key] = sig;
    fn();
    return true;
  }

  _initStaticControls() {
    document.getElementById('options-panel').innerHTML = OPTION_META.map(
      (opt) => `
      <label class="option-item">
        <input type="checkbox" data-opt="${opt.key}" ${this.engine.state.options[opt.key] ? 'checked' : ''} />
        <span>${opt.label}</span>
      </label>`
    ).join('');

    const slotSel = document.getElementById('forge-slot-select');
    slotSel.innerHTML = EQUIPMENT_SLOTS.map(
      (s) => `<option value="${s.id}">${s.name} (主属性: ${STAT_LABELS[s.primaryStat] || s.primaryStat})</option>`
    ).join('');
  }

  _showToast(msg, isError = false) {
    const bar = document.getElementById('toast-bar');
    bar.textContent = msg;
    bar.className = `toast-bar ${isError ? 'error' : ''}`;
    if (this._toastTimer) clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => bar.classList.add('hidden'), 2600);
  }

  _switchTab(tabId) {
    this.activeTab = tabId;
    document.querySelectorAll('#main-nav .nav-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabId);
    });
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `panel-${tabId}`);
    });
    this.render(this.engine.getSnapshot(), true);
  }

  _bindEvents() {
    // 5 大主界面切换
    document.getElementById('main-nav').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-tab]');
      if (btn) this._switchTab(btn.dataset.tab);
    });

    // 顶栏倍速与存档
    document.querySelectorAll('#speed-controls button').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.engine.setTimeScale(Number(btn.dataset.speed));
        document.querySelectorAll('#speed-controls button').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    document.getElementById('btn-offline-1h').addEventListener('click', () => {
      const r = this.engine.simulateOffline(3600);
      if (r) {
        this._showToast(
          `离线 1h：推关至 ${parseStageIndex(r.newStage).code}，+经验池 ${formatNum(r.exp)}，+金币 ${formatNum(r.gold + r.extraSalvageGold)}`
        );
      }
    });

    document.getElementById('btn-export').addEventListener('click', () => {
      window.prompt('复制以下 Base64 存档字符串：', this.engine.exportSave());
    });

    document.getElementById('btn-import').addEventListener('click', () => {
      const str = window.prompt('粘贴 Base64 存档字符串：');
      if (!str) return;
      try {
        this.engine.importSave(str);
        this.swapSourceSlot = null;
        this._sigs = {};
        this._showToast('存档导入成功');
      } catch (err) {
        this._showToast(`导入失败：${err.message}`, true);
      }
    });

    document.getElementById('btn-reset').addEventListener('click', () => {
      if (window.confirm('确认清空全部存档进度并重新开始？')) {
        this.engine.resetSave();
        this.logs = [];
        this.selectedHeroId = null;
        this.swapSourceSlot = null;
        this._sigs = {};
        this._showToast('已重置存档');
      }
    });

    // ---- 界面 1：推关事件 ----
    document.getElementById('btn-stage-prev').addEventListener('click', () => {
      const cur = this.engine.state.stage.current;
      if (cur > 1) this.engine.setStage(cur - 1);
    });
    document.getElementById('btn-stage-next').addEventListener('click', () => {
      const { current, maxUnlocked } = this.engine.state.stage;
      if (current < maxUnlocked) this.engine.setStage(current + 1);
    });
    document.getElementById('btn-boss-now').addEventListener('click', () => this.engine.challengeBossNow());
    document.getElementById('btn-challenge-frontier').addEventListener('click', () => {
      const stage = this.engine.challengeFrontier();
      this._showToast(`挑战新关卡：${stage}`);
    });
    document.getElementById('btn-sweep').addEventListener('click', () => {
      const res = this.engine.sweepStage();
      this._showToast(
        res.ok
          ? `扫荡成功：+${formatNum(res.exp, 0)} 经验 / +${formatNum(res.gold, 0)} 金币${res.item ? ' / 装备 1 件' : ''}（冷却 ${res.cooldown}s）`
          : res.reason,
        !res.ok
      );
    });
    document.getElementById('consumable-bar').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-use-consumable]');
      if (!btn) return;
      const res = this.engine.useConsumable(btn.dataset.useConsumable);
      if (res.ok) {
        const eff = res.effect;
        this._showToast(
          `使用【${res.cfg.name}】${eff.healed ? `，治疗 ${formatNum(eff.healed, 0)}` : ''}${eff.damage ? `，造成 ${formatNum(eff.damage, 0)} 伤害` : ''}${eff.trapped ? `，${eff.trapped} 个敌人被减速` : ''}`
        );
      } else {
        this._showToast(res.reason, true);
      }
    });
    document.getElementById('btn-reset-meters').addEventListener('click', () => this.engine.resetCombatMeters());
    document.getElementById('btn-clear-log').addEventListener('click', () => {
      this.logs = [];
      this._renderLogs();
    });

    document.getElementById('chapter-stepper').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-jump-stage]');
      if (btn && !btn.disabled) this.engine.setStage(Number(btn.dataset.jumpStage));
    });

    // 回合制：三档模式循环切换（全自动 / 半自动 / 全手动）
    document.getElementById('btn-toggle-autobattle').addEventListener('click', () => {
      const curMode = this.engine.state.options.autoBattle
        ? 'auto'
        : this.engine.state.options.semiAuto
          ? 'semi'
          : 'manual';
      const next = curMode === 'auto' ? 'semi' : curMode === 'semi' ? 'manual' : 'auto';
      this.engine.setBattleMode(next);
      const cb = document.querySelector('#options-panel input[data-opt="autoBattle"]');
      if (cb) cb.checked = next === 'auto';
      const tips = {
        auto: '🤖 全自动：技能就绪自动释放，真空期自动普攻/低血防御',
        semi: '⚡ 半自动：真空期自动攻击/防御，技能就绪暂停由你释放',
        manual: '🎮 全手动：每回合可选技能 / 攻击 / 防御 / 蓄力 / 道具',
      };
      this._showToast(tips[next]);
    });

    // 回合制：手动技能/普攻/本回合托管按钮
    document.getElementById('turn-action-bar').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-turn-skill]');
      if (!btn || btn.disabled) return;
      const res = this.engine.performPlayerAction(btn.dataset.turnSkill);
      if (!res.ok) this._showToast(res.reason || '操作失败', true);
    });

    // 回合制：点击敌方卡片锁定单体集火目标
    document.getElementById('enemy-list').addEventListener('click', (e) => {
      const card = e.target.closest('[data-enemy-uid]');
      if (!card) return;
      const uid = card.dataset.enemyUid;
      const cur = this.engine.combat.selectedTargetEnemyUid;
      this.engine.selectTargetEnemy(cur === uid ? null : uid);
    });

    document.getElementById('party-battle-grid').addEventListener('click', (e) => {
      const card = e.target.closest('[data-select-hero]');
      if (!card) return;
      this.selectedHeroId = card.dataset.selectHero;
      this._switchTab('heroes');
    });

    document.getElementById('options-panel').addEventListener('change', (e) => {
      const input = e.target.closest('input[data-opt]');
      if (input) this.engine.setOption(input.dataset.opt, input.checked);
    });

    // ---- 界面 2：角色（九宫格编队、属性点、20级专精、技能树与共享经验池升级）事件 ----
    const editorEl = document.getElementById('party-editor-slots');
    editorEl.addEventListener('change', (e) => {
      const assignSel = e.target.closest('select[data-slot-assign]');
      if (!assignSel) return;
      const idx = Number(assignSel.dataset.slotAssign);
      if (assignSel.value === '__empty__') {
        this.engine.removeFromSlot(idx);
      } else {
        const res = this.engine.assignToSlot(idx, assignSel.value);
        if (!res.ok) {
          this._showToast(res.reason || '上阵失败', true);
          this.render(this.engine.getSnapshot(), true);
        }
      }
    });

    editorEl.addEventListener('click', (e) => {
      const swapBtn = e.target.closest('button[data-slot-swap]');
      if (swapBtn) {
        const idx = Number(swapBtn.dataset.slotSwap);
        if (this.swapSourceSlot === null) this.swapSourceSlot = idx;
        else if (this.swapSourceSlot === idx) this.swapSourceSlot = null;
        else {
          this.engine.swapSlots(this.swapSourceSlot, idx);
          this.swapSourceSlot = null;
        }
        this.render(this.engine.getSnapshot(), true);
        return;
      }
      const rmBtn = e.target.closest('button[data-slot-remove]');
      if (rmBtn) this.engine.removeFromSlot(Number(rmBtn.dataset.slotRemove));
    });

    document.getElementById('btn-recruit').addEventListener('click', () => {
      const res = this.engine.gachaPull();
      if (res.ok) {
        this.selectedHeroId = res.hero.id;
        this._showToast(`招募成功！【${res.hero.name}】加入队伍（剩余碎片 ${res.remaining}）`);
      } else {
        this._showToast(`招募失败：${res.reason}`, true);
      }
    });

    document.getElementById('bench-list').addEventListener('click', (e) => {
      const rec = e.target.closest('button[data-recruit-char]');
      if (rec) {
        const res = this.engine.recruitHero(rec.dataset.recruitChar);
        if (res.ok) {
          this.selectedHeroId = res.hero.id;
          this._showToast(`✨ 金币招募成功：【${res.hero.name}】加入队伍！`);
        } else {
          this._showToast(res.reason || '招募失败', true);
        }
        return;
      }
      const dep = e.target.closest('button[data-bench-deploy]');
      if (dep) {
        const emptyIdx = this.engine.state.party.slots.indexOf(null);
        if (emptyIdx < 0) {
          this._showToast('九宫格已无空位', true);
          return;
        }
        const res = this.engine.assignToSlot(emptyIdx, dep.dataset.benchDeploy);
        if (!res.ok) this._showToast(res.reason || '上阵失败', true);
        else this._showToast(`已上阵至【${FORMATION_SLOTS[emptyIdx].label}】`);
        return;
      }
      const ins = e.target.closest('button[data-bench-inspect]');
      if (ins) {
        this.selectedHeroId = ins.dataset.benchInspect;
        this.render(this.engine.getSnapshot(), true);
      }
    });

    // 自由属性点分配 & 洗点 / 推荐加点
    document.getElementById('hero-stat-points').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-alloc-stat]');
      if (!btn || !this.selectedHeroId) return;
      const hero = this.engine.state.roster.find((h) => h.id === this.selectedHeroId);
      if (!hero) return;
      const raw = btn.dataset.allocAmt;
      const amt =
        raw === 'all'
          ? Math.max(1, this.engine.party.getStatPointsInfo(hero).available)
          : Number(raw || 1);
      const res = this.engine.allocateStatPoint(this.selectedHeroId, btn.dataset.allocStat, amt);
      if (!res.ok) this._showToast(res.reason, true);
    });

    document.getElementById('btn-recommend-stat')?.addEventListener('click', () => {
      if (!this.selectedHeroId) return;
      const hero = this.engine.state.roster.find((h) => h.id === this.selectedHeroId);
      if (!hero) return;
      const prio = CLASS_STAT_PRIORITY[hero.characterId || hero.classId] || ['str', 'vit', 'agi'];
      const weights = [0.5, 0.3, 0.2];
      let remaining = this.engine.party.getStatPointsInfo(hero).available;
      if (remaining <= 0) {
        this._showToast('没有可用属性点', true);
        return;
      }
      for (let i = 0; i < prio.length && remaining > 0; i++) {
        const want = i === prio.length - 1 ? remaining : Math.max(1, Math.round(remaining * weights[i]));
        const res = this.engine.allocateStatPoint(hero.id, prio[i], Math.min(want, remaining));
        if (res.ok) remaining -= res.added;
      }
      while (remaining > 0) {
        const res = this.engine.allocateStatPoint(hero.id, prio[0], remaining);
        if (!res.ok) break;
        remaining -= res.added;
      }
      this._showToast(`已按【${hero.name}】职业定位推荐分配属性点`);
    });

    document.getElementById('btn-reset-stat-points').addEventListener('click', () => {
      if (!this.selectedHeroId) return;
      if (this.engine.resetStatPoints(this.selectedHeroId)) {
        this._showToast('已重置该角色全部自由属性点');
      }
    });

    // 技能装配切换（4 主动 + 1 终极）与独立金币升级（Lv.1~10）
    document.getElementById('hero-skill-loadout').addEventListener('click', (e) => {
      const upBtn = e.target.closest('button[data-upgrade-skill]');
      if (upBtn && this.selectedHeroId) {
        e.stopPropagation();
        const sid = upBtn.dataset.upgradeSkill;
        const res = this.engine.upgradeSkill(this.selectedHeroId, sid);
        if (res.ok) {
          this._showToast(`⬆【${SKILLS_MAP[sid]?.name || sid}】升至 Lv.${res.newLevel} (-${formatNum(res.cost, 0)} 金币)`);
        } else {
          this._showToast(res.reason || '技能升级失败', true);
        }
        return;
      }
      const btn = e.target.closest('button[data-toggle-skill]');
      if (!btn || !this.selectedHeroId) return;
      const res = this.engine.toggleEquipSkill(this.selectedHeroId, btn.dataset.toggleSkill);
      if (res.ok) {
        this._showToast(`${res.equipped ? '已装配' : '已卸下'}【${res.skill.name}】`);
      } else {
        this._showToast(res.reason, true);
      }
    });

    // 技能树升级（独立 talentRanks）与免费重置
    document.getElementById('hero-skill-tree').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-upgrade-node]');
      if (!btn || !this.selectedHeroId) return;
      const res = this.engine.upgradeTalentNode(this.selectedHeroId, btn.dataset.upgradeNode);
      if (res.ok) {
        this._showToast(`【${res.node.name}】升至 ${res.newRank}/${res.node.maxRank} 阶`);
      } else {
        this._showToast(res.reason, true);
      }
    });

    document.getElementById('btn-reset-skill-tree').addEventListener('click', () => {
      if (!this.selectedHeroId) return;
      if (this.engine.resetSkillTree(this.selectedHeroId)) {
        this._showToast('已重置技能树并返还全部点数（不影响技能等级）');
      }
    });

    document.getElementById('inspector-hero-tabs').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-tab-hero]');
      if (btn) {
        this.selectedHeroId = btn.dataset.tabHero;
        this.render(this.engine.getSnapshot(), true);
      }
    });

    // 共享经验池 -> 指定角色升级 / 全队均分升级
    document.getElementById('hero-exp-pool-actions').addEventListener('click', (e) => {
      const lvBtn = e.target.closest('button[data-levelup-amt]');
      if (lvBtn && this.selectedHeroId) {
        const raw = lvBtn.dataset.levelupAmt;
        const amt = raw === 'max' ? 'max' : Number(raw);
        const res = this.engine.levelUpHero(this.selectedHeroId, amt);
        if (res.ok) {
          this._showToast(`${res.hero.name} 升至 Lv.${res.hero.level} (+${res.levelsGained}，消耗 ${formatNum(res.expSpent)} 经验)`);
        } else {
          this._showToast(res.reason, true);
        }
        return;
      }
      const evenBtn = e.target.closest('button[data-levelup-even]');
      if (evenBtn) {
        const ups = this.engine.levelUpPartyEvenly();
        if (ups.length > 0) {
          const totalLv = ups.reduce((s, x) => s + x.levelsGained, 0);
          this._showToast(`已从经验池均分升级出战小队，共提升 ${totalLv} 级`);
        } else {
          this._showToast('经验池经验不足以给任何出战英雄升级', true);
        }
      }
    });

    document.getElementById('equipment-list').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-unequip-slot]');
      if (btn && this.selectedHeroId) this.engine.unequipItem(this.selectedHeroId, btn.dataset.unequipSlot);
    });

    document.getElementById('btn-salvage-inferior').addEventListener('click', () => {
      const res = this.engine.salvageAllInferior();
      if (res.count > 0) this._showToast(`已分解 ${res.count} 件装备，获得 ${formatNum(res.gold)} 金币`);
    });

    document.getElementById('inventory-list').addEventListener('click', (e) => {
      const eqBtn = e.target.closest('button[data-equip]');
      if (eqBtn && this.selectedHeroId) return this.engine.equipItem(this.selectedHeroId, eqBtn.dataset.equip);
      const salvBtn = e.target.closest('button[data-salvage]');
      if (salvBtn) this.engine.salvageItem(salvBtn.dataset.salvage);
    });

    // ---- 界面 3：养成产出事件 ----
    document.getElementById('life-activities-grid').addEventListener('click', (e) => {
      const upBtn = e.target.closest('button[data-life-upgrade]');
      if (upBtn) {
        const res = this.engine.upgradeLifeFacility(upBtn.dataset.lifeUpgrade);
        if (res.ok) this._showToast(`设施升级至 Lv.${res.level}（速度 +8%，光环增强）`);
        else this._showToast(res.reason, true);
        return;
      }
      const taskBtn = e.target.closest('button[data-life-task]');
      if (taskBtn && !taskBtn.disabled) {
        const res = this.engine.selectLifeTask(taskBtn.dataset.lifeAct, taskBtn.dataset.lifeTask);
        if (res.ok) this._showToast(`已切换作业：${res.task.name}`);
      }
    });

    // ---- 界面 4：锻造事件 ----
    document.getElementById('forge-hero-tabs').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-tab-hero]');
      if (btn) {
        this.selectedHeroId = btn.dataset.tabHero;
        this.render(this.engine.getSnapshot(), true);
      }
    });

    document.getElementById('forge-enhance-list').addEventListener('click', (e) => {
      const enhBtn = e.target.closest('button[data-forge-enhance]');
      if (enhBtn && this.selectedHeroId) {
        const res = this.engine.enhanceEquippedItem(this.selectedHeroId, enhBtn.dataset.forgeEnhance);
        if (!res.ok) this._showToast(res.reason, true);
        else if (res.success) this._showToast(`强化成功！[${res.item.name}] -> +${res.newLevel}`);
        else this._showToast(`强化未成功，不降级，保底祝福 +${formatPercent(ENHANCE_CONFIG.PITY_BONUS_PER_FAIL, 0)}`, true);
        return;
      }
      const rfBtn = e.target.closest('button[data-forge-reforge]');
      if (rfBtn && this.selectedHeroId) {
        const res = this.engine.reforgeEquippedItem(this.selectedHeroId, rfBtn.dataset.forgeReforge);
        if (res.ok) this._showToast(`洗练成功：[${res.item.name}]`);
        else this._showToast(res.reason, true);
      }
    });

    document.getElementById('forge-slot-select').addEventListener('change', (e) => {
      this.selectedCraftSlot = e.target.value;
      this.render(this.engine.getSnapshot(), true);
    });

    document.getElementById('forge-craft-tiers').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-craft-tier]');
      if (!btn) return;
      const res = this.engine.craftEquipment(this.selectedCraftSlot, btn.dataset.craftTier, document.getElementById('gear-template')?.value || null);
      if (res.ok) {
        const dest = res.placed.action === 'equipped' ? `自动装备->${res.placed.heroName}` : '放入背包';
        this._showToast(`打造成功：[${res.item.name}] (${dest})`);
      } else {
        this._showToast(res.reason, true);
      }
    });

    document.getElementById('forge-merge-list').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-merge-rarity]');
      if (!btn) return;
      const res = this.engine.mergeInventoryByRarity(btn.dataset.mergeRarity);
      if (res.ok) this._showToast(`升品成功！合成 [${res.item.name}]`);
      else this._showToast(res.reason, true);
    });

    document.getElementById('forge-gem-panel').addEventListener('change', (e) => {
      if (e.target.id === 'forge-item-select') this._forgeItemId = e.target.value;
      if (e.target.id === 'forge-fuse-feed') this._fuseFeedId = e.target.value;
    });

    document.getElementById('forge-gem-panel').addEventListener('click', (e) => {
      const drill = e.target.closest('button[data-drill-item]');
      if (drill) {
        const res = this.engine.drillItem(drill.dataset.drillItem);
        this._showToast(res.ok ? `钻孔成功：${res.sockets} 孔` : res.reason, !res.ok);
        return;
      }
      const socket = e.target.closest('button[data-socket-gem]');
      if (socket) {
        const itemId = document.getElementById('forge-item-select')?.value;
        if (!itemId) return this._showToast('请先选择装备', true);
        const res = this.engine.socketGem(itemId, socket.dataset.socketGem);
        this._showToast(res.ok ? `镶嵌成功：${res.gem.name}（${res.socketsUsed}/${res.sockets}）` : res.reason, !res.ok);
        return;
      }
      const fuse = e.target.closest('button[data-fuse-items]');
      if (fuse) {
        const base = document.getElementById('forge-item-select')?.value;
        const feed = document.getElementById('forge-fuse-feed')?.value;
        if (!base || !feed) return this._showToast('请选择主装备与材料装备', true);
        const res = this.engine.fuseItems(base, feed, []);
        this._showToast(
          res.ok ? `融合成功！获得 [${res.item.name}]（成功率 ${(res.rate * 100).toFixed(0)}%）` : res.reason,
          !res.ok
        );
        return;
      }
    });

    // ---- 界面 5 & 6：异界迷宫与商店事件 ----
    document.getElementById('btn-tower-enter').addEventListener('click', () => {
      const res = this.engine.enterTower();
      this._showToast(res.ok ? `🧭 已进入异界迷宫第 ${res.floor} 层` : res.reason, !res.ok);
    });
    document.getElementById('btn-tower-advance').addEventListener('click', () => {
      const res = this.engine.advanceTowerFloor();
      this._showToast(res.ok ? `🚪 进入异界迷宫第 ${res.floor} 层！` : res.reason, !res.ok);
    });
    document.getElementById('btn-tower-exit').addEventListener('click', () => {
      const res = this.engine.exitTower();
      this._showToast(res.ok ? '已退出异界迷宫，临时佣兵已遣返' : res.reason, !res.ok);
    });
    document.getElementById('tower-board-panel').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-desk-lab-node]');
      if (!btn || btn.disabled) return;
      const res = this.engine.selectTowerNode(btn.dataset.deskLabNode);
      if (!res.ok) return this._showToast(res.reason || '无法前往该格', true);
      if (res.kind === 'combat') {
        this._showToast(res.summary);
        this._switchTab('battle');
      } else if (res.summary) {
        this._showToast(res.summary);
      }
    });
    document.getElementById('tower-wagon-panel').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-desk-wagon]');
      if (!btn) return;
      const res = this.engine.chooseTowerWagon(Number(btn.dataset.deskWagon));
      if (res.ok) this._showToast(res.skipped ? '已跳过灵魂马车' : `招募临时佣兵【${res.hero.name}】成功！`);
      else this._showToast(res.reason, true);
    });
    document.getElementById('tower-relic-pending').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-tower-relic]');
      if (!btn) return;
      const res = this.engine.chooseTowerRelic(btn.dataset.towerRelic);
      this._showToast(res.ok ? `已选择圣遗物：${RELICS[res.relicId]?.name || res.relicId}` : res.reason, !res.ok);
    });

    document.getElementById('shop-sell-list').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-sell-mat]');
      if (!btn) return;
      const qty = btn.dataset.sellQty === 'all' ? 'all' : Number(btn.dataset.sellQty || 1);
      const res = this.engine.sellMaterial(btn.dataset.sellMat, qty);
      if (res.ok) this._showToast(`出售 ${MATERIALS[btn.dataset.sellMat].name} ×${res.count}，获得 ${formatNum(res.totalGold)} 金币`);
      else this._showToast(res.reason, true);
    });

    document.getElementById('shop-exchange-list').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-shop-exchange]');
      if (!btn) return;
      const times = Number(btn.dataset.times || 1);
      const res = this.engine.exchangeShop(btn.dataset.shopExchange, times);
      if (res.ok) this._showToast(`置换成功：获得 ${res.extraInfo}`);
      else this._showToast(res.reason, true);
    });

    document.getElementById('shop-buy-list').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-shop-buy]');
      if (!btn) return;
      const res = this.engine.buyShopGood(btn.dataset.shopBuy);
      if (res.ok) this._showToast(`购买成功：${res.rewardDesc}`);
      else this._showToast(res.reason, true);
    });
  }

  _subscribeEngineEvents() {
    const { bus } = this.engine;

    bus.on(Events.STATE_CHANGED, (snapshot) => {
      if (this._renderPending) return;
      this._renderPending = true;
      requestAnimationFrame(() => {
        this._renderPending = false;
        this.render(snapshot, false);
      });
    });

    bus.on(Events.COMBAT_TURN, (e) => {
      if (this.activeTab !== 'battle') return;
      const actions = Array.isArray(e.actions) ? e.actions : [];
      for (const act of actions) {
        if (act.kind !== 'damage') continue;
        const card =
          act.targetSide === 'hero'
            ? document.querySelector(`[data-battle-card="${act.targetId}"]`)
            : document.querySelector(`[data-enemy-uid="${act.targetId}"]`);
        if (!card) continue;
        const cls = (act.amount || 0) > 0 ? (act.isCrit ? 'vfx-hit-crit' : 'vfx-hit-flash') : 'vfx-shield-hit';
        card.classList.remove('vfx-hit-flash', 'vfx-hit-crit', 'vfx-shield-hit');
        void card.offsetWidth;
        card.classList.add(cls);
        setTimeout(() => card.classList.remove(cls), 260);
      }
    });

    bus.on(Events.COMBAT_HIT, (e) => {
      if (e.source === 'enemy') {
        this._pushLog(`[敌方] ${e.attacker} 普攻 -> ${e.target} ${formatNum(e.damage)}`, 'danger');
      } else {
        this._pushLog(`${e.heroName} 普攻 -> ${e.target} ${formatNum(e.damage)}${e.isCrit ? ' [暴击!]' : ''}`, e.isCrit ? 'crit' : '');
      }
    });

    bus.on(Events.COMBAT_SKILL, (e) => {
      if (e.source === 'enemy') {
        this._pushLog(`[敌方] ${e.attacker}【${e.skillName}】-> ${e.target} ${formatNum(e.damage)}`, 'danger');
      } else {
        this._pushLog(`${e.heroName}【${e.skillName}】-> ${e.target} ${formatNum(e.damage)}${e.isCrit ? ' [暴击!]' : ''}`, e.isCrit ? 'crit' : '');
      }
    });

    bus.on(Events.COMBAT_HEAL, (e) => {
      if (e.actualHeal > 0) {
        const prefix = e.side === 'enemy' ? '[敌方治疗] ' : '';
        this._pushLog(`${prefix}${e.casterName}【${e.skillName}】治疗 ${e.targetName} +${formatNum(e.actualHeal)}`, e.side === 'enemy' ? 'danger' : 'heal');
      }
    });

    bus.on(Events.COMBAT_KILL, (e) => {
      this._pushLog(`击杀 ${e.enemyName}：经验池 +${formatNum(e.expGain)}, 金币 +${formatNum(e.goldGain)}`, 'kill');
    });

    bus.on(Events.LOOT_DROPPED, ({ item, action, equippedTo }) => {
      const tag = action === 'equipped' ? `自动装备->${equippedTo}` : action === 'salvaged' ? '自动分解' : '收入背包';
      this._pushLog(`掉落 [${item.name}] -> ${tag}`, 'loot');
    });

    bus.on(Events.HERO_LEVEL_UP, ({ heroName, level, levelsGained }) => {
      this._pushLog(`${heroName} 升级至 Lv.${level} (+${levelsGained})`, 'system');
    });

    bus.on(Events.COMBAT_PARTY_WIPE, ({ wasBoss, reason, killer }) => {
      this._pushLog(
        reason === 'timeout'
          ? `挑战【${killer}】超时，退回小关发育`
          : `全队不敌【${killer}】${wasBoss ? '，退回小关发育' : '，已满血重整'}`,
        'danger'
      );
    });

    bus.on(Events.OFFLINE_REPORT, (r) => {
      const fromCode = parseStageIndex(r.prevStage).code;
      const toCode = parseStageIndex(r.newStage).code;
      const stones = r.lifeOffline?.enhanceStones || 0;
      this._pushLog(
        `离线结算 (${formatDuration(r.effectiveSeconds)}): 推关 ${fromCode}->${toCode}, 经验池 +${formatNum(r.exp)}, 金币 +${formatNum(r.gold + r.extraSalvageGold)}, 装备 ${r.itemsRolled} 件, 强化石 +${formatNum(stones, 0)}`,
        'system'
      );
    });
  }

  _pushLog(text, cls = '') {
    const time = formatDuration(this.engine.state.meta.playTimeSeconds);
    this.logs.unshift({ text: `[${time}] ${text}`, cls });
    if (this.logs.length > this.maxLogs) this.logs.pop();
    if (this.activeTab === 'battle') this._renderLogs();
  }

  _renderLogs() {
    const el = document.getElementById('combat-log');
    el.innerHTML = this.logs.map((l) => `<div class="log-line ${l.cls}">${this._escape(l.text)}</div>`).join('');
  }

  _updateRecruitDesc() {
    const state = this.engine.state;
    const permCount = this.engine.party.getPermanentRoster(state).length;
    const unowned = Math.max(0, CHARACTER_LIST.length - permCount);
    const cost = this.engine.party.getNextRecruitCost(state);
    const activeCount = this.engine.party.getActiveCount(state);
    const gachaCheck = this.engine.gacha.canPull(state);
    document.getElementById('recruit-class-desc').textContent =
      unowned <= 0
        ? `全部 ${CHARACTER_LIST.length} 名固定角色已集齐 · 九宫格已上阵 ${activeCount}/${MAX_PARTY_DEPLOY} 人`
        : `已拥有 ${permCount}/${CHARACTER_LIST.length} 名固定角色 · 下一位指定招募费用：${formatNum(cost, 0)} 金币 · 碎片抽卡绝不重复（剩 ${unowned} 人）`;
    const btn = document.getElementById('btn-recruit');
    btn.textContent = unowned <= 0 ? '✓ 全部 12 角色已集齐' : `🎴 碎片抽卡 (10 碎片 · 剩 ${unowned} 人)`;
    btn.disabled = !gachaCheck.ok;
  }

  render(snap, forceRebuild = false) {
    if (forceRebuild) this._sigs = {};

    const { state, stageConfig, activeSlots, partySummary } = snap;
    if (!this.selectedHeroId || !state.roster.some((h) => h.id === this.selectedHeroId)) {
      const firstActive = activeSlots.find((s) => s.hero)?.hero;
      this.selectedHeroId = firstActive ? firstActive.id : state.roster[0]?.id || null;
    }

    // 常驻顶栏（仅更新纯文本节点，不重建按钮）
    document.getElementById('top-stage-pill').textContent = `${stageConfig.code} · ${stageConfig.isMajor ? '★大关' : '小关'}`;
    document.getElementById('top-dps-pill').textContent = `有效DPS ${formatNum(partySummary.totalEffectiveDps, 1)}`;
    document.getElementById('gold-display').textContent = `金币: ${formatNum(state.currencies.gold, 0)}`;
    document.getElementById('exp-pool-display').textContent = `经验池: ${formatNum(state.currencies.expPool || 0, 0)}`;
    document.getElementById('shards-display').textContent = `碎片: ${formatNum(state.currencies.shards || 0, 0)}`;

    // 玩法解锁：未解锁页签禁用并提示所需关卡
    const unlockMap = { life: 'life', forge: 'forge', shop: 'shop', tower: 'tower' };
    document.querySelectorAll('#main-nav .nav-tab').forEach((btn) => {
      const key = unlockMap[btn.dataset.tab];
      if (!key) return;
      const info = (snap.unlocks || []).find((u) => u.id === key);
      const locked = Boolean(info && !info.unlocked);
      btn.disabled = locked;
      btn.classList.toggle('locked-tab', locked);
      btn.title = locked ? `推关至第 ${info.stage} 关解锁` : '';
    });

    if (this.activeTab === 'battle') this._renderBattleTab(snap);
    else if (this.activeTab === 'heroes') this._renderHeroesTab(snap);
    else if (this.activeTab === 'life') this._renderLifeTab(snap);
    else if (this.activeTab === 'forge') this._renderForgeTab(snap);
    else if (this.activeTab === 'shop') this._renderShopTab(snap);
    else if (this.activeTab === 'tower') this._renderTowerTab(snap);
  }

  // ==================== 界面 1：推关（回合制 + 自动托管） ====================
  _renderBattleTab(snap) {
    const {
      state,
      stageConfig,
      activeSlots,
      partySummary,
      enemies,
      enemySquadInfo,
      isBossEncounter,
      turnState,
    } = snap;

    const maxPos = parseStageIndex(state.stage.maxUnlocked);
    const stageTypeTag = stageConfig.isMajor ? '★ 大关 · 装备掉落' : `小关 ${stageConfig.subStage}/3 · 金币 & 经验`;
    document.getElementById('stage-title').textContent = `第 ${stageConfig.code} 关 (${stageTypeTag}) · ${stageConfig.zoneName}`;

    // 3+1 章节进度条：仅在当前关或最高解锁关变化时重建按钮
    const stepSig = `${state.stage.current}|${state.stage.maxUnlocked}`;
    this._renderIfChanged('chapterStepper', stepSig, () => {
      const baseStage = (stageConfig.chapter - 1) * 4 + 1;
      document.getElementById('chapter-stepper').innerHTML = [1, 2, 3, 4]
        .map((sub) => {
          const sIdx = baseStage + sub - 1;
          const isMajor = sub === 4;
          const isCurrent = sIdx === state.stage.current;
          const unlocked = sIdx <= state.stage.maxUnlocked;
          return `<button class="chapter-node ${isMajor ? 'major' : ''} ${isCurrent ? 'current' : ''}" data-jump-stage="${sIdx}" ${unlocked ? '' : 'disabled'}>
            <span>${isMajor ? `★ ${stageConfig.chapter}-4 大关` : `${stageConfig.chapter}-${sub} 小关`}</span>
            <span class="node-sub">${unlocked ? (isMajor ? '装备掉落' : '金币/经验') : '未解锁'}</span>
          </button>`;
        })
        .join('');
    });

    const bossCdText = state.stage.bossRetryCooldown > 0 ? ` | 大关重试冷却: ${Math.ceil(state.stage.bossRetryCooldown)}s` : '';
    const bossExtra = isBossEncounter
      ? ` | 大关回合 ${turnState.round}/${turnState.bossMaxRounds}`
      : ` | 回合制 · 第 ${turnState.round} 回合`;
    const waveText = stageConfig.isMajor
      ? '产出: 成员65%+队长必掉+通关3连箱+原料箱'
      : `波次: ${state.stage.stageWaves || 0}/${stageConfig.waves} (金币×${stageConfig.rewardProfile.goldMul.toFixed(2)} / 经验池×${stageConfig.rewardProfile.expMul.toFixed(2)})`;
    document.getElementById('stage-meta').textContent =
      `势力: ${stageConfig.factionName} | 最高: ${maxPos.code} | ${waveText} | 敌防减伤≈${formatPercent(partySummary.stageMitigation, 0)}${bossCdText}${bossExtra}`;
    document.getElementById('btn-stage-prev').disabled = state.stage.current <= 1;
    document.getElementById('btn-stage-next').disabled = state.stage.current >= state.stage.maxUnlocked;

    // ---- 扫荡 / 手动推关提示 / 局外消耗品 ----
    const sweepCd = snap.sweepCooldown || 0;
    const sweepUnlocked = (snap.unlocks || []).find((u) => u.id === 'sweep')?.unlocked;
    const sweepable = sweepUnlocked && state.stage.current < state.stage.maxUnlocked && sweepCd <= 0;
    const sweepBtn = document.getElementById('btn-sweep');
    sweepBtn.disabled = !sweepable;
    sweepBtn.title = !sweepUnlocked
      ? '推关至第 2 章解锁'
      : sweepCd > 0
        ? `冷却剩余 ${Math.ceil(sweepCd)} 秒`
        : '扫荡当前已通关节点';
    document.getElementById('sweep-status').textContent = sweepUnlocked
      ? `扫荡：${sweepCd > 0 ? `冷却 ${Math.ceil(sweepCd)}s` : '就绪'} · 已扫荡 ${snap.sweepCount || 0} 次`
      : '扫荡未解锁（推关至第 2 章）';

    const frontier = state.stage.maxUnlocked;
    const atFrontier = state.stage.current >= frontier;
    document.getElementById('manual-advance-hint').textContent = atFrontier
      ? `当前是未通关的新节点 · 击败大关后解锁下一节（自动推关只刷已通关卡）`
      : `自动推关中 · 点击「挑战下一关」进入 ${parseStageIndex(frontier).code}（未通关节点需手动进入）`;
    document.getElementById('btn-challenge-frontier').disabled = atFrontier;

    const consumables = state.consumables || {};
    document.getElementById('consumable-bar').innerHTML = CONSUMABLE_LIST.map((c) => {
      const n = consumables[c.id] || 0;
      return `<button class="btn-xs ${n > 0 ? 'accent' : ''}" data-use-consumable="${c.id}" ${n > 0 ? '' : 'disabled'} title="${c.desc}">
        ${c.icon} ${c.name} ×${n}
      </button>`;
    }).join('');

    // ---- 回合制控制栏 & 行动条 ----
    const autoOn = state.options?.autoBattle !== false;
    const battleMode = turnState.battleMode || (autoOn ? 'auto' : 'manual');
    const autoBtn = document.getElementById('btn-toggle-autobattle');
    autoBtn.textContent =
      battleMode === 'auto' ? '🤖 全自动托管' : battleMode === 'semi' ? '⚡ 半自动(手操技能)' : '🎮 全手动回合';
    autoBtn.classList.toggle('accent', battleMode !== 'manual');
    const optAutoCb = document.querySelector('#options-panel input[data-opt="autoBattle"]');
    if (optAutoCb && optAutoCb.checked !== autoOn) optAutoCb.checked = autoOn;

    document.getElementById('turn-round-badge').textContent = isBossEncounter
      ? `第 ${turnState.round}/${turnState.bossMaxRounds} 回合`
      : `第 ${turnState.round} 回合`;
    document.getElementById('turn-last-action').textContent = turnState.lastActionSummary || '等待回合开始...';

    // 行动顺位预览条（无点击按钮，轻量更新）
    document.getElementById('turn-order-bar').innerHTML =
      turnState.turnOrder.length === 0
        ? '<span class="row-desc" style="margin:0">等待下一波敌人进场...</span>'
        : `<span class="row-desc" style="margin:0 4px 0 0">行动序:</span>` +
          turnState.turnOrder
            .map(
              (u) =>
                `<span class="turn-pill ${u.side} ${u.isCurrent ? 'current' : ''}">${u.isCurrent ? '▶ ' : ''}${this._escape(u.name)}</span>`
            )
            .join('<span style="color:var(--muted)">›</span>');

    // 手动/托管操作栏（严格签名防抖，确保手动点技能绝不吞事件！）
    const activeHeroSlot =
      turnState.activeTurnActor?.side === 'hero'
        ? activeSlots.find((s) => s.hero && s.hero.id === turnState.activeTurnActor.id)
        : null;
    const lockedEnemy = turnState.selectedTargetEnemyUid
      ? enemies.find((e) => e.uid === turnState.selectedTargetEnemyUid && e.alive)
      : null;

    const actionSig = [
      battleMode,
      turnState.awaitingPlayerAction ? 'wait' : 'run',
      CONSUMABLE_LIST.map((c) => `${c.id}:${state.consumables?.[c.id] || 0}`).join(','),
      activeHeroSlot ? `${activeHeroSlot.hero.id}:${activeHeroSlot.stats?.cdr || 0}:${activeHeroSlot.focusStacks || 0}` : 'none',
      activeHeroSlot
        ? activeHeroSlot.activeSkills.map((sk) => `${sk.id}:${activeHeroSlot.cooldowns[sk.id] || 0}`).join(',')
        : '',
      lockedEnemy ? lockedEnemy.uid : 'autoTarget',
    ].join('|');

    this._renderIfChanged('turnActionBar', actionSig, () => {
      const bar = document.getElementById('turn-action-bar');
      bar.classList.toggle('awaiting', battleMode !== 'auto' && turnState.awaitingPlayerAction && Boolean(activeHeroSlot));

      if (battleMode === 'auto') {
        bar.innerHTML = `<span class="row-desc" style="margin:0">🤖 全自动托管中：技能就绪自动最优释放，技能真空期自动普攻或低血防御（点上方切换「⚡半自动 / 🎮全手动」）</span>`;
        return;
      }

      if (!turnState.awaitingPlayerAction || !activeHeroSlot) {
        bar.innerHTML =
          battleMode === 'semi'
            ? `<span class="row-desc" style="margin:0">⚡ 半自动推进中：敌方行动或技能真空期自动普攻/防御，英雄技能就绪时暂停由你释放</span>`
            : `<span class="row-desc" style="margin:0">⏳ 等待敌方单位完成本回合行动...</span>`;
        return;
      }

      const { hero, stats, activeSkills, ultimateSkill, cooldowns, focusStacks, ep = 0, resource = 0, resourceMax = 0, resourceName = '' } = activeHeroSlot;
      const cdr = stats?.cdr || 0;
      const targetHint = lockedEnemy
        ? `<span class="tag" style="color:#fca5a5">锁定目标: ${this._escape(lockedEnemy.name)}</span>`
        : `<span class="tag">目标: 智能索敌（点击敌方格子可锁定）</span>`;

      const skillBtns = activeSkills
        .map((sk) => {
          const cd = cooldowns[sk.id] || 0;
          const effTurns = sk.isTurnCooldown
            ? Math.max(1, Math.round((sk.cooldownTurns || 1) * (1 - Math.min(0.6, cdr))))
            : calcEffectiveCooldownTurns(sk, cdr);
          const rc = sk.resourceCost;
          const hasRes = !rc || (rc.consumeAll ? resource >= (rc.minAmount || 0) : resource >= (rc.amount || 0));
          const cdLabel = cd > 0 ? `冷却 ${cd} 回合` : !hasRes ? `${resourceName}不足` : `CD ${effTurns}回`;
          return `<button class="btn-xs ${cd <= 0 && hasRes ? 'accent' : ''}" data-turn-skill="${sk.id}" title="${this._escape(sk.desc)}" ${cd > 0 || !hasRes ? 'disabled' : ''}>
            ${sk.name} <span class="mono" style="opacity:0.85">(${cdLabel})</span>
          </button>`;
        })
        .join('');

      const ultBtn = ultimateSkill
        ? (() => {
            const epCost = ultimateSkill.epCost || 100;
            const ready = ep >= epCost;
            return `<button class="btn-xs ${ready ? 'accent' : ''}" style="border-color:#fbbf24" data-turn-skill="${ultimateSkill.id}" title="${this._escape(ultimateSkill.desc)}" ${ready ? '' : 'disabled'}>
              ★ ${ultimateSkill.name} <span class="mono">(${Math.round(ep)}/${epCost} EP)</span>
            </button>`;
          })()
        : '';

      const itemBtns = CONSUMABLE_LIST.map((c) => {
        const qty = state.consumables?.[c.id] || 0;
        return `<button class="btn-xs" data-turn-skill="__item__:${c.id}" ${qty > 0 ? '' : 'disabled'}>${c.icon}${c.name}×${qty}</button>`;
      }).join('');

      bar.innerHTML = `
        <span class="tag" style="border-color:var(--amber);color:#fde68a">轮到【${this._escape(hero.name)}】EP ${Math.round(ep)}/100${resourceMax ? ` · ${resourceName} ${Math.round(resource)}/${resourceMax}` : ''}${focusStacks > 0 ? ' 🔥已蓄力' : ''}</span>
        ${targetHint}
        ${skillBtns}
        ${ultBtn}
        <button class="btn-xs" data-turn-skill="__basic__">⚔️ 攻击</button>
        <button class="btn-xs" data-turn-skill="__defend__" title="+20%护盾 · -40%承伤 · 技能CD-1">🛡️ 防御</button>
        <button class="btn-xs" data-turn-skill="__focus__" title="下击+45%伤/+20%暴 · 回血8% · 技能CD-1">⚡ 蓄力</button>
        ${itemBtns}
        <button class="btn-xs" data-turn-skill="__auto__">🤖 本回合托管</button>
      `;
    });

    const squadHeaderEl = document.getElementById('enemy-squad-header');
    const squadBuffsEl = document.getElementById('enemy-squad-buffs');
    if (enemySquadInfo) {
      squadHeaderEl.textContent = `敌方九宫格 [${enemySquadInfo.isElite ? '★精英' : '巡逻'}] ${enemySquadInfo.name}`;
      squadBuffsEl.textContent = [
        ...(enemySquadInfo.eliteAffix ? [`词缀:${enemySquadInfo.eliteAffix.name}`] : []),
        ...(enemySquadInfo.activeSynergies || []).map((s) => `羁绊:${s.name}`),
        ...(enemySquadInfo.activeAuras || []).map((a) => `光环:${a.skillName}`),
      ].join(' · ');
    }

    // 敌方 3×3 九宫格（左→右：前排 0/1/2 紧贴中央 VS → 中排 3/4/5 → 后排 6/7/8）
    const DESK_ALLY_ORDER = [6, 3, 0, 7, 4, 1, 8, 5, 2];
    const DESK_ENEMY_ORDER = [0, 3, 6, 1, 4, 7, 2, 5, 8];

    const enemyEl = document.getElementById('enemy-list');
    if (enemies.length === 0) {
      enemyEl.innerHTML = state.tower?.active
        ? '<div class="empty-hint" style="grid-column:1/-1">🧭 迷宫节点待命中，请前往「🧭 异界迷宫」选择圣遗物或下一格</div>'
        : '<div class="empty-hint" style="grid-column:1/-1">搜寻下一支敌方小队中...</div>';
    } else {
      const enemyByCell = new Map();
      for (const e of enemies) {
        const idx = typeof e.gridIndex === 'number' ? e.gridIndex : (e.formation?.index ?? 0);
        enemyByCell.set(idx, e);
      }
      enemyEl.innerHTML = DESK_ENEMY_ORDER.map((cellIdx) => {
        const e = enemyByCell.get(cellIdx);
        const fSlot = FORMATION_SLOTS[cellIdx];
        if (!e) {
          return `<div class="arena-cell-empty ${cellIdx === 4 ? 'center-cell' : ''} mono"><span>${fSlot.label.replace(/\(.*\)/, '')}</span><small>空位</small></div>`;
        }
        const pct = Math.min(100, (e.hp / e.maxHp) * 100);
        const rowTag = `<span class="tag ${e.formation.row}">${fSlot.label.slice(0, 2)}</span>`;
        const isTurn = turnState.activeTurnActor?.side === 'enemy' && turnState.activeTurnActor.id === e.uid;
        const isTarget = turnState.selectedTargetEnemyUid === e.uid;
        const statuses = [];
        for (const st of (e.statuses || []).slice(0, 5)) {
          const cls = st.isBeneficial ? 'buff' : st.category === 'dot' ? 'dot' : 'debuff';
          const lbl = `${st.shortLabel || st.name}${st.stacks > 1 ? `×${st.stacks}` : st.remainingTurns}`;
          statuses.push(`<span class="status-tag ${cls}" title="${this._escape(`${st.name} (${st.remainingTurns}回)`)}">${this._escape(lbl)}</span>`);
        }
        if ((e.defDownTimer || 0) > 0 && !(e.statuses || []).some((s) => s.statusId === 'def_down')) statuses.push(`<span class="status-tag debuff">破甲${e.defDownTimer}</span>`);
        if ((e.atkDownTimer || 0) > 0 && !(e.statuses || []).some((s) => s.statusId === 'atk_down')) statuses.push(`<span class="status-tag debuff">减攻${e.atkDownTimer}</span>`);
        if ((e.healBlockTimer || 0) > 0 && !(e.statuses || []).some((s) => s.statusId === 'grievous_wound')) statuses.push(`<span class="status-tag debuff">禁疗${e.healBlockTimer}</span>`);
        if ((e.dots || []).length > 0 && !(e.statuses || []).some((s) => s.category === 'dot')) statuses.push(`<span class="status-tag dot">毒×${e.dots.length}</span>`);
        return `<div class="unit-block clickable ${e.alive ? '' : 'dead'} ${isTurn ? 'active-turn' : ''} ${isTarget ? 'targeted' : ''}" data-enemy-uid="${e.uid}">
          <div class="unit-art">${enemySpriteImg(e.classId, 40, e.theme, e.eliteId)}</div>
          <div class="unit-head">
            <span>${rowTag} <strong>${this._escape(e.name.replace('[队长] ', '★'))}</strong>${isTarget ? ' 🎯' : ''}</span>
          </div>
          <div class="bar"><div class="bar-fill enemy-hp" style="width:${pct}%"></div></div>
          <div class="unit-sub mono"><span>${formatNum(e.hp, 0)}/${formatNum(e.maxHp, 0)}</span><span>${e.className}</span></div>
          ${statuses.length ? `<div class="skills-row">${statuses.join('')}</div>` : ''}
        </div>`;
      }).join('');
    }

    // 我方 3×3 九宫格（左→右：后排 6/7/8 → 中排 3/4/5 → 前排 0/1/2 紧贴中央 VS）
    const deployedSlots = activeSlots.filter((s) => s.hero);
    document.getElementById('battle-party-header').textContent =
      `我方九宫格 (${deployedSlots.length}/${MAX_PARTY_DEPLOY} · 点击角色培养)`;

    const partyStructSig = activeSlots
      .map((s) => (s.hero ? `${s.formation.index}:${s.hero.id}:${s.hero.classId}:${s.hero.name}:${s.hero.level}` : `${s.formation.index}:e`))
      .join('|');
    this._renderIfChanged('battleParty', partyStructSig, () => {
      document.getElementById('party-battle-grid').innerHTML = DESK_ALLY_ORDER.map((cellIdx) => {
        const slot = activeSlots[cellIdx];
        const fSlot = slot.formation;
        if (!slot.hero) {
          return `<div class="arena-cell-empty ${cellIdx === 4 ? 'center-cell' : ''} mono"><span>${fSlot.label.replace(/\(.*\)/, '')}</span><small>空位</small></div>`;
        }
        const { hero } = slot;
        const rowCls = fSlot.index === 4 ? 'center' : fSlot.row;
        const cls = CLASSES[hero.classId] || CHARACTERS.shield_knight;
        return `<div class="unit-block clickable" data-select-hero="${hero.id}" data-battle-card="${hero.id}">
          <div class="unit-art">${heroSpriteImg(hero.classId, 40)}</div>
          <div class="unit-head">
            <span><span class="tag ${rowCls}">${fSlot.label.slice(0, 2)}</span> <strong>${this._escape(hero.name)}</strong></span>
            <span class="mono">Lv.${hero.level}</span>
          </div>
          <div class="bar"><div class="bar-fill hp" data-b-hpbar="${hero.id}"></div></div>
          <div class="unit-sub mono"><span data-b-hp="${hero.id}"></span><span data-b-res="${hero.id}">${cls.roleLabel || cls.name}</span></div>
          <div class="skills-row" data-b-skills="${hero.id}"></div>
          <div class="meter-row mono" data-b-meter="${hero.id}"></div>
        </div>`;
      }).join('');
    });

    // 原地刷新每张出战卡动态数值
    const totalDmg = activeSlots.reduce((sum, s) => sum + (s.meter?.damage || 0), 0);
    for (const { hero, stats, activeSkills, cooldowns, shield, tauntTimer, meter, ep = 0, resource = 0, resourceMax = 0, resourceName = '', hots = [] } of activeSlots) {
      if (!hero || !stats) continue;
      const card = document.querySelector(`[data-battle-card="${hero.id}"]`);
      if (!card) continue;
      card.classList.toggle('dead', !hero.alive);
      card.classList.toggle(
        'active-turn',
        turnState.activeTurnActor?.side === 'hero' && turnState.activeTurnActor.id === hero.id
      );
      const hpEl = card.querySelector(`[data-b-hp="${hero.id}"]`);
      const resEl = card.querySelector(`[data-b-res="${hero.id}"]`);
      const barEl = card.querySelector(`[data-b-hpbar="${hero.id}"]`);
      const skEl = card.querySelector(`[data-b-skills="${hero.id}"]`);
      const mtEl = card.querySelector(`[data-b-meter="${hero.id}"]`);
      const shieldText = shield > 0 ? ` (+盾${formatNum(shield, 0)})` : '';
      if (hpEl) hpEl.textContent = `HP ${formatNum(hero.hp, 0)}/${formatNum(stats.maxHp, 0)}${shieldText}`;
      if (resEl) resEl.textContent = `EP ${Math.round(ep)}${resourceMax ? ` · ${resourceName}${Math.round(resource)}/${resourceMax}` : ''}`;
      if (barEl) barEl.style.width = `${Math.min(100, (hero.hp / stats.maxHp) * 100)}%`;
      if (skEl) {
        const statusTags = [];
        if (shield > 0) statusTags.push(`<span class="status-tag shield">盾 ${formatNum(shield, 0)}</span>`);
        if (tauntTimer > 0) statusTags.push(`<span class="status-tag taunt">嘲讽 ${tauntTimer}回</span>`);
        if (hots.length > 0) statusTags.push(`<span class="status-tag" style="color:#6ee7b7">再生×${hots.length}</span>`);
        skEl.innerHTML =
          activeSkills
            .map((sk) => {
              const cd = cooldowns[sk.id] || 0;
              return `<span class="skill-chip mono ${cd <= 0 ? 'ready' : ''}">${sk.name} ${cd <= 0 ? '就绪' : `${cd}回`}</span>`;
            })
            .join('') + statusTags.join('');
      }
      if (mtEl) {
        const dmgShare = totalDmg > 0 ? Math.round(((meter?.damage || 0) / totalDmg) * 100) : 0;
        mtEl.innerHTML = `<span>伤 ${formatNum(meter?.damage || 0)} (${dmgShare}%)</span><span>疗 ${formatNum(meter?.healing || 0)}</span><span>承 ${formatNum(meter?.taken || 0)}</span>`;
      }
    }

    const t = state.statsTracker;
    const statsItems = [
      ['挂机总时长', formatDuration(state.meta.playTimeSeconds)],
      ['总击杀数', formatNum(t.totalKills, 0)],
      ['通关大关数', formatNum(t.bossKills, 0)],
      ['倒地 / 团灭 / 超时', `${t.heroDeaths} / ${t.partyWipes} / ${t.bossTimeouts || 0}`],
      ['累计总伤害', formatNum(t.totalDamageDealt, 1)],
      ['累计金币', formatNum(t.totalGoldEarned, 0)],
      ['获得装备', formatNum(t.itemsDropped, 0)],
      ['分解装备', formatNum(t.itemsSalvaged, 0)],
    ];
    document.getElementById('tracker-panel').innerHTML = statsItems
      .map(([k, v]) => `<div class="kv-item"><span>${k}</span><span>${v}</span></div>`)
      .join('');
  }

  // ==================== 界面 2：角色（九宫格编队 / 属性点 / 专精 / 技能树 / 配装） ====================
  _renderHeroesTab(snap) {
    const { state, activeSlots, bench, heroStatsMap, heroBreakdownMap, partySummary } = snap;
    const activeCount = state.party.slots.filter(Boolean).length;
    const permCount = this.engine.party.getPermanentRoster(state).length;
    const catalog = snap.characterCatalog || this.engine.getCharacterCatalog();
    document.getElementById('deploy-count').textContent = `${activeCount}/${MAX_PARTY_DEPLOY}`;
    document.getElementById('roster-count').textContent = `${permCount}/${CHARACTER_LIST.length}`;
    const gachaBadge = document.getElementById('gacha-shards-badge');
    if (gachaBadge) gachaBadge.textContent = `碎片 ${state.currencies.shards || 0} / 10`;
    this._updateRecruitDesc();

    document.getElementById('party-power-summary').textContent =
      `有效DPS ${formatNum(partySummary.totalEffectiveDps, 1)} · 战力 ${formatNum(partySummary.totalPower, 0)}`;

    const editorSig = [
      state.party.slots.join(','),
      state.roster.map((h) => `${h.id}:${h.characterId || h.classId}:${h.level}:${h.name}`).join('|'),
      Math.floor(state.currencies.gold),
      String(this.swapSourceSlot),
    ].join('#');

    this._renderIfChanged('partyEditor', editorSig, () => {
      document.getElementById('party-editor-slots').innerHTML = NINE_GRID_ORDER.map((idx) => {
        const { formation, hero } = activeSlots[idx];
        const isCenter = idx === 4;
        const isSwapSrc = this.swapSourceSlot === idx;
        const heroOptions = [
          `<option value="__empty__" ${!hero ? 'selected' : ''}>-- 空位 --</option>`,
          ...state.roster.map((h) => {
            const inSlot = state.party.slots.indexOf(h.id);
            const tag = inSlot >= 0 ? `(${FORMATION_SLOTS[inSlot].label})` : '(替补)';
            const hCls = CLASSES[h.classId] || CHARACTERS.shield_knight;
            return `<option value="${h.id}" ${hero && hero.id === h.id ? 'selected' : ''}>${this._escape(h.name)}·${hCls.roleLabel || hCls.name} Lv.${h.level} ${tag}</option>`;
          }),
        ].join('');
        const tagCls = isCenter ? 'center' : formation.row;
        const hCfg = hero ? CLASSES[hero.classId] || CHARACTERS.shield_knight : null;
        return `<div class="slot-card ${isCenter ? 'center-cell' : ''} ${hero ? 'occupied' : ''} ${isSwapSrc ? 'swap-source' : ''}">
          <div class="slot-portrait">${hero ? heroSpriteImg(hero.classId, 48) : '<span class="slot-empty-plus">＋</span>'}</div>
          <div class="unit-head">
            <span class="tag ${tagCls}">${formation.label}</span>
            ${hero ? `<span class="tag role-${hCfg.role}">${hCfg.roleLabel || hCfg.name} Lv.${hero.level}</span>` : '<span class="row-desc" style="margin:0">空</span>'}
          </div>
          <div class="slot-buff-desc">${formation.buffDesc}</div>
          <div class="slot-controls"><select data-slot-assign="${idx}">${heroOptions}</select></div>
          <div class="slot-controls">
            <button class="btn-xs ${isSwapSrc ? 'accent' : ''}" data-slot-swap="${idx}">${isSwapSrc ? '点目标格' : '⇄ 换位'}</button>
            ${hero ? `<button class="btn-xs danger" data-slot-remove="${idx}" ${activeCount <= 1 ? 'disabled' : ''}>下阵</button>` : ''}
          </div>
        </div>`;
      }).join('');

      document.getElementById('bench-list').innerHTML = catalog
        .map((entry) => {
          const ch = entry.character;
          const canBuy = !entry.owned && state.currencies.gold >= entry.recruitCost;
          const statusTag = entry.deployed
            ? `<span class="tag" style="color:#6ee7b7">已上阵 · Lv.${entry.level}</span>`
            : entry.owned
              ? `<span class="tag" style="color:#93c5fd">已拥有 · Lv.${entry.level}</span>`
              : `<span class="tag">未拥有</span>`;
          const btns = entry.owned
            ? `<button class="btn-xs" data-bench-inspect="${entry.hero.id}">培养</button>${
                !entry.deployed
                  ? `<button class="btn-xs accent" data-bench-deploy="${entry.hero.id}" ${activeCount >= MAX_PARTY_DEPLOY ? 'disabled' : ''}>上阵</button>`
                  : ''
              }`
            : `<button class="btn-xs accent" data-recruit-char="${ch.id}" ${canBuy ? '' : 'disabled'}>招募 (${formatNum(entry.recruitCost, 0)}金)</button>`;
          return `<div class="row-card hero-row">
            <span class="hero-row-art">${heroSpriteImg(ch.id, 40)}</span>
            <div class="row-info">
              <div class="row-title">${this._escape(ch.name)} <span class="tag role-${ch.role}">${ch.roleLabel}</span> ${statusTag}</div>
              <div class="row-desc">${this._escape(ch.description)}${ch.resourceConfig ? ` · 资源：${ch.resourceConfig.name}` : ''}</div>
            </div>
            <div class="inline-actions">${btns}</div>
          </div>`;
        })
        .join('');
    });

    const synSig = [
      partySummary.activeSynergies.map((s) => s.id).join(','),
      partySummary.activePartyAuras.map((a) => a.skillName).join(','),
      LIFE_ACTIVITY_LIST.map((a) => state.life[a.id]?.level || 1).join(','),
    ].join('#');
    this._renderIfChanged('synergyAuras', synSig, () => {
      const lifeAuras = LIFE_ACTIVITY_LIST.filter((a) => (state.life[a.id]?.level || 1) > 1).map((a) => {
        const bonusLv = state.life[a.id].level - 1;
        return `<div class="synergy-item life-aura"><strong>[生活光环] ${a.name} Lv.${state.life[a.id].level}</strong>：${a.auraLabel} +${formatPercent(bonusLv * a.auraPerLevel, 1)}</div>`;
      });
      const synHtml = [
        ...partySummary.activeSynergies.map((s) => `<div class="synergy-item"><strong>[羁绊] ${s.name}</strong>：${s.desc}</div>`),
        ...partySummary.activePartyAuras.map((a) => `<div class="synergy-item aura"><strong>[职业光环] ${a.skillName}</strong> (${this._escape(a.heroName)})：${a.desc}</div>`),
        ...lifeAuras,
      ];
      document.getElementById('synergy-aura-list').innerHTML =
        synHtml.length > 0 ? synHtml.join('') : '<div class="empty-hint">暂无激活的羁绊或光环</div>';
    });

    // 英雄选择标签（签名防抖）
    const heroTabSig = `${this.selectedHeroId}|${state.roster.map((h) => `${h.id}:${h.classId}:${h.level}`).join(',')}|${state.party.slots.join(',')}`;
    this._renderIfChanged('inspectorHeroTabs', heroTabSig, () => {
      document.getElementById('inspector-hero-tabs').innerHTML = this._renderHeroTabsHtml(state);
    });

    const hero = state.roster.find((h) => h.id === this.selectedHeroId);
    if (!hero) return;
    const charId = hero.characterId || hero.classId;
    const ch = CHARACTERS[charId] || CHARACTERS.shield_knight;
    const cls = CLASSES[charId] || ch;
    const stats = heroStatsMap[hero.id] || {};
    const breakdown = heroBreakdownMap[hero.id] || {};

    // 共享经验池面板：余额实时更新，升级按钮按可升档位签名重建
    const expPool = state.currencies.expPool || 0;
    const resLabel = ch.resourceConfig ? ` · ${ch.resourceConfig.name}(0~${ch.resourceConfig.max})` : '';

    // 角色卡面卡：头像 + 固定职业定位 + 战力速览
    const profileEl = document.getElementById('inspector-hero-card');
    if (profileEl) {
      profileEl.innerHTML = `
        <div class="hero-profile-art">${heroSpriteImg(charId, 74)}</div>
        <div class="hero-profile-body">
          <div class="hero-profile-name">${this._escape(hero.name)} <span class="tag role-${ch.role}">${ch.roleLabel}</span></div>
          <div class="hero-profile-sub">Lv.${hero.level}${resLabel} · ${this._escape(ch.description)}</div>
          <div class="hero-profile-stats">
            <span>⚔ ${formatNum(stats.effectiveDps || 0, 1)}</span>
            <span>🏅 ${formatNum(stats.powerScore || 0, 0)}</span>
            <span>⏱ ${formatPercent(stats.cdr || 0, 0)}</span>
            <span>❤ ${formatNum(stats.maxHp || 0, 0)}</span>
          </div>
        </div>`;
    }
    document.getElementById('hero-exp-pool-value').textContent = `经验池: ${formatNum(expPool, 0)}`;
    document.getElementById('inspector-hero-meta').textContent =
      `${hero.name} · ${ch.roleLabel} · Lv.${hero.level} | 有效DPS ${formatNum(stats.effectiveDps || 0, 1)} · 战力 ${formatNum(stats.powerScore || 0, 0)} · 仇恨 ${stats.threat || 0}`;

    // 关键属性可视化条（相对全队最大值）
    const partyMax = { atk: 1, magicAtk: 1, maxHp: 1, def: 1, magicDef: 1 };
    for (const h of state.roster) {
      const s = heroStatsMap[h.id];
      if (!s) continue;
      partyMax.atk = Math.max(partyMax.atk, s.atk || 0);
      partyMax.magicAtk = Math.max(partyMax.magicAtk, s.magicAtk || 0);
      partyMax.maxHp = Math.max(partyMax.maxHp, s.maxHp || 0);
      partyMax.def = Math.max(partyMax.def, s.def || 0);
      partyMax.magicDef = Math.max(partyMax.magicDef, s.magicDef || 0);
    }
    const barsEl = document.getElementById('stats-bars');
    if (barsEl) {
      const barDefs = [
        { key: 'atk', label: '物攻', ref: partyMax.atk, fmt: (v) => formatNum(v, 0) },
        { key: 'magicAtk', label: '法伤', ref: partyMax.magicAtk, fmt: (v) => formatNum(v, 0) },
        { key: 'maxHp', label: '生命', ref: partyMax.maxHp, fmt: (v) => formatNum(v, 0) },
        { key: 'def', label: '物抗', ref: partyMax.def, fmt: (v) => formatNum(v, 0) },
        { key: 'magicDef', label: '魔抗', ref: partyMax.magicDef, fmt: (v) => formatNum(v, 0) },
        { key: 'critRate', label: '暴击', ref: 1, fmt: (v) => formatPercent(v, 1) },
        { key: 'cdr', label: '冷却', ref: 0.6, fmt: (v) => formatPercent(v, 1) },
      ];
      barsEl.innerHTML = barDefs
        .map((b) => {
          const val = Number(stats[b.key] || 0);
          const pct = Math.max(3, Math.min(100, (val / Math.max(0.0001, b.ref)) * 100));
          return `<div class="stat-bar-row">
            <span class="stat-bar-label">${b.label}</span>
            <span class="stat-bar-track"><span class="stat-bar-fill" style="width:${pct}%"></span></span>
            <span class="stat-bar-value mono">${b.fmt(val)}</span>
          </div>`;
        })
        .join('');
    }

    const p1 = this.engine.progression.previewHeroLevelUp(state, hero.id, 1);
    const p5 = this.engine.progression.previewHeroLevelUp(state, hero.id, 5);
    const pMax = this.engine.progression.previewHeroLevelUp(state, hero.id, 'max');
    const minActiveNeed = Math.min(
      ...activeSlots.filter((s) => s.hero).map((s) => Math.max(1, s.hero.expToNext - (s.hero.exp || 0)))
    );
    const canEven = expPool >= minActiveNeed;

    const expBtnSig = `${hero.id}:${hero.level}:${p1.canLevels}:${p5.canLevels}:${pMax.canLevels}:${canEven ? 1 : 0}`;
    this._renderIfChanged('expPoolActions', expBtnSig, () => {
      document.getElementById('hero-exp-pool-actions').innerHTML = `
        <div class="row-info">
          <div class="row-title">为【${this._escape(hero.name)}】分配经验（当前 Lv.${hero.level}）</div>
          <div class="row-desc mono">升下一级需 ${formatNum(p1.nextCost, 0)} 经验${pMax.canLevels > 0 ? ` · 当前池子最多可连升 +${pMax.canLevels} 级` : ' · 经验池不足'}</div>
        </div>
        <div class="inline-actions">
          <button class="btn-xs accent" data-levelup-amt="1" ${p1.canLevels >= 1 ? '' : 'disabled'}>升 +1 级 (${formatNum(p1.nextCost, 0)})</button>
          <button class="btn-xs accent" data-levelup-amt="5" ${p5.canLevels >= 1 ? '' : 'disabled'}>升 +${Math.max(1, p5.canLevels)} 级</button>
          <button class="btn-xs accent" data-levelup-amt="max" ${pMax.canLevels >= 1 ? '' : 'disabled'}>一键拉满 (+${pMax.canLevels})</button>
          <button class="btn-xs" data-levelup-even="1" ${canEven ? '' : 'disabled'}>⚡ 全队均分升级</button>
        </div>`;
    });

    document.getElementById('stats-tbody').innerHTML = STAT_META.map((m) => {
      const b = breakdown[m.key] || { base: 0, flat: 0, pct: 0, final: 0 };
      const isRatio = ['cdr', 'critRate', 'critDmg', 'armorPen', 'lifesteal', 'dmgReduction', 'healPower', 'goldBonus', 'expBonus'].includes(m.key);
      return `<tr>
        <td>${m.label}</td>
        <td class="mono">${m.fmt(b.final)}</td>
        <td class="mono">${isRatio ? formatPercent(b.base) : formatNum(b.base, 1)}</td>
        <td class="mono">${isRatio ? formatPercent(b.flat) : formatNum(b.flat, 1)}</td>
        <td class="mono">${b.pct ? `${b.pct > 0 ? '+' : ''}${formatPercent(b.pct, 0)}` : '-'}</td>
      </tr>`;
    }).join('');

    // 自由属性点分配面板（签名防抖）
    const sp = this.engine.party.getStatPointsInfo(hero);
    const statAllocSig = `${hero.id}:${hero.level}:${sp.available}:${ATTRIBUTE_ALLOCATIONS.map((a) => hero.statAlloc?.[a.id] || 0).join(',')}`;
    this._renderIfChanged('heroStatPoints', statAllocSig, () => {
      document.getElementById('hero-stat-points-badge').textContent = `剩余 ${sp.available} / 总计 ${sp.total}`;
      document.getElementById('btn-reset-stat-points').disabled = sp.spent <= 0;
      const radarEl = document.getElementById('hero-stat-radar');
      if (radarEl) radarEl.innerHTML = this._buildStatRadarSvg(hero.statAlloc || {});
      document.getElementById('hero-stat-points').innerHTML = ATTRIBUTE_ALLOCATIONS.map((attr) => {
        const cur = hero.statAlloc?.[attr.id] || 0;
        const canPlus = sp.available >= 1;
        return `<div class="alloc-row">
          <div class="alloc-head">
            <span class="alloc-name">${attr.name}</span>
            <span class="alloc-cur mono">${cur}</span>
          </div>
          <div class="alloc-desc">${attr.desc}</div>
          <div class="alloc-ctl">
            <button class="alloc-btn" data-alloc-stat="${attr.id}" data-alloc-amt="-5" ${cur >= 5 ? '' : 'disabled'}>−5</button>
            <button class="alloc-btn" data-alloc-stat="${attr.id}" data-alloc-amt="-1" ${cur >= 1 ? '' : 'disabled'}>−</button>
            <button class="alloc-btn accent" data-alloc-stat="${attr.id}" data-alloc-amt="1" ${canPlus ? '' : 'disabled'}>+</button>
            <button class="alloc-btn" data-alloc-stat="${attr.id}" data-alloc-amt="5" ${canPlus ? '' : 'disabled'}>+5</button>
            <button class="alloc-btn" data-alloc-stat="${attr.id}" data-alloc-amt="all" ${canPlus ? '' : 'disabled'}>全加</button>
          </div>
        </div>`;
      }).join('');
    });

    // 技能装配与独立 Lv.1~10 金币升级（1 核心被动 + 4 主动 + 1 终极）
    const eqAct = hero.equippedActiveIds || [];
    const eqUlt = hero.equippedUltimateId || null;
    const heroCdr = stats.cdr || 0;
    const skillLvSig = Object.entries(hero.skillLevels || {})
      .map(([k, v]) => `${k}:${v}`)
      .join(',');
    const loadoutSig = `${hero.id}:${charId}:${hero.level}:${Math.round(heroCdr * 1000)}:${Math.floor(state.currencies.gold)}|A:${eqAct.join(',')}|U:${eqUlt || ''}|SL:${skillLvSig}`;
    this._renderIfChanged('heroSkillLoadout', loadoutSig, () => {
      document.getElementById('hero-skill-slots-badge').textContent =
        `主动 ${eqAct.length}/${MAX_EQUIPPED_ACTIVES} · 终极 ${eqUlt ? 1 : 0}/${MAX_EQUIPPED_ULTIMATES} · CDR ${formatPercent(heroCdr, 0)}`;

      const passiveSk = SKILLS_MAP[ch.passiveId];
      const passiveHtml = passiveSk
        ? `<div class="sub-card">
            <div class="sub-title">固定职业核心被动（始终生效，不占槽位）</div>
            <div class="row-card"><div class="row-info"><div class="row-title">★ ${this._escape(passiveSk.name)}</div><div class="row-desc">${this._escape(passiveSk.desc)}</div></div></div>
          </div>`
        : '';

      const renderSkillRow = (sid, isUlt) => {
        const baseSk = SKILLS_MAP[sid];
        if (!baseSk) return '';
        const effSk = getEffectiveSkillForHero(hero, baseSk);
        const unlockLv = this.engine.party.getSkillUnlockLevel(charId, sid);
        const unlocked = hero.level >= unlockLv;
        const on = isUlt ? eqUlt === sid : eqAct.includes(sid);
        const curLv = this.engine.party.getSkillLevel(hero, sid);
        const mulPct = Math.round(calcSkillLevelMultiplier(curLv) * 100);
        const upCheck = this.engine.canUpgradeSkill(hero.id, sid);
        const cost = this.engine.party.getSkillUpgradeCost(hero, sid);
        const meta = isUlt
          ? `${effSk.epCost || 100} EP`
          : `CD ${calcEffectiveCooldownTurns(effSk, heroCdr)}回合`;
        return `<div class="row-card" style="opacity:${unlocked ? 1 : 0.6}">
          <div class="row-info">
            <div class="row-title">
              ${on ? '✓ ' : ''}${this._escape(effSk.name)}
              <span class="tag mono">Lv.${curLv}/${SKILL_MAX_LEVEL} (${mulPct}%)</span>
              <span class="tag mono">${meta}</span>
              ${!unlocked ? `<span class="tag">Lv.${unlockLv}解锁</span>` : ''}
            </div>
            <div class="row-desc">${this._escape(effSk.desc)}</div>
          </div>
          <div class="inline-actions">
            ${
              unlocked && curLv < SKILL_MAX_LEVEL
                ? `<button class="btn-xs ${upCheck.ok ? 'accent' : ''}" data-upgrade-skill="${sid}" ${upCheck.ok ? '' : 'disabled'} title="${this._escape(upCheck.reason || '')}">升Lv.${curLv + 1} (${formatNum(cost, 0)}金)</button>`
                : unlocked
                  ? '<span class="tag">满级</span>'
                  : ''
            }
            <button class="btn-xs ${on ? 'danger' : 'accent'}" data-toggle-skill="${sid}" ${unlocked ? '' : 'disabled'}>${on ? '卸下' : isUlt ? '装备终极' : '装配'}</button>
          </div>
        </div>`;
      };

      document.getElementById('hero-skill-loadout').innerHTML = `
        ${passiveHtml}
        <div class="sub-card">
          <div class="sub-title">专属普通主动技能（6 选 4 · Lv.1/1/10/20/30/40 解锁 · 独立金币升级）</div>
          <div class="stack-sm">${(ch.activeSkillIds || []).map((id) => renderSkillRow(id, false)).join('')}</div>
        </div>
        <div class="sub-card">
          <div class="sub-title">专属终极技能（2 选 1 · Lv.15/40 解锁 · 消耗 100 EP）</div>
          <div class="stack-sm">${(ch.ultimateSkillIds || []).map((id) => renderSkillRow(id, true)).join('')}</div>
        </div>`;
    });

    // V8 职业技能树（3 分支 × 5 节点 · 上限 30 点 · 与技能等级完全解耦）
    const tp = this.engine.party.getTalentPointsInfo(hero);
    const treeNodes = getHeroSkillTreeNodes(charId);
    const branchProgress = this.engine.getBranchProgress(hero.id);
    const treeSig = `${hero.id}:${charId}:${hero.level}:${tp.available}:${tp.spent}|${treeNodes.map((n) => `${n.id}:${hero.talentRanks?.[n.id] || 0}`).join(',')}`;
    this._renderIfChanged('heroSkillTree', treeSig, () => {
      document.getElementById('hero-talent-points-badge').textContent = `剩余点数 ${tp.available} / 总计 ${tp.total}（已投 ${tp.spent} · 上限 30）`;
      document.getElementById('btn-reset-skill-tree').disabled = tp.spent <= 0;

      const treeEl = document.getElementById('hero-skill-tree');
      treeEl.classList.add('branch-mode');

      const nodeMap = new Map(treeNodes.map((n) => [n.id, n]));
      const renderNode = (node) => {
        const rank = node.rank || 0;
        const maxR = node.maxRank || 3;
        const maxed = rank >= maxR;
        const cost = node.costPerRank || 1;
        const reqLv = node.requiredLevel ?? node.unlockLevel ?? 10;
        const pips = Array.from({ length: maxR }, (_, i) => `<span class="rank-pip ${i < rank ? 'filled' : ''}"></span>`).join('');
        const prereqNames = (node.prerequisites || []).map((pid) => nodeMap.get(pid)?.name || pid).join('、');
        const stateCls = !node.levelOk || !node.prereqOk ? 'locked-node' : maxed ? 'maxed-node' : rank > 0 ? 'active-node' : '';
        const lockHint = !node.levelOk
          ? `需角色 Lv.${reqLv}`
          : !node.prereqOk
            ? `前置【${prereqNames}】需满阶`
            : maxed
              ? '已满阶'
              : `消耗 ${cost} 点`;

        return `<div class="tree-node ${stateCls} ${node.tier === 5 ? 'capstone-node' : ''}">
          <div class="unit-head">
            <span><span class="tag mono">Lv.${reqLv} · ${node.tier || 1}层</span> <strong>${this._escape(node.name)}</strong></span>
            <span class="rank-pips">${pips} <span class="mono" style="margin-left:3px">${rank}/${maxR}</span></span>
          </div>
          <div class="row-desc">${this._escape(node.desc || '')}</div>
          <div class="unit-head" style="margin-top:auto;padding-top:4px">
            <span class="row-desc" style="margin:0">${this._escape(lockHint)}</span>
            <button class="btn-xs ${node.canUp ? 'accent' : ''}" data-upgrade-node="${node.id}" ${node.canUp ? '' : 'disabled'}>
              ${maxed ? '已满阶' : !node.levelOk ? '未解锁' : !node.prereqOk ? '缺前置' : '+1 阶'}
            </button>
          </div>
        </div>`;
      };

      treeEl.innerHTML = branchProgress
        .map(
          (bp) => `<div class="tree-branch-col ${bp.capstoneReady ? 'capstone-ready' : ''}">
            <div class="branch-head">
              <span class="branch-name">${bp.icon || ''} ${this._escape(bp.name)}</span>
              <span class="branch-points mono">${bp.points}/${bp.max}</span>
            </div>
            <div class="branch-desc">${this._escape(bp.desc || '')}</div>
            ${bp.nodes.map((n) => renderNode(n)).join('')}
          </div>`
        )
        .join('');
    });


    // 配装列表（签名防抖）
    const equipSig = `${hero.id}:${hero.level}|${EQUIPMENT_SLOTS.map((s) => {
      const it = hero.equipment[s.id];
      return it ? `${it.id}:${it.enhanceLevel || 0}:${it.score}` : 'empty';
    }).join(',')}`;
    this._renderIfChanged('heroEquipList', equipSig, () => {
      document.getElementById('equip-panel-title').textContent = `${hero.name} 的配装（去「锻造」页可强化与洗练）`;
      let equipTotal = 0;
      document.getElementById('equipment-list').innerHTML = EQUIPMENT_SLOTS.map((slot) => {
        const item = hero.equipment[slot.id];
        if (!item) return `<div class="row-card"><div class="row-info"><div class="row-title">${slot.name}：<span style="color:var(--muted)">空</span></div></div></div>`;
        const clsScore = calcItemScore(item, hero.classId, stats, hero.level);
        equipTotal += clsScore;
        const enhTag = item.enhanceLevel > 0 ? `<span class="tag mono" style="color:var(--amber)">+${item.enhanceLevel}</span>` : '';
        return `<div class="row-card">
          <div class="row-info">
            <div class="row-title" style="color:${item.color}">[${slot.name}] ${enhTag} ${preview(gearById[item.templateId])} ${this._escape(item.name)} · ${gearLabel(gearById[item.templateId])}</div>
            <div class="row-desc mono">${this._formatMods(item)}</div>
          </div>
          <div class="inline-actions">
            <span class="tag mono">${formatNum(clsScore, 0)}</span>
            <button class="btn-xs" data-unequip-slot="${slot.id}">卸下</button>
          </div>
        </div>`;
      }).join('');
      document.getElementById('equip-score-total').textContent = `边际评分: ${formatNum(equipTotal, 0)}`;
    });

    // 共享背包（签名防抖）
    const invSig = `${hero.id}:${equipSig}|${state.inventory.map((i) => i.id).join(',')}`;
    this._renderIfChanged('inventoryList', invSig, () => {
      document.getElementById('inv-count').textContent = String(state.inventory.length);
      document.getElementById('inventory-list').innerHTML =
        state.inventory.length === 0
          ? '<div class="empty-hint">共享背包为空</div>'
          : state.inventory
              .map((item) => {
                const itemScore = calcItemScore(item, hero.classId, stats, hero.level);
                const cur = hero.equipment[item.slot];
                const diff = itemScore - (cur ? calcItemScore(cur, hero.classId, stats, hero.level) : 0);
                const diffHtml = diff > 0 ? `<span class="delta-pos">+${formatNum(diff, 0)}</span>` : `<span class="delta-neg">${formatNum(diff, 0)}</span>`;
                return `<div class="row-card">
                  <div class="row-info">
                    <div class="row-title" style="color:${item.color}">[${item.slotName}] ${preview(gearById[item.templateId])} ${this._escape(item.name)} · ${gearLabel(gearById[item.templateId])}</div>
                    <div class="row-desc mono">对${this._escape(hero.name)}评分 ${formatNum(itemScore, 0)} (${diffHtml}) · ${this._formatMods(item)}</div>
                  </div>
                  <div class="inline-actions">
                    <button class="btn-xs accent" data-equip="${item.id}" ${canWear(item,hero)?'':'disabled'}>${canWear(item,hero)?'穿戴':'职业不符'}</button>
                    <button class="btn-xs" data-salvage="${item.id}">+${formatNum(item.salvageGold, 0)}</button>
                  </div>
                </div>`;
              })
              .join('');
    });
  }

  // ==================== 界面 3：养成产出（结构签名防抖 + 进度条原地更新） ====================
  _renderLifeTab(snap) {
    const { state } = snap;
    let expPerMin = 0;
    let goldPerMin = 0;
    let stonePerMin = 0;

    for (const cfg of LIFE_ACTIVITY_LIST) {
      const slot = state.life[cfg.id];
      const task = cfg.tasks.find((t) => t.id === slot.taskId) || cfg.tasks[0];
      const dur = this.engine.life.getCycleDuration(cfg, task, slot.level);
      const avgMul = 1 + this.engine.life.getDoubleChance(cfg, slot.level);
      const curYield = this.engine.life.estimateTaskYield(state, task);
      expPerMin += (curYield.exp * avgMul * 60) / dur;
      goldPerMin += (curYield.gold * avgMul * 60) / dur;
      stonePerMin += (((curYield.stoneMin + curYield.stoneMax) / 2) * avgMul * 60) / dur;
    }

    // 顶部总览（纯信息展示，无点击按钮）
    const lt = state.lifeTracker || { totalExp: 0, totalGold: 0, totalStones: 0 };
    document.getElementById('life-core-summary').innerHTML = `
      <div class="row-card">
        <div class="row-info">
          <div class="row-title">🌾 经验池产出 (种田 + 养殖)</div>
          <div class="row-desc mono">累计投入经验池：${formatNum(lt.totalExp, 0)} EXP</div>
        </div>
        <span class="tag mono" style="color:#60a5fa">${formatNum(expPerMin, 0)}/分</span>
      </div>
      <div class="row-card">
        <div class="row-info">
          <div class="row-title">🎣 金币产出 (钓鱼 + 养殖)</div>
          <div class="row-desc mono">累计产出：${formatNum(lt.totalGold, 0)} 金币</div>
        </div>
        <span class="tag mono" style="color:var(--amber)">${formatNum(goldPerMin, 0)}/分</span>
      </div>
      <div class="row-card">
        <div class="row-info">
          <div class="row-title">⛏️ 强化石库存 (挖矿)</div>
          <div class="row-desc mono">现有 ×${formatNum(state.materials.enhance_stone || 0, 0)} · 累计挖出 ${formatNum(lt.totalStones, 0)}</div>
        </div>
        <span class="tag mono" style="color:var(--green)">${stonePerMin.toFixed(1)}/分</span>
      </div>`;

    // 4 张生活设施卡片：仅当等级、选中任务、最高关或“能否升级”变化时才重建 DOM，彻底修复按钮点不动！
    const lifeStructSig =
      `${state.stage.maxUnlocked}|` +
      LIFE_ACTIVITY_LIST.map((cfg) => {
        const slot = state.life[cfg.id];
        const upCost = calcLifeUpgradeCost(cfg, slot.level);
        const canUp = slot.level < cfg.maxLevel && state.currencies.gold >= upCost ? 1 : 0;
        return `${cfg.id}:${slot.level}:${slot.taskId}:${canUp}`;
      }).join(',');

    this._renderIfChanged('lifeCards', lifeStructSig, () => {
      document.getElementById('life-activities-grid').innerHTML = LIFE_ACTIVITY_LIST.map((cfg) => {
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
            if (y.exp > 0) parts.push(`经验池 +${formatNum(y.exp, 0)}`);
            if (y.gold > 0) parts.push(`金币 +${formatNum(y.gold, 0)}`);
            if (y.stoneMax > 0) parts.push(`强化石 ×${y.stoneMin}~${y.stoneMax}`);
            return `<button class="life-task-btn ${active ? 'active' : ''}" data-life-act="${cfg.id}" data-life-task="${t.id}" ${locked ? 'disabled' : ''}>
              <span><strong>${t.name}</strong> <span class="row-desc">(${parts.join(' / ')})</span></span>
              <span class="tag mono">${locked ? `Lv.${t.unlockLevel}解锁` : `${this.engine.life.getCycleDuration(cfg, t, slot.level).toFixed(1)}s`}</span>
            </button>`;
          })
          .join('');

        return `<div class="card">
          <div class="card-header">
            <h2>${cfg.icon} ${cfg.name} <span class="tag mono">Lv.${slot.level}/${cfg.maxLevel}</span> <span class="tag" style="color:#93c5fd">${cfg.primaryOutputLabel}</span></h2>
            <button class="btn-xs accent" data-life-upgrade="${cfg.id}" ${canUp ? '' : 'disabled'}>
              升级 (${formatNum(upCost, 0)} 金币)
            </button>
          </div>
          <div class="meta-row">${cfg.desc}</div>
          <div class="unit-sub mono" style="margin-bottom:4px;">
            <span data-life-prog="${cfg.id}"></span>
            <span>双倍暴击 ${formatPercent(dbl, 0)} · ${cfg.auraLabel} +${auraVal}</span>
          </div>
          <div class="bar" style="margin-bottom:10px;"><div class="bar-fill life" data-life-bar="${cfg.id}"></div></div>
          <div class="stack-sm">${tasksHtml}</div>
        </div>`;
      }).join('');
    });

    // 原地更新 4 条进度条与倒计时文本（不销毁任何按钮！）
    for (const cfg of LIFE_ACTIVITY_LIST) {
      const slot = state.life[cfg.id];
      const task = cfg.tasks.find((t) => t.id === slot.taskId) || cfg.tasks[0];
      const dur = this.engine.life.getCycleDuration(cfg, task, slot.level);
      const pct = Math.min(100, (slot.progress / dur) * 100);
      const progEl = document.querySelector(`[data-life-prog="${cfg.id}"]`);
      const barEl = document.querySelector(`[data-life-bar="${cfg.id}"]`);
      if (progEl) progEl.textContent = `当前：${task.name} (${slot.progress.toFixed(1)}s / ${dur.toFixed(1)}s)`;
      if (barEl) barEl.style.width = `${pct}%`;
    }
  }

  // ==================== 界面 4：锻造（全量签名防抖，点击百分百生效） ====================
  _renderForgeTab(snap) {
    const { state } = snap;

    const matBarSig = FORGE_KEY_MATS.map((id) => state.materials[id] || 0).join(',');
    this._renderIfChanged('forgeMatBar', matBarSig, () => {
      document.getElementById('forge-mat-bar').innerHTML = FORGE_KEY_MATS.map((id) => {
        const m = MATERIALS[id];
        const qty = state.materials[id] || 0;
        return `<span class="mat-pill">${m.name}: <strong style="color:${qty > 0 ? '#93c5fd' : 'var(--muted)'}">${formatNum(qty, 0)}</strong></span>`;
      }).join('');
    });

    const forgeTabSig = `${this.selectedHeroId}|${state.roster.map((h) => `${h.id}:${h.classId}:${h.level}`).join(',')}`;
    this._renderIfChanged('forgeHeroTabs', forgeTabSig, () => {
      document.getElementById('forge-hero-tabs').innerHTML = this._renderHeroTabsHtml(state);
    });

    const hero = state.roster.find((h) => h.id === this.selectedHeroId);
    if (hero) {
      const enhanceSig =
        `${hero.id}|${state.materials.enhance_stone || 0}|` +
        EQUIPMENT_SLOTS.map((slot) => {
          const item = hero.equipment[slot.id];
          if (!item) return `${slot.id}:empty`;
          const spec = calcEnhanceSpec(item);
          const rfCost = calcReforgeCost(item);
          const canEnh =
            spec.currentLevel < ENHANCE_CONFIG.MAX_LEVEL &&
            state.currencies.gold >= spec.goldCost &&
            (state.materials.enhance_stone || 0) >= spec.stoneCost
              ? 1
              : 0;
          const canRf = item.rarity !== 'common' && state.currencies.gold >= rfCost ? 1 : 0;
          return `${item.id}:${spec.currentLevel}:${item.enhancePity || 0}:${item.score}:${canEnh}:${canRf}`;
        }).join('|');

      this._renderIfChanged('forgeEnhanceList', enhanceSig, () => {
        document.getElementById('forge-enhance-list').innerHTML = EQUIPMENT_SLOTS.map((slot) => {
          const item = hero.equipment[slot.id];
          if (!item) {
            return `<div class="row-card"><div class="row-info"><div class="row-title">${slot.name}：<span style="color:var(--muted)">未穿戴装备</span></div></div></div>`;
          }
          const spec = calcEnhanceSpec(item);
          const pity = item.enhancePity || 0;
          const rate = Math.min(1, spec.baseRate + pity);
          const maxed = spec.currentLevel >= ENHANCE_CONFIG.MAX_LEVEL;
          const hasGold = state.currencies.gold >= spec.goldCost;
          const hasStone = (state.materials.enhance_stone || 0) >= spec.stoneCost;
          const rfCost = calcReforgeCost(item);
          const canRf = item.rarity !== 'common' && state.currencies.gold >= rfCost;

          return `<div class="row-card">
            <div class="row-info">
              <div class="row-title" style="color:${item.color}">
                [${slot.name}] <span class="tag mono" style="color:var(--amber)">+${spec.currentLevel}</span> ${preview(gearById[item.templateId])} ${this._escape(item.name)} · ${gearLabel(gearById[item.templateId])}
              </div>
              <div class="row-desc mono">${this._formatMods(item)}</div>
              <div class="row-desc mono">
                ${
                  maxed
                    ? '已强化至满级 (+20)'
                    : `强化至 +${spec.nextLevel}：强化石×${spec.stoneCost} + 金币 ${formatNum(spec.goldCost, 0)} | 成功率 ${formatPercent(rate, 0)}${pity > 0 ? ` (含保底+${formatPercent(pity, 0)})` : ''}`
                }
              </div>
            </div>
            <div class="inline-actions">
              <button class="btn-xs accent" data-forge-enhance="${slot.id}" ${!maxed && hasGold && hasStone ? '' : 'disabled'}>强化 +1</button>
              <button class="btn-xs" data-forge-reforge="${slot.id}" ${canRf ? '' : 'disabled'}>洗练(${formatNum(rfCost, 0)})</button>
            </div>
          </div>`;
        }).join('');
      });
    }

    // 定向装备打造（签名防抖）
    document.getElementById('forge-craft-ilvl').textContent = `产出装等: Lv.${state.stage.maxUnlocked}`;
    showTemplatePicker(document.getElementById('forge-craft-tiers'), this.selectedCraftSlot);
    const craftSig =
      `${this.selectedCraftSlot}|${state.stage.maxUnlocked}|${matBarSig}|` +
      CRAFT_TIERS.map((tier) => {
        const r = calcCraftRecipe(this.selectedCraftSlot, tier.id, state.stage.maxUnlocked);
        return `${tier.id}:${state.currencies.gold >= r.goldCost ? 1 : 0}`;
      }).join(',');

    this._renderIfChanged('forgeCraftTiers', craftSig, () => {
      document.getElementById('forge-craft-tiers').innerHTML = CRAFT_TIERS.map((tier) => {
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
            <div class="row-desc mono">消耗：${matText} · 金币 ${formatNum(recipe.goldCost, 0)}</div>
          </div>
          <button class="btn-xs accent" data-craft-tier="${tier.id}" ${hasMats && hasGold ? '' : 'disabled'}>打造</button>
        </div>`;
      }).join('');
    });

    // 三合一升品（签名防抖）
    const mergeSig = ITEM_RARITIES.slice(0, -1)
      .map((r, idx) => {
        const matching = state.inventory.filter((it) => it.rarity === r.id);
        const avgIlvl = matching.length > 0 ? Math.round(matching.reduce((s, it) => s + it.itemLevel, 0) / matching.length) : state.stage.maxUnlocked;
        const goldCost = Math.floor(MERGE_CONFIG.GOLD_MULTIPLIER * Math.pow(1.13, Math.max(0, avgIlvl - 1)) * (idx + 1));
        return `${r.id}:${matching.length}:${state.currencies.gold >= goldCost ? 1 : 0}`;
      })
      .join('|');

    this._renderIfChanged('forgeMergeList', mergeSig, () => {
      document.getElementById('forge-merge-list').innerHTML = ITEM_RARITIES.slice(0, -1)
        .map((r, idx) => {
          const nextR = ITEM_RARITIES[idx + 1];
          const matching = state.inventory.filter((it) => it.rarity === r.id);
          const count = matching.length;
          const avgIlvl = count > 0 ? Math.round(matching.reduce((s, it) => s + it.itemLevel, 0) / count) : state.stage.maxUnlocked;
          const goldCost = Math.floor(MERGE_CONFIG.GOLD_MULTIPLIER * Math.pow(1.13, Math.max(0, avgIlvl - 1)) * (idx + 1));
          const canMerge = count >= MERGE_CONFIG.REQUIRED_COUNT && state.currencies.gold >= goldCost;

          return `<div class="row-card">
            <div class="row-info">
              <div class="row-title">
                <span style="color:${r.color}">${r.name}×3</span> → <span style="color:${nextR.color}">${nextR.name}×1</span>
                <span class="tag mono">背包现有 ${count} 件</span>
              </div>
              <div class="row-desc mono">消耗评分最低的 3 件 + 金币 ${formatNum(goldCost, 0)}（装等 = 均值 + 1）</div>
            </div>
            <button class="btn-xs accent" data-merge-rarity="${r.id}" ${canMerge ? '' : 'disabled'}>三合一合成</button>
          </div>`;
        })
        .join('');
    });

    // ---- 宝石钻孔 / 镶嵌 / 融合 ----
    const allItems = [];
    for (const hero of state.roster) {
      for (const [slotId, it] of Object.entries(hero.equipment || {})) {
        if (it) allItems.push({ item: it, label: `${hero.name}·${it.slotName}` });
      }
    }
    for (const it of state.inventory) allItems.push({ item: it, label: `背包·${it.slotName}` });
    const gemSig = [
      allItems.map((x) => `${x.item.id}:${x.item.sockets || 0}:${(x.item.gems || []).join('.')}`).join('|'),
      GEM_LIST.map((g) => state.gems?.[g.id] || 0).join(','),
      state.currencies.gold,
    ].join('~');

    this._renderIfChanged('forgeGemPanel', gemSig, () => {
      const selected = this._forgeItemId && allItems.some((x) => x.item.id === this._forgeItemId)
        ? this._forgeItemId
        : allItems[0]?.item.id;
      const itemOptions = allItems
        .map((x) => `<option value="${x.item.id}" ${x.item.id === selected ? 'selected' : ''}>${x.label} · ${x.item.name}（${(x.item.gems || []).filter(Boolean).length}/${x.item.sockets || 0}孔）</option>`)
        .join('');
      const gemRows = GEM_LIST.map((g) => {
        const n = state.gems?.[g.id] || 0;
        return `<span class="tag mono" style="margin-right:6px">${g.name} ×${n}</span>
          <button class="btn-xs" data-socket-gem="${g.id}" ${n > 0 ? '' : 'disabled'}>镶嵌</button>`;
      }).join(' ');

      document.getElementById('forge-gem-panel').innerHTML = `
        <div class="row-card">
          <div class="row-info" style="flex:1">
            <div class="row-title">选择装备</div>
            <select id="forge-item-select" style="width:100%;margin-top:4px">${itemOptions || '<option>背包与装备栏均为空</option>'}</select>
          </div>
          <button class="btn-xs accent" data-drill-item="${selected || ''}" ${selected ? '' : 'disabled'}>钻孔 +1（强化石）</button>
        </div>
        <div class="row-card"><div class="row-info"><div class="row-title">宝石库存</div><div class="row-desc" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">${gemRows}</div></div></div>
        <div class="row-card">
          <div class="row-info" style="flex:1">
            <div class="row-title">装备融合（同部位 · 自选主装备）</div>
            <div class="row-desc">材料装备：<select id="forge-fuse-feed">${itemOptions}</select></div>
          </div>
          <button class="btn-xs accent" data-fuse-items="1" ${allItems.length >= 2 ? '' : 'disabled'}>融合（60% 基础成功率）</button>
        </div>`;
    });
  }

  // ==================== 界面 5：商店（全量签名防抖，点击百分百生效） ====================
  _renderShopTab(snap) {
    const { state } = snap;
    const maxStage = state.stage.maxUnlocked;

    const sellSig = `${maxStage}|${FORGE_TRADE_MATERIALS.map((m) => state.materials[m.id] || 0).join(',')}`;
    this._renderIfChanged('shopSellList', sellSig, () => {
      document.getElementById('shop-sell-list').innerHTML = FORGE_TRADE_MATERIALS.map((m) => {
        const own = state.materials[m.id] || 0;
        const unitPrice = calcMaterialSellPrice(m, maxStage);
        return `<div class="row-card">
          <div class="row-info">
            <div class="row-title">${m.name} <span class="tag mono">库存 ${formatNum(own, 0)}</span></div>
            <div class="row-desc mono">单价：${formatNum(unitPrice, 0)} 金币</div>
          </div>
          <div class="inline-actions">
            <button class="btn-xs" data-sell-mat="${m.id}" data-sell-qty="1" ${own >= 1 ? '' : 'disabled'}>卖×1</button>
            <button class="btn-xs" data-sell-mat="${m.id}" data-sell-qty="10" ${own >= 10 ? '' : 'disabled'}>×10</button>
            <button class="btn-xs accent" data-sell-mat="${m.id}" data-sell-qty="all" ${own >= 1 ? '' : 'disabled'}>全卖</button>
          </div>
        </div>`;
      }).join('');
    });

    const exSig = SHOP_EXCHANGES.map((ex) =>
      Object.keys(ex.give)
        .map((k) => state.materials[k] || 0)
        .join(':')
    ).join('|');
    this._renderIfChanged('shopExchangeList', exSig, () => {
      document.getElementById('shop-exchange-list').innerHTML = SHOP_EXCHANGES.map((ex) => {
        const can1 = this.engine.life.hasMaterials(state, ex.give);
        const give5 = Object.fromEntries(Object.entries(ex.give).map(([k, v]) => [k, v * 5]));
        const can5 = this.engine.life.hasMaterials(state, give5);

        const giveText = Object.entries(ex.give)
          .map(([k, v]) => {
            const own = state.materials[k] || 0;
            return `<span class="${own >= v ? 'delta-pos' : 'delta-neg'}">${MATERIALS[k].name} ${own}/${v}</span>`;
          })
          .join(' + ');

        const recvText = ex.receive
          ? Object.entries(ex.receive).map(([k, v]) => `${MATERIALS[k].name}×${v}`).join(' + ')
          : '全队经验注入经验池';

        return `<div class="row-card">
          <div class="row-info">
            <div class="row-title">${ex.name}</div>
            <div class="row-desc">${ex.desc}</div>
            <div class="row-desc mono">付出：${giveText} → 获得：${recvText}</div>
          </div>
          <div class="inline-actions">
            <button class="btn-xs accent" data-shop-exchange="${ex.id}" data-times="1" ${can1 ? '' : 'disabled'}>换×1</button>
            <button class="btn-xs" data-shop-exchange="${ex.id}" data-times="5" ${can5 ? '' : 'disabled'}>×5</button>
          </div>
        </div>`;
      }).join('');
    });

    const buySig = `${maxStage}|${SHOP_GOLD_GOODS.map((g) => (state.currencies.gold >= calcShopGoodPrice(g, maxStage) ? 1 : 0)).join('')}`;
    this._renderIfChanged('shopBuyList', buySig, () => {
      document.getElementById('shop-buy-list').innerHTML = SHOP_GOLD_GOODS.map((g) => {
        const price = calcShopGoodPrice(g, maxStage);
        const canBuy = state.currencies.gold >= price;
        return `<div class="row-card">
          <div class="row-info">
            <div class="row-title">${g.name}</div>
            <div class="row-desc">${g.desc}</div>
          </div>
          <button class="btn-xs accent" data-shop-buy="${g.id}" ${canBuy ? '' : 'disabled'}>${formatNum(price, 0)} 金币</button>
        </div>`;
      }).join('');
    });
  }

  _renderHeroTabsHtml(state) {
    return state.roster
      .map((h) => {
        const slotIdx = state.party.slots.indexOf(h.id);
        const cls = CLASSES[h.classId] || CHARACTERS.shield_knight;
        const active = h.id === this.selectedHeroId;
        const slotTag = slotIdx >= 0 ? `<span class="hero-chip-slot">${FORMATION_SLOTS[slotIdx].label}</span>` : '';
        return `<button class="hero-chip ${active ? 'active' : ''}" data-tab-hero="${h.id}">
          <span class="hero-chip-art">${heroSpriteImg(h.classId, 44)}</span>
          <span class="hero-chip-meta">
            <strong>${this._escape(h.name)}</strong>
            <small>${cls.name} · Lv.${h.level}</small>
          </span>
          ${slotTag}
        </button>`;
      })
      .join('');
  }

  _formatMods(item) {
    const enhanceMul = 1 + (item.enhanceLevel || 0) * ENHANCE_CONFIG.PRIMARY_BONUS_PER_LEVEL;
    return (item.modifiers || [])
      .map((m) => {
        const name = (m.isFixed ? '固有·' : '') + (m.label || STAT_LABELS[m.stat] || m.stat);
        const effectiveVal = m.isPrimary && enhanceMul > 1 ? Math.round(m.value * enhanceMul) : m.value;
        const val =
          m.mode === 'pct' || m.isFixed || m.isPrimary === false || ['cdr', 'critRate', 'critDmg', 'armorPen', 'lifesteal', 'goldBonus', 'expBonus'].includes(m.stat)
            ? `+${formatPercent(effectiveVal, 1)}`
            : `+${formatNum(effectiveVal, 0)}`;
        return `${name}${val}`;
      })
      .join(' / ');
  }

  _escape(str) {
    return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /**
   * 八维属性雷达图（内联 SVG，无第三方依赖）
   * 外圈 = 「点数均分到 8 条轴」的水平；某条轴越长说明越偏科，均衡分配正好是正八边形。
   */
  _buildStatRadarSvg(alloc) {
    const attrs = ATTRIBUTE_ALLOCATIONS;
    const n = attrs.length;
    const C = 120;
    const R = 74;
    const total = attrs.reduce((s, a) => s + (alloc?.[a.id] || 0), 0);
    const perAxis = Math.max(1, total / n);
    const ratio = (id) => Math.min(1, (alloc?.[id] || 0) / perAxis);
    const point = (i, r) => {
      const ang = -Math.PI / 2 + (i * Math.PI * 2) / n;
      return [C + Math.cos(ang) * r, C + Math.sin(ang) * r];
    };
    const poly = (ratioFn) =>
      Array.from({ length: n }, (_, i) => point(i, R * ratioFn(i)).map((v) => v.toFixed(1)).join(',')).join(' ');

    const rings = [0.25, 0.5, 0.75, 1]
      .map((k) => `<polygon class="radar-ring" points="${poly(() => k)}" />`)
      .join('');
    const axes = Array.from({ length: n }, (_, i) => {
      const [x, y] = point(i, R);
      return `<line class="radar-axis" x1="${C}" y1="${C}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" />`;
    }).join('');
    const shape = `<polygon class="radar-shape" points="${poly((i) => ratio(attrs[i].id))}" />`;
    const dots = Array.from({ length: n }, (_, i) => {
      const [x, y] = point(i, R * ratio(attrs[i].id));
      return `<circle class="radar-dot" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.6" />`;
    }).join('');
    const labels = attrs
      .map((a, i) => {
        const [x, y] = point(i, R + 17);
        const anchor = x < C - 8 ? 'end' : x > C + 8 ? 'start' : 'middle';
        const val = alloc?.[a.id] || 0;
        return `<text class="radar-label" x="${x.toFixed(1)}" y="${(y - 2).toFixed(1)}" text-anchor="${anchor}">${a.name}</text>
          <text class="radar-value mono" x="${x.toFixed(1)}" y="${(y + 10).toFixed(1)}" text-anchor="${anchor}">${val}</text>`;
      })
      .join('');

    return `<svg class="radar-svg" viewBox="0 0 240 240" role="img" aria-label="八维属性雷达图">
      ${rings}${axes}${shape}${dots}${labels}
    </svg>
    <div class="radar-caption">已投入 <span class="mono">${total}</span> 点 · 外圈 = 均分到 8 轴的基准线</div>`;
  }

  // ==================== 界面 6：异界迷宫 ====================
  _renderTowerTab(snap) {
    const { state } = snap;
    const t = snap.towerInfo || this.engine.getTowerInfo();
    const unlocked = (snap.unlocks || []).find((u) => u.id === 'tower')?.unlocked;
    const active = Boolean(t.active);

    document.getElementById('tower-lock-hint').textContent = unlocked
      ? ''
      : '推关至第 6 章（节点 21）解锁异界迷宫';
    document.getElementById('tower-meta').textContent =
      `第 ${t.floor} 层（历史最高 ${t.best} 层）| 已清 ${t.nodesCleared} 格 | 临时佣兵 ${t.mercenaryCount} 人 | 诅咒 ${t.curses} 层（敌+${Math.round((t.curseMul - 1) * 100)}%）| ${active ? (t.inBattle ? '⚔️ 战斗中' : '🧭 棋盘待命') : '未进入'}`;

    const enterBtn = document.getElementById('btn-tower-enter');
    const advBtn = document.getElementById('btn-tower-advance');
    const exitBtn = document.getElementById('btn-tower-exit');
    enterBtn.disabled = !unlocked || active;
    advBtn.style.display = active && t.floorCleared ? '' : 'none';
    advBtn.disabled = Boolean(t.pendingRelics?.length);
    exitBtn.disabled = !active;

    // 六层菱形棋盘
    const reachSet = new Set(t.reachableIds || []);
    const boardPanel = document.getElementById('tower-board-panel');
    if (!active || !t.board) {
      boardPanel.innerHTML = '<div class="row-desc">点击上方「进入异界迷宫」开启 6 层菱形棋盘探索。</div>';
    } else {
      boardPanel.innerHTML = `<div class="desk-lab-board">${[...t.board]
        .reverse()
        .map(
          (rowNodes) => `<div class="desk-lab-row">${rowNodes
            .map((n) => {
              const isReach = reachSet.has(n.id);
              const isMissed = n.row <= t.currentRow && !n.visited;
              return `<button class="desk-lab-node ${isReach ? 'reachable' : ''} ${n.cleared ? 'cleared' : ''} ${isMissed ? 'dimmed' : ''}" data-desk-lab-node="${n.id}" ${isReach ? '' : 'disabled'}>
                <span style="font-size:16px">${n.icon}</span>
                <strong>${n.name}</strong>
                <small class="mono">${n.cleared ? '已通关' : isReach ? '点击前往' : `Lv.${n.stage}`}</small>
              </button>`;
            })
            .join('')}</div>`
        )
        .join('')}</div>`;
    }

    // 灵魂马车三选一
    const wagon = t.pendingWagon || [];
    document.getElementById('tower-wagon-panel').innerHTML = wagon.length
      ? wagon
          .map(
            (w, idx) => `<div class="row-card">
              <div class="row-info">
                <div class="row-title">${this._escape(w.name)} <span class="tag mono">Lv.${w.level} · ${w.className}</span></div>
                <div class="row-desc">${w.roleLabel} · ${w.specFocus}</div>
              </div>
              <button class="btn-xs accent" data-desk-wagon="${idx}">招募</button>
            </div>`
          )
          .join('') + `<button class="btn-xs" data-desk-wagon="-1">跳过马车</button>`
      : '<div class="row-desc">踏入「🛒 灵魂马车」格后可三选一招募临时佣兵。</div>';

    const pending = t.pendingRelics || [];
    document.getElementById('tower-relic-pending').innerHTML = pending.length
      ? pending
          .map((id) => {
            const r = RELICS[id];
            if (!r) return '';
            const color = r.rarity === 'epic' ? '#a855f7' : r.rarity === 'rare' ? '#3b82f6' : '#9ca3af';
            return `<div class="row-card">
              <div class="row-info">
                <div class="row-title" style="color:${color}">${r.name} <span class="tag">${r.rarity}</span></div>
                <div class="row-desc">${r.desc}</div>
              </div>
              <button class="btn-xs accent" data-tower-relic="${r.id}">选择</button>
            </div>`;
          })
          .join('')
      : '<div class="row-desc">每次迷宫战斗胜利后触发三选一圣遗物。</div>';

    document.getElementById('tower-relic-list').innerHTML =
      (t.relics || [])
        .map((id) => {
          const r = RELICS[id];
          return r ? `<div class="row-card"><div class="row-info"><div class="row-title">${r.name}</div><div class="row-desc">${r.desc}</div></div></div>` : '';
        })
        .join('') || '<div class="row-desc">本局尚未获得圣遗物</div>';

    document.getElementById('tower-artifact-list').innerHTML =
      (t.artifacts || [])
        .map((id) => {
          const a = ARTIFACTS[id];
          return a ? `<div class="row-card"><div class="row-info"><div class="row-title">${a.name}</div><div class="row-desc">${a.desc}</div></div></div>` : '';
        })
        .join('') || '<div class="row-desc">每通关 3 层迷宫解锁一件永久神器</div>';

    document.getElementById('tower-curse-info').innerHTML = `
      <div class="row-card"><div class="row-info">
        <div class="row-title">诅咒 ×${t.curses}</div>
        <div class="row-desc">每进入下一层 +1 层诅咒：敌方生命与攻击 +8% / 层（当前 +${Math.round((t.curseMul - 1) * 100)}%）</div>
      </div></div>`;
  }
}
