/**
 * Statistics for the Lab. Everything here is deterministic — the same
 * experiment always produces the same numbers, so a run is replayable.
 *
 * The rule the UI enforces: never show a winner without a confidence
 * interval, and never show a confidence interval without a sample size.
 */

import { hash } from '../format';

/* ------------------------------------------------- deterministic "noise" */

export function rand01(seed: string): number {
  const h = parseInt(hash(seed), 16);
  return h % 1_000_003 / 1_000_003;
}

export function randRange(seed: string, min: number, max: number): number {
  return min + rand01(seed) * (max - min);
}

export function randInt(seed: string, min: number, max: number): number {
  return Math.floor(randRange(seed, min, max + 0.9999));
}

/** Box–Muller from two hashed uniforms. */
export function gauss(seed: string, mu: number, sigma: number): number {
  const u1 = Math.min(0.999999, Math.max(1e-6, rand01(`${seed}|u1`)));
  const u2 = rand01(`${seed}|u2`);
  return mu + sigma * Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

export function pick<T>(seed: string, list: readonly T[]): T {
  return list[randInt(seed, 0, list.length - 1)];
}

/* ------------------------------------------------------------ aggregates */

export function mean(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}

export function stdev(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1));
}

export function percentile(xs: number[], p: number): number {
  if (!xs.length) return 0;
  const sorted = [...xs].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.round(p / 100 * (sorted.length - 1))));
  return sorted[idx];
}

export interface Interval {
  mean: number;
  lo: number;
  hi: number;
  n: number;
  halfWidth: number;
}

/** Normal-approximation CI on the mean (bootstrap-equivalent at these n). */
export function meanCI(xs: number[], z = 1.96): Interval {
  const m = mean(xs);
  const n = xs.length;
  if (n < 2) return { mean: m, lo: m, hi: m, n, halfWidth: 0 };
  const half = z * stdev(xs) / Math.sqrt(n);
  return { mean: m, lo: m - half, hi: m + half, n, halfWidth: half };
}

/** Wilson score interval — correct for proportions at small n. */
export function wilson(successes: number, n: number, z = 1.96): Interval {
  if (n === 0) return { mean: 0, lo: 0, hi: 1, n: 0, halfWidth: 0.5 };
  const p = successes / n;
  const denom = 1 + z * z / n;
  const center = (p + z * z / (2 * n)) / denom;
  const half = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / denom;
  return {
    mean: p,
    lo: Math.max(0, center - half),
    hi: Math.min(1, center + half),
    n,
    halfWidth: half
  };
}

/* --------------------------------------------------------------- testing */

function erf(x: number): number {
  const s = x < 0 ? -1 : 1;
  const a = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * a);
  const y =
  1 -
  ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
  t *
  Math.exp(-a * a);
  return s * y;
}

function normalCdf(x: number): number {
  return 0.5 * (1 + erf(x / Math.SQRT2));
}

export interface TestResult {
  delta: number;
  t: number;
  p: number;
  significant: boolean;
  n: number;
}

/** Paired test — correct comparison when both variants saw the same items. */
export function pairedTest(a: number[], b: number[], alpha = 0.05): TestResult {
  const n = Math.min(a.length, b.length);
  if (n < 2) return { delta: 0, t: 0, p: 1, significant: false, n };
  const diffs = Array.from({ length: n }, (_, i) => a[i] - b[i]);
  const m = mean(diffs);
  const s = stdev(diffs);
  if (s === 0) return { delta: m, t: 0, p: m === 0 ? 1 : 0, significant: m !== 0, n };
  const t = m / (s / Math.sqrt(n));
  const p = 2 * (1 - normalCdf(Math.abs(t)));
  return { delta: m, t, p, significant: p < alpha, n };
}

/** Bonferroni-corrected alpha when many variants are compared at once. */
export function bonferroni(alpha: number, comparisons: number): number {
  return comparisons > 0 ? alpha / comparisons : alpha;
}

/** Cohen's d — the effect size that decides which factors survive screening. */
export function cohensD(a: number[], b: number[]): number {
  const sa = stdev(a);
  const sb = stdev(b);
  const pooled = Math.sqrt((sa * sa + sb * sb) / 2);
  if (pooled === 0) return 0;
  return (mean(a) - mean(b)) / pooled;
}

export function effectLabel(d: number): string {
  const a = Math.abs(d);
  if (a < 0.2) return 'negligible';
  if (a < 0.5) return 'small';
  if (a < 0.8) return 'medium';
  return 'large';
}

/** Cohen's kappa between a judge and a human on the same pairs. */
export function cohensKappa(pairs: {judge: string;human: string;}[]): number {
  if (!pairs.length) return 0;
  const labels = Array.from(new Set(pairs.flatMap((p) => [p.judge, p.human])));
  const n = pairs.length;
  const observed = pairs.filter((p) => p.judge === p.human).length / n;
  let expected = 0;
  for (const label of labels) {
    const pj = pairs.filter((p) => p.judge === label).length / n;
    const ph = pairs.filter((p) => p.human === label).length / n;
    expected += pj * ph;
  }
  if (expected >= 1) return 1;
  return (observed - expected) / (1 - expected);
}

export function kappaLabel(k: number): string {
  if (k < 0.2) return 'poor';
  if (k < 0.4) return 'fair';
  if (k < 0.6) return 'moderate';
  if (k < 0.8) return 'substantial';
  return 'almost perfect';
}

/** Two-proportion sample size for a given minimum detectable effect. */
export function minSampleSize(baseline: number, mde: number, alpha = 0.05, power = 0.8): number {
  const zA = alpha <= 0.01 ? 2.576 : 1.96;
  const zB = power >= 0.9 ? 1.282 : 0.842;
  const p1 = baseline;
  const p2 = Math.min(0.999, Math.max(0.001, baseline + mde));
  const pBar = (p1 + p2) / 2;
  const numerator = (zA * Math.sqrt(2 * pBar * (1 - pBar)) + zB * Math.sqrt(p1 * (1 - p1) + p2 * (1 - p2))) ** 2;
  return Math.ceil(numerator / (mde * mde));
}

/* ---------------------------------------------------------------- pareto */

/** Indices of non-dominated points: higher quality is better, lower cost is better. */
export function paretoFrontier<T>(
points: T[],
quality: (p: T) => number,
cost: (p: T) => number)
: Set<number> {
  const keep = new Set<number>();
  points.forEach((p, i) => {
    const dominated = points.some(
      (q, j) =>
      j !== i &&
      quality(q) >= quality(p) &&
      cost(q) <= cost(p) && (
      quality(q) > quality(p) || cost(q) < cost(p))
    );
    if (!dominated) keep.add(i);
  });
  return keep;
}

/* --------------------------------------------------------------- display */

export function formatPct(value: number, digits = 1): string {
  return `${(value * 100).toFixed(digits)}%`;
}

export function formatCI(iv: Interval, digits = 2): string {
  return `${iv.lo.toFixed(digits)}–${iv.hi.toFixed(digits)}`;
}

export function formatPctCI(iv: Interval, digits = 1): string {
  return `${(iv.lo * 100).toFixed(digits)}–${(iv.hi * 100).toFixed(digits)}%`;
}

/** Two intervals that overlap are, for our purposes, indistinguishable. */
export function overlaps(a: Interval, b: Interval): boolean {
  return a.lo <= b.hi && b.lo <= a.hi;
}