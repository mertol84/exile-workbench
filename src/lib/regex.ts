const NUMBER = /[+-]?\(-?\d+(?:\.\d+)?[-–]-?\d+(?:\.\d+)?\)|[+-]?\d+(?:\.\d+)?/g;
// Text that can appear on any item, whatever its modifiers are.
const COMMON = 'item class rarity: normal magic rare unique item level: requires: level str dex int strength dexterity intelligence quality: armour: evasion rating: energy shield: block chance: physical damage: elemental damage: critical hit chance: attacks per second: reload time: sockets: corrupted unidentified note: spirit: waystone tier: right click to drink place into an allocated jewel socket on the passive skill tree monster pack size: item rarity:';

export interface Option { text: string; fragment: string; clashes: string[]; numeric: boolean }
export const template = (text: string) => text.replace(NUMBER, '#');

/** One option per distinct modifier wording, each with the shortest text found only on it. */
export function buildOptions(texts: string[], baseNames: string[] = []): Option[] {
  const templates = [...new Set(texts.map(template))];
  const lower = templates.map((t) => t.toLowerCase());
  // Fragments shorter than 5 letters could match the random names of rare items.
  const noise = [COMMON, ...baseNames.map((b) => b.toLowerCase())].join('\0');
  return templates.flatMap((text, i) => {
    const haystack = lower.filter((_, j) => j !== i).join('\0') + '\0' + noise;
    const runs = lower[i].split('\n').flatMap((line) => (line.match(/[a-z' %]+/g) ?? []).map((run) => ({ run, line })));
    let found: { part: string; line: string } | undefined;
    const longest = Math.max(0, ...runs.map((r) => r.run.length));
    for (let size = Math.min(5, longest); size <= longest && !found; size++) {
      for (const { run, line } of runs) for (let at = 0; at + size <= run.length; at++) {
        const part = run.slice(at, at + size);
        if (part !== part.trim() || haystack.includes(part)) continue;
        const wordStart = at === 0 || run[at - 1] === ' ';
        if (!found || wordStart) found = { part, line };
        if (wordStart) break;
      }
    }
    let clashes: string[] = [];
    if (!found && runs.length) {
      // The whole wording also appears inside other modifiers, so name them.
      const { run, line } = runs.reduce((a, b) => (b.run.trim().length > a.run.trim().length ? b : a));
      found = { part: run.trim(), line };
      clashes = templates.filter((_, j) => j !== i && lower[j].includes(found!.part));
    }
    if (!found?.part) return [];
    const { part, line } = found;
    return [{ text, fragment: part, clashes, numeric: line.split('#').length === 2 && line.indexOf('#') < line.indexOf(part) }];
  });
}

/** Pattern for whole numbers of at least n (up to three digits). */
export function atLeast(n: number): string {
  if (n <= 0) return '\\d';
  const s = String(Math.min(999, Math.floor(n)));
  const parts: string[] = [];
  for (let i = s.length - 1; i >= 0; i--) {
    const d = Number(s[i]) + (i === s.length - 1 ? 0 : 1);
    if (d > 9) continue;
    parts.push(s.slice(0, i) + (d === 9 ? '9' : d === 0 ? '\\d' : `[${d}-9]`) + '\\d'.repeat(s.length - 1 - i));
  }
  if (s.length < 3) parts.push('\\d'.repeat(s.length + 1));
  return parts.length > 1 ? `(${parts.join('|')})` : parts[0];
}

export interface Pick { fragment: string; min?: number }
export function buildSearch(want: Pick[], avoid: Pick[] = [], match: 'any' | 'all' = 'any') {
  const piece = (p: Pick) => (p.min ? `${atLeast(p.min)}.*${p.fragment}` : p.fragment);
  const out = match === 'all' ? want.map((w) => `"${piece(w)}"`) : want.length ? [`"${want.map(piece).join('|')}"`] : [];
  if (avoid.length) out.push(`"!${avoid.map(piece).join('|')}"`);
  return out.join(' ');
}
