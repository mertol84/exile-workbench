import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { baseFinder, cardOf, gemIcon, glyphOf, iconFinder, runeIcon, type BaseStats } from '../src/lib/card.ts';
import type { Gear } from '../src/lib/pob.ts';

const stats: BaseStats = JSON.parse(readFileSync(new URL('../public/data/base-stats.json', import.meta.url), 'utf8')), find = baseFinder(stats);
const gear = (g: Partial<Gear>): Gear => ({ slot: 'Helmet', name: 'Item', base: '', rarity: 'rare', lines: [], res: { fire: 0, cold: 0, lightning: 0, chaos: 0 }, ...g });
const prop = (g: Gear, label: string) => cardOf(g, find).props.find((p) => p.label === label);

test('bases are found by name, and inside magic names', () => {
  assert.deepEqual([find({ name: 'Doom Shell', base: 'Warlord Cuirass' })?.cls, find({ name: 'Sturdy Warlord Cuirass of the Fox', base: '' })?.base.n, find({ name: 'Nothing', base: '' })], ['Body Armour', 'Warlord Cuirass', undefined]);
  assert.deepEqual([glyphOf('Weapon 1', 'Crossbow'), glyphOf('Weapon 2', 'Focus'), glyphOf('Ring 2'), glyphOf('Weapon 2'), glyphOf('Charm 1'), glyphOf('Trinket')], ['crossbow', 'focus', 'ring', 'shield', 'charm', 'item']);
});

test('item cards work out defences from the base, the item\'s own modifiers and quality', () => {
  const base = stats['Body Armours'].find((b) => b.n === 'Warlord Cuirass')!;
  const plain = gear({ slot: 'Body Armour', base: base.n });
  assert.deepEqual(prop(plain, 'Armour'), { label: 'Armour', value: base.ar!.toLocaleString('en'), changed: false });
  const made = gear({ slot: 'Body Armour', base: base.n, quality: 20, req: 70, lines: ['+100 to Armour', '50% increased Armour and Evasion', '10% increased Armour', '30% increased Energy Shield', '+80 to maximum Life', 'Corrupted'], kinds: ['', '', 'rune', '', '', ''] });
  const card = cardOf(made, find);
  assert.equal(prop(made, 'Armour')!.value, Math.round((base.ar! + 100) * 1.6 * 1.2).toLocaleString('en'));
  assert.deepEqual([card.cls, card.glyph, card.props.map((p) => p.label), card.marks, card.runes, card.mods.length], ['Body Armour', 'body', ['Quality', 'Armour'], ['Corrupted'], ['10% increased Armour'], 4]);
  assert.match(card.requires, new RegExp(`^Level 70, ${base.r[1]} Str$`));
  // Numbers spelled out in the code win over the estimate.
  assert.equal(prop({ ...made, stated: { ar: 999 } }, 'Armour')!.value, '999');
  // The same lines on a ring are not the ring's own, so nothing is worked out.
  assert.deepEqual(cardOf(gear({ slot: 'Ring 1', base: 'Ruby Ring', lines: ['50% increased Armour'] }), find).props, []);
});

test('item cards work out weapon damage', () => {
  const base = stats['One Hand Swords'].find((b) => b.n === 'Broadsword')!, [lo, hi] = base.d!;
  const sword = gear({ slot: 'Weapon 1', base: base.n, quality: 10, lines: ['Adds 5 to 10 Physical Damage', '100% increased Physical Damage', 'Adds 3 to 7 Fire Damage', '10% increased Attack Speed', '+1.5% to Critical Hit Chance', 'Adds 1 to 2 Cold damage to Attacks'] });
  assert.equal(prop(sword, 'Physical Damage')!.value, `${Math.round((lo + 5) * 2.2)}-${Math.round((hi + 10) * 2.2)}`);
  assert.deepEqual([prop(sword, 'Fire Damage'), prop(sword, 'Cold Damage')], [{ label: 'Fire Damage', value: '3-7', changed: true, tint: 'fire' }, undefined]);
  assert.deepEqual([prop(sword, 'Attacks per Second')!.value, prop(sword, 'Critical Hit Chance')!.value], [(base.aps! * 1.1).toFixed(2), `${(base.cr! + 1.5).toFixed(2)}%`]);
  // Without base data the card still lists the lines.
  assert.deepEqual(cardOf(sword).props, [{ label: 'Quality', value: '+10%', changed: true }]);
});

test('item pictures are found by unique name, then by base', () => {
  const icon = iconFinder({ at: 'https://art.example/', bases: { 'Tower Shield': 'Shields/Tower 1', 'Tawhoan Tower Shield': 'Shields/Tower9', 'Imperial Greathelm': 'Helmets/Str8' }, uniques: { Abyssus: 'Helmets/Uniques/Abyssus' } });
  const of = (rarity: string, name: string, base = '') => icon({ rarity, name, base });
  assert.deepEqual([of('unique', 'Abyssus', 'Imperial Greathelm'), of('unique', 'Unknown', 'Imperial Greathelm'), of('rare', 'Abyssus', 'Imperial Greathelm'), of('magic', 'Sturdy Tawhoan Tower Shield of the Fox'), of('magic', 'Old Tower Shield'), of('rare', 'Doom', 'Nothing')],
    ['https://art.example/Helmets/Uniques/Abyssus.webp', 'https://art.example/Helmets/Str8.webp', 'https://art.example/Helmets/Str8.webp', 'https://art.example/Shields/Tower9.webp', 'https://art.example/Shields/Tower%201.webp', undefined]);
});

test('gem pictures are found by name, whatever the rank', () => {
  const icons = { at: '', bases: {}, uniques: {}, art: 'https://art.example/', gems: { Spark: '2DItems/Gems/Spark', Pierce: '2DItems/Gems/Pierce Support' } };
  assert.deepEqual([runeIcon({ at: 'https://art.example/items/', bases: {}, uniques: {}, runes: { 'Iron Rune': 'Currency/Runes/Iron' } }, 'Iron Rune'), runeIcon(icons, 'Iron Rune')], ['https://art.example/items/Currency/Runes/Iron.webp', undefined]);
  assert.deepEqual([gemIcon(icons, 'Spark'), gemIcon(icons, 'Pierce II'), gemIcon(icons, 'Nothing'), gemIcon({ at: '', bases: {}, uniques: {} }, 'Spark')], ['https://art.example/2DItems/Gems/Spark.webp', 'https://art.example/2DItems/Gems/Pierce%20Support.webp', undefined, undefined]);
});
