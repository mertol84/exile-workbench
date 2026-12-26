import type { ItemClass } from './mods.ts';
/** n: name shown on a magic item, a: prefix or suffix, t: what it gives, l: item level it needs, c: [item class, tier (1 is best), number of tiers] */
export interface AffixName { n: string; a: 'prefix' | 'suffix'; t: string; l: number; c: [string, number, number][] }

/** Every modifier name with the item classes that can roll it. */
export function affixNames(classes: { name: string; data: ItemClass }[]): AffixName[] {
  const out = new Map<string, AffixName>();
  for (const { name, data } of classes) for (const g of data.groups) for (const f of g.families) f.tiers.forEach((id, i) => {
    const m = data.mods[id];
    if (!m.n) return;
    const key = `${f.affix}:${m.n}:${m.t}:${m.l}`, e = out.get(key) ?? { n: m.n, a: f.affix, t: m.t, l: m.l, c: [] };
    if (!e.c.some((c) => c[0] === name)) e.c.push([name, f.tiers.length - i, f.tiers.length]);
    out.set(key, e);
  });
  return [...out.values()].sort((a, b) => a.n.replace(/^of (the )?/, '').localeCompare(b.n.replace(/^of (the )?/, '')) || a.l - b.l);
}

const flat = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
/**
 * Reads the name of a magic item, such as "Virile Ruby Ring of the Lynx": the base says the item class,
 * the words before it are the prefix and the words after it the suffix. Without a base, the text is searched as a name.
 */
export function readName(text: string, list: AffixName[], bases: Record<string, string>, classes: { name: string; file: string }[]) {
  const t = flat(text), padded = ` ${t} `;
  const base = Object.keys(bases).filter((b) => padded.includes(` ${b.toLowerCase()} `)).sort((a, b) => b.length - a.length)[0];
  const cls = base && classes.find((c) => c.file === bases[base])?.name;
  if (base && cls) {
    const at = padded.indexOf(` ${base.toLowerCase()} `), before = padded.slice(0, at).trim(), after = padded.slice(at + base.length + 2).trim();
    const hits = list.filter((e) => flat(e.n) === (e.a === 'prefix' ? before : after) && e.c.some((c) => c[0] === cls));
    if (hits.length || before || after) return { base, cls, hits, unknown: [before, after].filter((w) => w && !hits.some((e) => flat(e.n) === w)) };
  }
  if (t.length < 3) return { hits: [], unknown: [] };
  const exact = list.filter((e) => flat(e.n) === t || flat(e.n) === `of ${t}` || flat(e.n) === `of the ${t}`);
  return { hits: exact.length ? exact : list.filter((e) => flat(e.n).includes(t)), unknown: [] };
}
