// Puts the connected character into the calculation, with the configuration changes kept in this browser. Used by the gem finder and the character sheet.
import { useEffect, useRef, useState } from 'preact/hooks';
import type { PobPlan, PobState } from './pobTypes';
import { isEmpty, planOf, type KeptConfig } from './configPlan';
import { loadBuild, setConfig, usePobStatus } from './pobEngine';
import { save, useSaved } from './store';

export function usePobBuild(/** Loaded when there is no code; undefined while it is not known yet. */ instead: string | undefined = '') {
  const code = useSaved<string>('pob'), pob = usePobStatus();
  /** n goes up whenever the numbers have to be worked out again. */
  const [engine, setEngine] = useState<{ n: number; state: PobState | null; error?: string }>({ n: 0, state: null });
  // Configuration changes belong to one Path of Building code, so they are dropped when another character is connected.
  const kept = useSaved<KeptConfig>('pobConfig'), keptNow = useRef(kept);
  keptNow.current = kept;
  const mark = (text: string) => `${text.length}:${text.slice(0, 24)}`, own = typeof code === 'string' ? code : '', text = own || instead;
  // The build goes in once the calculation has started, and again when another character is connected.
  useEffect(() => {
    if (pob.state !== 'ready' || code === undefined || text === undefined) return;
    let live = true;
    loadBuild(text).then(async (state) => {
      const kept = planOf(keptNow.current, mark(own), state.set);
      if (!isEmpty(kept)) await setConfig(kept).catch(() => {});
      if (live) setEngine((l) => ({ n: l.n + 1, state }));
    }, (e) => live && loadBuild('').then((state) => live && setEngine((l) => ({ n: l.n + 1, state, error: e.message }))));
    return () => { live = false; };
  }, [pob.state, code, text]);
  const of = mark(own), plan = planOf(kept, of, engine.state?.set ?? 1);
  const setPlan = (next: PobPlan) => {
    save('pobConfig', isEmpty(next) ? null : { of, ...next });
    setConfig(next).then(() => setEngine((l) => ({ ...l, n: l.n + 1 })), () => {});
  };
  return { code, pob, engine, plan, setPlan };
}
