import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildFilter, freshFilter, GEAR, PRESETS, steps, usePreset, type Preset } from '../src/lib/filter.ts';
import { CLASSES, factsOf, judge, meets, readFilter, type Facts } from '../src/lib/filterRead.ts';
import { sideBySide, stackFor, worthStopping } from '../src/lib/pickup.ts';
const load = (f: string) => JSON.parse(readFileSync(new URL('../public/data/' + f, import.meta.url), 'utf8'));
const NAMES = new Set<string>(load('names.json'));
const drop = (cls: string, base: string, more: Partial<Facts> = {}): Facts => ({ cls, base, rarity: 'currency', area: 80, level: 80, quality: 0, sockets: 0, stack: 1, waystone: 0, gem: 0, corrupted: false, twice: false, mirrored: false, identified: true, ...more });
const TRADED = [['Divine Orb', 300, 9000], ['Exalted Orb', 1, 0], ['Chaos Orb', 15, 9000], ['Orb of Augmentation', 0.01, 50], ['Regal Orb', 0.02, 0.1], ["Mórrigan's Insight", 70, 500], ['Uncut Skill Gem (Level 19)', 40, 900], ['Uncut Skill Gem (Level 2)', 0.01, 90], ['Uncut Support Gem (Level 5)', 12, 90]].map(([n, p, v]) => ({ n: n as string, c: '', p: p as number, v: v as number, h: [] }));
test('every filter this site can write is valid and does what it says', () => {
  for (const preset of Object.keys(PRESETS) as Preset[]) for (const style of ['classic', 'clear'] as const) for (const rares of ['all', 'mine', 'none'] as const) {
    const o = { ...usePreset(freshFilter(), preset), style, rares, show: ['Chaos Orb', 'Uncut Skill Gem (Level 2)'], hide: ['Regal Orb'] };
    const { blocks, problems } = readFilter(buildFilter(TRADED, o, 300, { league: 'L', when: 'now' }), NAMES);
    assert.deepEqual(problems, []);
    const see = (f: Facts) => judge(blocks, f).hit?.type ?? 'Show';
    assert.deepEqual(['Divine Orb', 'Exalted Orb', 'Chaos Orb', 'Regal Orb'].map((n) => see(drop('Stackable Currency', n))), ['Show', 'Show', 'Show', 'Hide']);
    assert.equal(see(drop('Uncut Skill Gems', 'Uncut Skill Gem (Level 2)', { gem: 2 })), 'Show', 'own list wins');
    assert.equal(see(drop('Rings', 'Ruby Ring', { rarity: 'unique' })), 'Show');
    assert.equal(see(drop('Quest Items', 'Anything')), 'Show');
    assert.equal(see(drop('Helmets', 'X', { rarity: 'rare' })), rares === 'all' ? 'Show' : 'Hide');
    assert.equal(see(drop('Rings', 'X', { rarity: 'rare' })), rares === 'none' ? 'Hide' : 'Show');
    for (const f of [drop('Helmets', 'X', { rarity: 'normal' }), drop('Stackable Currency', 'Orb of Augmentation'), drop('Stackable Currency', 'Gold'), drop('Waystones', 'Waystone (Tier 1)', { rarity: 'normal', waystone: 1 }), drop('Life Flasks', 'X', { rarity: 'magic' })]) assert.equal(see({ ...f, area: 40 }), 'Show', `${f.base} while levelling`);
  }
  const strict = readFilter(buildFilter(TRADED, usePreset(freshFilter(), 'steady'), 300, { league: 'L', when: 'now' })).blocks, look = (f: Facts) => judge(strict, f).hit?.type;
  assert.deepEqual([look(drop('', 'Orb of Augmentation')), look(drop('', 'Orb of Augmentation', { stack: 100 })), look(drop('', 'Regal Orb'))], ['Hide', 'Hide', 'Show'], 'barely traded items are never hidden');
  assert.deepEqual([look(drop('Stackable Currency', 'Gold', { stack: 299 })), look(drop('Stackable Currency', 'Gold', { stack: 300 }))], ['Hide', 'Show']);
  assert.ok(GEAR.every((c) => CLASSES.includes(c)));
  assert.deepEqual(steps({ ...freshFilter(), prices: { top: null, high: 9, mid: null, floor: 0 } }, 345.4), { top: 340, high: 9, mid: 10, floor: 0 });
  const stacks = readFilter(buildFilter([{ n: 'Chaos Orb', c: '', p: 0.4, v: 900, h: [] }], { ...freshFilter(), prices: { top: null, high: null, mid: null, floor: 1 } }, 300, { league: '', when: '' })).blocks;
  assert.deepEqual([1, 2, 3].map((stack) => judge(stacks, drop('', 'Chaos Orb', { stack })).hit?.type), ['Hide', 'Hide', 'Show']);
});
test('a Divine Orb reaches the top step in any league', () => {
  for (const d of [0.5, 3, 21.5, 99.9, 140.2, 345.4, 1575]) { const { top } = steps(freshFilter(), d); assert.ok(top <= d && top > d * 0.9, `${d}: ${top}`); }
});
test('filter mistakes', () => {
  const bad = (body: string) => readFilter(`Show # x\n\t${body}`, NAMES).problems.map((p) => p.line);
  for (const ok of ['Rarity <= Magic', 'BaseType "Rune" "Idol"', 'Class "Shields"', 'SetFontSize 45', 'MinimapIcon -1', 'PlayEffect Red Temp', 'PlayAlertSound 3 300', 'SetTextColor 1 2 3 255 # note "quoted"', 'Continue', 'Sockets >= 2']) assert.deepEqual(bad(ok), [], ok);
  for (const no of ['Class == "Shields"', 'BaseType == "Ancient Greatblade"', 'BaseType "Greatbladeish"', 'SetFontSize 60', 'SetTextColor 1 2', 'SetTextColor 1 2 300', 'PlayEffect Teal', 'PlayAlertSound 17 10', 'MinimapIcon 3 Red Star', 'ItemLvl 3', 'BaseType', 'BaseType == "Chaos Orb']) assert.deepEqual(bad(no), [2], no);
  assert.equal(readFilter('SetFontSize 3').problems.length, 2);
});
test('matching items to rules', () => {
  const ring = factsOf('Item Class: Rings\nRarity: Magic\nHale Ruby Ring of Warmth\n--------\nQuality: +12% (augmented)\n--------\nSockets: S S\n--------\nItem Level: 79\n--------\nCorrupted', 80, NAMES);
  assert.deepEqual([ring.base, ring.quality, ring.sockets, ring.level, ring.corrupted], ['Ruby Ring', 12, 2, 79, true]);
  assert.equal(factsOf('Item Class: Waystones\nRarity: Normal\nWaystone (Tier 15)\n--------\nItem Level: 80', 80).waystone, 15);
  const is = (key: string, value: string) => meets({ key, value, line: 1 }, ring);
  for (const [k, v] of [['Rarity', '<= Magic'], ['Rarity', 'Normal Magic'], ['BaseType', '"Ruby"'], ['Class', '== "Rings"'], ['ItemLevel', '>= 79'], ['Corrupted', 'True'], ['Mirrored', 'False'], ['ItemLevel', '!= 3']]) assert.equal(is(k, v), true, `${k} ${v}`);
  for (const [k, v] of [['Rarity', 'Rare'], ['BaseType', '== "Ruby"'], ['Class', '"Boots"'], ['ItemLevel', '80'], ['Corrupted', 'False']]) assert.equal(is(k, v), false, `${k} ${v}`);
  assert.equal(is('HasExplicitMod', '"Hale"'), null);
  const v = judge(readFilter('Show\nWidth 1\nShow\nClass "Rings"\nSetFontSize 20\nSetTextColor 1 1 1\nContinue\nHide\nRarity Magic\nSetFontSize 30').blocks, ring);
  assert.deepEqual([v.hit?.type, v.styles.length, v.unsure.length, v.look.SetFontSize, v.look.SetTextColor], ['Hide', 1, 1, '30', '1 1 1']);
});
test('pickups and leagues', () => {
  assert.deepEqual([worthStopping(3600, 2), worthStopping(0, 2), stackFor(0.4, 1), stackFor(5, 1)], [2, 0, 3, 1]);
  const a = { divine: 300, items: [{ n: 'X', p: 30, v: 1 }, { n: 'Y', p: 1, v: 1 }] }, b = { divine: 100, items: [{ n: 'X', p: 20, v: 1 }] };
  assert.deepEqual([sideBySide(a, b, 'exalted')[0].ratio, sideBySide(a, b, 'divine')[0].ratio, sideBySide(a, { ...b, divine: null }, 'divine')], [1.5, 0.5, []]);
});
