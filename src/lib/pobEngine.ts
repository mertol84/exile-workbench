// The page's side of the Path of Building worker: one worker for the page, started the first time it is asked for.
import { useEffect, useState } from 'preact/hooks';
import type { PobBreakdown, PobCalcs, PobConfig, PobHands, PobMode, PobPlan, PobRank, PobResult, PobState, PobTip } from './pobTypes.ts';

type Waiting = { done: (v: any) => void; fail: (e: Error) => void; part?: (v: any) => void };
let worker: Worker | undefined, next = 0, status: { state: 'starting' | 'ready' | 'failed'; text: string } = { state: 'starting', text: 'Starting Path of Building…' };
const waiting = new Map<number, Waiting>(), watchers = new Set<() => void>();
const tell = (s: typeof status) => { status = s; watchers.forEach((w) => w()); };

function start() {
  if (worker) return worker;
  worker = new Worker(new URL('./calc/calcWorker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    if (data.progress) tell({ state: 'starting', text: data.progress });
    else if (data.ready) tell({ state: 'ready', text: '' });
    else if (data.failed) tell({ state: 'failed', text: data.failed });
    else {
      const w = waiting.get(data.id);
      if (!w) return;
      if ('part' in data) return w.part?.(data.part);
      waiting.delete(data.id);
      if ('error' in data) w.fail(new Error(data.error)); else w.done(data.ok);
    }
  };
  worker.onerror = () => tell({ state: 'failed', text: 'Path of Building did not start in this browser.' });
  return worker;
}
function ask<T>(message: object, part?: (v: any) => void) {
  const id = ++next;
  return new Promise<T>((done, fail) => { waiting.set(id, { done, fail, part }); start().postMessage({ id, ...message }); });
}
/** Loads a Path of Building code or the XML of a build file, or an empty character when there is neither. */
export const loadBuild = (code: string) => ask<PobState>({ op: 'load', code });
/** Makes the skill the main skill and works it out. `supports` null keeps the ones in the build. */
export const calcSkill = (skill: string, level: number | null, supports: string[] | null, choices: Record<string, number> = {}, held: string[] | null = null, show: string | null = null) => ask<PobResult>({ op: 'calc', skill, level, supports, choices, held, show });
/** The numbers of a character without skills. */
export const readSidebar = () => ask<PobResult>({ op: 'sidebar' });
/** Takes a weapon set in hand for the next calculation, or with null only tells which one is. */
export const weaponSet = (set: number | null = null) => ask<PobHands>({ op: 'weaponSet', set });
/** Which of these supports Path of Building lets support the skill that was last worked out, or a skill in the same trigger gem. */
export const fitSupports = (names: string[]) => ask<string[]>({ op: 'fits', names });
/** Puts the config sets as the plan says, starting from the ones in the code. */
export const setConfig = (plan: PobPlan) => ask<null>({ op: 'setConfig', plan });
/** The Configuration options Path of Building shows for the skill that was last worked out. */
export const readConfig = () => ask<PobConfig>({ op: 'config' });
/** The Calcs tab for the skill that was last worked out. */
export const readCalcs = (minion: boolean, mode: PobMode | null = null) => ask<PobCalcs>({ op: 'calcs', minion, mode });
/** How one value of the Calcs tab came about. The cell ids are those of the last readCalcs. */
export const readBreakdown = (cell: number) => ask<PobBreakdown>({ op: 'breakdown', cell });
/** What each support would add to the skill as it was last worked out. Results arrive in batches. */
export const rankSupports = (names: string[], part: (r: PobRank) => void) => ask<null>({ op: 'rank', names }, part);
/** The hover card of a cell in the breakdown that was last read. */
export const readTip = (tip: number) => ask<PobTip>({ op: 'tip', tip });
/** The hover card of a Configuration option, or of one choice of a list, counted from 0. */
export const readOptionTip = (name: string, choice: number | null = null) => ask<PobTip>({ op: 'optionTip', name, choice });

/** Starts the engine and follows whether it is ready. */
export function usePobStatus() {
  const [, bump] = useState(0);
  useEffect(() => { const w = () => bump((n) => n + 1); watchers.add(w); start(); return () => { watchers.delete(w); }; }, []);
  return status;
}
