import { Events } from '../core/EventBus.js';
import { BALANCE_CONSTANTS, enemyUnitBaseStats } from '../data/formulas.js';
import { getStageConfig, parseStageIndex } from '../data/monsters.js';
import { isUnlocked } from '../data/unlocks.js';

/**
 * 一键扫荡系统
 * - 只能扫荡「已通关」的节点（stage < maxUnlocked）；
 * - 冷却随关卡号递增（拉长战线），扫荡收益低于手动战斗；
 * - 大关扫荡额外产出 1 件装备。
 */
export class SweepSystem {
  constructor(bus, rng, party, stats, progression, loot, forge = null) {
    this.bus = bus;
    this.rng = rng;
    this.party = party;
    this.stats = stats;
    this.progression = progression;
    this.loot = loot;
    this.forge = forge;
  }

  getCooldownSeconds(stage) {
    const raw =
      BALANCE_CONSTANTS.SWEEP_COOLDOWN_BASE + Math.max(1, stage) * BALANCE_CONSTANTS.SWEEP_COOLDOWN_PER_STAGE;
    return Math.min(BALANCE_CONSTANTS.SWEEP_COOLDOWN_MAX, Math.round(raw));
  }

  getCooldownLeft(state) {
    const readyAt = state.sweep?.readyAt || 0;
    return Math.max(0, readyAt - state.meta.playTimeSeconds);
  }

  canSweep(state, stage) {
    if (!isUnlocked(state, 'sweep')) {
      return { ok: false, reason: `推关至 ${parseStageIndex(5).chapter} 章后解锁扫荡` };
    }
    const s = Math.max(1, Math.floor(stage ?? state.stage.current));
    if (s >= state.stage.maxUnlocked) {
      return { ok: false, reason: '该关卡尚未通关，无法扫荡' };
    }
    const cd = this.getCooldownLeft(state);
    if (cd > 0) return { ok: false, reason: `扫荡冷却中（${Math.ceil(cd)} 秒）`, cooldown: cd };
    return { ok: true, stage: s };
  }

  /** 结算单节点扫荡收益（纯数值，不进入战斗） */
  sweep(state, stage) {
    const check = this.canSweep(state, stage);
    if (!check.ok) return check;

    const s = check.stage;
    const cfg = getStageConfig(s);
    let exp = 0;
    let gold = 0;

    if (cfg.isMajor) {
      for (const m of cfg.eliteSquad.members) {
        const base = enemyUnitBaseStats(s, m.classId, {
          isEliteSquad: true,
          isCaptain: Boolean(m.isCaptain),
          slotIndex: m.slotIndex,
        });
        exp += base.expReward;
        gold += base.goldReward;
      }
      exp = Math.round(exp * cfg.rewardProfile.expMul);
      gold = Math.round(gold * cfg.rewardProfile.goldMul);
    } else {
      for (let w = 0; w < cfg.waves; w++) {
        const squad = cfg.patrolPool[w % cfg.patrolPool.length];
        for (const m of squad.members) {
          const base = enemyUnitBaseStats(s, m.classId, {
            isEliteSquad: false,
            slotIndex: m.slotIndex,
          });
          exp += base.expReward;
          gold += base.goldReward;
        }
      }
      exp = Math.round(exp * cfg.rewardProfile.expMul);
      gold = Math.round(gold * cfg.rewardProfile.goldMul);
    }

    const { avgExpBonus, avgGoldBonus } = this.stats.partySummary;
    const autoMul = state.options.autoAdvance ? BALANCE_CONSTANTS.AUTO_REWARD_MUL : 1;
    const mul = BALANCE_CONSTANTS.SWEEP_REWARD_MUL * autoMul;

    const expGain = Math.round(exp * 4 * (1 + avgExpBonus) * mul);
    const goldGain = Math.round(gold * (1 + avgGoldBonus) * mul);

    this.progression.gainGold(state, goldGain);
    const leveledUp = this.progression.gainPartyExp(state, expGain);

    let item = null;
    if (cfg.isMajor) {
      item = this.loot.rollDrop(state, s, true, true);
    }
    const materials = this.forge ? this.forge.rollStageMaterialBundle(state, s) : {};

    state.sweep = state.sweep || {};
    state.sweep.count = (state.sweep.count || 0) + 1;
    state.sweep.readyAt = state.meta.playTimeSeconds + this.getCooldownSeconds(s);
    state.statsTracker.totalKills += cfg.isMajor ? 4 : cfg.waves * 3;

    this.bus.emit(Events.STAGE_SWEPT, {
      stage: s,
      expGain,
      goldGain,
      item,
      materials,
      cooldown: this.getCooldownSeconds(s),
      leveledUp,
    });
    return {
      ok: true,
      stage: s,
      exp: expGain,
      gold: goldGain,
      item,
      materials,
      cooldown: this.getCooldownSeconds(s),
      leveledUp,
    };
  }
}
