import { Events } from '../core/EventBus.js';
import { CLASSES, FORMATION_SLOTS } from '../data/classes.js';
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
  secToTurns,
} from '../data/formulas.js';
import { getStageConfig } from '../data/monsters.js';
import { GEMS } from '../data/items.js';
import { TOWER_CURSE_PER_STACK } from '../data/relics.js';
import { getHeroActiveBranchCombos } from '../data/skillTrees.js';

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
    this._enemyUid = 0;
  }

  setConsumables(consumables) {
    this.consumables = consumables;
  }

  _ensureRuntime(heroId) {
    if (!this.heroRuntime[heroId]) {
      this.heroRuntime[heroId] = {
        actionGauge: 0,
        skillCooldowns: {},
        shield: 0,
        shieldTimer: 0,
        tauntTimer: 0,
        defendTimer: 0,
        focusStacks: 0,
      };
    }
    if (!this.heroMeters[heroId]) {
      this.heroMeters[heroId] = { damage: 0, healing: 0, taken: 0 };
    }
    return this.heroRuntime[heroId];
  }

  resetMeters() {
    this.heroMeters = {};
  }

  resetEncounter(state, forceEliteSquad = false, healParty = true) {
    this.enemies = [];
    this.enemySquadInfo = null;
    this.respawnTimer = 0;
    this.heroRuntime = {};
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
      templateSquad = stageCfg.eliteSquad;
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
        className: classCfg.name,
        role: classCfg.role,
        roleLabel: classCfg.roleLabel,
        preferBackRow: Boolean(classCfg.preferBackRow),
        isCaptain: Boolean(m.isCaptain),
        isBoss: Boolean(isEliteSquad && m.isCaptain),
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

    // 重置新波次行动条与回合计数（保留技能冷却的连贯性：新波次开始全队冷却 -1）
    for (const m of this.party.getActiveMembers(state)) {
      const rt = this._ensureRuntime(m.hero.id);
      rt.actionGauge = 0;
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
    if (!state.options?.semiAuto) return true;
    const hero = this.party.getHeroById(state, heroId);
    if (!hero || !hero.alive) return false;
    const rt = this._ensureRuntime(heroId);
    const equipped = this.statSystem.getUnlockedActiveSkills(hero);
    return equipped.some((sk) => (rt.skillCooldowns[sk.id] || 0) <= 0);
  }

  /**
   * 推进回合制战斗时钟：
   * - 全自动 / 敌方回合 / 半自动技能真空期：按 TURN_STEP_SECONDS 推进单步行动；
   * - 手动或半自动技能就绪时：暂停并设置 awaitingPlayerAction = true 等待操作。
   */
  update(state, dt) {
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
      const equipped = this.statSystem.getUnlockedActiveSkills(member.hero);
      const sk = equipped.find((s) => s.id === actionId);
      if (!sk) return { ok: false, reason: '该技能未装备' };
      if ((rt.skillCooldowns[sk.id] || 0) > 0) {
        return { ok: false, reason: `技能冷却中（剩余 ${rt.skillCooldowns[sk.id]} 回合）` };
      }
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
    this._finishActorTurn(rt);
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
      const cls = CLASSES[m.hero.classId] || CLASSES.novice;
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
   * 智能自动托管 AI：根据战局实时为当前英雄评分并自动决定最优技能释放顺序
   */
  selectAutoAction(state, member, heroStats, activeMembers) {
    const rt = this._ensureRuntime(member.hero.id);
    const aliveAllies = activeMembers.filter((m) => m.hero.alive);
    const aliveEnemies = this.enemies.filter((e) => e.alive);
    const equippedSkills = this.statSystem.getUnlockedActiveSkills(member.hero);
    const readySkills = equippedSkills.filter((sk) => (rt.skillCooldowns[sk.id] || 0) <= 0);

    if (readySkills.length === 0) {
      return this._selectVacuumAction(member, heroStats, rt, equippedSkills);
    }

    // 汇总我方血线与护盾状况
    const allyStates = aliveAllies.map((m) => {
      const st = this.statSystem.getHeroStats(m.hero.id);
      const ratio = st && st.maxHp > 0 ? m.hero.hp / st.maxHp : 1;
      const shield = this.heroRuntime[m.hero.id]?.shield || 0;
      return { member: m, ratio, shield };
    });
    allyStates.sort((a, b) => a.ratio - b.ratio);
    const lowestAllyRatio = allyStates[0]?.ratio ?? 1;
    const injuredCount = allyStates.filter((a) => a.ratio < 0.85).length;
    const criticalCount = allyStates.filter((a) => a.ratio < 0.45).length;
    const unshieldedCount = allyStates.filter((a) => a.shield <= 0).length;
    const selfRatio = heroStats.maxHp > 0 ? member.hero.hp / heroStats.maxHp : 1;

    // 汇总敌方状态
    const enemyHasHealer = aliveEnemies.some((e) => e.role === 'healer');
    const enemyHasBackRow = aliveEnemies.some((e) => e.formation.row === 'back');
    const frontEnemiesCount = aliveEnemies.filter((e) => e.formation.row === 'front').length || aliveEnemies.length;
    const lowestEnemy = [...aliveEnemies].sort((a, b) => a.hp / Math.max(1, a.maxHp) - b.hp / Math.max(1, b.maxHp))[0];
    const lowestEnemyRatio = lowestEnemy ? lowestEnemy.hp / Math.max(1, lowestEnemy.maxHp) : 1;
    const anyEnemyWithoutDefDown = aliveEnemies.some((e) => (e.defDownTimer || 0) <= 0);
    const anyEnemyWithoutAtkDown = aliveEnemies.some((e) => (e.atkDownTimer || 0) <= 0);
    const anyEnemyWithoutHealBlock = aliveEnemies.some((e) => (e.healBlockTimer || 0) <= 0);

    const hasOtherDamageSkill = readySkills.some((s) => s.damageMultiplier > 0 && !(s.executeBonus > 0));

    let best = null;
    for (const sk of readySkills) {
      const hasShield = (sk.shieldAtkMultiplier || 0) > 0 || (sk.shieldMaxHpRatio || 0) > 0;
      const hasHeal = (sk.healAtkMultiplier || 0) > 0 || (sk.healMaxHpRatio || 0) > 0;

      // ---- 支援/治疗/护盾技能评分 ----
      if (sk.targetType === 'lowest_ally' || sk.targetType === 'all_allies') {
        let score = -1;
        let reason = '团队支援';
        const supportStrength =
          (sk.healAtkMultiplier || 0) * 6 +
          (sk.healMaxHpRatio || 0) * 50 +
          (sk.shieldMaxHpRatio || 0) * 45 +
          (sk.shieldAtkMultiplier || 0) * 5;

        if (sk.targetType === 'lowest_ally') {
          if (lowestAllyRatio < 0.45) {
            score = 155 + (1 - lowestAllyRatio) * 40 + supportStrength;
            reason = '危急急救';
          } else if (lowestAllyRatio < 0.88) {
            score = 98 + (1 - lowestAllyRatio) * 35 + supportStrength;
            reason = '单体重伤治疗';
          } else if (hasShield && allyStates[0]?.shield <= 0) {
            score = 86 + supportStrength;
            reason = '单体先手护盾';
          }
        } else {
          // all_allies
          if (criticalCount >= 1 || injuredCount >= 2) {
            score = 135 + injuredCount * 10 + (1 - lowestAllyRatio) * 30 + supportStrength;
            reason = '群体救急续航';
          } else if (hasShield && unshieldedCount >= Math.ceil(aliveAllies.length * 0.5)) {
            score = 112 + supportStrength;
            reason = '开局全队护盾';
          } else if (hasHeal && lowestAllyRatio < 0.88) {
            score = 92 + supportStrength;
            reason = '群体回复';
          }
        }

        if (score > 0 && (!best || score > best.score)) {
          best = { type: 'skill', skill: sk, targetEnemy: null, score, reason };
        }
        continue;
      }

      // ---- 进攻/控制/削弱技能评分 ----
      if (aliveEnemies.length === 0) continue;

      const targetFactor =
        sk.targetType === 'all_enemies'
          ? aliveEnemies.length
          : sk.targetType === 'front_row'
            ? frontEnemiesCount
            : 1;
      const hits = Math.max(1, sk.hits || 1);
      const defFactor = (heroStats.def || 0) / Math.max(1, heroStats.atk || 1);
      const estPower =
        ((sk.damageMultiplier || 1) + defFactor * (sk.defScaling || 0)) *
        hits *
        targetFactor *
        (1 + (sk.armorPen || 0) * 0.35);

      let score = 45 + estPower * 12;
      let reason = sk.targetType === 'all_enemies' && aliveEnemies.length >= 2 ? '群体清场' : '主力输出';
      let targetEnemy = null;

      // 1. 坦克嘲讽锁敌：尚未处于嘲讽状态时优先释放
      if ((sk.tauntSeconds || 0) > 0 && (rt.tauntTimer || 0) <= 0) {
        score += 75;
        reason = '嘲讽锁敌';
      }

      // 2. 先手破甲 / 减攻：优先于纯爆发技能释放
      if ((sk.defDownPct || 0) > 0 && anyEnemyWithoutDefDown) {
        score += 36;
        reason = '先手破甲';
      }
      if ((sk.atkDownPct || 0) > 0 && anyEnemyWithoutAtkDown) {
        score += 30;
        reason = '压制敌攻';
      }

      // 3. 禁疗压制：敌方含治疗或有伤员时高优先
      if ((sk.healBlockSeconds || 0) > 0 && anyEnemyWithoutHealBlock && (enemyHasHealer || lowestEnemyRatio < 0.9)) {
        score += 42;
        reason = '禁疗压制';
      }

      // 4. 持续伤害 DoT：目标血量尚健康且尚未挂上该 DoT 时优先铺毒/灼烧
      if ((sk.dotPctAtk || 0) > 0) {
        const needsDot = aliveEnemies.some(
          (e) => e.hp / Math.max(1, e.maxHp) > 0.35 && !(e.dots || []).some((d) => d.skillName === sk.name)
        );
        if (needsDot) {
          score += 32;
          reason = '先手挂持续伤害';
        }
      }

      // 5. 斩杀技能：残血高优先收割，满血且有其他起手技能时先留着
      if ((sk.executeBonus || 0) > 0 && lowestEnemy) {
        if (lowestEnemyRatio <= 0.6) {
          score += 48 * (1 - lowestEnemyRatio);
          targetEnemy = lowestEnemy;
          reason = '残血斩杀';
        } else if (hasOtherDamageSkill) {
          score -= 22;
        }
      }

      // 6. 切后排狙杀：敌方后排尚存时加分
      if (sk.targetType === 'back_row_single' && enemyHasBackRow) {
        score += 22;
        reason = '切后排狙杀';
      }

      // 7. 吸血技能：自身血线不满时加分
      if ((sk.healRatio || 0) > 0 && selfRatio < 0.78) {
        score += 24;
        reason = '吸血续航';
      }

      if (!best || score > best.score) {
        best = { type: 'skill', skill: sk, targetEnemy, score, reason };
      }
    }

    return best || this._selectVacuumAction(member, heroStats, rt, equippedSkills);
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
   * 我方英雄回合开始：自身技能冷却 -1 回合、状态计时 -1 回合、触发每回合回血
   */
  _beginHeroTurn(state, heroId) {
    const hero = this.party.getHeroById(state, heroId);
    const stats = this.statSystem.getHeroStats(heroId);
    if (!hero || !hero.alive || !stats) return;
    const rt = this._ensureRuntime(heroId);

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
      }
    }
    if (rt.tauntTimer > 0) rt.tauntTimer = Math.max(0, rt.tauntTimer - 1);
    if (rt.defendTimer > 0) rt.defendTimer = Math.max(0, rt.defendTimer - 1);

    if (hero.hp < stats.maxHp && stats.hpRegen > 0) {
      hero.hp = Math.min(stats.maxHp, hero.hp + stats.hpRegen * 1.4);
    }
  }

  _finishActorTurn(runtimeObj) {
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
      this._finishActorTurn(rt);
      return this._checkWaveCleared(state);
    }

    // ---- 敌方单位回合 ----
    const enemy = this.enemies.find((e) => e.uid === actor.id && e.alive);
    if (!enemy) {
      this.activeTurnActor = null;
      return false;
    }

    // 敌方回合开始：冷却 -1，结算 DoT，结算回血（受禁疗拦截），削弱状态 -1
    for (const sk of enemy.activeSkills) {
      if ((enemy.skillCooldowns[sk.id] || 0) > 0) {
        enemy.skillCooldowns[sk.id] = Math.max(0, enemy.skillCooldowns[sk.id] - 1);
      }
    }

    if (enemy.dots && enemy.dots.length > 0) {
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
      if (!enemy.alive) {
        this._finishActorTurn(enemy);
        return this._checkWaveCleared(state);
      }
    }

    if (enemy.hp < enemy.maxHp && enemy.hpRegen > 0 && (enemy.healBlockTimer || 0) <= 0) {
      enemy.hp = Math.min(enemy.maxHp, enemy.hp + enemy.hpRegen * 1.4);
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

    // 敌方 AI：优先释放就绪技能，否则普攻
    this._turnActions = [];
    let casted = false;
    let usedSkillId = null;
    let usedSkillName = null;
    for (const sk of enemy.activeSkills) {
      if ((enemy.skillCooldowns[sk.id] || 0) > 0) continue;
      if (this._tryCastEnemySkill(state, enemy, sk, activeMembers)) {
        enemy.skillCooldowns[sk.id] = calcBaseSkillCooldownTurns(sk);
        this.lastActionSummary = `[第${this.round}回合] 敌方 ${enemy.name} 施放【${sk.name}】`;
        casted = true;
        usedSkillId = sk.id;
        usedSkillName = sk.name;
        break;
      }
    }
    if (!casted) {
      const targetMember = this._pickHeroTarget(activeMembers, enemy.preferBackRow);
      if (targetMember) {
        this._enemyDealDamage(state, enemy, targetMember, { skillMultiplier: 1.0 }, null);
        this.lastActionSummary = `[第${this.round}回合] 敌方 ${enemy.name} 攻击 ${targetMember.hero.name}`;
      }
    }

    this._finishActorTurn(enemy);
    this.bus.emit(Events.COMBAT_TURN, {
      round: this.round,
      turnCount: this.turnCount,
      side: 'enemy',
      actorId: enemy.uid,
      actorName: enemy.name,
      actionType: casted ? 'skill' : 'basic',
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
      summary = `[第${this.round}回合] ${prefix}${member.hero.name} 🛡️防御格挡 (护盾+${shieldAmt} · 减伤40% · 技能CD-1)`;
    } else if (action.type === 'focus') {
      rt.focusStacks = 1;
      reduceAllCooldowns(1);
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
      summary = `[第${this.round}回合] ${prefix}${member.hero.name} ⚡蓄力聚能 (下击+45%伤/+20%暴 · 回血+${actualHeal} · CD-1)`;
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
      const casted = this._tryCastHeroSkill(state, member, heroStats, skill, activeMembers, preferredTargetUid);
      if (casted) {
        if (hadFocus && (skill.damageMultiplier || 0) > 0) rt.focusStacks = 0;
        const cdTurns = calcEffectiveCooldownTurns(skill, heroStats.cdr || 0);
        rt.skillCooldowns[skill.id] = cdTurns;
        summary = `[第${this.round}回合] ${prefix}${member.hero.name} 施放【${skill.name}】(${reason} · CD ${cdTurns}回合)`;
      } else {
        resolvedActionType = 'basic';
        resolvedSkillName = null;
        const target = this._resolveHeroTarget(preferredTargetUid, false);
        const hit = target ? this._heroDealDamage(state, member, heroStats, target, { skillMultiplier: 1.0 }, null) : null;
        if (hadFocus && hit) rt.focusStacks = 0;
        summary = target && hit
          ? `[第${this.round}回合] ${prefix}${member.hero.name} ⚔️普攻 → ${target.name} ${hit.damage}${hit.isCrit ? ' 暴击!' : ''}`
          : `[第${this.round}回合] ${prefix}${member.hero.name} ⚔️普攻`;
      }
    } else {
      resolvedActionType = 'basic';
      resolvedSkillName = null;
      const hadFocus = (rt.focusStacks || 0) > 0;
      const target = this._resolveHeroTarget(preferredTargetUid, false);
      const hit = target ? this._heroDealDamage(state, member, heroStats, target, { skillMultiplier: 1.0 }, null) : null;
      if (hadFocus && hit) rt.focusStacks = 0;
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

  _pickHeroTarget(activeMembers, preferBackRow = false) {
    const alive = activeMembers.filter((m) => m.hero.alive);
    if (alive.length === 0) return null;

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

  _getComboSet(hero) {
    return new Set(getHeroActiveBranchCombos(hero).map((c) => c.comboKey));
  }

  _tryCastHeroSkill(state, member, heroStats, skill, activeMembers, preferredTargetUid = null) {
    const aliveAllies = activeMembers.filter((m) => m.hero.alive);
    const aliveEnemies = this.enemies.filter((e) => e.alive);
    const hasShield = (skill.shieldAtkMultiplier || 0) > 0 || (skill.shieldMaxHpRatio || 0) > 0;
    const hasHeal = (skill.healAtkMultiplier || 0) > 0 || (skill.healMaxHpRatio || 0) > 0;
    const combos = this._getComboSet(member.hero);
    const rtCaster = this._ensureRuntime(member.hero.id);

    // 辅助·战歌连动：施放主动技能后为攻击力最高的友军附加⚡蓄力
    const applyPostCastCombos = (dealtTotalDamage = 0, anyCrit = false) => {
      if (combos.has('support:war') && aliveAllies.length > 0) {
        const topCarry = [...aliveAllies].sort((a, b) => {
          const sa = this.statSystem.getHeroStats(a.hero.id);
          const sb = this.statSystem.getHeroStats(b.hero.id);
          return Math.max(sb?.atk || 0, sb?.magicAtk || 0) - Math.max(sa?.atk || 0, sa?.magicAtk || 0);
        })[0];
        if (topCarry) {
          this._ensureRuntime(topCarry.hero.id).focusStacks = 1;
        }
      }
      // 射手·游猎连动：技能暴击后其他冷却中的技能 CD -1
      if (combos.has('archer:hunt') && anyCrit) {
        for (const sid of Object.keys(rtCaster.skillCooldowns)) {
          if (sid !== skill.id && rtCaster.skillCooldowns[sid] > 0) {
            rtCaster.skillCooldowns[sid] = Math.max(0, rtCaster.skillCooldowns[sid] - 1);
          }
        }
      }
      // 牧师·惩戒连动：进攻技能 25% 伤害转化为最低血队友圣光治疗
      if (combos.has('priest:judgement') && dealtTotalDamage > 0 && aliveAllies.length > 0) {
        const lowest = [...aliveAllies]
          .map((m) => {
            const st = this.statSystem.getHeroStats(m.hero.id);
            return { m, st, r: st ? m.hero.hp / Math.max(1, st.maxHp) : 1 };
          })
          .sort((a, b) => a.r - b.r)[0];
        if (lowest && lowest.st) {
          const bonusHeal = Math.max(1, Math.round(dealtTotalDamage * 0.25));
          const before = lowest.m.hero.hp;
          lowest.m.hero.hp = Math.min(lowest.st.maxHp, lowest.m.hero.hp + bonusHeal);
          const actual = Math.max(0, Math.round(lowest.m.hero.hp - before));
          if (actual > 0) {
            this.heroMeters[member.hero.id].healing += actual;
            this._turnActions?.push({
              kind: 'heal',
              targetSide: 'hero',
              targetId: lowest.m.hero.id,
              targetName: lowest.m.hero.name,
              amount: actual,
              isCrit: false,
            });
          }
        }
      }
      // 坦克·壁垒连动：嘲讽/防御状态下施放主动技能自回 6% 生命
      if (combos.has('tank:bulwark') && ((rtCaster.tauntTimer || 0) > 0 || (rtCaster.defendTimer || 0) > 0)) {
        const selfHeal = Math.max(1, Math.round((heroStats.maxHp || 100) * 0.06));
        member.hero.hp = Math.min(heroStats.maxHp, member.hero.hp + selfHeal);
        this.heroMeters[member.hero.id].healing += selfHeal;
      }
    };

    if (skill.targetType === 'lowest_ally') {
      const injured = aliveAllies
        .map((m) => {
          const st = this.statSystem.getHeroStats(m.hero.id);
          return { member: m, stats: st, ratio: st ? m.hero.hp / st.maxHp : 1 };
        })
        .sort((a, b) => a.ratio - b.ratio)[0];
      if (!injured) return false;
      const hadShieldBefore = (this.heroRuntime[injured.member.hero.id]?.shield || 0) > 0;
      if (hasShield) this._applyHeroShield(member, heroStats, injured.member, injured.stats, skill, combos, hadShieldBefore);
      if (hasHeal) this._applyHeroHeal(member, heroStats, injured.member, injured.stats, skill, combos, injured.ratio);
      applyPostCastCombos(0, false);
      return true;
    }

    if (skill.targetType === 'all_allies') {
      if (aliveAllies.length === 0) return false;
      for (const ally of aliveAllies) {
        const st = this.statSystem.getHeroStats(ally.hero.id);
        if (!st) continue;
        const hadShieldBefore = (this.heroRuntime[ally.hero.id]?.shield || 0) > 0;
        const allyRatio = ally.hero.hp / Math.max(1, st.maxHp);
        if (hasHeal) this._applyHeroHeal(member, heroStats, ally, st, skill, combos, allyRatio);
        if (hasShield) this._applyHeroShield(member, heroStats, ally, st, skill, combos, hadShieldBefore);
      }
      // 牧师·祷言连动：群体治疗后全队英雄最长冷却技能 CD -1
      if (combos.has('priest:prayer') && hasHeal) {
        for (const ally of aliveAllies) {
          const art = this._ensureRuntime(ally.hero.id);
          let maxSid = null;
          let maxCd = 0;
          for (const [sid, cd] of Object.entries(art.skillCooldowns || {})) {
            if (cd > maxCd) {
              maxCd = cd;
              maxSid = sid;
            }
          }
          if (maxSid && maxCd > 0) art.skillCooldowns[maxSid] = Math.max(0, maxCd - 1);
        }
      }
      applyPostCastCombos(0, false);
      return true;
    }

    if (aliveEnemies.length === 0) return false;

    let dealtSum = 0;
    let anyCrit = false;

    if (skill.targetType === 'all_enemies') {
      const hits = Math.max(1, skill.hits || 1);
      for (let i = 0; i < hits; i++) {
        for (const enemy of aliveEnemies) {
          if (!enemy.alive) continue;
          const h = this._heroDealDamage(
            state,
            member,
            heroStats,
            enemy,
            {
              skillMultiplier: skill.damageMultiplier || 1.0,
              defScaling: skill.defScaling || 0,
              armorPen: skill.armorPen || 0,
              hitIndex: i,
              aliveEnemyCount: aliveEnemies.length,
              combos,
            },
            skill
          );
          if (h) {
            dealtSum += h.damage;
            if (h.isCrit) anyCrit = true;
          }
        }
      }
      applyPostCastCombos(dealtSum, anyCrit);
      return true;
    }

    if (skill.targetType === 'front_row') {
      const frontEnemies = aliveEnemies.filter((e) => e.formation.row === 'front');
      const targets = frontEnemies.length > 0 ? frontEnemies : aliveEnemies;
      const hits = Math.max(1, skill.hits || 1);
      for (let i = 0; i < hits; i++) {
        for (const enemy of targets) {
          if (!enemy.alive) continue;
          const h = this._heroDealDamage(
            state,
            member,
            heroStats,
            enemy,
            {
              skillMultiplier: skill.damageMultiplier || 1.0,
              defScaling: skill.defScaling || 0,
              armorPen: skill.armorPen || 0,
              hitIndex: i,
              aliveEnemyCount: aliveEnemies.length,
              combos,
            },
            skill
          );
          if (h) {
            dealtSum += h.damage;
            if (h.isCrit) anyCrit = true;
          }
        }
      }
      applyPostCastCombos(dealtSum, anyCrit);
      return true;
    }

    const preferBack = skill.targetType === 'back_row_single';
    const target = this._resolveHeroTarget(preferredTargetUid, preferBack);
    if (!target) return false;
    const hits = Math.max(1, skill.hits || 1);
    let hit = null;
    for (let i = 0; i < hits; i++) {
      if (!target.alive) break;
      hit = this._heroDealDamage(
        state,
        member,
        heroStats,
        target,
        {
          skillMultiplier: skill.damageMultiplier || 1.0,
          defScaling: skill.defScaling || 0,
          armorPen: skill.armorPen || 0,
          hitIndex: i,
          aliveEnemyCount: aliveEnemies.length,
          combos,
        },
        skill
      );
      if (hit) {
        dealtSum += hit.damage;
        if (hit.isCrit) anyCrit = true;
      }
    }
    if (hit && hasShield) {
      this._applyHeroShield(member, heroStats, member, heroStats, skill, combos, (rtCaster.shield || 0) > 0);
    }
    if (hit && skill.tauntSeconds > 0) {
      rtCaster.tauntTimer = Math.max(rtCaster.tauntTimer || 0, secToTurns(skill.tauntSeconds));
    }
    applyPostCastCombos(dealtSum, anyCrit);
    return true;
  }

  _applyHeroHeal(casterMember, casterStats, targetMember, targetStats, skill, combos = null, preHpRatio = 1) {
    const res = calcHeal(casterStats, targetStats, skill, this.rng);
    let amount = res.amount;
    if (combos?.has('priest:holy') && preHpRatio < 0.5) {
      amount = Math.round(amount * 1.35);
      const bonusShield = Math.round((targetStats.maxHp || 100) * 0.1);
      const trt = this._ensureRuntime(targetMember.hero.id);
      trt.shield = Math.min(targetStats.maxHp, (trt.shield || 0) + bonusShield);
      trt.shieldTimer = Math.max(trt.shieldTimer || 0, 2);
    }
    if (combos?.has('support:guard') && skill.targetType === 'all_allies') {
      amount = Math.round(amount * 1.25);
    }
    const before = targetMember.hero.hp;
    targetMember.hero.hp = Math.min(targetStats.maxHp, targetMember.hero.hp + amount);
    const actualHeal = Math.max(0, Math.round(targetMember.hero.hp - before));

    this._ensureRuntime(casterMember.hero.id);
    this.heroMeters[casterMember.hero.id].healing += actualHeal;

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
  }

  _applyHeroShield(casterMember, casterStats, targetMember, targetStats, skill, combos = null, hadShieldBefore = false) {
    const atkPart = (casterStats.atk || 0) * (skill.shieldAtkMultiplier || 0) * DAMAGE_SCALE;
    const hpPart = (targetStats.maxHp || 0) * (skill.shieldMaxHpRatio || 0);
    let amount = Math.round(atkPart + hpPart);
    if (amount <= 0) return 0;

    let extraTurns = 0;
    if (combos?.has('tank:guard') && hadShieldBefore) {
      amount = Math.round(amount * 1.25);
      const bonusHeal = Math.max(1, Math.round((targetStats.maxHp || 100) * 0.05));
      targetMember.hero.hp = Math.min(targetStats.maxHp, targetMember.hero.hp + bonusHeal);
      this.heroMeters[casterMember.hero.id].healing += bonusHeal;
    }
    if (combos?.has('support:guard') && skill.targetType === 'all_allies') {
      amount = Math.round(amount * 1.25);
      extraTurns = 1;
    }

    const rt = this._ensureRuntime(targetMember.hero.id);
    rt.shield = Math.min(targetStats.maxHp || amount, (rt.shield || 0) + amount);
    rt.shieldTimer = Math.max(rt.shieldTimer || 0, secToTurns(skill.shieldSeconds || 8) + extraTurns);

    if (this._turnActions) {
      this._turnActions.push({
        kind: 'shield',
        targetSide: 'hero',
        targetId: targetMember.hero.id,
        targetName: targetMember.hero.name,
        amount,
      });
    }

    this.bus.emit(Events.COMBAT_HEAL, {
      side: 'hero',
      casterName: casterMember.hero.name,
      targetName: targetMember.hero.name,
      skillName: skill.name,
      amount,
      actualHeal: amount,
      isCrit: false,
      isShield: true,
    });
    return amount;
  }

  _applyDebuff(enemy, skill, casterStats = null, casterHeroId = null) {
    if (!enemy || !enemy.alive) return;
    if ((skill.defDownPct || 0) > 0) {
      enemy.defDownPct = Math.max(enemy.defDownPct || 0, skill.defDownPct);
      enemy.defDownTimer = Math.max(enemy.defDownTimer || 0, secToTurns(skill.defDownSeconds || 6));
    }
    if ((skill.atkDownPct || 0) > 0) {
      enemy.atkDownPct = Math.max(enemy.atkDownPct || 0, skill.atkDownPct);
      enemy.atkDownTimer = Math.max(enemy.atkDownTimer || 0, secToTurns(skill.atkDownSeconds || 6));
    }
    if ((skill.healBlockSeconds || 0) > 0) {
      enemy.healBlockTimer = Math.max(enemy.healBlockTimer || 0, secToTurns(skill.healBlockSeconds));
    }
    if ((skill.dotPctAtk || 0) > 0 && casterStats) {
      const dps = (casterStats.atk || 0) * skill.dotPctAtk * DAMAGE_SCALE;
      const dotTurns = secToTurns(skill.dotSeconds || 6);
      const dots = enemy.dots || (enemy.dots = []);
      const existing = dots.find((d) => d.heroId === casterHeroId && d.skillName === skill.name);
      if (existing) {
        existing.dps = Math.max(existing.dps, dps);
        existing.timer = Math.max(existing.timer, dotTurns);
      } else {
        dots.push({ dps, timer: dotTurns, heroId: casterHeroId, skillName: skill.name });
      }
    }
  }

  _heroDealDamage(state, member, heroStats, enemy, opts, skill) {
    if (!enemy || !enemy.alive) return null;
    const rt = this._ensureRuntime(member.hero.id);
    const combos = opts?.combos || (skill ? this._getComboSet(member.hero) : null);
    const focusMul = (rt.focusStacks || 0) > 0 ? 1.45 : 1.0;
    const enemyHpRatio = enemy.hp / Math.max(1, enemy.maxHp);
    const hasDebuff = (enemy.defDownTimer || 0) > 0 || (enemy.atkDownTimer || 0) > 0 || (enemy.healBlockTimer || 0) > 0;
    const hasDots = (enemy.dots || []).length > 0;

    // 计算同分支路线连动增益
    let comboDmgMul = 1.0;
    let extraCritRate = (rt.focusStacks || 0) > 0 ? 0.2 : 0;
    let extraCritDmg = 0;
    let extraArmorPen = 0;
    let extraDefScale = 0;
    let extraLifesteal = 0;

    if (skill && combos && combos.size > 0) {
      if (combos.has('tank:bulwark') && ((rt.tauntTimer || 0) > 0 || (rt.defendTimer || 0) > 0)) {
        extraDefScale += 0.3;
      }
      if (combos.has('tank:suppress') && hasDebuff) {
        comboDmgMul *= 1.28;
        if (enemy.defDownTimer > 0) enemy.defDownTimer += 1;
        if (enemy.atkDownTimer > 0) enemy.atkDownTimer += 1;
      }
      if (combos.has('warrior:berserk') && enemyHpRatio < 0.5) {
        comboDmgMul *= 1.22;
        extraCritRate += 0.25;
      }
      if (combos.has('warrior:bloodlust')) {
        const missingSteps = Math.floor((1 - member.hero.hp / Math.max(1, heroStats.maxHp)) * 10);
        if (missingSteps > 0) {
          comboDmgMul *= 1 + missingSteps * 0.06;
          extraLifesteal += 0.1;
        }
      }
      if (combos.has('warrior:breaker') && (enemy.defDownTimer || 0) > 0 && (skill.targetType === 'all_enemies' || skill.targetType === 'front_row')) {
        comboDmgMul *= 1.3;
        extraArmorPen += 0.15;
      }
      if (combos.has('assassin:shadow') && (enemy.formation?.row === 'back' || enemyHpRatio < 0.6)) {
        extraCritDmg += 0.28;
        extraArmorPen += 0.2;
      }
      if (combos.has('assassin:swift') && (opts?.hitIndex || 0) > 0) {
        comboDmgMul *= 1 + opts.hitIndex * 0.12;
      }
      if (combos.has('archer:snipe') && (enemy.formation?.row === 'back' || this.selectedTargetEnemyUid === enemy.uid)) {
        extraCritRate += 0.2;
        extraArmorPen += 0.25;
      }
      if (combos.has('archer:rain') && (opts?.aliveEnemyCount || 1) >= 2 && (skill.targetType === 'all_enemies' || skill.targetType === 'front_row')) {
        comboDmgMul *= 1.2;
        extraArmorPen += 0.1;
      }
      if (combos.has('mage:pyro') && hasDots) {
        comboDmgMul *= 1.32;
      }
      if (combos.has('mage:arcane') && (skill.targetType === 'single_enemy' || skill.targetType === 'back_row_single')) {
        comboDmgMul *= 1.24;
        extraArmorPen += 0.2;
      }
      if (combos.has('mage:frost') && hasDebuff) {
        comboDmgMul *= 1.25;
        extraCritRate += 1.0; // 碎冰必暴
      }
      if (combos.has('support:harvest') && (hasDebuff || hasDots)) {
        comboDmgMul *= 1.25;
      }
    }

    const effAttacker = {
      ...heroStats,
      critRate: Math.min(1, (heroStats.critRate || 0) + extraCritRate),
      critDmg: (heroStats.critDmg || 1.5) + extraCritDmg,
    };
    const defender =
      (enemy.defDownPct || 0) > 0 ? { ...enemy, def: enemy.def * (1 - enemy.defDownPct) } : enemy;
    const res = calcDamage(
      effAttacker,
      defender,
      {
        ...opts,
        defScaling: (opts?.defScaling || 0) + extraDefScale,
        armorPen: Math.min(0.85, (opts?.armorPen || 0) + extraArmorPen),
        attackerDmgMul: member.formation.dmgDealtMul * focusMul * comboDmgMul,
        defenderTakenMul: enemy.formation.dmgTakenMul,
        attackerLevel: member.hero.level,
        defenderLevel: enemy.level,
        executeBonus: skill ? skill.executeBonus || 0 : 0,
        defenderHpRatio: enemyHpRatio,
      },
      this.rng
    );

    // 刺客·剧毒连动：命中已中毒目标立即引爆每层毒素 +22% 额外爆发伤
    if (skill && combos?.has('assassin:venom') && hasDots) {
      const detonate = Math.round(res.damage * Math.min(0.88, enemy.dots.length * 0.22));
      res.damage += detonate;
    }

    enemy.hp = Math.max(0, enemy.hp - res.damage);
    if (skill) this._applyDebuff(enemy, skill, heroStats, member.hero.id);
    state.statsTracker.totalDamageDealt += res.damage;
    this._ensureRuntime(member.hero.id);
    this.heroMeters[member.hero.id].damage += res.damage;

    const totalHealRatio = (skill?.healRatio || 0) + extraLifesteal;
    if (skill && totalHealRatio > 0) {
      const healVal = Math.round(res.damage * totalHealRatio);
      member.hero.hp = Math.min(heroStats.maxHp, member.hero.hp + healVal);
      this.heroMeters[member.hero.id].healing += healVal;
    }

    if (res.lifestealHeal > 0) {
      member.hero.hp = Math.min(heroStats.maxHp, member.hero.hp + res.lifestealHeal);
      this.heroMeters[member.hero.id].healing += res.lifestealHeal;
    }

    if (this._turnActions) {
      this._turnActions.push({
        kind: 'damage',
        targetSide: 'enemy',
        targetId: enemy.uid,
        targetName: enemy.name,
        amount: res.damage,
        isCrit: res.isCrit,
      });
    }

    this.bus.emit(skill ? Events.COMBAT_SKILL : Events.COMBAT_HIT, {
      source: 'hero',
      heroId: member.hero.id,
      heroName: member.hero.name,
      target: enemy.name,
      skillName: skill ? skill.name : null,
      damage: res.damage,
      isCrit: res.isCrit,
    });

    if (enemy.hp <= 0) {
      this._handleEnemyKilled(state, enemy);
    }
    return res;
  }

  _tryCastEnemySkill(state, enemy, skill, activeMembers) {
    const aliveAllies = this.enemies.filter((e) => e.alive);
    const aliveHeroes = activeMembers.filter((m) => m.hero.alive);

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
    const target = this._pickHeroTarget(activeMembers, preferBack);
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
    const before = target.hp;
    target.hp = Math.min(target.maxHp, target.hp + res.amount);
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

  _enemyDealDamage(state, enemy, targetMember, opts, skill) {
    const heroStats = this.statSystem.getHeroStats(targetMember.hero.id);
    if (!heroStats || !targetMember.hero.alive) return null;

    const rt = this._ensureRuntime(targetMember.hero.id);
    const attacker =
      (enemy.atkDownPct || 0) > 0 ? { ...enemy, atk: enemy.atk * (1 - enemy.atkDownPct) } : enemy;

    const res = calcDamage(
      attacker,
      heroStats,
      {
        ...opts,
        attackerDmgMul: enemy.formation.dmgDealtMul,
        defenderTakenMul: targetMember.formation.dmgTakenMul * ((rt.defendTimer || 0) > 0 ? 0.6 : 1.0),
        attackerLevel: enemy.level,
        defenderLevel: targetMember.hero.level,
      },
      this.rng
    );

    let incoming = res.damage;
    let absorbed = 0;
    if (rt.shield > 0) {
      absorbed = Math.min(rt.shield, incoming);
      rt.shield -= absorbed;
      incoming -= absorbed;
      if (rt.shield <= 0) {
        rt.shield = 0;
        rt.shieldTimer = 0;
      }
    }
    res.absorbed = absorbed;

    targetMember.hero.hp = Math.max(0, targetMember.hero.hp - incoming);
    this.heroMeters[targetMember.hero.id].taken += incoming;

    if (res.lifestealHeal > 0 && (enemy.healBlockTimer || 0) <= 0) {
      enemy.hp = Math.min(enemy.maxHp, enemy.hp + res.lifestealHeal);
    }

    if (this._turnActions) {
      this._turnActions.push({
        kind: 'damage',
        targetSide: 'hero',
        targetId: targetMember.hero.id,
        targetName: targetMember.hero.name,
        amount: incoming,
        absorbed,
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
      damage: incoming,
      absorbed,
      isCrit: res.isCrit,
    });

    if (targetMember.hero.hp <= 0 && targetMember.hero.alive) {
      targetMember.hero.alive = false;
      state.statsTracker.heroDeaths += 1;
      this.bus.emit(Events.COMBAT_HERO_DEATH, {
        heroId: targetMember.hero.id,
        heroName: targetMember.hero.name,
        killer: skill ? `${enemy.name}【${skill.name}】` : enemy.name,
      });
    }
    return res;
  }

  _handleEnemyKilled(state, enemy) {
    enemy.alive = false;
    if (this.selectedTargetEnemyUid === enemy.uid) {
      this.selectedTargetEnemyUid = null;
    }
    state.statsTracker.totalKills += 1;

    const stageCfg = getStageConfig(enemy.stage);
    const reward = stageCfg.rewardProfile;
    const { avgExpBonus, avgGoldBonus } = this.statSystem.partySummary;

    const autoMul = state.options.autoAdvance ? BALANCE_CONSTANTS.AUTO_REWARD_MUL : 1;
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
  }

  _checkWaveCleared(state) {
    if (this.enemies.some((e) => e.alive)) return false;

    const wasElite = this.isBossEncounter;
    const clearedStage = state.stage.current;
    const clearedCfg = getStageConfig(clearedStage);
    this.respawnTimer = 0.6;
    this.awaitingPlayerAction = false;
    this.activeTurnActor = null;
    this._activeActorTurnStarted = false;

    if (wasElite && clearedCfg.rewardProfile.allowLoot) {
      if (clearedCfg.rewardProfile.clearBonusDrops > 0) {
        const chestItems = this.loot.rollMajorClearChest(
          state,
          clearedStage,
          clearedCfg.rewardProfile.clearBonusDrops
        );
        if (chestItems.length > 0) {
          this.statSystem.recalculateAll(state);
          this.bus.emit(Events.STATS_RECALCULATED, { summary: this.statSystem.partySummary });
        }
      }
      if (this.forge) {
        this.forge.rollMajorMaterialBundle(state, clearedStage);
      }
      // 英雄碎片：大关通关 60% 掉落 1~2 个（抽卡资源）
      if (this.rng.chance(0.6)) {
        const shards = this.rng.int(1, 2);
        state.currencies.shards = (state.currencies.shards || 0) + shards;
        state.statsTracker.totalShardsEarned = (state.statsTracker.totalShardsEarned || 0) + shards;
      }
      // 宝石：大关 45% 掉落 1 颗（用于钻孔镶嵌）
      if (this.rng.chance(0.45)) {
        const gemId = this.rng.pick(Object.keys(GEMS));
        state.gems[gemId] = (state.gems[gemId] || 0) + 1;
      }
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
      : this.progression.onWaveCleared(state, wasElite);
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
    this.enemies = [];
    this.respawnTimer = 1.0;
    this.awaitingPlayerAction = false;
    this.activeTurnActor = null;
    this._activeActorTurnStarted = false;

    if (wasElite) {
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
