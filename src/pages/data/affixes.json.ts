// Built once: the names modifiers give to magic items, for the affix names tool.
import { readFileSync } from 'node:fs';
import game from '../../data/game.json';
import { affixNames } from '../../lib/affix';

export function GET() {
  const list = affixNames(game.itemClasses.map(({ name, file }) => ({ name, data: JSON.parse(readFileSync(`public/data/mods/${file}`, 'utf8')) })));
  return new Response(JSON.stringify(list), { headers: { 'Content-Type': 'application/json' } });
}
