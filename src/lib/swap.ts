import { wordingOf, type Item } from './item.ts';

/** The slot an item class goes in, as named on the resistances page. */
export function slotFor(cls: string) {
  const c = cls.toLowerCase();
  const armour: Record<string, string> = { helmets: 'Helmet', 'body armours': 'Body Armour', gloves: 'Gloves', boots: 'Boots', belts: 'Belt', amulets: 'Amulet', rings: 'Ring 1' };
  return armour[c] ?? (/shield|targe|buckler|foci|quiver/.test(c) ? 'Off hand' : 'Main hand');
}
/** The slot to compare with: the one picked by hand when the item can go there, or else the usual one. */
export function pickSlot(cls: string, picked: string) {
  const fits = /^rings$/i.test(cls) ? /^Ring/ : /^one hand/i.test(cls) ? /hand$/ : null;
  return fits?.test(picked) ? picked : slotFor(cls);
}
/** Which base numbers an item in this slot has that the modifier lines leave out, or null when it has none. */
export function baseKind(slot: string, cls: string): 'weapon' | 'shield' | 'armour' | null {
  if (/^(Helmet|Body Armour|Gloves|Boots)$/.test(slot)) return 'armour';
  if (slot === 'Main hand') return 'weapon';
  if (slot !== 'Off hand' || /quiver/i.test(cls)) return null;
  return /shield|targe|buckler/i.test(cls) ? 'shield' : /foci/i.test(cls) ? 'armour' : slotFor(cls) === 'Main hand' ? 'weapon' : null;
}
/** Modifier lines of a copied item, without its properties, requirements and flavour. */
export function modLines(item: Item) {
  if (item.advanced) return item.mods.flatMap((m) => m.lines).map(bare);
  const at = item.lines.findIndex((l) => /^item level:/i.test(l));
  return item.lines.slice(at + 1).filter((l) => /\d/.test(l) && !/^-{4,}$|^\{|^\(|^(note|sockets|requires|item level|quality|stack size):/i.test(l)).map(bare);
}
const bare = (l: string) => l.replace(/(\d)\([^)]*\)/g, '$1');

export interface StatDiff { text: string; a: number[] | null; b: number[] | null }
/** Adds up lines with the same wording on each side. Lines that match exactly are left out. */
export function diffLines(a: string[], b: string[]): StatDiff[] {
  const sum = (lines: string[]) => {
    const out = new Map<string, { text: string; n: number[] }>();
    for (const l of lines) {
      const key = wordingOf(l), n = (l.match(/[+-]?\d+(?:\.\d+)?/g) ?? []).map(Number), old = out.get(key);
      out.set(key, { text: l.replace(/[+-]?\d+(?:\.\d+)?/g, 'X'), n: old ? old.n.map((x, i) => x + (n[i] ?? 0)) : n });
    }
    return out;
  };
  const x = sum(a), y = sum(b);
  return [...new Set([...x.keys(), ...y.keys()])].map((k) => ({ text: (x.get(k) ?? y.get(k))!.text, a: x.get(k)?.n ?? null, b: y.get(k)?.n ?? null }))
    .filter((d) => String(d.a) !== String(d.b)).sort((p, q) => Number(!p.b) - Number(!q.b) || Number(!!p.a) - Number(!!q.a));
}

/** A row as shown: a name without the X, both values with their units, and the signed change. `sum` says which way it went. */
export function showDiff({ text, a, b }: StatDiff) {
  const units = [...text.matchAll(/\bX\b(%?)/g)].map((m) => m[1]), join = /\bX%? to X\b/.test(text) ? ' to ' : ', ';
  const plus = (x: number) => (x > 0 ? `+${x}` : x < 0 ? `−${-x}` : '0'), round = (x: number) => Math.round(x * 100) / 100;
  const write = (n: number[], sign: boolean) => n.map((x, i) => (sign ? plus(round(x)) : round(x)) + (units[i] ?? '')).join(join);
  // Only a value at the start can leave the name. Anything else, such as "Regenerate X Life", keeps its X.
  const rest = text.match(/^(?:Adds X to X|X%?) (?:to (?!X\b))?(?!of )(.+)$/)?.[1], name = rest && !/\bX\b/.test(rest) ? rest[0].toUpperCase() + rest.slice(1) : text;
  // The game writes a plus on "+12% to Chaos Resistance" but not on "12% increased Attack Speed".
  const flat = /^X%? to (?!X\b)/.test(text), change = (b ?? a!).map((_, i) => (b?.[i] ?? 0) - (a?.[i] ?? 0));
  return { name, a: a && write(a, flat), b: b && write(b, flat), change: write(change, true), sum: round(change.reduce((n, x) => n + x, 0)) };
}
