import * as field from './FieldCombat.js';
import { routeCore } from '../data/routes.js';
import { guardAttackPosition, centerCharge, startKnights, tickKnight, flushKnightPostCast, blockHit, recordShield, tickShields, absorbLight, redirectKnight } from './KnightCombat.js';
import {
  startAssassins,
  tickAssassin,
  flushAssassinPostCast,
  onAssassinDealDamage,
  onAssassinDamageTaken,
  onAssassinTurnEnd,
  onAssassinOwnerDied,
  clearAllAssassinFieldEffects,
  isHeroStealthed,
  damageShadowClone,
  getAssassinStatModifiers,
} from './AssassinCombat.js';
import { Events } from '../core/EventBus.js';
import { clamp } from '../core/NumberUtils.js';
import { CHARACTERS } from '../data/characters.js';
import { CLASSES, FORMATION_SLOTS } from '../data/classes.js';
import { resolveElementReaction } from '../data/elements.js';
import { ENEMY_CLASSES, getEnemyClassSkills } from '../data/enemyClasses.js';
import {
  applyEnemySquadBuffs,
  BALANCE_CONSTANTS,
  calcBaseSkillCooldownTurns,
  calcBossRoundLimit,
  calcDamage,
  calcEffectiveCooldownTurns,
  calcHeal,
  DAMAGE_SCALE,
  enemyUnitBaseStats,
  EP_CONSTANTS,
  secToTurns,
} from '../data/formulas.js';
import { getStageConfig } from '../data/monsters.js';
import { GEMS } from '../data/items.js';
import { TOWER_CURSE_PER_STACK } from '../data/relics.js';
import { CONTROL_CONFIG } from '../data/statusEffects.js';
import {
  BATTLE_GUARDRAILS,
  computeEnemyDebuffModifiers,
  computeHeroRuntimeModifiers,
  consumeEp,
  consumeResource,
  dispatchHeroPassive,
  executeSkillEffects,
  gainEp,
  getHeroPassiveMeta,
  getResource,
  resetEp,
  resetResource,
} from './BattleEffects.js';
import { canHeroCastSkill, selectHeroAutoAction } from './BattleAI.js';
import { StatusSystem } from './StatusSystem.js';
import {
  ALLY_FACING,
  ALLY_START_ROWS,
  COLLISION_DAMAGE_RATIO,
  COLLISION_STATUS_DURATION,
  COLLISION_STATUS_ID,
  ENEMY_FACING,
  ENEMY_START_ROWS,
  GRID_COLS,
  GRID_ROWS,
  NEUTRAL_ROWS,
  backRowOf,
  cellKey,
  checkHeroSkillRange, fieldPreview,
  collectUnits,
  describeSkillGridMeta,
  findUnit,
  frontRowOf,
  getEnemyPosition,
  getGridEffectsForSkill,
  getGridShapeSpec,
  getHeroPosition,
  getMovableCells,
  inBounds,
  manhattan,
  moveUnit,
  pickAllyInitialCell,
  pickEnemyInitialCell,
  previewDisplacement,
  resolveDisplacement,
  resolveEnemyGridTargets,
  resolveHeroGridTargets,
  isEnemyStealthed, isCellInSmoke,
  shapeCells,
  unitAtCell,
} from './BattleGrid.js';

/**
 * ============================================================================
 * 九宫格行动条回合制战斗系统 + 智能自动托管 AI (v6.0)
 * ----------------------------------------------------------------------------
 * 核心机制：
 * 1. 行动条回合制 (CTB)：所有存活英雄与敌方按行动速度 (atkSpeed) 推进 0~100 行动条，
 *    每次由率先抵达 100 的单个单位出手，并重置行动条；
 * 2. 回合制冷却 + 冷却缩减 (CDR 最高 60%)：技能冷却以「角色自身回合数」结算，
 *    每次轮到该角色行动时所有技能冷却 -1 回合；
 * 3. 自动托管 (options.autoBattle = true)：智能优先级 AI 根据战局自动排布技能释放顺序
 *    （紧急急救 > 坦克嘲讽/开盾 > 破甲/禁疗/减攻/挂DoT > 残血斩杀/群攻/切后排 > 普攻）；
 * 4. 手动控制 (options.autoBattle = false)：轮到我方英雄行动时暂停等待玩家点选技能或普攻。
 * ============================================================================
 */
export class CombatSystem {
  constructor(bus, rng, partySystem, statSystem, progressionSystem, lootSystem, forgeSystem = null) {
    this.bus = bus;
    this.rng = rng;
    this.party = partySystem;
    this.statSystem = statSystem;
    this.progression = progressionSystem;
    this.loot = lootSystem;
    this.forge = forgeSystem;

    this.enemies = [];
    this.enemySquadInfo = null;
    this.isBossEncounter = false;
    this.respawnTimer = 0;

    // 回合制核心状态
    this.round = 1;
    this.turnCount = 0;
    this._roundClock = 0;
    this.bossMaxRounds = 0;
    this.bossTimer = 0; // 兼容字段：大关剩余回合数
    this.turnStepTimer = 0;
    this.awaitingPlayerAction = false;
    this.activeTurnActor = null; // { side: 'hero'|'enemy', id: string, name: string }
    this._activeActorTurnStarted = false;
    this.selectedTargetEnemyUid = null;
    this.lastActionSummary = '';
    this._turnActions = [];

    /** 试炼塔 / 异界迷宫：非空时所有刷怪/结算走迷宫逻辑 */
    this.towerStage = null;
    this.tower = null;
    this.towerWaitingMap = false;
    this.towerEnemyMul = 1.0;
    this.consumables = null;

    this.heroRuntime = {};
    this.heroMeters = {};
    this.revivedOnce = {};
    this.deathPreventedOnce = {};
    this._lastBattleStage = null;
    this._enemyUid = 0;

    // V8.0 通用异常状态引擎（我方与敌方共用同一状态生命周期）
    this.statusSystem = new StatusSystem(bus, rng);

    // V10.0 预留：显式战斗运行时上下文（不影响当前版本开局自动战斗与自动推关）
    this._battleSeq = 0;
    this.battleContext = this._createBattleContext({
      mode: 'adventure',
      stageId: 1,
      waveIndex: 0,
    });
    this._lastBattleResult = null;
  }

  _createBattleContext({ mode = 'adventure', stageId = 1, waveIndex = 0, participants = [] } = {}) {
    return {
      battleId: `battle_${++this._battleSeq}`,
      mode,
      stageId: String(stageId),
      waveIndex,
      participants,
      runtime: {
        startedAtTurn: 0,
        rounds: 1,
        status: 'active',
      },
      result: null,
    };
  }

  /**
   * V10.0 预留接口：启动独立战斗上下文（当前版本复用 resetEncounter）
   */
  startBattle(state, { mode = 'adventure', stageId = null, forceEliteSquad = false, healParty = true } = {}) {
    const resolvedStage = stageId ?? (this.towerStage || state.stage.current);
    const activeMembers = this.party.getActiveMembers(state);
    this.battleContext = this._createBattleContext({
      mode: this.towerStage ? 'tower' : mode,
      stageId: resolvedStage,
      waveIndex: state.stage?.stageWaves || 0,
      participants: activeMembers.map((m) => m.hero.id),
    });
    this._lastBattleResult = null;
    this.resetEncounter(state, forceEliteSquad, healParty);
    return this.battleContext;
  }

  /**
   * V10.0 预留接口：结束当前战斗上下文并记录结算结果
   */
  finishBattle(state, outcome = 'victory', details = {}) {
    clearAllAssassinFieldEffects(this);
    field.clear(this);
    const result = {
      battleId: this.battleContext?.battleId || null,
      mode: this.battleContext?.mode || (this.towerStage ? 'tower' : 'adventure'),
      stageId: this.battleContext?.stageId || String(state.stage?.current || 1),
      waveIndex: this.battleContext?.waveIndex || 0,
      outcome, // 'victory' | 'defeat' | 'timeout' | 'aborted'
      rounds: this.round,
      turns: this.turnCount,
      details,
    };
    if (this.battleContext) {
      this.battleContext.runtime.status = 'finished';
      this.battleContext.runtime.rounds = this.round;
      this.battleContext.result = result;
    }
    this._lastBattleResult = result;
    return result;
  }

  getBattleResult() {
    return this._lastBattleResult || this.battleContext?.result || null;
  }

  /**
   * V10.0 预留接口：计算独立战斗奖励预览（当前版本仅提供只读估算，不替代主线实时掉落）
   */
  calculateBattleRewards(state, context = this.battleContext) {
    const stageNum = Number(context?.stageId || state.stage?.current || 1);
    const stageCfg = getStageConfig(stageNum);
    return {
      battleId: context?.battleId || null,
      stageId: String(stageNum),
      gold: 0,
      exp: 0,
      items: [],
      profile: stageCfg.rewardProfile,
      reservedForV10: true,
    };
  }

  /**
   * V10.0 预留接口：领取独立战斗奖励（当前版本主线奖励已在击杀/清波时实时入账）
   */
  claimBattleRewards(state, rewardBundle = null) {
    return {
      ok: true,
      claimed: false,
      reason: 'realtime_rewards_active_in_v8',
      rewardBundle,
    };
  }

  setConsumables(consumables) {
    this.consumables = consumables;
  }

  _ensureRuntime(heroId) {
    if (!this.heroRuntime[heroId]) {
      this.heroRuntime[heroId] = {
        heroId,
        actionGauge: 0,
        skillCooldowns: {},
        shield: 0,
        shieldTimer: 0,
        tauntTimer: 0,
        defendTimer: 0,
        focusStacks: 0,
        ep: EP_CONSTANTS.INITIAL,
        epTakenThisCycle: false,
        resource: 0,
        resourceGainedThisCycle: 0,
        buffs: [],
        hots: [],
        counterState: null,
        countersUsedThisCycle: 0,
        redirectFrom: null,
        deathPreventionTimer: 0,
        externalCdReduced: {},
        gridRow: null,
        gridCol: null,
        facing: ALLY_FACING,
        moveUsed: false,
      };
    }
    if (!this.heroMeters[heroId]) {
      this.heroMeters[heroId] = {
        damage: 0,
        hpDamage: 0,
        shieldDamage: 0,
        overkill: 0,
        healing: 0,
        taken: 0,
        shieldAbsorbed: 0,
        redirected: 0,
        overheal: 0,
        revives: 0,
      };
    }
    return this.heroRuntime[heroId];
  }

  resetMeters() {
    this.heroMeters = {};
  }

  /** 初始化/补齐 4×5 战斗坐标（不改变既有 9 格布阵与阵型加成） */
  _syncGrid(state, activeMembers = null) {
    const members = activeMembers || this.party.getActiveMembers(state);
    const occupied = new Set();
    // 先登记已经拥有合法坐标的单位，避免重复分配
    for (const m of members) {
      const rt = this._ensureRuntime(m.hero.id);
      if (Number.isInteger(rt.gridRow) && Number.isInteger(rt.gridCol)) {
        occupied.add(cellKey(rt.gridRow, rt.gridCol));
      }
    }
    for (const e of this.enemies || []) {
      if (Number.isInteger(e.gridRow) && Number.isInteger(e.gridCol)) {
        occupied.add(cellKey(e.gridRow, e.gridCol));
      }
    }
    for (const m of members) {
      const rt = this._ensureRuntime(m.hero.id);
      if (!Number.isInteger(rt.gridRow) || !Number.isInteger(rt.gridCol)) {
        const cell = pickAllyInitialCell(m.slotIndex ?? 4, occupied);
        rt.gridRow = cell?.row ?? 1;
        rt.gridCol = cell?.col ?? 1;
        rt.facing = ALLY_FACING;
      }
      if (rt.facing !== ALLY_FACING && rt.facing !== ENEMY_FACING) rt.facing = ALLY_FACING;
    }
    for (const e of this.enemies || []) {
      if (!Number.isInteger(e.gridRow) || !Number.isInteger(e.gridCol)) {
        const classCfg = ENEMY_CLASSES[e.classId] || ENEMY_CLASSES.bruiser;
        const cell = pickEnemyInitialCell(classCfg, e.slotIndex ?? 0, Boolean(e.isCaptain), occupied);
        e.gridRow = cell?.row ?? 1;
        e.gridCol = cell?.col ?? 4;
        e.facing = ENEMY_FACING;
      }
      if (e.facing !== ALLY_FACING && e.facing !== ENEMY_FACING) e.facing = ENEMY_FACING;
    }
    return { rows: GRID_ROWS, cols: GRID_COLS, occupied };
  }

  _recordGridEvent(event) {
    field.gridEvent(this,event);
    if (this.selectedTargetEnemyUid) this.selectTargetEnemy(this.selectedTargetEnemyUid);
    this.gridEvents = Array.isArray(this.gridEvents) ? this.gridEvents : [];
    const seq = (this.gridSeq = (this.gridSeq || 0) + 1);
    const payload = { seq, ...event };
    this.gridEvents.push(payload);
    if (this.gridEvents.length > 40) this.gridEvents.splice(0, this.gridEvents.length - 40);
    this.gridRevision = (this.gridRevision || 0) + 1;
    this.bus.emit(Events.COMBAT_GRID_MOVE, payload);
    return payload;
  }

  resetEncounter(state, forceEliteSquad = false, healParty = true, challenge = false) {
    clearAllAssassinFieldEffects(this);
    field.clear(this);
    this.enemies = [];
    this.enemySquadInfo = null;
    this.respawnTimer = 0;
    this.heroRuntime = {};
    this.revivedOnce = {};
    this.deathPreventedOnce = {};
    this.statusSystem.clearBattleStatuses('encounter_reset');
    this._lastBattleStage = state.stage.current;
    this._lastPatrolName = null;
    this.round = 1;
    this.turnCount = 0;
    this._roundClock = 0;
    this.turnStepTimer = 0;
    this.awaitingPlayerAction = false;
    this.activeTurnActor = null;
    this._activeActorTurnStarted = false;
    this.selectedTargetEnemyUid = null;
    this.lastActionSummary = '';
    this._turnActions = [];

    // 仅开局/读档/进塔时回满；手动切关不再白嫖治疗
    if (healParty) this._reviveAndHealParty(state, 1.0);
    const stageCfg = getStageConfig(state.stage.current);
    if (this.campaign && !this.towerStage) {
      state.stage.stageWaves = 0;
      state.stage.bossPending = false;
      state.stage.bossRetryCooldown = 0;
      this.isBossEncounter = false;
      this.campaign = { phase: challenge ? 'battle' : 'map', pending: [] };
      if (!challenge) return;
    }
    this.spawnWave(state, forceEliteSquad || stageCfg.isMajor);
  }

  spawnWave(state, forceEliteSquad = false) {
    const towerActive = Boolean(this.towerStage);
    const stage = this.towerStage || state.stage.current;
    const stageCfg = getStageConfig(stage);
    const isEliteSquad = Boolean(forceEliteSquad || stageCfg.isMajor || towerActive);
    this.isBossEncounter = isEliteSquad;

    let templateSquad;
    if (isEliteSquad) {
      templateSquad = towerActive ? stageCfg.baseSquad : stageCfg.eliteSquad;
    } else {
      const candidates =
        stageCfg.patrolPool.length > 1
          ? stageCfg.patrolPool.filter((p) => p.name !== this._lastPatrolName)
          : stageCfg.patrolPool;
      templateSquad = this.rng.pick(candidates);
      this._lastPatrolName = templateSquad.name;
    }

    // 双九宫格站位：按敌方职业定位分配互不冲突的 0..8 格位（前排0/1/2 · 中排3/4/5 · 后排6/7/8）
    const usedEnemyCells = new Set();
    const pickEnemyGridCell = (m, classCfg) => {
      if (typeof m.gridIndex === 'number' && m.gridIndex >= 0 && m.gridIndex <= 8 && !usedEnemyCells.has(m.gridIndex)) {
        usedEnemyCells.add(m.gridIndex);
        return m.gridIndex;
      }
      const rawSlot = m.slotIndex ?? 0;
      let prefs;
      if (classCfg.role === 'healer' || classCfg.preferBackRow) {
        prefs = [7, 6, 8, 4, 3, 5, 1, 0, 2];
      } else if (classCfg.role === 'support' || m.isCaptain) {
        prefs = [4, 7, 3, 5, 1, 6, 8, 0, 2];
      } else if (rawSlot <= 1 || classCfg.role === 'tank') {
        prefs = [0, 2, 1, 3, 5, 4, 6, 8, 7];
      } else {
        prefs = [3, 5, 4, 6, 8, 7, 1, 0, 2];
      }
      const cell = prefs.find((idx) => !usedEnemyCells.has(idx)) ?? 0;
      usedEnemyCells.add(cell);
      return cell;
    };

    const units = templateSquad.members.map((m) => {
      const rawSlot = m.slotIndex ?? 0;
      const classCfg = ENEMY_CLASSES[m.classId] || ENEMY_CLASSES.bruiser;
      const mappedSlot = pickEnemyGridCell(m, classCfg);
      const formation = FORMATION_SLOTS[mappedSlot] || FORMATION_SLOTS[0];
      const base = enemyUnitBaseStats(stage, m.classId, {
        isEliteSquad,
        isCaptain: Boolean(m.isCaptain),
        slotIndex: rawSlot,
      });

      const activeSkills = getEnemyClassSkills(m.classId).filter((sk) => sk.type === 'active');
      const skillCooldowns = {};
      for (const sk of activeSkills) {
        // 敌方大技能开局留 1 回合蓄力，避免第 1 回合瞬间集火秒人
        const baseTurns = calcBaseSkillCooldownTurns(sk);
        skillCooldowns[sk.id] = baseTurns >= 4 ? 1 : 0;
      }

      return {
        uid: `enemy_${++this._enemyUid}`,
        name: m.isCaptain ? `[队长] ${m.name}` : m.name,
        classId: classCfg.id,
        theme: m.theme,
        eliteId: m.eliteId,
        className: classCfg.name,
        role: classCfg.role,
        roleLabel: classCfg.roleLabel,
        preferBackRow: Boolean(classCfg.preferBackRow),
        isCaptain: Boolean(m.isCaptain),
        isBoss: Boolean(isEliteSquad && m.isCaptain),
        isElite: Boolean(isEliteSquad),
        effectResist: Boolean(isEliteSquad && m.isCaptain)
          ? CONTROL_CONFIG.BOSS_DEFAULT_EFFECT_RESIST
          : isEliteSquad
            ? CONTROL_CONFIG.ELITE_DEFAULT_EFFECT_RESIST
            : 0,
        controlResist: Boolean(isEliteSquad && m.isCaptain)
          ? CONTROL_CONFIG.BOSS_DEFAULT_CONTROL_RESIST
          : isEliteSquad
            ? CONTROL_CONFIG.ELITE_DEFAULT_CONTROL_RESIST
            : 0,
        controlDurationReduction: 0,
        dotDamageReduction: 0,
        debuffResist: 0,
        statusImmunities: Boolean(isEliteSquad && m.isCaptain)
          ? [...CONTROL_CONFIG.BOSS_DEFAULT_IMMUNITIES]
          : [],
        slotIndex: rawSlot,
        gridIndex: mappedSlot,
        formation,
        stage,
        alive: true,
        hp: base.maxHp,
        actionGauge: 0,
        activeSkills,
        skillCooldowns,
        dots: [],
        debuffs: [],
        shield: 0,
        defDownPct: 0,
        defDownTimer: 0,
        atkDownPct: 0,
        atkDownTimer: 0,
        healBlockTimer: 0,
        ...base,
      };
    });

    // 4×5 初始站位：敌方占 col 3..4（col 3 为前排、col 4 为后排），与我方 col 0..1 对称
    const enemyOccupied = new Set();
    templateSquad.members.forEach((raw, i) => {
      const unit = units[i];
      if (!unit) return;
      const classCfg = ENEMY_CLASSES[unit.classId] || ENEMY_CLASSES.bruiser;
      const cell = pickEnemyInitialCell(classCfg, raw?.slotIndex ?? 0, Boolean(raw?.isCaptain), enemyOccupied) || { row: 1, col: 3 };
      unit.gridRow = cell.row;
      unit.gridCol = cell.col;
      unit.facing = ENEMY_FACING;
      unit.moveUsed = false;
    });

    const { activeSynergies, activeAuras, eliteAffix } = applyEnemySquadBuffs(
      units,
      isEliteSquad,
      stageCfg.eliteAffix
    );

    // 试炼塔 / 异界迷宫：诅咒层数与节点难度倍率提升敌方生命与攻击
    if (towerActive) {
      const curseMul = (1 + TOWER_CURSE_PER_STACK * (state.tower?.curses || 0)) * (this.towerEnemyMul || 1);
      for (const u of units) {
        u.maxHp = Math.round(u.maxHp * curseMul);
        u.hp = u.maxHp;
        u.atk = Math.round(u.atk * curseMul);
      }
    }

    // 边界规则：同关卡连续波次保留存活角色的 EP 与职业资源；进入新关卡或独立迷宫战斗时重置
    const stageChanged = towerActive || this._lastBattleStage !== stage;
    this._lastBattleStage = stage;
    // 清理上一波敌方残留状态；关卡切换或独立迷宫战斗则彻底清空所有战斗状态
    for (const oldEnemy of this.enemies) {
      this.statusSystem.clearUnitStatuses(oldEnemy.uid, 'wave_cleared');
    }
    if (stageChanged) {
      this.revivedOnce = {};
      this.deathPreventedOnce = {};
      this.statusSystem.clearBattleStatuses('stage_changed');
    }

    const activeList = this.party.getActiveMembers(state);
    this.battleContext = this._createBattleContext({
      mode: towerActive ? 'tower' : 'adventure',
      stageId: stage,
      waveIndex: state.stage?.stageWaves || 0,
      participants: activeList.map((m) => m.hero.id),
    });

    // 重置新波次行动条与回合计数（保留技能冷却的连贯性：新波次开始全队冷却 -1）
    for (const m of activeList) {
      const rt = this._ensureRuntime(m.hero.id);
      rt.actionGauge = 0;
      if (m.hero.characterId==='shadow_assassin') {
        rt.breachTarget=null;
        rt.assassinHit=rt.assassinKill=rt.assassinChase=false;
      }
      rt.epTakenThisCycle = false;
      rt.resourceGainedThisCycle = 0;
      rt.countersUsedThisCycle = 0;
      rt.externalCdReduced = {};
      if (stageChanged || !m.hero.alive) {
        Object.assign(rt,{knightReady:false,knightLayers:[],aidTurns:0,absolute:0,roar:0,fortress:0,
          rescued:false,sharedBlock:false,interceptId:null,chosenId:null,oathId:null});
        resetEp(rt);
        resetResource(rt);
        rt.buffs = [];
        rt.hots = [];
        rt.counterState = null;
        rt.redirectFrom = null;
        rt.deathPreventionTimer = 0;
        this.statusSystem.clearUnitStatuses(m.hero.id, stageChanged ? 'stage_changed' : 'unit_dead');
      }
      for (const sid of Object.keys(rt.skillCooldowns)) {
        rt.skillCooldowns[sid] = Math.max(0, (rt.skillCooldowns[sid] || 0) - 1);
      }
    }

    // 我方初始站位：col 0..1（front 槽位优先 col 1 前压；中/后排 col 0..1），与敌方共享 4×5 棋盘
    const allyOccupied = new Set();
    for (const m of activeList) {
      const rt = this._ensureRuntime(m.hero.id);
      const cell = pickAllyInitialCell(m.slotIndex ?? 4, allyOccupied) || { row: 1, col: 1 };
      rt.gridRow = cell.row;
      rt.gridCol = cell.col;
      rt.facing = ALLY_FACING;
      rt.moveUsed = false;
      rt.moveFrom = null;
    }
    this.enemies = units;
    this.gridRevision = (this.gridRevision || 0) + 1;
    this.gridEvents = [];
    this._syncGrid(state, activeList);
    startKnights(this,activeList);
    startAssassins(this, state, activeList);
    field.setup(this,state,activeList,stageChanged);
    this.enemySquadInfo = {
      name: templateSquad.name,
      desc: templateSquad.desc || `${stageCfg.factionName}巡逻小队`,
      factionName: stageCfg.factionName,
      isElite: isEliteSquad,
      activeSynergies,
      activeAuras,
      eliteAffix,
    };

    this.round = 1;
    this.turnCount = 0;
    this._roundClock = 0;
    this.bossMaxRounds = isEliteSquad ? calcBossRoundLimit(stage) : 0;
    this.bossTimer = this.bossMaxRounds;
    this.turnStepTimer = 0;
    this.awaitingPlayerAction = false;
    this.activeTurnActor = null;
    this._activeActorTurnStarted = false;
    this.selectedTargetEnemyUid = null;

    this.bus.emit(Events.COMBAT_SPAWN, {
      enemies: this.enemies,
      squadInfo: this.enemySquadInfo,
      isBoss: isEliteSquad,
      stage,
    });
    return this.enemies;
  }

  /**
   * 设置手动模式下的目标敌方锁定
   */
  selectTargetEnemy(enemyUid) {
    const enemy = this.enemies.find((e) => e.uid === enemyUid && e.alive && !isEnemyStealthed(this,e));
    this.selectedTargetEnemyUid = enemy ? enemy.uid : null;
    return this.selectedTargetEnemyUid;
  }

  /**
   * 判定当前我方英雄回合是否需要暂停等待玩家手动输入：
   * - 全自动 (autoBattle = true)：不暂停；
   * - 半自动 (autoBattle = false, semiAuto = true)：仅当该英雄有就绪主动技能时暂停，技能真空期自动普攻/防御；
   * - 全手动 (autoBattle = false, semiAuto = false)：每回合均暂停，可选技能/普攻/防御/蓄力/道具。
   */
  _shouldPauseForPlayer(state, heroId) {
    if (state.options?.autoBattle !== false) return false;
    const member = this.party.getActiveMembers(state).find((m) => m.hero.id === heroId && m.hero.alive);
    if (!member) return false;
    // 被硬控制（冻结/眩晕）跳过回合时无需等待玩家手动输入
    if (this.statusSystem.getEffectiveModifiers(heroId).skipAction) return false;
    if (!state.options?.semiAuto) return true;
    const equipped = this.statSystem.getEquippedActiveSkills(member.hero);
    if (equipped.some((sk) => canHeroCastSkill(this, state, member, sk).ok)) return true;
    const ult = this.statSystem.getEquippedUltimateSkill(member.hero);
    if (ult && canHeroCastSkill(this, state, member, ult).ok) return true;
    return false;
  }

  /**
   * 推进回合制战斗时钟：
   * - 全自动 / 敌方回合 / 半自动技能真空期：按 TURN_STEP_SECONDS 推进单步行动；
   * - 手动或半自动技能就绪时：暂停并设置 awaitingPlayerAction = true 等待操作。
   */
  update(state, dt) {
    if (this.campaign && !this.towerStage && this.campaign.phase !== 'battle') return;
    if (this.presentationPaused?.()) return;
    const activeMembers = this.party.getActiveMembers(state);
    if (activeMembers.length === 0) return;

    if (state.stage.bossRetryCooldown > 0) {
      state.stage.bossRetryCooldown = Math.max(0, state.stage.bossRetryCooldown - dt);
    }

    // 异界迷宫棋盘阶段（尚未点选战斗格子或等待选遗物/马车）：暂停刷怪
    if (this.towerStage && this.towerWaitingMap) {
      this.awaitingPlayerAction = false;
      this.activeTurnActor = null;
      return;
    }

    const aliveEnemies = this.enemies.filter((e) => e.alive);
    if (aliveEnemies.length === 0) {
      this.awaitingPlayerAction = false;
      this.activeTurnActor = null;
      this._activeActorTurnStarted = false;
      if (this.towerStage) return;
      this.respawnTimer -= dt;
      if (this.respawnTimer <= 0) {
        const shouldElite = state.stage.bossPending || getStageConfig(state.stage.current).isMajor;
        state.stage.bossPending = false;
        this.spawnWave(state, shouldElite);
      }
      return;
    }

    // 若当前无指定行动者（或已阵亡），从行动条选出下一名行动者
    if (!this._isActorAlive(state, this.activeTurnActor, activeMembers)) {
      this._advanceToNextActor(state, activeMembers);
    }
    if (!this.activeTurnActor) return;

    // 校验大关回合上限
    if (this.isBossEncounter) {
      this.bossTimer = Math.max(0, this.bossMaxRounds - this.round + 1);
      if (this.round > this.bossMaxRounds) {
        this._handlePartyWipe(state, 'timeout', this.enemySquadInfo?.name || '大关精英小队');
        return;
      }
    }

    // 我方英雄回合：先结算回合开始（冷却 -1），再判断是否需暂停等待玩家指令
    if (this.activeTurnActor.side === 'hero' && state.options?.autoBattle === false) {
      if (!this._activeActorTurnStarted) {
        this._beginHeroTurn(state, this.activeTurnActor.id);
        this._activeActorTurnStarted = true;
        if (!this.enemies.some((e) => e.alive)) {
          this._finishActorTurn(this._ensureRuntime(this.activeTurnActor.id), this.activeTurnActor.id);
          this._checkWaveCleared(state);
          return;
        }
      }
      if (this._shouldPauseForPlayer(state, this.activeTurnActor.id)) {
        if (!this.awaitingPlayerAction) {
          this.awaitingPlayerAction = true;
          this.bus.emit(Events.COMBAT_AWAITING_INPUT, {
            heroId: this.activeTurnActor.id,
            heroName: this.activeTurnActor.name,
            round: this.round,
          });
        }
        this.turnStepTimer = 0;
        return;
      }
    }

    // 切回自动托管（或半自动技能真空期）立即解除手动等待
    this.awaitingPlayerAction = false;

    // 按回合展示节奏推进单步行动（支持 1x~10x 倍速与 Node 高速仿真）
    this.turnStepTimer += dt;
    const stepInterval = BALANCE_CONSTANTS.TURN_STEP_SECONDS;
    let safety = 0;
    while (this.turnStepTimer >= stepInterval && safety < 20) {
      this.turnStepTimer -= stepInterval;
      safety++;

      if (!this._isActorAlive(state, this.activeTurnActor, activeMembers)) {
        this._advanceToNextActor(state, activeMembers);
      }
      if (!this.activeTurnActor) break;

      if (this.isBossEncounter && this.round > this.bossMaxRounds) {
        this._handlePartyWipe(state, 'timeout', this.enemySquadInfo?.name || '大关精英小队');
        return;
      }

      // 若推进到我方英雄且当前模式需手操，立刻停下等玩家指令
      if (this.activeTurnActor.side === 'hero' && state.options?.autoBattle === false) {
        if (!this._activeActorTurnStarted) {
          this._beginHeroTurn(state, this.activeTurnActor.id);
          this._activeActorTurnStarted = true;
          if (!this.enemies.some((e) => e.alive)) {
            this._finishActorTurn(this._ensureRuntime(this.activeTurnActor.id), this.activeTurnActor.id);
            this._checkWaveCleared(state);
            return;
          }
        }
        if (this._shouldPauseForPlayer(state, this.activeTurnActor.id)) {
          this.awaitingPlayerAction = true;
          this.turnStepTimer = 0;
          this.bus.emit(Events.COMBAT_AWAITING_INPUT, {
            heroId: this.activeTurnActor.id,
            heroName: this.activeTurnActor.name,
            round: this.round,
          });
          return;
        }
      }

      const ended = this._executeCurrentActorTurnAuto(state, activeMembers);
      if (ended) return;

      // 选出下一名行动者，供 UI 行动条与手动检测立即可见
      if (this.enemies.some((e) => e.alive)) {
        this._advanceToNextActor(state, this.party.getActiveMembers(state));
        if (this.activeTurnActor?.side === 'hero' && state.options?.autoBattle === false) {
          this._beginHeroTurn(state, this.activeTurnActor.id);
          this._activeActorTurnStarted = true;
          if (!this.enemies.some((e) => e.alive)) {
            this._finishActorTurn(this._ensureRuntime(this.activeTurnActor.id), this.activeTurnActor.id);
            this._checkWaveCleared(state);
            return;
          }
          if (this._shouldPauseForPlayer(state, this.activeTurnActor.id)) {
            this.awaitingPlayerAction = true;
            this.turnStepTimer = 0;
            return;
          }
        }
      } else {
        // 敌方回合内被反击/持续伤害击杀最后一名敌人时，也必须正常清场
        this._checkWaveCleared(state);
        return;
      }
    }
  }

  /**
   * 手动回合：行动前免费移动 1 格（上下左右相邻空格），不结束行动/回合。
   */
  performPlayerMove(state, toRow, toCol) {
    if (this.presentationPaused?.()) return { ok: false, reason: '请等待当前动作结束' };
    if (!this.activeTurnActor || this.activeTurnActor.side !== 'hero') {
      return { ok: false, reason: '当前不是我方行动回合' };
    }
    if (state.options?.autoBattle !== false) return { ok: false, reason: '自动战斗由 AI 执行移动' };
    const activeMembers = this.party.getActiveMembers(state);
    const member = activeMembers.find((m) => m.hero.id === this.activeTurnActor.id && m.hero.alive);
    if (!member) return { ok: false, reason: '当前英雄无法行动' };
    const rt = this._ensureRuntime(member.hero.id);
    if (!this._activeActorTurnStarted) {
      this._beginHeroTurn(state, member.hero.id);
      this._activeActorTurnStarted = true;
    }
    if (rt.moveUsed) return { ok: false, reason: '本回合已移动' };
    this._syncGrid(state, activeMembers);
    const row = Math.floor(Number(toRow));
    const col = Math.floor(Number(toCol));
    const res = moveUnit(this, activeMembers, 'hero', member.hero.id, row, col);
    if (!res.ok) return res;
    rt.moveUsed = true;
    rt.movedThisTurn = true;
    rt.moveFrom = { row: res.from.row, col: res.from.col };
    this._recordGridEvent({ kind: 'move', side: 'hero', id: member.hero.id, from: res.from, to: res.to, path: res.path, reason: 'manual' });
    this.lastActionSummary = `[第${this.round}回合] ${member.hero.name} 移动到 (${row + 1},${col + 1})`;
    if(rt.field?.followUp)return this._finishRetreat(state,rt,member);
    if(rt.field?.moves){rt.field.moves--;rt.field.moveRange=1;rt.moveUsed=false;rt.moveFrom=null;}
    return { ...res, ok: true, moveUsed: rt.moveUsed };
  }

  /**
   * 手动回合：撤回本回合尚未出招前的免费移动（防手滑，恢复可移动状态）。
   */
  performPlayerUndoMove(state) {
    if (this.presentationPaused?.()) return { ok: false, reason: '请等待当前动作结束' };
    if (!this.activeTurnActor || this.activeTurnActor.side !== 'hero') {
      return { ok: false, reason: '当前不是我方行动回合' };
    }
    if (state.options?.autoBattle !== false) return { ok: false, reason: '自动战斗不支持撤回移动' };
    const activeMembers = this.party.getActiveMembers(state);
    const member = activeMembers.find((m) => m.hero.id === this.activeTurnActor.id && m.hero.alive);
    if (!member) return { ok: false, reason: '当前英雄无法行动' };
    const rt = this._ensureRuntime(member.hero.id);
    if (!rt.moveUsed || !rt.moveFrom) return { ok: false, reason: '当前没有可撤回的移动' };
    this._syncGrid(state, activeMembers);
    const { row, col } = rt.moveFrom;
    const res = moveUnit(this, activeMembers, 'hero', member.hero.id, row, col);
    if (!res.ok) return res;
    rt.moveUsed = false;
    rt.movedThisTurn = false;
    rt.moveFrom = null;
    this._recordGridEvent({ kind: 'move', side: 'hero', id: member.hero.id, from: res.from, to: res.to, path: res.path, reason: 'undo' });
    this.lastActionSummary = `[第${this.round}回合] ${member.hero.name} 撤回移动`;
    return { ...res, ok: true, moveUsed: false };
  }

  /**
   * 玩家手动执行当前回合英雄的行动
   * @param {object} state
   * @param {string|null} actionId
   *   - null / '__basic__': ⚔️ 普通攻击
   *   - '__defend__': 🛡️ 防御格挡（+20%护盾、-40%承伤、冷却额外 -1）
   *   - '__focus__': ⚡ 蓄力聚能（下次攻击/技能 +45%伤害 & +20%暴击、回血8%、冷却额外 -1）
   *   - '__item__:<type>': 🧪 使用局外消耗品 (potion / bomb / trap)
   *   - '__auto__': 🤖 本回合交给 AI 托管
   *   - 其他：已装备的主动技能 ID
   * @param {string|null} [targetEnemyUid] 可选单体目标敌方 uid
   */
  performPlayerAction(state, actionId = null, targetEnemyUid = null, allyId = null) {
    if (this.presentationPaused?.()) return { ok:false, reason:'请等待当前动作结束' };
    const activeMembers = this.party.getActiveMembers(state);
    if (!this.activeTurnActor || this.activeTurnActor.side !== 'hero') {
      return { ok: false, reason: '当前不是我方行动回合' };
    }
    const member = activeMembers.find((m) => m.hero.id === this.activeTurnActor.id && m.hero.alive);
    if (!member) return { ok: false, reason: '当前英雄无法行动' };

    const stats = this.statSystem.getHeroStats(member.hero.id);
    if (!stats) return { ok: false, reason: '角色属性未初始化' };
    const rt = this._ensureRuntime(member.hero.id);

    if (!this._activeActorTurnStarted) {
      this._beginHeroTurn(state, member.hero.id);
      this._activeActorTurnStarted = true;
    }

    if (!member.hero.alive) {
      this._finishActorTurn(rt, member.hero.id);
      this.awaitingPlayerAction = false;
      this.turnStepTimer = 0;
      if (!this._checkPartyWipe(state, activeMembers, '持续伤害')) {
        this._advanceToNextActor(state, this.party.getActiveMembers(state));
      }
      return { ok: false, reason: '当前英雄已被持续伤害击败' };
    }

    // 回合开始的气场/持续伤害已清场时，不再允许对空战场出招
    if (!this.enemies.some((e) => e.alive)) {
      this._finishActorTurn(rt, member.hero.id);
      this.awaitingPlayerAction = false;
      this.turnStepTimer = 0;
      this._checkWaveCleared(state);
      return { ok: true, summary: this.lastActionSummary };
    }

    const heroStatusMods = this.statusSystem.getEffectiveModifiers(member.hero.id);
    if (heroStatusMods.skipAction) {
      this._executeSkippedHeroTurn(state, member, rt, heroStatusMods);
      this._finishActorTurn(rt, member.hero.id);
      this.awaitingPlayerAction = false;
      this.turnStepTimer = 0;
      this._advanceToNextActor(state, this.party.getActiveMembers(state));
      return { ok: true, summary: this.lastActionSummary };
    }

    if(rt.field?.followUp){
      if(!['__auto__','__pass__','__defend__'].includes(actionId))return {ok:false,reason:'请移动或结束回合'};
      if(actionId==='__auto__')this._autoRetreat(member,activeMembers,rt);
      return this._finishRetreat(state,rt,member);
    }
    // 轻战棋：单回合托管由 AI 先移动；手动施法必须先通过合法性/射程校验，避免失败时误吞免费移动权
    if (!rt.moveUsed && actionId === '__auto__') {
      this._autoMoveHero(state, member, stats, activeMembers, rt);
    }

    if (this.selectedTargetEnemyUid) this.selectTargetEnemy(this.selectedTargetEnemyUid);
    let lockedUid = targetEnemyUid || (actionId === 'sa_t4' ? null : this.selectedTargetEnemyUid);
    let actionType = 'basic';
    let chosenSkill = null;
    let itemType = null;
    let reason = '手动操作';

    if (actionId === '__auto__') {
      const plan = this.selectAutoAction(state, member, stats, activeMembers);
      actionType = plan.type || (plan.skill ? 'skill' : 'basic');
      chosenSkill = plan.skill || null;
      lockedUid = plan.targetEnemy?.uid || (chosenSkill?.id === 'sa_t4' ? null : lockedUid);
      reason = `单回合托管 · ${plan.reason}`;
    } else if (actionId === '__defend__') {
      actionType = 'defend';
      reason = '手动防御';
    } else if (actionId === '__focus__') {
      actionType = 'focus';
      reason = '手动蓄力';
    } else if (typeof actionId === 'string' && actionId.startsWith('__item__:')) {
      itemType = actionId.slice('__item__:'.length);
      if (!this.consumables) return { ok: false, reason: '道具系统未就绪' };
      const check = this.consumables.canUse(state, itemType);
      if (!check.ok) return check;
      actionType = 'item';
      reason = `使用道具·${check.cfg.name}`;
    } else if (actionId && actionId !== '__basic__') {
      const equipped = this.statSystem.getEquippedActiveSkills(member.hero);
      const ult = this.statSystem.getEquippedUltimateSkill(member.hero);
      const sk = equipped.find((s) => s.id === actionId) || (ult && ult.id === actionId ? ult : null);
      if (!sk) return { ok: false, reason: '该技能未装备' };
      const selected = allyId ? {...sk,allyId} : sk;
      const legal = canHeroCastSkill(this, state, member, selected, targetEnemyUid || null);
      if (!legal.ok) return legal;
      actionType = 'skill';
      chosenSkill = selected;
    } else {
      actionType = 'basic';
      if (targetEnemyUid && !this.enemies.some(e=>e.uid===targetEnemyUid && e.alive && !isEnemyStealthed(this,e)))
        return {ok:false,reason:'无法普攻隐身或已离场的目标'};
      reason = '手动普攻';
    }

    // 所有校验通过后再结束本回合的免费移动机会
    if (!chosenSkill?.freeAction) rt.moveUsed = true;
    rt.moveFrom = null;

    const summary = this._executeHeroAction(
      state,
      member,
      stats,
      activeMembers,
      { type: actionType, skill: chosenSkill, itemType },
      chosenSkill?.field?(actionId==='__auto__'?null:targetEnemyUid):lockedUid,
      reason,
      false
    );
    if(chosenSkill?.freeAction){
      this.awaitingPlayerAction=true;
      return actionId==='__auto__'?this.performPlayerAction(state,'__auto__'):{ok:true,summary,freeAction:true};
    }
    if(rt.field?.followUp && this.enemies.some(e=>e.alive)){
      if(actionId==='__auto__')this._autoRetreat(member,activeMembers,rt);
      else {
        rt.moveUsed=false;rt.field.moveRange=Number(rt.field.followUp)||1;
        if(getMovableCells(this,activeMembers,'hero',member.hero.id).length){
          this.awaitingPlayerAction=true;
          return {ok:true,summary,followUp:true};
        }
        rt.field.followUp=null;
      }
    }
    onAssassinTurnEnd(this, state, member, rt);
    this._finishActorTurn(rt, member.hero.id);
    this.awaitingPlayerAction = false;
    this.turnStepTimer = 0;

    if (!this._checkWaveCleared(state)) {
      this._advanceToNextActor(state, this.party.getActiveMembers(state));
      if (this.activeTurnActor?.side === 'hero' && state.options?.autoBattle === false) {
        this._beginHeroTurn(state, this.activeTurnActor.id);
        this._activeActorTurnStarted = true;
        if (this._shouldPauseForPlayer(state, this.activeTurnActor.id)) {
          this.awaitingPlayerAction = true;
        }
      }
    }

    return { ok: true, summary };
  }

  /**
   * 预测接下来 N 个行动顺位（供 UI 渲染行动条预览，不修改真实状态）
   */
  getTurnOrderPreview(state, count = 8) {
    const activeMembers = this.party.getActiveMembers(state);
    const simUnits = [];

    for (const m of activeMembers) {
      if (!m.hero.alive) continue;
      const st = this.statSystem.getHeroStats(m.hero.id);
      const rt = this._ensureRuntime(m.hero.id);
      const cls = CLASSES[m.hero.classId] || CLASSES[m.hero.characterId] || { name: m.hero.characterId || m.hero.classId || '未知', role: 'dps' };
      simUnits.push({
        side: 'hero',
        id: m.hero.id,
        name: m.hero.name,
        className: cls.name,
        role: cls.role,
        slotIndex: m.slotIndex,
        speed: 1,
        gauge: rt.actionGauge || 0,
      });
    }
    for (const e of this.enemies) {
      if (!e.alive) continue;
      simUnits.push({
        side: 'enemy',
        id: e.uid,
        name: e.name,
        className: e.className,
        role: e.role,
        slotIndex: e.slotIndex,
        speed: 1,
        gauge: e.actionGauge || 0,
      });
    }
    if (simUnits.length === 0) return [];

    const out = [];
    // 若当前已有锁定行动者，放在第 1 位
    if (this.activeTurnActor) {
      const cur = simUnits.find((u) => u.side === this.activeTurnActor.side && u.id === this.activeTurnActor.id);
      if (cur) {
        out.push({
          side: cur.side,
          id: cur.id,
          name: cur.name,
          className: cur.className,
          role: cur.role,
          isCurrent: true,
        });
        cur.gauge = Math.max(0, cur.gauge - 100);
      }
    }

    while (out.length < count) {
      let minTime = Infinity;
      for (const u of simUnits) {
        const t = Math.max(0, 100 - u.gauge) / u.speed;
        if (t < minTime) minTime = t;
      }
      for (const u of simUnits) u.gauge += u.speed * minTime;
      simUnits.sort((a, b) => {
        if (Math.abs(b.gauge - a.gauge) > 1e-6) return b.gauge - a.gauge;
        if (a.side !== b.side) return a.side === 'hero' ? -1 : 1;
        return a.slotIndex - b.slotIndex;
      });
      const next = simUnits[0];
      out.push({
        side: next.side,
        id: next.id,
        name: next.name,
        className: next.className,
        role: next.role,
        isCurrent: false,
      });
      next.gauge -= 100;
    }
    return out;
  }

  /**
   * 技能真空期 / 无可施放技能时的统一战术决策模块（防御 / 蓄力 / 普攻，绝不跳过回合）
   */
  _selectVacuumAction(member, heroStats, rt, equippedSkills) {
    const cls = CLASSES[member.hero.classId] || CLASSES.novice;
    const selfHpRatio = heroStats.maxHp > 0 ? member.hero.hp / heroStats.maxHp : 1;
    const defendThreshold = cls.role === 'tank' ? 0.58 : 0.42;
    if (selfHpRatio < defendThreshold && (rt.shield || 0) <= 0 && (rt.defendTimer || 0) <= 0) {
      return { type: 'defend', skill: null, targetEnemy: null, reason: '低血防御保命·减CD' };
    }
    // 若下回合有高威力输出技能即将就绪且尚未蓄力，优先蓄力聚能（+45%伤/+20%暴 · 回血 · CD-1）
    const hasSkillSoon = equippedSkills.some(
      (sk) => (sk.damageMultiplier || 0) >= 1.3 && (rt.skillCooldowns[sk.id] || 0) === 1
    );
    if (hasSkillSoon && (rt.focusStacks || 0) <= 0 && selfHpRatio >= 0.45) {
      return { type: 'focus', skill: null, targetEnemy: null, reason: '蓄力备战·减CD' };
    }
    return { type: 'basic', skill: null, targetEnemy: null, reason: '技能真空·普攻' };
  }

  /**
   * V8.0 智能自动托管 AI：委托给 12 角色专属评分引擎 BattleAI（与手动共用同一套合法性校验）
   */
  selectAutoAction(state, member, heroStats, activeMembers) {
    return selectHeroAutoAction(this, state, member, heroStats, activeMembers);
  }

  _isActorAlive(state, actor, activeMembers) {
    if (!actor) return false;
    if (actor.side === 'hero') {
      return activeMembers.some((m) => m.hero.id === actor.id && m.hero.alive);
    }
    return this.enemies.some((e) => e.uid === actor.id && e.alive);
  }

  /**
   * 预测指定敌方单位下一回合的行动意图（与敌方 AI 出招顺序一致）
   * @returns {{ type: 'attack'|'aoe'|'debuff'|'shield'|'heal', label: string, skillName: string }}
   */
  predictEnemyIntent(enemy) {
    if (!enemy || !enemy.alive) {
      return { type: 'attack', label: '待命', skillName: '' };
    }
    if (enemy.interruptedSkill) return {type:'attack',label:'已打断',skillName:'普攻'};
    if (this.statusSystem.getEffectiveModifiers(enemy.uid).skipAction) return {type:'stun',label:'眩晕',skillName:'无法行动'};
    const aliveAllies = this.enemies.filter((e) => e.alive);
    const anyInjured = aliveAllies.some((e) => e.hp / Math.max(1, e.maxHp) < 0.88);
    const skills = Array.isArray(enemy.activeSkills) ? enemy.activeSkills : [];

    for (const sk of skills) {
      // 下回合开始时所有技能 CD 会先 -1，因此 CD <= 1 意味着下回合就绪
      const cd = enemy.skillCooldowns?.[sk.id] || 0;
      if (cd > 1) continue;

      const isHeal =
        sk.targetType === 'lowest_ally' ||
        sk.targetType === 'all_allies' ||
        (sk.healAtkMultiplier || 0) > 0 ||
        (sk.healMaxHpRatio || 0) > 0;
      if (isHeal) {
        if (!anyInjured) continue;
        return { type: 'heal', label: '治疗', skillName: sk.name };
      }

      const isShield =
        (sk.shieldAtkMultiplier || 0) > 0 ||
        (sk.shieldMaxHpRatio || 0) > 0 ||
        (sk.tauntSeconds || 0) > 0 ||
        sk.targetType === 'self';
      if (isShield) {
        return { type: 'shield', label: '防御/增益', skillName: sk.name };
      }

      const intent = {skillId:sk.id, interruptible:sk.interruptible ??
        (['all_enemies','front_row','back_row'].includes(sk.targetType) ||
         calcBaseSkillCooldownTurns(sk)>=4 || (sk.damageMultiplier||0)>=1.4)};
      const isDebuff =
        (sk.dotPctAtk || 0) > 0 ||
        (sk.defDownPct || 0) > 0 ||
        (sk.atkDownPct || 0) > 0 ||
        (sk.healBlockSeconds || 0) > 0;
      if (isDebuff) {
        return { ...intent, type: 'debuff', label: '施加减益', skillName: sk.name };
      }

      if (sk.targetType === 'all_enemies' || sk.targetType === 'front_row' || sk.targetType === 'back_row') {
        return { ...intent, type: 'aoe', label: '群体攻击', skillName: sk.name };
      }

      return { ...intent, type: 'attack', label: '强力攻击', skillName: sk.name };
    }

    return { type: 'attack', label: '普通攻击', skillName: '普攻' };
  }

  /**
   * 推进所有存活单位的行动条，选出下一名率先达到 100 的行动者
   * （v7.28+ 已移除攻速属性，统一采用等速 speed: 1 轮转，与 getTurnOrderPreview 严格一致，
   * 确保每回合所有存活英雄与敌方各自行动 1 次、绝不会因旧存档残余 atkSpeed 词条被卡慢跳过回合）
   */
  _advanceToNextActor(state, activeMembers) {
    const units = [];
    for (const m of activeMembers) {
      if (!m.hero.alive) continue;
      const rt = this._ensureRuntime(m.hero.id);
      units.push({
        side: 'hero',
        id: m.hero.id,
        name: m.hero.name,
        slotIndex: m.slotIndex,
        speed: 1,
        ref: rt,
      });
    }
    for (const e of this.enemies) {
      if (!e.alive) continue;
      units.push({
        side: 'enemy',
        id: e.uid,
        name: e.name,
        slotIndex: e.slotIndex,
        speed: 1,
        ref: e,
      });
    }
    if (units.length === 0) {
      this.activeTurnActor = null;
      return;
    }

    let minTime = Infinity;
    for (const u of units) {
      const rem = Math.max(0, 100 - (u.ref.actionGauge || 0));
      const t = rem / u.speed;
      if (t < minTime) minTime = t;
    }

    for (const u of units) {
      u.ref.actionGauge = (u.ref.actionGauge || 0) + u.speed * minTime;
    }
    this._roundClock += minTime;
    this.round = 1 + Math.floor(this._roundClock / 100);
    if (this.isBossEncounter) {
      this.bossTimer = Math.max(0, this.bossMaxRounds - this.round + 1);
    }

    units.sort((a, b) => {
      if (Math.abs(b.ref.actionGauge - a.ref.actionGauge) > 1e-6) {
        return b.ref.actionGauge - a.ref.actionGauge;
      }
      if (a.side !== b.side) return a.side === 'hero' ? -1 : 1;
      return a.slotIndex - b.slotIndex;
    });

    const picked = units[0];
    this.activeTurnActor = { side: picked.side, id: picked.id, name: picked.name };
    this._activeActorTurnStarted = false;
  }

  /**
   * 10 步回合生命周期（步骤 1-4）：
   * 1. 检查单位存活；
   * 2. 处理回合开始的 DoT / HoT（经由 StatusSystem）；
   * 3. 再次检查存活（DoT 击杀立即中止）；
   * 4. 处理技能冷却 -1 与每周期护栏重置。
   * （注：状态持续时间递减统一在步骤 8 _finishActorTurn -> statusSystem.processTurnEnd 执行，确保硬控绝不在行动前提前消失）
   */
  _beginHeroTurn(state, heroId) {
    const hero = this.party.getHeroById(state, heroId);
    const stats = this.statSystem.getHeroStats(heroId);
    if (!hero || !hero.alive || !stats) return;
    const rt = this._ensureRuntime(heroId);
    this._syncGrid(state);
    rt.moveUsed = false;
    rt.movedThisTurn = false;
    rt.moveFrom = null;
    const targetMember = this.party.getActiveMembers(state).find((m) => m.hero.id === heroId);

    this.statusSystem.setActionContext(this.turnCount, heroId);
    field.begin(this,targetMember,rt);

    // 步骤 2：StatusSystem 周期结算（持续伤害 DoT 与 持续治疗 HoT）
    this.statusSystem.processTurnStart(targetMember || hero, {
      targetStats: stats,
      isAlive: () => hero.alive,
      onDotDamage: (rawDmg, inst, cfg) => {
        if (!targetMember || !hero.alive) return 0;
        const applied = this._applyFinalHeroDamage(state, targetMember, stats, rawDmg, cfg.name, false);
        return applied.incoming + applied.absorbed;
      },
      onHotHeal: (inst) => {
        if (!targetMember || !hero.alive) return 0;
        const snap = inst.snapshot || {};
        const casterMember =
          this.party.getActiveMembers(state).find((m) => m.hero.id === inst.sourceUnitId) || targetMember;
        const casterStats = this.statSystem.getHeroStats(inst.sourceUnitId) || stats;
        const hotMul = 1 + (snap.hotPower || casterStats.hotPower || 0);
        const tMods = computeHeroRuntimeModifiers(rt, this.statusSystem, heroId);
        const recMul = 1 + tMods.healingReceivedPct;
        const actualHeal = this._applyHeroHeal(state, casterMember, casterStats, targetMember, {
          name: snap.skillName || '持续治疗',
          healAtkMultiplier: (snap.casterMagicAtkMultiplier || 0) * hotMul * recMul,
          healMaxHpRatio: (snap.targetMaxHpRatio || 0) * hotMul * recMul,
        });
        if (actualHeal > 0 && casterMember) {
          dispatchHeroPassive(this, state, 'OnHotTick', {
            member: casterMember,
            rt: this._ensureRuntime(casterMember.hero.id),
            actualHeal,
          });
        }
        return actualHeal;
      },
    });

    // 步骤 3：若被 DoT 击杀则立即中止后续准备
    if (!hero.alive) return;

    // 兼容旧 rt.hots 数组（若有外部测试直接注入）
    if (Array.isArray(rt.hots) && rt.hots.length > 0) {
      const tMods = computeHeroRuntimeModifiers(rt, this.statusSystem, heroId);
      for (const h of rt.hots) {
        if (!hero.alive) break;
        const casterMember = this.party.getActiveMembers(state).find((m) => m.hero.id === h.casterId) || targetMember;
        const casterStats = this.statSystem.getHeroStats(h.casterId) || stats;
        const recMul = 1 + tMods.healingReceivedPct;
        const actualHeal = targetMember
          ? this._applyHeroHeal(state, casterMember, casterStats, targetMember, {
              name: h.name || '持续治疗',
              healAtkMultiplier: (h.casterMagicAtkMultiplier || 0) * recMul,
              healMaxHpRatio: (h.targetMaxHpRatio || 0) * recMul,
            })
          : 0;
        if (actualHeal > 0 && casterMember) {
          dispatchHeroPassive(this, state, 'OnHotTick', {
            member: casterMember,
            rt: this._ensureRuntime(casterMember.hero.id),
            actualHeal,
          });
        }
        h.duration = (h.duration || 1) - 1;
      }
      rt.hots = rt.hots.filter((h) => (h.duration || 0) > 0);
    }

    // 步骤 4：行动周期护栏重置 & 技能冷却 -1
    rt.epTakenThisCycle = false;
    rt.resourceGainedThisCycle = 0;
    rt.countersUsedThisCycle = 0;
    tickKnight(rt, this, state, targetMember);
    tickAssassin(rt, this, state, targetMember);
    rt.externalCdReduced = {};

    for (const sid of Object.keys(rt.skillCooldowns)) {
      if (rt.skillCooldowns[sid] > 0) {
        rt.skillCooldowns[sid] = Math.max(0, rt.skillCooldowns[sid] - 1);
      }
    }
    if (rt.shield > 0 && !tickShields(rt)) {
      rt.shieldTimer -= 1;
      if (rt.shieldTimer <= 0) {
        rt.shield = 0;
        rt.shieldTimer = 0;
        rt.knightLayers = [];
      }
    }
    if (rt.tauntTimer > 0) rt.tauntTimer = Math.max(0, rt.tauntTimer - 1);
    if (rt.defendTimer > 0) rt.defendTimer = Math.max(0, rt.defendTimer - 1);
    if (rt.deathPreventionTimer > 0) rt.deathPreventionTimer = Math.max(0, rt.deathPreventionTimer - 1);

    // 递减旧临时增益（若有）
    if (Array.isArray(rt.buffs) && rt.buffs.length > 0) {
      for (const b of rt.buffs) b.duration = (b.duration || 1) - 1;
      rt.buffs = rt.buffs.filter((b) => (b.duration || 0) > 0);
    }

    // 递减反击与伤害分担状态
    if (rt.counterState) {
      rt.counterState.duration -= 1;
      if (rt.counterState.duration <= 0 || rt.counterState.charges <= 0) rt.counterState = null;
    }
    if (rt.redirectFrom) {
      rt.redirectFrom.duration -= 1;
      if (rt.redirectFrom.duration <= 0) rt.redirectFrom = null;
    }

    // 常规自然回血（受重伤减疗影响）
    if (hero.hp < stats.maxHp && stats.hpRegen > 0) {
      const sMods = this.statusSystem.getEffectiveModifiers(heroId);
      const healFactor = Math.max(0.1, 1 - (sMods.healingReceivedDownPct || 0));
      hero.hp = Math.min(stats.maxHp, hero.hp + stats.hpRegen * 1.4 * healFactor);
    }
  }

  _executeSkippedHeroTurn(state, member, rt, statusMods) {
    this._turnActions = [
      {
        kind: 'skipped',
        targetSide: 'hero',
        targetId: member.hero.id,
        targetName: member.hero.name,
        amount: 0,
        note: statusMods.hardControlName || '控场跳过',
      },
    ];
    // 跳过行动后赋予短暂硬控保护，防止无限连控
    this.statusSystem.applyStatus(member, 'hard_control_protection', {
      sourceUnitId: member.hero.id,
      guaranteed: true,
      justApplied: true,
    });
    const summary = `[第${this.round}回合] ❄️ ${member.hero.name} 处于【${statusMods.hardControlName || '控制'}】状态，跳过本回合行动`;
    this.lastActionSummary = summary;
    this.bus.emit(Events.COMBAT_TURN, {
      round: this.round,
      turnCount: this.turnCount,
      side: 'hero',
      actorId: member.hero.id,
      heroId: member.hero.id,
      actorName: member.hero.name,
      actionType: 'skipped',
      skillId: null,
      skillName: statusMods.hardControlName || '控制',
      actions: [...this._turnActions],
      isAuto: true,
      summary,
    });
  }

  _finishActorTurn(runtimeObj, unitIdForStatusEnd = null) {
    field.end(this,runtimeObj,unitIdForStatusEnd);
    if (unitIdForStatusEnd) {
      this.statusSystem.processTurnEnd(unitIdForStatusEnd);
    }
    if (runtimeObj) {
      runtimeObj.actionGauge = Math.max(0, (runtimeObj.actionGauge || 0) - 100);
    }
    this.turnCount += 1;
    this.activeTurnActor = null;
    this._activeActorTurnStarted = false;
  }

  /**
   * 自动执行当前行动者回合（我方自动托管 或 敌方 AI）
   * @returns {boolean} 是否已结束本波战斗（清波或团灭）
   */
  /** 选择朝向目标最近的一格相邻空格；若无法缩短距离则原地不动 */
  _pickApproachCell(state, activeMembers, side, id, targetRef, targetSide) {
    const units = collectUnits(this, activeMembers);
    const caster = findUnit(units, side, id);
    const target = targetRef ? findUnit(units, targetSide, targetRef.uid || targetRef.hero?.id || targetRef.id) : null;
    if (!caster || !target) return null;
    if (manhattan(caster, target) <= 1) return null;
    const moves = getMovableCells(this, activeMembers, side, id);
    let best = null;
    let bestDist = manhattan(caster, target);
    for (const cell of moves) {
      const dist = manhattan(cell, target);
      if (dist < bestDist) {
        bestDist = dist;
        best = cell;
      }
    }
    return best;
  }

  /** 自动/半自动回合中，我方近战单位在行动前用 1 次免费移动接近目标 */
  _finishRetreat(state,rt,member){
    rt.field.followUp=null;rt.moveUsed=true;rt.moveFrom=null;
    this.awaitingPlayerAction=false;this.turnStepTimer=0;
    this._finishActorTurn(rt,member.hero.id);
    if(!this._checkWaveCleared(state))this._advanceToNextActor(state,this.party.getActiveMembers(state));
    return {ok:true,summary:this.lastActionSummary};
  }
  _autoRetreat(member,members,rt){
    rt.moveUsed=false;rt.field.moveRange=Number(rt.field.followUp)||1;
    const distance=p=>Math.min(...this.enemies.filter(e=>e.alive).map(e=>manhattan(p,{row:e.gridRow,col:e.gridCol})));
    const dest=getMovableCells(this,members,'hero',member.hero.id).sort((a,b)=>distance(b)-distance(a))[0];
    if(dest){
      const res=moveUnit(this,members,'hero',member.hero.id,dest.row,dest.col);
      if(res.ok)this._recordGridEvent({...res,kind:'move'});
    }
    rt.field.followUp=null;rt.moveUsed=true;
  }
  _autoMoveHero(state, member, stats, activeMembers, rt) {
    if(rt.field?.immobile)return {ok:false};
    if(rt.field&&this.statSystem.getEquippedActiveSkills(member.hero).some(sk=>
      sk.damageMultiplier&&canHeroCastSkill(this,state,member,sk).targets?.length))return {ok:false};
    if (rt.moveUsed) return { ok: false, reason: '已移动' };
    this._syncGrid(state, activeMembers);
    const charId = member.hero.characterId || member.hero.classId;
    const ch = CHARACTERS[charId] || {};
    const cls = CLASSES[member.hero.classId] || CLASSES[charId] || {};
    const isMelee = (ch.damageType || 'physical') === 'physical' && cls.roleGroup !== 'support';
    // 若远程角色有已就绪但当前距离不够的攻击技能，也允许向前移动 1 步拉近距离
    const equippedActives = this.statSystem.getEquippedActiveSkills(member.hero);
    const shock = equippedActives.find(sk=>sk.id==='sk_g1');
    const firingPos = shock && canHeroCastSkill(this,state,member,shock).ok
      ? guardAttackPosition(this,activeMembers,member) : null;
    const hasOutOfRangeReadySkill = equippedActives.some((sk) => {
      if ((rt.skillCooldowns?.[sk.id] || 0) > 0) return false;
      const r = checkHeroSkillRange(this, activeMembers, member, sk, null);
      return !r.anyInRange;
    });
    if (!firingPos && !isMelee && !hasOutOfRangeReadySkill) {
      rt.moveUsed = true;
      return { ok: false, reason: '远程/辅助保持站位' };
    }
    const targetRef = this._resolveHeroTarget(this.selectedTargetEnemyUid || null, false) || this._pickEnemyTarget(false);
    if (!targetRef && !firingPos) {
      rt.moveUsed = true;
      return { ok: false, reason: '无目标' };
    }
    const target = { uid: targetRef?.uid };
    const cell = firingPos || this._pickApproachCell(state, activeMembers, 'hero', member.hero.id, target, 'enemy');
    rt.moveUsed = true;
    if (!cell) return { ok: false, reason: '保持站位' };
    const res = moveUnit(this, activeMembers, 'hero', member.hero.id, cell.row, cell.col);
    if (res.ok) {
      rt.movedThisTurn = true;
      this._recordGridEvent({ kind: 'move', side: 'hero', id: member.hero.id, from: res.from, to: res.to, path: res.path, reason: 'auto' });
    }
    return res;
  }

  /** 敌方近战单位在行动前用 1 次免费移动接近目标（远程/治疗/辅助保持站位） */
  _autoMoveEnemy(state, enemy, activeMembers, tauntSourceId = null) {
    if (enemy.moveUsed) return { ok: false, reason: '已移动' };
    this._syncGrid(state, activeMembers);
    const isMelee = (enemy.damageType || 'physical') === 'physical' && !['healer', 'support'].includes(enemy.role);
    if (!isMelee) {
      enemy.moveUsed = true;
      return { ok: false, reason: '远程/辅助保持站位' };
    }
    const targetRef = this._pickHeroTarget(activeMembers, enemy.preferBackRow, tauntSourceId);
    if (!targetRef) {
      enemy.moveUsed = true;
      return { ok: false, reason: '无目标' };
    }
    const target = { id: targetRef.hero.id };
    const cell = this._pickApproachCell(state, activeMembers, 'enemy', enemy.uid, target, 'hero');
    enemy.moveUsed = true;
    if (!cell) return { ok: false, reason: '保持站位' };
    const res = moveUnit(this, activeMembers, 'enemy', enemy.uid, cell.row, cell.col);
    if (res.ok) {
      this._recordGridEvent({ kind: 'move', side: 'enemy', id: enemy.uid, from: res.from, to: res.to, path: res.path, reason: 'auto' });
    }
    return res;
  }

  _executeCurrentActorTurnAuto(state, activeMembers) {
    const actor = this.activeTurnActor;
    if (!actor) return false;

    if (actor.side === 'hero') {
      const member = activeMembers.find((m) => m.hero.id === actor.id && m.hero.alive);
      if (!member) {
        this.activeTurnActor = null;
        return false;
      }
      const stats = this.statSystem.getHeroStats(member.hero.id);
      if (!stats) {
        this.activeTurnActor = null;
        return false;
      }
      const rt = this._ensureRuntime(member.hero.id);

      if (!this._activeActorTurnStarted) {
        this._beginHeroTurn(state, member.hero.id);
        this._activeActorTurnStarted = true;
      }

      if (!member.hero.alive) {
        this._finishActorTurn(rt, member.hero.id);
        return this._checkPartyWipe(state, activeMembers, '持续伤害');
      }

      // 回合开始的气场/持续伤害若已击杀最后一名敌人，直接清场（不要继续空行动）
      if (!this.enemies.some((e) => e.alive)) {
        this._finishActorTurn(rt, member.hero.id);
        return this._checkWaveCleared(state);
      }

      // 步骤 5：判断硬控制状态（冻结 / 眩晕跳过正常行动）
      const heroStatusMods = this.statusSystem.getEffectiveModifiers(member.hero.id);
      if (heroStatusMods.skipAction) {
        this._executeSkippedHeroTurn(state, member, rt, heroStatusMods);
        this._finishActorTurn(rt, member.hero.id);
        return this._checkWaveCleared(state);
      }

      if(rt.field?.followUp){
        this._autoRetreat(member,activeMembers,rt);
        this._finishActorTurn(rt,member.hero.id);
        return this._checkWaveCleared(state);
      }
      // 轻战棋：行动前 1 次免费相邻移动（自动/半自动由 AI 选择接近目标）
      if (!rt.moveUsed) this._autoMoveHero(state, member, stats, activeMembers, rt);

      let plan = this.selectAutoAction(state, member, stats, activeMembers);
      if(plan.skill?.freeAction){
        this._executeHeroAction(state,member,stats,activeMembers,plan,null,plan.reason,true);
        if(!rt.moveUsed)this._autoMoveHero(state,member,stats,activeMembers,rt);
        plan=this.selectAutoAction(state,member,stats,activeMembers);
      }
      this._executeHeroAction(
        state,
        member,
        stats,
        activeMembers,
        { type: plan.type || (plan.skill ? 'skill' : 'basic'), skill: plan.skill || null },
        plan.targetEnemy?.uid || null,
        plan.reason,
        true
      );
      if(rt.field?.followUp)this._autoRetreat(member,activeMembers,rt);
      onAssassinTurnEnd(this, state, member, rt);
      this._finishActorTurn(rt, member.hero.id);
      return this._checkWaveCleared(state);
    }

    // ---- 敌方单位回合（严格 10 步回合生命周期） ----
    const enemy = this.enemies.find((e) => e.uid === actor.id && e.alive);
    if (!enemy) {
      this.activeTurnActor = null;
      return false;
    }

    this._syncGrid(state, activeMembers);
    enemy.moveUsed = false;
    this.statusSystem.setActionContext(this.turnCount, enemy.uid);

    // 步骤 2：处理 StatusSystem 持续伤害 DoT 与持续治疗 HoT（来源已阵亡仍使用快照正常结算）
    this.statusSystem.processTurnStart(enemy, {
      targetStats: enemy,
      isAlive: () => enemy.alive,
      onDotDamage: (rawDmg, inst) => {
        if (!enemy.alive || rawDmg <= 0) return 0;
        const {actual:dealt} = this._applyEnemyDamage(state,enemy,rawDmg,inst.sourceUnitId);
        if (enemy.hp <= 0) {
          this._handleEnemyKilled(state, enemy);
        }
        return dealt;
      },
      onHotHeal: (inst) => {
        if (!enemy.alive) return 0;
        const sMods = this.statusSystem.getEffectiveModifiers(enemy.uid);
        if ((enemy.healBlockTimer || 0) > 0) return 0;
        const healFactor = Math.max(0.1, 1 - (sMods.healingReceivedDownPct || 0));
        const amt = Math.round((enemy.maxHp || 100) * (inst.snapshot?.targetMaxHpRatio || 0.04) * healFactor);
        const before = enemy.hp;
        enemy.hp = Math.min(enemy.maxHp, enemy.hp + amt);
        return Math.max(0, Math.round(enemy.hp - before));
      },
    });

    // 兼容旧敌方 dots 数组（如局外烈焰炸弹消耗品）
    if (enemy.alive && enemy.dots && enemy.dots.length > 0) {
      for (const dot of enemy.dots) {
        const dmg = Math.round(dot.dps * 1.5);
        if (dmg > 0 && enemy.hp > 0) {
          this._applyEnemyDamage(state,enemy,dmg,dot.heroId,true);
          if (enemy.hp <= 0) {
            this._handleEnemyKilled(state, enemy);
            break;
          }
        }
        dot.timer -= 1;
      }
      enemy.dots = enemy.dots.filter((d) => d.timer > 0);
    }

    // 步骤 3：再次检查存活（DoT 击杀立即结束行动）
    if (!enemy.alive) {
      this._finishActorTurn(enemy, enemy.uid);
      return this._checkWaveCleared(state);
    }

    // 常规自然回血（受重伤减疗与禁疗影响）
    const enemyModsStart = this.statusSystem.getEffectiveModifiers(enemy.uid);
    if (enemy.hp < enemy.maxHp && enemy.hpRegen > 0 && (enemy.healBlockTimer || 0) <= 0) {
      const healFactor = Math.max(0.1, 1 - (enemyModsStart.healingReceivedDownPct || 0));
      enemy.hp = Math.min(enemy.maxHp, enemy.hp + enemy.hpRegen * 1.4 * healFactor);
    }

    // 步骤 4：冷却 -1 与旧兼容计时递减
    if (enemy.staggerTurns && !--enemy.staggerTurns) enemy.stagger=0;
    const interrupted=enemy.interruptedSkill;
    enemy.interruptedSkill=null;
    for (const sk of enemy.activeSkills) {
      if ((enemy.skillCooldowns[sk.id] || 0) > 0) {
        enemy.skillCooldowns[sk.id] = Math.max(0, enemy.skillCooldowns[sk.id] - 1);
      }
    }
    if (enemy.defDownTimer > 0) {
      enemy.defDownTimer = Math.max(0, enemy.defDownTimer - 1);
      if (enemy.defDownTimer <= 0) enemy.defDownPct = 0;
    }
    if (enemy.atkDownTimer > 0) {
      enemy.atkDownTimer = Math.max(0, enemy.atkDownTimer - 1);
      if (enemy.atkDownTimer <= 0) enemy.atkDownPct = 0;
    }
    if (enemy.healBlockTimer > 0) {
      enemy.healBlockTimer = Math.max(0, enemy.healBlockTimer - 1);
    }
    if (Array.isArray(enemy.debuffs) && enemy.debuffs.length > 0) {
      for (const d of enemy.debuffs) d.duration = (d.duration || 1) - 1;
      enemy.debuffs = enemy.debuffs.filter((d) => (d.duration || 0) > 0);
    }

    // 步骤 5-6：判断硬控制跳过，或受沉默/缴械/嘲讽约束执行正常行动
    this._turnActions = [];
    this.resolveGains = new Set();
    let casted = false;
    let skipped = false;
    let usedSkillId = null;
    let usedSkillName = null;

    if (enemyModsStart.skipAction) {
      skipped = true;
      enemy.moveUsed = true;
      usedSkillName = enemyModsStart.hardControlName || '控制';
      this._turnActions.push({
        kind: 'skipped',
        targetSide: 'enemy',
        targetId: enemy.uid,
        targetName: enemy.name,
        amount: 0,
        note: usedSkillName,
      });
      this.lastActionSummary = `[第${this.round}回合] 🧊 敌方 ${enemy.name} 处于【${usedSkillName}】状态，跳过行动`;
      // 普通/精英敌人因硬控跳过行动后自动获得短暂硬控保护，彻底杜绝无限连控
      if (!enemy.isBoss) {
        this.statusSystem.applyStatus(enemy, 'hard_control_protection', {
          sourceUnitId: enemy.uid,
          guaranteed: true,
          justApplied: true,
        });
      }
    } else {
      // 轻战棋：敌方近战单位行动前 1 次免费相邻移动
      if (!enemy.moveUsed) this._autoMoveEnemy(state, enemy, activeMembers, enemyModsStart.tauntSourceId);
      if(!enemy.alive){
        this.resolveGains=null;
        this._finishActorTurn(enemy,enemy.uid);
        return this._checkWaveCleared(state);
      }
      const cancelled=interrupted && enemy.activeSkills.find(s=>s.id===interrupted);
      if (cancelled) enemy.skillCooldowns[cancelled.id]=calcBaseSkillCooldownTurns(cancelled);
      for (const sk of cancelled ? [] : enemy.activeSkills) {
        if ((enemy.skillCooldowns[sk.id] || 0) > 0) continue;
        // 沉默限制敌方法术/辅助/治疗类技能；缴械限制物理攻击技能
        const isPhysAtk =
          (sk.damageMultiplier || 0) > 0 &&
          (sk.damageType ? sk.damageType === 'physical' : !['mage', 'healer', 'support'].includes(enemy.role));
        const isSpellOrUtility = !isPhysAtk;
        if (enemyModsStart.isSilenced && isSpellOrUtility) continue;
        if (enemyModsStart.isDisarmed && isPhysAtk) continue;

        if (this._tryCastEnemySkill(state, enemy, sk, activeMembers, enemyModsStart)) {
          enemy.skillCooldowns[sk.id] = calcBaseSkillCooldownTurns(sk);
          this.lastActionSummary = `[第${this.round}回合] 敌方 ${enemy.name} 施放【${sk.name}】`;
          casted = true;
          usedSkillId = sk.id;
          usedSkillName = sk.name;
          break;
        }
      }
      if (!casted) {
        const targetMember = this._pickHeroTarget(activeMembers, enemy.preferBackRow, enemyModsStart.tauntSourceId);
        if (targetMember) {
          this._enemyDealDamage(state, enemy, targetMember, { skillMultiplier: 1.0 }, null);
          this.lastActionSummary = `[第${this.round}回合] 敌方 ${enemy.name} 攻击 ${targetMember.hero.name}`;
        } else {
          this.lastActionSummary = `[第${this.round}回合] 🌫️ 敌方 ${enemy.name} 未发现可攻击目标（隐身中）`;
        }
      }
    }

    // 步骤 8-10：更新该敌方单位状态持续时间并移除到期状态，广播回合事件
    this.resolveGains = null;
    if (enemy.stopAttack) {
      this.lastActionSummary += ' · 被盾反打断';
      enemy.stopAttack=false;
    }
    this._finishActorTurn(enemy, enemy.uid);
    this.bus.emit(Events.COMBAT_TURN, {
      round: this.round,
      turnCount: this.turnCount,
      side: 'enemy',
      actorId: enemy.uid,
      actorName: enemy.name,
      actionType: skipped ? 'skipped' : casted ? 'skill' : 'basic',
      skillId: usedSkillId,
      skillName: usedSkillName,
      actions: [...this._turnActions],
      summary: this.lastActionSummary,
    });
    if (this._checkPartyWipe(state, activeMembers, enemy.name)) return true;
    // 敌方回合内被反击等效果击杀最后一名敌人，也要立即清场
    return this._checkWaveCleared(state);
  }

  _executeHeroAction(state, member, heroStats, activeMembers, actionOrSkill, preferredTargetUid, reason, isAuto) {
    const rt = this._ensureRuntime(member.hero.id);
    const prefix = isAuto ? '【自动】' : '【手动】';
    const action =
      actionOrSkill && typeof actionOrSkill === 'object' && 'type' in actionOrSkill
        ? actionOrSkill
        : { type: actionOrSkill ? 'skill' : 'basic', skill: actionOrSkill || null };

    this._turnActions = [];
    let summary = '';
    let resolvedActionType = action.type;
    let resolvedSkillName = action.skill?.name || null;
    const reduceAllCooldowns = (turns = 1) => {
      for (const sid of Object.keys(rt.skillCooldowns)) {
        if (rt.skillCooldowns[sid] > 0) {
          rt.skillCooldowns[sid] = Math.max(0, rt.skillCooldowns[sid] - turns);
        }
      }
    };

    if (action.type === 'defend') {
      const shieldAmt = Math.max(1, Math.round((heroStats.maxHp || 100) * 0.2));
      const beforeShield=rt.shield||0;
      rt.shield = Math.min(heroStats.maxHp || shieldAmt, beforeShield + shieldAmt);
      recordShield(rt,beforeShield,null,2);
      rt.shieldTimer = Math.max(rt.shieldTimer || 0, 2);
      rt.defendTimer = 2;
      reduceAllCooldowns(1);
      gainEp(rt, EP_CONSTANTS.GAIN_DEFEND, 'action');
      this._turnActions.push({
        kind: 'defend',
        targetSide: 'hero',
        targetId: member.hero.id,
        targetName: member.hero.name,
        amount: shieldAmt,
      });
      this.bus.emit(Events.COMBAT_HEAL, {
        side: 'hero',
        casterName: member.hero.name,
        targetName: member.hero.name,
        skillName: '防御格挡',
        amount: shieldAmt,
        actualHeal: shieldAmt,
        isCrit: false,
        isShield: true,
      });
      dispatchHeroPassive(this, state, 'OnActionEnd', { member, rt, actionType: 'defend', didAttack: false });
      summary = `[第${this.round}回合] ${prefix}${member.hero.name} 🛡️防御格挡 (护盾+${shieldAmt} · 减伤40% · 技能CD-1 · EP+${EP_CONSTANTS.GAIN_DEFEND})`;
    } else if (action.type === 'focus') {
      rt.focusStacks = 1;
      reduceAllCooldowns(1);
      gainEp(rt, EP_CONSTANTS.GAIN_FOCUS, 'action');
      const healAmt = Math.max(1, Math.round((heroStats.maxHp || 100) * 0.08));
      const before = member.hero.hp;
      member.hero.hp = Math.min(heroStats.maxHp, member.hero.hp + healAmt);
      const actualHeal = Math.max(0, Math.round(member.hero.hp - before));
      this._turnActions.push({
        kind: 'focus',
        targetSide: 'hero',
        targetId: member.hero.id,
        targetName: member.hero.name,
        amount: actualHeal,
      });
      if (actualHeal > 0) {
        this.heroMeters[member.hero.id].healing += actualHeal;
        this.bus.emit(Events.COMBAT_HEAL, {
          side: 'hero',
          casterName: member.hero.name,
          targetName: member.hero.name,
          skillName: '蓄力聚能',
          amount: healAmt,
          actualHeal,
          isCrit: false,
        });
      }
      dispatchHeroPassive(this, state, 'OnActionEnd', { member, rt, actionType: 'focus', didAttack: false });
      summary = `[第${this.round}回合] ${prefix}${member.hero.name} ⚡蓄力聚能 (下击+45%伤/+20%暴 · 回血+${actualHeal} · CD-1 · EP+${EP_CONSTANTS.GAIN_FOCUS})`;
    } else if (action.type === 'item' && action.itemType && this.consumables) {
      const res = this.consumables.use(state, action.itemType);
      const itemName = res.cfg?.name || action.itemType;
      resolvedSkillName = itemName;
      this._turnActions.push({
        kind: 'item',
        targetSide: 'hero',
        targetId: member.hero.id,
        targetName: itemName,
        amount: 0,
      });
      summary = `[第${this.round}回合] ${prefix}${member.hero.name} 🧪使用【${itemName}】`;
    } else if (action.type === 'skill' && action.skill) {
      const skill = action.skill;
      const hadFocus = (rt.focusStacks || 0) > 0;
      const castResult = this._tryCastHeroSkill(state, member, heroStats, skill, activeMembers, preferredTargetUid);
      if (castResult && castResult.ok) {
        if (hadFocus && castResult.didAttack) rt.focusStacks = 0;
        const isUlt = skill.type === 'ultimate';
        let cdTurns = 0;
        if (!isUlt) {
          const baseCd = skill.isTurnCooldown ? skill.cooldownTurns ?? 1 : calcBaseSkillCooldownTurns(skill);
          const clampedCdr = clamp(heroStats.cdr || 0, 0, BALANCE_CONSTANTS.MAX_CDR);
          cdTurns = Math.max(1, Math.round(baseCd * (1 - clampedCdr)));
          rt.skillCooldowns[skill.id] = cdTurns;
          field.flush(rt);
          flushKnightPostCast(this, member, rt);
          flushAssassinPostCast(this, member, rt);
          cdTurns = rt.skillCooldowns[skill.id] ?? cdTurns;
          gainEp(rt, skill.epGain ?? EP_CONSTANTS.GAIN_SKILL, 'action');
        }
        dispatchHeroPassive(this, state, 'OnActionEnd', {
          member,
          rt,
          actionType: isUlt ? 'ultimate' : 'skill',
          skill,
          didAttack: castResult.didAttack,
          appliedDebuff: castResult.appliedDebuff,
          consumedResource:
            castResult.consumedResourceAmount > 0 ||
            (castResult.totalStatusConsumed || 0) > 0 ||
            Boolean(skill.noResourceGenOnConsume),
          consumedAmount: (castResult.consumedResourceAmount || 0) + (castResult.totalStatusConsumed || 0),
          melodyEmpowered: castResult.melodyEmpowered,
        });
        if (member.hero.characterId==='shadow_assassin') cdTurns=rt.skillCooldowns[skill.id];
        summary = isUlt
          ? `[第${this.round}回合] ${prefix}${member.hero.name} ✨施放【${skill.name}】(${reason} · 消耗 100 EP)`
          : `[第${this.round}回合] ${prefix}${member.hero.name} 施放【${skill.name}】(${reason} · CD ${cdTurns}回合)`;
      } else {
        resolvedActionType = 'basic';
        resolvedSkillName = null;
        const target = this._resolveHeroTarget(preferredTargetUid, false);
        const hit = target ? this._heroDealDamage(state, member, heroStats, target, { skillMultiplier: 1.0, sourceType: 'action' }, null) : null;
        if (hadFocus && hit) rt.focusStacks = 0;
        gainEp(rt, EP_CONSTANTS.GAIN_BASIC, 'action');
        dispatchHeroPassive(this, state, 'OnActionEnd', { member, rt, actionType: 'basic', didAttack: Boolean(hit) });
        summary = target && hit
          ? `[第${this.round}回合] ${prefix}${member.hero.name} ⚔️普攻 → ${target.name} ${hit.damage}${hit.isCrit ? ' 暴击!' : ''}`
          : `[第${this.round}回合] ${prefix}${member.hero.name} ⚔️普攻`;
      }
    } else {
      resolvedActionType = 'basic';
      resolvedSkillName = null;
      const hadFocus = (rt.focusStacks || 0) > 0;
      const target = this._resolveHeroTarget(preferredTargetUid, false);
      const hit = target ? this._heroDealDamage(state, member, heroStats, target, { skillMultiplier: 1.0, sourceType: 'action' }, null) : null;
      if (hadFocus && hit) rt.focusStacks = 0;
      gainEp(rt, EP_CONSTANTS.GAIN_BASIC, 'action');
      dispatchHeroPassive(this, state, 'OnActionEnd', { member, rt, actionType: 'basic', didAttack: Boolean(hit) });
      summary = target && hit
        ? `[第${this.round}回合] ${prefix}${member.hero.name} ⚔️普攻 → ${target.name} ${hit.damage}${hit.isCrit ? ' 暴击!' : ''} (${reason})`
        : `[第${this.round}回合] ${prefix}${member.hero.name} ⚔️普攻 (${reason})`;
    }

    this.lastActionSummary = summary;
    this.bus.emit(Events.COMBAT_TURN, {
      round: this.round,
      turnCount: this.turnCount,
      side: 'hero',
      actorId: member.hero.id,
      heroId: member.hero.id,
      actorName: member.hero.name,
      actionType: resolvedActionType,
      skillId: resolvedActionType === 'skill' ? action.skill?.id || null : null,
      skillName: resolvedSkillName,
      actions: [...this._turnActions],
      isAuto,
      summary,
    });
    return summary;
  }

  _resolveHeroTarget(preferredUid, preferBackRow = false) {
    if (preferredUid) {
      const locked = this.enemies.find((e) => e.uid === preferredUid && e.alive);
      if (locked && !isEnemyStealthed(this,locked)) return locked;
    }
    return this._pickEnemyTarget(preferBackRow);
  }

  _pickHeroTarget(activeMembers, preferBackRow = false, forcedTauntSourceId = null) {
    const aliveHeroes = activeMembers.filter((m) => m.hero.alive && !isHeroStealthed(this, m));
    const aliveClones = (this.shadowUnits || [])
      .filter((s) => s.kind === 'clone' && s.alive && s.hp > 0 && s.targetable && !isCellInSmoke(this,s.row,s.col))
      .map((s) => ({
        isShadowClone: true,
        shadow: s,
        hero: { id: s.uid, name: s.name, alive: s.alive, hp: s.hp, level: 1 },
        formation: { row: 'front', dmgTakenMul: 1, dmgDealtMul: 1 },
      }));
    const alive = [...aliveHeroes, ...aliveClones];
    if (alive.length === 0) return null;

    // 优先响应状态系统施加在敌方单位上的精确嘲讽来源，其次响应全局嘲讽状态
    if (forcedTauntSourceId) {
      const exactTaunter = aliveHeroes.find((m) => m.hero.id === forcedTauntSourceId);
      if (exactTaunter) return exactTaunter;
    }

    const taunter = aliveHeroes.find((m) => (this.heroRuntime[m.hero.id]?.tauntTimer || 0) > 0);
    if (taunter) return taunter;

    if (preferBackRow) {
      const backAlive = aliveHeroes.filter((m) => m.formation.row === 'back');
      if (backAlive.length > 0) return backAlive.sort((a, b) => a.hero.hp - b.hero.hp)[0];
      const midAlive = aliveHeroes.filter((m) => m.formation.row === 'mid');
      if (midAlive.length > 0) return midAlive.sort((a, b) => a.hero.hp - b.hero.hp)[0];
    }

    const hasFrontAlive = alive.some((m) => m.formation.row === 'front');
    const hasMidAlive = alive.some((m) => m.formation.row === 'mid');
    const weighted = alive.map((m) => {
      const stats = m.isShadowClone ? null : this.statSystem.getHeroStats(m.hero.id);
      let weight = m.isShadowClone ? 1.8 : stats ? stats.threat : 1;
      if (hasFrontAlive) {
        if (m.formation.row === 'mid') weight *= 0.45;
        else if (m.formation.row === 'back') weight *= 0.2;
      } else if (hasMidAlive && m.formation.row === 'back') {
        weight *= 0.35;
      }
      return { item: m, weight };
    });
    const picked = this.rng.weightedPick(weighted);
    return picked ? picked.item : alive[0];
  }

  _pickEnemyTarget(preferBackRow = false) {
    const alive = this.enemies.filter(e => e.alive && !isEnemyStealthed(this,e));
    if (alive.length === 0) return null;

    if (preferBackRow) {
      const backAlive = alive.filter((e) => e.formation.row === 'back');
      if (backAlive.length > 0) {
        const healer = backAlive.find((e) => e.role === 'healer');
        return healer || backAlive.sort((a, b) => a.hp - b.hp)[0];
      }
    }

    const hasFrontAlive = alive.some((e) => e.formation.row === 'front');
    const hasMidAlive = alive.some((e) => e.formation.row === 'mid');
    const weighted = alive.map((e) => {
      let weight = e.threat || 1;
      if (hasFrontAlive) {
        if (e.formation.row === 'mid') weight *= 0.48;
        else if (e.formation.row === 'back') weight *= 0.22;
      } else if (hasMidAlive && e.formation.row === 'back') {
        weight *= 0.35;
      }
      return { item: e, weight };
    });
    const picked = this.rng.weightedPick(weighted);
    return picked ? picked.item : alive[0];
  }

  /**
   * 4×5 轻战棋：技能结算后的统一位移执行（击退/拉拽/冲锋/换位）。
   * 伤害与状态已由技能本体结算；这里只处理坐标变化与碰撞。
   */
  _applySkillGridEffects(state, { casterSide, casterMember = null, casterStats = null, casterEnemy = null, skill, activeMembers, preferredTargetUid = null, tauntSourceId = null }) {
    const effects = getGridEffectsForSkill(skill?.id);
    if (!effects.length) return [];
    const casterId = casterSide === 'hero' ? casterMember?.hero?.id : casterEnemy?.uid;
    if (!casterId) return [];
    this._syncGrid(state, activeMembers);
    const results = [];

    const resolveTargets = () => {
      if (casterSide === 'hero') {
        return resolveHeroGridTargets(this, activeMembers, casterMember, skill, preferredTargetUid).targets;
      }
      return resolveEnemyGridTargets(this, activeMembers, casterEnemy, skill, tauntSourceId).targets.map((m) => {
        const rt = this._ensureRuntime(m.hero.id);
        return { side: 'hero', id: m.hero.id, row: rt.gridRow, col: rt.gridCol };
      });
    };

    const source = casterSide === 'hero'
      ? { side: 'hero', id: casterId, member: casterMember, stats: casterStats, enemy: null }
      : { side: 'enemy', id: casterId, member: null, stats: null, enemy: casterEnemy };

    for (const fx of effects) {
      const descriptors = resolveTargets();
      if (!descriptors.length) continue;
      if (fx.mode === 'push' || fx.mode === 'pull') {
        for (const t of descriptors) {
          const disp = resolveDisplacement(this, activeMembers, {
            actorSide: casterSide,
            actorId: casterId,
            targetSide: t.side,
            targetId: t.id,
            mode: fx.mode,
            distance: fx.distance ?? 1,
            direction: fx.direction || null,
          });
          if (!disp.ok) continue;
          const collisionDamage = this._applyGridCollision(state, source, skill, disp);
          this._recordGridEvent({
            kind: fx.mode,
            source: { side: casterSide, id: casterId },
            target: { side: t.side, id: t.id },
            moved: disp.moved,
            path: disp.path,
            collided: disp.collided,
            collisionDamage,
          });
          results.push(disp);
        }
      } else if (fx.mode === 'charge' || fx.mode === 'swap') {
        const t = descriptors[0];
        const disp = resolveDisplacement(this, activeMembers, {
          actorSide: casterSide,
          actorId: casterId,
          targetSide: t.side,
          targetId: t.id,
          mode: fx.mode,
          distance: fx.distance ?? 1,
          direction: fx.direction || null,
        });
        if (!disp.ok) continue;
        const collisionDamage = this._applyGridCollision(state, source, skill, disp);
        this._recordGridEvent({
          kind: fx.mode,
          source: { side: casterSide, id: casterId },
          target: { side: t.side, id: t.id },
          moved: disp.moved,
          path: disp.path,
          collided: disp.collided,
          collisionDamage,
        });
        results.push(disp);
      }
    }
    return results;
  }

  /** 碰撞结算：被强制位移单位 + 被撞敌方单位受到施法者固定比例碰撞伤害，并附加 1 回合【失衡】 */
  _applyGridCollision(state, source, skill, disp) {
    if (!disp?.collided) return 0;
    const hit = disp.collided;
    const isSelfCharge = disp.mode === 'charge' && hit.side === source.side && hit.id === source.id;
    const targets = new Map();
    // 主动冲锋（charge）到达目标面前停步不应反伤施法者自身；仅敌方阻挡者承受冲撞伤害
    if (!isSelfCharge) {
      targets.set(`${hit.side}:${hit.id}`, { side: hit.side, id: hit.id });
    }
    if (hit.blocker && (!isSelfCharge || hit.blocker.side !== source.side)) {
      targets.set(`${hit.blocker.side}:${hit.blocker.id}`, { side: hit.blocker.side, id: hit.blocker.id });
    }
    if (targets.size === 0) return 0;
    const sourcePower = source.side === 'hero'
      ? Math.max(source.stats?.atk || 0, source.stats?.def || 0, 10)
      : Math.max(source.enemy?.atk || 0, 10);
    const amount = Math.max(1, Math.round(sourcePower * COLLISION_DAMAGE_RATIO));
    for (const target of targets.values()) {
      this._applyCollisionHit(state, source, skill, target.side, target.id, amount);
    }
    return amount;
  }

  _applyCollisionHit(state, source, skill, targetSide, targetId, amount) {
    if (targetSide === 'enemy') {
      const enemy = this.enemies.find((e) => e.uid === targetId && e.alive);
      if (!enemy) return;
      if (source.side === 'hero' && source.member && source.stats) {
        this._heroDealDamage(
          state,
          source.member,
          source.stats,
          enemy,
          {
            fixedDamage: amount,
            damageType: 'physical',
            element: 'none',
            sourceType: 'collision',
            skillName: '碰撞',
          },
          null
        );
      } else {
        const {actual:dealt} = this._applyEnemyDamage(state,enemy,amount,null,true);
        this._turnActions?.push({
          kind: 'damage', targetSide: 'enemy', targetId: enemy.uid, targetName: enemy.name, amount: dealt, note: '碰撞',
        });
        if (enemy.hp <= 0) this._handleEnemyKilled(state, enemy);
      }
      if (enemy.alive) {
        this.statusSystem.applyStatus(enemy, COLLISION_STATUS_ID, {
          sourceUnitId: source.id,
          casterStats: source.stats || enemy,
          targetStats: enemy,
          duration: COLLISION_STATUS_DURATION,
          guaranteed: true,
          skillId: skill?.id,
          skillName: '碰撞',
        });
      }
      return;
    }

    const activeMembers = this.party.getActiveMembers(state);
    const target = activeMembers.find((m) => m.hero.id === targetId && m.hero.alive);
    if (!target) return;
    const stats = this.statSystem.getHeroStats(targetId);
    this._applyFinalHeroDamage(state, target, stats, amount, '碰撞', false);
    if (target.hero.alive) {
      this.statusSystem.applyStatus(target.hero, COLLISION_STATUS_ID, {
        sourceUnitId: source.id,
        casterStats: source.stats || null,
        targetStats: stats || {},
        duration: COLLISION_STATUS_DURATION,
        guaranteed: true,
        skillId: skill?.id,
        skillName: '碰撞',
      });
    }
  }

  /**
   * 技能瞄准预览（纯查询，不改变战斗状态）：
   * 返回施法者/目标/范围格/实际影响目标/位移落点与碰撞预览。
   */
  getSkillGridPreview(state, skillId, targetEnemyUid = null, allyId = null) {
    const activeMembers = this.party.getActiveMembers(state);
    const actorId = this.activeTurnActor?.side === 'hero' ? this.activeTurnActor.id : null;
    const member = activeMembers.find((m) => m.hero.id === actorId && m.hero.alive) || activeMembers.find((m) => m.hero.alive);
    if (!member || !skillId) return { ok: false, reason: '当前没有可行动英雄' };
    const equipped = this.statSystem.getEquippedActiveSkills(member.hero);
    const ult = this.statSystem.getEquippedUltimateSkill(member.hero);
    const skill = equipped.find((s) => s.id === skillId) || (ult && ult.id === skillId ? ult : null);
    if (!skill) return { ok: false, reason: '技能未装备' };
    this._syncGrid(state, activeMembers);
    const units = collectUnits(this, activeMembers);
    const caster = findUnit(units, 'hero', member.hero.id) || { side: 'hero', id: member.hero.id, row: 1, col: 1, facing: ALLY_FACING };
    if(skill.field){
      const p=fieldPreview(this,activeMembers,member,skill,targetEnemyUid);
      return p.code==='target_out_of_range'?{...p,ok:true}:p;
    }
    const spec = getGridShapeSpec(skill);
    const hostile = ['single_enemy', 'all_enemies', 'front_row', 'back_row_single', 'back_row', 'row_enemies', 'column_enemies', 'same_column', 'chain_enemies'].includes(skill.targetType);

    if (hostile) {
      const rangeInfo = checkHeroSkillRange(this, activeMembers, member, skill, targetEnemyUid || null);
      const meta = describeSkillGridMeta(skill);
      const gridRes = resolveHeroGridTargets(this, activeMembers, member, skill, targetEnemyUid || (skillId === 'sa_t4' ? null : this.selectedTargetEnemyUid) || null);
      const targetDescriptors = gridRes.targets;
      const primary = gridRes.primary || targetDescriptors[0] || null;
      let displacement = skillId === 'sk_i4' ? centerCharge(this,activeMembers,member) : null;
      const fx = getGridEffectsForSkill(skill.id)[0];
      if (fx && primary && rangeInfo.anyInRange) {
        const targetId = primary.id;
        const preview = previewDisplacement(this, activeMembers, {
          actorSide: 'hero',
          actorId: member.hero.id,
          targetSide: 'enemy',
          targetId,
          mode: fx.mode,
          distance: fx.distance ?? 1,
          direction: fx.direction || null,
        });
        if (preview.ok) {
          displacement = {
            mode: fx.mode,
            path: preview.path || [],
            moved: preview.moved || [],
            displaced: preview.displaced || null,
            collided: preview.collided || null,
          };
        }
      }
      return {
        ok: true,
        skillId,
        shape: gridRes.shape,
        meta,
        range: rangeInfo.range,
        rangeInfo,
        inRangeCells: rangeInfo.inRangeCells || [],
        inRangeEnemyIds: rangeInfo.inRangeEnemyIds || [],
        caster: { row: caster.row, col: caster.col, facing: caster.facing },
        center: gridRes.anchor || (primary ? { row: primary.row, col: primary.col } : null),
        cells: rangeInfo.anyInRange ? (gridRes.cells || []).map((c) => ({ row: c.row, col: c.col })) : [],
        areaCells: rangeInfo.anyInRange ? (gridRes.cells || []).map((c) => ({ row: c.row, col: c.col })) : [],
        targets: rangeInfo.anyInRange ? targetDescriptors.map((t) => ({ side: t.side, id: t.id, row: t.row, col: t.col })) : [],
        targetUid: primary?.id || null,
        displacement,
      };
    }

    // 友方/自身技能预览：自身或「身后同行」友方
    let cells = [{ row: caster.row, col: caster.col }];
    let targets = [{ side: 'hero', id: member.hero.id, row: caster.row, col: caster.col }];
    if (spec.shape === 'behind' || spec.shape === 'front') {
      cells = shapeCells(spec.shape, caster, {
        facing: caster.facing,
        steps: spec.steps ?? 1,
        sameRow: spec.sameRow !== false,
      });
      const keys = new Set(cells.map((c) => cellKey(c.row, c.col)));
      const shaped = units.filter((u) => u.side === 'hero' && u.id !== member.hero.id && keys.has(cellKey(u.row, u.col)));
      if (shaped.length) {
        targets = shaped.map((u) => ({ side: 'hero', id: u.id, row: u.row, col: u.col }));
      } else {
        targets = [];
      }
    }
    return {
      ok: true,
      skillId,
      shape: spec.shape,
      caster: { row: caster.row, col: caster.col, facing: caster.facing },
      center: { row: caster.row, col: caster.col },
      cells,
      areaCells: cells,
      targets,
      targetUid: allyId || null,
      displacement: null,
    };
  }

  /**
   * 汇总指定英雄全部已装技能（主动 + 终极）的实时可用性与不可释放原因（射程/冷却/资源/控制等）
   */
  getHeroSkillAvailabilityMap(state, heroId) {
    const activeMembers = this.party.getActiveMembers(state);
    const member = activeMembers.find((m) => m.hero.id === heroId);
    if (!member) return {};
    this._syncGrid(state, activeMembers);
    const equipped = this.statSystem.getEquippedActiveSkills(member.hero);
    const ult = this.statSystem.getEquippedUltimateSkill(member.hero);
    const all = ult ? [...equipped, ult] : [...equipped];
    const map = {};
    for (const sk of all) {
      const legal = canHeroCastSkill(this, state, member, sk, null);
      const meta = describeSkillGridMeta(sk);
      map[sk.id] = {
        ok: Boolean(legal.ok),
        code: legal.code || (legal.ok ? 'ready' : 'blocked'),
        reason: legal.reason || '',
        range: legal.range??meta.range,
        rangeLabel: legal.range?'射程'+legal.range+'格':meta.rangeLabel,
        shapeLabel: meta.shapeLabel,
        displaceLabel: meta.displaceLabel,
        minDist: legal.rangeInfo?.minDist ?? null,
      };
    }
    return map;
  }

  /**
   * V8.0 标准 12 步技能施放管线：校验合法性 → 扣除 EP/资源 → 统一效果注册表执行
   */
  _tryCastHeroSkill(state, member, heroStats, skill, activeMembers, preferredTargetUid = null) {
    const legal = canHeroCastSkill(this, state, member, skill, preferredTargetUid);
    if(legal.ok&&skill.field)return field.cast(this,member,skill,legal);
    if (!legal.ok) return { ok: false, code: legal.code, reason: legal.reason };

    const rt = this._ensureRuntime(member.hero.id);
    if (skill.type === 'ultimate') {
      const epCost = skill.epCost ?? EP_CONSTANTS.ULTIMATE_COST;
      if (consumeEp(rt, epCost) < epCost) return { ok: false, reason: '终极能量不足' };
    }
    const consumedResourceAmount = skill.resourceCost ? consumeResource(rt, skill.resourceCost) : 0;

    const effRes = executeSkillEffects(this, state, {
      member,
      heroStats,
      rt,
      skill,
      activeMembers,
      preferredEnemyUid: preferredTargetUid,
      consumedResourceAmount,
    });

    // 轻战棋：技能结算后执行击退/拉拽/冲锋/换位与碰撞
    this._applySkillGridEffects(state, {
      casterSide: 'hero',
      casterMember: member,
      casterStats: heroStats,
      skill,
      activeMembers,
      preferredTargetUid,
    });
  
    return {
      ok: true,
      consumedResourceAmount,
      ...effRes,
    };
  }

  _applyHeroHeal(state, casterMember, casterStats, targetMember, skill) {
    const targetStats = this.statSystem.getHeroStats(targetMember.hero.id);
    if (!targetStats || !targetMember.hero.alive) return 0;
    const res = calcHeal(casterStats, targetStats, skill, this.rng);
    // 重伤减疗修正（StatusSystem 统一结算）
    const targetStatusMods = this.statusSystem.getEffectiveModifiers(targetMember.hero.id);
    const healPenaltyMul = Math.max(0.1, 1 - (targetStatusMods.healingReceivedDownPct || 0));
    const amount = Math.max(0, Math.round(res.amount * healPenaltyMul * (this.heroRuntime[targetMember.hero.id]?.field?.recovery?1.2:1)));
    const before = targetMember.hero.hp;
    targetMember.hero.hp = Math.min(targetStats.maxHp, targetMember.hero.hp + amount);
    const actualHeal = Math.max(0, Math.round(targetMember.hero.hp - before));
    const overheal = Math.max(0, amount - actualHeal);

    this._ensureRuntime(casterMember.hero.id);
    this.heroMeters[casterMember.hero.id].healing += actualHeal;
    this.heroMeters[casterMember.hero.id].overheal = (this.heroMeters[casterMember.hero.id].overheal || 0) + overheal;

    if (this._turnActions) {
      this._turnActions.push({
        kind: 'heal',
        targetSide: 'hero',
        targetId: targetMember.hero.id,
        targetName: targetMember.hero.name,
        amount: actualHeal,
        isCrit: res.isCrit,
      });
    }

    this.bus.emit(Events.COMBAT_HEAL, {
      side: 'hero',
      casterName: casterMember.hero.name,
      targetName: targetMember.hero.name,
      skillName: skill.name,
      amount,
      actualHeal,
      isCrit: res.isCrit,
    });
    return actualHeal;
  }

  _applyHeroShieldValue(targetMember, casterMember, amount, durationTurns = 3, skillName = '护盾', copied = false) {
    const targetStats = this.statSystem.getHeroStats(targetMember.hero.id);
    if (!targetStats || !targetMember.hero.alive || amount <= 0) return 0;
    const casterStats = this.statSystem.getHeroStats(casterMember.hero.id);
    const shieldPowerMul = copied ? 1 : 1 + (casterStats?.shieldPower || 0);
    const rt = this._ensureRuntime(targetMember.hero.id);
    const previous = rt.shield || 0;
    const finalAmount = Math.min(targetStats.maxHp-previous,Math.max(1,Math.round(amount*shieldPowerMul)));
    if (finalAmount<=0) return 0;
    rt.shield = Math.min(targetStats.maxHp || finalAmount, (rt.shield || 0) + finalAmount);
    recordShield(rt,previous,casterMember.hero.characterId==='shield_knight' ? casterMember.hero.id : null,durationTurns);
    rt.shieldTimer = Math.max(rt.shieldTimer || 0, Math.max(1, durationTurns));

    if (this._turnActions) {
      this._turnActions.push({
        kind: 'shield',
        targetSide: 'hero',
        targetId: targetMember.hero.id,
        targetName: targetMember.hero.name,
        amount: finalAmount,
      });
    }

    this.bus.emit(Events.SHIELD_APPLIED, {
      side: 'hero',
      casterId: casterMember.hero.id,
      casterName: casterMember.hero.name,
      targetId: targetMember.hero.id,
      targetName: targetMember.hero.name,
      skillName,
      amount: finalAmount,
      totalShield: rt.shield,
      durationTurns: rt.shieldTimer,
    });

    this.bus.emit(Events.COMBAT_HEAL, {
      side: 'hero',
      casterName: casterMember.hero.name,
      targetName: targetMember.hero.name,
      skillName,
      amount: finalAmount,
      actualHeal: finalAmount,
      isCrit: false,
      isShield: true,
    });
    return finalAmount;
  }

  // 敌方扣血和输出统计只在此处发生。击杀、吸血、触发器仍由各攻击路径处理。
  _applyEnemyDamage(state, enemy, amount, heroId, bypassShield = false) {
    const extra=(enemy.marks?.wet?.count||0)*.06+(enemy.marks?.flaw?.count||0)*.05;
    const raw = enemy.alive ? Math.max(0, extra?Math.round(amount*(1+extra)):amount) : 0;
    const absorbed = bypassShield ? 0 : Math.min(enemy.shield || 0, raw);
    if (absorbed) enemy.shield -= absorbed;
    const actual = Math.min(enemy.hp, raw - absorbed);
    enemy.hp -= actual;
    const effective = actual + absorbed;
    const overkill = Math.max(0,raw - effective);
    const t = state.statsTracker;
    t.totalDamageDealt += effective;
    t.totalHpDamage = (t.totalHpDamage || 0) + actual;
    t.totalShieldDamage = (t.totalShieldDamage || 0) + absorbed;
    t.totalOverkill = (t.totalOverkill || 0) + overkill;
    if (heroId) {
      this._ensureRuntime(heroId);
      const meter = this.heroMeters[heroId];
      meter.damage += effective;
      meter.hpDamage = (meter.hpDamage || 0) + actual;
      meter.shieldDamage = (meter.shieldDamage || 0) + absorbed;
      meter.overkill = (meter.overkill || 0) + overkill;
    }
    return {actual,absorbed,overkill,effective};
  }

  _heroDealDamage(state, member, heroStats, enemy, opts, skill) {
    if (!enemy || !enemy.alive) return null;
    const rt = this._ensureRuntime(member.hero.id);
    const rtMods = computeHeroRuntimeModifiers(rt, this.statusSystem, member.hero.id);
    const enemyDebuffs = computeEnemyDebuffModifiers(enemy, this.statusSystem);
    const { passive, mods: passiveMods } = getHeroPassiveMeta(member.hero);
    const charId = member.hero.characterId || member.hero.classId;
    const isBasic = !skill && (opts?.sourceType || 'action') === 'action';

    const focusMul = (rt.focusStacks || 0) > 0 && opts?.sourceType !== 'counter' ? 1.45 : 1.0;
    const enemyHpRatio = enemy.hp / Math.max(1, enemy.maxHp);

    // 数据驱动被动伤害修正（不含旧 21 分支共振）
    let passiveDmgMul = (1 + rtMods.dmgAmp) * Math.max(0.25, 1 - (rtMods.dmgDealtDownPct || 0));
    let extraCritRate = ((rt.focusStacks || 0) > 0 && opts?.sourceType !== 'counter' ? 0.2 : 0) + rtMods.critRateFlat;
    let extraCritDmg = 0;

    if (isBasic&&rt.field)return field.basic(this,member,enemy);
    if (charId === 'shadow_assassin') {
      const saMods = getAssassinStatModifiers(member.hero, rt);
      extraCritRate += saMods.critRateFlat;
      extraCritDmg += saMods.critDmgFlat;
      if (saMods.atkPct > 0) passiveDmgMul *= 1 + saMods.atkPct;
    } else if (charId === 'frost_mage' && (passiveMods.critBonus || 0) > 0) {
      extraCritDmg += passiveMods.critBonus;
    } else if (charId === 'thunder_mage' && (passiveMods.fullChargeCrit || 0) > 0 && getResource(rt) >= 3) {
      extraCritRate += passiveMods.fullChargeCrit;
    } else if (charId === 'curse_warlock' && (passiveMods.dmgPerDebuff || 0) > 0 && enemyDebuffs.activeDebuffCount > 0) {
      passiveDmgMul *= 1 + Math.min(4, enemyDebuffs.activeDebuffCount) * passiveMods.dmgPerDebuff;
    }

    const effAttacker = {
      ...heroStats,
      atk: Math.round((heroStats.atk || 1) * (1 + rtMods.atkPct) * Math.max(0.25, 1 - (rtMods.atkDownPct || 0))),
      magicAtk: Math.round((heroStats.magicAtk || heroStats.atk || 1) * (1 + rtMods.magicAtkPct) * Math.max(0.25, 1 - (rtMods.atkDownPct || 0))),
      def: Math.round((heroStats.def || 1) * (1 + rtMods.defPct)),
      critRate: clamp((heroStats.critRate || 0) + extraCritRate, 0, BALANCE_CONSTANTS.MAX_CRIT_RATE),
      critDmg: (heroStats.critDmg || 1.5) + extraCritDmg,
    };

    const defender = {
      ...enemy,
      def: Math.max(0, (enemy.def || 0) * (1 - enemyDebuffs.defDownPct)),
      magicDef: Math.max(0, (enemy.magicDef || enemy.def || 0) * (1 - enemyDebuffs.magicDefDownPct)),
    };

    const charCfg = CHARACTERS[charId];
    const resolvedDamageType =
      opts?.damageType || skill?.damageType || (charCfg?.damageType === 'magic' ? 'magic' : 'physical');
    const resolvedElement = opts?.element || skill?.element || 'none';
    const basicMagicScale = 1.0;

    const res = calcDamage(
      effAttacker,
      defender,
      {
        ...opts,
        damageType: resolvedDamageType,
        element: resolvedElement,
        skillMultiplier: (opts?.skillMultiplier ?? 1.0) * basicMagicScale,
        armorPen: clamp((opts?.armorPen || 0), 0, 0.85),
        attackerDmgMul: member.formation.dmgDealtMul * focusMul * passiveDmgMul,
        defenderTakenMul: enemy.formation.dmgTakenMul * (1 + enemyDebuffs.dmgTakenUpPct),
        attackerLevel: member.hero.level,
        defenderLevel: enemy.level,
        defenderHpRatio: enemyHpRatio,
      },
      this.rng
    );

    // V8.0 元素反应预留接口调用（reactionsEnabled=false 时严格零副作用）
    const reactionResult = resolveElementReaction({
      source: member,
      target: enemy,
      incomingElement: resolvedElement,
      actionContext: {
        skillId: skill?.id || null,
        damageType: resolvedDamageType,
        baseDamage: res.damage,
        sourceType: opts?.sourceType || 'action',
      },
    });
    res.element = resolvedElement;
    res.reaction = reactionResult;
    // 碰撞等固定比例伤害：跳过暴击/随机浮动/被动增伤，仅保留护盾与受击链路
    if (opts?.fixedDamage != null) {
      res.damage = Math.max(0, Math.round(opts.fixedDamage));
      res.isCrit = false;
      res.crit = false;
      res.lifestealHeal = 0;
    }

    const {actual,absorbed,overkill} = this._applyEnemyDamage(state,enemy,res.damage,member.hero.id);
    Object.assign(res,{actual,absorbed,overkill,effective:actual+absorbed,damage:actual+absorbed+overkill});
    if (absorbed && !enemy.shield) {
      this.bus.emit(Events.SHIELD_BROKEN, {
        side:'enemy', targetId:enemy.uid, targetName:enemy.name, absorbed, killer:member.hero.name,
      });
    }

    if (res.lifestealHeal > 0) {
      const healFactor = Math.max(0.1, 1 - (rtMods.healingReceivedDownPct || 0));
      const lsHeal = Math.max(0, Math.round(res.lifestealHeal * healFactor));
      member.hero.hp = Math.min(heroStats.maxHp, member.hero.hp + lsHeal);
      this.heroMeters[member.hero.id].healing += lsHeal;
    }

    if (this._turnActions) {
      this._turnActions.push({
        kind: 'damage',
        targetSide: 'enemy',
        targetId: enemy.uid,
        targetName: enemy.name,
        amount: actual, absorbed, overkill,
        isCrit: res.isCrit,
        element: resolvedElement,
      });
    }

    this.bus.emit(skill ? Events.COMBAT_SKILL : Events.COMBAT_HIT, {
      source: 'hero',
      heroId: member.hero.id,
      heroName: member.hero.name,
      target: enemy.name,
      targetId: enemy.uid,
      skillName: skill ? skill.name : opts?.skillName || (opts?.sourceType === 'counter' ? '血怒反击' : null),
      damage: actual + absorbed, actual, absorbed, overkill,
      damageType: resolvedDamageType,
      element: resolvedElement,
      isCrit: res.isCrit,
    });

    const assassinAction = charId === 'shadow_assassin' && (opts?.sourceType || 'action') === 'action';
    if (enemy.hp <= 0) {
      this._handleEnemyKilled(state, enemy);
      dispatchHeroPassive(this, state, 'OnKill', { member, rt, enemy });
    }
    if (assassinAction) {
      onAssassinDealDamage(this, state, member, heroStats, rt, enemy, { isShadow: false, deferCdr: Boolean(skill) });
    }
    return res;
  }

  _tryCastEnemySkill(state, enemy, skill, activeMembers, enemyMods = null) {
    const aliveAllies = this.enemies.filter((e) => e.alive);
    const aliveHeroes = activeMembers.filter((m) => m.hero.alive);
    const tauntSourceId = enemyMods?.tauntSourceId || null;

    if (skill.targetType === 'lowest_ally') {
      const injured = aliveAllies
        .map((e) => ({ unit: e, ratio: e.hp / e.maxHp }))
        .sort((a, b) => a.ratio - b.ratio)[0];
      if (!injured || injured.ratio >= 0.88) return false;
      this._applyEnemyHeal(enemy, injured.unit, skill);
      return true;
    }

    if (skill.targetType === 'all_allies') {
      const anyInjured = aliveAllies.some((e) => e.hp / e.maxHp < 0.88);
      if (!anyInjured) return false;
      for (const ally of aliveAllies) {
        this._applyEnemyHeal(enemy, ally, skill);
      }
      return true;
    }

    if (aliveHeroes.length === 0) return false;

    // 4×5 轻战棋：敌方技能同样走网格范围（前排整列/九宫/十字/后排单体等）
    const resolved = resolveEnemyGridTargets(this, activeMembers, enemy, skill, tauntSourceId);
    const targets = resolved.targets || [];
    if (!targets.length) return false;
    if (resolved.shape === 'all' || skill.targetType === 'all_enemies' || targets.length > 1) {
      for (const m of targets) {
        if (enemy.stopAttack || !enemy.alive) break;
        this._enemyDealDamage(
          state,
          enemy,
          m,
          { skillMultiplier: skill.damageMultiplier || 1.0, armorPen: skill.armorPen || 0 },
          skill
        );
      }
      this._applySkillGridEffects(state, { casterSide: 'enemy', casterEnemy: enemy, skill, activeMembers, tauntSourceId });
      return true;
    }

    const target = targets[0];
    const hit = this._enemyDealDamage(
      state,
      enemy,
      target,
      {
        skillMultiplier: skill.damageMultiplier || 1.0,
        defScaling: skill.defScaling || 0,
        armorPen: skill.armorPen || 0,
      },
      skill
    );
    if (hit && skill.targetType === 'self_heal' && skill.healRatio > 0 && (enemy.healBlockTimer || 0) <= 0) {
      enemy.hp = Math.min(enemy.maxHp, enemy.hp + Math.round(hit.damage * skill.healRatio));
    }
    this._applySkillGridEffects(state, { casterSide: 'enemy', casterEnemy: enemy, skill, activeMembers, tauntSourceId });
    return true;
  }

  _applyEnemyHeal(caster, target, skill) {
    if ((target.healBlockTimer || 0) > 0) {
      this.bus.emit(Events.COMBAT_HEAL, {
        side: 'enemy',
        casterName: caster.name,
        targetName: target.name,
        skillName: skill.name,
        amount: 0,
        actualHeal: 0,
        isCrit: false,
        blocked: true,
      });
      return;
    }
    const res = calcHeal(caster, target, skill, this.rng);
    const targetMods = this.statusSystem.getEffectiveModifiers(target.uid);
    const healFactor = Math.max(0.1, 1 - (targetMods.healingReceivedDownPct || 0));
    const adjustedHeal = Math.max(0, Math.round(res.amount * healFactor));
    const before = target.hp;
    target.hp = Math.min(target.maxHp, target.hp + adjustedHeal);
    const actualHeal = Math.max(0, Math.round(target.hp - before));

    if (this._turnActions) {
      this._turnActions.push({
        kind: 'heal',
        targetSide: 'enemy',
        targetId: target.uid,
        targetName: target.name,
        amount: actualHeal,
        isCrit: res.isCrit,
      });
    }

    this.bus.emit(Events.COMBAT_HEAL, {
      side: 'enemy',
      casterName: caster.name,
      targetName: target.name,
      skillName: skill.name,
      amount: res.amount,
      actualHeal,
      isCrit: res.isCrit,
    });
  }

  /**
   * 英雄承受最终伤害（含护盾吸收、实际损血产怒、受击 EP、免死保护）
   */
  _applyFinalHeroDamage(state, targetMember, heroStats, rawDamage, killerLabel, isRedirected = false) {
    const rt = this._ensureRuntime(targetMember.hero.id);
    let incoming = Math.max(0, Math.round(rawDamage));
    let absorbed = 0;
    if (rt.shield > 0 && incoming > 0) {
      absorbed = Math.min(rt.shield, incoming);
      rt.shield -= absorbed;
      incoming -= absorbed;
      absorbLight(this,state,rt,absorbed);
      this.heroMeters[targetMember.hero.id].shieldAbsorbed =
        (this.heroMeters[targetMember.hero.id].shieldAbsorbed || 0) + absorbed;
      if (rt.shield <= 0) {
        rt.shield = 0;
        rt.shieldTimer = 0;
        this.bus.emit(Events.SHIELD_BROKEN, {
          side: 'hero',
          targetId: targetMember.hero.id,
          targetName: targetMember.hero.name,
          absorbed,
          killer: killerLabel,
        });
      }
    }


    const hpBefore = targetMember.hero.hp;
    let nextHp = rt.absolute || rt.field?.unyielding ? Math.max(1,hpBefore-incoming) : hpBefore-incoming;
    let deathPrevented = false;
    // 免死保护：每场战斗每名角色至多触发 1 次
    if (nextHp <= 0 && (rt.deathPreventionTimer || 0) > 0 && !this.deathPreventedOnce?.[targetMember.hero.id]) {
      nextHp = 1;
      rt.deathPreventionTimer = 0;
      this.deathPreventedOnce = this.deathPreventedOnce || {};
      this.deathPreventedOnce[targetMember.hero.id] = true;
      deathPrevented = true;
    }

    targetMember.hero.hp = Math.max(0, nextHp);
    const hpLost = Math.max(0, hpBefore - targetMember.hero.hp);
    this.heroMeters[targetMember.hero.id].taken += hpLost;
    if (isRedirected) {
      this.heroMeters[targetMember.hero.id].redirected =
        (this.heroMeters[targetMember.hero.id].redirected || 0) + hpLost + absorbed;
    }

    // 每行动周期首次受敌方伤害获得 5 EP；触发受击核心被动（护盾吸收不产怒）
    if (hpLost > 0 || absorbed > 0) {
      gainEp(rt, EP_CONSTANTS.GAIN_DAMAGE_TAKEN, 'damage_taken');
      dispatchHeroPassive(this, state, 'OnDamageTaken', {
        member: targetMember,
        rt,
        hpLost,
        absorbed,
        maxHp: heroStats.maxHp || 100,
      });
    }

    if (targetMember.hero.hp <= 0 && targetMember.hero.alive) {
      targetMember.hero.alive = false;
      onAssassinOwnerDied(this, targetMember.hero.id);
      this.statusSystem.clearUnitStatuses(targetMember.hero.id, 'unit_died');
      state.statsTracker.heroDeaths += 1;
      this.bus.emit(Events.COMBAT_HERO_DEATH, {
        heroId: targetMember.hero.id,
        heroName: targetMember.hero.name,
        killer: killerLabel,
      });
    }
    return { incoming: hpLost, absorbed, deathPrevented };
  }

  _enemyDealDamage(state, enemy, targetMember, opts, skill) {
    if(!enemy.alive)return null;
    if((enemy.marks?.mist||this.statusSystem.hasStatus(enemy.uid,'gunblade_imbalance'))&&this.rng.chance(.3)){
      this._turnActions?.push({kind:'miss',targetSide:'hero',targetId:targetMember.hero.id,amount:0,note:'失手'});
      return {damage:0,miss:true,lifestealHeal:0};
    }
    if (targetMember?.isShadowClone && targetMember.shadow) {
      const enemyDebuffs = computeEnemyDebuffModifiers(enemy, this.statusSystem);
      const raw = Math.max(
        1,
        Math.round((enemy.atk || 10) * (opts?.skillMultiplier || 1) * (1 - (enemyDebuffs.atkDownPct || 0)) * DAMAGE_SCALE)
      );
      return damageShadowClone(this, state, targetMember.shadow, raw, enemy);
    }
    const heroStats = this.statSystem.getHeroStats(targetMember.hero.id);
    if (!heroStats || !targetMember.hero.alive) return null;
    if (targetMember.hero.characterId === 'shadow_assassin') {
      onAssassinDamageTaken(this, targetMember);
    }

    const rt = this._ensureRuntime(targetMember.hero.id);
    const rtMods = computeHeroRuntimeModifiers(rt, this.statusSystem, targetMember.hero.id);
    const enemyDebuffs = computeEnemyDebuffModifiers(enemy, this.statusSystem);

    const attacker = {
      ...enemy,
      atk: Math.max(1, (enemy.atk || 1) * (1 - enemyDebuffs.atkDownPct)),
      magicAtk: Math.max(1, (enemy.magicAtk || enemy.atk || 1) * (1 - enemyDebuffs.atkDownPct)),
    };
    const instinct = getAssassinStatModifiers(targetMember.hero, rt);
    const defender = {
      ...heroStats,
      def: Math.round((heroStats.def || 1) * (1 + instinct.defPct) * (1 + rtMods.defPct) * Math.max(0.25, 1 - (rtMods.defDownPct || 0))),
      magicDef: Math.round((heroStats.magicDef || heroStats.def || 1) * (1 + instinct.magicDefPct) * (1 + rtMods.magicDefPct) * Math.max(0.25, 1 - (rtMods.magicDefDownPct || 0))),
      dmgReduction: clamp((heroStats.dmgReduction || 0) + rtMods.dmgReductionFlat, 0, BALANCE_CONSTANTS.MAX_DMG_REDUCTION),
    };

    const res = calcDamage(
      attacker,
      defender,
      {
        ...opts,
        attackerDmgMul: enemy.formation.dmgDealtMul * (1 - enemyDebuffs.dmgDealtDownPct) * (enemy.marks?.weaken ? .8:1),
        defenderTakenMul: targetMember.formation.dmgTakenMul * (1-field.defense(this,targetMember)) * ((rt.defendTimer || 0) > 0 ? 0.6 : 1.0) * (1 + (rtMods.dmgTakenUpPct || 0)),
        attackerLevel: enemy.level,
        defenderLevel: targetMember.hero.level,
      },
      this.rng
    );

    const preMitRaw = res.breakdown.rawAtk * DAMAGE_SCALE;

    const killerLabel = skill ? `${enemy.name}【${skill.name}】` : enemy.name;
    if (blockHit(this, state, targetMember, enemy, preMitRaw)) {
      return { ...res, damage: 0, lifestealHeal: 0, blocked: true };
    }
    const shieldBefore=rt.shield;
    const primaryDamage=redirectKnight(this,state,targetMember,enemy,res.damage,killerLabel);
    const applied = this._applyFinalHeroDamage(state, targetMember, heroStats, primaryDamage, killerLabel, false);
    res.absorbed = applied.absorbed;
    field.attacked(this,targetMember,enemy,shieldBefore);

    if (res.lifestealHeal > 0 && (enemy.healBlockTimer || 0) <= 0) {
      enemy.hp = Math.min(enemy.maxHp, enemy.hp + res.lifestealHeal);
    }

    if (this._turnActions) {
      this._turnActions.push({
        kind: 'damage',
        targetSide: 'hero',
        targetId: targetMember.hero.id,
        targetName: targetMember.hero.name,
        amount: applied.incoming,
        absorbed: applied.absorbed,
        isCrit: res.isCrit,
      });
    }

    this.bus.emit(skill ? Events.COMBAT_SKILL : Events.COMBAT_HIT, {
      source: 'enemy',
      attacker: enemy.name,
      heroId: targetMember.hero.id,
      heroName: targetMember.hero.name,
      target: targetMember.hero.name,
      skillName: skill ? skill.name : null,
      damage: applied.incoming,
      absorbed: applied.absorbed,
      isCrit: res.isCrit,
    });

    // 血怒反击（仅对直接攻击触发，每自身行动周期最多 2 次，反击绝不触发反击且不产 EP）
    const { mods: targetPassiveMods } = getHeroPassiveMeta(targetMember.hero);
    if (
      targetMember.hero.alive &&
      enemy.alive &&
      opts?.sourceType !== 'counter' &&
      rt.counterState &&
      rt.counterState.charges > 0 &&
      (rt.countersUsedThisCycle || 0) < BATTLE_GUARDRAILS.MAX_COUNTERS_PER_CYCLE
    ) {
      rt.counterState.charges -= 1;
      rt.countersUsedThisCycle = (rt.countersUsedThisCycle || 0) + 1;
      const counterTargets =
        targetPassiveMods.counterAoe > 0
          ? this.enemies.filter((e) => e.alive)
          : [enemy];
      for (const counterTarget of counterTargets) {
        if (!counterTarget.alive) continue;
        this._heroDealDamage(
          state,
          targetMember,
          heroStats,
          counterTarget,
          {
            skillMultiplier: rt.counterState.multiplier || 1.15,
            sourceType: 'counter',
            skillName: '血怒反击',
          },
          null
        );
      }
      if (rt.counterState.charges <= 0) rt.counterState = null;
    }

    return res;
  }

  _handleEnemyKilled(state, enemy) {
    enemy.alive = false;
    field.spread(this,enemy);
    this.statusSystem.clearUnitStatuses(enemy.uid, 'unit_died');
    if (this.selectedTargetEnemyUid === enemy.uid) {
      this.selectedTargetEnemyUid = null;
    }
    if (this.campaign && !this.towerStage) {
      this.campaign.pending.push(enemy);
      return;
    }
    this._rewardKill(state, enemy);
  }

  _rewardKill(state, enemy) {
    state.statsTracker.totalKills += 1;

    const stageCfg = getStageConfig(enemy.stage);
    const reward = stageCfg.rewardProfile;
    const { avgExpBonus, avgGoldBonus } = this.statSystem.partySummary;

    const autoMul = (this.campaign && !this.towerStage ? enemy.stage < state.stage.maxUnlocked : state.options.autoAdvance) ? BALANCE_CONSTANTS.AUTO_REWARD_MUL : 1;
    const expGain = Math.round(enemy.expReward * reward.expMul * (1 + avgExpBonus) * autoMul) * 4;
    const goldGain = Math.round(enemy.goldReward * reward.goldMul * (1 + avgGoldBonus) * autoMul);

    this.progression.gainGold(state, goldGain);
    const leveledUp = this.progression.gainPartyExp(state, expGain);
    const droppedItem = reward.allowLoot
      ? this.loot.rollDrop(state, enemy.stage, enemy.isCaptain, true)
      : null;

    if (leveledUp.length > 0 || droppedItem) {
      const prevMaxHp = {};
      for (const { hero } of leveledUp) {
        prevMaxHp[hero.id] = this.statSystem.getHeroStats(hero.id)?.maxHp || hero.hp;
      }

      this.statSystem.recalculateAll(state);

      for (const { hero } of leveledUp) {
        const st = this.statSystem.getHeroStats(hero.id);
        if (st && hero.alive) {
          const delta = Math.max(0, st.maxHp - (prevMaxHp[hero.id] || st.maxHp));
          hero.hp = Math.min(st.maxHp, hero.hp + delta);
        }
      }
      if (!this.isBossEncounter && state.stage.bossRetryCooldown > 0) {
        state.stage.bossRetryCooldown = Math.max(
          0,
          state.stage.bossRetryCooldown - (leveledUp.length > 0 ? 35 : 15)
        );
      }
      this.bus.emit(Events.STATS_RECALCULATED, { summary: this.statSystem.partySummary });
    }

    this.bus.emit(Events.COMBAT_KILL, {
      enemyUid: enemy.uid,
      enemyName: enemy.name,
      isBoss: enemy.isBoss,
      stage: enemy.stage,
      expGain,
      goldGain,
      droppedItem,
    });
    return { expGain, goldGain, droppedItem };
  }

  _checkWaveCleared(state) {
    if (this.campaign && !this.towerStage && this.campaign.phase !== 'battle') return false;
    if (this.enemies.some((e) => e.alive)) return false;

    const wasElite = this.isBossEncounter;
    const clearedStage = state.stage.current;
    const clearedCfg = getStageConfig(clearedStage);
    this.respawnTimer = 0.6;
    this.awaitingPlayerAction = false;
    this.activeTurnActor = null;
    this._activeActorTurnStarted = false;

    const finale = this.campaign && !this.towerStage &&
      (wasElite || state.stage.stageWaves + 1 >= clearedCfg.waves);
    let result;
    if (finale) {
      result = { phase:'result', outcome:'victory', stage:clearedStage,
        first:clearedStage === state.stage.maxUnlocked, kills:this.campaign.pending.length,
        gold:0, exp:0, items:[], materials:{}, shards:0, gem:null };
      this.campaign.phase = 'settling';
      for (const enemy of this.campaign.pending) {
        const { goldGain, expGain, droppedItem } = this._rewardKill(state, enemy);
        result.gold += goldGain;
        result.exp += expGain;
        if (droppedItem) result.items.push({ ...droppedItem });
      }
    }
    if (wasElite && clearedCfg.rewardProfile.allowLoot) {
      if (clearedCfg.rewardProfile.clearBonusDrops > 0) {
        const chestItems = this.loot.rollMajorClearChest(
          state,
          clearedStage,
          clearedCfg.rewardProfile.clearBonusDrops
        );
        if (result) result.items.push(...chestItems.map(it => ({ ...it })));
        if (chestItems.length > 0) {
          this.statSystem.recalculateAll(state);
          this.bus.emit(Events.STATS_RECALCULATED, { summary: this.statSystem.partySummary });
        }
      }
      // 英雄碎片：大关通关 60% 掉落 1~2 个（抽卡资源）
      if (this.rng.chance(0.6)) {
        const shards = this.rng.int(1, 2);
        if (result) result.shards = shards;
        state.currencies.shards = (state.currencies.shards || 0) + shards;
        state.statsTracker.totalShardsEarned = (state.statsTracker.totalShardsEarned || 0) + shards;
      }
      // 宝石：大关 45% 掉落 1 颗（用于钻孔镶嵌）
      if (this.rng.chance(0.45)) {
        const gemId = this.rng.pick(Object.keys(GEMS));
        if (result) result.gem = gemId;
        state.gems[gemId] = (state.gems[gemId] || 0) + 1;
      }
    }

    // 每个推关节点都会掉落对应档位材料（X-1 基础 / X-2 一阶 / X-3 二阶 / X-4 最高阶）
    if (this.forge && !this.towerStage) {
      const materials = this.forge.rollStageMaterialBundle(state, clearedStage);
      if (result) result.materials = { ...(result.materials || {}), ...materials };
    }

    // 主线波次通关自动复活/回血；异界迷宫中保留战损血量与阵亡状态（由温泉/复活圣坛续航）
    if (this.towerStage) {
      for (const m of this.party.getActiveMembers(state)) {
        const st = this.statSystem.getHeroStats(m.hero.id);
        if (st && m.hero.alive) {
          m.hero.hp = Math.min(st.maxHp, m.hero.hp + Math.round(st.maxHp * 0.05));
        }
      }
    } else {
      for (const m of this.party.getActiveMembers(state)) {
        const st = this.statSystem.getHeroStats(m.hero.id);
        if (!st) continue;
        if (!m.hero.alive) {
          m.hero.alive = true;
          m.hero.hp = Math.max(1, Math.round(st.maxHp * BALANCE_CONSTANTS.WAVE_CLEAR_REVIVE_RATIO));
        } else {
          m.hero.hp = Math.min(
            st.maxHp,
            m.hero.hp + Math.round(st.maxHp * BALANCE_CONSTANTS.WAVE_CLEAR_HEAL_RATIO)
          );
        }
      }
    }

    const prog = this.towerStage
      ? this.tower.onFloorCleared(state)
      : this.progression.onWaveCleared(state, wasElite, Boolean(this.campaign));
    if (result) this.campaign = result;
    this.finishBattle(state, 'victory', {
      wasBoss: wasElite,
      stage: clearedStage,
      squadName: this.enemySquadInfo?.name || '',
    });
    this.bus.emit(Events.COMBAT_WAVE_CLEARED, {
      wasBoss: wasElite,
      squadName: this.enemySquadInfo?.name || '',
      stage: clearedStage,
      tower: Boolean(this.towerStage),
      ...prog,
    });
    return true;
  }

  _checkPartyWipe(state, activeMembers, killerName) {
    if (activeMembers.some((m) => m.hero.alive)) return false;
    this._handlePartyWipe(state, 'defeated', killerName);
    return true;
  }

  _handlePartyWipe(state, reason, killerName = '大关精英小队') {
    if (reason === 'timeout') {
      state.statsTracker.bossTimeouts = (state.statsTracker.bossTimeouts || 0) + 1;
    } else {
      state.statsTracker.partyWipes += 1;
    }
    // 异界迷宫失败：委托迷宫系统清理佣兵/恢复原阵型并退回主线
    if (this.towerStage) {
      state.statsTracker.towerFails = (state.statsTracker.towerFails || 0) + 1;
      if (this.tower?.onPartyWipe) {
        this.tower.onPartyWipe(state);
      } else {
        state.tower.active = false;
        this.towerStage = null;
        this.towerWaitingMap = false;
        this.resetEncounter(state, false);
      }
      return;
    }
    const wasElite = this.isBossEncounter;
    const curCfg = getStageConfig(state.stage.current);

    field.clear(this);
    this._reviveAndHealParty(state, 1.0);
    this.heroRuntime = {};
    this.revivedOnce = {};
    this.deathPreventedOnce = {};
    this.statusSystem.clearBattleStatuses('party_wipe');
    this.finishBattle(state, reason === 'timeout' ? 'timeout' : 'defeat', {
      wasBoss: wasElite,
      killer: killerName,
    });
    this.enemies = [];
    this.respawnTimer = 1.0;
    this.awaitingPlayerAction = false;
    this.activeTurnActor = null;
    this._activeActorTurnStarted = false;

    if (this.campaign) {
      this.campaign = { phase:'result', outcome:reason, stage:state.stage.current,
        kills:this.campaign.pending.length, killerName };
      state.stage.stageWaves = 0;
    } else if (wasElite) {
      state.stage.bossPending = false;
      const fails = (state.stage.bossConsecutiveFails || 0) + 1;
      state.stage.bossConsecutiveFails = fails;
      state.stage.bossRetryCooldown = Math.min(600, Math.round(120 * Math.pow(1.85, fails - 1)));

      if (curCfg.isMajor && state.options.autoAdvance && state.stage.current > 1) {
        state.stage.current -= 1;
        state.stage.stageWaves = 0;
        this.bus.emit(Events.STAGE_CHANGED, {
          stage: state.stage.current,
          maxUnlocked: state.stage.maxUnlocked,
          stageConfig: getStageConfig(state.stage.current),
          retreated: true,
        });
      }
    }

    this.bus.emit(Events.COMBAT_PARTY_WIPE, {
      wasBoss: wasElite,
      reason,
      killer: killerName,
    });
  }

  _reviveAndHealParty(state, ratio = 1.0) {
    for (const hero of state.roster) {
      const st = this.statSystem.getHeroStats(hero.id);
      hero.alive = true;
      if (st) hero.hp = Math.round(st.maxHp * ratio);
    }
  }
}
