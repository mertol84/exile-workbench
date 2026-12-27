// Runs the planner's calculation in the background. Asked for a newer plan, it skips the ones still waiting.
import type { PlanAsk } from '../planStats.ts';
import type { TreeData } from '../tree.ts';
import { PassiveTree } from './build/spec.ts';
import { loadData } from './data.ts';
import { planItem, planStats } from './plan.ts';

type Ask = { id: number } & ({ op: 'plan'; plan: PlanAsk } | { op: 'item'; text: string });
const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');
const engine = (async () => {
  const read = async (path: string) => {
    const res = await fetch(new URL(BASE + path, self.location.origin).href);
    if (!res.ok) throw new Error('The calculation data did not load. Check your connection and reload the page.');
    return res.json();
  };
  const site: Promise<TreeData> = read('/data/tree.json');
  site.catch(() => {}); // loadData may fail first, and then nobody waits for this one
  await loadData((file) => read(`/data/calc/${file}`));
  return { tree: new PassiveTree(await site), site: await site };
})();
engine.catch(() => {});

let newest = 0, line: Promise<void> = Promise.resolve();
onmessage = ({ data: ask }: MessageEvent<Ask>) => {
  if (ask.op === 'plan') newest = ask.id;
  line = line.then(async () => {
    try {
      const { tree, site } = await engine;
      // Lets newer questions in before this one is judged to be the latest.
      await new Promise((r) => setTimeout(r));
      if (ask.op === 'item') postMessage({ id: ask.id, ok: planItem(ask.text) });
      else postMessage({ id: ask.id, ok: ask.id === newest ? await planStats(ask.plan, tree, site) : null });
    } catch (x) { postMessage({ id: ask.id, error: String((x as Error)?.message ?? x).split('\n')[0] }); }
  });
};
