import type { Build, Tree } from './tree.ts';
/** points: how many points are free after the step. Below zero, that many extra are needed first. */
export interface Phase { do: 'refund' | 'take'; ids: number[]; points: number }

/**
 * An order for turning one build's passives into another's, for the same class, never leaving a passive cut off.
 * Refunds come first. When every passive left to refund still holds up one worth keeping, the shortest
 * new route to a kept passive is taken, which lets the old route go. Ascendancy passives are left out.
 */
export function respec(tree: Tree, a: Build, b: Build, spare = 0) {
  const main = (x: Build) => new Set([...x.nodes].filter((id) => !tree.node(id).a));
  const now = main(a), goal = main(b), starts = tree.roots(a).filter((id) => !tree.node(id).a);
  const refunds = [...now].filter((id) => !goal.has(id)).length, takes = [...goal].filter((id) => !now.has(id)).length;
  const phases: Phase[] = [];
  let points = spare, lowest = spare;
  const cost = (id: number) => (tree.node(id).f ? 0 : 1);
  const log = (kind: Phase['do'], id: number) => {
    points += kind === 'refund' ? cost(id) : -cost(id); lowest = Math.min(lowest, points);
    const last = phases.at(-1);
    if (last?.do === kind) { last.ids.push(id); last.points = points; } else phases.push({ do: kind, ids: [id], points });
  };
  /** Everything in the set joined to the class start, with the step before each. */
  const joined = (set: Set<number>, without?: number) => {
    const from = new Map<number, number | undefined>(starts.map((id) => [id, undefined])), queue = [...starts];
    for (let i = 0; i < queue.length; i++) for (const to of tree.links.get(queue[i]) ?? []) if (to !== without && set.has(to) && !from.has(to)) { from.set(to, queue[i]); queue.push(to); }
    return from;
  };
  const refundAll = () => {
    for (let again = true; again;) {
      again = false;
      // Furthest out first, so each branch comes off from its tip.
      for (const id of [...joined(now).keys()].reverse()) {
        if (!now.has(id) || goal.has(id) || joined(now, id).size !== starts.length + now.size - 1) continue;
        now.delete(id); log('refund', id); again = true;
      }
    }
  };
  refundAll();
  while ([...goal].some((id) => !now.has(id))) {
    const inGoal = new Set([...now].filter((id) => goal.has(id))), settled = joined(inGoal), route = joined(goal);
    const missing = (id: number) => { const out: number[] = []; for (let at: number | undefined = id; at !== undefined && !starts.includes(at); at = route.get(at)) if (!now.has(at)) out.unshift(at); return out; };
    // Kept passives that only an old route holds up come first, then the rest of the new build.
    const held = [...inGoal].filter((id) => !settled.has(id)).map(missing).filter((p) => p.length).sort((x, y) => x.length - y.length)[0];
    const next = held ?? [...route.keys()].filter((id) => goal.has(id) && !now.has(id));
    if (!next.length) break; // the target holds passives that nothing connects
    for (const id of next) { now.add(id); log('take', id); }
    refundAll();
  }
  const attributes = [...goal].filter((id) => a.nodes.has(id) && a.attrs.get(id) !== b.attrs.get(id) && b.attrs.has(id));
  return { phases, refunds, takes, short: Math.max(0, -lowest), attributes, end: now };
}
