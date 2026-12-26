import type { Build, Tree } from './tree.ts';
export interface AscNode { id: number; n: string; s: string[]; /** Points to reach it from the start. Null when that cannot be worked out. */ cost: number | null; /** The passive this is a choice of. */ of?: string; /** What must be taken first, when it is locked. */ needs?: string[] }
export interface Ascendancy { id: string; name: string; cls: string; nodes: AscNode[] }

/** Every ascendancy with its notables and the choices they offer, cheapest first. */
export function ascendancies(tree: Tree): Ascendancy[] {
  return tree.data.classes.flatMap((c) => c.ascendancies.map((a) => {
    const b: Build = { cls: c.index, asc: a.id, nodes: new Set(), attrs: new Map() }, own = tree.asc(b);
    const nodes = Object.keys(tree.data.nodes).map(Number).filter((id) => { const n = tree.node(id); return n.a === own && (n.k === 'notable' || n.k === 'keystone' || n.o !== undefined) && tree.visible(id, b); }).map((id) => {
      const i = tree.info(id, b), of = tree.node(id).o, path = tree.path(id, b), seen = new Set<string>();
      // The export repeats granted skills with different capitals.
      const s = i.s.filter((l) => { const k = l.toLowerCase(); return !seen.has(k) && !!seen.add(k); });
      const locks = tree.node(id).u?.n.map((x) => tree.node(x)?.n ?? tree.data.overrides[x]?.n ?? 'an earlier choice');
      return { id, n: i.n, s, ...(locks?.length && { needs: locks }), cost: path && tree.points({ ...b, nodes: new Set(path) }).ascendancy, ...(of !== undefined && { of: tree.info(of, b).n }) };
    });
    return { id: a.id, name: a.name, cls: c.name, nodes: nodes.sort((x, y) => (x.cost ?? 99) - (y.cost ?? 99) || Number(!!x.of) - Number(!!y.of) || x.n.localeCompare(y.n)) };
  }));
}
