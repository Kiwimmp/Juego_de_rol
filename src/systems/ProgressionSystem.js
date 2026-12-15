import { Events } from '../core/EventBus.js';
import { RECRUIT_CONFIG } from '../data/classes.js';
import { expToNextLevel } from '../data/formulas.js';
import { getStageConfig } from '../data/monsters.js';

/**
 * 小队成长与 3+1 关卡推进系统
 * ----------------------------------------------------------------------------
 * - 小关 (X-1 / X-2 / X-3)：清理完当前节点（单波巡逻队）解锁下一节点；
 *   - 若当前为 X-3 且下一节点 X-4（大关）正在重试冷却中，则留在 X-3 继续刷金币与经验发育，
 *     冷却归零后自动进入 X-4 攻坚。
 * - 大关 (X-4)：击败整支 六人 精英小队即解锁下一完整关卡 (X+1)-1；
 *   - 关闭 autoAdvance 时可停留在 X-4 反复刷装备，或停留在任意小关反复刷金币/经验。
 */
export class ProgressionSystem {
  constructor(bus, partySystem) {
    this.bus = bus;
    this.partySystem = partySystem;
  }

  /**
   * 共享经验池模式：所有来源（推关/种田/养殖/经验秘药/离线）获得的经验全部投入 state.currencies.expPool，
   * 不再直接自动发给角色，由玩家在「角色」界面自由指定分配给任意英雄升级。
   * 若开启 options.autoLevelUp，则会顺带自动从经验池均分升级出战 4 人。
   */
  gainPartyExp(state, amount) {
    if (amount <= 0) return [];
    const gain = Math.round(amount);
    state.currencies.expPool = (state.currencies.expPool || 0) + gain;
    state.statsTracker.totalExpEarned += gain;

    if (state.options?.autoLevelUp) {
      return this.autoLevelUpParty(state);
    }
    return [];
  }

  /**
   * 计算指定英雄连续升 N 级所需的总经验（或计算当前经验池最多能升几级）
   */
  previewHeroLevelUp(state, heroId, targetLevels = 1) {
    const hero = this.partySystem.getHeroById(state, heroId);
    if (!hero) return { canLevels: 0, totalCost: 0, nextCost: 0 };
    const pool = state.currencies.expPool || 0;
    const nextCost = Math.max(1, hero.expToNext - (hero.exp || 0));

    let simLv = hero.level;
    let simExp = hero.exp || 0;
    let remainingPool = pool;
    let canLevels = 0;
    let totalCost = 0;
    const limit = targetLevels === 'max' ? 500 : Math.max(1, Math.floor(targetLevels));

    for (let i = 0; i < limit; i++) {
      const need = Math.max(1, expToNextLevel(simLv) - simExp);
      if (remainingPool < need) break;
      remainingPool -= need;
      totalCost += need;
      simLv += 1;
      simExp = 0;
      canLevels += 1;
    }

    return { canLevels, totalCost, nextCost };
  }

  /**
   * 从共享经验池扣除经验，给指定英雄升 N 级（支持 levels = 1 / 5 / 10 / 'max'）
   */
  levelUpHeroFromPool(state, heroId, levels = 1) {
    const hero = this.partySystem.getHeroById(state, heroId);
    if (!hero) return { ok: false, reason: '无效英雄', levelsGained: 0, expSpent: 0 };

    const preview = this.previewHeroLevelUp(state, heroId, levels);
    if (preview.canLevels <= 0) {
      return {
        ok: false,
        reason: `经验池不足（升下一级需 ${preview.nextCost} 经验）`,
        levelsGained: 0,
        expSpent: 0,
        need: preview.nextCost,
      };
    }

    state.currencies.expPool -= preview.totalCost;
    hero.level += preview.canLevels;
    hero.exp = 0;
    hero.expToNext = expToNextLevel(hero.level);
    this.partySystem.onHeroLevelUp?.(hero);

    this.bus.emit(Events.HERO_LEVEL_UP, {
      heroId: hero.id,
      heroName: hero.name,
      level: hero.level,
      levelsGained: preview.canLevels,
    });

    return {
      ok: true,
      hero,
      levelsGained: preview.canLevels,
      expSpent: preview.totalCost,
    };
  }

  /**
   * 一键从经验池「均分升级」当前出战的 4 名英雄（每次优先给当前等级最低的出战英雄升 1 级）
   */
  autoLevelUpParty(state, maxSteps = 200) {
    const active = this.partySystem.getActiveMembers(state).map((m) => m.hero);
    if (active.length === 0) return [];

    /** @type {Map<string, { hero: object, levelsGained: number }>} */
    const upgradedMap = new Map();

    for (let step = 0; step < maxSteps; step++) {
      // 找到等级最低且当前经验池够升 1 级的出战英雄
      const sorted = [...active].sort((a, b) => a.level - b.level);
      let boughtThisRound = false;
      for (const h of sorted) {
        const need = Math.max(1, h.expToNext - (h.exp || 0));
        if ((state.currencies.expPool || 0) >= need) {
          state.currencies.expPool -= need;
          h.level += 1;
          h.exp = 0;
          h.expToNext = expToNextLevel(h.level);
          const entry = upgradedMap.get(h.id) || { hero: h, levelsGained: 0 };
          entry.levelsGained += 1;
          upgradedMap.set(h.id, entry);
          boughtThisRound = true;
          break;
        }
      }
      if (!boughtThisRound) break;
    }

    const result = [...upgradedMap.values()];
    for (const item of result) {
      this.partySystem.onHeroLevelUp?.(item.hero);
      this.bus.emit(Events.HERO_LEVEL_UP, {
        heroId: item.hero.id,
        heroName: item.hero.name,
        level: item.hero.level,
        levelsGained: item.levelsGained,
      });
    }
    return result;
  }

  gainGold(state, amount) {
    if (amount <= 0) return;
    state.currencies.gold += amount;
    state.statsTracker.totalGoldEarned += amount;
  }

  onWaveCleared(state, wasMajor, manual = false) {
    const stageCfg = getStageConfig(state.stage.current);

    // 击败大关 (X-4) 六人 精英小队
    if (wasMajor || stageCfg.isMajor) {
      state.statsTracker.bossKills += 1;
      state.stage.bossPending = false;
      state.stage.bossRetryCooldown = 0;
      state.stage.bossConsecutiveFails = 0;
      state.stage.stageWaves = 0;

      const next = state.stage.current + 1;
      if (next > state.stage.maxUnlocked) {
        state.stage.maxUnlocked = next;
      }

      // 开启自动推关：击败大关后自动推进到下一章首关 (X+1)-1
      if (!manual && state.options.autoAdvance) {
        state.stage.current = next;
        this.bus.emit(Events.STAGE_CHANGED, {
          stage: state.stage.current,
          maxUnlocked: state.stage.maxUnlocked,
          stageConfig: getStageConfig(state.stage.current),
        });
        return { spawnBossNext: false, stageAdvanced: true };
      }
      // 关闭自动推关：停留在大关，可反复刷装备
      return { spawnBossNext: true, stageAdvanced: false };
    }

    // 小关 (X-1 / X-2 / X-3) 巡逻波次推进
    state.stage.stageWaves = Math.min(stageCfg.waves, (state.stage.stageWaves || 0) + 1);
    if (state.stage.stageWaves < stageCfg.waves) {
      return { spawnBossNext: false, stageAdvanced: false };
    }

    const nextStage = state.stage.current + 1;
    const nextCfg = getStageConfig(nextStage);
    state.stage.stageWaves = 0;
    if (nextStage > state.stage.maxUnlocked) {
      state.stage.maxUnlocked = nextStage;
    }

    // 开启自动推关：清完当前节点后自动进入下一关；若下一关是大关且关闭了自动挑大关或处于重试冷却中，则留在当前小关发育
    const blockedByBossGate =
      nextCfg.isMajor &&
      (state.options.autoChallengeBoss === false || (state.stage.bossRetryCooldown || 0) > 0);
    if (!manual && state.options.autoAdvance && !blockedByBossGate) {
      state.stage.current = nextStage;
      this.bus.emit(Events.STAGE_CHANGED, {
        stage: state.stage.current,
        maxUnlocked: state.stage.maxUnlocked,
        stageConfig: nextCfg,
      });
      return { spawnBossNext: Boolean(nextCfg.isMajor), stageAdvanced: true };
    }

    return { spawnBossNext: false, stageAdvanced: false, needManualAdvance: true };
  }

  setStage(state, targetStage) {
    const clamped = Math.max(1, Math.min(state.stage.maxUnlocked, Math.floor(targetStage)));
    state.stage.current = clamped;
    state.stage.stageWaves = 0;
    state.stage.bossPending = false;
    state.stage.bossRetryCooldown = 0;
    state.stage.bossConsecutiveFails = 0;
    this.bus.emit(Events.STAGE_CHANGED, {
      stage: state.stage.current,
      maxUnlocked: state.stage.maxUnlocked,
      stageConfig: getStageConfig(clamped),
    });
    return clamped;
  }
}
