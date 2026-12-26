// Built once: which modifier file each item base is in, so tools can look up any item by name.
import { readFileSync } from 'node:fs';
import game from '../../data/game.json';

export function GET() {
  const out: Record<string, string> = {};
  for (const { file } of game.itemClasses) for (const g of JSON.parse(readFileSync(`public/data/mods/${file}`, 'utf8')).groups) for (const b of g.bases) out[b] = file;
  return new Response(JSON.stringify(out), { headers: { 'Content-Type': 'application/json' } });
}
