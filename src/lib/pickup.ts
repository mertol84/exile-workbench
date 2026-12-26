/** What a stop has to be worth to keep up an hourly rate. */
export const worthStopping = (perHour: number, seconds: number) => (perHour > 0 && seconds > 0 ? (perHour * seconds) / 3600 : 0);
/** Smallest stack worth stopping for. */
export const stackFor = (price: number, least: number) => Math.max(1, Math.ceil(least / price - 1e-9));

export interface Row { n: string; a: number; b: number; ratio: number }
/** Items priced in both leagues. Unit "divine" compares what each is worth in its own league's Divine Orbs. */
export function sideBySide(a: { items: { n: string; p: number; v: number }[]; divine: number | null }, b: typeof a, unit: 'exalted' | 'divine'): Row[] {
  const ra = unit === 'divine' ? a.divine : 1, rb = unit === 'divine' ? b.divine : 1;
  if (!ra || !rb) return [];
  const other = new Map(b.items.map((i) => [i.n, i.p]));
  return a.items.flatMap((i) => { const p = other.get(i.n); return p ? [{ n: i.n, a: i.p / ra, b: p / rb, ratio: i.p / ra / (p / rb) }] : []; });
}
