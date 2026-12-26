/** What a class starts with. */
export interface ClassStart { n: string; str: number; dex: number; int: number; life: number; mana: number; text: string }
export type Attribute = 'str' | 'dex' | 'int';
export const ATTRIBUTES: Record<Attribute, string> = { str: 'Strength', dex: 'Dexterity', int: 'Intelligence' };

/** Classes with the most of one attribute first, or by name. */
export const ordered = (all: ClassStart[], by: Attribute | 'n') => [...all].sort((a, b) => (by === 'n' ? 0 : b[by] - a[by]) || a.n.localeCompare(b.n));
/** The value every class shares, or null when they differ. */
export const shared = (all: ClassStart[], of: (c: ClassStart) => number) => (all.length && all.every((c) => of(c) === of(all[0])) ? of(all[0]) : null);
/** Other classes that start with exactly the same numbers. */
export const twins = (all: ClassStart[], c: ClassStart) => all.filter((o) => o.n !== c.n && (['str', 'dex', 'int', 'life', 'mana'] as const).every((k) => o[k] === c[k])).map((o) => o.n);
