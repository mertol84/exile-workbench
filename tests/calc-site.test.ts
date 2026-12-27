// Asks the port in src/lib/calc what Path of Building's own code (Lua) was asked, and compares every value of the answers.
import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { answers } from './pob-answers.ts';
import { type PobBreakdown, type PobCalcs, type PobMode, type PobPart, type PobPlan, type PobTip } from '../src/lib/pobTypes.ts';
import { PassiveTree } from '../src/lib/calc/build/spec.ts';
import { loadData } from '../src/lib/calc/data.ts';
import * as port from '../src/lib/calc/site.ts';

const root = new URL('../', import.meta.url), at = (path: string) => new URL(path, root);
const read = (path: string) => readFileSync(at(path), 'utf8');

type Difference = [path: string, lua: unknown, port: unknown];
/** Values compared, differences, and tables whose equal-valued rows Lua's unstable sort left in another order. */
const total = { values: 0, reordered: 0, tips: 0, labels: 0, differences: [] as Difference[] };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const near = (a: number, b: number, by = 1e-9) => Math.abs(a - b) <= by * Math.max(1, Math.abs(a));
function diff(a: unknown, b: unknown, path: string, out: Difference[], count = { n: 0 }) {
  if (isObject(a) && isObject(b) && Array.isArray(a) === Array.isArray(b)) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diff(a[k], b[k], `${path}/${k}`, out, count);
  } else {
    count.n++;
    if (typeof a === 'number' && typeof b === 'number' ? !near(a, b) : a !== b) out.push([path, a, b]);
  }
  return out;
}
const equal = (a: unknown, b: unknown) => diff(a, b, '', []).length === 0;
function compare(name: string, a: unknown, b: unknown) {
  const count = { n: 0 };
  total.differences.push(...diff(a, b, name, [], count));
  total.values += count.n;
}
/** Pairs each entry of one list with an equal one of the other, wherever it is. Gives what found no partner. */
function pairUp<T>(a: T[], b: T[], same: (x: T, y: T) => boolean): [T[], T[]] {
  const rest = [...b];
  return [a.filter((x) => { const i = rest.findIndex((y) => same(x, y)); if (i >= 0) rest.splice(i, 1); return i < 0; }), rest];
}

/** The site rounds the position of a passive to whole units, 900 of which are 1 here. */
const placed = (a: object, b: object) => { const p = a as Record<string, unknown>, q = b as Record<string, unknown>;
  return [...new Set([...Object.keys(p), ...Object.keys(q)])].every((k) => (typeof p[k] === 'number' && typeof q[k] === 'number' ? Math.abs(p[k] - q[k]) < 1.2 / 900 : p[k] === q[k])); };
const sameTip = (a: PobTip | undefined, b: PobTip | undefined): boolean => equal(a?.lines, b?.lines) && !a?.map === !b?.map
  && (['nodes', 'links'] as const).every((k) => pairUp<object>(a?.map?.[k] ?? [], b?.map?.[k] ?? [], placed).every((rest) => rest.length === 0));

type Table = Extract<PobPart, { rows: string[][] }>;
type Row = { cells: string[]; tips: (PobTip | undefined)[] };
const sameRow = (a: Row, b: Row) => equal(a.cells, b.cells) && a.tips.length === b.tips.length && a.tips.every((t, i) => sameTip(t, b.tips[i]));
function compareBreakdown(name: string, a: PobBreakdown, b: PobBreakdown, tipA: (n: number) => PobTip, tipB: (n: number) => PobTip) {
  const rows = (part: Table, tip: (n: number) => PobTip): Row[] => part.rows.map((cells, i) => ({ cells, tips: (part.tips?.[i] ?? []).map((n) => (n > 0 ? tip(n) : undefined)) }));
  compare(`${name}/parts`, a.parts.length, b.parts.length);
  a.parts.forEach((x, i) => {
    const y = b.parts[i], where = `${name}/${i}`;
    if (!y || !('rows' in x) || !('rows' in y)) { compare(where, x, y); return; }
    compare(where, { ...x, rows: x.rows.length, tips: !!x.tips }, { ...y, rows: y.rows.length, tips: !!y.tips });
    const p = rows(x, tipA), q = rows(y, tipB);
    total.values += p.reduce((n, r) => n + r.cells.length, 0);
    total.tips += p.reduce((n, r) => n + r.tips.filter(Boolean).length, 0);
    total.values += p.reduce((n, r) => n + r.tips.reduce((m, t) => m + (t ? t.lines.length + (t.map ? t.map.nodes.length + t.map.links.length : 0) : 0), 0), 0);
    if (p.length === q.length && p.every((r, j) => sameRow(r, q[j]))) return;
    // Rows that count as equal keep no fixed order in Lua's sort, and the order they start in is that of a Lua table.
    const [left, right] = pairUp(p, q, sameRow);
    if (left.length === 0 && right.length === 0) total.reordered++;
    for (const r of left) {
      // The row with the same texts and another tip, when there is one, says more than the whole row.
      const k = right.findIndex((q) => equal(r.cells, q.cells)), [other] = k >= 0 ? right.splice(k, 1) : [];
      if (!other) { total.differences.push([`${where}/row`, r.cells.join(' | '), undefined]); continue; }
      r.tips.forEach((tip, j) => {
        if (sameTip(tip, other.tips[j])) return;
        const said = diff(tip?.lines, other.tips[j]?.lines, `${where}/${r.cells.join(' | ')}/tip ${j}`, []);
        total.differences.push(...(said.length ? said : [[`${where}/${r.cells.join(' | ')}/map`, ...(['nodes', 'links'] as const).map((k) => pairUp<object>(tip?.map?.[k] ?? [], other.tips[j]?.map?.[k] ?? [], placed))] as Difference]));
      });
    }
    for (const q of right) total.differences.push([`${where}/row`, undefined, q.cells.join(' | ')]);
  });
}

let tree: PassiveTree | undefined;
/** `name` is the set of written answers. */
async function both(name: string) {
  const lua = answers(name);
  if (!tree) {
    await loadData(async (file) => JSON.parse(read(`public/data/calc/${file}`)));
    tree = new PassiveTree(JSON.parse(read('public/data/tree.json')));
  }
  const load = (xml: string) => {
    compare(`load ${xml.length}`, lua('siteLoad', xml), port.siteLoad(xml, tree!));
    // The site's tree has no passive 13254 (Minion Damage, Blood Mage), so it was taken out of Path of Building's before it answered.
  };
  const calc = (skill: string, level: number | null = null, supports: string[] | null = null, choices: Record<string, number> = {}, held: string[] | null = null, show: string | null = null) => {
    const a = lua<ReturnType<typeof port.siteCalc>>('siteCalc', skill, level, supports, choices, held, show);
    const b = port.siteCalc(skill, level, supports, choices, held, show);
    // Path of Building goes through the pools it warns about in no fixed order.
    a.warnings.sort(); b.warnings.sort();
    // It names the first part of a skill after the skill or calls it Base, depending on the run.
    const first = (r: typeof a) => r.picks.find((p) => p.id === 'statSet')?.options;
    const p = first(a), q = first(b);
    if (p && q && p[0] !== q[0] && [p[0], q[0]].includes('Base')) { p[0] = q[0]; total.labels++; }
    compare(`calc ${skill} ${JSON.stringify([level, supports, choices, held, show])}`, a, b);
    assert.ok(a.rows.length > 10);
    return a;
  };
  const config = () => { const a = lua<ReturnType<typeof port.siteConfig>>('siteConfig'); compare('config', a, port.siteConfig()); return a; };
  const setConfig = (plan: PobPlan) => { lua('siteSetConfig', plan); port.siteSetConfig(plan); };
  const names = (what: 'siteFits' | 'siteRank', all: string[]) => { const a = lua<any>(what, all); compare(`${what} ${all.length}`, a, port[what](all)); return a; };
  /** The Calcs tab, and what is behind every value of it. */
  const calcs = (minion: boolean, mode: PobMode | null = null, withTips = false) => {
    const a = lua<PobCalcs>('siteCalcs', minion, mode), name = `calcs ${minion} ${mode}`;
    compare(name, a, port.siteCalcs(minion, mode));
    const none: PobTip = { lines: [] };
    let cells = 0;
    for (const { subs } of a.sections) for (const { label, rows } of subs) for (const row of rows) for (const { id } of row.cells) if (id) {
      cells++;
      compareBreakdown(`${name}/${label}/${row.label}/${id}`, lua('siteBreakdown', id), port.siteBreakdown(id), withTips ? (n) => lua('siteTip', n) : () => none, withTips ? port.siteTip : () => none);
    }
    assert.ok(cells > 20, `${cells} breakdowns`);
    return a;
  };
  /** `choice` counts from 1; without one it is the choice in use. */
  const optionTip = (name: string, choice: number | null = null) => { const a = lua<PobTip>('siteOptionTip', name, choice); compare(`option ${name} ${choice}`, a, port.siteOptionTip(name, choice)); return a; };
  return { load, calc, config, setConfig, names, calcs, optionTip };
}
/** Every difference is shown, not only the first. */
function finish(t: TestContext, before: number) {
  t.diagnostic(`${total.values} values compared, ${total.tips} tips, ${total.differences.length} differences, ${total.reordered} tables with equal rows in another order, ${total.labels} first parts named Base`);
  const found = total.differences.slice(before);
  assert.equal(found.length, 0, found.slice(0, 20).map((d) => JSON.stringify(d).slice(0, 600)).join('\n'));
}
const supports = ['Controlled Destruction', 'Rapid Casting I', 'Boundless Energy I', 'Rapid Attacks I', 'Martial Tempo', 'Scattershot', 'Added Lightning Damage', 'Spell Echo', 'Unleash', 'Persistence', 'Execute I', 'Heft', 'No Such Support'];

test('a build with items, passives and options gives the same answers as in Path of Building', async (t) => {
  const site = await both('build'), before = total.differences.length;
  site.load(read('tests/calc-site.fixture.xml'));
  const options = site.config().sections.flatMap((s) => s.options);
  assert.ok(options.length > 20);
  site.calc('Spark');
  site.names('siteFits', supports);
  site.calcs(false, null, true);
  for (const o of options) site.optionTip(o.var);
  for (const name of ['enemyIsBoss', 'presetBossSkills']) for (let i = 1; i <= options.find((o) => o.var === name)!.options!.length + 1; i++) site.optionTip(name, i);
  site.optionTip('No such option');
  site.calc('Spark', 20, ['Controlled Destruction'], { statSet: 2 });
  site.names('siteFits', supports);
  site.names('siteRank', supports);
  for (const mode of ['UNBUFFED', 'BUFFED', 'COMBAT', 'EFFECTIVE'] as const) site.calcs(false, mode);
  site.calc('Cast on Critical');
  site.calc('Arc');
  site.calcs(false);

  const set = { enemyIsBoss: 'Uber', conditionFullLife: true, usePowerCharges: true, multiplierGaleForce: 3, enemyLevel: 70 };
  site.setConfig({ sets: [{ id: 1, set, custom: '20% increased Spell Damage\n+50 to maximum Life' }] });
  site.config();
  site.calc('Spark');
  site.calcs(false);
  for (const o of ['enemyIsBoss', 'conditionFullLife', 'usePowerCharges', 'presetBossSkills']) site.optionTip(o);
  site.setConfig({ active: 7, sets: [{ id: 7, title: 'Copy', copyOf: 1, set: { enemyIsBoss: 'None' } }, { id: 8, title: 'Blank', blank: true, set: {} }], gone: [1] });
  assert.deepEqual(site.config().sets.map((s) => s.id), [7, 8]);
  site.calc('Spark');
  site.setConfig({ active: 8, sets: [{ id: 8, title: 'Blank', blank: true, set: {} }] });
  site.config();
  site.calc('Spark');
  site.setConfig({ sets: [{ id: 1, set: { enemyIsBoss: null } }] });
  site.config();
  site.calc('Spark');
  finish(t, before);
});

test('an empty character gives the same answers as in Path of Building', async (t) => {
  const site = await both('empty'), before = total.differences.length;
  site.load('');
  site.config();
  site.calc('Arc', 20, []);
  site.names('siteFits', supports);
  site.names('siteRank', supports);
  site.calcs(false, null, true);
  site.calc('Arc', 12, ['Controlled Destruction', 'Unleash']);
  for (const statSet of [1, 2, 3]) site.calc('Spark', 20, ['Controlled Destruction'], { statSet });
  site.calcs(false);

  const sniper = site.calc('Skeletal Sniper', 20, []);
  assert.ok(sniper.minion);
  site.names('siteFits', supports);
  site.calcs(true);
  site.calcs(false);
  site.names('siteRank', supports);
  site.calc('Skeletal Sniper', 20, ['Martial Tempo'], { minionSkill: 2 });
  site.calcs(true);

  site.calc('Cast on Critical', 20, [], {}, ['Spark', 'Arc']);
  site.names('siteFits', supports);
  site.calcs(false);
  site.names('siteRank', supports);
  site.calc('Cast on Critical', 20, ['Boundless Energy I'], {}, ['Spark', 'Arc'], 'Arc');
  site.calcs(false);
  site.calc('Cast on Critical', 20, [], {}, []);

  site.calc('Lightning Arrow', 20, []);
  site.names('siteFits', supports);
  site.names('siteRank', supports);
  site.calcs(false);
  site.calc('Lightning Arrow', 20, ['Martial Tempo', 'Scattershot'], { statSet: 2 });
  site.calcs(false);
  finish(t, before);
});
