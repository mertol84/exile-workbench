import type { ItemClass } from './mods.ts';
export interface Unlock { affix: 'prefix' | 'suffix'; top: string; needs: number; /** Best tier the item level allows, or null when it allows none. */ now: string | null; tiers: number; open: number }

/** For each modifier of a base: the item level its best tier needs, and what an item of this level can reach instead. */
export function unlocks(group: ItemClass['groups'][number], data: ItemClass, level: number): Unlock[] {
  return group.families.map((f) => {
    const by = [...f.tiers].sort((a, b) => data.mods[a].l - data.mods[b].l), open = by.filter((id) => data.mods[id].l <= level), top = by.at(-1)!;
    return { affix: f.affix, top: data.mods[top].t, needs: data.mods[top].l, now: open.length ? data.mods[open.at(-1)!].t : null, tiers: by.length, open: open.length };
  });
}
/** Item levels where at least one modifier reaches its best tier, highest first. */
export function breakpoints(list: Unlock[]) {
  const out = new Map<number, Unlock[]>();
  for (const u of list) out.set(u.needs, [...(out.get(u.needs) ?? []), u]);
  return [...out].sort((a, b) => b[0] - a[0]).map(([level, gains]) => ({ level, gains, total: list.filter((u) => u.needs <= level).length }));
}
