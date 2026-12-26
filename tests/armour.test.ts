import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ahead, armourOf, defencesIn } from '../src/lib/armour.ts';
const item = (stats: string, cls = 'Body Armours') => `Item Class: ${cls}\r\nRarity: Rare\r\nDoom Shell\r\nWarlord Cuirass\r\n--------\r\n${stats}\r\n--------\r\nItem Level: 80\r\n--------\r\n+50 to Armour\r\n40% increased Armour`;
test('defences are read and raised to 20% quality', () => {
  const r = armourOf(item('Quality: +10% (augmented)\nArmour: 1,100 (augmented)\nEnergy Shield: 55 (augmented)'));
  assert.deepEqual([r.name, r.quality, r.now.armour, r.at20.armour, r.at20.shield, r.at20.evasion], ['Doom Shell', 10, 1100, 1200, 60, 0]);
});
test('quality above 20% stays, and block chance never changes', () => {
  const r = armourOf(item('Quality: +25% (augmented)\nBlock chance: 26%\nEvasion Rating: 100\nRunic Ward: 200', 'Bucklers'));
  assert.deepEqual(r.at20, { armour: 0, evasion: 100, shield: 0, ward: 200, block: 26 });
  assert.equal(armourOf(item('Block chance: 26%\nArmour: 100')).at20.block, 26);
});
test('modifier lines are not mistaken for defences', () => {
  assert.throws(() => armourOf('Item Class: Rings\nRarity: Rare\nDoom Loop\nRuby Ring\n--------\n+50 to Armour\n20% increased Energy Shield'), /no defences/);
  assert.throws(() => armourOf('hello'), /does not look like an item/);
});
test('each piece is ahead in what it has more of', () => {
  const a = armourOf(item('Armour: 100\nEnergy Shield: 50')), b = armourOf(item('Quality: +20%\nArmour: 110\nEvasion Rating: 5'));
  const { first, second, of } = ahead(a, b);
  assert.deepEqual([first.map((d) => d.key), second.map((d) => d.key), of], [['armour', 'shield'], ['evasion'], 3], 'more at 20% quality, though less now');
  assert.deepEqual(defencesIn([a]).map((d) => d.key), ['armour', 'shield']);
});
