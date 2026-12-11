/**
 * ============================================================================
 * Game Feel & Audio-Visual Juice Controller (mobile-ui/juice.js)
 * ----------------------------------------------------------------------------
 * - 冻结调优常量表 (FEEL_CONSTANTS)：全站手感参数集中管理，零魔法数字
 * - 无障碍优先 (JuiceSettings)：自动尊重 prefers-reduced-motion，提供震屏强度滑块、
 *   顿帧开关、闪光限频(≤3Hz WCAG 2.3.1)、音效音量与减弱动效总开关
 * - 零依赖 WebAudio 复古奇幻合成音效 (SoundEngine)：随机音高防疲劳 + 连杀升调音阶
 * - 实时衰减 Trauma 震屏 (ArenaShaker)：平滑多正弦叠加，不随倍速卡滞
 * - 频率保护顿帧 (HitStopController)：重叠命中安全恢复，高倍速自动衰减
 * - HUD 数值滚动动画 (HudCounterAnimator)：金币/经验/DPS/战力变化平滑跳字弹跳
 * ============================================================================
 */

const STORAGE_KEY = 'idle_rpg_juice_settings_v1';

/** 冻结手感调优参数表（所有数值可在此一处微调） */
export const FEEL_CONSTANTS = Object.freeze({
  // 衰减 Trauma 震屏（仅偏移视觉容器，不影响逻辑）
  SHAKE_DECAY_PER_SEC: 2.4,
  SHAKE_MAX_OFFSET_X: 7.5,
  SHAKE_MAX_OFFSET_Y: 5.5,
  SHAKE_MAX_ROT_DEG: 0.65,
  TRAUMA_SMALL: 0.16,
  TRAUMA_MEDIUM: 0.34,
  TRAUMA_LARGE: 0.72,
  TRAUMA_BOSS: 0.9,

  // 顿帧 Hit-Stop（纯真实时间，带最小间隔防高速连击卡顿）
  HIT_STOP_CRIT_MS: 48,
  HIT_STOP_KILL_MS: 68,
  HIT_STOP_BOSS_MS: 105,
  HIT_STOP_MIN_GAP_MS: 220,

  // 光敏安全：大面积闪光严格限制 ≤ 3 次/秒 (WCAG 2.3.1)
  FLASH_MAX_PER_SEC: 3,
  FLASH_WINDOW_MS: 1000,

  // 音效音高随机与连杀音阶
  SFX_IMPACT_PITCH_MIN: 0.9,
  SFX_IMPACT_PITCH_MAX: 1.1,
  SFX_UI_PITCH_MIN: 0.96,
  SFX_UI_PITCH_MAX: 1.05,
  STREAK_RESET_MS: 3800,
  STREAK_PITCH_STEP: 0.06,
  STREAK_MAX_STEPS: 6,

  // 触觉震动（毫秒）
  HAPTIC_UI_MS: 8,
  HAPTIC_CRIT_MS: 20,
  HAPTIC_KILL_MS: 32,

  // HUD 数字滚动
  COUNTUP_DURATION_MS: 240,
});

function detectReducedMotion() {
  try {
    return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch {
    return false;
  }
}

/** 统一无障碍与手感设置（自动持久化） */
export class JuiceSettings {
  constructor() {
    const sysReduce = detectReducedMotion();
    this.state = {
      vfxEnabled: true,
      sfxEnabled: true,
      sfxVolume: 0.55,
      shakeScale: sysReduce ? 0 : 1.0,
      hitStop: !sysReduce,
      flashes: true,
      haptics: true,
      reduceMotion: sysReduce,
    };
    this._load();
    this._applyBodyClasses();
  }

  _load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        Object.assign(this.state, parsed);
      }
    } catch {
      // ignore storage errors
    }
  }

  save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // ignore
    }
    this._applyBodyClasses();
  }

  set(patch) {
    Object.assign(this.state, patch);
    this.save();
  }

  _applyBodyClasses() {
    if (typeof document === 'undefined' || !document.body) return;
    document.body.classList.toggle('reduce-motion', Boolean(this.state.reduceMotion));
  }

  effectiveShakeScale() {
    if (this.state.reduceMotion || !this.state.vfxEnabled) return 0;
    return Math.max(0, Math.min(1, Number(this.state.shakeScale) || 0));
  }

  allowHitStop() {
    return Boolean(this.state.vfxEnabled && this.state.hitStop && !this.state.reduceMotion);
  }

  allowFlashes() {
    return Boolean(this.state.vfxEnabled && this.state.flashes && !this.state.reduceMotion);
  }

  allowHaptics() {
    return Boolean(this.state.haptics && !this.state.reduceMotion);
  }
}

/** 光敏安全闪光限频器（滑动窗口严格 ≤ 3 次/秒） */
export class FlashLimiter {
  constructor(settings) {
    this.settings = settings;
    this._stamps = [];
  }

  tryAcquire() {
    if (!this.settings.allowFlashes()) return false;
    const now = performance.now();
    const cutoff = now - FEEL_CONSTANTS.FLASH_WINDOW_MS;
    while (this._stamps.length > 0 && this._stamps[0] < cutoff) {
      this._stamps.shift();
    }
    if (this._stamps.length >= FEEL_CONSTANTS.FLASH_MAX_PER_SEC) return false;
    this._stamps.push(now);
    return true;
  }
}

/**
 * 衰减 Trauma 震屏（多正弦平滑叠加，实时步进，不随倍速/顿帧卡死）
 */
export class ArenaShaker {
  constructor(targetEl, settings) {
    this.el = targetEl;
    this.settings = settings;
    this.trauma = 0;
    this._t = 0;
    this._raf = 0;
    this._lastTs = 0;
  }

  addTrauma(amount) {
    if (!this.el || this.settings.effectiveShakeScale() <= 0) return;
    this.trauma = Math.min(1, this.trauma + amount);
    if (!this._raf) {
      this._lastTs = performance.now();
      this._raf = requestAnimationFrame((ts) => this._step(ts));
    }
  }

  reset() {
    this.trauma = 0;
    if (this._raf) {
      cancelAnimationFrame(this._raf);
      this._raf = 0;
    }
    if (this.el) this.el.style.transform = '';
  }

  _step(ts) {
    const dt = Math.min(0.05, Math.max(0.004, (ts - this._lastTs) / 1000));
    this._lastTs = ts;
    const scale = this.settings.effectiveShakeScale();
    if (scale <= 0 || this.trauma <= 0.001) {
      this.reset();
      return;
    }
    this.trauma = Math.max(0, this.trauma - FEEL_CONSTANTS.SHAKE_DECAY_PER_SEC * dt);
    const shake = this.trauma * this.trauma * scale;
    this._t += dt * 34;
    const ox = FEEL_CONSTANTS.SHAKE_MAX_OFFSET_X * shake * Math.sin(this._t * 1.73);
    const oy = FEEL_CONSTANTS.SHAKE_MAX_OFFSET_Y * shake * Math.sin(this._t * 2.31);
    const rot = FEEL_CONSTANTS.SHAKE_MAX_ROT_DEG * shake * Math.sin(this._t * 1.13);
    this.el.style.transform = `translate3d(${ox.toFixed(2)}px, ${oy.toFixed(2)}px, 0) rotate(${rot.toFixed(2)}deg)`;
    if (this.trauma > 0.001) {
      this._raf = requestAnimationFrame((t) => this._step(t));
    } else {
      this.reset();
    }
  }
}

/**
 * 频率保护顿帧控制器（真实时间恢复，重叠命中由最新 ID 接管，绝不锁死）
 */
export class HitStopController {
  constructor(settings) {
    this.settings = settings;
    this.frozen = false;
    this._id = 0;
    this._lastStopAt = -Infinity;
    this._timer = null;
  }

  trigger(durationMs, timeScale = 1, onStateChange = null) {
    if (!this.settings.allowHitStop()) return false;
    // 高倍速自动缩短/跳过，避免 5x/10x 产生卡顿感
    if (timeScale >= 10) return false;
    const scaledMs = timeScale >= 5 ? Math.round(durationMs * 0.45) : timeScale >= 2 ? Math.round(durationMs * 0.72) : durationMs;
    if (scaledMs < 18) return false;
    const now = performance.now();
    if (now - this._lastStopAt < FEEL_CONSTANTS.HIT_STOP_MIN_GAP_MS) return false;

    this._lastStopAt = now;
    const myId = ++this._id;
    this.frozen = true;
    if (onStateChange) onStateChange(true);
    if (this._timer) clearTimeout(this._timer);
    this._timer = setTimeout(() => {
      if (myId === this._id) {
        this.frozen = false;
        this._timer = null;
        if (onStateChange) onStateChange(false);
      }
    }, scaledMs);
    return true;
  }

  cancel(onStateChange = null) {
    this._id += 1;
    if (this._timer) {
      clearTimeout(this._timer);
      this._timer = null;
    }
    if (this.frozen) {
      this.frozen = false;
      if (onStateChange) onStateChange(false);
    }
  }
}

/**
 * 零依赖 WebAudio 复古奇幻音效合成器
 * - 首次用户交互自动解锁 AudioContext，绝不触发浏览器自动播放警告
 * - 全套音高微随机（防重复疲劳）+ 连杀升调音阶（streak pitch ladder）
 */
export class SoundEngine {
  constructor(settings) {
    this.settings = settings;
    this.ctx = null;
    this._noiseBuf = null;
    this._lastPlayMap = new Map();
    this._bindUnlock();
  }

  _bindUnlock() {
    if (typeof window === 'undefined') return;
    const unlock = () => {
      this._ensureContext();
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true, once: false });
    window.addEventListener('keydown', unlock, { passive: true, once: false });
  }

  _ensureContext() {
    if (this.ctx) return this.ctx;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    try {
      this.ctx = new Ctor();
    } catch {
      return null;
    }
    return this.ctx;
  }

  _canPlay(key, minGapMs = 35) {
    if (!this.settings.state.sfxEnabled) return false;
    const vol = Number(this.settings.state.sfxVolume) || 0;
    if (vol <= 0.01) return false;
    const ctx = this._ensureContext();
    if (!ctx || ctx.state !== 'running') return false;
    const now = performance.now();
    const prev = this._lastPlayMap.get(key) || 0;
    if (now - prev < minGapMs) return false;
    this._lastPlayMap.set(key, now);
    return true;
  }

  _vol(gain = 1) {
    return Math.min(0.65, (Number(this.settings.state.sfxVolume) || 0.5) * gain * 0.35);
  }

  _rand(min, max) {
    return min + Math.random() * (max - min);
  }

  _getNoiseBuffer(ctx) {
    if (this._noiseBuf) return this._noiseBuf;
    const len = Math.floor(ctx.sampleRate * 0.25);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this._noiseBuf = buf;
    return buf;
  }

  _tone(freq, dur, type = 'triangle', gain = 0.6, slideTo = null, delay = 0) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(40, freq), t0);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), t0 + dur);
    }
    const peak = this._vol(gain);
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.linearRampToValueAtTime(peak, t0 + Math.min(0.012, dur * 0.2));
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(amp);
    amp.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  _noise(dur, filterFreq = 1600, gain = 0.5, delay = 0) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this._getNoiseBuffer(ctx);
    const flt = ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(filterFreq, t0);
    flt.Q.setValueAtTime(1.2, t0);
    const amp = ctx.createGain();
    const peak = this._vol(gain);
    amp.gain.setValueAtTime(peak, t0);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(flt);
    flt.connect(amp);
    amp.connect(ctx.destination);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  uiTap() {
    if (!this._canPlay('ui', 40)) return;
    const p = this._rand(FEEL_CONSTANTS.SFX_UI_PITCH_MIN, FEEL_CONSTANTS.SFX_UI_PITCH_MAX);
    this._tone(540 * p, 0.055, 'triangle', 0.42, 680 * p);
  }

  error() {
    if (!this._canPlay('err', 100)) return;
    this._tone(210, 0.08, 'sawtooth', 0.35, 165);
    this._tone(165, 0.09, 'sawtooth', 0.32, 130, 0.07);
  }

  roundTick(isBoss = false) {
    if (!this._canPlay('round', 180)) return;
    if (isBoss) {
      this._tone(130, 0.32, 'sawtooth', 0.65, 98);
      this._tone(196, 0.28, 'triangle', 0.55, 146, 0.06);
      this._noise(0.18, 520, 0.45);
    } else {
      this._tone(360, 0.09, 'triangle', 0.36, 520);
      this._noise(0.06, 2200, 0.22);
    }
  }

  hit(isCrit = false, isEnemy = false) {
    if (!this._canPlay(isCrit ? 'crit' : 'hit', isCrit ? 45 : 65)) return;
    const p = this._rand(FEEL_CONSTANTS.SFX_IMPACT_PITCH_MIN, FEEL_CONSTANTS.SFX_IMPACT_PITCH_MAX);
    if (isCrit) {
      this._tone(240 * p, 0.14, 'sawtooth', 0.85, 85 * p);
      this._tone(920 * p, 0.16, 'triangle', 0.6, 1380 * p, 0.015);
      this._noise(0.11, 2400 * p, 0.72);
    } else if (isEnemy) {
      this._tone(150 * p, 0.09, 'square', 0.42, 75 * p);
      this._noise(0.06, 950 * p, 0.38);
    } else {
      this._tone(210 * p, 0.08, 'triangle', 0.5, 95 * p);
      this._noise(0.055, 1800 * p, 0.42);
    }
  }

  skillCast(fxPath = '') {
    if (!this._canPlay('skill', 70)) return;
    const p = this._rand(0.94, 1.06);
    if (fxPath.startsWith('fire/') || fxPath.startsWith('explosions/')) {
      this._noise(0.16, 720 * p, 0.68);
      this._tone(190 * p, 0.16, 'sawtooth', 0.48, 90 * p);
    } else if (fxPath.startsWith('ice/')) {
      this._tone(1180 * p, 0.13, 'sine', 0.45, 1680 * p);
      this._tone(880 * p, 0.14, 'triangle', 0.36, 1320 * p, 0.03);
    } else if (fxPath.startsWith('lightning/')) {
      this._noise(0.1, 3400 * p, 0.65);
      this._tone(740 * p, 0.09, 'sawtooth', 0.45, 290 * p);
    } else if (fxPath.startsWith('holy/')) {
      this._tone(523 * p, 0.14, 'sine', 0.42);
      this._tone(659 * p, 0.16, 'sine', 0.4, null, 0.045);
      this._tone(784 * p, 0.18, 'triangle', 0.38, null, 0.09);
    } else if (fxPath.startsWith('shadow/') || fxPath.startsWith('nature/')) {
      this._tone(260 * p, 0.16, 'sawtooth', 0.42, 140 * p);
      this._noise(0.11, 1100 * p, 0.36, 0.02);
    } else if (fxPath.startsWith('projectiles/')) {
      this._tone(680 * p, 0.08, 'triangle', 0.44, 340 * p);
      this._noise(0.05, 2900 * p, 0.34);
    } else {
      this._tone(340 * p, 0.1, 'triangle', 0.48, 170 * p);
      this._noise(0.07, 2100 * p, 0.44);
    }
  }

  heal() {
    if (!this._canPlay('heal', 90)) return;
    const p = this._rand(0.96, 1.04);
    this._tone(523 * p, 0.12, 'sine', 0.4);
    this._tone(659 * p, 0.14, 'sine', 0.42, null, 0.055);
  }

  shield() {
    if (!this._canPlay('shield', 90)) return;
    const p = this._rand(0.96, 1.04);
    this._tone(392 * p, 0.12, 'triangle', 0.45, 587 * p);
  }

  kill(streak = 1) {
    if (!this._canPlay('kill', 85)) return;
    const step = Math.min(FEEL_CONSTANTS.STREAK_MAX_STEPS, Math.max(0, streak - 1));
    const mul = 1 + step * FEEL_CONSTANTS.STREAK_PITCH_STEP;
    this._tone(330 * mul, 0.1, 'triangle', 0.52, 495 * mul);
    this._tone(660 * mul, 0.14, 'sine', 0.48, 880 * mul, 0.05);
  }

  loot(rarity = 'common') {
    if (!this._canPlay('loot', 110)) return;
    if (rarity === 'legendary' || rarity === 'epic') {
      this._tone(523, 0.11, 'triangle', 0.55);
      this._tone(659, 0.12, 'triangle', 0.55, null, 0.07);
      this._tone(784, 0.14, 'triangle', 0.58, null, 0.14);
      this._tone(1046, 0.24, 'sine', 0.62, null, 0.21);
    } else {
      const p = this._rand(0.95, 1.08);
      this._tone(784 * p, 0.08, 'sine', 0.36);
      this._tone(1046 * p, 0.11, 'sine', 0.38, null, 0.05);
    }
  }

  levelUp() {
    if (!this._canPlay('lvup', 160)) return;
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((n, idx) => {
      this._tone(n, idx === notes.length - 1 ? 0.28 : 0.11, 'triangle', 0.56, null, idx * 0.065);
    });
  }
}

/** 轻量触觉震动封装（仅支持且开启时触发） */
export function triggerHaptic(settings, ms = FEEL_CONSTANTS.HAPTIC_UI_MS) {
  if (!settings?.allowHaptics()) return;
  try {
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.vibrate === 'function' &&
      (!navigator.userActivation || navigator.userActivation.hasBeenActive)
    ) {
      navigator.vibrate(ms);
    }
  } catch {
    // ignore unsupported environments
  }
}

/**
 * HUD 数值平滑滚动 + 增长微弹跳（遵循 reduceMotion，无抖动）
 */
export class HudCounterAnimator {
  constructor(settings) {
    this.settings = settings;
    this._values = new Map();
    this._rafs = new Map();
  }

  update(el, key, targetVal, formatter) {
    if (!el) return;
    const next = Number(targetVal) || 0;
    const prev = this._values.get(key);
    this._values.set(key, next);

    if (prev === undefined || Math.abs(next - prev) < 0.01 || this.settings.state.reduceMotion) {
      el.textContent = formatter(next);
      return;
    }

    const oldRaf = this._rafs.get(key);
    if (oldRaf) cancelAnimationFrame(oldRaf);

    const grew = next > prev;
    if (grew) {
      el.classList.remove('hud-pop');
      void el.offsetWidth;
      el.classList.add('hud-pop');
    }

    const start = performance.now();
    const dur = FEEL_CONSTANTS.COUNTUP_DURATION_MS;
    const tick = (ts) => {
      const u = Math.min(1, (ts - start) / dur);
      const eased = 1 - Math.pow(1 - u, 3);
      const cur = prev + (next - prev) * eased;
      el.textContent = formatter(cur);
      if (u < 1) {
        this._rafs.set(key, requestAnimationFrame(tick));
      } else {
        this._rafs.delete(key);
        el.textContent = formatter(next);
      }
    };
    this._rafs.set(key, requestAnimationFrame(tick));
  }
}
