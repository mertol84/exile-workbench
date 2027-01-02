import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { GUIDE_PICTURES } from '../src/data/guidePictures.ts';
import { blocks, cleanGuide, describe, emptyGuide, fileName, guideFile, links, missing, packGuide, parseLines, parseSkills, partsOf, readGuideFile, safeLink, skillsText, unpackGuide, videoId, type Guide } from '../src/lib/guide.ts';
import { decodeBuild, idsParam, readIdsParam, readSkillsParam, skillsParam } from '../src/lib/share.ts';
import { Tree } from '../src/lib/tree.ts';
import { fromSaved, spent } from '../src/lib/weaponSets.ts';

const ring = { slot: 'Ring 1', name: 'Doom Loop', base: 'Ruby Ring', rarity: 'rare', lines: ['+30% to Fire Resistance', '+12% to Cold Resistance'], kinds: ['implicit', ''] as ('' | 'implicit' | 'rune')[], res: { fire: 30, cold: 12, lightning: 0, chaos: 0 }, level: 70 };
const guide: Guide = { ...emptyGuide('1.0'), title: 'Lightning Spear: Zero to Endgame!', author: 'Ana', link: 'https://example.com/ana', video: 'https://youtu.be/abcdefghijk', summary: 'Fast.', tags: ['Budget'], ratings: { clear: 5, boss: 3 },
  pros: ['Fast'], cons: ['Squishy'], stages: [{ name: 'Endgame', level: 92, b: 'AQID-_', skills: [{ n: 'Lightning Spear', s: ['Volt', 'Primal Armament'] }, { n: 'Herald of Thunder', s: [] }], gear: [ring], jewels: [], notes: 'Swap rings.' }],
  sections: [{ title: 'How it plays', body: 'Throw.\nRun.\n\n# Bosses\n- Stand still\n- Throw more' }] };

test('a guide survives a link and a file', async () => {
  const packed = await packGuide(guide);
  assert.match(packed, /^[\w-]+$/);
  assert.deepEqual(await unpackGuide(packed), guide);
  assert.deepEqual(readGuideFile(guideFile(guide)), guide);
  assert.ok(!guideFile(guide).includes('"res"'));
  await assert.rejects(unpackGuide('nonsense'), /incomplete/);
  await assert.rejects(unpackGuide(packed.slice(0, 20)), /incomplete/);
  for (const bad of ['no', '{}', '{"app":"exile-workbench","kind":"guide","version":2,"guide":{}}', '{"app":"exile-workbench","kind":"guide","version":1,"guide":[]}']) assert.throws(() => readGuideFile(bad));
  assert.equal(fileName(guide), 'lightning-spear-zero-to-endgame.guide.json');
  assert.equal(fileName(emptyGuide()), 'build.guide.json');
});
test('whatever a stranger sends becomes a harmless guide', () => {
  assert.equal(cleanGuide(null), null);
  assert.equal(cleanGuide([]), null);
  const g = cleanGuide({ title: 'x'.repeat(500), link: 'javascript:alert(1)', video: 'data:text/html,hi', tags: ['a', 7, '', ' b '], ratings: { clear: 9, boss: 'high', tough: 2.4 }, pros: 'no',
    stages: [null, { name: 'S', level: 500, b: '<script>', skills: [{ n: ' Spark ', s: ['a', 'b', 'c', 'd', 'e', 'f'] }, { n: '' }, 4], gear: [{ name: 'Hat', rarity: 'rare" onload="x', lines: ['+10% to Chaos Resistance', 5], kinds: ['bad'] }, 'hat'] }],
    sections: [{ title: 5, body: 'ok' }, 'no'], extra: true })!;
  assert.equal(g.title.length, 90);
  assert.deepEqual([g.link, g.video, g.tags, g.ratings, g.pros], ['', '', ['a', 'b'], { clear: 5, tough: 2 }, []]);
  const [s] = g.stages;
  assert.deepEqual([g.stages.length, s.level, s.b, s.skills, s.jewels], [1, 100, '', [{ n: 'Spark', s: ['a', 'b', 'c', 'd', 'e'] }], []]);
  assert.deepEqual([s.gear.length, s.gear[0].rarity, s.gear[0].lines, s.gear[0].kinds, s.gear[0].res.chaos], [1, '', ['+10% to Chaos Resistance'], [''], 10]);
  assert.deepEqual(g.sections, [{ title: '', body: 'ok' }]);
  const pictures = cleanGuide({ sections: ['atlas-tree', 'https://example.com/x.png', '../x', 'constructor', 5].map((picture) => ({ title: 'a', body: '', picture })) })!;
  assert.deepEqual(pictures.sections.map((s) => s.picture), ['atlas-tree', undefined, undefined, undefined, undefined]);
  assert.ok(!('extra' in g));
});
test('passives beside a build travel in a link', () => {
  const ids = [0, 7, 255, 256, 65535, 31707];
  assert.deepEqual(readIdsParam(idsParam(ids)), ids);
  assert.match(idsParam(ids), /^[\w-]+$/);
  assert.deepEqual([readIdsParam(null), readIdsParam(''), readIdsParam('***'), readIdsParam(idsParam([5, 5, 6])), readIdsParam(idsParam(ids), 2)], [[], [], [], [5, 6], [0, 7]]);
});
test('a stage keeps its second weapon set passives, and only real ones', () => {
  const stage = (second: unknown) => cleanGuide({ stages: [{ name: 'S', second }] })!.stages[0];
  assert.deepEqual(stage([5, 7, 5, -1, 2.5, '9', 70000, null, 0]).second, [5, 7, 0]);
  assert.ok(!('second' in stage([])) && !('second' in stage('5')));
  assert.equal(stage(Array.from({ length: 500 }, (_, i) => i)).second!.length, 60);
  assert.deepEqual(readGuideFile(guideFile({ ...emptyGuide(), title: 'T', stages: [stage([3, 4])] })).stages[0].second, [3, 4]);
});
test('the weapon sets of a stage are kept apart, and the listed guides spend what their level allows', () => {
  const kept = cleanGuide({ stages: [{ name: 'S', first: [1, 2, 'x'], second: [3], third: [] }] })!.stages[0];
  assert.deepEqual([kept.first, kept.second, 'third' in kept], [[1, 2], [3], false]);
  const json = (f: string) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')), data = json('public/data/tree.json'), tree = new Tree(data);
  for (const [file, each] of [['blood-mage-forever-living-spark', 24], ['self-cast-comet-blood-mage', 14]] as const) for (const s of cleanGuide(json(`src/data/guides/${file}.guide.json`).guide)!.stages) {
    const used = spent(tree, fromSaved(tree, decodeBuild(s.b, data)!, s.first, s.second));
    assert.deepEqual([used.passive, used.sets[1], used.sets[2]], [s.level - 1 + 24, each, each]);
  }
});
test('links and videos', () => {
  assert.deepEqual([safeLink(' https://a.example/x '), safeLink('ftp://a.example'), safeLink('nothing'), safeLink(4)], ['https://a.example/x', '', '', '']);
  for (const link of ['https://www.youtube.com/watch?v=abcdefghijk&t=5', 'https://youtu.be/abcdefghijk?si=x', 'https://youtube.com/shorts/abcdefghijk', 'https://m.youtube.com/live/abcdefghijk']) assert.equal(videoId(link), 'abcdefghijk');
  for (const link of ['https://twitch.tv/videos/1', 'https://youtube.com/@someone', 'https://youtu.be/a"b', 'not a link']) assert.equal(videoId(link), null);
});
test('skills and lists typed as text', () => {
  const typed = 'Lightning Spear: Volt, Primal Armament\nHerald of Thunder';
  assert.equal(skillsText(guide.stages[0].skills), typed);
  assert.deepEqual(parseSkills(` ${typed} \n\n: nothing\nSpark:  a,, b ,c,d,e,f`), [...guide.stages[0].skills, { n: 'Spark', s: ['a', 'b', 'c', 'd', 'e'] }]);
  // A skill socketed in another is written under it with ">", and moves there when it was listed elsewhere.
  const held = [{ n: 'Comet', s: ['Echo'], in: 'Cast on Critical' }, { n: 'Spark', s: [] }, { n: 'Cast on Critical', s: ['Fluke'] }, { n: 'Arc', s: [], in: 'Gone' }];
  assert.equal(skillsText(held), 'Spark\nCast on Critical: Fluke\n> Comet: Echo\nArc');
  assert.deepEqual(parseSkills('> Lost\nSpark\nCast on Critical: Fluke\n > Comet: Echo'), [{ n: 'Lost', s: [] }, { n: 'Spark', s: [] }, { n: 'Cast on Critical', s: ['Fluke'] }, { n: 'Comet', s: ['Echo'], in: 'Cast on Critical' }]);
  assert.deepEqual(cleanGuide({ stages: [{ skills: [{ n: 'Comet', s: [], in: ' Cast on Critical ' }, { n: 'Arc', s: [], in: 5 }] }] })!.stages[0].skills, [{ n: 'Comet', s: [], in: 'Cast on Critical' }, { n: 'Arc', s: [] }]);
  assert.equal(skillsParam(held), 'Spark~Cast on Critical_Fluke~_Comet_Echo~Arc');
  assert.deepEqual(readSkillsParam('_Lost~Spark~Cast on Critical_Fluke~_Comet_Echo_b_c', 12, 2), [{ n: 'Lost', s: [] }, { n: 'Spark', s: [] }, { n: 'Cast on Critical', s: ['Fluke'] }, { n: 'Comet', s: ['Echo', 'b'], in: 'Cast on Critical' }]);
  assert.deepEqual(parseLines('- Fast\n\n* Cheap \nTanky'), ['Fast', 'Cheap', 'Tanky']);
});
test('written text becomes paragraphs, headings and lists', () => {
  assert.deepEqual(blocks(guide.sections[0].body), [{ k: 'p', t: 'Throw.\nRun.' }, { k: 'h', t: 'Bosses' }, { k: 'list', items: ['Stand still', 'Throw more'] }]);
  assert.deepEqual(blocks('- a\n\n- b\ntext'), [{ k: 'list', items: ['a'] }, { k: 'list', items: ['b'] }, { k: 'p', t: 'text' }]);
  assert.deepEqual(blocks('  \n'), []);
});
test('what a guide still lacks', () => {
  assert.equal(missing(emptyGuide()).must.length, 2);
  const { must, nice } = missing(guide);
  assert.deepEqual([must, nice], [[], ['Add an earlier stage, so readers can follow the build while levelling.']]);
});
test('a description for a video', () => {
  const lines = describe(guide, 'Amazon', 'https://site.example/guide');
  assert.ok(lines.startsWith('Lightning Spear: Zero to Endgame! (Amazon), by Ana\n\nFast.\n\nFull guide with passive tree, skills and gear: https://site.example/guide'));
  assert.ok(lines.includes('- Lightning Spear: Volt, Primal Armament') && lines.endsWith('Written for patch 1.0.'));
});

test('every guide picture has its file', () => {
  for (const name of Object.keys(GUIDE_PICTURES)) assert.ok(existsSync(new URL(`../public/guides/${name}.webp`, import.meta.url)), name);
});

test('sections whose headings start the same way share one part', () => {
  const s = (title: string) => ({ title, body: title });
  const names = (titles: string[]) => partsOf(titles.map(s)).map((p) => [p.title, ...p.of.map((x) => x.tab)]);
  assert.deepEqual(names(['Mana', 'Crafting: Overview', 'Crafting: Ring', 'Abyss']), [['Mana', 'Mana'], ['Crafting', 'Overview', 'Ring'], ['Abyss', 'Abyss']]);
  assert.deepEqual(names(['Crafting: Ring', 'Mana', 'Crafting: Belt']), [['Crafting: Ring', 'Ring'], ['Mana', 'Mana'], ['Crafting: Belt', 'Belt']]);
  assert.deepEqual(names(['', '', 'At 10:30', 'At 10:40', ': x']).map((n) => n[0]), ['', '', 'At 10:30', 'At 10:40', ': x']);
});
test('lines that start with a number are steps', () => {
  assert.deepEqual(blocks('1. Buy\n2. Use\n- Note\n\n30 bases'), [{ k: 'steps', items: ['Buy', 'Use'] }, { k: 'list', items: ['Note'] }, { k: 'p', t: '30 bases' }]);
});

test('only links to the official site are links', () => {
  const u = 'https://www.pathofexile.com/trade2/search/poe2/X%20Y?q=%7B%22a%22%3A1%7D';
  assert.deepEqual(links(`Buy: [tier 15](${u}) now`), ['Buy: ', { t: 'tier 15', u }, ' now']);
  for (const bad of ['[a](https://example.com/)', '[a](http://www.pathofexile.com/)', '[a](javascript:alert(1))', '[a](https://www.pathofexile.com.example.com/)', '[a](https://www.pathofexile.com@example.com/)', 'plain']) assert.deepEqual(links(bad), [bad]);
});
