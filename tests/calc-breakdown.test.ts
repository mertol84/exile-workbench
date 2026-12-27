import test from 'node:test';
import assert from 'node:assert/strict';
import { breakdownModule, s_format } from '../src/lib/calc/calcBreakdown.ts';
import { ModDB } from '../src/lib/calc/modStore.ts';

const life = () => { const db = new ModDB(); db.NewMod('Life', 'BASE', 100, 'a'); db.NewMod('Life', 'INC', 25, 'a'); db.NewMod('Life', 'MORE', 20, 'a'); return db; };

test('s_format writes numbers as Lua does', () => {
  assert.equal(s_format('%g %g %g %g %g', 150, 0.1 + 0.2, 1234567, 0.00001, 1e10), '150 0.3 1.23457e+06 1e-05 1e+10');
  assert.equal(s_format('%d%% %d %.0f', 12.9, -3.7, 41.6), '12% -3 42');
  assert.equal(s_format('%.2f %.1f %g', Infinity, -Infinity, NaN), 'inf -inf nan');
  assert.equal(s_format('%s|%5.1f|%-4d|%+d|%03d', 'x', 2.75, 7, 3, 5), 'x|  2.8|7   |+3|005');
  assert.throws(() => s_format('%d', undefined), /number expected, got nil/);
});

test('simple shows base, increases, multipliers and the total', () => {
  const bd = breakdownModule(life(), {});
  assert.deepEqual(bd.simple(undefined, undefined, 150, 'Life'), ['100 ^8(base)', 'x 1.25 ^8(increased/reduced)', 'x 1.20 ^8(more/less)', '= 150']);
  assert.deepEqual(bd.simple(50, undefined, 225, 'Life'), ['(50 + 100) ^8(base)', 'x 1.25 ^8(increased/reduced)', 'x 1.20 ^8(more/less)', '= 225']);
  assert.equal(bd.simple(undefined, undefined, 0, 'Mana'), undefined);
  const plain = new ModDB();
  plain.NewMod('Mana', 'BASE', 40, 'a');
  assert.equal(breakdownModule(plain, {}).simple(undefined, undefined, 40, 'Mana'), undefined);
  assert.deepEqual(breakdownModule(plain, {}).simple(10, undefined, 50, 'Mana'), ['(10 + 40) ^8(base)', '= 50']);
});

test('mod needs both an increase and a multiplier', () => {
  const db = life(), bd = breakdownModule(db, {});
  assert.deepEqual(bd.mod(db, undefined, 'Life'), ['1.25 ^8(increased/reduced)', 'x 1.20 ^8(more/less)', '= 1.50']);
  db.NewMod('Mana', 'INC', 10, 'a');
  assert.equal(bd.mod(db, undefined, 'Mana'), undefined);
});

test('slot adds a row under the first name', () => {
  const helmet = { name: 'Helmet' }, bd = breakdownModule(life(), {}, { itemList: { Helmet: helmet } });
  bd.Life = { slots: [] };
  bd.slot('Helmet', undefined, undefined, 40, undefined, 'Life', 'Defences');
  bd.slot('Global', 'Global', undefined, 40, 41, 'Life');
  assert.deepEqual(bd.Life.slots, [
    { base: 40, inc: ' x 1.25', more: ' x 1.20', total: '60.00', source: 'Helmet', sourceName: undefined, item: helmet },
    { base: 40, inc: ' x 1.25', more: ' x 1.20', total: '41.00', source: 'Global', sourceName: 'Global', item: false },
  ]);
});

test('multiChain leaves out multipliers of 1 and adds a total only when there is something to total', () => {
  const bd = breakdownModule(new ModDB(), {});
  const run = (chain: any) => { const out: string[] = []; const lines = bd.multiChain(out, chain); return [lines, out]; };
  const one = ['%.2f ^8(one)', 1], half = ['%.2f ^8(half)', 0.5], three = ['%.2f ^8(three)', 3];
  assert.deepEqual(run({ label: 'Label:', base: ['%d ^8(base)', 10], 1: one, 2: half, 3: three }), [2, ['Label:', '10 ^8(base)', 'x 0.50 ^8(half)', 'x 3.00 ^8(three)', '= 15.00']]);
  // The same chain as an array that carries the named fields.
  assert.deepEqual(run(Object.assign([one, half, three], { base: ['%d ^8(base)', 10] })), [2, ['10 ^8(base)', 'x 0.50 ^8(half)', 'x 3.00 ^8(three)', '= 15.00']]);
  assert.deepEqual(run([half]), [1, ['x 0.50 ^8(half)']]);
  assert.deepEqual(run([half, three]), [2, ['x 0.50 ^8(half)', 'x 3.00 ^8(three)', '= 1.50']]);
  assert.deepEqual(run({ base: ['%d ^8(base)', 0], 1: half }), [0, ['0 ^8(base)']]);
  assert.deepEqual(run({ base: ['%d ^8(base)', 10], 1: half, noTotal: true }), [1, ['10 ^8(base)', 'x 0.50 ^8(half)']]);
  assert.deepEqual(run({ base: ['%d ^8(base)', 10], 1: one, total: '= ten' }), [0, ['10 ^8(base)', '= ten']]);
});

test('area shows the radius and its breakpoints', () => {
  const out = breakdownModule(new ModDB(), {}).area(20, 1.5, 24, 5, 3, 2, 1, 'Area:', 1);
  assert.deepEqual([...out], ['Area:', '2.0m ^8(base radius)', 'x 1.22 ^8(square root of area of effect modifier)', '= 2.4m',
    '^8Next 0.1m breakpoint: 5% increased AoE / a 3% more AoE multiplier', '^8Previous 0.1m breakpoint: 2% reduced AoE / a 1% less AoE multiplier']);
  assert.equal(out.radius, 24);
});

test('effMult explains penetration', () => {
  const bd = breakdownModule(new ModDB(), {});
  assert.deepEqual(bd.effMult('Fire', 40, 15, 10, 0.825, 1, 'Fire', true), ['Enemy resistance: 40%', 'Effective resistance:', '40% ^8(resistance)', '- 15% ^8(penetration)', '= 25%',
    'Effective DPS modifier:', 'x 0.75 ^8(resistance)', 'x 1.10 ^8(increased/reduced damage taken)', '= 0.825']);
  assert.deepEqual(bd.effMult('Cold', 10, 30, 0, 1, 1, 'Fire', true), ['Enemy resistance: 10% ^8(Fire)', 'Effective resistance:', '10% ^8(resistance)', '- 30% ^8(penetration)',
    '= 0% ^8(penetration cannot bring resistances below 0%)', 'Effective DPS modifier:', '= 1.000']);
  assert.deepEqual(bd.effMult('Physical', 0, 0, 20, 1.2, 1, undefined, false), ['Effective resistance:', '0% ^8(resistance)', 'x 0% ^8(resistance ignored)', '= 0%',
    'Effective DPS modifier:', '= 1.200 ^8(increased/reduced damage taken)']);
});

test('dot and critDot', () => {
  const bd = breakdownModule(new ModDB(), {}), out: string[] = [];
  bd.dot(out, 100, 50, 1.2, undefined, 1, 1, 0.9, 162);
  assert.deepEqual(out, ['100.0 ^8(base damage per second)', 'x 1.50 ^8(increased/reduced)', 'x 1.20 ^8(more/less)', 'x 0.900 ^8(effective DPS modifier)', '= 162.0 ^8per second']);
  assert.deepEqual(bd.critDot(1, 2, 0.75, 0.25), ['Contribution from Non-crits:', '1.00 ^8(dot multiplier for non-crits)', 'x 0.7500 ^8(portion of instances created by non-crits)', '= 0.75',
    'Contribution from Crits:', '2.00 ^8(dot multiplier for crits)', 'x 0.2500 ^8(portion of instances created by crits)', '= 0.50', 'Effective DoT Multiplier:', '0.75 + 0.50', '= 1.25']);
});

test('leechGain adds leech and gain on hit', () => {
  const output = { LifeLeechRateTotal: 30, LifeLeechRateInstant: 10, LifeLeechRateOverTime: 20, LifeOnHit: 4, LifeOnHitRate: 8 };
  const bd = breakdownModule(new ModDB(), output, { mainSkill: { skillData: {} } });
  assert.deepEqual(bd.leechGain('Life', 2, undefined), ['Leech Rate:', '10.0 ^8(instant leech)', '+ 20.0 ^8(over-time leech)', '= 30.0 ^8per second', '', 'Gain on Hit Rate:', '4.0 ^8(gain per hit)', 'x 2.00 ^8(hits per second)',
    '= 8.0 ^8per second', '', 'Total Recovery on Hit:', '30.0 ^8(leech)', '+ 8.0 ^8(gain on hit)', '= 38.0 ^8per second']);
  const existing = ['kept'];
  assert.equal(breakdownModule(new ModDB(), {}, { mainSkill: { skillData: {} } }).leechGain('Life', 2, existing), existing);
});
