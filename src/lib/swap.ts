import { wordingOf, type Item } from './item.ts';

/** The slot an item class goes in, as named on the resistances page. */
export function slotFor(cls: string) {
  const c = cls.toLowerCase();
  const armour: Record<string, string> = { helmets: 'Helmet', 'body armours': 'Body Armour', gloves: 'Gloves', boots: 'Boots', belts: 'Belt', amulets: 'Amulet', rings: 'Ring 1' };
  return armour[c] ?? (/shield|targe|buckler|foci|quiver/.test(c) ? 'Off hand' : 'Main hand');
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
