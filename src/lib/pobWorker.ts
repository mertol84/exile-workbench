// Runs Path of Building in the background, so the page stays usable while it starts (several seconds) and calculates.
import { boot, list, planText, quote, table, unpack, type LuaModule, type PobMode, type PobPlan } from './pobBoot.ts';
import { decodeCode } from './pob.ts';

type Ask = { id: number } & ({ op: 'load'; code: string } | { op: 'calc'; skill: string; level: number | null; supports: string[] | null; choices: Record<string, number>; held: string[] | null; show: string | null } | { op: 'fits'; names: string[] } | { op: 'rank'; names: string[] }
  | { op: 'setConfig'; plan: PobPlan } | { op: 'config' } | { op: 'calcs'; minion: boolean; mode: PobMode | null } | { op: 'breakdown'; cell: number } | { op: 'tip'; tip: number } | { op: 'optionTip'; name: string; choice: number | null });
const BASE = import.meta.env.BASE_URL.replace(/\/$/, ''), at = (path: string) => new URL(BASE + path, self.location.origin).href;
const say = (text: string) => postMessage({ progress: text });

const engine = (async () => {
  say('Downloading Path of Building…');
  const [made, res] = await Promise.all([import(/* @vite-ignore */ at('/pob/lua.mjs')), fetch(at('/pob/pob.pack.gz'))]);
  if (!res.ok) throw new Error('Path of Building did not download. Check your connection and reload the page.');
  let bytes = new Uint8Array(await res.arrayBuffer());
  // Some servers unpack .gz files on the way, so the first two bytes decide.
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  say('Starting Path of Building…');
  const lua: LuaModule = await made.default({ print: () => {}, printErr: () => {}, locateFile: (f: string) => at(`/pob/${f}`) });
  return boot(lua, unpack(bytes));
})();
engine.then(() => postMessage({ ready: true }), (e) => postMessage({ failed: String(e?.message ?? e) }));

// Questions that only read what was last worked out. They are answered between the steps of a long ranking, and do not stop it.
const READS = new Set(['config', 'calcs', 'breakdown', 'fits', 'tip', 'optionTip']), reads: Ask[] = [];
let newest = 0, waiting = 0, line: Promise<unknown> = engine.catch(() => {});

async function answer(ask: Ask) {
  try {
    const run = await engine, json = (code: string) => JSON.parse(run(code));
    if (ask.op === 'load') postMessage({ id: ask.id, ok: json(`return siteLoad(${quote(ask.code ? await decodeCode(ask.code) : '')})`) });
    else if (ask.op === 'calc') postMessage({ id: ask.id, ok: json(`return siteCalc(${quote(ask.skill)}, ${ask.level ?? 'nil'}, ${ask.supports ? list(ask.supports) : 'nil'}, ${table(ask.choices)}, ${ask.held ? list(ask.held) : 'nil'}, ${ask.show ? quote(ask.show) : 'nil'})`) });
    else if (ask.op === 'fits') postMessage({ id: ask.id, ok: json(`return siteFits(${list(ask.names)})`).fits });
    else if (ask.op === 'setConfig') { run(`return siteSetConfig(${quote(planText(ask.plan))})`); postMessage({ id: ask.id, ok: null }); }
    else if (ask.op === 'config') postMessage({ id: ask.id, ok: json('return siteConfig()') });
    else if (ask.op === 'calcs') postMessage({ id: ask.id, ok: json(`return siteCalcs(${ask.minion}, ${ask.mode ? quote(ask.mode) : 'nil'})`) });
    else if (ask.op === 'tip') postMessage({ id: ask.id, ok: json(`return siteTip(${Number(ask.tip)})`) });
    else if (ask.op === 'optionTip') postMessage({ id: ask.id, ok: json(`return siteOptionTip(${quote(ask.name)}, ${ask.choice === null ? 'nil' : Number(ask.choice) + 1})`) });
    else if (ask.op === 'breakdown') postMessage({ id: ask.id, ok: json(`return siteBreakdown(${Number(ask.cell)})`) });
    else {
      // Ranking tries every support in turn. It goes in small batches and stops as soon as the build or the skill changes.
      for (let i = 0; i < ask.names.length && newest === ask.id; i += 12) {
        postMessage({ id: ask.id, part: json(`return siteRank(${list(ask.names.slice(i, i + 12))})`) });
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
