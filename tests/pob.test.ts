import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { fix } from '../scripts/pob/dialect.mjs';
import { boot, list, table, unpack, type PobBreakdown, type PobCalcs, type PobConfig, type PobRank, type PobResult } from '../src/lib/pobBoot.ts';

test('Path of Building\'s Lua dialect is rewritten to plain Lua', () => {
  assert.equal(fix('x += a and 1 or -1'), 'x = x + (a and 1 or -1)');
  assert.equal(fix('local s = "a += b"'), 'local s = "a += b"');
  assert.match(fix('const n = t?.a'), /^local n = \(t or \{\}\)\.a$/);
});

test('the packed Path of Building starts and works out a skill with supports', async () => {
  const at = (f: string) => new URL(`../public/pob/${f}`, import.meta.url);
  const { default: make } = await import(at('lua.mjs').href);
  const run = boot(await make({ print: () => {}, printErr: () => {} }), unpack(gunzipSync(readFileSync(at('pob.pack.gz')))));
  const calc = (supports: string[]): PobResult => JSON.parse(run(`return siteCalc("Arc", 20, ${list(supports)})`));
  const dps = (r: PobResult) => r.rows.find((x) => 'key' in x && ['CombinedDPS', 'TotalDPS', 'AverageDamage', 'AverageHit'].includes((x.key ?? '').split('|')[0]))?.v ?? 0;
  const bare = calc([]), more = calc(['Controlled Destruction']);
  assert.ok(dps(bare) > 0 && bare.rows.length > 20, JSON.stringify(bare.rows.slice(0, 6)));
  assert.ok(dps(more) > dps(bare) * 1.1);
  assert.deepEqual(more.used, ['Controlled Destruction']);
  calc([]);
  const rank: PobRank = JSON.parse(run(`return siteRank(${list(['Controlled Destruction', 'No Such Support'])})`));
  assert.ok(rank.list[0].dps > rank.base.dps);
  assert.equal(rank.list[1].missing, true);

  // Skill parts: Path of Building's own list for the skill, and a different number for another part.
  const part = (n: number): PobResult => JSON.parse(run(`return siteCalc("Spark", 20, {}, ${table({ statSet: n })})`));
  const beam = part(2), arrow = part(1);
  // Path of Building names the first part after the skill or calls it Base, depending on the run.
  assert.equal(arrow.picks.find((p) => p.id === 'statSet')?.options?.[1], 'Cold-Infused');
  assert.equal(beam.picks.find((p) => p.id === 'statSet')?.value, 2);
  assert.equal(arrow.picks.find((p) => p.id === 'statSet')?.value, 1);
  // A minion skill brings the minion's own rows and its skills.
  const sniper: PobResult = JSON.parse(run('return siteCalc("Skeletal Sniper", 20, {})'));
  assert.ok(sniper.minion && sniper.rows.some((r) => r.head === 'Minion') && sniper.picks.some((p) => p.id === 'minionSkill'));

  // A trigger gem has no numbers of its own: the skill socketed in it is worked out, and supports are judged against that skill.
  const trig = (held: string[] | null, show = 'nil'): PobResult => JSON.parse(run(`return siteCalc("Cast on Critical", 20, {}, {}, ${held ? list(held) : 'nil'}, ${show})`));
  const empty = trig(null);
  assert.ok(empty.meta && empty.holds!.length === 0 && dps(empty) === 0);
  const sparked = trig(['Spark', 'Arc']);
  assert.deepEqual([sparked.holds, sparked.shown, sparked.skill], [['Spark', 'Arc'], 'Spark', 'Spark']);
  assert.ok(sparked.rows.some((r) => r.label === 'Average Hit'));
  assert.equal(trig(['Spark', 'Arc'], '"Arc"').shown, 'Arc');
  const fits: string[] = JSON.parse(run(`return siteFits(${list(['Controlled Destruction', 'Rapid Attacks I', 'Boundless Energy I'])})`)).fits;
  assert.deepEqual(fits, ['Controlled Destruction', 'Boundless Energy I']);
  // Asking about another skill takes the trigger gem, and the Spirit it reserves, out of the build again.
  assert.equal(dps(calc([])), dps(bare));
  assert.ok(!calc([]).warnings.some((w) => /Spirit/.test(w)));

  // Configuration: options come in PoB's sections, and changing one changes the numbers until it is put back.
  calc([]);
  const config: PobConfig = JSON.parse(run('return siteConfig()'));
  assert.ok(config.sections.some((s) => s.label === 'Enemy Stats' && s.options.some((o) => o.var === 'enemyIsBoss' && o.type === 'list' && o.options!.length > 1)));
  run(`return siteSetConfig(${table({ conditionEnemyShocked: true })}, "50% more Damage")`);
  const shocked = calc([]);
  assert.ok(dps(shocked) > dps(bare) * 1.5);
  assert.equal((JSON.parse(run('return siteConfig()')) as PobConfig).custom, '50% more Damage');
  run(`return siteSetConfig(${table({ conditionEnemyShocked: false })}, "")`);
  assert.equal(dps(calc([])), dps(bare));

  // Calcs tab: sections with values, and a breakdown behind the ones that can be opened.
  const calcs: PobCalcs = JSON.parse(run('return siteCalcs(false)'));
  const hit = calcs.sections.flatMap((s) => s.subs).find((u) => u.label === 'Skill Hit Damage')!;
  assert.equal(hit.rows[0].cells[0].text, 'All Types:');
  const dpsCell = hit.rows.find((r) => r.label === 'Skill DPS')!.cells[0];
  const broken: PobBreakdown = JSON.parse(run(`return siteBreakdown(${dpsCell.id})`));
  assert.ok(broken.parts.some((p) => 'lines' in p && p.lines.length > 1));
  assert.deepEqual((JSON.parse(run('return siteBreakdown(99999)')) as PobBreakdown).parts, []);
});
