import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fits, gemArt, matches, refusal } from '../src/lib/socket.ts';
import { tidy, type SkillFile } from '../src/lib/skillInfo.ts';
import type { Gem } from '../src/lib/supports.ts';

const load = (f: string) => JSON.parse(readFileSync(new URL(`../public/data/${f}`, import.meta.url), 'utf8'));
const gems: Gem[] = load('gems.json'), open = (f: string): SkillFile => tidy(load(`skills/${f}.json`)), support = (n: string) => gems.find((g) => g.t === 'support' && g.n === n)!;

test('support rules are read with the operator last', () => {
  const types = new Set(['Spell', 'Hit']);
  assert.deepEqual([matches(['Hit', 'Spell', 'AND'], types), matches(['Attack', 'Spell', 'AND'], types), matches(['Attack', 'Hit'], types), matches(['Attack', 'NOT'], types), matches(undefined, types)], [true, false, true, true, false]);
  const arc = open('arc').parts;
  assert.deepEqual([fits(support('Controlled Destruction'), arc[0].types), fits(support('Brutality I'), ['Buff'])], [true, false]);
  assert.deepEqual([refusal(support('Brutality I'), arc, [support('Brutality II')]), refusal(support('Controlled Destruction'), arc, [support('Controlled Destruction')]), refusal(support('Controlled Destruction'), arc, [])],
    ['Another rank of Brutality is in a socket', 'Already in a socket', '']);
});

test('gem pictures', () => {
  assert.equal(gemArt({ i: 'SkillIcons/4k/SorceressArc' }), 'https://repoe-fork.github.io/poe2/Art/2DArt/SkillIcons/4k/SorceressArc.webp');
  assert.equal(gemArt({}), undefined);
  assert.ok(gems.filter((g) => g.i).length > 1200 && gems.filter((g) => g.t === 'support' && g.s?.length).length > 600);
});
