import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildFile } from '../src/lib/buildFile.ts';
import { PassiveTree } from '../src/lib/calc/build/spec.ts';
import { loadData } from '../src/lib/calc/data.ts';
import { readCharacter } from '../src/lib/pob.ts';
import { Tree } from '../src/lib/tree.ts';
import { siteCalc, siteLoad, siteSidebar } from '../src/lib/calc/site.ts';

const json = (f: string) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));

test('a planner build is worked out with its passives, skills and gear', async () => {
  await loadData(async (f) => json(`public/data/calc/${f}`));
  const data = json('public/data/tree.json'), tree = new PassiveTree(data), stage = json('src/data/guides/blood-mage-forever-living-spark.guide.json').guide.stages.at(-1);
  const saved = { b: stage.b, skills: stage.skills, notes: '', first: stage.first, second: stage.second };
  const life = (rows: { key?: string; v?: number }[]) => rows.find((r) => r.key?.startsWith('Life|'))?.v ?? 0;
  const state = siteLoad(buildFile(data, saved, { level: 98, gear: stage.gear, jewels: [] })!, tree);
  assert.deepEqual([state.class, state.ascendancy, state.level], ['Witch', 'Blood Mage', 98]);
  assert.ok(state.groups.some((g) => g.gems.some((x) => x.n === 'Spark') && g.gems.some((x) => x.s)));
  assert.equal(state.groups.find((g) => g.main)?.gems[0].n, 'Spark');
  const geared = siteCalc('Spark');
  assert.ok(life(geared.rows) > 2000 && geared.rows.some((r) => /DPS/.test(r.label ?? '') && r.v! > 1000));
  // The file names each weapon set's passives, and naming those of the first changes no number while it is in hand.
  assert.ok(['first', 'second'].every((k, i) => buildFile(data, saved)!.includes(`<WeaponSet${i + 1} nodes="${stage[k].join(',')}"/>`)));
  const back = readCharacter(buildFile(data, saved)!, new Tree(data)), order = (ids: number[]) => ids.toSorted((a, b) => a - b);
  assert.deepEqual([order(back.first), order(back.second)], [order(stage.first), order(stage.second)]);
  siteLoad(buildFile(data, { ...saved, first: undefined }, { level: 98, gear: stage.gear, jewels: [] })!, tree);
  assert.deepEqual(siteCalc('Spark').rows, geared.rows);
  // Without a character there is no gear, and the level comes from the passives.
  const bare = siteLoad(buildFile(data, saved)!, tree);
  assert.ok(bare.level > 60 && bare.level <= 100);
  assert.ok(life(siteSidebar().rows) > 0 && life(siteSidebar().rows) < life(geared.rows));
  assert.equal(buildFile(data, { b: 'nonsense', skills: [], notes: '' }), null);
});
