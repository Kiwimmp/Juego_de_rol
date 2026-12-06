/**
 * 数值格式化与安全计算工具
 * 当前基于原生 IEEE-754 number（上限约 1.79e308）；
 * 若后期需要突破 e308，只需在此模块内无缝替换为 break_infinity.js。
 */

const SUFFIXES = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];

/**
 * 格式化大数显示，例如 12500 -> "12.50K"
 * @param {number} value
 * @param {number} [decimals=2]
 * @returns {string}
 */
export function formatNum(value, decimals = 2) {
  if (!Number.isFinite(value)) return '∞';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);

  if (abs < 1000) {
    return sign + (Number.isInteger(abs) ? String(abs) : abs.toFixed(Math.min(decimals, 2)).replace(/\.?0+$/, ''));
  }

  const tier = Math.floor(Math.log10(abs) / 3);
  if (tier < SUFFIXES.length) {
    const scaled = abs / Math.pow(10, tier * 3);
    return `${sign}${scaled.toFixed(decimals)}${SUFFIXES[tier]}`;
  }

  return `${sign}${abs.toExponential(decimals)}`;
}

/**
 * 格式化百分比，例如 0.256 -> "25.6%"
 * @param {number} ratio
 * @param {number} [decimals=1]
 */
export function formatPercent(ratio, decimals = 1) {
  return `${(ratio * 100).toFixed(decimals)}%`;
}

/**
 * 格式化秒数为人类可读时长
 * @param {number} totalSeconds
 */
export function formatDuration(totalSeconds) {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
