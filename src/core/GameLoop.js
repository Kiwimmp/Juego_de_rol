/**
 * 固定步长游戏主循环
 * 特点：
 * 1. 使用真实时间戳差值驱动，避免浏览器切后台后 rAF 停顿导致计时失真；
 * 2. 内置倍速支持（Combat Lab 1x/2x/3x 战斗倍速由 GameEngine 注入）；
 * 3. 单帧最大追赶上限保护，超长间隔自动交由离线结算处理。
 */
export class GameLoop {
  /**
   * @param {(dt: number) => void} onTick 每次逻辑步进回调（dt 单位：秒）
   * @param {object} [options]
   * @param {number} [options.fixedStep=0.1] 固定逻辑步长（秒），默认 10 TPS
   * @param {number} [options.maxDelta=2] 单次刷新允许的最大真实流逝时间（秒）
   * @param {(elapsedSec: number) => void} [options.onLongGap] 检测到长时间后台切回时的回调
   */
  constructor(onTick, options = {}) {
    this.onTick = onTick;
    this.fixedStep = options.fixedStep ?? 0.1;
    this.maxDelta = options.maxDelta ?? 2.0;
    this.onLongGap = options.onLongGap ?? null;

    this.timeScale = 1;
    this.running = false;
    this._timerId = null;
    this._lastTime = 0;
    this._accumulator = 0;
  }

  setTimeScale(scale) {
    this.timeScale = Math.max(0, Number(scale) || 0);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this._lastTime = Date.now();
    // 使用 setInterval 配合时间戳，浏览器后台标签页也能低频保持存活
    this._timerId = setInterval(() => this._frame(), 50);
  }

  stop() {
    if (!this.running) return;
    this.running = false;
    if (this._timerId !== null) {
      clearInterval(this._timerId);
      this._timerId = null;
    }
  }

  /**
   * 供离线模拟或 Node.js 脚本直接手动推进指定游戏秒数
   * @param {number} seconds
   */
  stepBy(seconds) {
    let remaining = Math.max(0, seconds);
    while (remaining >= this.fixedStep) {
      this.onTick(this.fixedStep);
      remaining -= this.fixedStep;
    }
    if (remaining > 1e-6) {
      this.onTick(remaining);
    }
  }

  _frame() {
    if (!this.running) return;
    const now = Date.now();
    const realDelta = (now - this._lastTime) / 1000;
    this._lastTime = now;

    if (realDelta <= 0) return;

    // 如果切后台超过 30 秒，走离线结算通道，避免主线程卡死
    if (realDelta > 30 && this.onLongGap) {
      this.onLongGap(realDelta);
      return;
    }

    const clamped = Math.min(realDelta, this.maxDelta);
    this._accumulator += clamped * this.timeScale;

    let safetySteps = 0;
    const maxStepsPerFrame = 200;
    while (this._accumulator >= this.fixedStep && safetySteps < maxStepsPerFrame) {
      this.onTick(this.fixedStep);
      this._accumulator -= this.fixedStep;
      safetySteps++;
    }
  }
}
