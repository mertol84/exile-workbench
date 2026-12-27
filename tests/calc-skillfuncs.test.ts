import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { skillFuncs } from '../src/lib/calc/skillFuncs.ts';
import { ModList } from '../src/lib/calc/modStore.ts';

// Path of Building cce19dded62c: grep finds 30 lines with "function(". 11 of them wrap a whole data file and one is the shared
// local cycloneSandDiskHitTime, which leaves 18 functions written in a field. Two more fields point at the shared one: 20 in all.
const FIELDS = 18 + 2;

test('every function in the skill data is here once, under a well-formed key', () => {
  // Read from the text: an object would silently drop a key that is written twice.
  const source = readFileSync(new URL('../src/lib/calc/skillFuncs.ts', import.meta.url), 'utf8');
  const written = [...source.matchAll(/^ {2}'([^']+)':/gm)].map((m) => m[1]);
  assert.equal(new Set(written).size, written.length);
  assert.deepEqual(written, Object.keys(skillFuncs));
  assert.equal(written.length, FIELDS);
  for (const key of written) { assert.match(key, /^[^/]+\/[\w.]+$/); assert.equal(typeof skillFuncs[key], 'function'); }
});

const skill = (skillData: Record<string, any> = {}, more: Record<string, any> = {}) => ({ skillModList: new ModList(), skillCfg: {}, skillData, ...more }) as any;

test('sand disks of Cyclone set the hit time only when there is a duration', () => {
  const s = skill({ sandDiskSpawnInterval: 0.5, sandDiskHitInterval: 0.2 });
  skillFuncs['CyclonePlayer/preDamageFunc'](s, { Duration: 0 });
  assert.equal(s.skillData.hitTimeOverride, undefined);
  skillFuncs['CyclonePlayer/preDamageFunc'](s, { Duration: 2 });
  assert.equal(s.skillData.hitTimeOverride, 0.05);
});

test('Eviscerate averages speed and damage over its strikes', () => {
  const s = skill({ flickersMoreSpeed: 100, damagePerFlicker: 10 });
  s.skillModList.NewMod('EviscerateStrikes', 'BASE', 4, 'Test');
  skillFuncs['EvisceratePlayer/preDamageFunc'](s, {});
  assert.equal(s.skillData.averageBurstHits, 4);
  const [speed, damage] = s.skillModList.list.slice(1);
  assert.equal(speed.name, 'Speed');
  assert.ok(Math.abs(speed.value - 100 / 3) < 1e-9);
  assert.deepEqual([damage.name, damage.value], ['Damage', 15]);
});

test('explosions: one source, a certain one, and all of them averaged', () => {
  const run = (index: number) => {
    const s = skill({}, { activeEffect: { statSet: { index }, srcInstance: { explodeSource: { id: 7 } } } }), output: Record<string, any> = {};
    s.skillModList.NewMod('ExplodeMod', 'LIST', { type: 'Physical', amount: 10, value: 50 }, 'Tree:7');
    s.skillModList.NewMod('ExplodeMod', 'LIST', { type: 'RandomElement', amount: 30, value: 20 }, 'Tree:8');
    skillFuncs['EnemyExplode/preDamageFunc'](s, output);
    return { s, output };
  };
  const one = run(1);
  assert.equal(one.output.ExplodeChance, 50);
  assert.deepEqual(one.s.skillData, { PhysicalEffectiveExplodePercentage: 10 });
  assert.equal(run(2).output.ExplodeChance, 100);
  const all = run(3);
  assert.ok(Math.abs(all.output.ExplodeChance - 60) < 1e-9);
  assert.equal(all.s.skillData.PhysicalEffectiveExplodePercentage, 5);
  assert.equal(all.s.skillData.FireEffectiveExplodePercentage, 2);
  assert.equal(all.s.skillModList.Sum('MORE', undefined, 'CalcArmourAsThoughDealing'), 100);
});
