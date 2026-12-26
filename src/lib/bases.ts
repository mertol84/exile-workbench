/** One base: l drop level, r [level, str, dex, int], ar armour, ev evasion, es energy shield, wd runic ward, bl block chance,
 *  d physical damage, aps attacks per second, cr critical hit chance and i its implicit lines. */
export interface Base { n: string; l: number; r: [number, number, number, number]; ar?: number; ev?: number; es?: number; wd?: number; bl?: number; d?: [number, number]; aps?: number; cr?: number; rg?: number; i?: string[] }
export type BaseFile = Record<string, Base[]>;
/** Runeforged and Runemastered versions of a base, which would otherwise fill most lists. */
export const isForged = (b: Base) => /^Rune(forged|mastered) /.test(b.n);

/** Average physical damage times attacks per second, before quality and modifiers. */
export const baseDps = (b: Base) => (b.d && b.aps ? ((b.d[0] + b.d[1]) / 2) * b.aps : undefined);
/** Which of armour, evasion and energy shield a base has. */
export function defence(b: Base) {
  const has = [b.ar && 'armour', b.ev && 'evasion', b.es && 'energy shield'].filter(Boolean) as string[];
  if (!has.length) return 'None of these';
  const text = has.length === 1 ? has[0] : `${has.slice(0, -1).join(', ')} and ${has.at(-1)}`;
  return text[0].toUpperCase() + text.slice(1);
}
/** The defence types in a list, or none when there is nothing to choose between. */
export function defences(list: Base[]) {
  if (!list.some((b) => b.ar || b.ev || b.es)) return [];
  const order = ['Armour', 'Evasion', 'Energy shield', 'Armour and evasion', 'Armour and energy shield', 'Evasion and energy shield', 'Armour, evasion and energy shield', 'None of these'];
  const kinds = new Set(list.map(defence));
  return kinds.size > 1 ? order.filter((k) => kinds.has(k)) : [];
}

/** The numbers a base can be sorted by. */
export const COLUMNS = {
  ar: { name: 'Armour', of: (b: Base) => b.ar }, ev: { name: 'Evasion', of: (b: Base) => b.ev }, es: { name: 'Energy shield', of: (b: Base) => b.es },
  wd: { name: 'Runic Ward', of: (b: Base) => b.wd }, bl: { name: 'Block', of: (b: Base) => b.bl },
  dps: { name: 'Physical DPS', of: baseDps }, d: { name: 'Physical damage', of: (b: Base) => b.d && (b.d[0] + b.d[1]) / 2 },
  aps: { name: 'Attacks per second', of: (b: Base) => b.aps }, cr: { name: 'Critical hit chance', of: (b: Base) => b.cr },
  lv: { name: 'Level required', of: (b: Base) => b.r[0] || undefined }, l: { name: 'Drop level', of: (b: Base) => b.l as number | undefined },
};
export type Column = keyof typeof COLUMNS;
/** The columns at least one base in the list has a number for. */
export const columnsOf = (list: Base[]) => (Object.keys(COLUMNS) as Column[]).filter((c) => list.some((b) => COLUMNS[c].of(b)));

export interface Wanted { level: number; kind: string; forged: boolean; search: string }
/** Bases that match. A level of 0 means any level. */
export function findBases(list: Base[], { level, kind, forged, search }: Wanted) {
  const text = search.trim().toLowerCase();
  return list.filter((b) => (!level || b.r[0] <= level) && (!kind || defence(b) === kind) && (forged || !isForged(b)) && [b.n, ...(b.i ?? [])].join('\n').toLowerCase().includes(text));
}
/** Sorted by name or a number. Bases without the number come last either way. */
export function sortBases(list: Base[], by: Column | 'n', down: boolean) {
  const sign = down ? -1 : 1;
  return [...list].sort((x, y) => {
    if (by === 'n') return sign * x.n.localeCompare(y.n);
    const a = COLUMNS[by].of(x), b = COLUMNS[by].of(y);
    return a === b ? x.n.localeCompare(y.n) : a === undefined ? 1 : b === undefined ? -1 : sign * (a - b);
  });
}
