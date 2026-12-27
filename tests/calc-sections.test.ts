import test from 'node:test';
import assert from 'node:assert/strict';
import { calcSections } from '../src/lib/calc/calcSections.ts';
import { displayStats, extraSaveStats, minionDisplayStats } from '../src/lib/calc/displayStats.ts';

// The counts are those of the Lua files at commit cce19dded62c.
const subsections: any[] = calcSections.flatMap((s) => s[4]);
const rows: any[] = subsections.flatMap((s) => [...s.data]);
const columns: any[] = rows.flatMap((r) => [...r]);

test('the Calcs tab has as many sections, subsections and rows as the Lua', () => {
  assert.equal(calcSections.length, 31);
  assert.equal(subsections.length, 50);
  assert.equal(rows.length, 691);
  assert.equal(columns.length, 945);
  assert.deepEqual(calcSections.slice(0, 3).map((s) => s[1]), ['HitDamage', 'Warcries', 'Dot']);
});

test('rows and columns are lists that carry their fields', () => {
  const added = subsections[0].data[1];
  assert.equal(added.label, 'Added Min');
  assert.equal(added.length, 6);
  assert.equal(added[0].format, undefined);
  assert.equal(added[1].format, '{0:mod:1,2}');
  assert.deepEqual(added[1][1], { label: 'Enemy modifiers', modName: 'SelfPhysicalMin', modType: 'BASE', enemy: true, cfg: 'skill' });
});

test('every format string parses, and its {n:mod:...} numbers point at entries', () => {
  const part = /^\{(?:(?:\d+:)?output:[a-zA-Z.:]+|\d+:mod:(\d+(?:,\d+)*))\}$/;
  let parts = 0;
  const check = (format: string, column?: any[]) => {
    for (const piece of format.match(/\{[^}]*\}?|\}/g) ?? []) {
      const m = part.exec(piece);
      assert.ok(m, `${piece} in ${format}`);
      parts++;
      if (m[1]) for (const n of m[1].split(',')) assert.ok(column?.[Number(n) - 1]?.modType, `${format} has no entry ${n} with a modType`);
    }
  };
  for (const s of subsections) if (s.data.extra !== undefined) check(s.data.extra);
  for (const c of columns) if (c.format !== undefined) check(c.format, c);
  assert.ok(parts > 800, String(parts));
});

test('the sidebar lists have as many entries as the Lua', () => {
  assert.equal(displayStats.length, 201);
  assert.equal(minionDisplayStats.length, 28);
  assert.equal(extraSaveStats.length, 8);
  assert.equal(displayStats.filter((s) => !Object.keys(s).length).length, 20);
});

test('a condition counts 0 as true, as Lua does', () => {
  const find = (stat: string) => displayStats.find((s) => s.stat === stat)!;
  assert.equal(find('ReloadTime').condFunc!(0, { ReloadTime: 0 }), true);
  assert.equal(find('ReloadTime').condFunc!(0, {}), false);
  assert.equal(find('LifeUnreserved').warnFunc!(0), 'Your unreserved Life is below 1');
});
