import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildFilter, changes, decodeFilter, encodeFilter, fit, freshFilter, GEAR, lookLines, PRESETS, rank, rankPrice, steps, tidyFilter, usePreset, type FilterOptions, type Preset } from '../src/lib/filter.ts';
import { CLASSES, factsOf, judge, meets, readFilter, type Facts } from '../src/lib/filterRead.ts';
import { sideBySide, stackFor, worthStopping } from '../src/lib/pickup.ts';
const load = (f: string) => JSON.parse(readFileSync(new URL('../public/data/' + f, import.meta.url), 'utf8'));
const NAMES = new Set<string>(load('names.json'));
const drop = (cls: string, base: string, more: Partial<Facts> = {}): Facts => ({ cls, base, rarity: 'currency', area: 80, level: 80, quality: 0, sockets: 0, stack: 1, waystone: 0, gem: 0, corrupted: false, twice: false, mirrored: false, identified: true, armour: 0, evasion: 0, shield: 0, tier: 0, ...more });
const TRADED = [['Divine Orb', 300, 9000], ['Exalted Orb', 1, 0], ['Chaos Orb', 15, 9000], ['Orb of Augmentation', 0.01, 50], ['Regal Orb', 0.02, 0.1], ["Mórrigan's Insight", 70, 500], ['Uncut Skill Gem (Level 19)', 40, 900], ['Uncut Skill Gem (Level 2)', 0.01, 90], ['Uncut Support Gem (Level 5)', 12, 90]].map(([n, p, v]) => ({ n: n as string, c: '', p: p as number, v: v as number, h: [] }));
test('every filter this site can write is valid and does what it says', () => {
  for (const preset of Object.keys(PRESETS) as Preset[]) for (const style of ['classic', 'clear', 'calm'] as const) for (const rares of ['all', 'mine', 'none'] as const) {
    const o = tidyFilter({ ...usePreset(freshFilter(), preset), style, rares, show: ['Chaos Orb', 'Uncut Skill Gem (Level 2)'], hide: ['Regal Orb'] });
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
const write = (c: Partial<FilterOptions>, items = TRADED) => readFilter(buildFilter(items, { ...usePreset(freshFilter(), 'strict'), ...c }, 300, { league: 'L', when: 'now' }), NAMES);
test('gear rules follow the types, defences and levels chosen', () => {
  const { blocks, problems } = write({ classes: ['Helmets', 'Bows'], defences: ['e', 's'], craft: 82, rareTier: 4, outgrown: true });
  assert.deepEqual(problems, []);
  const see = (f: Facts) => judge(blocks, f).hit?.type ?? 'Show', rare = (cls: string, more: Partial<Facts> = {}) => drop(cls, 'X', { rarity: 'rare', ...more });
  assert.deepEqual([see(rare('Helmets', { shield: 80 })), see(rare('Helmets', { evasion: 80, shield: 80 })), see(rare('Helmets', { armour: 200 })), see(rare('Helmets', { armour: 200, shield: 80 })), see(rare('Bows')), see(rare('Boots', { shield: 80 }))],
    ['Show', 'Show', 'Hide', 'Hide', 'Show', 'Hide'], 'only the defences worn');
  assert.deepEqual([see(rare('Boots', { identified: false, tier: 4 })), see(rare('Boots', { identified: false, tier: 3 }))], ['Show', 'Hide'], 'good unidentified rares are kept');
  assert.deepEqual([82, 81].map((level) => see(drop('Bows', 'X', { rarity: 'magic', level }))), ['Show', 'Hide'], 'bases to craft on');
  assert.deepEqual([see(drop('Helmets', 'X', { rarity: 'normal', level: 83, armour: 200 })), see(drop('Spears', 'X', { rarity: 'normal', sockets: 3 }))], ['Hide', 'Show']);
  const flask = (base: string, area: number, more: Partial<Facts> = {}) => see(drop('Life Flasks', base, { rarity: 'normal', area, ...more }));
  assert.deepEqual([flask('Lesser Life Flask', 14), flask('Lesser Life Flask', 15), flask('Lesser Life Flask', 15, { quality: 5 }), flask('Ultimate Life Flask', 60), flask('Ultimate Life Flask', 70)], ['Show', 'Hide', 'Show', 'Show', 'Hide']);
  assert.equal(write({ classes: ['Helmets'], defences: [] }).blocks.some((b) => b.conditions.some((c) => /^Base(Armour|Evasion|EnergyShield)$/.test(c.key))), false, 'no defence chosen means any');
});
test('your own steps, looks and rules end up in the filter', () => {
  const o: Partial<FilterOptions> = { tiers: { 'Orb of Augmentation': 'top', 'Divine Orb': 'hide', 'Uncut Skill Gem (Level 19)': 'hide', 'Uncut Skill Gem (Level 2)': 'mid' }, looks: { top: { text: '1 2 3', sound: 9, beam: 'Pink', shape: 'Moon', size: 20 } }, volume: 120, scale: 115,
    custom: 'Show # mine\n\tBaseType == "Chaos Orb"\n\tSetFontSize 13' };
  const { blocks, problems } = write(o), of = (f: Facts) => judge(blocks, f);
  assert.deepEqual(problems, []);
  const aug = of(drop('Stackable Currency', 'Orb of Augmentation'));
  assert.deepEqual([aug.hit?.type, aug.look.SetTextColor, aug.look.PlayAlertSound, aug.look.PlayEffect, aug.look.MinimapIcon, aug.look.SetFontSize], ['Show', '1 2 3', '9 120', 'Pink', '0 Pink Moon', '23']);
  assert.deepEqual([of(drop('', 'Divine Orb', { area: 5 })).hit?.type, of(drop('', 'Uncut Skill Gem (Level 19)', { gem: 19, area: 5 })).hit?.type, of(drop('', 'Uncut Skill Gem (Level 2)', { gem: 2 })).hit?.type], ['Hide', 'Hide', 'Show']);
  assert.equal(of(drop('', 'Chaos Orb')).look.SetFontSize, '13', 'own rules come first');
  assert.deepEqual(lookLines({ ...freshFilter(), sound: false, beams: false }, 'top').map((l) => l.split(' ')[0]), ['SetFontSize', 'SetTextColor', 'SetBorderColor', 'SetBackgroundColor']);
  assert.ok(lookLines({ ...freshFilter(), scale: 130 }, 'top')[0] === 'SetFontSize 45' && lookLines({ ...freshFilter(), volume: 0 }, 'top').every((l) => !l.startsWith('PlayAlertSound')));
});
test('ranking, saved settings and links', () => {
  assert.deepEqual([rankPrice({ p: 90, h: [1, 10, 11, 12, 90] }, true), rankPrice({ p: 90, h: [1, 10, 11, 12, 90] }, false), rankPrice({ p: 5, h: [null, 4] }, true), rankPrice({ p: 5, h: [8, 2, 4, 6] }, true)], [11.5, 90, 5, 5]);
  const o = freshFilter(), before = rank(TRADED, o, 300), after = rank(TRADED.map((i) => (i.n === 'Chaos Orb' ? { ...i, p: 80 } : i)), o, 300);
  assert.deepEqual(changes(Object.fromEntries(before.map((r) => [r.n, r.tier])), after), [{ n: 'Chaos Orb', from: 'mid', to: 'high', up: true }]);
  assert.ok(!before.some((r) => r.n.startsWith('Uncut Support')));
  const old = tidyFilter({ preset: 'strict', show: ['Chaos Orb'], hide: ['Regal Orb', 'Chaos Orb'], classes: ['Rings', 'Nonsense'], style: 'odd', gold: 'lots', looks: { top: { text: '300 0 0', size: 99, beam: 'Teal' }, low: { back: '1 2 3' } }, tiers: { 'A "quote"': 'top', X: 'nope', 'Uncut Support Gem (Level 5)': 'hide' } });
  assert.deepEqual([old.tiers, old.classes, old.style, old.gold, old.looks, old.craft, old.calm], [{ 'Chaos Orb': 'high', 'Regal Orb': 'hide' }, ['Rings'], 'classic', 1000, { top: { size: 45 }, low: { back: '1 2 3' } }, 82, true]);
  const mine = tidyFilter({ ...usePreset(freshFilter(), 'harsh'), tiers: { 'Mórrigan\u2019s Insight': 'top' }, custom: 'Hide\n\tBaseType "Rune" # ünï', defences: ['s'], looks: { gear: { shape: '' } } });
  assert.deepEqual(decodeFilter(encodeFilter(mine)), mine);
  assert.ok(encodeFilter(freshFilter()).length < 8);
  assert.deepEqual([decodeFilter('!!!'), decodeFilter('W10'), decodeFilter(encodeFilter(freshFilter()))], [null, null, freshFilter()]);
  assert.deepEqual(tidyFilter(null), freshFilter());
  const gearData = load('gear.json');
  assert.deepEqual(fit(['Tasalian Greaves', 'Hale Sekhema Sandals of the Fox', 'Fanatic Bow', 'Ruby Ring', 'Nothing Real'], gearData), { classes: ['Boots', 'Bows', 'Rings'], defences: ['a', 's'] });
  assert.ok(Object.keys(gearData).every((c) => GEAR.includes(c)) && GEAR.every((c) => gearData[c]));
  const helm = factsOf('Item Class: Helmets\nRarity: Rare\nDoom Crown\nSoldier Greathelm\n--------\nArmour: 212 (augmented)\n--------\nItem Level: 80', 80), ask = (key: string, value: string) => meets({ key, value, line: 1 }, helm);
  assert.deepEqual([ask('BaseArmour', '> 0'), ask('BaseArmour', '0'), ask('BaseEvasion', '0'), ask('BaseEvasion', '> 0'), ask('BaseArmour', '>= 300'), ask('UnidentifiedItemTier', '>= 2')], [true, false, true, false, null, false]);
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
