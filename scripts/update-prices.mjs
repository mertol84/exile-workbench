// Turns GGG's public hourly currency exchange data into public/data/prices/*.json.
// Run hourly: npm run data:prices. Keep .cache between runs, or 7 days of history is downloaded again.
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { CHAOS, DIVINE, summarise } from './price-math.mjs';

const API = 'https://web.poecdn.com/api/currency-exchange/poe2/';
const NAMES = 'https://repoe-fork.github.io/poe2/base_items.min.json';
const ROOT = new URL('../', import.meta.url);
const CACHE = new URL('.cache/prices.json', ROOT), OUT = new URL('public/data/prices/', ROOT);
const headers = { 'User-Agent': 'exile-workbench/0.1' };
const HOUR = 3600, STEP = 6 * HOUR, KEEP = 28;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function hourly(hour) {
  for (let i = 0; i < 3; i++) {
    const r = await fetch(API + hour, { headers });
    if (r.ok) return (await r.json()).markets ?? [];
    if (r.status === 404) return [];
    if (r.status !== 429) throw new Error(`Currency exchange returned ${r.status} for ${hour}`);
    await sleep(1000 * (Number(r.headers.get('retry-after')) || 60));
  }
  throw new Error('Still rate limited after 3 attempts');
}

const cache = await readFile(CACHE, 'utf8').then(JSON.parse).catch(() => ({ points: {}, names: {} }));
const now = Math.floor(Date.now() / 1000 / HOUR) * HOUR;
let latest, latestHour;
for (let h = now - HOUR; h > now - 12 * HOUR && !latest; h -= HOUR) {
  const markets = await hourly(h);
  if (markets.length) { latest = summarise(markets); latestHour = h; }
}
if (!latest) throw new Error('No currency exchange data in the last 12 hours');

const points = {};
const newest = Math.floor(latestHour / STEP) * STEP;
for (let h = newest - (KEEP - 1) * STEP; h <= newest; h += STEP) {
  if (cache.points[h]) { points[h] = cache.points[h]; continue; }
  points[h] = summarise(await hourly(h));
  await sleep(500);
}
const names = cache.names;
if (Object.values(latest).some((items) => Object.keys(items).some((i) => !names[i]))) {
  const r = await fetch(NAMES, { headers });
  if (!r.ok) throw new Error(`Item names returned ${r.status}`);
  const bases = await r.json();
  for (const items of Object.values(latest)) for (const i of Object.keys(items)) if (bases[i]?.name) names[i] = [bases[i].name, bases[i].item_class];
}
await mkdir(new URL('.', CACHE), { recursive: true });
await writeFile(CACHE, JSON.stringify({ points, names }));

const hours = [...new Set([...Object.keys(points).map(Number), latestHour])].sort((a, b) => a - b);
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
const leagues = Object.entries(latest).sort((a, b) => Object.keys(b[1]).length - Object.keys(a[1]).length).map(([name], i) => ({ name, file: `${i}.json` }));
for (const { name, file } of leagues) {
  const items = Object.entries(latest[name]).filter(([id]) => names[id]).sort((a, b) => b[1][1] - a[1][1]).map(([id, [price, volume]]) => ({
    n: names[id][0], c: names[id][1], p: price, v: volume,
    h: hours.map((h) => (h === latestHour ? price : points[h]?.[name]?.[id]?.[0] ?? null)),
  }));
  await writeFile(new URL(file, OUT), JSON.stringify({ divine: latest[name][DIVINE]?.[0] ?? null, chaos: latest[name][CHAOS]?.[0] ?? null, items }));
  console.log(name, items.length, 'items');
}
await writeFile(new URL('index.json', OUT), JSON.stringify({ updated: latestHour + HOUR, hours, leagues }));
