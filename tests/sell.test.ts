import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkItem } from '../src/lib/check.ts';
import { filesFor, groupFor, parseItem } from '../src/lib/item.ts';
import { bestOf, canJudge, judge, splitItems, tradeLink } from '../src/lib/sell.ts';

const load = (f: string) => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));
const { itemClasses } = load('../src/data/game.json'), bases = load('../public/data/base-stats.json'), stats = load('../public/data/trade-stats.json');
const texts = splitItems(readFileSync(new URL('fixtures/sell-items.txt', import.meta.url), 'utf8'));
function run(raw: string) {
  const item = parseItem(raw);
  for (const file of filesFor(item, itemClasses)) {
    if (!canJudge(file)) continue;
    const data = load(`../public/data/mods/${file}`), hit = groupFor(item, data);
    if (!hit) continue;
    const cls = itemClasses.find((c: { file: string }) => c.file === file).name, known = { file, data, ...hit };
    return { item, file, ...judge(raw, item, checkItem(item, known), known, bases[cls] && bestOf(bases[cls], data), stats) };
  }
  throw new Error(`No data for ${item.name}`);
}
const find = (name: string) => { const t = texts.find((x) => x.split('\n')[2] === name); assert.ok(t, name); return t; };
const query = (link: string) => JSON.parse(new URL(link).searchParams.get('q')!).query;

test('items whose asking prices were looked up get the matching verdict', () => {
  const expected = {
    sell: ['Sorrow Pile', 'Sorrow Hand', 'Entropy Touch', 'Blood Mitts', 'Corruption Hand', 'Horror Paw', 'Vengeance Mitts'],
    check: ['Soul Roar', 'Victory Gyre', 'Storm Salvation', 'Domination Clasp', 'Behemoth Fang'],
    skip: ['Mind Grasp', 'Rage Fingers', 'Phoenix Grinder', 'Agony Thresher'],
  };
  for (const [call, names] of Object.entries(expected)) for (const n of names) assert.equal(run(find(n)).call, call, n);
});
test('several items pasted together are read one by one', () => {
  assert.equal(texts.length, 27);
  assert.deepEqual(splitItems('hello'), []);
  assert.equal(splitItems('Rarity: Rare\nDoom Loop\nRuby Ring').length, 1);
});
test('the trade search carries the category, the numbers and each kind of modifier', () => {
  const r = run(find('Blood Mitts')), link = tradeLink('Conquerors of Wraeclast', r.item, r.file, r.filters), q = query(link);
  assert.ok(link.startsWith('https://www.pathofexile.com/trade2/search/poe2/Conquerors%20of%20Wraeclast?q='));
  assert.equal(q.filters.type_filters.filters.category.option, 'armour.gloves');
  assert.ok(q.filters.equipment_filters.filters.es.min > 0);
  const any = q.stats.filter((s: { type: string }) => s.type === 'count');
  assert.ok(any.length && any.every((s: { value: { min: number } }) => s.value.min === 1));
  assert.ok(any[0].filters.some((f: { id: string }) => f.id.startsWith('explicit.')) && any[0].filters.some((f: { id: string }) => f.id.startsWith('fractured.')));
});
test('lines switched off leave the trade search', () => {
  const r = run(find('Blood Mitts')), q = query(tradeLink('Standard', r.item, r.file, r.filters.map((f) => ({ ...f, on: false }))));
  assert.equal(q.filters.equipment_filters, undefined);
  assert.deepEqual(q.stats, [{ type: 'and', filters: [] }]);
});
test('a unique is searched by its name and base', () => {
  const item = parseItem(find('Grip of Kulemak')), q = query(tradeLink('Standard', item, null, []));
  assert.equal(q.name, 'Grip of Kulemak');
  assert.equal(q.type, item.base);
  assert.equal(q.filters.type_filters.filters.category, undefined);
});
test('a corrupted item is not compared with clean ones only', () => {
  const clean = find('Blood Mitts'), r = run(`${clean}\n--------\nCorrupted`);
  assert.equal(query(tradeLink('Standard', r.item, r.file, r.filters)).filters.misc_filters, undefined);
  assert.equal(query(tradeLink('Standard', run(clean).item, r.file, r.filters)).filters.misc_filters.filters.corrupted.option, 'false');
});
const rare = (cls: string, base: string, top: string, mods: string) => `Item Class: ${cls}\nRarity: Rare\nTest Item\n${base}\n--------\n${top}\n--------\nItem Level: 82\n--------\n${mods}`;
test('modifiers on many builds are worth more than rarely used ones', () => {
  const r = run(rare('Gloves', 'Sirenscale Gloves', 'Energy Shield: 200', '{ Prefix Modifier "Virile" (Tier: 2) — Life }\n+112(100-119) to maximum Life\n{ Suffix Modifier "of the Volcano" (Tier: 3) — Elemental, Fire, Resistance }\n+33(31-35)% to Fire Resistance'));
  const life = r.good.find((g) => /Life/.test(g.text))!, fire = r.good.find((g) => /Fire/.test(g.text))!;
  assert.ok(life.share! > 50);
  assert.equal(life.level, 'strong');
  assert.ok(Math.abs(life.points - 1.8) < 1e-9);
  assert.ok(Math.abs(fire.points - 0.7) < 1e-9, 'resistances keep the points of their own tier');
  const spirit = run(rare('Body Armours', 'Vile Robe', 'Energy Shield: 300', '{ Prefix Modifier "Countess\'s" (Tier: 3) }\n+50(47-50) to Spirit')).good.find((g) => /Spirit/.test(g.text))!;
  assert.ok(spirit.share! >= 35);
});
test('one popular modifier alone does not sell an item', () => {
  const r = run(rare('Boots', 'Sandsworn Sandals', 'Energy Shield: 60', '{ Suffix Modifier "Hellion\'s" (Tier: 1) — Speed }\n35% increased Movement Speed'));
  assert.ok(r.good.some((g) => /Movement/.test(g.text) && g.points <= 3));
  assert.notEqual(r.call, 'sell');
});
test('a mostly weak set of modifiers counts against an item', () => {
  const r = run(rare('Rings', 'Ruby Ring', 'Requires: Level 60', '{ Prefix Modifier "Hale" (Tier: 8) — Life }\n+17(10-19) to maximum Life\n{ Suffix Modifier "of the Whelpling" (Tier: 8) — Elemental, Fire, Resistance }\n+9(6-10)% to Fire Resistance\n{ Suffix Modifier "of the Penguin" (Tier: 7) — Elemental, Cold, Resistance }\n+14(11-15)% to Cold Resistance'));
  assert.equal(r.call, 'skip');
  assert.ok(r.bad.some((b) => /weak modifiers/i.test(b)), r.bad.join('; '));
});
