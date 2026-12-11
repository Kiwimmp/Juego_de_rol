import { Events } from '../core/EventBus.js';
import { isUnlocked } from '../data/unlocks.js';

export const GACHA_COST_SHARDS = 10;

/**
 * V8.0 角色碎片抽卡系统：
 * - 消耗 10 枚英雄碎片，从尚未拥有的固定角色中随机获得 1 名；
 * - 绝不重复抽取已拥有角色；
 * - 全部角色集齐后自动禁用抽卡，且绝不扣除碎片；
 * - 与金币招募共享同一份永久角色拥有状态。
 */
export class GachaSystem {
  constructor(bus, rng, party) {
    this.bus = bus;
    this.rng = rng;
    this.party = party;
  }

  canPull(state) {
    if (!isUnlocked(state, 'gacha')) return { ok: false, reason: '尚未解锁招募' };
    const unowned = this.party.getUnownedCharacters(state);
    if (unowned.length === 0) {
      return { ok: false, reason: '全部固定角色已集齐，无法继续抽卡', allOwned: true };
    }
    if ((state.currencies.shards || 0) < GACHA_COST_SHARDS) {
      return {
        ok: false,
        reason: `英雄碎片不足（${state.currencies.shards || 0}/${GACHA_COST_SHARDS}）`,
        shards: state.currencies.shards || 0,
      };
    }
    return { ok: true, cost: GACHA_COST_SHARDS, remainingPool: unowned.length };
  }

  pull(state) {
    const check = this.canPull(state);
    if (!check.ok) return check;

    const unowned = this.party.getUnownedCharacters(state);
    if (unowned.length === 0) {
      return { ok: false, reason: '全部固定角色已集齐，无法继续抽卡', allOwned: true };
    }

    const picked = this.rng.pick(unowned);
    state.currencies.shards -= GACHA_COST_SHARDS;
    const res = this.party.recruitHero(state, picked.id, true);
    if (!res.ok) {
      state.currencies.shards += GACHA_COST_SHARDS;
      return res;
    }

    state.statsTracker.gachaPulls = (state.statsTracker.gachaPulls || 0) + 1;
    this.bus.emit(Events.GACHA_PULLED, { hero: res.hero, character: picked, cost: GACHA_COST_SHARDS });
    return {
      ok: true,
      hero: res.hero,
      character: picked,
      cost: GACHA_COST_SHARDS,
      remaining: state.currencies.shards,
    };
  }

  addShards(state, amount) {
    const n = Math.max(0, Math.floor(amount));
    if (n <= 0) return 0;
    state.currencies.shards = (state.currencies.shards || 0) + n;
    state.statsTracker.totalShardsEarned = (state.statsTracker.totalShardsEarned || 0) + n;
    return n;
  }
}
