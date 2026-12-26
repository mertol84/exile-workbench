/** Base values of a normal monster at one level. */
export interface MonsterLevel { l: number; life: number; dmg: number; acc: number; ar: number; ev: number; xp: number; ally: number }
export type MonsterStat = 'life' | 'dmg' | 'acc' | 'ar' | 'ev' | 'xp';
export const STATS: Record<MonsterStat, string> = { life: 'Life', dmg: 'Physical damage per hit', acc: 'Accuracy', ar: 'Armour', ev: 'Evasion', xp: 'Experience' };
const STEPS = [-10, -5, -3, -2, -1, 0, 1, 2, 3, 5, 10];

/** The chosen level with a few levels around it, lowest first. Levels the game does not have are left out. */
export const around = (all: MonsterLevel[], level: number) => STEPS.flatMap((s) => all.find((m) => m.l === level + s) ?? []);
/** Difference from the chosen level in whole percent, or null when there is nothing to compare with. */
export const against = (value: number, base: number) => (value && base ? Math.round((value / base - 1) * 100) || 0 : null);
/** The levels at the top that all give the same experience, or null when it never levels off. */
export function flatXp(all: MonsterLevel[]) {
  const top = Math.max(...all.map((m) => m.xp)), same = all.filter((m) => m.xp === top);
  return same.length > 1 ? { from: same[0].l, to: same.at(-1)!.l, xp: top } : null;
}
