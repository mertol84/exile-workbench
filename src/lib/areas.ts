/** A campaign area. l is its level, b how many bosses it has and c the areas it connects to. */
export interface Area { id: string; n: string; a: number; l: number; t?: 1; w?: 1; b?: number; c: string[] }
/** An endgame map or boss area. p marks a pinnacle boss and t a tower. */
export interface MapArea { n: string; l: number; b?: number; p?: 1; t?: 1 }
export interface AreaFile { campaign: Area[]; maps: MapArea[] }

/** How many levels away an area has to be before it is marked. */
export const FAR = 5;
const natural = new Intl.Collator('en', { numeric: true }).compare;

/** The acts with their areas: town first, then by level, which follows the story better than the ids do.
 *  Leaves out test areas and joins the copies of an area the game keeps for different points in the story. */
export function acts(list: Area[]) {
  const seen = new Map<string, Area>();
  for (const x of list) {
    if (!x.n.trim() || /DNT|UNUSED|^\[/.test(x.n)) continue;
    const key = `${x.a} ${x.n}`, was = seen.get(key), bosses = Math.max(was?.b ?? 0, x.b ?? 0);
    if (!was) seen.set(key, x);
    else seen.set(key, { ...was, l: Math.min(was.l, x.l), ...((was.w || x.w) && { w: 1 as const }), ...(bosses && { b: bosses }), c: [...new Set([...was.c, ...x.c])] });
  }
  const areas = [...seen.values()].sort((x, y) => x.a - y.a || (y.t ?? 0) - (x.t ?? 0) || x.l - y.l || natural(x.id, y.id));
  return [...new Set(areas.map((x) => x.a))].map((act) => ({ act, areas: areas.filter((x) => x.a === act) }));
}
/** Whether an area is far from the player's level. Null when it is close, a town, or no level is given. */
export function standing(area: Area, mine: number): 'above' | 'below' | null {
  if (!mine || area.t || Math.abs(area.l - mine) < FAR) return null;
  return area.l > mine ? 'above' : 'below';
}
/** The areas closest to the player's level, in story order. */
export function nearest(list: Area[], mine: number) {
  const open = list.filter((x) => !x.t), gap = Math.min(...open.map((x) => Math.abs(x.l - mine)));
  return open.filter((x) => Math.abs(x.l - mine) === gap);
}
