import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// @ts-ignore: a plain script, run by the workflow
import { DIR, judge, kindOf } from '../scripts/guide-pr.mjs';
import { emptyGuide, guideFile } from '../src/lib/guide.ts';
import { encodeBuild } from '../src/lib/share.ts';

const tree = JSON.parse(readFileSync(new URL('../public/data/tree.json', import.meta.url), 'utf8'));
const b = encodeBuild({ cls: tree.classes[0].index, asc: null, nodes: new Set(), attrs: new Map() }, tree);
const good = guideFile({ ...emptyGuide(), title: 'A build', stages: [{ name: 'Endgame', level: 90, b, skills: [], gear: [], jewels: [], notes: '' }] });
/** A changed file. Names are inside the guides folder unless they start with a folder of their own. */
const file = (name: string, status = 'added', more = {}) => ({ filename: /^(src|\.github)\//.test(name) ? name : DIR + name, status, ...more });
/** Who first published each guide on the main branch. */
const owners: Record<string, string | null> = { 'taken.guide.json': 'Ana', 'old.guide.json': null };
const ask = (files: object[], author = 'ana', association = 'NONE', texts: Record<string, string> = {}) =>
  judge({ files, author, association, tree, ownerOf: async (p: string) => { const n = p.slice(DIR.length); return n in owners ? owners[n] : ''; }, read: async (p: string) => texts[p.slice(DIR.length)] ?? good });

test('a new guide, and its creator changing or removing it, pass', async () => {
  assert.deepEqual(await ask([file('mine.guide.json')]), { about: true, only: true, problems: [] });
  assert.deepEqual((await ask([file('taken.guide.json', 'modified')])).problems, []);
  assert.deepEqual((await ask([file('taken.guide.json', 'removed')], 'ana', 'NONE', { 'taken.guide.json': 'gone' })).problems, []);
  assert.deepEqual(await ask([file('src/pages/index.astro', 'modified')]), { about: false, only: false, problems: [] });
});
test('nobody else can change, remove, rename or take over a guide', async () => {
  for (const status of ['modified', 'removed', 'added']) assert.match((await ask([file('taken.guide.json', status)], 'bob')).problems[0], /published by `Ana`\. Only that account/);
  assert.match((await ask([file('old.guide.json', 'modified')], 'bob')).problems[0], /could not be worked out/);
  assert.match((await ask([file('new.guide.json', 'renamed', { previous_filename: DIR + 'taken.guide.json' })], 'bob')).problems[0], /renamed or moved/);
  assert.match((await ask([file('src/x.json', 'renamed', { previous_filename: DIR + 'taken.guide.json' })], 'bob')).problems.join(), /renamed or moved/);
});
test('only guide files, and only real guides, are accepted from strangers', async () => {
  const mixed = await ask([file('mine.guide.json'), file('.github/workflows/deploy.yml', 'modified')]);
  assert.deepEqual([mixed.only, mixed.problems.length], [false, 1]);
  assert.match(mixed.problems[0], /outside the guides folder/);
  for (const name of ['Mine.guide.json', 'deep/mine.guide.json', 'README.md', 'x.js']) assert.match((await ask([file(name)])).problems[0], /not a guide file name/, name);
  assert.match((await ask([file('a.json')], 'ana', 'NONE', { 'a.json': '{}' })).problems[0], /not a guide file from this site/);
  assert.match((await ask([file('a.json')], 'ana', 'NONE', { 'a.json': guideFile(emptyGuide()) })).problems[0], /Give the guide a title/);
  assert.match((await ask([file('a.json')], 'ana', 'NONE', { 'a.json': good.replace(b, 'AAAA') })).problems[0], /passives of the stage `Endgame` cannot be read/);
  assert.match((await ask([file('a.json')], 'ana', 'NONE', { 'a.json': 'x'.repeat(700_000) })).problems[0], /too large/);
  assert.match((await ask('abcdef'.split('').map((n) => file(`${n}.json`)))).problems[0], /at most 5/);
});
test('people who look after the site may change any guide', async () => {
  assert.deepEqual(await ask([file('taken.guide.json', 'modified'), file('README.md', 'modified'), file('src/pages/index.astro', 'modified')], 'bob', 'OWNER'), { about: true, only: false, problems: [] });
  assert.match((await ask([file('taken.guide.json', 'modified')], 'bob', 'COLLABORATOR', { 'taken.guide.json': '{}' })).problems[0], /not a guide file/);
});
test('the comment knows a removal from a publication', () => {
  assert.equal(kindOf([file('a.guide.json'), file('b.guide.json', 'modified')]), 'publish');
  assert.equal(kindOf([file('a.guide.json', 'removed'), file('src/pages/index.astro', 'modified')]), 'remove');
  assert.equal(kindOf([file('a.guide.json', 'removed'), file('b.guide.json')]), 'mixed');
});
