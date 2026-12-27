// The planner's calculation: a plan written as XML gives the numbers Path of Building gives for the character it came from.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { Build } from '../src/lib/calc/build/tabs.ts';
import { PassiveTree } from '../src/lib/calc/build/spec.ts';
import { loadData } from '../src/lib/calc/data.ts';
import { loadOnce, planItem, planStats } from '../src/lib/calc/plan.ts';
import { siteCalc, siteLoad } from '../src/lib/calc/site.ts';
import { readCharacter } from '../src/lib/pob.ts';
import { handsOf, type PlanAsk } from '../src/lib/planStats.ts';
import { Tree, type TreeData } from '../src/lib/tree.ts';
import { fromSaved } from '../src/lib/weaponSets.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const site: TreeData = JSON.parse(read('public/data/tree.json')), tree = new Tree(site), xml = read('tests/calc-site.fixture.xml');
await loadData((file) => JSON.parse(read(`public/data/calc/${file}`)));
const engine = new PassiveTree(site), me = readCharacter(xml, tree, new Set(['Cast on Critical']));
const plan = fromSaved(tree, me.build, me.first, me.second);
const ask = (more: Partial<PlanAsk> = {}): PlanAsk => ({ code: deflateSync(xml).toString('base64'), cls: me.cls, asc: plan.asc, level: me.level, nodes: [...plan.nodes], only: [...plan.only], attrs: [...plan.attrs],
  skills: me.skills, main: me.skills.findIndex((s) => s.n === 'Spark'), gear: {}, sets: [1, 2], mode: 'fight', ...more });
const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b)), `${what}: ${a} is not ${b}`);

test('a character read into a plan keeps every number', async () => {
  siteLoad(xml, engine);
  for (const skill of ['Spark', 'Orb of Storms', 'Arc']) {
    const rows = siteCalc(skill).rows, pob = (key: string) => rows.find((r) => r.key?.split('|')[0] === key)?.v;
    const { sets } = await planStats(ask({ main: me.skills.findIndex((s) => s.n === skill) }), engine, site);
    let compared = 0;
    for (const [key, v] of Object.entries(sets[1]!.n)) { const theirs = pob(key); if (theirs !== undefined) { near(v, theirs, `${skill} ${key}`); compared++; } }
    assert.ok(compared >= 20, `${skill}: only ${compared} compared`);
  }
});
test('routes worked out once give the same build', () => {
  const pick = (b: Build) => { b.OnFrame(); return Object.entries(b.calcsTab.mainOutput).filter(([, v]) => typeof v === 'number').sort(([a], [z]) => (a < z ? -1 : 1)); };
  assert.deepEqual(pick(loadOnce(engine, xml)), pick(new Build(engine, xml)));
});
test('each weapon set has its own weapon, passives and skills', async () => {
  const [one] = handsOf(1), [two] = handsOf(2), staff = me.gear.find((g) => g.slot === one)!;
  const bare = await planStats(ask(), engine, site);
  assert.ok(bare.sets[1]!.n.TotalDPS > bare.sets[2]!.n.TotalDPS * 2, 'set II has no weapon');
  const wand = planItem('Item Class: Staves\nRarity: Rare\nTest Branch\nVoltaic Staff\n--------\nItem Level: 80\n--------\n80% increased Spell Damage\n+100 to maximum Energy Shield');
  const armed = await planStats(ask({ gear: { [two]: wand.raw } }), engine, site);
  assert.equal(armed.sets[1]!.n.TotalDPS, bare.sets[1]!.n.TotalDPS);
  assert.ok(armed.sets[2]!.n.TotalDPS > bare.sets[2]!.n.TotalDPS);
  assert.ok(armed.sets[2]!.n.EnergyShield > bare.sets[2]!.n.EnergyShield);
  const same = plan.only.size && await planStats(ask({ only: [] }), engine, site);
  assert.ok(same && same.sets[1]!.n.AverageHit !== bare.sets[1]!.n.AverageHit, `${plan.only.size} passives of one set only`);
  const skills = me.skills.map((s) => (s.n === 'Spark' ? { ...s, set: 1 as const } : s)), held = await planStats(ask({ skills }), engine, site);
  assert.equal(held.sets[1]!.off, undefined); assert.equal(held.sets[2]!.off, true);
  const empty = await planStats(ask({ gear: { [one]: null } }), engine, site);
  assert.ok(empty.sets[1]!.n.TotalDPS < bare.sets[1]!.n.TotalDPS, staff.name);
});
test('a build without a character works too', async () => {
  const { sets, notes, levels } = await planStats(ask({ code: null, nodes: [], only: [], attrs: [], level: 1, skills: [{ n: 'Spark', s: ['No such gem'] }], main: 0 }), engine, site);
  assert.ok(sets[1]!.n.Life > 0 && sets[1]!.n.CombinedDPS > 0);
  assert.equal(levels.Spark, 1);
  assert.match(notes[0], /No such gem/);
  const none = await planStats(ask({ code: null, nodes: [], only: [], attrs: [], level: 1, skills: [], main: -1 }), engine, site);
  assert.ok(none.sets[1]!.n.Life > 0 && none.sets[2]!.skill, JSON.stringify(none.sets[2]));
});
test('the campaign penalty changes elemental resistances', async () => {
  const now = await planStats(ask({ code: null, penalty: -60 }), engine, site), before = await planStats(ask({ code: null, penalty: 0 }), engine, site);
  near(before.sets[1]!.n.FireResist - now.sets[1]!.n.FireResist, 60, 'fire');
});
test('as the game shows it, the enemy is a normal monster of the same level', async () => {
  const at = (mode: 'game' | 'fight') => planStats(ask({ code: null, nodes: [], only: [], attrs: [], level: 1, skills: [], main: -1, mode }), engine, site);
  const [game, fight] = [(await at('game')).sets[1]!, (await at('fight')).sets[1]!];
  assert.equal(game.kind, 'attack'); assert.ok(game.n.HitChance > 60 && fight.n.HitChance < 40, `${game.n.HitChance} and ${fight.n.HitChance}`);
  assert.equal((await planStats(ask({ mode: 'game' }), engine, site)).sets[1]!.kind, 'spell');
});
test('text that is not an item says how to copy one', () => assert.throws(() => planItem('hello'), /Ctrl\+C/));
