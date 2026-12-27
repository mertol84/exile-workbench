// Starts Path of Building's own calculation engine, compiled to WebAssembly. Shared by the page's worker and the script that makes the pack.
export interface LuaModule { FS: { mkdirTree(path: string): void; writeFile(path: string, data: Uint8Array): void }; ccall(name: string, returns: string, types: string[], args: unknown[]): unknown }
export interface PackFile { path: string; data: Uint8Array }

/** A pack is: 4 bytes with the length of a JSON index, the index ({ path: [offset, length] }), then the files end to end. */
export function unpack(bytes: Uint8Array): PackFile[] {
  const n = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0, true);
  const index: Record<string, [number, number]> = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + n))), base = 4 + n;
  return Object.entries(index).map(([path, [at, len]]) => ({ path, data: bytes.subarray(base + at, base + at + len) }));
}
/** Writes the files into Lua's file system and boots PoB without a window. Returns a function that runs Lua and gives back its answer as text. */
export function boot(lua: LuaModule, files: PackFile[]) {
  for (const f of files) { lua.FS.mkdirTree(f.path.slice(0, f.path.lastIndexOf('/')) || '/'); lua.FS.writeFile(f.path, f.data); }
  const run = (code: string) => { const r = lua.ccall('pob_run', 'string', ['string'], [code]) as string; if (r.startsWith('\x01')) throw new Error(r.slice(1)); return r; };
  if (!lua.ccall('pob_start', 'number', [], [])) throw new Error('Lua did not start');
  run('return dofile("/boot.lua")'); run('return dofile("/site.lua")');
  return run;
}
/** A Lua string literal that survives any text, including quotes and line breaks. */
export const quote = (s: string) => `"${[...new TextEncoder().encode(s)].map((b) => (b >= 32 && b < 127 && b !== 34 && b !== 92 ? String.fromCharCode(b) : `\\${String(b).padStart(3, '0')}`)).join('')}"`;
/** A Lua list of strings. */
export const list = (names: string[]) => `{ ${names.map(quote).join(', ')} }`;

/** One row of PoB's sidebar. Rows with the same key are the same stat in two calculations. */
export interface PobRow { gap?: true; label?: string; text?: string; v?: number; key?: string; /** A lower number is the better one. */ lower?: true; /** Label colour, as six hex digits. */ color?: string; warn?: true; /** A heading over the rows that follow: Minion, Player. */ head?: string }
/** One choice under the main skill in PoB's sidebar: a list, or a number such as stages. */
export interface PobPick { id: string; label: string; options?: string[]; number?: true; value?: number }
export interface PobResult { rows: PobRow[]; warnings: string[]; skill?: string; /** Supports that really apply to the skill. */ used: string[]; level?: number; picks: PobPick[]; minion?: true;
  /** The skill is a trigger gem such as Cast on Critical. `holds` are the skills socketed in it and `shown` the one the rows are for. */ meta?: true; holds?: string[]; shown?: string; /** The trigger gem this skill sits in. */ trigger?: string }
export interface PobState { sets: PobSet[]; set: number; groups: { i: number; main?: true; gems: { n: string; l: number; q: number; s?: true }[] }[]; level: number; class?: string; ascendancy?: string }
export type PobValue = boolean | number | string;
/** One option of PoB's Configuration tab. */
export interface PobOption { var: string; type: 'check' | 'count' | 'integer' | 'countAllowZero' | 'float' | 'list'; label: string; value?: PobValue; /** What PoB uses while the field is empty. */ placeholder?: number | string; tip?: string; options?: { val: PobValue; label: string }[] }
export interface PobSet { id: number; title: string }
/** One config set as changed on this site. A set that is not in the code is a copy of one that is, or starts from PoB's defaults. In `set`, null puts an option back to PoB's default. */
export interface PobSetEdit { id: number; title?: string; copyOf?: number; blank?: true; set: Record<string, PobValue | null>; custom?: string }
/** Everything that differs from the config sets in the code. `gone` are deleted sets. */
export interface PobPlan { active?: number; sets: PobSetEdit[]; gone?: number[] }
export interface PobConfig { sets: PobSet[]; /** The set in use. */ set: number; sections: { label: string; options: PobOption[] }[]; custom: string }
/** PoB's Calcs tab. A cell with an id has a breakdown behind it. */
export type PobMode = 'UNBUFFED' | 'BUFFED' | 'COMBAT' | 'EFFECTIVE';
export interface PobCalcs { mode: PobMode; sections: { subs: { label: string; extra?: string; rows: { label?: string; color?: string; cells: { text: string; id?: number }[] }[] }[] }[]; minion?: true; showMinion?: true }
export interface PobGraph { label: string; /** The x axis is logarithmic. */ log?: true; /** The highest y the game allows. */ cap: number; points: { x: number; y: number; text: string }[]; marks: { x?: number; label: string }[] }
export type PobPart = { lines: string[] } | { /** In units; ten are a metre. */ radius: number } | { graph: PobGraph }
  | { label?: string; footer?: string; cols: { label: string; right?: true }[]; rows: string[][]; /** For each cell the number to ask its hover card with, or 0. */ tips?: number[][] };
/** A hover card. The text keeps PoB's colour codes. For a passive, `map` is the tree around it, from -1 to 1 each way. */
export interface PobTip { lines: { text?: string; big?: true; gap?: true }[]; map?: { nodes: { x: number; y: number; big?: true; on?: true; here?: true }[]; links: [number, number, number, number, number][] } }
export interface PobBreakdown { parts: PobPart[] }
/** A plan as the bridge reads it: JSON, with false for "back to the default" because Lua tables cannot hold null. */
export const planText = (plan: PobPlan) => JSON.stringify(plan, (_, v) => (v === null ? false : v));
/** A Lua table of named values. null becomes false, which the bridge reads as "back to the default". */
export const table = (values: Record<string, PobValue | null>) => `{ ${Object.entries(values).map(([k, v]) => `[${quote(k)}] = ${typeof v === 'string' ? quote(v) : v === null ? 'false' : String(v)}`).join(', ')} }`;
export interface PobRank { base: { dps: number; cost: number }; list: { n: string; dps: number; cost: number; /** Path of Building does not know this support. */ missing?: boolean }[] }
