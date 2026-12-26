/** Item name > amount */
export type Counts = Record<string, number>;

/** Total in Exalted Orbs, and the names that have no price right now. */
export function valueOf(counts: Counts, prices: Map<string, number>) {
  let total = 0;
  const missing: string[] = [];
  for (const [n, q] of Object.entries(counts)) { const p = prices.get(n); if (p === undefined) missing.push(n); else total += p * q; }
  return { total, missing };
}

/** Name and stack size from a currency item copied in game. */
export function parseStack(raw: string): { n: string; q: number } | null {
  const lines = raw.replace(/\r/g, '').split('\n').map((l) => l.trim());
  const n = lines[lines.findIndex((l) => /^rarity:/i.test(l)) + 1];
  if (!n || !lines.some((l) => /^rarity:/i.test(l))) return null;
  const size = lines.find((l) => /^stack size:/i.test(l))?.split(':')[1].split('/')[0].replace(/\D/g, '');
  return { n, q: Number(size) || 1 };
}

/** Chance of at least one success. p is between 0 and 1. */
export const chanceWithin = (p: number, tries: number) => 1 - (1 - p) ** tries;
/** Tries needed to reach a chance of success. */
export function triesFor(p: number, goal: number) {
  if (p <= 0) return Infinity;
  if (p >= 1) return 1;
  return Math.max(1, Math.ceil(Math.log(1 - goal) / Math.log(1 - p) - 1e-9));
}

/** Whole numbers [give, get] closest to a rate of get per give, with neither side above max. */
export function wholeRatio(rate: number, max: number): [number, number] | null {
  if (!(rate > 0) || !Number.isFinite(rate)) return null;
  let best: [number, number] | null = null, off = Infinity;
  for (let give = 1; give <= max; give++) {
    const get = Math.round(rate * give);
    if (get < 1 || get > max) continue;
    const miss = Math.abs(get / give / rate - 1);
    if (miss < off - 1e-12) { best = [give, get]; off = miss; }
  }
  return best;
}

/** Price change in percent since the saved hour closest to `back` hours ago, biggest move first. */
export function movers<T extends { p: number; v: number; h: (number | null)[] }>(items: T[], hours: number[], back: number, minTraded: number) {
  const goal = hours[hours.length - 1] - back * 3600;
  const at = hours.reduce((best, h, i) => (Math.abs(h - goal) < Math.abs(hours[best] - goal) ? i : best), 0);
  return items.flatMap((item) => { const was = item.h[at]; return was && item.v >= minTraded ? [{ item, was, change: (item.p / was - 1) * 100 }] : []; })
    .sort((a, b) => Math.abs(Math.log(b.item.p / b.was)) - Math.abs(Math.log(a.item.p / a.was)));
}

/** Where each price sits between its lowest and highest hour of the week: 0 at the low, 1 at the high. Items that traded in under half of the hours are left out. */
export function ranges<T extends { p: number; v: number; h: (number | null)[] }>(items: T[], minTraded: number) {
  return items.flatMap((item) => {
    const seen = item.h.filter((x): x is number => !!x && x > 0);
    if (item.v < minTraded || !(item.p > 0) || seen.length * 2 < item.h.length) return [];
    const low = Math.min(...seen, item.p), high = Math.max(...seen, item.p);
    return [{ item, low, high, at: high > low ? (item.p - low) / (high - low) : 0.5, swing: (high / low - 1) * 100 }];
  });
}
