import type { League } from './prices.ts';
type Priced = League['items'][number];
const RANKS = ['Lesser ', '', 'Greater ', 'Perfect '];
export interface Rung { kind: 'rune' | 'essence' | 'other'; low: Priced; high: Priced; /** Low items that cost the same as one high item. */ ratio: number }

/** Neighbouring ranks of the same item, such as Iron Rune and Greater Iron Rune, that both have a price. */
export function rungs(items: Priced[]): Rung[] {
  const by = new Map(items.map((i) => [i.n, i]));
  return items.flatMap((low) => {
    const at = low.n.startsWith('Lesser ') ? 0 : low.n.startsWith('Greater ') ? 2 : low.n.startsWith('Perfect ') ? 3 : 1;
    const high = at < 3 && by.get(RANKS[at + 1] + low.n.slice(RANKS[at].length));
    return high && low.p > 0 ? [{ kind: / Rune\b|^Rune /.test(` ${low.n}`) ? 'rune' as const : /Essence of/.test(low.n) ? 'essence' as const : 'other' as const, low, high, ratio: high.p / low.p }] : [];
  });
}

/** What one of `a` was worth in `b` at each saved hour. Hours when either did not trade are left out. */
export function rateHistory(a: (number | null)[], b: (number | null)[], hours: number[]) {
  return hours.flatMap((t, i) => { const x = a[i], y = b[i]; return x && y ? [{ t, v: x / y }] : []; });
}
export function summary(points: { t: number; v: number }[]) {
  if (!points.length) return null;
  const v = points.map((p) => p.v), low = Math.min(...v), high = Math.max(...v), now = v[v.length - 1], average = v.reduce((x, y) => x + y, 0) / v.length;
  return { low, high, now, average, against: (now / average - 1) * 100 };
}

/** Profit per hour over all sessions together, or null with under a minute of play. */
export function hourly(sessions: { ms: number; profit: number }[]) {
  const ms = sessions.reduce((n, s) => n + s.ms, 0);
  return ms >= 60_000 ? sessions.reduce((n, s) => n + s.profit, 0) / (ms / 3_600_000) : null;
}
/** What is left to earn and the hours it takes. Hours are null when the rate brings in nothing. */
export function toGoal(target: number, have: number, perHour: number) {
  const left = Math.max(0, target - have);
  return { left, done: target > 0 ? Math.min(1, Math.max(0, have / target)) : 0, hours: left === 0 ? 0 : perHour > 0 ? left / perHour : null };
}

/** How a list of recorded values moved from the first to the last, and per day. Null with fewer than two records. t is in milliseconds. */
export function growth(log: { t: number; v: number }[]) {
  if (log.length < 2) return null;
  const first = log[0], last = log[log.length - 1], days = (last.t - first.t) / 86_400_000;
  return { change: last.v - first.v, percent: first.v > 0 ? (last.v / first.v - 1) * 100 : null, perDay: days >= 1 ? (last.v - first.v) / days : null };
}
