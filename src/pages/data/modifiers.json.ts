import { readFileSync } from 'node:fs';
import game from '../../data/game.json';
import { modIndex } from '../../lib/modIndex';

export function GET() {
  const index = modIndex(game.itemClasses.map(({ name, file }) => ({ name, data: JSON.parse(readFileSync(`public/data/mods/${file}`, 'utf8')) })));
  return new Response(JSON.stringify(index), { headers: { 'Content-Type': 'application/json' } });
}
