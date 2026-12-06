/**
 * 可设种子的伪随机数生成器 (Mulberry32)
 * 优势：数值模拟与压测时指定相同 seed，可以 100% 复现整局挂机曲线与掉落结果。
 */
export class RNG {
  /**
   * @param {number} [seed]
   */
  constructor(seed = Date.now() >>> 0) {
    this.seed = seed >>> 0;
    this._state = this.seed;
  }

  /** 返回 [0, 1) 均匀分布浮点数 */
  float() {
    let t = (this._state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** 返回 [min, max] 闭区间整数 */
  int(min, max) {
    return Math.floor(this.float() * (max - min + 1)) + min;
  }

  /** 返回 [min, max) 浮点数 */
  range(min, max) {
    return min + this.float() * (max - min);
  }

  /** 按概率 p ∈ [0, 1] 判定是否触发 */
  chance(probability) {
    if (probability <= 0) return false;
    if (probability >= 1) return true;
    return this.float() < probability;
  }

  /** 从数组等概率随机取一项 */
  pick(list) {
    if (!list || list.length === 0) return null;
    return list[Math.floor(this.float() * list.length)];
  }

  /**
   * 按权重抽取
   * @template {{ weight: number }} T
   * @param {T[]} entries
   * @returns {T | null}
   */
  weightedPick(entries) {
    if (!entries || entries.length === 0) return null;
    let total = 0;
    for (const item of entries) total += Math.max(0, item.weight || 0);
    if (total <= 0) return entries[0];

    let roll = this.float() * total;
    for (const item of entries) {
      roll -= Math.max(0, item.weight || 0);
      if (roll <= 0) return item;
    }
    return entries[entries.length - 1];
  }
}
