import { Events } from '../core/EventBus.js';
import {
  BALANCE_CONSTANTS,
  calcBossTimeLimit,
  calcMitigation,
  DAMAGE_SCALE,
  enemyUnitBaseStats,
} from '../data/formulas.js';
import { ITEM_RARITIES, LOOT_CONFIG } from '../data/items.js';
import { getStageConfig } from '../data/monsters.js';

/**
 * 离线挂机结算系统 (严格对齐 3+1 关卡产出规则)
 * - 小关 (X-1 / X-2 / X-3)：只产出高额金币与经验，不掉落装备；
 * - 大关 (X-4)：击败 六人精英小队后掉落装备（成员 + 队长 + 通关宝箱）与少量金币经验；
 *   若停在大关且关闭自动推关，离线期间可反复刷该大关装备；若大关打不过则自动退回 X-3 刷金币经验。
 */
export class OfflineSystem {
  constructor(bus, partySystem, statSystem, progressionSystem, lootSystem, lifeSystem = null, forgeSystem = null) {
    this.bus = bus;
    this.party = partySystem;
    this.statSystem = statSystem;
    this.progression = progressionSystem;
    this.loot = lootSystem;
    this.life = lifeSystem;
    this.forge = forgeSystem;
  }

  applyOfflineProgress(state, rawSeconds) {
    if (rawSeconds < 5) return null;

    const effectiveSeconds = Math.min(Math.max(0, rawSeconds), BALANCE_CONSTANTS.MAX_OFFLINE_SECONDS);
    const activeBefore = this.party.getActiveMembers(state);
    const prevAvgLevel =
      activeBefore.length > 0
        ? Math.round(activeBefore.reduce((s, m) => s + m.hero.level, 0) / activeBefore.length)
        : 1;
    const prevStage = state.stage.current;

    let budgetSec = this.productionOnly ? 0 : effectiveSeconds * BALANCE_CONSTANTS.OFFLINE_EFFICIENCY;
    const chunkSec = 20;

    let totalKills = 0;
    let totalExp = 0;
    let totalGold = 0;
    let extraSalvageGold = 0;
    let itemsRolled = 0;
    let equippedCount = 0;
    let bossKills = 0;
    let actualLootRollsLeft = 320;
    let bossCooldown = 0;

    const highRarities = ITEM_RARITIES.slice(LOOT_CONFIG.BOSS_MIN_RARITY_INDEX);
    const totalHighW = highRarities.reduce((s, r) => s + r.weight, 0);
    const avgHighSalvage =
      highRarities.reduce((s, r) => s + r.salvageGold * r.weight, 0) / totalHighW;

    while (budgetSec > 0.5) {
      const dt = Math.min(chunkSec, budgetSec);
      budgetSec -= dt;
      if (bossCooldown > 0) bossCooldown = Math.max(0, bossCooldown - dt);

      this.statSystem.recalculateAll(state);
      const { totalEffectiveDps, avgGoldBonus, avgExpBonus } = this.statSystem.partySummary;
      const partyDps = Math.max(1, totalEffectiveDps);
      const stage = state.stage.current;
      const stageCfg = getStageConfig(stage);

      // ========== 情况 A：当前处于大关 (X-4，专注装备掉落) ==========
      if (stageCfg.isMajor) {
        const eliteStats = this._estimateSquadProfile(stage, stageCfg.eliteSquad.members, true);
        const check = this._canClearMajor(state, stage, eliteStats, partyDps);

        if (check.canWin) {
          const runs = state.options.autoAdvance
            ? 1
            : Math.max(1, Math.floor(dt / Math.max(4, check.estBossTtk + 1.0)));

          for (let r = 0; r < runs; r++) {
            bossKills += 1;
            state.statsTracker.bossKills += 1;
            const bExp = Math.round(eliteStats.totalExp * stageCfg.rewardProfile.expMul * (1 + avgExpBonus)) * 4;
            const bGold = Math.round(eliteStats.totalGold * stageCfg.rewardProfile.goldMul * (1 + avgGoldBonus));
            totalKills += eliteStats.count;
            totalExp += bExp;
            totalGold += bGold;
            state.statsTracker.totalKills += eliteStats.count;
            this.progression.gainGold(state, bGold);
            this.progression.gainPartyExp(state, bExp);

            const dropCount = stageCfg.rewardProfile.clearBonusDrops + Math.round(
              LOOT_CONFIG.BOSS_DROP_CHANCE + (eliteStats.count - 1) * LOOT_CONFIG.MAJOR_MEMBER_DROP_CHANCE
            );
            itemsRolled += dropCount;
            const rollNow = Math.min(dropCount, actualLootRollsLeft);
            for (let i = 0; i < rollNow; i++) {
              actualLootRollsLeft--;
              const item = this.loot.generateItem(state, stage, i < 2, true);
              const res = this.loot.handleAcquiredItem(state, item);
              if (res.action === 'equipped') equippedCount++;
            }
            const overflow = dropCount - rollNow;
            if (overflow > 0) {
              const salv = Math.round(overflow * avgHighSalvage * Math.pow(1.13, stage - 1));
              extraSalvageGold += salv;
              this.progression.gainGold(state, salv);
            }
            // 大关通关附带锻造/商贸原料箱
            if (this.forge) {
              this.forge.rollMajorMaterialBundle(state, stage);
            }
          }

          if (stage >= state.stage.maxUnlocked) {
            state.stage.maxUnlocked = stage + 1;
          }
          if (state.options.autoAdvance) {
            state.stage.current = stage + 1;
            state.stage.stageWaves = 0;
          }
          bossCooldown = 0;
        } else {
          // 大关打不过 -> 退回本章节小关 X-3 刷金币与经验发育
          bossCooldown = 120;
          if (state.options.autoAdvance && stage > 1) {
            state.stage.current = stage - 1;
            state.stage.stageWaves = 0;
          }
        }

        continue;
      }

      // ========== 情况 B：当前处于小关 (X-1 / X-2 / X-3，专注金币与经验) ==========
      const patrolStats = this._estimateAveragePatrol(stage, stageCfg.patrolPool);
      const waveDuration = patrolStats.totalHp / partyDps + 0.65;
      const wavesCleared = dt / Math.max(0.9, waveDuration);

      const chunkKills = Math.max(1, Math.round(wavesCleared * patrolStats.count));
      const chunkExp =
        Math.round(wavesCleared * patrolStats.totalExp * stageCfg.rewardProfile.expMul * (1 + avgExpBonus)) * 4;
      const chunkGold = Math.round(
        wavesCleared * patrolStats.totalGold * stageCfg.rewardProfile.goldMul * (1 + avgGoldBonus)
      );

      totalKills += chunkKills;
      totalExp += chunkExp;
      totalGold += chunkGold;

      this.progression.gainGold(state, chunkGold);
      const leveledUp = this.progression.gainPartyExp(state, chunkExp);
      state.statsTracker.totalKills += chunkKills;

      if (leveledUp.length > 0 && bossCooldown > 0) {
        bossCooldown = Math.max(0, bossCooldown - 35);
      }

      // 小关推进（单节点单波）
      state.stage.stageWaves = (state.stage.stageWaves || 0) + wavesCleared;
      if (state.stage.stageWaves >= stageCfg.waves) {
        if (this.forge) this.forge.rollStageMaterialBundle(state, stage);
        const nextStage = stage + 1;
        if (nextStage > state.stage.maxUnlocked) {
          state.stage.maxUnlocked = nextStage;
        }
        if (state.options.autoAdvance) {
          const nextCfg = getStageConfig(nextStage);
          if (nextCfg.isMajor) {
            if (state.options.autoChallengeBoss && bossCooldown <= 0) {
              state.stage.current = nextStage;
              state.stage.stageWaves = 0;
            } else {
              state.stage.stageWaves = 0;
            }
          } else {
            // 最多推进到本章节的 X-3 或 X-4 停下校验
            const stagesCleared = Math.floor(state.stage.stageWaves / stageCfg.waves);
            const nextMajorStage = Math.ceil(stage / 4) * 4;
            const target = Math.min(nextMajorStage, stage + stagesCleared);
            const targetCfg = getStageConfig(target);
            state.stage.current =
              targetCfg.isMajor && (!state.options.autoChallengeBoss || bossCooldown > 0)
                ? target - 1
                : target;
            if (state.stage.current > state.stage.maxUnlocked) {
              state.stage.maxUnlocked = state.stage.current;
            }
            state.stage.stageWaves = 0;
          }
        } else {
          state.stage.stageWaves = 0;
        }
      }
    }

    // 同步结算 4 条核心养成产线的离线收益（经验 / 金币 / 强化石）
    const lifeOffline = this.life
      ? this.life.applyOfflineProduction(state, effectiveSeconds)
      : { exp: 0, gold: 0, enhanceStones: 0 };

    this.statSystem.recalculateAll(state);
    if (!this.productionOnly) for (const hero of state.roster) {
      const st = this.statSystem.getHeroStats(hero.id);
      hero.alive = true;
      if (st) hero.hp = st.maxHp;
    }

    const activeAfter = this.party.getActiveMembers(state);
    const newAvgLevel =
      activeAfter.length > 0
        ? Math.round(activeAfter.reduce((s, m) => s + m.hero.level, 0) / activeAfter.length)
        : 1;

    const report = {
      rawSeconds,
      effectiveSeconds,
      capped: rawSeconds > BALANCE_CONSTANTS.MAX_OFFLINE_SECONDS,
      kills: totalKills,
      bossKills,
      exp: totalExp + lifeOffline.exp,
      gold: totalGold + lifeOffline.gold,
      extraSalvageGold,
      prevStage,
      newStage: state.stage.current,
      prevAvgLevel,
      newAvgLevel,
      itemsRolled,
      equippedCount,
      lifeOffline,
    };

    this.bus.emit(Events.STATS_RECALCULATED, { summary: this.statSystem.partySummary });
    this.bus.emit(Events.OFFLINE_REPORT, report);
    return report;
  }

  _canClearMajor(state, stage, eliteStats, partyDps) {
    const timeLimit = calcBossTimeLimit(stage);
    const activeMembers = this.party.getActiveMembers(state);

    // 考虑 V8.0 辅助增益（吟游者/诅咒术士）与终极技能/反击的实战等效输出系数
    let teamOffenseBonus = 1.0;
    for (const m of activeMembers) {
      const charId = m.hero.characterId || m.hero.classId;
      if (charId === 'war_bard') teamOffenseBonus += 0.14;
      else if (charId === 'curse_warlock') teamOffenseBonus += 0.16;
      else if (charId === 'berserker_guard') teamOffenseBonus += 0.04;
      if (m.hero.equippedUltimateId) teamOffenseBonus += 0.03;
    }
    const effectivePartyDps = Math.max(1, partyDps * Math.min(1.45, teamOffenseBonus));
    const estBossTtk = (eliteStats.totalHp * 1.12) / effectivePartyDps;

    let partyEhp = 0;
    let partySustainedHps = 0;
    const avgHeroMaxHp =
      activeMembers.reduce((s, m) => s + (this.statSystem.getHeroStats(m.hero.id)?.maxHp || 0), 0) /
      Math.max(1, activeMembers.length);

    for (const m of activeMembers) {
      const st = this.statSystem.getHeroStats(m.hero.id);
      if (!st) continue;
      const avgDef = (st.def || 0) * 0.6 + (st.magicDef || st.def || 0) * 0.4;
      const mit = calcMitigation(avgDef, Math.min(stage, m.hero.level));
      partyEhp += st.maxHp / Math.max(0.25, 1 - mit);
      partySustainedHps += st.hpRegen + st.effectiveDps * (st.lifesteal || 0);

      const healAtkStat = Math.max(st.atk || 0, st.magicAtk || 0);
      const skillsToEval = [
        ...this.statSystem.getEquippedActiveSkills(m.hero),
        ...(this.statSystem.getEquippedUltimateSkill(m.hero) ? [this.statSystem.getEquippedUltimateSkill(m.hero)] : []),
      ];
      for (const sk of skillsToEval) {
        const cycleSec = sk.type === 'ultimate' ? 12 : Math.max(2.2, (sk.cooldownTurns || 2) * 2.2);
        const targets = sk.targetType === 'all_allies' ? activeMembers.length : 1;
        // 直接治疗 + 持续治疗 (HoT) + 护盾吸收折算
        const directHeal =
          (healAtkStat * (sk.healAtkMultiplier || 0) * DAMAGE_SCALE + avgHeroMaxHp * (sk.healMaxHpRatio || 0)) *
          (1 + (st.healPower || 0));
        const hotHeal =
          (healAtkStat * (sk.hotMultiplier || 0) * DAMAGE_SCALE + avgHeroMaxHp * (sk.hotMaxHpRatio || 0)) *
          Math.max(1, sk.hotTurns || 0) *
          (1 + (st.healPower || 0)) *
          0.75;
        const shieldEquiv =
          (healAtkStat * (sk.shieldAtkMultiplier || 0) * DAMAGE_SCALE + (st.maxHp || avgHeroMaxHp) * (sk.shieldMaxHpRatio || 0)) *
          0.65;
        const sustainPerCast = (directHeal + hotHeal + shieldEquiv) * targets;
        if (sustainPerCast > 0) {
          partySustainedHps += sustainPerCast / cycleSec;
        }
      }
    }
    // 诅咒术士/冰霜法师降攻与圣盾骑士保护折算为敌方有效伤害削减
    let enemyOffenseMul = 1.0;
    for (const m of activeMembers) {
      const charId = m.hero.characterId || m.hero.classId;
      if (charId === 'curse_warlock') enemyOffenseMul *= 0.85;
      else if (charId === 'frost_mage') enemyOffenseMul *= 0.92;
      else if (charId === 'shield_knight') enemyOffenseMul *= 0.9;
    }
    const estEnemyDps = eliteStats.totalAtk * DAMAGE_SCALE * 1.1 * Math.max(0.65, enemyOffenseMul);
    const netDmgOverFight = Math.max(0, estEnemyDps - partySustainedHps) * estBossTtk;
    const canSurvive = partyEhp * 1.4 >= netDmgOverFight;
    return { canWin: estBossTtk <= timeLimit * 0.85 && canSurvive, estBossTtk };
  }

  _estimateAveragePatrol(stage, patrolPool) {
    const profiles = patrolPool.map((p) => this._estimateSquadProfile(stage, p.members, false));
    const n = Math.max(1, profiles.length);
    return {
      count: profiles.reduce((s, x) => s + x.count, 0) / n,
      totalHp: profiles.reduce((s, x) => s + x.totalHp, 0) / n,
      totalAtk: profiles.reduce((s, x) => s + x.totalAtk, 0) / n,
      totalExp: profiles.reduce((s, x) => s + x.totalExp, 0) / n,
      totalGold: profiles.reduce((s, x) => s + x.totalGold, 0) / n,
    };
  }

  _estimateSquadProfile(stage, members, isEliteSquad) {
    let totalHp = 0;
    let totalAtk = 0;
    let totalExp = 0;
    let totalGold = 0;
    for (const m of members) {
      const st = enemyUnitBaseStats(stage, m.classId, {
        isEliteSquad,
        isCaptain: Boolean(m.isCaptain),
        slotIndex: m.slotIndex,
      });
      totalHp += st.maxHp;
      totalAtk += st.atk * st.atkSpeed;
      totalExp += st.expReward;
      totalGold += st.goldReward;
    }
    return { count: members.length, totalHp, totalAtk, totalExp, totalGold };
  }
}
