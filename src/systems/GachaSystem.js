import { Events } from '../core/EventBus.js';
import { RECRUIT_CONFIG } from '../data/classes.js';
import { isUnlocked } from '../data/unlocks.js';

export const GACHA_COST_SHARDS = 10;

/**
 * 英雄招募（抽卡）
 * - 消耗英雄碎片（10 碎片 = 1 抽）；
 * - 碎片来源：已通关大关概率掉落、牧场产出、商店兑换；
 * - 抽出角色统一为 Lv.1 勇者，可灌经验池后选专精。
 */
export class GachaSystem {
  constructor(bus, rng, party) {
    this.bus = bus;
    this.rng = rng;
    this.party = party;
  }

  canPull(state) {
    if (!isUnlocked(state, 'gacha')) return { ok: false, reason: '尚未解锁招募' };
    if (state.roster.length >= RECRUIT_CONFIG.MAX_ROSTER_SIZE) {
      return { ok: false, reason: `角色库已达上限（${RECRUIT_CONFIG.MAX_ROSTER_SIZE}）` };
    }
    if ((state.currencies.shards || 0) < GACHA_COST_SHARDS) {
      return {
        ok: false,
        reason: `英雄碎片不足（${state.currencies.shards || 0}/${GACHA_COST_SHARDS}）`,
        shards: state.currencies.shards || 0,
      };
    }
    return { ok: true, cost: GACHA_COST_SHARDS };
  }

  pull(state) {
    const check = this.canPull(state);
    if (!check.ok) return check;

    state.currencies.shards -= GACHA_COST_SHARDS;
    const res = this.party.recruitHero(state, null, true);
    if (!res.ok) {
      state.currencies.shards += GACHA_COST_SHARDS;
      return res;
    }

    state.statsTracker.gachaPulls = (state.statsTracker.gachaPulls || 0) + 1;
    this.bus.emit(Events.GACHA_PULLED, { hero: res.hero, cost: GACHA_COST_SHARDS });
    return { ok: true, hero: res.hero, cost: GACHA_COST_SHARDS, remaining: state.currencies.shards };
  }

  addShards(state, amount) {
    const n = Math.max(0, Math.floor(amount));
    if (n <= 0) return 0;
    state.currencies.shards = (state.currencies.shards || 0) + n;
    state.statsTracker.totalShardsEarned = (state.statsTracker.totalShardsEarned || 0) + n;
    return n;
  }
}
