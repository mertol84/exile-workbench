import test from 'node:test';
import assert from 'node:assert/strict';
import { ModDB, ModList, createMod } from '../src/lib/calc/modStore.ts';
import { KeywordFlag, ModFlag } from '../src/lib/calc/flags.ts';

test('the modifier store adds, multiplies and rounds as Path of Building does', () => {
  const db = new ModDB();
  db.NewMod('Life', 'BASE', 100, 'a'); db.NewMod('Life', 'INC', 10, 'a'); db.NewMod('Life', 'INC', 15, 'b'); db.NewMod('Life', 'MORE', 20, 'a'); db.NewMod('Life', 'MORE', -50, 'b');
  assert.equal(db.Sum('BASE', undefined, 'Life') * (1 + db.Sum('INC', undefined, 'Life') / 100) * db.More(undefined, 'Life'), 100 * 1.25 * 0.6);
  db.NewMod('Damage', 'MORE', 13, 'a'); db.NewMod('Damage', 'MORE', 13, 'b');
  assert.equal(db.More(undefined, 'Damage'), 1.28); // 1.2769 rounded to two places
  db.NewMod('CritChance', 'OVERRIDE', 0, 'a');
  assert.equal(db.Override(undefined, 'CritChance'), 0); // 0 is a value, as in Lua
  assert.equal(db.Override(undefined, 'Missing'), undefined);
});
test('flags decide which modifiers answer a question', () => {
  const db = new ModDB();
  db.NewMod('Damage', 'INC', 10, 'a'); db.NewMod('Damage', 'INC', 20, 'a', ModFlag.Attack); db.NewMod('Damage', 'INC', 40, 'a', ModFlag.Attack | ModFlag.Sword);
  db.NewMod('Damage', 'INC', 5, 'a', 0n, KeywordFlag.Fire | KeywordFlag.Cold); db.NewMod('Damage', 'INC', 7, 'a', 0n, KeywordFlag.Fire | KeywordFlag.Cold | KeywordFlag.MatchAll);
  assert.equal(db.Sum('INC', undefined, 'Damage'), 10);
  assert.equal(db.Sum('INC', { flags: ModFlag.Attack | ModFlag.Hit }, 'Damage'), 30);
  assert.equal(db.Sum('INC', { flags: ModFlag.Attack | ModFlag.Sword | ModFlag.Weapon1H }, 'Damage'), 70);
  assert.equal(db.Sum('INC', { keywordFlags: KeywordFlag.Fire }, 'Damage'), 15);
  assert.equal(db.Sum('INC', { keywordFlags: KeywordFlag.Fire | KeywordFlag.Cold }, 'Damage'), 22);
});
test('tags scale a modifier or rule it out', () => {
  const db = new ModDB();
  db.actor.output = { Str: 47, Life: 1000 }; db.multipliers.Level = 90; db.multipliers.PowerCharge = 5;
  db.NewMod('Life', 'BASE', 5, 'a', { type: 'PerStat', stat: 'Str', div: 10 });
  db.NewMod('Life', 'BASE', 12, 'Base', { type: 'Multiplier', var: 'Level', base: 16 });
  assert.equal(db.Sum('BASE', undefined, 'Life'), 20 + 1096);
  db.NewMod('CritChance', 'INC', 10, 'a', { type: 'Multiplier', var: 'PowerCharge', limit: 3 }); db.NewMod('CritChance', 'INC', 10, 'a', { type: 'Multiplier', var: 'PowerCharge', limit: 25, limitTotal: true });
  assert.equal(db.Sum('INC', undefined, 'CritChance'), 30 + 25);
  db.NewMod('Armour', 'INC', 30, 'a', { type: 'Condition', var: 'Stationary' }); db.NewMod('Armour', 'INC', 9, 'a', { type: 'Condition', var: 'Stationary', neg: true });
  assert.equal(db.Sum('INC', undefined, 'Armour'), 9);
  db.conditions.Stationary = true;
  assert.equal(db.Sum('INC', undefined, 'Armour'), 30);
  db.NewMod('Condition:OnFire', 'FLAG', true, 'a'); db.NewMod('Armour', 'INC', 1, 'a', { type: 'Condition', varList: ['Missing', 'OnFire'] });
  assert.equal(db.Sum('INC', undefined, 'Armour'), 31);
  db.NewMod('Evasion', 'INC', 50, 'a', { type: 'SlotName', slotName: 'Helmet' }); db.NewMod('Evasion', 'INC', 4, 'a', { type: 'StatThreshold', stat: 'Life', threshold: 2000 });
  assert.deepEqual([db.Sum('INC', undefined, 'Evasion'), db.Sum('INC', { slotName: 'Helmet' }, 'Evasion'), db.Sum('INC', { slotName: 'Boots' }, 'Evasion')], [0, 50, 0]);
  db.NewMod('Speed', 'INC', 10, 'a', { type: 'SkillType', skillType: 1 }); db.NewMod('Speed', 'INC', 3, 'a', { type: 'SkillName', skillName: 'Spark' });
  assert.equal(db.Sum('INC', { skillTypes: { 1: true }, skillName: 'spark' }, 'Speed'), 13);
  db.NewMod('Res', 'BASE', 30, 'a', { type: 'Multiplier', var: 'PowerCharge', globalLimit: 100, globalLimitKey: 'k' }); db.NewMod('Res', 'BASE', 30, 'b', { type: 'Multiplier', var: 'PowerCharge', globalLimit: 100, globalLimitKey: 'k' });
  assert.equal(db.Sum('BASE', undefined, 'Res'), 100);
  assert.deepEqual(db.Tabulate('INC', undefined, 'Armour').map((t) => t.value), [30, 1]);
});
test('stores ask their parent too, and lists merge and replace', () => {
  const db = new ModDB(), list = new ModList(db);
  db.NewMod('Damage', 'INC', 10, 'Tree:1'); db.NewMod('Damage', 'MORE', 10, 'Tree:1'); db.multipliers.Rage = 4;
  list.NewMod('Damage', 'INC', 5, 'Item:Ring'); list.NewMod('Damage', 'MORE', 20, 'Skill'); list.NewMod('Speed', 'INC', 2, 'Skill', { type: 'Multiplier', var: 'Rage' });
  assert.equal(list.Sum('INC', undefined, 'Damage'), 15);
  assert.equal(Math.round(list.More(undefined, 'Damage') * 100), 132);
  assert.equal(list.Sum('INC', { source: 'Tree' }, 'Damage'), 10);
  assert.equal(list.Sum('INC', undefined, 'Speed'), 8);
  list.MergeNewMod('Damage', 'INC', 7, 'Item:Ring'); list.ReplaceMod('Damage', 'MORE', 30, 'Skill');
  assert.deepEqual(list.list.map((m) => m.value), [12, 30, 2]);
  assert.deepEqual(createMod('A', 'BASE', 1, 'Src', ModFlag.Hit, { type: 'Condition', var: 'X' }), { name: 'A', type: 'BASE', value: 1, flags: ModFlag.Hit, keywordFlags: 0n, source: 'Src', tags: [{ type: 'Condition', var: 'X' }] });
  const scaledUp = new ModList(); scaledUp.ScaleAddMod(createMod('Life', 'BASE', 15, 'a'), 1.5); scaledUp.ScaleAddMod(createMod('LifeRegen', 'BASE', 1.25, 'a'), 1.5);
  assert.deepEqual(scaledUp.list.map((m) => m.value), [22, 1.8]);
});
