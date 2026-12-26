import type { Build, Tree } from './tree.ts';
/** Differences between two builds: important passives and added-up stats. */
export function compareBuilds(tree: Tree, a: Build, b: Build) {
  const big = (x: Build) => [...x.nodes].filter((id) => ['keystone', 'notable'].includes(tree.node(id).k));
  const only = (x: Build, y: Build) => big(x).filter((id) => !y.nodes.has(id)).map((id) => ({ id, k: tree.node(id).k, ...tree.info(id, x) })).sort((p, q) => p.k.localeCompare(q.k) || p.n.localeCompare(q.n));
  const sa = tree.tally(a).sums, sb = tree.tally(b).sums;
  const stats = [...new Set([...sa.keys(), ...sb.keys()])].map((key) => ({ key, a: sa.get(key) ?? 0, b: sb.get(key) ?? 0 })).filter((s) => Math.abs(s.a - s.b) > 1e-9)
    .sort((p, q) => Math.abs(q.a - q.b) / Math.max(q.a, q.b) - Math.abs(p.a - p.b) / Math.max(p.a, p.b) || Math.abs(q.a - q.b) - Math.abs(p.a - p.b));
  return { shared: [...a.nodes].filter((id) => b.nodes.has(id)).length, onlyA: only(a, b), onlyB: only(b, a), stats };
}
