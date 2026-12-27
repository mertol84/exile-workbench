// The weapon sets on the passive tree. A passive counts for every set, or for one of them. These are the rules of the game as Path of
// Building applies them (PassiveSpec.lua: CanPathThroughAllocMode, GetAllocationPath, CountAllocNodes), on the site's own tree.
import type { Build, Tree } from './tree.ts';

export type WeaponSet = 1 | 2 | 3;
/** Where the next passive goes: 0 is every set. */
export type Mode = 0 | WeaponSet;
export const ROMAN = { 1: 'I', 2: 'II', 3: 'III' } as const;
const EVERY = [1, 2, 3] as const;
/** Manifold Master gives a third weapon set, and turns 6 passive points into weapon set points. */
const THIRD_SET = 50042;
export const setsOf = (p: Build): WeaponSet[] => (p.nodes.has(THIRD_SET) ? [1, 2, 3] : [1, 2]);
/** Weapon set points: 24 from the campaign. Each can be spent once in each set, or once for all of them. */
export const setPoints = (p: Build) => (p.nodes.has(THIRD_SET) ? 30 : 24);
/** Passives that can only be taken for one weapon set: the Weapon Masteries, one for each set. From Path of Building's tree, see TREE_FACTS in calc/build/spec.ts. */
export const ONE_SET_ONLY: ReadonlySet<number> = new Set([8478, 13437, 18262, 18378, 32805, 46444, 49122]);
/** A notable that holds a jewel, which counts for every set as a jewel socket does. */
const HOLDS_JEWEL = 17788;

/** `nodes` are all passives taken. `only` names those of a single weapon set; the others count for all. */
export interface Plan extends Build { only: Map<number, WeaponSet> }

const minus = (a: Iterable<number>, b: { has(id: number): boolean }) => new Set([...a].filter((id) => !b.has(id)));
/** The passives in use while a weapon set is held, or with 0 those that count for every set. */
export const inUse = (p: Plan, set: Mode): Build => ({ cls: p.cls, asc: p.asc, attrs: p.attrs, nodes: new Set([...p.nodes].filter((id) => { const o = p.only.get(id); return !o || o === set; })) });
export const onlyIn = (p: Plan, set: WeaponSet) => [...p.nodes].filter((id) => p.only.get(id) === set);

/** Puts the parts together and drops what no longer joins onto the start. A set's own passives may lean on shared ones, never the other way round. */
function join(tree: Tree, b: Build, both: Set<number>, sets: Record<WeaponSet, Set<number>>): Plan {
  const shared = tree.prune({ ...b, nodes: both }), only = new Map<number, WeaponSet>(), nodes = new Set(shared.nodes);
  for (const set of setsOf(shared)) for (const id of tree.prune({ ...b, nodes: new Set([...shared.nodes, ...sets[set]]) }).nodes)
    if (!nodes.has(id)) { nodes.add(id); only.set(id, set); }
  return { cls: b.cls, asc: b.asc, nodes, only, attrs: new Map([...b.attrs].filter(([id]) => nodes.has(id))) };
}
const parts = (p: Plan) => ({ both: inUse(p, 0).nodes, sets: { 1: new Set(onlyIn(p, 1)), 2: new Set(onlyIn(p, 2)), 3: new Set(onlyIn(p, 3)) } });
export const prune = (tree: Tree, p: Plan) => { const { both, sets } = parts(p); return join(tree, p, both, sets); };

/** From what is stored: `b` holds the shared passives with those of set I, so tools that know nothing of weapon sets still read a whole build. */
export function fromSaved(tree: Tree, b: Build, first: number[] = [], second: number[] = [], third: number[] = []): Plan {
  const one = new Set(first), two = minus(second, b.nodes), three = minus(minus(third, b.nodes), two), both = minus(b.nodes, one);
  // A passive that only hangs on by set I's own passives belongs to set I.
  const loose = minus(tree.prune(b).nodes, tree.prune({ ...b, nodes: both }).nodes);
  return join(tree, b, minus(both, loose), { 1: loose, 2: two, 3: three });
}
export const toSaved = (p: Plan) => ({ build: inUse(p, 1), first: onlyIn(p, 1), second: onlyIn(p, 2), third: onlyIn(p, 3) });

/** Passives that count for every set wherever they are taken. */
const alwaysBoth = (tree: Tree, id: number) => ['keystone', 'jewel'].includes(tree.node(id).k) || id === HOLDS_JEWEL;
/** What a route for this set may not pass through: another set's passives, and keystones and sockets that are not taken yet. */
const shutFor = (tree: Tree, p: Plan, mode: Mode) => (mode ? (id: number) => { const o = p.only.get(id); return (!!o && o !== mode) || (!p.nodes.has(id) && alwaysBoth(tree, id)); } : (id: number) => ONE_SET_ONLY.has(id));

/** Why a passive cannot be taken in this mode, when the mode is the reason. */
export function blocked(tree: Tree, id: number, mode: Mode): 'all' | 'one' | null {
  return mode && alwaysBoth(tree, id) ? 'all' : !mode && ONE_SET_ONLY.has(id) ? 'one' : null;
}
export const route = (tree: Tree, id: number, p: Plan, mode: Mode) => tree.path(id, inUse(p, mode), shutFor(tree, p, mode));
export const costs = (tree: Tree, p: Plan, mode: Mode) => tree.costs(inUse(p, mode), shutFor(tree, p, mode));

/** Takes a passive and the route to it, or gives the same plan back when it cannot be reached. */
export function take(tree: Tree, id: number, p: Plan, mode: Mode): Plan {
  const path = route(tree, id, p, mode);
  if (!path?.length) return p;
  const { both, sets } = parts(p);
  for (const n of path) {
    const { a, o } = tree.node(n), into = mode && (!a || ONE_SET_ONLY.has(n)) ? sets[mode] : both;
    // Some passives are a choice of one. Weapon Masteries are too, but separately for each set.
    if (ONE_SET_ONLY.has(n)) { for (const other of [...into]) if (ONE_SET_ONLY.has(other)) into.delete(other); }
    else if (o !== undefined) for (const list of [both, ...EVERY.map((s) => sets[s])]) for (const other of [...list]) if (tree.node(other).o === o) list.delete(other);
    // A passive taken for every set leaves the set it was in.
    if (into === both) for (const s of EVERY) sets[s].delete(n);
    into.add(n);
  }
  return join(tree, p, both, sets);
}
export function drop(tree: Tree, id: number, p: Plan): Plan {
  const nodes = new Set(p.nodes);
  nodes.delete(id);
  return prune(tree, { ...p, nodes });
}
/** Points spent. A weapon set point pays for one passive in each set, so only the fuller set adds to the total. */
export function spent(tree: Tree, p: Plan) {
  const of = (ids: Iterable<number>) => tree.points({ ...p, nodes: new Set(ids) }), all = of(inUse(p, 0).nodes);
  const sets = Object.fromEntries(EVERY.map((s) => [s, of(onlyIn(p, s)).passive])) as Record<WeaponSet, number>;
  return { passive: all.passive + Math.max(...Object.values(sets)), ascendancy: all.ascendancy, sets };
}
