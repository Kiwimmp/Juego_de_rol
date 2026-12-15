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
  gainResource,
  getHeroPassiveMeta,
  getResource,
  resetEp,
  resetResource,
} from './BattleEffects.js';
import { canHeroCastSkill, selectHeroAutoAction } from './BattleAI.js';
import { StatusSystem } from './StatusSystem.js';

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
      };
    }
    if (!this.heroMeters[heroId]) {
      this.heroMeters[heroId] = {
        damage: 0,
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

  resetEncounter(state, forceEliteSquad = false, healParty = true, challenge = false) {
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
      rt.epTakenThisCycle = false;
      rt.resourceGainedThisCycle = 0;
      rt.countersUsedThisCycle = 0;
      rt.externalCdReduced = {};
      if (stageChanged || !m.hero.alive) {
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

    this.enemies = units;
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
    const enemy = this.enemies.find((e) => e.uid === enemyUid && e.alive);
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
          if (this._shouldPauseForPlayer(state, this.activeTurnActor.id)) {
            this.awaitingPlayerAction = true;
            this.turnStepTimer = 0;
            return;
          }
        }
      } else {
        return;
      }
    }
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
  performPlayerAction(state, actionId = null, targetEnemyUid = null) {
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

    const heroStatusMods = this.statusSystem.getEffectiveModifiers(member.hero.id);
    if (heroStatusMods.skipAction) {
      this._executeSkippedHeroTurn(state, member, rt, heroStatusMods);
      this._finishActorTurn(rt, member.hero.id);
      this.awaitingPlayerAction = false;
      this.turnStepTimer = 0;
      this._advanceToNextActor(state, this.party.getActiveMembers(state));
      return { ok: true, summary: this.lastActionSummary };
    }

    const lockedUid = targetEnemyUid || this.selectedTargetEnemyUid;
    let actionType = 'basic';
    let chosenSkill = null;
    let itemType = null;
    let reason = '手动操作';

    if (actionId === '__auto__') {
      const plan = this.selectAutoAction(state, member, stats, activeMembers);
      actionType = plan.type || (plan.skill ? 'skill' : 'basic');
      chosenSkill = plan.skill || null;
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
      const legal = canHeroCastSkill(this, state, member, sk);
      if (!legal.ok) return legal;
      actionType = 'skill';
      chosenSkill = sk;
    } else {
      actionType = 'basic';
      reason = '手动普攻';
    }

    const summary = this._executeHeroAction(
      state,
      member,
      stats,
      activeMembers,
      { type: actionType, skill: chosenSkill, itemType },
      lockedUid,
      reason,
      false
    );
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

      const isDebuff =
        (sk.dotPctAtk || 0) > 0 ||
        (sk.defDownPct || 0) > 0 ||
        (sk.atkDownPct || 0) > 0 ||
        (sk.healBlockSeconds || 0) > 0;
      if (isDebuff) {
        return { type: 'debuff', label: '施加减益', skillName: sk.name };
      }

      if (sk.targetType === 'all_enemies' || sk.targetType === 'front_row' || sk.targetType === 'back_row') {
        return { type: 'aoe', label: '群体攻击', skillName: sk.name };
      }

      return { type: 'attack', label: '强力攻击', skillName: sk.name };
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
    const targetMember = this.party.getActiveMembers(state).find((m) => m.hero.id === heroId);

    this.statusSystem.setActionContext(this.turnCount, heroId);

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
    rt.externalCdReduced = {};

    for (const sid of Object.keys(rt.skillCooldowns)) {
      if (rt.skillCooldowns[sid] > 0) {
        rt.skillCooldowns[sid] = Math.max(0, rt.skillCooldowns[sid] - 1);
      }
    }
    if (rt.shield > 0) {
      rt.shieldTimer -= 1;
      if (rt.shieldTimer <= 0) {
        rt.shield = 0;
        rt.shieldTimer = 0;
        rt.shieldBurst = null;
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
    if (rt.oathLink) {
      rt.oathLink.duration -= 1;
      if (rt.oathLink.duration <= 0) rt.oathLink = null;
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

      // 步骤 5：判断硬控制状态（冻结 / 眩晕跳过正常行动）
      const heroStatusMods = this.statusSystem.getEffectiveModifiers(member.hero.id);
      if (heroStatusMods.skipAction) {
        this._executeSkippedHeroTurn(state, member, rt, heroStatusMods);
        this._finishActorTurn(rt, member.hero.id);
        return this._checkWaveCleared(state);
      }

      const plan = this.selectAutoAction(state, member, stats, activeMembers);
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
      this._finishActorTurn(rt, member.hero.id);
      return this._checkWaveCleared(state);
    }

    // ---- 敌方单位回合（严格 10 步回合生命周期） ----
    const enemy = this.enemies.find((e) => e.uid === actor.id && e.alive);
    if (!enemy) {
      this.activeTurnActor = null;
      return false;
    }

    this.statusSystem.setActionContext(this.turnCount, enemy.uid);

    // 步骤 2：处理 StatusSystem 持续伤害 DoT 与持续治疗 HoT（来源已阵亡仍使用快照正常结算）
    this.statusSystem.processTurnStart(enemy, {
      targetStats: enemy,
      isAlive: () => enemy.alive,
      onDotDamage: (rawDmg, inst) => {
        if (!enemy.alive || rawDmg <= 0) return 0;
        let incoming = rawDmg;
        if ((enemy.shield || 0) > 0) {
          const abs = Math.min(enemy.shield, incoming);
          enemy.shield -= abs;
          incoming -= abs;
        }
        const dealt = Math.min(enemy.hp, Math.max(0, incoming));
        enemy.hp = Math.max(0, enemy.hp - dealt);
        state.statsTracker.totalDamageDealt += dealt;
        if (inst.sourceUnitId && this.heroMeters[inst.sourceUnitId]) {
          this.heroMeters[inst.sourceUnitId].damage += dealt;
        }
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
          const dealt = Math.min(enemy.hp, dmg);
          enemy.hp -= dealt;
          state.statsTracker.totalDamageDealt += dealt;
          const m = this.heroMeters[dot.heroId];
          if (m) m.damage += dealt;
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
    let casted = false;
    let skipped = false;
    let usedSkillId = null;
    let usedSkillName = null;

    if (enemyModsStart.skipAction) {
      skipped = true;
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
      for (const sk of enemy.activeSkills) {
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
        }
      }
    }

    // 步骤 8-10：更新该敌方单位状态持续时间并移除到期状态，广播回合事件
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
    return this._checkPartyWipe(state, activeMembers, enemy.name);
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
      rt.shield = Math.min(heroStats.maxHp || shieldAmt, (rt.shield || 0) + shieldAmt);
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
          tideEmpowered: castResult.tideEmpowered,
          melodyEmpowered: castResult.melodyEmpowered,
        });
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
      if (locked) return locked;
    }
    return this._pickEnemyTarget(preferBackRow);
  }

  _pickHeroTarget(activeMembers, preferBackRow = false, forcedTauntSourceId = null) {
    const alive = activeMembers.filter((m) => m.hero.alive);
    if (alive.length === 0) return null;

    // 优先响应状态系统施加在敌方单位上的精确嘲讽来源，其次响应全局嘲讽状态
    if (forcedTauntSourceId) {
      const exactTaunter = alive.find((m) => m.hero.id === forcedTauntSourceId);
      if (exactTaunter) return exactTaunter;
    }

    const taunter = alive.find((m) => (this.heroRuntime[m.hero.id]?.tauntTimer || 0) > 0);
    if (taunter) return taunter;

    if (preferBackRow) {
      const backAlive = alive.filter((m) => m.formation.row === 'back');
      if (backAlive.length > 0) return backAlive.sort((a, b) => a.hero.hp - b.hero.hp)[0];
      const midAlive = alive.filter((m) => m.formation.row === 'mid');
      if (midAlive.length > 0) return midAlive.sort((a, b) => a.hero.hp - b.hero.hp)[0];
    }

    const hasFrontAlive = alive.some((m) => m.formation.row === 'front');
    const hasMidAlive = alive.some((m) => m.formation.row === 'mid');
    const weighted = alive.map((m) => {
      const stats = this.statSystem.getHeroStats(m.hero.id);
      let weight = stats ? stats.threat : 1;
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
    const alive = this.enemies.filter((e) => e.alive);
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
   * V8.0 标准 12 步技能施放管线：校验合法性 → 扣除 EP/资源 → 统一效果注册表执行
   */
  _tryCastHeroSkill(state, member, heroStats, skill, activeMembers, preferredTargetUid = null) {
    const legal = canHeroCastSkill(this, state, member, skill);
    if (!legal.ok) return { ok: false, reason: legal.reason };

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
    const amount = Math.max(0, Math.round(res.amount * healPenaltyMul));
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

  _applyHeroShieldValue(targetMember, casterMember, amount, durationTurns = 3, skillName = '护盾') {
    const targetStats = this.statSystem.getHeroStats(targetMember.hero.id);
    if (!targetStats || !targetMember.hero.alive || amount <= 0) return 0;
    const casterStats = this.statSystem.getHeroStats(casterMember.hero.id);
    const shieldPowerMul = 1 + (casterStats?.shieldPower || 0);
    const finalAmount = Math.max(1, Math.round(amount * shieldPowerMul));
    const rt = this._ensureRuntime(targetMember.hero.id);
    rt.shield = Math.min(targetStats.maxHp || finalAmount, (rt.shield || 0) + finalAmount);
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

    if (charId === 'flame_mage' && (passiveMods.dmgPerHeat || 0) > 0) {
      const burnOrHeat = Math.max(getResource(rt), enemyDebuffs.burnStacks || 0);
      passiveDmgMul *= 1 + burnOrHeat * passiveMods.dmgPerHeat;
    } else if (charId === 'shadow_assassin') {
      if ((passiveMods.executeBonus || 0) > 0 && enemyHpRatio < 0.35) {
        passiveDmgMul *= 1 + passiveMods.executeBonus;
      }
      if (enemyDebuffs.hasHuntingMark) {
        const markDmgBonus = 0.12 + (passiveMods.markDamageBonus || 0);
        passiveDmgMul *= 1 + markDmgBonus;
      }
    } else if (charId === 'combo_fighter') {
      if (isBasic && (passiveMods.basicBonus || 0) > 0) passiveDmgMul *= 1 + passiveMods.basicBonus;
      if ((passiveMods.vsDefDownBonus || 0) > 0 && enemyDebuffs.defDownPct > 0) {
        passiveDmgMul *= 1 + passiveMods.vsDefDownBonus;
      }
    } else if (charId === 'frost_mage' && (passiveMods.critBonus || 0) > 0) {
      extraCritDmg += passiveMods.critBonus;
    } else if (charId === 'thunder_mage' && (passiveMods.fullChargeCrit || 0) > 0 && getResource(rt) >= 3) {
      extraCritRate += passiveMods.fullChargeCrit;
    } else if (charId === 'curse_warlock' && (passiveMods.dmgPerDebuff || 0) > 0 && enemyDebuffs.activeDebuffCount > 0) {
      passiveDmgMul *= 1 + Math.min(4, enemyDebuffs.activeDebuffCount) * passiveMods.dmgPerDebuff;
    } else if (charId === 'berserker_guard' && opts?.sourceType === 'counter' && (passiveMods.counterBonus || 0) > 0) {
      passiveDmgMul *= 1 + passiveMods.counterBonus;
    } else if (charId === 'shield_knight') {
      // 守护值维持收益：每层提高盾牌打击 / 盾反伤害；消耗守护值会即时降低后续层数收益
      const guardStacks = getResource(rt);
      const stackBonus = CHARACTERS.shield_knight.resourceConfig.stackBonuses || {};
      if (guardStacks > 0) {
        if (opts?.sourceType === 'counter') {
          passiveDmgMul *= 1 + guardStacks * (stackBonus.counterDmgPct || 0);
        } else if (skill?.id === 'sk_a1') {
          passiveDmgMul *= 1 + guardStacks * (stackBonus.shieldBashDmgPct || 0);
        }
      }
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

    let incoming = res.damage;
    if ((enemy.shield || 0) > 0) {
      const abs = Math.min(enemy.shield, incoming);
      enemy.shield -= abs;
      incoming -= abs;
      if (enemy.shield <= 0 && abs > 0) {
        this.bus.emit(Events.SHIELD_BROKEN, {
          side: 'enemy',
          targetId: enemy.uid,
          targetName: enemy.name,
          absorbed: abs,
          killer: member.hero.name,
        });
      }
    }

    enemy.hp = Math.max(0, enemy.hp - incoming);
    state.statsTracker.totalDamageDealt += res.damage;
    this._ensureRuntime(member.hero.id);
    this.heroMeters[member.hero.id].damage += res.damage;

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
        amount: res.damage,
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
      damage: res.damage,
      damageType: resolvedDamageType,
      element: resolvedElement,
      isCrit: res.isCrit,
    });

    // 影刃刺客攻击带有「猎杀标记」的目标时：按行动级触发额外杀意（每行动最多触发一次）
    if (charId === 'shadow_assassin' && enemyDebuffs.hasHuntingMark && (opts?.sourceType || 'action') === 'action') {
      dispatchHeroPassive(this, state, 'OnHitMarked', { member, rt, enemy, skill });
    }

    if (enemy.hp <= 0) {
      this._handleEnemyKilled(state, enemy);
      dispatchHeroPassive(this, state, 'OnKill', { member, rt, enemy });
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

    if (skill.targetType === 'all_enemies') {
      for (const m of aliveHeroes) {
        this._enemyDealDamage(
          state,
          enemy,
          m,
          { skillMultiplier: skill.damageMultiplier || 1.0, armorPen: skill.armorPen || 0 },
          skill
        );
      }
      return true;
    }

    if (skill.targetType === 'front_row') {
      const frontHeroes = aliveHeroes.filter((m) => m.formation.row === 'front');
      const targets = frontHeroes.length > 0 ? frontHeroes : aliveHeroes;
      for (const m of targets) {
        this._enemyDealDamage(
          state,
          enemy,
          m,
          { skillMultiplier: skill.damageMultiplier || 1.0, armorPen: skill.armorPen || 0 },
          skill
        );
      }
      return true;
    }

    const preferBack = skill.targetType === 'back_row_single' || enemy.preferBackRow;
    const target = this._pickHeroTarget(activeMembers, preferBack, tauntSourceId);
    if (!target) return false;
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
   * 英雄承受最终伤害（含护盾吸收、实际损血产怒/守护值、受击 EP、免死保护）
   */
  _applyFinalHeroDamage(state, targetMember, heroStats, rawDamage, killerLabel, isRedirected = false) {
    const rt = this._ensureRuntime(targetMember.hero.id);
    let incoming = Math.max(0, Math.round(rawDamage));
    let absorbed = 0;
    if (rt.shield > 0 && incoming > 0) {
      absorbed = Math.min(rt.shield, incoming);
      rt.shield -= absorbed;
      incoming -= absorbed;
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

    // 圣盾流「圣盾爆裂」：护盾被击破时，按本次吸收量对全体敌人造成圣光伤害（伤害归因于施盾者）
    if (rt.shield <= 0 && absorbed > 0 && rt.shieldBurst) {
      const burst = rt.shieldBurst;
      rt.shieldBurst = null;
      const burstRatio = burst.ratio || 0;
      if (burstRatio > 0) {
        const activeMembers = this.party.getActiveMembers(state);
        const sourceMember =
          activeMembers.find((m) => m.hero.id === burst.sourceHeroId && m.hero.alive) || targetMember;
        const sourceStats = this.statSystem.getHeroStats(sourceMember.hero.id) || heroStats;
        const burstDamage = Math.max(1, Math.round(absorbed * burstRatio));
        const atkBase = Math.max(1, sourceStats.atk || 1);
        const burstMul = burstDamage / atkBase / DAMAGE_SCALE;
        for (const enemy of this.enemies.filter((e) => e.alive)) {
          if (!enemy.alive) continue;
          this._heroDealDamage(
            state,
            sourceMember,
            sourceStats,
            enemy,
            {
              skillMultiplier: burstMul,
              damageType: 'physical',
              element: burst.element || 'holy',
              sourceType: 'shield_burst',
              skillName: burst.name || '圣盾爆裂',
            },
            null
          );
        }
        if (this._turnActions) {
          this._turnActions.push({
            kind: 'buff',
            targetSide: 'hero',
            targetId: targetMember.hero.id,
            targetName: targetMember.hero.name,
            amount: burstDamage,
            note: '圣盾爆裂',
          });
        }
      }
    }

    const hpBefore = targetMember.hero.hp;
    let nextHp = hpBefore - incoming;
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
    const heroStats = this.statSystem.getHeroStats(targetMember.hero.id);
    if (!heroStats || !targetMember.hero.alive) return null;

    const rt = this._ensureRuntime(targetMember.hero.id);
    const rtMods = computeHeroRuntimeModifiers(rt, this.statusSystem, targetMember.hero.id);
    const enemyDebuffs = computeEnemyDebuffModifiers(enemy, this.statusSystem);
    const targetCharId = targetMember.hero.characterId || targetMember.hero.classId;
    // 记录受击前的守护值：盾反必须消耗「受击前已有」的守护值，避免本次承伤新获得的 1 点直接白嫖盾反
    const guardBeforeHit = targetCharId === 'shield_knight' ? getResource(rt) : 0;

    const attacker = {
      ...enemy,
      atk: Math.max(1, (enemy.atk || 1) * (1 - enemyDebuffs.atkDownPct)),
      magicAtk: Math.max(1, (enemy.magicAtk || enemy.atk || 1) * (1 - enemyDebuffs.atkDownPct)),
    };
    const defender = {
      ...heroStats,
      def: Math.round((heroStats.def || 1) * (1 + rtMods.defPct) * Math.max(0.25, 1 - (rtMods.defDownPct || 0))),
      magicDef: Math.round((heroStats.magicDef || heroStats.def || 1) * (1 + rtMods.magicDefPct) * Math.max(0.25, 1 - (rtMods.magicDefDownPct || 0))),
      dmgReduction: clamp((heroStats.dmgReduction || 0) + rtMods.dmgReductionFlat, 0, BALANCE_CONSTANTS.MAX_DMG_REDUCTION),
    };
    // 圣盾骑士：每层守护值提供物抗 / 魔抗加成，保留层数越久越能抗；消耗后加成同步下降
    if (targetCharId === 'shield_knight') {
      const guardStacks = getResource(rt);
      const stackBonus = CHARACTERS.shield_knight.resourceConfig.stackBonuses || {};
      if (guardStacks > 0) {
        defender.def = Math.round(defender.def * (1 + guardStacks * (stackBonus.defPct || 0)));
        defender.magicDef = Math.round(defender.magicDef * (1 + guardStacks * (stackBonus.magicDefPct || 0)));
        defender.dmgReduction = clamp(
          defender.dmgReduction + guardStacks * (stackBonus.dmgReductionPct || 0),
          0,
          BALANCE_CONSTANTS.MAX_DMG_REDUCTION
        );
      }
    }

    const res = calcDamage(
      attacker,
      defender,
      {
        ...opts,
        attackerDmgMul: enemy.formation.dmgDealtMul * (1 - enemyDebuffs.dmgDealtDownPct),
        defenderTakenMul: targetMember.formation.dmgTakenMul * ((rt.defendTimer || 0) > 0 ? 0.6 : 1.0) * (1 + (rtMods.dmgTakenUpPct || 0)),
        attackerLevel: enemy.level,
        defenderLevel: targetMember.hero.level,
      },
      this.rng
    );

    const killerLabel = skill ? `${enemy.name}【${skill.name}】` : enemy.name;
    let primaryDamage = res.damage;

    // 伤害分担（不可递归、不重复计算同一份伤害）
    if (rt.redirectFrom && rt.redirectFrom.protectorId !== targetMember.hero.id && opts?.sourceType !== 'redirect') {
      const activeMembers = this.party.getActiveMembers(state);
      const protector = activeMembers.find((m) => m.hero.id === rt.redirectFrom.protectorId && m.hero.alive);
      if (protector) {
        const pStats = this.statSystem.getHeroStats(protector.hero.id);
        const pRt = this._ensureRuntime(protector.hero.id);
        const pMods = computeHeroRuntimeModifiers(pRt);
        const oath = rt.oathLink && rt.oathLink.protectorId === protector.hero.id ? rt.oathLink : null;
        const splitReduction = clamp(
          pMods.dmgReductionFlat + (oath?.protectorDr || 0),
          0,
          BALANCE_CONSTANTS.MAX_DMG_REDUCTION
        );
        // 守护流终极：誓约链接中的队友受到致死伤害时，由保护者代替承受本次伤害（每次链接每名队友限 1 次）
        const lethalGuard =
          Boolean(oath?.lethalGuard) &&
          !oath.lethalUsed &&
          targetMember.hero.hp - primaryDamage <= 0;
        let splitAmt;
        if (lethalGuard) {
          oath.lethalUsed = true;
          splitAmt = primaryDamage;
          primaryDamage = 0;
        } else {
          splitAmt = Math.round(primaryDamage * rt.redirectFrom.ratio);
          primaryDamage = Math.max(0, primaryDamage - splitAmt);
        }
        if (splitAmt > 0 && pStats) {
          const mitigatedSplit = Math.max(1, Math.round(splitAmt * (1 - splitReduction)));
          this._applyFinalHeroDamage(state, protector, pStats, mitigatedSplit, killerLabel, true);
        }
        // 誓约链接：替伤时治疗 / 驱散被庇护队友，并为守护者回馈守护值
        if (oath && splitAmt > 0) {
          if (oath.guardGain > 0) {
            gainResource(pRt, protector.hero.characterId || protector.hero.classId, Math.max(1, Math.floor(oath.guardGain)));
          }
          if (oath.healRatio > 0 && targetMember.hero.alive) {
            const maxHp = heroStats.maxHp || 1;
            const before = targetMember.hero.hp;
            const heal = Math.max(1, Math.round(splitAmt * oath.healRatio));
            targetMember.hero.hp = Math.min(maxHp, targetMember.hero.hp + heal);
            const actualHeal = Math.max(0, Math.round(targetMember.hero.hp - before));
            if (actualHeal > 0) {
              this.heroMeters[targetMember.hero.id].healing =
                (this.heroMeters[targetMember.hero.id].healing || 0) + actualHeal;
              this._turnActions?.push({
                kind: 'heal',
                targetSide: 'hero',
                targetId: targetMember.hero.id,
                targetName: targetMember.hero.name,
                amount: actualHeal,
                note: '誓约链接',
              });
            }
          }
          if (oath.dispel > 0) {
            this.statusSystem.dispelStatuses(targetMember.hero.id, {
              maxCount: Math.max(1, Math.floor(oath.dispel)),
              harmfulOnly: true,
              sourceUnitId: protector.hero.id,
            });
          }
        }
      }
    }

    const applied = this._applyFinalHeroDamage(state, targetMember, heroStats, primaryDamage, killerLabel, false);
    res.absorbed = applied.absorbed;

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

    // 反击姿态（仅对直接攻击触发，每自身行动周期最多 2 次；血怒免费反击，圣盾骑士的盾反消耗 1 点守护值）
    const { mods: targetPassiveMods } = getHeroPassiveMeta(targetMember.hero);
    if (
      targetMember.hero.alive &&
      enemy.alive &&
      opts?.sourceType !== 'counter' &&
      rt.counterState &&
      rt.counterState.charges > 0 &&
      (rt.countersUsedThisCycle || 0) < BATTLE_GUARDRAILS.MAX_COUNTERS_PER_CYCLE
    ) {
      const isShieldKnight = targetCharId === 'shield_knight';
      let guardReady = true;
      if (isShieldKnight) {
        // 铁壁流：盾反不再是免费反击；每次触发消耗 1 点守护值，没有守护值则无法盾反
        const cost = CHARACTERS.shield_knight.resourceConfig.counterCost ?? 1;
        if (guardBeforeHit < cost) {
          guardReady = false;
        } else {
          consumeResource(rt, { amount: cost });
        }
      }
      if (guardReady) {
        rt.counterState.charges -= 1;
        rt.countersUsedThisCycle = (rt.countersUsedThisCycle || 0) + 1;
        // 铁壁流满阶【不动要塞】：盾反变为对全体敌人的范围反击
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
              skillName: isShieldKnight ? '盾反' : '血怒反击',
            },
            null
          );
        }
        if ((targetPassiveMods.counterCdReduce || 0) > 0 && (rt.skillCooldowns?.sk_a1 || 0) > 0) {
          rt.skillCooldowns.sk_a1 = Math.max(
            0,
            rt.skillCooldowns.sk_a1 - Math.max(1, Math.floor(targetPassiveMods.counterCdReduce))
          );
        }
        if (rt.counterState.charges <= 0) rt.counterState = null;
      }
    }

    return res;
  }

  _handleEnemyKilled(state, enemy) {
    enemy.alive = false;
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
