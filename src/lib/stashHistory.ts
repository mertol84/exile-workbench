import type { League } from './prices.ts';
import type { Counts } from './economy.ts';

/** Fills hours without trades with the price before them. Hours before the first trade get that first price. */
export function fillGaps(h: (number | null)[]): number[] | null {
  let last = h.find((v) => v);
  if (!last) return null;
  return h.map((v) => (last = v || last!));
}

export interface Held { n: string; q: number; /** Worth at the start and end of the week. */ was: number; now: number; change: number; /** Hours whose price was filled in. */ gaps: number }
/**
 * What a list of items was worth at each saved hour, counted in `unit`, with the biggest change first.
 * `missing` holds names without a price now. Null when the unit has no price.
 */
export function stashWeek(counts: Counts, league: Pick<League, 'items'>, hours: number[], unit = 'Exalted Orb') {
  const by = new Map(league.items.map((i) => [i.n, i])), own = by.get(unit)?.h ?? [], per = fillGaps(own);
  if (!per) return null;
  const totals = hours.map(() => 0), rows: Held[] = [], missing: string[] = [];
  for (const [n, q] of Object.entries(counts)) {
    if (!(q > 0)) continue;
    const h = by.get(n)?.h, filled = h && fillGaps(h);
    if (!h || !filled) { missing.push(n); continue; }
    const worth = filled.map((v, i) => (v / per[i]) * q), was = worth[0], now = worth[worth.length - 1];
    worth.forEach((v, i) => { totals[i] += v; });
    rows.push({ n, q, was, now, change: now - was, gaps: h.filter((v) => !v).length });
  }
  rows.sort((a, b) => Math.abs(b.change) - Math.abs(a.change) || b.now - a.now);
  const was = totals[0] ?? 0, now = totals[totals.length - 1] ?? 0;
  return { points: hours.map((t, i) => ({ t, v: totals[i] })), rows, missing, /** Hours whose price of the unit was filled in. */ unitGaps: own.filter((v) => !v).length, was, now, change: now - was, percent: was > 0 ? (now / was - 1) * 100 : null };
}
