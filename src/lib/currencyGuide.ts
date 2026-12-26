/** A usable item and what the game says it does. */
export interface Use { n: string; c: string; d: string; s?: number }
/** The parts of a socketable that say what it gives in each slot. */
export interface Socketable { n: string; o: { slot: string; s: string[]; b?: string[] }[] }
export interface GuideRow extends Use { /** What it gives once socketed. */ gives: string[] }

/** Descriptions lose their line breaks in the data, so the sentences known to run together are parted again. */
export const sentence = (d: string) => d.replace(/([a-z]) (?=(?:Replaces|Modifying the item|Item drops after)\b)/g, '$1. ').replace(/\{\d+\}/g, 'a number of');
/** One line for each slot and what a socketable gives there. Bonded lines are marked as the game marks them. */
export const gives = (r?: Socketable) => (r?.o ?? []).flatMap(({ slot, s, b }) => {
  const at = slot === 'All' ? 'Any item' : slot;
  return [...(s.length ? [`${at}: ${s.join(', ')}`] : []), ...(b?.length ? [`${at}, bonded: ${b.join(', ')}`] : [])];
});
export function guide(uses: Use[], runes: Socketable[] = []): GuideRow[] {
  const by = new Map(runes.map((r) => [r.n, r]));
  return uses.map((u) => ({ ...u, d: sentence(u.d), gives: gives(by.get(u.n)) }));
}

/** Rows that have every word, with names that match ahead of descriptions. Items with a price are kept apart, in the order they are traded. */
export function find(rows: GuideRow[], q: string, cat: string, order: string[]) {
  const words = q.toLowerCase().replace(/’/g, "'").split(/\s+/).filter(Boolean), place = new Map(order.map((n, i) => [n, i]));
  const hits = rows.filter((r) => !cat || r.c === cat).flatMap((r) => {
    const name = r.n.toLowerCase(), all = [name, r.d, ...r.gives].join('\n').toLowerCase();
    return words.every((w) => all.includes(w)) ? [{ r, named: words.every((w) => name.includes(w)) }] : [];
  }).sort((a, b) => Number(b.named) - Number(a.named) || (place.get(a.r.n) ?? Infinity) - (place.get(b.r.n) ?? Infinity) || a.r.n.localeCompare(b.r.n)).map((h) => h.r);
  return { priced: hits.filter((r) => place.has(r.n)), rest: hits.filter((r) => !place.has(r.n)) };
}
