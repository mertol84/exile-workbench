import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { linker, readable, search, tidy, type Term } from '../src/lib/glossary.ts';
import { ordered, shared, twins, type ClassStart } from '../src/lib/classes.ts';
import { byClass, type Unique } from '../src/lib/uniques.ts';
import { against, around, flatXp, type MonsterLevel } from '../src/lib/monsters.ts';
import { find, gives, guide, sentence, type Socketable, type Use } from '../src/lib/currencyGuide.ts';

const load = (f: string) => JSON.parse(readFileSync(new URL('../public/data/' + f, import.meta.url), 'utf8'));
const terms = readable(load('glossary.json') as Term[]);
test('glossary: game marks are removed from every definition', () => {
  assert.equal(tidy({ t: 'Cold Rune', d: "<<ExpedRuneCold>><rgb(1,2,3)>{Cold Rune}\r\n<font:'fontin'>{<rgb(1,2,3)>{Monsters gain:}}\r\n<rgb(1,2,3)>{Extra Cold Damage}" }).d, 'Monsters gain:\nExtra Cold Damage');
  assert.equal(tidy({ t: 'X', d: 'marked with (<<support_context_attack>>), or <<support_context_spell>>).' }).d, 'marked with an attack icon, or a spell icon.');
  for (const x of terms) assert.ok(x.d && !/[<>{}\r]|DNT/.test(x.d), x.t);
  assert.ok(terms.length > 850);
});
test('glossary: names come before mentions', () => {
  const list = [{ t: 'Heavy Stun', d: 'a' }, { t: 'Stun', d: 'b' }, { t: 'Daze', d: 'Builds up Stun' }, { t: 'Stun Threshold', d: 'c' }, { t: 'Ward', d: 'd' }];
  assert.deepEqual(search(list, ' stun ').map((f) => [f.term.t, f.named]), [['Stun', true], ['Stun Threshold', true], ['Heavy Stun', true], ['Daze', false]]);
  assert.deepEqual(search(list, '  '), []);
});
test('glossary: links keep the text and mark the longest term once', () => {
  const list = [{ t: 'Life', d: '' }, { t: 'Low Life', d: '' }, { t: 'Ward', d: 'On Low Life, Life and life. Low Life again. Warding.' }], parts = linker(list)(list[2]);
  assert.deepEqual(parts.filter((p) => p.to).map((p) => p.to), ['Low Life', 'Life']);
  const link = linker(terms);
  for (const x of terms) assert.equal(link(x).map((p) => p.text).join(''), x.d);
});
test('class compare', () => {
  const all = load('classes.json') as ClassStart[], by = (n: string) => all.find((c) => c.n === n)!;
  assert.equal(ordered(all, 'str')[0].n, 'Warrior');
  assert.deepEqual(twins(all, by('Witch')), ['Sorceress']);
  assert.deepEqual(twins(all, by('Warrior')), []);
  assert.equal(shared(all, (c) => c.str), null);
  assert.equal(shared([], () => 1), null);
});
test('unique list groups by class and searches names', () => {
  const all = load('uniques.json') as Unique[], groups = byClass(all);
  assert.equal(groups.reduce((n, g) => n + g.names.length, 0), all.length);
  assert.ok(byClass(all, 'aegis aur').some((g) => g.name === 'Shields' && g.names.includes('Aegis Aurora')));
  assert.deepEqual(byClass(all, '', 'Focii').map((g) => g.name), ['Foci']);
  assert.deepEqual(byClass(all, 'no such unique'), []);
});
test('monster levels', () => {
  const all = load('monsters.json') as MonsterLevel[];
  assert.deepEqual(around(all, 1).map((m) => m.l), [1, 2, 3, 4, 6, 11]);
  assert.deepEqual(around(all, 100).map((m) => m.l), [90, 95, 97, 98, 99, 100]);
  assert.deepEqual([against(150, 100), against(50, 100), against(100, 100), against(0, 100), against(5, 0)], [50, -50, 0, null, null]);
  assert.equal(flatXp(all)?.to, 99);
  assert.equal(flatXp(all.slice(0, 50)), null);
});
test('currency guide', () => {
  assert.equal(sentence('Adds quality on a ring or amulet Replaces other quality types'), 'Adds quality on a ring or amulet. Replaces other quality types');
  assert.equal(sentence('Adds an item to an equippable item Item drops after killing {0} monsters'), 'Adds an item to an equippable item. Item drops after killing a number of monsters');
  assert.deepEqual(gives({ n: 'R', o: [{ slot: 'All', s: ['+9 to Dexterity'] }, { slot: 'Armour', s: [], b: ['+20 to maximum Life'] }] }), ['Any item: +9 to Dexterity', 'Armour, bonded: +20 to maximum Life']);
  const rows = guide(load('uses.json') as Use[], load('runes.json') as Socketable[]);
  for (const r of rows) { assert.ok(!/[{}<>]/.test(r.d), r.n); if (r.c === 'Socketables') assert.ok(r.gives.length, r.n); }
  const { priced, rest } = find(rows, 'exalted orb', '', ['Divine Orb', 'Omen of Dextral Exaltation', 'Exalted Orb']);
  assert.deepEqual(priced.map((r) => r.n), ['Exalted Orb', 'Omen of Dextral Exaltation']);
  assert.ok(rest.length && rest.every((r) => !['Exalted Orb', 'Divine Orb'].includes(r.n)));
  assert.ok(find(rows, '', 'Omens', []).rest.every((r) => r.c === 'Omens'));
});
