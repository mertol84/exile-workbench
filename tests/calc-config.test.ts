import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { ModList } from '../src/lib/calc/modStore.ts';

// The options only read game data for a few tooltips and the boss presets, so a small stand-in is enough here.
const data = {
  monsterLifeTable: {}, monsterDamageTable: { 82: 100, 84: 200 }, monsterArmourTable: { 82: 1000, 84: 2000 }, monsterEvasionTable: { 82: 500, 84: 600 },
  monsterConstants: { base_critical_hit_damage_bonus: 30 }, gameConstants: { PinDuration: 3 },
  misc: { pinnacleBossDPSMult: 2, pinnacleBossPen: 5 }, bossStats: { PinnacleArmourMean: 150, PinnacleEvasionMean: 110 }, bossSkillsList: [{ val: 'None', label: 'None' }],
};
(globalThis as any).calcConfigTestData = data;
registerHooks({ resolve: (specifier, context, next) => (specifier === './data.ts' ? { url: 'data:text/javascript,export const data = globalThis.calcConfigTestData;', shortCircuit: true } : next(specifier, context)) });
const { configOptions } = await import('../src/lib/calc/configOptions.ts');

const option = (name: string) => configOptions.find((o) => o.var === name);
const apply = (name: string, val: unknown, build?: unknown) => { const player = new ModList(), enemy = new ModList(); option(name).apply(val, player, enemy, build); return { player: player.list, enemy: enemy.list }; };
const mod = (name: string, type: string, value: unknown, source: string | undefined, ...tags: object[]) => ({ name, type, value, flags: 0n, keywordFlags: 0n, source, tags });

test('every option of Path of Building is there', () => {
  // grep -cE '^\t\{ ' Modules/ConfigOptions.lua gives 672; with "section", "var" and "label" after the brace it gives 6, 573 and 93.
  assert.equal(configOptions.length, 672);
  assert.equal(configOptions.filter((o) => o.section).length, 6);
  assert.equal(configOptions.filter((o) => o.var).length, 573);
  assert.equal(configOptions.filter((o) => o.apply).length, 546);
});

test('names are unique, but for the one Path of Building uses twice', () => {
  const names = configOptions.filter((o) => o.var).map((o) => o.var);
  assert.deepEqual(names.filter((n, i) => names.indexOf(n) !== i), ['conditionEnemyExitedPresenceRecently']);
});

test('default choices count from 1 and exist', () => {
  for (const o of configOptions) if (o.defaultIndex) assert.ok(o.list[o.defaultIndex - 1], o.var);
  assert.equal(option('resistancePenalty').list[option('resistancePenalty').defaultIndex - 1].val, -60);
});

test('options add the modifiers the Lua adds', () => {
  const config = (name: string, type: string, value: unknown, ...tags: object[]) => mod(name, type, value, 'Config', ...tags);
  assert.deepEqual(apply('conditionStationary', true).player, [config('Multiplier:StationarySeconds', 'BASE', 1), config('Condition:Stationary', 'FLAG', true)]);
  assert.deepEqual(apply('conditionStationary', 0).player, [config('Multiplier:StationarySeconds', 'BASE', 0)]);
  assert.deepEqual(apply('detonateDeadCorpseLife', 900).player, [config('SkillData', 'LIST', { key: 'corpseLife', value: 900 })]);
  assert.deepEqual(apply('multiplierDarkWhisper', 25).player, [mod('CurseEffect', 'INC', 40, 'Dark Whispers', { type: 'Condition', var: 'CanGainDarkWhispers' })]);
  assert.deepEqual(apply('minionsConditionFullLife', true).player, [config('MinionModifier', 'LIST', { mod: config('Condition:FullLife', 'FLAG', true) })]);
  assert.deepEqual(apply('enemyFireResist', 0).enemy, [mod('FireResist', 'BASE', 0, 'EnemyConfig')]);
  assert.deepEqual(apply('buffConflux', 'ALL').player.map((m) => m.name), ['Condition:ChillingConflux', 'Condition:ShockingConflux', 'Condition:IgnitingConflux']);
});

test('a typed amount of broken armour replaces the fully broken state', () => {
  const player = new ModList(), enemy = new ModList();
  option('conditionEnemyArmourBroken').apply(true, player, enemy);
  option('multiplierArmourBreak').apply(300, player, enemy);
  const values = (name: string) => enemy.list.filter((m) => m.name === name).map((m) => m.value);
  assert.deepEqual(values('Condition:ArmourFullyBroken'), [false]);
  assert.deepEqual(values('Condition:ArmourBroken'), [true]);
  assert.deepEqual(values('Multiplier:ArmourBreakStack'), [300]);
});

test('a pinnacle boss fills in the enemy fields', () => {
  const set: Record<string, unknown> = {};
  const varControls = new Proxy({}, { get: (_, name) => ({ SetPlaceholder: (v: unknown) => { set[String(name)] = v; } }) });
  const { enemy } = apply('enemyIsBoss', 'Pinnacle', { characterLevel: 40, configTab: { varControls, enemyLevel: 84, UpdateLevel() {} } });
  assert.ok(enemy.some((m) => m.name === 'Condition:PinnacleBoss' && m.value === true));
  assert.equal(set.enemyFireDamage, 600);
  assert.equal(set.enemyChaosDamage, 240);
  assert.equal(set.enemyFireResist, 50);
  assert.equal(set.enemyColdPen, 5);
  assert.equal(set.enemyArmour, 3000);
  assert.equal(set.enemyCritDamage, 30);
});
