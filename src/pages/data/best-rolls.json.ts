// Built once: the best defences and DPS each item class can roll, so the sell check can say how close an item comes.
import { readFileSync } from 'node:fs';
import game from '../../data/game.json';
import type { BaseFile } from '../../lib/bases';
import { bestOf } from '../../lib/sell';

export function GET() {
  const bases: BaseFile = JSON.parse(readFileSync('public/data/base-stats.json', 'utf8'));
  const out = Object.fromEntries(game.itemClasses.filter((c) => bases[c.name]).map((c) => [c.file, bestOf(bases[c.name], JSON.parse(readFileSync(`public/data/mods/${c.file}`, 'utf8')))]));
  return new Response(JSON.stringify(out), { headers: { 'Content-Type': 'application/json' } });
}
