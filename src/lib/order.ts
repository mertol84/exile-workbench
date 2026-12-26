import type { Build, Tree } from './tree.ts';
export interface Step { target: number; path: number[]; total: number }
/** An order for taking a build's passives: always the closest notable, keystone or jewel socket next, then what is left. */
export function takeOrder(tree: Tree, b: Build): { steps: Step[]; rest: number[]; ascendancy: number[] } {
  const goal = new Set([...b.nodes].filter((id) => !tree.node(id).a)), have = new Set<number>(), steps: Step[] = [];
  const starts = tree.roots(b).filter((id) => !tree.node(id).a);
  const big = (id: number) => ['notable', 'keystone', 'jewel'].includes(tree.node(id).k);
  for (;;) {
    const from = new Map<number, number>(), seen = new Set([...starts, ...have]);
    let edge = [...seen], hit: number | undefined;
    while (edge.length && hit === undefined) {
      const next: number[] = [];
      for (const id of edge) for (const to of tree.links.get(id) ?? []) if (goal.has(to) && !seen.has(to)) { seen.add(to); from.set(to, id); next.push(to); }
      hit = next.filter(big).sort((x, y) => x - y)[0];
      edge = next;
    }
    if (hit === undefined) break;
    const path: number[] = [];
    for (let at: number | undefined = hit; at !== undefined && from.has(at); at = from.get(at)) path.unshift(at);
    for (const id of path) have.add(id);
    steps.push({ target: hit, path, total: have.size });
  }
  return { steps, rest: [...goal].filter((id) => !have.has(id)), ascendancy: [...b.nodes].filter((id) => tree.node(id).a) };
}

/** Twelve campaign rewards of two points each. */
export const CAMPAIGN_POINTS = 24, MAX_POINTS = 99 + CAMPAIGN_POINTS;
export const earnedPoints = (level: number, campaign: number) => Math.min(100, Math.max(1, level)) - 1 + Math.min(CAMPAIGN_POINTS, Math.max(0, campaign));

/** Adds chosen passives after a build, in the order they were chosen. Any already in it, or out of reach, are skipped. */
export function extend(tree: Tree, b: Build, targets: number[]): { steps: Step[]; build: Build } {
  const steps: Step[] = [];
  let build = b;
  for (const target of targets) {
    const path = tree.node(target) && tree.path(target, build);
    if (!path?.length) continue;
    build = tree.add(target, build);
    steps.push({ target, path, total: tree.points(build).passive });
  }
  return { steps, build };
}

const key = (line: string) => line.replace(/\d+(?:\.\d+)?/g, '#');
/** Notables and keystones within reach. Those adding to a stat the build already has come first, then the cheapest. */
export function nextPassives(tree: Tree, b: Build, max: number): { id: number; cost: number; shared: number }[] {
  const from = tree.reach(b), { sums, counts } = tree.tally(b), has = new Set([...sums.keys(), ...[...counts.keys()].map(key)]);
  const out: { id: number; cost: number; shared: number }[] = [];
  for (const id of from.keys()) {
    const n = tree.node(id);
    if (n.a || (n.k !== 'notable' && n.k !== 'keystone')) continue;
    let cost = 0;
    for (let at: number | undefined = id; at !== undefined; at = from.get(at)) cost++;
    if (cost <= max) out.push({ id, cost, shared: tree.info(id, b).s.filter((l) => has.has(key(l))).length });
  }
  return out.sort((x, y) => Number(y.shared > 0) - Number(x.shared > 0) || x.cost - y.cost || y.shared - x.shared || x.id - y.id);
}
