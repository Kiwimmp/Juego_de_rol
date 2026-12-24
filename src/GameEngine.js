import { resource as fieldResource, statusChips } from './systems/FieldCombat.js';
import { migrateFieldRoster } from './core/SaveManager.js';
import { currentPath, routeCores, routeLevel, hasRoutes, setRouteCore } from './data/routes.js';
import { knightPathResource, switchKnightPath } from './data/knight.js';
import { assassinPathResource, switchAssassinPath } from './data/assassin.js';
import { cleanupAssassinFieldEffects, isHeroStealthed, isEnemyStealthed } from './systems/AssassinCombat.js';
import { getRecommendedBuildsForHero } from './data/recommendedBuilds.js';
import { EventBus, Events } from './core/EventBus.js';
import { GameLoop } from './core/GameLoop.js';
import { RNG } from './core/RNG.js';
import { SaveManager } from './core/SaveManager.js';
import { CHARACTERS, isValidCharacterId } from './data/characters.js';
import { createEmptyStatAlloc, FORMATION_SLOTS, GRID_SIZE, migrateStatAlloc } from './data/classes.js';
import { createEmptyConsumables } from './data/consumables.js';
import { GEMS } from './data/items.js';
import { LIFE_ACTIVITIES, MATERIALS } from './data/lifeSkills.js';
import { getStageConfig, getZoneForStage } from './data/monsters.js';
import { getUnlockInfo, UNLOCK_LIST } from './data/unlocks.js';
import { CombatSystem } from './systems/CombatSystem.js';
import {
  ALLY_START_ROWS,
  ENEMY_START_ROWS,
  GRID_COLS,
  GRID_ROWS,
  NEUTRAL_ROWS,
  collectUnits,
  getHeroPosition,
  getMovableCells,
} from './systems/BattleGrid.js';
import { ConsumableSystem } from './systems/ConsumableSystem.js';
import { ForgeSystem } from './systems/ForgeSystem.js';
import { GachaSystem } from './systems/GachaSystem.js';
import { LifeSystem } from './systems/LifeSystem.js';
import { LootSystem } from './systems/LootSystem.js';
import { OfflineSystem } from './systems/OfflineSystem.js';
import { PartySystem } from './systems/PartySystem.js';
import { ProgressionSystem } from './systems/ProgressionSystem.js';
import { ShopSystem } from './systems/ShopSystem.js';
import { StatSystem } from './systems/StatSystem.js';
import { SweepSystem } from './systems/SweepSystem.js';
import { TowerSystem } from './systems/TowerSystem.js';

function createInitialLifeState() {
  return Object.fromEntries(
    Object.values(LIFE_ACTIVITIES).map((act) => [
      act.id,
      { level: 1, taskId: act.tasks[0].id, progress: 0 },
    ])
  );
}

function createInitialMaterials() {
  return Object.fromEntries(Object.keys(MATERIALS).map((id) => [id, 0]));
}

/**
 * 构建一份干净的初始存档状态树（v3：4人小队 + 3+1关卡 + 生活产出 + 锻造 + 商店）
 */
export function createInitialState() {
  return {
    meta: {
      createdAt: Date.now(),
      playTimeSeconds: 0,
    },
    roster: [],
    party: {
      slots: new Array(GRID_SIZE).fill(null), // 3×3 九宫格 (0..8)，最多上阵 6 人
    },
    currencies: {
      gold: 0,
      expPool: 0,
      shards: 0,
    },
    materials: createInitialMaterials(),
    gems: Object.fromEntries(Object.keys(GEMS).map((id) => [id, 0])),
    consumables: createEmptyConsumables(),
    sweep: { readyAt: 0, count: 0 },
    tower: {
      active: false,
      floor: 1,
      best: 1,
      relics: [],
      curses: 0,
      artifacts: [],
      pendingRelics: null,
      pendingWagon: null,
      board: null,
      currentRow: -1,
      currentCol: -1,
      activeNodeId: null,
      inBattle: false,
      floorCleared: false,
      nodesCleared: 0,
      savedSlots: null,
      mercenaryIds: [],
    },
    life: createInitialLifeState(),
    lifeTracker: {
      totalExp: 0,
      totalGold: 0,
      totalStones: 0,
    },
    stage: {
      current: 1,
      maxUnlocked: 1,
      stageWaves: 0,
      bossPending: false,
      bossRetryCooldown: 0,
      bossConsecutiveFails: 0,
    },
    inventory: [],
    overflow: [],
    warehouseCap: 120,
    options: {
      autoBattle: true,
      semiAuto: false,
      autoEquip: true,
      autoChallengeBoss: true,
      autoAdvance: true,
      autoLevelUp: false,
    },
    counters: {
      itemUid: 0,
      heroUid: 0,
    },
    statsTracker: {
      totalKills: 0,
      bossKills: 0,
      heroDeaths: 0,
      partyWipes: 0,
      bossTimeouts: 0,
      totalDamageDealt: 0,
      totalHpDamage: 0,
      totalShieldDamage: 0,
      totalOverkill: 0,
      totalExpEarned: 0,
      totalGoldEarned: 0,
      totalShardsEarned: 0,
      gachaPulls: 0,
      itemsDropped: 0,
      itemsSalvaged: 0,
    },
  };
}

/**
 * 游戏核心引擎 (Headless 4人小队 RPG 引擎)
 */
export class GameEngine {
  /**
   * @param {object} [config]
   * @param {number} [config.seed]
   * @param {boolean} [config.enablePersistence=true]
   * @param {string} [config.storageKey]
   * @param {number} [config.autoSaveInterval=15]
   * @param {string} [config.initialPreset='trinity']
   */
  constructor(config = {}) {
    this.bus = new EventBus();
    this.rng = new RNG(config.seed);
    this.enablePersistence = config.enablePersistence ?? true;
    this.initialPreset = config.initialPreset || 'trinity';
    this.saveManager = new SaveManager(config.storageKey);
    this.autoSaveInterval = config.autoSaveInterval ?? 15;
    this._saveAccumulator = 0;
    /** 战斗倍速（1~3x）；仅影响 CombatSystem，不影响生活产出/离线/游戏时间 */
    this.battleSpeed = 1;

    // 组装子系统
    this.party = new PartySystem(this.bus);
    this.life = new LifeSystem(this.bus, this.rng);
    this.stats = new StatSystem(this.party, this.life);
    this.progression = new ProgressionSystem(this.bus, this.party);
    this.life.setDependencies(this.progression, this.stats);
    this.loot = new LootSystem(this.bus, this.rng, this.party, this.stats);
    this.forge = new ForgeSystem(this.bus, this.rng, this.party, this.loot, this.life);
    this.shop = new ShopSystem(this.bus, this.rng, this.life, this.progression, this.forge);
    this.combat = new CombatSystem(
      this.bus,
      this.rng,
      this.party,
      this.stats,
      this.progression,
      this.loot,
      this.forge
    );
    this.offline = new OfflineSystem(
      this.bus,
      this.party,
      this.stats,
      this.progression,
      this.loot,
      this.life,
      this.forge
    );
    if (config.campaign) {
      this.combat.campaign = { phase: 'map' };
      this.offline.productionOnly = true;
      this.bus.on(Events.COMBAT_WAVE_CLEARED, () => {
        if (this.combat.campaign.phase === 'result') this.save();
      });
    }
    this.gacha = new GachaSystem(this.bus, this.rng, this.party);
    this.sweep = new SweepSystem(this.bus, this.rng, this.party, this.stats, this.progression, this.loot, this.forge);
    this.consumables = new ConsumableSystem(this.bus, this.party, this.stats, this.combat);
    this.combat.setConsumables(this.consumables);
    this.tower = new TowerSystem(this.bus, this.rng, this.party, this.stats, this.gacha);
    this.tower.setCombat(this.combat);

    this.state = createInitialState();

    this.loop = new GameLoop((dt) => this.tick(dt), {
      fixedStep: 0.1,
      onLongGap: (elapsedSec) => {
        this.offline.applyOfflineProgress(this.state, elapsedSec);
        this.save();
        this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
      },
    });
  }

  init() {
    let offlineReport = null;
    let loadedSave = false;

    if (this.enablePersistence) {
      const loaded = this.saveManager.load();
      if (loaded && loaded.data) {
        this.state = this._mergeWithDefaults(loaded.data);
        loadedSave = true;

        // 若从旧档迁移导致无角色，初始化默认 4 名勇者
        if (this.state.roster.length === 0) {
          this.party.initDefaultParty(this.state);
        } else {
          for (const h of this.state.roster) {
            // 旧版线性技能树的节点 id 已不存在 → 清理并把点数还给角色
            this.party.pruneOrphanRanks(h);
            // 属性维度从 5 项扩到 8 项：补齐缺失键（已投点数保留）
            h.statAlloc = { ...createEmptyStatAlloc(), ...(h.statAlloc || {}) };
            this.party._sanitizeAndAutoFillEquippedSkills(h);
          }
        }

        const offlineSec = (Date.now() - (loaded.savedAt || Date.now())) / 1000;
        if (offlineSec >= 10) {
          offlineReport = this.offline.applyOfflineProgress(this.state, offlineSec);
        }
        this.bus.emit(Events.SAVE_LOADED, { offlineReport });
      }
    }

    if (!loadedSave) {
      this.party.initDefaultParty(this.state);
    }

    this.stats.recalculateAll(this.state);
    this._restoreEncounter();
    this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    return { offlineReport };
  }

  _restoreEncounter() {
    this.combat.towerStage = null;
    this.combat.towerWaitingMap = false;
    if (this.state.tower?.active && Array.isArray(this.state.tower.board)) {
      if (this.combat.campaign) this.combat.campaign = { phase: 'map', pending: [] };
      this.state.tower.inBattle = false;
      this.combat.towerStage = this.tower.getFloorStage(this.state);
      this.combat.towerWaitingMap = true;
      this.combat.enemies = [];
    } else {
      if (this.state.tower?.active) {
        this.tower.exit(this.state);
      } else {
        this.combat.resetEncounter(this.state, false);
      }
    }
  }

  start() {
    this.loop.start();
  }

  stop() {
    this.loop.stop();
  }

  /**
   * 设置战斗倍速（仅战斗加速，最多 3x）。
   * 历史方法名保留兼容；不再缩放整个 GameLoop，生活产出/离线/游戏时间保持真实速度。
   */
  setTimeScale(scale) {
    const raw = Number(scale);
    const s = Number.isFinite(raw) ? Math.min(3, Math.max(1, raw)) : 1;
    this.battleSpeed = s;
    this.loop.setTimeScale(1);
    this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    return this.battleSpeed;
  }

  getBattleSpeed() {
    return this.battleSpeed || 1;
  }

  tick(dt) {
    const battleSpeed = this.battleSpeed || 1;
    this.state.meta.playTimeSeconds += dt;
    this.combat.update(this.state, dt * battleSpeed);
    this.life.update(this.state, dt);

    if (this.enablePersistence) {
      this._saveAccumulator += dt;
      if (this._saveAccumulator >= this.autoSaveInterval) {
        this._saveAccumulator = 0;
        this.save();
      }
    }

    this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
  }

  /**
   * 同步快进指定游戏秒数（Node.js 数值仿真核心接口）
   */
  simulateSeconds(seconds, step = 0.25) {
    let remaining = Math.max(0, seconds);
    while (remaining > 0) {
      const dt = Math.min(step, remaining);
      this.state.meta.playTimeSeconds += dt;
      this.combat.update(this.state, dt);
      this.life.update(this.state, dt);
      remaining -= dt;
    }
    return this.getSnapshot();
  }

  // ==================== 队伍编辑、九宫格、属性点、专精与技能树 API ====================

  recruitHero(characterId = null, free = false) {
    const res = this.party.recruitHero(this.state, characterId, free);
    if (res.ok) this._onPartyMutated(false);
    return res;
  }

  getCharacterCatalog() {
    return this.party.getCharacterCatalog(this.state);
  }

  canUpgradeSkill(heroId, skillId) {
    return this.party.canUpgradeSkill(this.state, heroId, skillId);
  }

  upgradeSkill(heroId, skillId) {
    const res = this.party.upgradeSkill(this.state, heroId, skillId);
    if (res.ok) this._onPartyMutated(false);
    return res;
  }

  assignToSlot(slotIndex, heroId) {
    const res = this.party.assignToSlot(this.state, slotIndex, heroId);
    if (res.ok) this._onPartyMutated(false);
    return res;
  }

  removeFromSlot(slotIndex) {
    const ok = this.party.removeFromSlot(this.state, slotIndex);
    if (ok) this._onPartyMutated(false);
    return ok;
  }

  swapSlots(slotA, slotB) {
    const ok = this.party.swapSlots(this.state, slotA, slotB);
    if (ok) this._onPartyMutated(false);
    return ok;
  }

  chooseSpecialization(heroId, specId) {
    return this.party.chooseSpecialization(this.state, heroId, specId);
  }

  allocateStatPoint(heroId, attrId, points = 1) {
    const res = this.party.allocateStatPoint(this.state, heroId, attrId, points);
    if (res.ok) this._onPartyMutated(false);
    return res;
  }

  resetStatPoints(heroId) {
    const ok = this.party.resetStatPoints(this.state, heroId);
    if (ok) this._onPartyMutated(false);
    return ok;
  }

  upgradeTalentNode(heroId, nodeId) {
    const res = this.party.upgradeTalentNode(this.state, heroId, nodeId);
    if (res.ok) this._onPartyMutated(false);
    return res;
  }

  upgradeSkillNode(heroId, nodeId) {
    return this.upgradeTalentNode(heroId, nodeId);
  }

  resetSkillTree(heroId) {
    const ok = this.party.resetSkillTree(this.state, heroId);
    if (ok) this._onPartyMutated(false);
    return ok;
  }

  /** 三条分支的投入进度（UI 分列 / 转职前置展示） */
  getBranchProgress(heroId) {
    const hero = this.party.getHeroById(this.state, heroId);
    return hero ? this.party.getBranchProgress(hero) : [];
  }

  /** 转职候选（含未满足条件的明细，供 UI 提示） */
  canAdvanceJob(heroId) {
    const hero = this.party.getHeroById(this.state, heroId);
    return this.party.canAdvanceJob(hero);
  }

  advanceJob(heroId, jobId) {
    const res = this.party.advanceJob(this.state, heroId, jobId);
    if (res.ok) this._onPartyMutated(false);
    return res;
  }

  equipKnightSkill(heroId, id, slot = 0) {
    const hero = this.state.roster.find((h) => h.id === heroId);
    if (!hasRoutes(hero?.characterId) || !(hero.level >= routeLevel(hero.characterId, id))) return { ok: false, reason: '尚未解锁' };
    if (this.combat.campaign?.phase === 'battle' || this.combat.towerStage) return { ok: false, reason: '战斗中不能更换技能' };
    if (hero.characterId === 'shield_knight' && routeCores('shield_knight').includes(id)) {
      switchKnightPath(hero, id);
    } else if (hero.characterId === 'shadow_assassin' && routeCores('shadow_assassin').includes(id)) {
      switchAssassinPath(hero, id);
    } else if (routeCores(hero.characterId).includes(id)) {
      setRouteCore(hero, id);
    } else {
      const ids = hero.equippedActiveIds;
      if (hero.characterId !== 'shield_knight' && hero.characterId !== 'shadow_assassin' && routeLevel(hero.characterId, id) === 1) {
        return { ok: false, reason: '请选择有效技能槽' };
      }
      if (!Number.isInteger(slot) || slot < 0 || slot > 3 || slot > ids.length) {
        return { ok: false, reason: '请选择有效技能槽' };
      }
      const prev = ids.indexOf(id);
      if (prev >= 0) ids[prev] = ids[slot];
      ids[slot] = id;
      hero.equippedActiveIds = ids.filter(Boolean);
    }
    this._onPartyMutated(false);
    return { ok: true };
  }
  toggleEquipSkill(heroId, skillId) {
    const hero = this.state.roster.find((h) => h.id === heroId);
    if (
      hasRoutes(hero?.characterId) &&
      (this.combat.campaign?.phase === 'battle' || this.combat.towerStage)
    ) {
      return { ok: false, reason: '战斗中不能更换技能' };
    }
    const res = this.party.toggleEquipSkill(this.state, heroId, skillId);
    if (res.ok) this._onPartyMutated(false);
    return res;
  }

  applyRecommendedBuild(heroId, buildIndex = 0) {
    const hero = this.state.roster.find((h) => h.id === heroId);
    if (!hero) return { ok: false, reason: '无效英雄' };
    if (
      hasRoutes(hero.characterId) &&
      (this.combat.campaign?.phase === 'battle' || this.combat.towerStage)
    ) {
      return { ok: false, reason: '战斗中不能更换技能' };
    }
    const builds = getRecommendedBuildsForHero(hero.characterId || hero.classId);
    const build = builds[buildIndex] || builds[0];
    if (!build) return { ok: false, reason: '暂无该英雄的建议配装' };
    const res = this.party.applyRecommendedBuildSkills(
      this.state,
      heroId,
      build.activeSkillIds,
      build.coreOrUltId
    );
    if (res.ok) this._onPartyMutated(false);
    return { ...res, build };
  }

  dismissHero(heroId) {
    const ok = this.party.dismissHero(this.state, heroId);
    if (ok) this._onPartyMutated(false);
    return ok;
  }

  _onPartyMutated(resetFight = false) {
    this.stats.recalculateAll(this.state);
    // 确保新上阵或转职英雄状态健康
    for (const m of this.party.getActiveMembers(this.state)) {
      const st = this.stats.getHeroStats(m.hero.id);
      if (st && m.hero.hp > st.maxHp) m.hero.hp = st.maxHp;
      if (st && m.hero.hp <= 0) {
        m.hero.alive = true;
        m.hero.hp = st.maxHp;
      }
    }
    if (resetFight) {
      this.combat.resetMeters();
      this.combat.resetEncounter(this.state, false);
    }
    this.bus.emit(Events.STATS_RECALCULATED, { summary: this.stats.partySummary });
    this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
  }

  // ==================== 养成、装备与关卡 API ====================

  /** 从共享经验池给指定英雄升级 (levels 可为 1 / 5 / 10 / 'max') */
  levelUpHero(heroId, levels = 1) {
    const prevMaxHp = this.stats.getHeroStats(heroId)?.maxHp || 0;
    const res = this.progression.levelUpHeroFromPool(this.state, heroId, levels);
    if (res.ok) {
      this.stats.recalculateAll(this.state);
      const st = this.stats.getHeroStats(heroId);
      if (st && res.hero.alive) {
        const delta = Math.max(0, st.maxHp - prevMaxHp);
        res.hero.hp = Math.min(st.maxHp, res.hero.hp + delta);
      }
      this.bus.emit(Events.STATS_RECALCULATED, { summary: this.stats.partySummary });
      this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    }
    return res;
  }

  /** 一键从共享经验池均分升级出战 4 名英雄 */
  levelUpPartyEvenly() {
    const prevMaxHpMap = {};
    for (const m of this.party.getActiveMembers(this.state)) {
      prevMaxHpMap[m.hero.id] = this.stats.getHeroStats(m.hero.id)?.maxHp || 0;
    }
    const upgraded = this.progression.autoLevelUpParty(this.state);
    if (upgraded.length > 0) {
      this.stats.recalculateAll(this.state);
      for (const { hero } of upgraded) {
        const st = this.stats.getHeroStats(hero.id);
        if (st && hero.alive) {
          const delta = Math.max(0, st.maxHp - (prevMaxHpMap[hero.id] || st.maxHp));
          hero.hp = Math.min(st.maxHp, hero.hp + delta);
        }
      }
      this.bus.emit(Events.STATS_RECALCULATED, { summary: this.stats.partySummary });
      this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    }
    return upgraded;
  }

  equipItem(heroId, itemId) {
    const ok = this.loot.equipFromInventory(this.state, heroId, itemId);
    if (ok) {
      this.stats.recalculateAll(this.state);
      this.bus.emit(Events.STATS_RECALCULATED, { summary: this.stats.partySummary });
      this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    }
    return ok;
  }

  unequipItem(heroId, slotId) {
    const ok = this.loot.unequipToInventory(this.state, heroId, slotId);
    if (ok) {
      this.stats.recalculateAll(this.state);
      this.bus.emit(Events.STATS_RECALCULATED, { summary: this.stats.partySummary });
      this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    }
    return ok;
  }

  reforgeEquippedItem(heroId, slotId) {
    const res = this.loot.reforgeEquippedItem(this.state, heroId, slotId);
    if (res.ok) {
      this.stats.recalculateAll(this.state);
      this.bus.emit(Events.STATS_RECALCULATED, { summary: this.stats.partySummary });
      this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    }
    return res;
  }

  // ==================== 养成产出 / 锻造 / 商店 API ====================

  selectLifeTask(activityId, taskId) {
    const res = this.life.selectTask(this.state, activityId, taskId);
    if (res.ok) this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    return res;
  }

  upgradeLifeFacility(activityId) {
    const res = this.life.upgradeFacility(this.state, activityId);
    if (res.ok) {
      this.stats.recalculateAll(this.state);
      this.bus.emit(Events.STATS_RECALCULATED, { summary: this.stats.partySummary });
      this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    }
    return res;
  }

  enhanceEquippedItem(heroId, slotId) {
    const res = this.forge.enhanceEquippedItem(this.state, heroId, slotId);
    if (res.ok) {
      this.stats.recalculateAll(this.state);
      this.bus.emit(Events.STATS_RECALCULATED, { summary: this.stats.partySummary });
      this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    }
    return res;
  }

  craftEquipment(slotId, tierId, templateId = null) {
    const res = this.forge.craftEquipment(this.state, slotId, tierId, templateId);
    if (res.ok) {
      this.stats.recalculateAll(this.state);
      this.bus.emit(Events.STATS_RECALCULATED, { summary: this.stats.partySummary });
      this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    }
    return res;
  }

  mergeInventoryByRarity(rarityId, itemIds = null) {
    const res = this.forge.mergeInventoryByRarity(this.state, rarityId, itemIds);
    if (res.ok) {
      this.stats.recalculateAll(this.state);
      this.bus.emit(Events.STATS_RECALCULATED, { summary: this.stats.partySummary });
      this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    }
    return res;
  }

  /** 钻孔：给装备增加孔位 */
  drillItem(itemId) {
    const res = this.forge.drillItem(this.state, itemId);
    if (res.ok) {
      this.stats.recalculateAll(this.state);
      this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    }
    return res;
  }

  /** 镶嵌宝石 */
  socketGem(itemId, gemId, hole = null) {
    const res = this.forge.socketGem(this.state, itemId, gemId, hole);
    if (res.ok) {
      this.stats.recalculateAll(this.state);
      this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    }
    return res;
  }

  unsocketGem(itemId, hole) {
    const res = this.forge.unsocketGem(this.state, itemId, hole);
    if (res.ok) {
      this.stats.recalculateAll(this.state);
      this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    }
    return res;
  }

  /** 两件同部位装备融合 */
  fuseItems(baseItemId, feedItemId, pickedAffixIndexes = []) {
    const res = this.forge.fuseItems(this.state, baseItemId, feedItemId, pickedAffixIndexes);
    if (res.ok) {
      this.stats.recalculateAll(this.state);
      this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    }
    return res;
  }

  /** 增加宝石库存（掉落 / 商店用） */
  addGem(gemId, amount = 1) {
    if (!GEMS[gemId]) return 0;
    const n = Math.max(0, Math.floor(amount));
    this.state.gems[gemId] = (this.state.gems[gemId] || 0) + n;
    this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    return n;
  }

  sellMaterial(materialId, qty = 1) {
    const res = this.shop.sellMaterial(this.state, materialId, qty);
    if (res.ok) this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    return res;
  }

  exchangeShop(exchangeId, times = 1) {
    const res = this.shop.executeExchange(this.state, exchangeId, times);
    if (res.ok) {
      this.stats.recalculateAll(this.state);
      this.bus.emit(Events.STATS_RECALCULATED, { summary: this.stats.partySummary });
      this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    }
    return res;
  }

  buyShopGood(goodId) {
    const res = this.shop.buyGoldGood(this.state, goodId);
    if (res.ok) {
      this.stats.recalculateAll(this.state);
      this.bus.emit(Events.STATS_RECALCULATED, { summary: this.stats.partySummary });
      this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    }
    return res;
  }

  salvageItem(itemId) {
    const gold = this.loot.salvageFromInventory(this.state, itemId);
    if (gold > 0) this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    return gold;
  }

  salvageAllInferior() {
    const res = this.loot.salvageAllInferior(this.state);
    if (res.count > 0) this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    return res;
  }

  // ==================== 装备仓库（容量 / 整理 / 扩容 / 溢出待处理） ====================

  getWarehouseInfo() {
    const cap = Math.max(120, Number(this.state.warehouseCap) || 120);
    const used = this.state.inventory.length;
    const overflow = (this.state.overflow || []).length;
    return {
      used,
      cap,
      overflow,
      full: used >= cap,
      nextCost: Math.round(3000 * Math.pow(2, Math.max(0, cap - 120) / 30)),
      maxCap: 240,
    };
  }

  expandWarehouse() {
    const info = this.getWarehouseInfo();
    if (info.cap >= info.maxCap) return { ok: false, reason: '仓库已达上限（240 格）' };
    if (this.state.currencies.gold < info.nextCost) {
      return { ok: false, reason: '金币不足', cost: info.nextCost };
    }
    this.state.currencies.gold -= info.nextCost;
    this.state.warehouseCap = info.cap + 30;
    this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    return { ok: true, cap: this.state.warehouseCap, cost: info.nextCost };
  }

  sortInventory() {
    const order = { common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4 };
    this.state.inventory.sort((a, b) => {
      const ra = order[a.rarity] ?? 0;
      const rb = order[b.rarity] ?? 0;
      if (rb !== ra) return rb - ra;
      return (b.score || 0) - (a.score || 0);
    });
    this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    return { ok: true, count: this.state.inventory.length };
  }

  salvageOverflowItem(itemId) {
    const list = this.state.overflow || [];
    const idx = list.findIndex((it) => it.id === itemId);
    if (idx < 0) return { ok: false, reason: '待处理仓库中没有该装备' };
    if (list[idx].locked) return { ok: false, reason: '该装备已锁定，请先解锁' };
    const [item] = list.splice(idx, 1);
    const gold = this.loot._grantSalvageGold(this.state, item);
    this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    return { ok: true, gold, item };
  }

  claimOverflowItem(itemId) {
    const info = this.getWarehouseInfo();
    if (info.used >= info.cap) return { ok: false, reason: '仓库已满，请先分解或扩容' };
    const list = this.state.overflow || [];
    const idx = list.findIndex((it) => it.id === itemId);
    if (idx < 0) return { ok: false, reason: '待处理仓库中没有该装备' };
    const [item] = list.splice(idx, 1);
    this.state.inventory.push(item);
    this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    return { ok: true, item };
  }

  salvageAllOverflow() {
    const list = this.state.overflow || [];
    const targets = list.filter((it) => !it.locked);
    if (targets.length === 0) return { ok: false, reason: '没有可分解的待处理装备' };
    let gold = 0;
    for (const item of targets) gold += this.loot._grantSalvageGold(this.state, item, true);
    this.state.overflow = list.filter((it) => it.locked);
    this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    return { ok: true, count: targets.length, gold };
  }

  toggleItemLock(itemId) {
    const all = [
      ...this.state.inventory,
      ...(this.state.overflow || []),
      ...this.state.roster.flatMap((h) => Object.values(h.equipment || {}).filter(Boolean)),
    ];
    const item = all.find((it) => it.id === itemId);
    if (!item) return { ok: false, reason: '找不到该装备' };
    item.locked = !item.locked;
    this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    return { ok: true, locked: Boolean(item.locked), item };
  }

  salvageItems(itemIds) {
    let count = 0;
    let gold = 0;
    const ids = new Set(itemIds);
    const keep = [];
    for (const it of this.state.inventory) {
      if (ids.has(it.id) && !it.locked) {
        gold += this.loot._grantSalvageGold(this.state, it, true);
        count++;
      } else {
        keep.push(it);
      }
    }
    this.state.inventory = keep;
    if (count > 0) this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    return { ok: count > 0, count, gold, reason: count === 0 ? '没有可分解的未锁定装备' : undefined };
  }

  salvageByRarity(rarityId) {
    const targets = this.state.inventory.filter((it) => it.rarity === rarityId && !it.locked);
    if (targets.length === 0) return { ok: false, count: 0, gold: 0, reason: '该品质没有可分解的未锁定装备' };
    return this.salvageItems(targets.map((it) => it.id));
  }

  claimAllOverflow() {
    const info = this.getWarehouseInfo();
    const space = info.cap - info.used;
    if (space <= 0) return { ok: false, reason: '仓库已满，请先分解或扩容', claimed: 0 };
    const list = this.state.overflow || [];
    const take = list.splice(0, Math.min(space, list.length));
    this.state.inventory.push(...take);
    if (take.length > 0) this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    return { ok: take.length > 0, claimed: take.length, remaining: list.length };
  }

  // The mobile campaign selects a node without starting an encounter.
  selectNode(stage) {
    if (!this.combat.campaign || this.state.tower?.active || !Number.isInteger(stage)
        || stage < 1 || stage > this.state.stage.maxUnlocked) return false;
    this.progression.setStage(this.state, stage);
    this.combat.resetEncounter(this.state);
    this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    return true;
  }

  challengeNode(stage = this.state.stage.current) {
    if (!this.combat.campaign || this.combat.campaign.phase === 'battle' ||
        this.state.tower?.active || !this.party.getActiveMembers(this.state).length ||
        !Number.isInteger(stage) || stage < 1 || stage > this.state.stage.maxUnlocked) return false;
    this.progression.setStage(this.state, stage);
    this.combat.resetMeters();
    this.combat.resetEncounter(this.state, false, true, true);
    this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    return true;
  }

  challengeBossNow() {
    if (this.combat.campaign) return this.challengeNode(Math.ceil(this.state.stage.current / 4) * 4);
    const curCfg = getStageConfig(this.state.stage.current);
    const chapterMajorStage = curCfg.chapter * 4;
    // 若当前章节的大关 (X-4) 已解锁，直接切入 X-4 开打；否则原地强制试炼当前章大关精英小队
    if (chapterMajorStage <= this.state.stage.maxUnlocked) {
      this.state.stage.current = chapterMajorStage;
      this.state.stage.stageWaves = 0;
    }
    this.state.stage.bossRetryCooldown = 0;
    this.state.stage.bossPending = false;
    this.combat.resetEncounter(this.state, true, false);
    this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
  }

  setStage(stageNumber) {
    if (this.combat.campaign) return this.selectNode(stageNumber);
    const s = this.progression.setStage(this.state, stageNumber);
    this.combat.resetEncounter(this.state, false, false);
    this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    return s;
  }

  /** 手动挑战当前已解锁但尚未通关的最高节点（自动推关只刷已通关卡） */
  challengeFrontier() {
    if (this.combat.campaign) return this.challengeNode(this.state.stage.maxUnlocked);
    const frontier = this.state.stage.maxUnlocked;
    this.progression.setStage(this.state, frontier);
    this.state.stage.bossRetryCooldown = 0;
    this.combat.resetEncounter(this.state, false, false);
    this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    return frontier;
  }

  /** 一键扫荡（仅限已通关节点） */
  sweepStage(stage) {
    if (this.combat.campaign && (this.state.tower?.active || this.combat.campaign.phase !== 'map'))
      return { ok:false, reason:'请先返回选关页' };
    const res = this.sweep.sweep(this.state, stage ?? this.state.stage.current);
    if (res.ok) {
      this.stats.recalculateAll(this.state);
      this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    }
    return res;
  }

  /** 英雄招募（抽卡，10 碎片 / 抽） */
  gachaPull() {
    const res = this.gacha.pull(this.state);
    if (res.ok) {
      this.stats.recalculateAll(this.state);
      this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    }
    return res;
  }

  addShards(amount) {
    const n = this.gacha.addShards(this.state, amount);
    if (n > 0) this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    return n;
  }

  /** 战斗中使用局外消耗品 */
  useConsumable(type) {
    const res = this.consumables.use(this.state, type);
    if (res.ok) {
      this.stats.recalculateAll(this.state);
      this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    }
    return res;
  }

  /** 玩法解锁状态（UI 用） */
  getUnlocks() {
    return UNLOCK_LIST.map((u) => getUnlockInfo(this.state, u.id));
  }

  // ==================== 试炼塔 ====================

  enterTower() {
    if (this.combat.campaign?.phase === 'battle') return { ok:false, reason:'请先结束主线挑战' };
    const res = this.tower.enter(this.state);
    if (res.ok) {
      this.stats.recalculateAll(this.state);
      this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    }
    return res;
  }

  exitTower() {
    const res = this.tower.exit(this.state);
    if (res.ok) {
      this.stats.recalculateAll(this.state);
      this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    }
    return res;
  }

  chooseTowerRelic(relicId) {
    const res = this.tower.chooseRelic(this.state, relicId);
    if (res.ok) {
      this.stats.recalculateAll(this.state);
      this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    }
    return res;
  }

  /** 异界迷宫：点选并踏入棋盘可达格子（战斗/精英/首领/温泉/复活圣坛/灵魂马车） */
  selectTowerNode(nodeId) {
    const res = this.tower.selectNode(this.state, nodeId);
    if (res.ok) {
      this.stats.recalculateAll(this.state);
      this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    }
    return res;
  }

  /** 异界迷宫：灵魂马车三选一招募临时佣兵（-1 跳过） */
  chooseTowerWagon(choiceIndex) {
    const res = this.tower.chooseWagonHero(this.state, choiceIndex);
    if (res.ok) {
      this.stats.recalculateAll(this.state);
      this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    }
    return res;
  }

  /** 异界迷宫：击败本层首领后进入下一层 */
  advanceTowerFloor() {
    const res = this.tower.advanceFloor(this.state);
    if (res.ok) {
      this.stats.recalculateAll(this.state);
      this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    }
    return res;
  }

  getTowerInfo() {
    return this.tower.describe(this.state);
  }

  setOption(key, value) {
    if (key in this.state.options) {
      this.state.options[key] = Boolean(value);
      if (key === 'autoBattle' && this.state.options.autoBattle) {
        this.combat.awaitingPlayerAction = false;
      }
      this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    }
  }

  /** 切换三档战斗控制模式：auto (全自动) / semi (半自动·技能手操) / manual (全手动) */
  setBattleMode(mode) {
    this.combat.turnStepTimer = 0;
    if (mode === 'auto') {
      this.state.options.autoBattle = true;
      this.state.options.semiAuto = false;
      this.combat.awaitingPlayerAction = false;
    } else if (mode === 'semi') {
      this.state.options.autoBattle = false;
      this.state.options.semiAuto = true;
      if (this.combat.activeTurnActor?.side === 'hero') {
        this.combat.awaitingPlayerAction = this.combat._shouldPauseForPlayer(
          this.state,
          this.combat.activeTurnActor.id
        );
      }
    } else if (mode === 'manual') {
      this.state.options.autoBattle = false;
      this.state.options.semiAuto = false;
    }
    this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
  }

  /** 回合制手动操作：执行当前行动英雄的技能 / 普攻 / 防御 / 蓄力 / 使用道具 / 单回合托管 */
  performPlayerAction(skillId = null, targetEnemyUid = null, allyId = null) {
    const res = this.combat.performPlayerAction(this.state, skillId, targetEnemyUid, allyId);
    if (res.ok) {
      this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    }
    return res;
  }

  /** 4×5 轻战棋：手动回合行动前免费移动 1 格（不结束行动） */
  moveActiveHero(row, col) {
    const res = this.combat.performPlayerMove(this.state, row, col);
    this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    return res;
  }

  /** 4×5 轻战棋：撤回本回合尚未出招前的移动 */
  undoMoveActiveHero() {
    const res = this.combat.performPlayerUndoMove(this.state);
    if (res.ok) this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    return res;
  }

  /** 4×5 轻战棋：技能瞄准预览（范围格、影响目标、位移落点、碰撞） */
  getSkillPreview(skillId, targetEnemyUid = null, allyId = null) {
    return this.combat.getSkillGridPreview(this.state, skillId, targetEnemyUid, allyId);
  }

  /** 回合制手动操作：锁定敌方单体目标 */
  selectTargetEnemy(enemyUid) {
    const uid = this.combat.selectTargetEnemy(enemyUid);
    this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    return uid;
  }

  resetCombatMeters() {
    this.combat.resetMeters();
    this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
  }

  // ==================== V10.0 预留：独立战斗生命周期接口 ====================

  startBattle(opts = {}) {
    const ctx = this.combat.startBattle(this.state, opts);
    this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    return { ...ctx };
  }

  finishBattle(outcome = 'victory', details = {}) {
    const res = this.combat.finishBattle(this.state, outcome, details);
    this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    return res;
  }

  getBattleResult() {
    return this.combat.getBattleResult();
  }

  calculateBattleRewards(context = null) {
    return this.combat.calculateBattleRewards(this.state, context || this.combat.battleContext);
  }

  claimBattleRewards(rewardBundle = null) {
    return this.combat.claimBattleRewards(this.state, rewardBundle);
  }

  simulateOffline(seconds) {
    const report = this.offline.applyOfflineProgress(this.state, seconds);
    this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    return report;
  }

  save() {
    if (!this.enablePersistence) return null;
    const saved = this.saveManager.save(this.state);
    this.bus.emit(Events.SAVE_WRITTEN, { savedAt: saved.savedAt });
    return saved;
  }

  exportSave() {
    return this.saveManager.exportString(this.state);
  }

  importSave(encoded) {
    const parsed = this.saveManager.importString(encoded);
    this.state = this._mergeWithDefaults(parsed.data);
    if (this.state.roster.length === 0) {
      this.party.initDefaultParty(this.state);
    } else {
      for (const h of this.state.roster) {
        this.party.pruneOrphanRanks(h);
        this.party._sanitizeAndAutoFillEquippedSkills(h);
      }
    }
    this.stats.recalculateAll(this.state);
    this.combat.resetMeters();
    this._restoreEncounter();
    this.save();
    this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
    return true;
  }

  resetSave() {
    this.saveManager.clear();
    this.combat.towerStage = null;
    this.state = createInitialState();
    this.party.initDefaultParty(this.state);
    this.stats.recalculateAll(this.state);
    this.combat.resetMeters();
    this.combat.resetEncounter(this.state, false);
    this.bus.emit(Events.STATE_CHANGED, this.getSnapshot());
  }

  /**
   * 完整只读视图快照
   */
  getSnapshot() {
    if (Object.keys(this.stats.heroStatsMap).length === 0 && this.state.roster.length > 0) {
      this.stats.recalculateAll(this.state);
    }
    const zone = getZoneForStage(this.state.stage.current);
    const stageConfig = getStageConfig(this.state.stage.current);
    const activeSlots = FORMATION_SLOTS.map((formation) => {
      const heroId = this.state.party.slots[formation.index];
      const hero = this.party.getHeroById(this.state, heroId);
      if (!hero) {
        return { formation, hero: null, stats: null, activeSkills: [], cooldowns: {}, meter: null };
      }
      const rt = this.combat.heroRuntime[hero.id] || {
        skillCooldowns: {},
        shield: 0,
        tauntTimer: 0,
        defendTimer: 0,
        focusStacks: 0,
        actionGauge: 0,
        ep: 0,
        resource: 0,
        buffs: [],
        hots: [],
        counterState: null,
        deathPreventionTimer: 0,
      };
      const ch = CHARACTERS[hero.characterId || hero.classId];
      const resCfg =
        hero.characterId === 'shield_knight'
          ? knightPathResource(hero)
          : hero.characterId === 'shadow_assassin'
            ? assassinPathResource(hero)
            : currentPath(hero)?.resource || ch?.resourceConfig || null;
      const meter = this.combat.heroMeters[hero.id] || { damage: 0, healing: 0, taken: 0 };
      const unitStatuses = this.combat.statusSystem.getUnitStatusSnapshots(hero.id);
      const statusMods = this.combat.statusSystem.getEffectiveModifiers(hero.id);
      const heroPos = getHeroPosition(this.combat, { hero, slotIndex: formation.index });
      const stealthed = isHeroStealthed(this.combat, { hero, slotIndex: formation.index });
      return {
        formation,
        hero,
        character: ch || null,
        stats: this.stats.getHeroStats(hero.id),
        breakdown: this.stats.getHeroBreakdown(hero.id),
        activeSkills: this.stats.getEquippedActiveSkills(hero),
        ultimateSkill: this.stats.getEquippedUltimateSkill(hero),
        corePassive: this.stats.getCorePassiveSkill(hero),
        passiveSkills: this.stats.getEquippedPassiveSkills(hero),
        cooldowns: { ...rt.skillCooldowns },
        shield: rt.shield || 0,
        tauntTimer: rt.tauntTimer || 0,
        defendTimer: rt.defendTimer || 0,
        focusStacks: rt.focusStacks || 0,
        stealthed,
        cloneRespawnTurns: rt.cloneRespawnTurns || 0,
        instinctTurns: rt.instinctTurns || 0,
        actionGauge: rt.actionGauge || 0,
        light: rt.light || 0,
        ep: rt.ep || 0,
        epMax: 100,
        resource: fieldResource(this.combat,rt),
        resourceMax: resCfg?.max || 0,
        resourceName: resCfg?.name || '',
        resourceColor: resCfg?.color || '#38bdf8',
        statuses: unitStatuses,
        statusMods,
        buffs: unitStatuses.filter((s) => s.category === 'buff'),
        hots: unitStatuses.filter((s) => s.category === 'hot'),
        counterCharges: rt.counterState?.charges || 0,
        deathPreventionTimer: rt.deathPreventionTimer || 0,
        gridRow: heroPos.row,
        gridCol: heroPos.col,
        facing: heroPos.facing,
        moveUsed: Boolean(rt.moveUsed),
        skillStates: this.combat.getHeroSkillAvailabilityMap(this.state, hero.id),
        meter: { ...meter },
      };
    });

    const activeMembersForGrid = this.party.getActiveMembers(this.state);
    const activeHeroId = this.combat.activeTurnActor?.side === 'hero' ? this.combat.activeTurnActor.id : null;
    const manualPaused = Boolean(this.combat.awaitingPlayerAction && this.state.options.autoBattle === false);
    const activeHeroRt = activeHeroId ? this.combat.heroRuntime?.[activeHeroId] : null;
    const activeHeroMoveUsed = activeHeroId ? Boolean(activeHeroRt?.moveUsed) : true;
    const canMove = Boolean(manualPaused && activeHeroId && !activeHeroMoveUsed && !activeHeroRt?.field?.immobile);
    const canUndoMove = Boolean(manualPaused && activeHeroId && activeHeroMoveUsed && activeHeroRt?.moveFrom);
    const moveFrom = canUndoMove ? { ...activeHeroRt.moveFrom } : null;
    const movableCells = canMove
      ? getMovableCells(this.combat, activeMembersForGrid, 'hero', activeHeroId)
      : [];
    cleanupAssassinFieldEffects(this.combat, activeMembersForGrid);
    const gridUnits = collectUnits(this.combat, activeMembersForGrid).map((u) => ({
      side: u.side,
      id: u.id,
      row: u.row,
      col: u.col,
      facing: u.facing,
    }));
    const gridShadows = (this.combat.shadowUnits || []).map((s) => ({
      uid: s.uid,
      kind: s.kind,
      name: s.name,
      ownerId: s.ownerId,
      row: s.row,
      col: s.col,
      hp: s.hp,
      maxHp: s.maxHp,
      targetable: Boolean(s.targetable),
      remainingTurns: Number.isFinite(s.remainingTurns) ? s.remainingTurns : null,
      ratio: s.ratio,
    }));
    const smokeZones = (this.combat.smokeZones || []).map((z) => ({
      id: z.id,
      ownerId: z.ownerId,
      centerRow: z.centerRow,
      centerCol: z.centerCol,
      cells: z.cells,
      remainingTurns: z.remainingTurns,
    }));
    const gridState = {
      rows: GRID_ROWS,
      cols: GRID_COLS,
      enemyRows: [...ENEMY_START_ROWS],
      neutralRows: [...NEUTRAL_ROWS],
      allyRows: [...ALLY_START_ROWS],
      units: gridUnits,
      shadows: gridShadows,
      smokeZones,
      terrain:(this.combat.terrain||[]).map(({kind,row,col,turns})=>({kind,row,col,turns})),
      followUp:activeHeroRt?.field?.followUp,
      movableCells,
      events: Array.isArray(this.combat.gridEvents) ? this.combat.gridEvents.slice(-12) : [],
      revision: this.combat.gridRevision || 0,
    };

    return {
      state: this.state,
      campaign: this.combat.campaign,
      zone,
      stageConfig,
      activeSlots,
      bench: this.party.getBenchMembers(this.state),
      characterCatalog: this.party.getCharacterCatalog(this.state),
      heroStatsMap: this.stats.heroStatsMap,
      heroBreakdownMap: this.stats.heroBreakdownMap,
      partySummary: this.stats.partySummary,
      enemies: this.combat.enemies.map((e) => {
        e.stealthed = isEnemyStealthed(this.combat,e);
        e.nextIntent = this.combat.predictEnemyIntent(e);
        e.statuses = [...statusChips(e),...this.combat.statusSystem.getUnitStatusSnapshots(e.uid)];
        return e;
      }),
      battleContext: this.combat.battleContext ? { ...this.combat.battleContext } : null,
      enemySquadInfo: this.combat.enemySquadInfo,
      isBossEncounter: this.combat.isBossEncounter,
      bossTimer: this.combat.bossTimer,
      turnState: {
        round: this.combat.round,
        turnCount: this.combat.turnCount,
        bossMaxRounds: this.combat.bossMaxRounds,
        bossRoundsLeft: this.combat.isBossEncounter
          ? Math.max(0, this.combat.bossMaxRounds - this.combat.round + 1)
          : 0,
        awaitingPlayerAction: this.combat.awaitingPlayerAction,
        activeTurnActor: this.combat.activeTurnActor,
        selectedTargetEnemyUid: this.combat.selectedTargetEnemyUid,
        lastActionSummary: this.combat.lastActionSummary,
        battleMode: this.state.options.autoBattle ? 'auto' : this.state.options.semiAuto ? 'semi' : 'manual',
        turnOrder: this.combat.getTurnOrderPreview(this.state, 8),
      },
      timeScale: this.battleSpeed || 1,
      grid: gridState,
      tactical: {
        turnPhase: canMove ? 'move' : manualPaused || this.combat.awaitingPlayerAction ? 'action' : 'idle',
        activeHeroId,
        moveUsed: activeHeroMoveUsed,
        canUndoMove,
        moveFrom,
        movableCells,
        canMove,
      },
      unlocks: this.getUnlocks(),
      sweepCooldown: this.sweep.getCooldownLeft(this.state),
      sweepCount: this.state.sweep?.count || 0,
      towerInfo: this.tower.describe(this.state),
    };
  }

  _mergeWithDefaults(loaded) {
    migrateFieldRoster(loaded);
    const base = createInitialState();
    const mergedLife = {};
    for (const [id, defVal] of Object.entries(base.life)) {
      mergedLife[id] = { ...defVal, ...(loaded.life?.[id] || {}) };
    }
    const merged = {
      ...base,
      ...loaded,
      meta: { ...base.meta, ...(loaded.meta || {}) },
      party: {
        slots:
          Array.isArray(loaded.party?.slots) && loaded.party.slots.length === GRID_SIZE
            ? [...loaded.party.slots]
            : [...base.party.slots],
      },
      roster: Array.isArray(loaded.roster)
        ? loaded.roster.map((h) => {
            const charId = isValidCharacterId(h.characterId)
              ? h.characterId
              : isValidCharacterId(h.classId)
                ? h.classId
                : 'shield_knight';
            const clean = {
              ...h,
              characterId: charId,
              classId: charId,
              statAlloc: migrateStatAlloc(h.statAlloc),
              skillLevels: { ...(h.skillLevels || {}) },
              talentRanks: { ...(h.talentRanks || {}) },
              equippedActiveIds: Array.isArray(h.equippedActiveIds) ? [...h.equippedActiveIds] : [],
              equippedUltimateId: h.equippedUltimateId || null,
              equippedPassiveIds: [],
            };
            delete clean.jobId;
            delete clean.skillRanks;
            return clean;
          })
        : [],
      currencies: { ...base.currencies, ...(loaded.currencies || {}) },
      materials: { ...base.materials, ...(loaded.materials || {}) },
      gems: { ...base.gems, ...(loaded.gems || {}) },
      consumables: { ...base.consumables, ...(loaded.consumables || {}) },
      sweep: { ...base.sweep, ...(loaded.sweep || {}) },
      tower: {
        ...base.tower,
        ...(loaded.tower || {}),
        relics: Array.isArray(loaded.tower?.relics) ? [...loaded.tower.relics] : [],
        artifacts: Array.isArray(loaded.tower?.artifacts) ? [...loaded.tower.artifacts] : [],
        pendingRelics: Array.isArray(loaded.tower?.pendingRelics) ? [...loaded.tower.pendingRelics] : null,
        pendingWagon: Array.isArray(loaded.tower?.pendingWagon) ? [...loaded.tower.pendingWagon] : null,
        board: Array.isArray(loaded.tower?.board) ? loaded.tower.board : null,
        savedSlots: Array.isArray(loaded.tower?.savedSlots) ? [...loaded.tower.savedSlots] : null,
        mercenaryIds: Array.isArray(loaded.tower?.mercenaryIds) ? [...loaded.tower.mercenaryIds] : [],
      },
      life: mergedLife,
      lifeTracker: { ...base.lifeTracker, ...(loaded.lifeTracker || {}) },
      stage: { ...base.stage, ...(loaded.stage || {}) },
      // 只保留当前版本存在的自动化选项，旧档已废弃的键（如 autoTrain）直接丢弃
      options: Object.fromEntries(
        Object.keys(base.options).map((k) => [k, loaded.options?.[k] ?? base.options[k]])
      ),
      counters: { ...base.counters, ...(loaded.counters || {}) },
      statsTracker: { ...base.statsTracker, ...(loaded.statsTracker || {}) },
      inventory: Array.isArray(loaded.inventory) ? loaded.inventory : [],
      overflow: Array.isArray(loaded.overflow) ? loaded.overflow : [],
      warehouseCap: Math.max(120, Number(loaded.warehouseCap) || 120),
    };
    // 「全队金币训练」与「八格建筑」已移除：旧档残留字段直接丢弃
    delete merged.training;
    delete merged.rooms;
    delete merged.farmGrid;
    delete merged.riverId;
    delete merged.specialMaterials;
    return merged;
  }
}
