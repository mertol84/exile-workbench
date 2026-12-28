// Runs the calculation in the background for ../pobEngine.ts.
// Path of Building's own code in Lua is not needed: site.ts answers the questions with its port in this folder.
import type { PobMode, PobPlan } from '../pobTypes.ts';
import { decodeCode } from '../pob.ts';
import { PassiveTree } from './build/spec.ts';
import { loadData } from './data.ts';
import { siteBreakdown, siteCalc, siteCalcs, siteConfig, siteFits, siteLoad, siteOptionTip, siteRank, siteSetConfig, siteSidebar, siteTip, siteWeaponSet } from './site.ts';

type Ask = { id: number } & ({ op: 'load'; code: string } | { op: 'calc'; skill: string; level: number | null; supports: string[] | null; choices: Record<string, number>; held: string[] | null; show: string | null } | { op: 'sidebar' } | { op: 'weaponSet'; set: number | null } | { op: 'fits'; names: string[] } | { op: 'rank'; names: string[] }
  | { op: 'setConfig'; plan: PobPlan } | { op: 'config' } | { op: 'calcs'; minion: boolean; mode: PobMode | null } | { op: 'breakdown'; cell: number } | { op: 'tip'; tip: number } | { op: 'optionTip'; name: string; choice: number | null });
const BASE = import.meta.env.BASE_URL.replace(/\/$/, ''), at = (path: string) => new URL(BASE + path, self.location.origin).href;
const say = (text: string) => postMessage({ progress: text });

const engine = (async () => {
  say('Downloading Path of Building…');
  const read = async (path: string) => {
    const res = await fetch(at(path));
    if (!res.ok) throw new Error('Path of Building did not download. Check your connection and reload the page.');
    return res.json();
  };
  const treeData = read('/data/tree.json');
  // loadData may fail first, which would leave this failure without anyone to catch it.
  treeData.catch(() => {});
  await loadData((file) => read(`/data/calc/${file}`));
  say('Starting Path of Building…');
  return new PassiveTree(await treeData);
})();
engine.then(() => postMessage({ ready: true }), (e) => postMessage({ failed: String(e?.message ?? e) }));

// Questions that only read what was last worked out. They are answered between the steps of a long ranking, and do not stop it.
const READS = new Set(['config', 'calcs', 'breakdown', 'fits', 'tip', 'optionTip']), reads: Ask[] = [];
let newest = 0, waiting = 0, line: Promise<unknown> = engine.catch(() => {});

async function answer(ask: Ask) {
  try {
    const tree = await engine;
    if (ask.op === 'load') postMessage({ id: ask.id, ok: siteLoad(ask.code.startsWith('<') ? ask.code : ask.code ? await decodeCode(ask.code) : '', tree) });
    else if (ask.op === 'calc') postMessage({ id: ask.id, ok: siteCalc(ask.skill, ask.level, ask.supports, ask.choices, ask.held, ask.show) });
    else if (ask.op === 'sidebar') postMessage({ id: ask.id, ok: siteSidebar() });
    else if (ask.op === 'weaponSet') postMessage({ id: ask.id, ok: siteWeaponSet(ask.set) });
    else if (ask.op === 'fits') postMessage({ id: ask.id, ok: siteFits(ask.names).fits });
    else if (ask.op === 'setConfig') { siteSetConfig(ask.plan); postMessage({ id: ask.id, ok: null }); }
    else if (ask.op === 'config') postMessage({ id: ask.id, ok: siteConfig() });
    else if (ask.op === 'calcs') postMessage({ id: ask.id, ok: siteCalcs(ask.minion, ask.mode) });
    else if (ask.op === 'tip') postMessage({ id: ask.id, ok: siteTip(Number(ask.tip)) });
    else if (ask.op === 'optionTip') postMessage({ id: ask.id, ok: siteOptionTip(ask.name, ask.choice === null ? null : Number(ask.choice) + 1) });
    else if (ask.op === 'breakdown') postMessage({ id: ask.id, ok: siteBreakdown(Number(ask.cell)) });
    else {
      // Ranking tries every support in turn. It goes in small batches and stops as soon as the build or the skill changes.
      for (let i = 0; i < ask.names.length && newest === ask.id; i += 12) {
        postMessage({ id: ask.id, part: siteRank(ask.names.slice(i, i + 12)) });
        await new Promise((r) => setTimeout(r));
        for (const r of reads.splice(0)) await answer(r);
      }
      postMessage({ id: ask.id, ok: null });
    }
  } catch (x) { postMessage({ id: ask.id, error: String((x as Error)?.message ?? x).split('\n')[0] }); }
}
onmessage = (e: MessageEvent<Ask>) => {
  const ask = e.data;
  if (READS.has(ask.op) && waiting > 0) { reads.push(ask); return; }
  if (!READS.has(ask.op)) newest = ask.id;
  waiting++;
  line = line.then(async () => { await answer(ask); while (reads.length) await answer(reads.shift()!); waiting--; });
};
