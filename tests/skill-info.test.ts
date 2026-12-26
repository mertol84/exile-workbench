import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { amounts, changing, changingFacts, facts, labelOf, levelsOf, listSkills, nearest, partName, mend, qualityNote, tidy, type SkillFile, type SkillRef } from '../src/lib/skillInfo.ts';

const load = (f: string) => JSON.parse(readFileSync(new URL('../public/data/' + f, import.meta.url), 'utf8'));
const all: SkillRef[] = load('skills.json'), open = (f: string): SkillFile => load(`skills/${f}.json`);
test('skill list', () => {
  const list = listSkills(all), spark = list.filter((s) => s.n === 'Spark');
  assert.deepEqual([spark.map((s) => s.again), list.some((s) => s.n === 'Coming Soon')], [[false, true], false]);
});
test('facts at a level', () => {
  const [fireball] = open('fireball').parts, [arrow] = open('lightning-arrow').parts, feast = open('grim-feast').parts;
  assert.deepEqual(facts(fireball, 20), [['Cost', '104 Mana'], ['Cast time', '1.2 seconds']]);
  assert.deepEqual(facts(arrow, 1), [['Cost', '6 Mana'], ['Attack speed', 'From your weapon']]);
  assert.deepEqual([facts(feast[0], 2), facts(feast[1], 1)], [[['Reserves', '30 Spirit']], [['Cast time', '0.4 seconds'], ['Cooldown', '1 second']]]);
  assert.deepEqual([amounts({ ManaPerMinute: 180 }), amounts({ Mana: 0 }), amounts()], ['3 Mana per second', '', '']);
});
test('columns for lines that change', () => {
  const [fireball] = open('fireball').parts, [arrow] = open('lightning-arrow').parts;
  const cols = changing(fireball);
  assert.deepEqual(cols.map((c) => [c.set, c.head, c.cells.get(1), c.cells.get(20)]), [[0, 'Deals X to X Fire Damage', '9 to 13', '266 to 399']]);
  assert.deepEqual(changing(arrow).map((c) => [c.cells.get(1), c.cells.get(20)]), [['2', '4']]);
  assert.deepEqual(changingFacts(fireball).map((c) => c.head), ['Cost']);
});
test('labels and names', () => {
  assert.deepEqual(['SecondaryExplosion', 'ProjectileHideDescription', 'BoltsNoDescription', '', 'Part 2', 'MinionInfo', 'DSFirstImpact', 'AoE'].map(labelOf), ['Secondary explosion', 'Projectile', 'Bolts', '', 'Part 2', '', 'DS first impact', 'Area']);
  assert.deepEqual([partName('Command: {0} '), partName('Spark')], ['Command', 'Spark']);
});
test('every skill file can be shown', () => {
  let most = 0;
  for (const s of all) for (const p of open(s.f).parts) {
    const levels = levelsOf(p);
    assert.ok(levels.length, s.f);
    assert.ok(levels.includes(nearest(levels, 20)));
    for (const lv of levels) facts(p, lv);
    most = Math.max(most, changing(p).length + changingFacts(p).length);
  }
  assert.ok(most < 20, `${most} columns`);
});
test('doubted quality numbers carry a note', () => {
  const lines = open('cast-on-block').parts.flatMap((p) => p.sets.flatMap((s) => s.quality));
  assert.equal(lines.filter(qualityNote).length, 1);
  assert.equal(qualityNote('30% increased Projectile Speed'), undefined);
});
test('lines the data breaks in two are joined', () => {
  assert.deepEqual(mend(['While Dual Wielding, both weapons Hit separately with 30%', 'less damage', 'Limit 1 vine growth area', 'Vines grow for 8 second duration']),
    ['While Dual Wielding, both weapons Hit separately with 30% less damage', 'Limit 1 vine growth area', 'Vines grow for 8 second duration']);
  assert.deepEqual(mend(['Gains 10 Energy per Power of enemies you Freeze with', 'Hits from Skills']), ['Gains 10 Energy per Power of enemies you Freeze with Hits from Skills']);
  assert.ok(tidy(open('boneshatter')).parts[0].sets.some((s) => s.fixed.some((l) => /with 30% less damage$/.test(l))));
});
