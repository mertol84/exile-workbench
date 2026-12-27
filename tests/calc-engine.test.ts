// Whole characters: the stages of a guide on the site, and one of them with other weapons, skills, settings and jewels. Each comes with
// every number and breakdown line Path of Building's own code gave for it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readAnswers } from './pob-answers.ts';
import { loadBuildFromXml } from '../src/lib/calc/build/tabs.ts';
import { PassiveTree } from '../src/lib/calc/build/spec.ts';
import { loadData } from '../src/lib/calc/data.ts';

const json = (f: string) => JSON.parse(readFileSync(new URL(`../public/data/${f}`, import.meta.url), 'utf8'));
const g10 = (v: number) => (!Number.isFinite(v) ? (Number.isNaN(v) ? 'nan' : v > 0 ? 'inf' : '-inf') : String(Number(v.toPrecision(10))));
/** Numbers, texts and flags of a table as text, down to a depth, with list positions counted from 1 as Lua counts them. */
function flat(o: any, d: number): any {
  const r: Record<string, any> = {}, arr = Array.isArray(o);
  for (const [k0, v] of Object.entries(o ?? {})) {
    const k = arr && /^\d+$/.test(k0) ? String(+k0 + 1) : k0, t = typeof v;
    if (t === 'number') r[k] = g10(v as number); else if (t === 'boolean') r[k] = String(v); else if (t === 'string') r[k] = v; else if (v && t === 'object' && d > 0) r[k] = flat(v, d - 1);
  }
  return r;
}
const num = (s: string) => (/^-?(\d|\.)/.test(s) && !Number.isNaN(Number(s)) ? Number(s) : null);
/** Lua leaves out what is false; numbers may differ in the last digits only. */
function same(a: any, b: any) {
  if (a === b || (a === undefined && b === 'false') || (b === undefined && a === 'false')) return true;
  const x = num(a ?? ''), y = num(b ?? '');
  return x !== null && y !== null && Math.abs(x - y) <= 1e-8 * Math.max(1, Math.abs(x));
}
const empty = (v: unknown) => typeof v === 'object' && v !== null && !Object.keys(v).length;
function differences(a: any, b: any, path = '', out: string[] = [], count = { n: 0 }) {
  for (const k of new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])) {
    const x = a?.[k], y = b?.[k], p = `${path}/${k}`;
    if (x && y && typeof x === 'object' && typeof y === 'object') differences(x, y, p, out, count);
    // An empty table and a missing one say the same.
    else if (!(empty(x) && !y) && !(empty(y) && !x)) { count.n++; if (typeof x === 'object' || typeof y === 'object' || !same(x, y)) out.push(`${p}: Lua ${JSON.stringify(x)}, here ${JSON.stringify(y)}`); }
  }
  return { out, count: count.n };
}

const all: { name: string; xml: string; lua: any }[] = readAnswers('characters');
await loadData(async (file) => json(`calc/${file}`));
const tree = new PassiveTree(json('tree.json'));
for (const { name, xml, lua } of all) test(`${name} has Path of Building's numbers`, () => {
  const build: any = loadBuildFromXml(xml, tree);
  for (let i = 0; build.buildFlag && i < 5; i++) build.OnFrame();
  const c = build.calcsTab;
  const { out, count } = differences(lua, { skill: c.mainEnv.player.mainSkill.activeEffect.grantedEffect.name, main: flat(c.mainOutput, 1), calcs: flat(c.calcsOutput, 1), bd: flat(c.calcsEnv.player.breakdown, 2) });
  assert.ok(count > 1000, `${count} values`);
  assert.deepEqual(out.slice(0, 20), [], `${out.length} of ${count} values differ`);
});
