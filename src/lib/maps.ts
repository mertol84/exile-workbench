import type { MapArea } from './areas.ts';
/** One character's ticked maps, by name. */
export interface MapLog { name: string; done: Record<string, true> }
export const blank = (name: string): MapLog => ({ name, done: {} });

/** Every map in one group each: pinnacle bosses, other areas above the usual map level, towers and the rest. */
export function mapGroups(maps: MapArea[]) {
  const usual = Math.min(...maps.map((m) => m.l));
  const kind = (m: MapArea) => (m.p ? 'pinnacle' : m.l > usual ? 'high' : m.t ? 'tower' : 'map');
  return ([['pinnacle', 'Pinnacle bosses'], ['high', 'Other high level areas'], ['tower', 'Towers'], ['map', 'Maps']] as const)
    .map(([id, name]) => ({ id, name, maps: maps.filter((m) => kind(m) === id) })).filter((g) => g.maps.length);
}
export const countDone = (maps: MapArea[], done: MapLog['done']) => maps.filter((m) => done[m.n]).length;
/** The maps to list for a search and, when asked, only those still to do. */
export function shownMaps(maps: MapArea[], done: MapLog['done'], search: string, left: boolean) {
  const text = search.trim().toLowerCase();
  return maps.filter((m) => m.n.toLowerCase().includes(text) && !(left && done[m.n]));
}
export function toggleMap(done: MapLog['done'], n: string): MapLog['done'] {
  const { [n]: was, ...rest } = done;
  return was ? rest : { ...done, [n]: true };
}
