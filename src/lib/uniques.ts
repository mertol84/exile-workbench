export interface Unique { n: string; c: string }

/** Item classes as players name them. The game files use older names for some. */
const PLURAL: Record<string, string> = { Boots: 'Boots', Gloves: 'Gloves', Focii: 'Foci', Staff: 'Staves', Warstaff: 'Quarterstaves', 'Body Armour': 'Body armours' };
export const className = (c: string) => PLURAL[c] ?? `${c}s`;

/** Uniques whose name has every word, under their item class. Both are in alphabetical order. */
export function byClass(all: Unique[], q = '', cls = '') {
  const words = q.toLowerCase().replace(/’/g, "'").split(/\s+/).filter(Boolean), out = new Map<string, string[]>();
  for (const u of all) if ((!cls || u.c === cls) && words.every((w) => u.n.toLowerCase().includes(w))) out.set(u.c, [...(out.get(u.c) ?? []), u.n]);
  return [...out].map(([c, names]) => ({ c, name: className(c), names: names.sort((a, b) => a.localeCompare(b)) })).sort((a, b) => a.name.localeCompare(b.name));
}
