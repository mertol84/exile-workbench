// Weapon set passives on the site's tree follow the rules Path of Building has for them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TREE_FACTS } from '../src/lib/calc/build/spec.ts';
import { readCharacter } from '../src/lib/pob.ts';
import { Tree, type TreeData } from '../src/lib/tree.ts';
import * as sets from '../src/lib/weaponSets.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const data: TreeData = JSON.parse(read('public/data/tree.json')), tree = new Tree(data);
const empty = (name = 'Witch'): sets.Plan => { const c = data.classes.find((x) => x.name === name)!; return { cls: c.index, asc: c.ascendancies[0].id, nodes: new Set(), attrs: new Map(), only: new Map() }; };
/** Notables from near to far. */
const near = (p: sets.Plan, mode: sets.Mode) => [...sets.costs(tree, p, mode)].filter(([id]) => tree.node(id).k === 'notable' && !tree.node(id).a).sort((a, b) => a[1] - b[1] || a[0] - b[0]);

test('the passives of one set only are the ones Path of Building marks', () => {
  assert.deepEqual([...sets.ONE_SET_ONLY].sort(), Object.entries(TREE_FACTS.node).filter(([, n]) => n.isOnlyWeaponSet).map(([id]) => Number(id)).sort());
});
test('a set point pays for one passive in each set', () => {
  let p = empty();
  const [a] = near(p, 0); p = sets.take(tree, a[0], p, 0);
  const shared = sets.spent(tree, p).passive; assert.equal(shared, a[1]);
  const [b] = near(p, 1); p = sets.take(tree, b[0], p, 1);
  assert.deepEqual([sets.spent(tree, p).passive, sets.spent(tree, p).sets[1]], [shared + b[1], b[1]]);
  const c = near(p, 2).find(([id]) => !p.nodes.has(id))!; p = sets.take(tree, c[0], p, 2);
  assert.equal(sets.spent(tree, p).passive, shared + Math.max(b[1], c[1]));
  assert.ok(!sets.inUse(p, 1).nodes.has(c[0]) && sets.inUse(p, 2).nodes.has(c[0]));
  // Nothing taken for one set leans on the other, and what both share stands alone.
  for (const s of [0, 1, 2] as const) { const u = sets.inUse(p, s); assert.equal(tree.prune(u).nodes.size, u.nodes.size); }
  const { build, first, second } = sets.toSaved(p), again = sets.fromSaved(tree, build, first, second);
  assert.deepEqual([[...again.nodes].sort(), [...again.only].sort()], [[...p.nodes].sort(), [...p.only].sort()]);
  // Dropping the shared start takes everything that leaned on it.
  const root = [...sets.inUse(p, 0).nodes].find((id) => tree.links.get(id)!.some((n) => tree.node(n).k === 'start'))!;
  assert.equal(sets.drop(tree, root, p).nodes.size, 0);
});
test('taking a set passive for all sets moves it', () => {
  let p = empty();
  const [a] = near(p, 1); p = sets.take(tree, a[0], p, 1);
  assert.equal(p.only.get(a[0]), 1);
  const far = near(p, 0).find(([id]) => id === a[0]); assert.ok(far);
  p = sets.take(tree, a[0], p, 0);
  assert.equal(p.only.size, 0); assert.ok(p.nodes.has(a[0]));
});
test('keystones and jewel sockets are never taken for one set', () => {
  const p = empty(), key = Object.keys(data.nodes).map(Number).find((id) => tree.node(id).k === 'keystone' && tree.usable(id, p) && !tree.node(id).a)!;
  assert.equal(sets.blocked(tree, key, 1), 'all'); assert.equal(sets.take(tree, key, p, 1), p); assert.ok(sets.take(tree, key, p, 0).nodes.has(key));
  assert.ok([...sets.costs(tree, p, 2).keys()].every((id) => !['keystone', 'jewel'].includes(tree.node(id).k)));
});
test('Manifold Master adds a third set with a Weapon Mastery for each', () => {
  let p = empty('Duelist');
  assert.deepEqual(sets.setsOf(p), [1, 2]);
  p = sets.take(tree, 50042, p, 0);
  assert.deepEqual([sets.setsOf(p), sets.setPoints(p)], [[1, 2, 3], 30]);
  assert.equal(sets.take(tree, 8478, p, 0), p);
  p = sets.take(tree, 8478, p, 1); p = sets.take(tree, 13437, p, 3); p = sets.take(tree, 18262, p, 1);
  assert.deepEqual([p.only.get(18262), p.only.get(13437), p.nodes.has(8478)], [1, 3, false]);
  assert.equal(sets.drop(tree, 50042, p).only.size, 0);
});
test('a character keeps its passives and its points', () => {
  const xml = read('tests/calc-site.fixture.xml'), c = readCharacter(xml, tree), p = sets.fromSaved(tree, c.build, c.first, c.second, c.third);
  assert.equal(sets.onlyIn(p, 2).length, c.second.length); assert.ok(c.second.length > 0);
  assert.equal(p.nodes.size, c.build.nodes.size + c.second.length);
});
