// Compares two loot filters: which rules only one has, which changed, and which example drops end up different.
import { judge, type Block, type Facts, type Line } from './filterRead.ts';

const words = (value: string) => (value.match(/"[^"]*"|[^\s"]+/g) ?? []).map((w) => w.replaceAll('"', ''));
/** A condition with its operator apart. Writing no operator means the same as "=", and "!=" the same as "!". */
function part({ key, value }: Line) {
  const [, op = '', rest] = value.match(/^(==|!=|<=|>=|=|!|<|>)?\s*(.*)$/)!;
  return { key, op: op === '=' ? '' : op === '!=' ? '!' : op, list: words(rest) };
}
/** Two rules ask the same thing when these match. The order of lines and of names in a list has no effect in game. */
export const asks = (b: Block) => JSON.stringify(b.conditions.map(part).map((c) => [c.key, c.op, ...[...new Set(c.list.map((w) => w.toLowerCase()))].sort()].join('\u0001')).sort());
/** What a rule does. When a line is repeated the last one counts. */
const does = (b: Block) => new Map<string, string>([['Rule', b.type], ...b.actions.map((a): [string, string] => [a.key, words(a.value).join(' ')]), ...(b.goOn ? [['Continue', 'yes'] as [string, string]] : [])]);
const sameMap = (a: Map<string, string>, b: Map<string, string>) => a.size === b.size && [...a].every(([k, v]) => b.get(k) === v);

/** One line that differs. For lists only the names that came or went are given. */
export interface Change { key: string; from: string | null; to: string | null; gone?: string[]; added?: string[] }
export interface Pair { a: Block; b: Block; changes: Change[] }
function changesOf(a: Block, b: Block): Change[] {
  const out: Change[] = [];
  if (asks(a) !== asks(b)) for (const key of new Set([...a.conditions, ...b.conditions].map((c) => c.key))) {
    const x = a.conditions.filter((c) => c.key === key), y = b.conditions.filter((c) => c.key === key);
    if (asks({ ...a, conditions: x }) === asks({ ...b, conditions: y })) continue;
    const p = x.length === 1 && y.length === 1 ? [part(x[0]), part(y[0])] : null, change: Change = { key, from: x.map((c) => c.value).join(', ') || null, to: y.map((c) => c.value).join(', ') || null };
    if (p && p[0].op === p[1].op && p[0].list.length + p[1].list.length > 2) {
      const less = (l: string[], other: string[]) => l.filter((w) => !other.some((o) => o.toLowerCase() === w.toLowerCase()));
      change.gone = less(p[0].list, p[1].list); change.added = less(p[1].list, p[0].list);
    }
    out.push(change);
  }
  const x = does(a), y = does(b);
  for (const key of new Set([...x.keys(), ...y.keys()])) if (x.get(key) !== y.get(key)) out.push({ key, from: x.get(key) ?? null, to: y.get(key) ?? null });
  return out;
}

/** How many of these numbers must move for the rest to be in order. */
function outOfOrder(at: number[]) {
  const ends: number[] = [];
  for (const n of at) { let lo = 0, hi = ends.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (ends[mid] < n) lo = mid + 1; else hi = mid; } ends[lo] = n; }
  return at.length - ends.length;
}

export interface Comparison { same: number; changed: Pair[]; onlyA: Block[]; onlyB: Block[]; /** Matched rules that sit in a different place among the others. */ moved: number }
/**
 * Rules with identical conditions are the same rule. Of what is left, rules sharing a comment on the Show or Hide line
 * are the same rule when no other rule in either filter has that comment. Everything else was added or removed.
 */
export function compareFilters(a: Block[], b: Block[]): Comparison {
  const mate = new Map<Block, Block>(), taken = new Set<Block>();
  const pair = (keyOf: (b: Block) => string, once = false) => {
    const group = (list: Block[]) => { const m = new Map<string, Block[]>(); for (const r of list) { const k = keyOf(r); if (k) m.set(k, [...(m.get(k) ?? []), r]); } return m; };
    const left = group(once ? a : a.filter((r) => !mate.has(r))), right = group(once ? b : b.filter((r) => !taken.has(r)));
    for (const [k, xs] of left) {
      const ys = right.get(k) ?? [];
      if (once && (xs.length !== 1 || ys.length !== 1 || mate.has(xs[0]) || taken.has(ys[0]))) continue;
      xs.slice(0, ys.length).forEach((x, i) => { mate.set(x, ys[i]); taken.add(ys[i]); });
    }
  };
  pair((r) => asks(r) + JSON.stringify([...does(r)].sort()));
  pair(asks);
  pair((r) => r.note.toLowerCase(), true);
  const place = new Map(b.map((r, i) => [r, i])), changed: Pair[] = [];
  let same = 0;
  for (const [x, y] of mate) if (asks(x) === asks(y) && sameMap(does(x), does(y))) same++; else changed.push({ a: x, b: y, changes: changesOf(x, y) });
  changed.sort((p, q) => p.a.line - q.a.line);
  return { same, changed, onlyA: a.filter((r) => !mate.has(r)), onlyB: b.filter((r) => !taken.has(r)), moved: outOfOrder(a.filter((r) => mate.has(r)).map((r) => place.get(mate.get(r)!)!)) };
}

const drop = (name: string, cls: string, rarity = 'currency', more: Partial<Facts> = {}): [string, Facts] => [name, { cls, base: name, rarity, area: 78, level: 78, quality: 0, sockets: 0, stack: 1, waystone: 0, gem: 0, corrupted: false, twice: false, mirrored: false, identified: true, armour: 0, evasion: 0, shield: 0, tier: 0, ...more }];
/** Common drops to try on both filters. */
export const DROPS: [string, Facts][] = [
  ...['Mirror of Kalandra', 'Divine Orb', 'Exalted Orb', 'Chaos Orb', 'Vaal Orb', 'Regal Orb', 'Orb of Alchemy', 'Orb of Augmentation', 'Orb of Transmutation', "Armourer's Scrap", 'Scroll of Wisdom'].map((n) => drop(n, 'Stackable Currency')),
  drop('1,250 × Gold', 'Stackable Currency', 'currency', { base: 'Gold', stack: 1250 }), drop('60 × Gold', 'Stackable Currency', 'currency', { base: 'Gold', stack: 60 }),
  drop('Iron Rune', 'Augment'), drop('Omen of Whittling', 'Omen'), drop('Uncut Skill Gem (Level 19)', 'Uncut Skill Gems', 'currency', { gem: 19 }), drop('Uncut Skill Gem (Level 7)', 'Uncut Skill Gems', 'currency', { gem: 7 }),
  ...[15, 11, 5].map((t) => drop(`Waystone (Tier ${t})`, 'Waystones', 'normal', { waystone: t })),
  drop('Unique Heavy Belt', 'Belts', 'unique', { base: 'Heavy Belt' }), drop('Rare Ruby Ring', 'Rings', 'rare', { base: 'Ruby Ring' }), drop('Rare Warden Bow', 'Bows', 'rare', { base: 'Warden Bow' }), drop('Rare Warlord Cuirass', 'Body Armours', 'rare', { base: 'Warlord Cuirass', armour: 496 }),
  drop('Magic Ruby Ring, item level 82', 'Rings', 'magic', { base: 'Ruby Ring', level: 82 }), drop('Magic Warden Bow', 'Bows', 'magic', { base: 'Warden Bow' }), drop('Normal Warden Bow', 'Bows', 'normal', { base: 'Warden Bow' }),
  drop('Magic Ultimate Life Flask', 'Life Flasks', 'magic', { base: 'Ultimate Life Flask' }), drop('Lesser Life Flask', 'Life Flasks', 'normal'),
];

export interface Fate { hidden: boolean; look: Record<string, string>; /** The rule that decides, if any. */ hit: Block | null; /** True when an earlier rule asks for something an example cannot answer. */ unsure: boolean }
export interface DropChange { name: string; facts: Facts; a: Fate; b: Fate; kind: 'hidden' | 'shown' | 'look' }
/** The example drops that end up hidden, shown or styled differently, and how many could not be settled. */
export function compareDrops(a: Block[], b: Block[], area: number): { list: DropChange[]; unsure: number; of: number } {
  const fate = (blocks: Block[], f: Facts): Fate => { const v = judge(blocks, f); return { hidden: v.hit?.type === 'Hide', look: v.look, hit: v.hit, unsure: v.unsure.length > 0 }; };
  const looks = (f: Fate) => JSON.stringify([f.hit?.type === 'Minimal', ...Object.entries(f.look).map(([k, v]) => [k, words(v).join(' ')].join(' ')).sort()]);
  const list: DropChange[] = []; let unsure = 0;
  for (const [name, drop] of DROPS) {
    const facts = { ...drop, area }, x = fate(a, facts), y = fate(b, facts);
    if (x.unsure || y.unsure) unsure++;
    if (x.hidden !== y.hidden) list.push({ name, facts, a: x, b: y, kind: y.hidden ? 'hidden' : 'shown' });
    else if (!x.hidden && looks(x) !== looks(y)) list.push({ name, facts, a: x, b: y, kind: 'look' });
  }
  return { list, unsure, of: DROPS.length };
}
