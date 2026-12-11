/** Combat Lab 统计工具：无第三方依赖 */
export function mean(xs) {
  if (!xs.length) return 0;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

export function quantile(sorted, p) {
  if (!sorted.length) return 0;
  const pos = (sorted.length - 1) * Math.min(1, Math.max(0, p));
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function summarize(xs) {
  const arr = (xs || []).filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!arr.length) {
    return { n: 0, mean: 0, median: 0, min: 0, max: 0, variance: 0, std: 0, p5: 0, p25: 0, p75: 0, p95: 0 };
  }
  const m = mean(arr);
  const variance = arr.reduce((acc, x) => acc + (x - m) ** 2, 0) / arr.length;
  return {
    n: arr.length,
    mean: m,
    median: quantile(arr, 0.5),
    min: arr[0],
    max: arr[arr.length - 1],
    variance,
    std: Math.sqrt(variance),
    p5: quantile(arr, 0.05),
    p25: quantile(arr, 0.25),
    p75: quantile(arr, 0.75),
    p95: quantile(arr, 0.95),
  };
}

export function histogram(xs, bins = 12) {
  const arr = (xs || []).filter((x) => Number.isFinite(x));
  if (!arr.length) return [];
  const min = Math.min(...arr);
  const max = Math.max(...arr);
  if (min === max) return [{ from: min, to: max, count: arr.length }];
  const width = (max - min) / bins;
  const out = Array.from({ length: bins }, (_, i) => ({
    from: min + i * width,
    to: min + (i + 1) * width,
    count: 0,
  }));
  for (const x of arr) {
    const idx = Math.min(bins - 1, Math.floor((x - min) / width));
    out[idx].count++;
  }
  return out;
}

export function percent(part, total) {
  return total > 0 ? part / total : 0;
}

export function formatNum(v, digits = 0) {
  if (!Number.isFinite(v)) return '—';
  return Number(v).toLocaleString('zh-CN', { maximumFractionDigits: digits });
}

export function formatPct(v, digits = 1) {
  if (!Number.isFinite(v)) return '—';
  return `${(v * 100).toFixed(digits)}%`;
}
