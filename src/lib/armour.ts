import { parseItem } from './item.ts';

export type DefenceKey = 'armour' | 'evasion' | 'shield' | 'ward' | 'block';
/** What the game calls each defence, and the line it has in copied item text. */
export const DEFENCE_ROWS: { key: DefenceKey; name: string; line: RegExp }[] = [
  { key: 'armour', name: 'Armour', line: /^Armour:\s*(\d+)/i }, { key: 'evasion', name: 'Evasion Rating', line: /^Evasion Rating:\s*(\d+)/i },
  { key: 'shield', name: 'Energy Shield', line: /^Energy Shield:\s*(\d+)/i }, { key: 'ward', name: 'Runic Ward', line: /^(?:Runic )?Ward:\s*(\d+)/i },
  { key: 'block', name: 'Block chance', line: /^(?:Block chance|Chance to Block):\s*(\d+(?:\.\d+)?)%/i }];

/**
 * Defences from item text copied in game. Throws a readable message when it has none.
 * The game's own glossary says armours gain 1% more Armour, Evasion, Energy Shield and Runic Ward per quality.
 * "More" multiplies the finished value, so increased modifiers on the item do not matter. Block chance is not affected.
 */
export function armourOf(raw: string) {
  const item = parseItem(raw.replace(/(\d),(\d{3})/g, '$1$2'));
  const now = Object.fromEntries(DEFENCE_ROWS.map(({ key, line }) => [key, Number(item.lines.map((l) => l.match(line)?.[1]).find(Boolean) ?? 0)])) as Record<DefenceKey, number>;
  if (!Object.values(now).some(Boolean)) throw new Error('There are no defences in this item text. Hover a piece of armour or a shield in game, press Ctrl+C, and paste all of the text.');
  const quality = Number(item.lines.map((l) => l.match(/^Quality:\s*\+?(\d+)%/i)?.[1]).find(Boolean) ?? 0), gain = (100 + Math.max(quality, 20)) / (100 + quality);
  const at20 = Object.fromEntries(DEFENCE_ROWS.map(({ key }) => [key, key === 'block' ? now[key] : Math.round(now[key] * gain)])) as Record<DefenceKey, number>;
  return { name: item.name, cls: item.cls, quality, locked: item.locked, now, at20 };
}
export type Armour = ReturnType<typeof armourOf>;

/** The defences at least one of the pieces has. */
export const defencesIn = (pieces: Armour[]) => DEFENCE_ROWS.filter(({ key }) => pieces.some((p) => p.now[key] > 0));
/** Which defences each piece has more of at 20% quality. */
export function ahead(a: Armour, b: Armour) {
  const rows = defencesIn([a, b]), more = (x: Armour, y: Armour) => rows.filter(({ key }) => x.at20[key] > y.at20[key]);
  return { first: more(a, b), second: more(b, a), of: rows.length };
}
