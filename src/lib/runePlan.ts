import { RESISTS, resistsOf, type Resist } from './item.ts';
import { covers, entriesFor, joined, slotName, type Rune } from './runes.ts';

export type Needs = Record<Resist, number>;
/** Slots the planner fills, with a kind of item that stands for each. Armour runes give the same in every one of them. */
export const PLAN_SLOTS: [string, string][] = [['Helmet', 'Helmet'], ['Body Armour', 'Body Armour'], ['Gloves', 'Gloves'], ['Boots', 'Boots'], ['Shield', 'Tower Shield'], ['Focus', 'Focus']];
/** A rune in one slot. `limit` names what it is limited with, and `max` how many of those are allowed. */
export interface Option { n: string; slot: string; res: Needs; price: number; limit?: string; max?: number }
/** Empty sockets by planner slot, or null when the character was connected before sockets were kept. `classOf` tells a shield from a focus or a weapon. */
export function openSockets(gear: { slot: string; name: string; base: string; sockets?: number; runes?: string[] }[], classOf: (g: { name: string; base: string }) => string | undefined): Record<string, number> | null {
  if (!gear.some((g) => g.sockets !== undefined)) return null;
  const out: Record<string, number> = {};
  for (const g of gear) {
    const cls = g.slot === 'Weapon 2' ? classOf(g) ?? '' : '', slot = cls === 'Foci' ? 'Focus' : /shield|targe|buckler/i.test(cls) ? 'Shield' : g.slot;
    const free = (g.sockets ?? 0) - (g.runes?.length ?? 0);
    if (free > 0 && PLAN_SLOTS.some(([s]) => s === slot)) out[slot] = free;
  }
  return out;
}
export interface Skipped { n: string; where: string; line: string; why: string }

const OTHERS = /penetrat|\b(enem|minion|companion)/i;
function reason(line: string) {
  if (/maximum/i.test(line)) return /^-/.test(line) ? 'It also lowers your maximum resistances' : 'It raises the maximum, not the resistance itself';
  if (/\b(for each|per)\b/i.test(line)) return 'How much it gives depends on your other gear';
  return /^allies/i.test(line) ? 'It is for allies in your Presence' : 'It has a condition';
}
/** Runes that give plain resistance in the planner's slots, those without a price, and those whose resistance cannot be counted. */
export function resistRunes(runes: Rune[], prices: Map<string, number>, { level, bonded, worn = [] }: { level: number; bonded: boolean; /** Runes already in the gear, which use up limits. */ worn?: string[] }) {
  const group = (r: Rune) => r.m?.match(/^(\d+)(?: (.+))?$/), inUse = runes.flatMap((r) => (worn.includes(r.n) ? [group(r)?.[2] ?? r.n] : []));
  const options: Option[] = [], unpriced = new Set<string>(), skipped: Skipped[] = [];
  for (const r of runes) {
    if ((r.l ?? 0) > level) continue;
    const lines = (o: Rune['o'][number]) => joined([...o.s, ...(bonded ? o.b ?? [] : [])]).filter((l) => /resistance/i.test(l) && !OTHERS.test(l));
    const gives = (l: string) => Object.values(resistsOf({ lines: [l] })).some(Boolean);
    const odd = new Set<Rune['o'][number]>();
    for (const o of r.o) {
      const strange = lines(o).find((l) => !gives(l));
      if (strange) { odd.add(o); skipped.push({ n: r.n, where: slotName(o.slot), line: strange, why: reason(strange) }); }
      else if (!PLAN_SLOTS.some(([, item]) => covers(o.slot).includes(item))) for (const l of lines(o)) skipped.push({ n: r.n, where: slotName(o.slot), line: l, why: /^-/.test(l) ? 'It lowers your resistances' : 'It goes in a weapon' });
    }
    for (const [slot, item] of PLAN_SLOTS) {
      const fits = entriesFor(r, item);
      if (fits.some((o) => odd.has(o))) continue;
      const res = resistsOf({ lines: fits.flatMap(lines) });
      if (!RESISTS.some((x) => res[x] > 0)) continue;
      const price = prices.get(r.n), limit = group(r);
      if (r.m && !limit) skipped.push({ n: r.n, where: slot, line: r.m, why: 'Its limit is not understood' });
      else if (limit && inUse.includes(limit[2] ?? r.n)) continue; // every limit in the game is one
      else if (price === undefined) unpriced.add(r.n);
      else options.push({ n: r.n, slot, res, price, ...(limit && { limit: limit[2] ?? r.n, max: Number(limit[1]) }) });
    }
  }
  return { options, unpriced: [...unpriced], skipped };
}

/** `slot` is empty when the rune can go in any of the open sockets. */
export interface Pick { slot: string; n: string; count: number; res: Needs; price: number }
export interface Plan { picks: Pick[]; cost: number; used: number; spare: number; gives: Needs; /** Still needed after the plan. */ missing: Needs; /** More than was needed. */ over: Needs }
interface Step { left: number[]; limited: number[]; cost: number; n: number; from?: Step; pick?: Option }
interface Best { missing: number; cost: number; runes: Option[] }
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
const better = (a: Best, b?: Best) => !b || a.missing < b.missing || (a.missing === b.missing && (a.cost < b.cost || (a.cost === b.cost && a.runes.length < b.runes.length)));

/** The cheapest runes that cover the need. When the sockets cannot cover it, the runes that leave the least missing, counting every resistance the same.
 *  The answer is exact. Runes for one resistance that fit every slot are worked out per resistance, which keeps the search small; the rest are tried socket by socket. */
export function planRunes(sockets: Record<string, number>, need: Needs, options: Option[]): Plan {
  const want = RESISTS.map((r) => Math.max(0, Math.ceil(need[r]))), total = sum(PLAN_SLOTS.map(([s]) => sockets[s] ?? 0));
  const anywhere = new Set(options.filter((o) => PLAN_SLOTS.every(([s]) => options.some((x) => x.n === o.n && x.slot === s && RESISTS.every((r) => x.res[r] === o.res[r])))).map((o) => o.n));
  const simple = (o: Option) => !o.limit && anywhere.has(o.n) && RESISTS.filter((r) => o.res[r] > 0).length === 1;
  const limits = [...new Set(options.flatMap((o) => (o.limit ? [o.limit] : [])))];

  // First every way to use the runes that fit one slot, are limited, or give several resistances.
  let steps: Step[] = [{ left: want, limited: limits.map(() => 0), cost: 0, n: 0 }];
  for (const [slot] of PLAN_SLOTS) {
    const here = options.filter((o) => o.slot === slot && !simple(o) && RESISTS.some((r, i) => want[i] > 0 && o.res[r] > 0));
    for (let k = 0; k < (sockets[slot] ?? 0) && here.length; k++) {
      const next = new Map<string, Step>(), offer = (s: Step) => { const key = [s.n, ...s.left, ...s.limited].join(), old = next.get(key); if (!old || s.cost < old.cost) next.set(key, s); };
      for (const s of steps) {
        offer(s);
        for (const o of here) {
          const at = o.limit ? limits.indexOf(o.limit) : -1, left = s.left.map((v, i) => Math.max(0, v - o.res[RESISTS[i]]));
          if ((at >= 0 && s.limited[at] >= (o.max ?? 1)) || left.every((v, i) => v === s.left[i])) continue;
          offer({ left, limited: at < 0 ? s.limited : s.limited.map((v, i) => (i === at ? v + 1 : v)), cost: s.cost + o.price, n: s.n + 1, from: s, pick: o });
        }
      }
      steps = [...next.values()];
    }
  }
  // Then, for each resistance, the best use of a number of sockets for what is still needed.
  const runes = RESISTS.map((r) => options.filter((o) => simple(o) && o.res[r] > 0 && o.slot === PLAN_SLOTS[0][0])), known = new Map<string, Best>();
  const fill = (i: number, k: number, v: number): Best => {
    const key = `${i},${k},${v}`, old = known.get(key);
    if (old) return old;
    let best: Best = { missing: v, cost: 0, runes: [] };
    if (k && v) for (const o of runes[i]) { const rest = fill(i, k - 1, Math.max(0, v - o.res[RESISTS[i]])), b = { missing: rest.missing, cost: rest.cost + o.price, runes: [o, ...rest.runes] }; if (better(b, best)) best = b; }
    known.set(key, best);
    return best;
  };
  let end: { step: Step; best: Best } | undefined;
  for (const step of steps) {
    let by: Best[] = Array.from({ length: total - step.n + 1 }, () => ({ missing: 0, cost: step.cost, runes: [] }));
    step.left.forEach((v, i) => {
      by = by.map((_, k) => {
        let best: Best | undefined;
        for (let use = 0; use <= k; use++) { const a = by[k - use], b = fill(i, use, v), c = { missing: a.missing + b.missing, cost: a.cost + b.cost, runes: [...a.runes, ...b.runes] }; if (better(c, best)) best = c; }
        return best!;
      });
    });
    const best = by[by.length - 1], uses = (x: { step: Step; best: Best }) => x.step.n + x.best.runes.length;
    if (!end || better(best, { ...end.best, runes: [] }) || (best.missing === end.best.missing && best.cost === end.best.cost && uses({ step, best }) < uses(end))) end = { step, best };
  }
  const picks = new Map<string, Pick>(), put = ({ slot, n, res, price }: Option) => {
    const at = anywhere.has(n) ? '' : slot, key = `${at}|${n}`;
    picks.set(key, { slot: at, n, res, price, count: (picks.get(key)?.count ?? 0) + 1 });
  };
  for (let s: Step | undefined = end!.step; s?.pick; s = s.from) put(s.pick);
  end!.best.runes.forEach(put);
  const list = [...picks.values()].sort((a, b) => Number(!a.slot) - Number(!b.slot)), used = sum(list.map((p) => p.count));
  const each = (f: (r: Resist, i: number) => number) => Object.fromEntries(RESISTS.map((r, i) => [r, f(r, i)])) as Needs, gives = each((r) => sum(list.map((p) => p.res[r] * p.count)));
  return { picks: list, cost: end!.best.cost, used, spare: total - used, gives, missing: each((r, i) => Math.max(0, want[i] - gives[r])), over: each((r, i) => Math.max(0, gives[r] - want[i])) };
}
