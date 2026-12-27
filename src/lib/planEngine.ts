// The page's side of the planner's calculation: one worker, started when it is first asked for.
import type { PlanAsk, PlanItem, PlanResult } from './planStats.ts';

let worker: Worker | undefined, next = 0;
const waiting = new Map<number, { done(v: any): void; fail(e: Error): void }>();
function start() {
  if (worker) return worker;
  worker = new Worker(new URL('./calc/planWorker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => { const w = waiting.get(data.id); waiting.delete(data.id); if ('error' in data) w?.fail(new Error(data.error)); else w?.done(data.ok); };
  worker.onerror = () => { for (const w of waiting.values()) w.fail(new Error('The calculation did not start in this browser.')); waiting.clear(); };
  return worker;
}
const ask = <T>(message: object) => new Promise<T>((done, fail) => { const id = ++next; waiting.set(id, { done, fail }); start().postMessage({ id, ...message }); });
/** The numbers of a plan, or null when a newer plan was asked for in the meantime. */
export const calcPlan = (plan: PlanAsk) => ask<PlanResult | null>({ op: 'plan', plan });
export const readPlanItem = (text: string) => ask<PlanItem>({ op: 'item', text });
