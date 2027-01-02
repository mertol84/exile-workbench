// Writes public/data/trade-stats.json: the trade site's number for each modifier, so a search can be filled in.
// Run after a game patch, once Path of Building has the new list: npm run data:trade
// The trade site refuses automated requests, so this reads the copy in Path of Building's repository (MIT licensed).
import { readFile, writeFile } from 'node:fs/promises';
import { wordingOf } from '../src/lib/item.ts';

const COMMIT = process.env.POB_COMMIT ?? 'cce19dd';
const SOURCE = `https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/${COMMIT}/src/Data/TradeSiteStats.lua`;
const r = await fetch(SOURCE, { headers: { 'User-Agent': 'exile-workbench/0.1' } });
if (!r.ok) throw new Error(`${SOURCE} returned ${r.status}`);
const lua = await r.text();

const DATA = new URL('../public/data/', import.meta.url);
const { itemClasses } = JSON.parse(await readFile(new URL('../src/data/game.json', import.meta.url), 'utf8'));
const rolled = new Set();
for (const { file } of itemClasses) for (const m of Object.values(JSON.parse(await readFile(new URL(`mods/${file}`, DATA), 'utf8')).mods)) for (const line of m.t.split('\n')) rolled.add(wordingOf(line.replace(/\((-?[\d.]+)-(-?[\d.]+)\)/g, '$1')));

/** The kinds of modifier a seller's item may have it as. One letter each keeps the file small. */
const KINDS = { explicit: 'e', fractured: 'f', crafted: 'c', desecrated: 'd' };
const found = new Map();
for (const [, kind, number, text] of lua.matchAll(/\["id"\] = "(\w+)\.stat_(\d+)",\s*\["text"\] = "((?:[^"\\]|\\.)*)"/g)) {
  if (!KINDS[kind]) continue;
  // The site marks modifiers that change the item itself with (Local). Copied item text does not.
  const wording = wordingOf(text.replace(/ \(Local\)$/, '').replace(/#/g, '1'));
  const numbers = found.get(wording) ?? found.set(wording, {}).get(wording);
  numbers[number] = (numbers[number] ?? '') + KINDS[kind];
}
const out = Object.fromEntries([...found].filter(([w, numbers]) => rolled.has(w) || Object.values(numbers).some((k) => k.includes('d'))).sort(([a], [b]) => (a < b ? -1 : 1)));
await writeFile(new URL('trade-stats.json', DATA), JSON.stringify(out));
console.log(`${Object.keys(out).length} modifiers, ${[...rolled].filter((w) => !out[w]).length} of ${rolled.size} rolled ones not on the trade site`);
