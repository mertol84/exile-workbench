import type { ItemClass } from './mods.ts';
import { template } from './regex.ts';

export interface ItemMod { affix: 'prefix' | 'suffix' | 'other'; label: string; name: string; tier?: number; lines: string[]; roll: number | null }
export interface Item { cls: string; rarity: string; name: string; base: string; level: number | null; locked: boolean; advanced: boolean; mods: ItemMod[]; lines: string[]; /** The same lines with their (implicit), (rune) and similar marks. */ marked: string[] }

const RULE = /^-{4,}$/, ROLLED = /([+-]?\d+(?:\.\d+)?)\((-?\d+(?:\.\d+)?)[-–](-?\d+(?:\.\d+)?)\)/g;
const tidy = (line: string) => line.replace(/ \((?:rune|added rune|enchant|implicit|desecrated|crafted|fractured)\)$/, '').replace(/ — Unscalable Value$/, '');
/** How high the numbers rolled inside their ranges, 0 to 100, or null when nothing can vary. */
function rollOf(lines: string[]) {
  const at = lines.flatMap((l) => [...l.matchAll(ROLLED)]).map(([, v, a, b]) => [Number(v), Number(a), Number(b)]).filter(([, a, b]) => a !== b)
    .map(([v, a, b]) => Math.min(1, Math.max(0, (v - a) / (b - a))));
  return at.length ? Math.round((at.reduce((x, y) => x + y, 0) / at.length) * 100) : null;
}

/** Reads item text copied in game. Ctrl+Alt+C adds a "{ Prefix Modifier … }" line above each modifier. */
export function parseItem(raw: string): Item {
  const lines = raw.replace(/\r/g, '').split('\n').map((l) => l.trim()).filter(Boolean);
  const field = (name: string) => lines.find((l) => l.toLowerCase().startsWith(name + ':'))?.slice(name.length + 1).trim() ?? '';
  const at = lines.findIndex((l) => /^rarity:/i.test(l));
  if (at < 0) throw new Error('This does not look like an item. Hover it in game, press Ctrl+Alt+C, and paste all of the text.');
  const title = lines.slice(at + 1, lines.findIndex((l, i) => i > at && RULE.test(l)) >>> 0);
  const mods: ItemMod[] = [];
  let open: ItemMod | null = null;
  for (const line of lines) {
    const head = line.match(/^\{\s*(.*?)\s*Modifier\b\s*(?:"([^"]*)")?\s*(?:\(Tier: (\d+)\))?.*\}$/);
    if (head) {
      const [, label, name = '', tier] = head;
      open = { affix: /prefix/i.test(label) ? 'prefix' : /suffix/i.test(label) ? 'suffix' : 'other', label, name, tier: tier ? Number(tier) : undefined, lines: [], roll: null };
      mods.push(open);
    } else if (RULE.test(line)) open = null;
    else if (open && !/^\(.*\)$/.test(line)) open.lines.push(tidy(line)); // whole lines in brackets are reminder text
  }
  for (const m of mods) m.roll = rollOf(m.lines);
  return {
    cls: field('item class'), rarity: field('rarity').toLowerCase(), name: title[0] ?? 'Item', base: title[1] ?? title[0] ?? '',
    level: Number(field('item level')) || null, locked: lines.some((l) => /^(twice )?corrupted$|^mirrored$/i.test(l)), advanced: mods.length > 0, mods, lines: lines.map(tidy), marked: lines,
  };
}

/** The data file or files that may hold this item. Shields share one class in game but not in the data. */
export function filesFor(item: Item, classes: { name: string; file: string }[]) {
  const name = item.cls.toLowerCase();
  const exact = classes.filter((c) => c.name.toLowerCase() === name || c.name.toLowerCase() === name + 's');
  return (exact.length ? exact : classes.filter((c) => /shield/.test(name) && /shield|targe|buckler/i.test(c.name))).map((c) => c.file);
}
/** Magic items carry the base inside their name, so take the longest base name found. */
export function groupFor(item: { base: string }, data: ItemClass) {
  let best: { base: string; group: ItemClass['groups'][number] } | undefined;
  for (const group of data.groups) for (const base of group.bases)
    if (` ${item.base} `.includes(` ${base} `) && base.length > (best?.base.length ?? 0)) best = { base, group };
  return best;
}

/** A line with its numbers blanked, for matching against the data. */
export const wordingOf = (line: string) => template(line.replace(ROLLED, '$1')).toLowerCase();
const wording = (lines: string[]) => lines.map(wordingOf).sort().join('\n');
/** Finds the modifier in the data: its tier (1 is best), how many tiers there are, and the best one this item level allows. */
export function findMod(mod: ItemMod, group: ItemClass['groups'][number], data: ItemClass, level: number | null) {
  const want = wording(mod.lines);
  for (const f of group.families) {
    if (f.affix !== mod.affix) continue;
    const at = f.tiers.findIndex((id) => data.mods[id].n === mod.name && wording(data.mods[id].t.split('\n')) === want);
    if (at < 0) continue;
    const allowed = f.tiers.filter((id) => data.mods[id].l <= (level ?? 100));
    return { id: f.tiers[at], tier: f.tiers.length - at, of: f.tiers.length, best: allowed.at(-1) ?? f.tiers[at] };
  }
  return null;
}

export type Resist = 'fire' | 'cold' | 'lightning' | 'chaos';
export const RESISTS: Resist[] = ['fire', 'cold', 'lightning', 'chaos'];
/** Adds up the resistances an item gives its wearer. Maximum resistance and minion lines do not count. */
export function resistsOf(item: { lines: string[] }) {
  const out: Record<Resist, number> = { fire: 0, cold: 0, lightning: 0, chaos: 0 };
  for (const line of item.lines) {
    const m = line.match(/^([+-]?\d+)(?:\([^)]*\))?% to (all Elemental|(?:Fire|Cold|Lightning|Chaos)(?:(?:,| and) (?:Fire|Cold|Lightning|Chaos))*) Resistances?$/i);
    if (!m) continue;
    const kinds = /^all/i.test(m[2]) ? (['fire', 'cold', 'lightning'] as Resist[]) : RESISTS.filter((r) => m[2].toLowerCase().includes(r));
    for (const k of kinds) out[k] += Number(m[1]);
  }
  return out;
}
