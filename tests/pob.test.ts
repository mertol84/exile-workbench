import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { add, change, EMPTY, pick, planOf, remove, undo } from '../src/lib/configPlan.ts';
import { colourRuns, gainFirst, onScreen, ringPath } from '../src/lib/pobDraw.ts';
import type { PobBreakdown, PobCalcs, PobConfig, PobMode, PobPart, PobPlan, PobRank, PobResult, PobTip } from '../src/lib/pobTypes.ts';
import { PassiveTree } from '../src/lib/calc/build/spec.ts';
import { loadData } from '../src/lib/calc/data.ts';
import { siteBreakdown, siteCalc, siteCalcs, siteConfig, siteFits, siteLoad, siteOptionTip, siteRank, siteSetConfig, siteTip } from '../src/lib/calc/site.ts';

test('an empty character works out a skill with supports', async () => {
  const at = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  await loadData(async (f) => JSON.parse(at(`public/data/calc/${f}`)));
  const tree = new PassiveTree(JSON.parse(at('public/data/tree.json')));
  siteLoad('', tree);
  siteLoad('', tree);
  const calc = (supports: string[]): PobResult => siteCalc('Arc', 20, supports);
  const dps = (r: PobResult) => r.rows.find((x) => 'key' in x && ['CombinedDPS', 'TotalDPS', 'AverageDamage', 'AverageHit'].includes((x.key ?? '').split('|')[0]))?.v ?? 0;
  const bare = calc([]), more = calc(['Controlled Destruction']);
  assert.ok(dps(bare) > 0 && bare.rows.length > 20, JSON.stringify(bare.rows.slice(0, 6)));
  assert.ok(dps(more) > dps(bare) * 1.1);
  assert.deepEqual(more.used, ['Controlled Destruction']);
  calc([]);
  const rank: PobRank = siteRank(['Controlled Destruction', 'No Such Support']);
  assert.ok(rank.list[0].dps > rank.base.dps);
  assert.equal(rank.list[1].missing, true);

  // Skill parts: Path of Building's own list for the skill, and a different number for another part.
  const part = (n: number): PobResult => siteCalc('Spark', 20, [], { statSet: n });
  const beam = part(2), arrow = part(1);
  // Path of Building names the first part after the skill or calls it Base, depending on the run.
  assert.equal(arrow.picks.find((p) => p.id === 'statSet')?.options?.[1], 'Cold-Infused');
  assert.equal(beam.picks.find((p) => p.id === 'statSet')?.value, 2);
  assert.equal(arrow.picks.find((p) => p.id === 'statSet')?.value, 1);
  // A minion skill brings the minion's own rows and its skills.
  const sniper: PobResult = siteCalc('Skeletal Sniper', 20, []);
  assert.ok(sniper.minion && sniper.rows.some((r) => r.head === 'Minion') && sniper.picks.some((p) => p.id === 'minionSkill'));

  // A trigger gem has no numbers of its own: the skill socketed in it is worked out, and supports are judged against that skill.
  const trig = (held: string[] | null, show: string | null = null): PobResult => siteCalc('Cast on Critical', 20, [], {}, held, show);
  const empty = trig(null);
  assert.ok(empty.meta && empty.holds!.length === 0 && dps(empty) === 0);
  const sparked = trig(['Spark', 'Arc']);
  assert.deepEqual([sparked.holds, sparked.shown, sparked.skill], [['Spark', 'Arc'], 'Spark', 'Spark']);
  assert.ok(sparked.rows.some((r) => r.label === 'Average Hit'));
  assert.equal(trig(['Spark', 'Arc'], 'Arc').shown, 'Arc');
  const fits: string[] = siteFits(['Controlled Destruction', 'Rapid Attacks I', 'Boundless Energy I']).fits;
  assert.deepEqual(fits, ['Controlled Destruction', 'Boundless Energy I']);
  // Asking about another skill takes the trigger gem, and the Spirit it reserves, out of the build again.
  assert.equal(dps(calc([])), dps(bare));
  assert.ok(!calc([]).warnings.some((w) => /Spirit/.test(w)));

  // Configuration: options come in PoB's sections, and changing one changes the numbers until it is put back.
  calc([]);
  const config: PobConfig = siteConfig();
  assert.ok(config.sections.some((s) => s.label === 'Enemy Stats' && s.options.some((o) => o.var === 'enemyIsBoss' && o.type === 'list' && o.options!.length > 1)));
  const apply = (plan: PobPlan) => siteSetConfig(plan), read = (): PobConfig => siteConfig();
  const [one] = config.sets, shock = change(EMPTY, one.id, { conditionEnemyShocked: true }, '50% more Damage');
  apply(shock);
  const shocked = calc([]);
  assert.ok(dps(shocked) > dps(bare) * 1.5);
  assert.equal(read().custom, '50% more Damage');
  // Config sets: a copy keeps the changes, a new one starts from the defaults, and switching changes the numbers.
  const copied = add(shock, config.sets, one.id, 'Boss');
  apply(undo(copied, one.id));
  assert.deepEqual([read().sets.map((s) => s.title), read().set], [[one.title, 'Boss'], 2]);
  assert.equal(dps(calc([])), dps(shocked));
  apply(pick(undo(copied, one.id), one.id));
  assert.equal(dps(calc([])), dps(bare));
  const fresh = add(copied, read().sets, null, 'Map');
  apply(fresh);
  assert.deepEqual([read().set, read().custom, dps(calc([]))], [3, '', dps(bare)]);
  apply(remove(fresh, read().sets, one.id, 3));
  assert.deepEqual(read().sets.map((s) => s.title), ['Boss', 'Map']);
  apply(EMPTY);
  assert.deepEqual(read().sets, config.sets);
  assert.equal(dps(calc([])), dps(bare));

  // Calcs tab: sections with values, and a breakdown behind the ones that can be opened.
  const calcs: PobCalcs = siteCalcs(false);
  const hit = calcs.sections.flatMap((s) => s.subs).find((u) => u.label === 'Skill Hit Damage')!;
  assert.equal(hit.rows[0].cells[0].text, 'All Types:');
  const dpsCell = hit.rows.find((r) => r.label === 'Skill DPS')!.cells[0];
  const broken: PobBreakdown = siteBreakdown(dpsCell.id!);
  assert.ok(broken.parts.some((p) => 'lines' in p && p.lines.length > 1));
  assert.deepEqual(siteBreakdown(99999).parts, []);

  // Hover card of an option: what it does, and what toggling it would give.
  const words = (tip: PobTip) => tip.lines.map((l) => l.text ?? '').join('\n');
  const about: PobTip = siteOptionTip('conditionEnemyShocked');
  assert.match(words(about), /Toggling this option will give you[^]*Average Hit/);
  assert.equal(dps(calc([])), dps(bare), 'asking what an option would give leaves it as it was');
  // Every choice of a list has its own: a boss skill is described, and another kind of enemy says what choosing it would give.
  const choice = (name: string, i: number) => words(siteOptionTip(name, i));
  const listed = config.sections.flatMap((s) => s.options), boss = listed.find((o) => o.var === 'enemyIsBoss')!, skills = listed.find((o) => o.var === 'presetBossSkills')!;
  assert.match(choice('presetBossSkills', 2), new RegExp(`${skills.options![1].label}: `));
  const other = boss.options!.findIndex((x) => x.val !== boss.value);
  assert.match(choice('enemyIsBoss', other + 1), /Selecting this option will give you/);
  assert.equal(dps(calc([])), dps(bare));
  assert.deepEqual(read().sections, config.sections);
  // Pictures: a radius for an area skill, and the evade chance curve.
  const partsOf = (skill: string, row: string): PobPart[] => {
    siteCalc(skill, 20, []);
    const id = siteCalcs(false).sections.flatMap((s) => s.subs.flatMap((u) => u.rows)).find((r) => r.label === row)?.cells.find((c) => c.id)?.id;
    return siteBreakdown(id ?? 0).parts;
  };
  assert.ok(partsOf('Arc', 'Presence Radius').some((p) => 'radius' in p && p.radius === 40));
  const curve = partsOf('Arc', 'Evade Chance').flatMap((p) => ('graph' in p ? [p.graph] : []))[0];
  assert.ok(curve.points.length > 100 && curve.points[0].y >= curve.points.at(-1)!.y && curve.marks[0].x! > 0);
  // Hover card of a passive that a modifier comes from, with the tree around it.
  siteLoad(at('tests/calc-site.fixture.xml'), tree);
  const cards = partsOf('Arc', 'Total Increased').flatMap((p) => ('tips' in p && p.tips ? p.tips.flat().filter(Boolean) : [])).map((n) => siteTip(n));
  const passive = cards.find((x) => x.map);
  assert.ok(passive && passive.lines.length > 1 && passive.map!.nodes.some((n) => n.here && n.on) && passive.map!.links.length > 3);
  siteLoad('', tree);

  // Calculation mode: an enemy's curse or shock counts only in Effective DPS, a charge from In Combat on.
  const mode = (m: PobMode) => siteCalcs(false, m), extra = (c: PobCalcs) => c.sections.flatMap((s) => s.subs).find((u) => u.label === 'Skill Hit Damage')!.extra;
  apply(change(EMPTY, one.id, { conditionEnemyShocked: true }));
  calc([]);
  const effective = mode('EFFECTIVE'), town = mode('UNBUFFED');
  assert.deepEqual([effective.mode, town.mode], ['EFFECTIVE', 'UNBUFFED']);
  assert.notEqual(extra(effective), extra(town));
  // The mode stays until it is changed, and does not touch the sidebar.
  assert.equal(siteCalcs(false).mode, 'UNBUFFED');
  const under = dps(calc([]));
  mode('EFFECTIVE');
  assert.equal(dps(calc([])), under);
});

test('drawing as Path of Building does', () => {
  // Path of Building rounds to whole pixels: the character stands a little above the middle of the screen.
  assert.deepEqual(onScreen(0, 0, 480, 270).map(Math.round), [240, 120]);
  const right = onScreen(20 * Math.SQRT1_2, -20 * Math.SQRT1_2, 480, 270);
  assert.deepEqual(right.map(Math.round), [296, 120]);
  assert.ok(!/NaN|Infinity/.test(ringPath(400, 480, 270)));
  const [about, gives, plus] = [{ text: 'About' }, { text: '^7Toggling this option will give you:' }, { text: '+1' }];
  assert.deepEqual(gainFirst({ lines: [about, { gap: true }, gives, plus] }).lines, [gives, plus, { gap: true }, about]);
  assert.deepEqual(gainFirst({ lines: [about] }).lines, [about]);
  assert.deepEqual(colourRuns('^x33FF77+8.6 Hit^7 now'), [{ text: '+8.6 Hit', colour: '#33FF77' }, { text: ' now' }]);
});

test('kept config changes', () => {
  // Kept before config sets were supported: the changes belong to the code's active set.
  assert.deepEqual(planOf({ of: 'a', set: { x: 1 } }, 'a', 4), { sets: [{ id: 4, set: { x: 1 }, custom: undefined }] });
  assert.equal(planOf({ of: 'b', set: { x: 1 } }, 'a', 4), EMPTY);
  const all = [{ id: 1, title: 'A' }, { id: 2, title: 'B' }];
  // A copy of a copy still says which of the code's sets it came from, so it survives the first copy being deleted.
  const once = add(change(EMPTY, 2, { x: 1 }), all, 2, 'C'), twice = add(once, [...all, { id: 3, title: 'C' }], 3, 'D');
  assert.deepEqual(twice.sets.at(-1), { id: 4, title: 'D', set: { x: 1 }, copyOf: 2 });
  // Deleting a set of the code is remembered, and its id is not given out again.
  const less = remove(EMPTY, all, 2, 2);
  assert.deepEqual(less, { active: 1, sets: [], gone: [2] });
  assert.equal(add(less, [all[0]], null, 'E').active, 3);
  assert.equal(remove(EMPTY, [all[0]], 1, 1), EMPTY);
});
