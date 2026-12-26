export interface BaseStat { n: string; l: number; /** Level, strength, dexterity, intelligence. */ r: [number, number, number, number] }
export type BaseStats = Record<string, BaseStat[]>;
export const NEEDS = ['Level', 'Strength', 'Dexterity', 'Intelligence'] as const;
/** In the order of NEEDS. */
export type Four = [number, number, number, number];
export interface ClassStat { n: string; str: number; dex: number; int: number }
type Worn = { slot: string; name: string; base: string; lines: string[]; /** Level the item needs with its modifiers, when the character code gives it. */ req?: number };

/** The base of an item. Magic items have it inside their name, so the longest base that fits is used. */
export function baseOf(item: { name: string; base: string }, bases: Map<string, BaseStat>) {
  const exact = bases.get(item.base);
  if (exact) return exact;
  const name = ` ${item.base || item.name} `;
  let best: BaseStat | undefined;
  for (const b of bases.values()) if (b.n.length > (best?.n.length ?? 0) && name.includes(` ${b.n} `)) best = b;
  return best;
}
/** Modifiers that change what the item itself needs. They are pointed out, not worked out. */
export const changesNeeds = (lines: string[]) => lines.filter((l) => /\brequirements?\b/i.test(l) && !/^(Gain|Triple|\+\d+ to Level)|Equipped|Skill Gems|Gems can|Martial Weapons have/i.test(l));

/** Attributes from the class and from lines that simply add some, raised by "increased" lines. An estimate for the player to correct. */
export function attributesFrom(cls: ClassStat, lines: string[]): [number, number, number] {
  const flat = [cls.str, cls.dex, cls.int], more = [0, 0, 0];
  for (const line of lines) {
    const m = line.match(/^(?:([+-]\d+) to|(\d+)% (increased|reduced)) (all Attributes|Attributes|(?:Strength|Dexterity|Intelligence)(?:(?:,| and) (?:Strength|Dexterity|Intelligence))*)$/i);
    if (!m) continue;
    NEEDS.slice(1).forEach((a, i) => {
      if (!/attributes$/i.test(m[4]) && !m[4].toLowerCase().includes(a.toLowerCase())) return;
      if (m[1]) flat[i] += Number(m[1]); else more[i] += Number(m[2]) * (/reduced/i.test(m[3]) ? -1 : 1);
    });
  }
  return flat.map((v, i) => Math.floor(v * (1 + more[i] / 100))) as [number, number, number];
}

export interface Piece { slot: string; name: string; base: string; needs: Four; /** What the character has beyond each need; negative when short. */ spare: Four; short: number[]; /** Place in NEEDS with the least to spare, or null when nothing is needed. */ tightest: number | null; changed: string[] }
/** Each piece against what the character has, unmet first and then the tightest. Pieces whose base is not known are returned apart. */
export function checkNeeds(items: Worn[], bases: Map<string, BaseStat>, have: Four) {
  const pieces: Piece[] = [], unknown: Worn[] = [];
  for (const g of items) {
    const b = baseOf(g, bases);
    if (!b) { unknown.push(g); continue; }
    const needs: Four = [Math.max(b.r[0], g.req ?? 0), b.r[1], b.r[2], b.r[3]], spare = needs.map((v, i) => have[i] - v) as Four, asked = [0, 1, 2, 3].filter((i) => needs[i] > 0);
    pieces.push({ slot: g.slot, name: g.name, base: b.n, needs, spare, short: asked.filter((i) => spare[i] < 0),
      tightest: asked.length ? asked.reduce((a, i) => (spare[i] < spare[a] ? i : a)) : null, changed: changesNeeds(g.lines) });
  }
  const least = (p: Piece) => (p.tightest === null ? Infinity : p.spare[p.tightest]);
  pieces.sort((a, b) => Number(!a.short.length) - Number(!b.short.length) || (least(a) === least(b) ? 0 : least(a) - least(b)));
  /** The most any piece asks of each, and which piece that is. */
  const most = NEEDS.map((_, i) => pieces.reduce<{ need: number; from: Piece | null }>((m, p) => (p.needs[i] > m.need ? { need: p.needs[i], from: p } : m), { need: 0, from: null }));
  return { pieces, unknown, most };
}
