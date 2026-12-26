import type { ItemClass } from './mods.ts';
import { wordingOf } from './item.ts';
/** t: wording, a: prefix or suffix, c: [item class, best tier's text, item level it needs, number of tiers] */
export interface ModEntry { t: string; a: 'prefix' | 'suffix'; c: [string, string, number, number][] }

/** Every modifier wording with the item classes that can roll it. */
export function modIndex(classes: { name: string; data: ItemClass }[]): ModEntry[] {
  const out = new Map<string, ModEntry>();
  for (const { name, data } of classes) {
    const best = new Map<string, { affix: ModEntry['a']; id: string; tiers: Set<string> }>();
    for (const g of data.groups) for (const f of g.families) for (const id of f.tiers) {
      const key = `${f.affix}:${data.mods[id].t.split('\n').map(wordingOf).join('\n')}`, old = best.get(key);
      if (!old) best.set(key, { affix: f.affix, id, tiers: new Set([id]) });
      else { old.tiers.add(id); if (data.mods[id].l > data.mods[old.id].l) old.id = id; }
    }
    for (const [key, { affix, id, tiers }] of best) {
      const m = data.mods[id], entry = out.get(key) ?? { t: m.t.replace(/[+-]?\([^)]*\)|[+-]?\d+(?:\.\d+)?/g, 'X'), a: affix, c: [] };
      entry.c.push([name, m.t, m.l, tiers.size]);
      out.set(key, entry);
    }
  }
  return [...out.values()].sort((a, b) => a.t.replace(/^[X%+\s]+/, '').localeCompare(b.t.replace(/^[X%+\s]+/, '')));
}
