/** A game term and what the game says it means. */
export interface Term { t: string; d: string }
/** Where a search was found: in the term's name, or only in what it means. */
export interface Found { term: Term; named: boolean }

/** A definition as plain text: the game's colour, font and icon marks removed, and no repeat of the term as its first line. */
export function tidy({ t, d }: Term): Term {
  let s = d.replace(/\r\n?/g, '\n').replace(/\(?<<support_context_(\w+)>>\)?/g, (_, kind) => `${/^[aeiou]/.test(kind) ? 'an' : 'a'} ${kind} icon`).replace(/<<[^<>]*>>/g, '');
  for (let was = ''; was !== s;) { was = s; s = s.replace(/<[^<>{}]+>\{([^{}]*)\}/g, '$1'); }
  const lines = s.split('\n').map((l) => l.trim());
  if (lines.length > 1 && lines[0] === t) lines.shift();
  return { t, d: lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() };
}
/** Terms ready to show, without the ones the game marks as unused. */
export const readable = (all: Term[]) => all.filter((x) => !/^DNT\b|^Test$/.test(x.t) && !/^DNT\b/.test(x.d)).map(tidy);

/** Every term that has all the words. Matching names come first, the closest name at the top, then terms that only mention the words. */
export function search(all: Term[], q: string): Found[] {
  const text = q.trim().toLowerCase().replace(/\s+/g, ' '), words = text.split(' ').filter(Boolean);
  if (!words.length) return [];
  return all.flatMap((term) => {
    const t = term.t.toLowerCase(), both = `${t}\n${term.d.toLowerCase()}`;
    if (!words.every((w) => both.includes(w))) return [];
    const rank = t === text ? 0 : t.startsWith(text) ? 1 : ` ${t}`.includes(` ${text}`) ? 2 : words.every((w) => t.includes(w)) ? 3 : 4;
    return [{ term, rank }];
  }).sort((a, b) => a.rank - b.rank || a.term.t.localeCompare(b.term.t)).map(({ term, rank }) => ({ term, named: rank < 4 }));
}

/** Finds other terms inside a definition. Longer terms win, and capitals must match so everyday words are left alone. */
export function linker(all: Term[]) {
  const names = all.map((x) => x.t).sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const any = names.length ? new RegExp(`(?<![\\p{L}\\d'’-])(?:${names.join('|')})(?![\\p{L}\\d-])`, 'gu') : null;
  /** The definition in pieces. A piece with `to` is another term, marked the first time it appears. */
  return ({ t, d }: Term): { text: string; to?: string }[] => {
    const out: { text: string; to?: string }[] = [], seen = new Set([t]);
    let at = 0;
    for (const m of any ? d.matchAll(any) : []) {
      if (seen.has(m[0])) continue;
      seen.add(m[0]);
      if (m.index > at) out.push({ text: d.slice(at, m.index) });
      out.push({ text: m[0], to: m[0] }); at = m.index + m[0].length;
    }
    if (at < d.length) out.push({ text: d.slice(at) });
    return out;
  };
}
