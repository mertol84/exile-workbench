import { isForged, type Base, type BaseFile } from './bases.ts';
/** How many levels count as near the area's level. */
export const NEAR = 5;
export interface ClassDrops { cls: string; fresh: Base[]; earlier: Base[]; soon: Base[] }

/** What each class can drop at an area level: bases that first appear in the last few levels, the ones from before, and the next few to come. */
export function dropsAt(stats: BaseFile, level: number, { cls = '', forged = false } = {}): ClassDrops[] {
  return Object.entries(stats).filter(([c]) => !cls || c === cls).map(([c, all]) => {
    const list = all.filter((b) => forged || !isForged(b)).sort((x, y) => y.l - x.l || x.n.localeCompare(y.n));
    return { cls: c, fresh: list.filter((b) => b.l <= level && b.l > level - NEAR), earlier: list.filter((b) => b.l <= level - NEAR), soon: list.filter((b) => b.l > level && b.l <= level + NEAR).reverse() };
  });
}
