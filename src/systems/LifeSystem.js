import { Events } from '../core/EventBus.js';
import { BALANCE_CONSTANTS, enemyUnitBaseStats } from '../data/formulas.js';
import {
  calcLifeUpgradeCost,
  LIFE_ACTIVITIES,
  LIFE_ACTIVITY_LIST,
  MATERIALS,
} from '../data/lifeSkills.js';

/**
 * 养成产出系统 (LifeSystem：极简 3 大核心资源)
 * - 农田种田 -> 全队经验值 (EXP)
 * - 海湾钓鱼 -> 金币 (Gold)
 * - 牧场养殖 -> 金币 + 经验双产
 * - 矿坑挖矿 -> 强化石 (enhance_stone)
 *
 * 注：不产出任何具象特产/锻造原料（小麦/鱼/兽皮/矿石等已独立归属锻造与商店系统）。
 */
export class LifeSystem {
  constructor(bus, rng, progressionSystem = null, statSystem = null) {
    this.bus = bus;
    this.rng = rng;
    this.progression = progressionSystem;
    this.statSystem = statSystem;
  }

  setDependencies(progressionSystem, statSystem) {
    this.progression = progressionSystem;
    this.statSystem = statSystem;
  }

  /**
   * 计算当前最高解锁关卡对应的「1 波基准经验 / 1 波基准金币」
   */
  getWaveRewardBaseline(state) {
    const stage = Math.max(1, state.stage?.maxUnlocked || 1);
    const sample = enemyUnitBaseStats(stage, 'bruiser', { isEliteSquad: false, slotIndex: 0 });
    return {
      // 共享经验池口径：4 人份经验汇入经验池（与推关保持同量纲）
      waveExp: Math.max(80, Math.round(sample.expReward * 3 * 4)),
      waveGold: Math.max(15, Math.round(sample.goldReward * 3)),
    };
  }

  /**
   * 计算某作业项单周期的期望产出（用于 UI 实时展示）
   */
  estimateTaskYield(state, task) {
    const { waveExp, waveGold } = this.getWaveRewardBaseline(state);
    const exp = task.expWaves > 0 ? Math.max(1, Math.round(waveExp * task.expWaves)) : 0;
    const gold = task.goldWaves > 0 ? Math.max(1, Math.round(waveGold * task.goldWaves)) : 0;
    return { exp, gold, stoneMin: task.stoneMin || 0, stoneMax: task.stoneMax || 0 };
  }

  update(state, dt) {
    if (!state.life) return;
    let leveledUpAny = false;

    for (const cfg of LIFE_ACTIVITY_LIST) {
      const slot = state.life[cfg.id];
      if (!slot) continue;
      const task = cfg.tasks.find((t) => t.id === slot.taskId) || cfg.tasks[0];
      if (!task) continue;

      const cycleDuration = this.getCycleDuration(cfg, task, slot.level);
      slot.progress += dt;

      let safety = 0;
      while (slot.progress >= cycleDuration && safety < 20) {
        slot.progress -= cycleDuration;
        safety++;
        if (this._harvestOnce(state, cfg, task, slot.level)) {
          leveledUpAny = true;
        }
      }
    }

    if (leveledUpAny && this.statSystem) {
      this.statSystem.recalculateAll(state);
      this.bus.emit(Events.STATS_RECALCULATED, { summary: this.statSystem.partySummary });
    }
  }

  /**
   * 离线养成产出结算：直接发放离线期间种田/钓鱼/养殖/挖矿产出的经验、金币与强化石
   */
  applyOfflineProduction(state, effectiveSeconds) {
    const summary = { exp: 0, gold: 0, enhanceStones: 0 };
    if (!state.life || effectiveSeconds < 5) return summary;

    const budget = effectiveSeconds * BALANCE_CONSTANTS.OFFLINE_EFFICIENCY;
    const { waveExp, waveGold } = this.getWaveRewardBaseline(state);

    for (const cfg of LIFE_ACTIVITY_LIST) {
      const slot = state.life[cfg.id];
      if (!slot) continue;
      const task = cfg.tasks.find((t) => t.id === slot.taskId) || cfg.tasks[0];
      if (!task) continue;

      const cycleDuration = this.getCycleDuration(cfg, task, slot.level);
      const cycles = Math.floor(budget / Math.max(0.5, cycleDuration));
      if (cycles <= 0) continue;

      const avgDoubleMul = 1 + this.getDoubleChance(cfg, slot.level);

      if (task.expWaves > 0) {
        const expGain = Math.round(cycles * waveExp * task.expWaves * avgDoubleMul);
        if (expGain > 0) {
          summary.exp += expGain;
          state.lifeTracker.totalExp += expGain;
          if (this.progression) this.progression.gainPartyExp(state, expGain);
        }
      }

      if (task.goldWaves > 0) {
        const goldGain = Math.round(cycles * waveGold * task.goldWaves * avgDoubleMul);
        if (goldGain > 0) {
          summary.gold += goldGain;
          state.lifeTracker.totalGold += goldGain;
          if (this.progression) this.progression.gainGold(state, goldGain);
        }
      }

      if (task.stoneMax > 0) {
        const avgStones = ((task.stoneMin + task.stoneMax) / 2) * avgDoubleMul;
        const stones = Math.round(cycles * avgStones);
        if (stones > 0) {
          summary.enhanceStones += stones;
          state.lifeTracker.totalStones += stones;
          this.addMaterial(state, 'enhance_stone', stones);
        }
      }
    }

    return summary;
  }

  getCycleDuration(cfg, task, level) {
    const speedMul = 1 + Math.max(0, level - 1) * cfg.speedPerLevel;
    return Math.max(1.2, task.duration / speedMul);
  }

  getDoubleChance(cfg, level) {
    return Math.min(0.8, Math.max(0, level - 1) * cfg.doubleChancePerLevel);
  }

  selectTask(state, activityId, taskId) {
    const cfg = LIFE_ACTIVITIES[activityId];
    const slot = state.life?.[activityId];
    if (!cfg || !slot) return { ok: false, reason: '无效设施' };
    const task = cfg.tasks.find((t) => t.id === taskId);
    if (!task) return { ok: false, reason: '无效作业项' };
    if (slot.level < task.unlockLevel) {
      return { ok: false, reason: `需要设施 Lv.${task.unlockLevel} 解锁` };
    }
    slot.taskId = task.id;
    slot.progress = 0;
    return { ok: true, task };
  }

  upgradeFacility(state, activityId) {
    const cfg = LIFE_ACTIVITIES[activityId];
    const slot = state.life?.[activityId];
    if (!cfg || !slot) return { ok: false, reason: '无效设施' };
    if (slot.level >= cfg.maxLevel) return { ok: false, reason: '已达最高等级' };

    const cost = calcLifeUpgradeCost(cfg, slot.level);
    if (state.currencies.gold < cost) {
      return { ok: false, reason: '金币不足', cost };
    }
    state.currencies.gold -= cost;
    slot.level += 1;

    this.bus.emit(Events.LIFE_UPGRADED, {
      activityId,
      name: cfg.name,
      level: slot.level,
      cost,
    });
    return { ok: true, level: slot.level, cost };
  }

  getLifeAuraModifiers(state) {
    const mods = [];
    if (!state.life) return mods;
    for (const cfg of LIFE_ACTIVITY_LIST) {
      const lv = state.life[cfg.id]?.level || 1;
      const bonusLevel = Math.max(0, lv - 1);
      if (bonusLevel <= 0) continue;
      const mode = cfg.auraStat === 'critRate' ? 'flat' : 'pct';
      mods.push({
        stat: cfg.auraStat,
        mode,
        value: bonusLevel * cfg.auraPerLevel,
      });
    }
    return mods;
  }

  addMaterial(state, materialId, qty) {
    if (!MATERIALS[materialId] || qty <= 0) return;
    state.materials[materialId] = (state.materials[materialId] || 0) + qty;
  }

  hasMaterials(state, reqMap) {
    for (const [matId, need] of Object.entries(reqMap || {})) {
      if ((state.materials[matId] || 0) < need) return false;
    }
    return true;
  }

  consumeMaterials(state, reqMap) {
    if (!this.hasMaterials(state, reqMap)) return false;
    for (const [matId, need] of Object.entries(reqMap || {})) {
      state.materials[matId] -= need;
    }
    return true;
  }

  _harvestOnce(state, cfg, task, level) {
    const isDouble = this.rng.chance(this.getDoubleChance(cfg, level));
    const mul = isDouble ? 2 : 1;
    const { waveExp, waveGold } = this.getWaveRewardBaseline(state);

    let expGain = 0;
    let goldGain = 0;
    let stoneGain = 0;
    let leveledUp = false;

    if (task.expWaves > 0) {
      expGain = Math.max(1, Math.round(waveExp * task.expWaves * mul));
      state.lifeTracker.totalExp += expGain;
      if (this.progression) {
        const ups = this.progression.gainPartyExp(state, expGain);
        if (ups.length > 0) leveledUp = true;
      }
    }

    if (task.goldWaves > 0) {
      goldGain = Math.max(1, Math.round(waveGold * task.goldWaves * mul));
      state.lifeTracker.totalGold += goldGain;
      if (this.progression) this.progression.gainGold(state, goldGain);
    }

    if (task.stoneMax > 0) {
      stoneGain = this.rng.int(task.stoneMin, task.stoneMax) * mul;
      state.lifeTracker.totalStones += stoneGain;
      this.addMaterial(state, 'enhance_stone', stoneGain);
    }

    // 牧场是抽卡资源（英雄碎片）的主要产出：每次收获 25% 概率 +1 碎片
    if (cfg.id === 'ranching' && this.rng.chance(0.25)) {
      state.currencies.shards = (state.currencies.shards || 0) + 1;
      state.statsTracker.totalShardsEarned = (state.statsTracker.totalShardsEarned || 0) + 1;
    }

    this.bus.emit(Events.LIFE_HARVESTED, {
      activityId: cfg.id,
      activityName: cfg.name,
      taskName: task.name,
      isDouble,
      expGain,
      goldGain,
      stoneGain,
    });

    return leveledUp;
  }
}
