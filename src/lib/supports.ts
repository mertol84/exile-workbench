/** c: colour (r, g, b or w). i: picture path. f: skill file. Supports also have d (what they are for), s (their lines), cm (cost multiplier in percent)
 *  and the skill types they fit (a), refuse (x) and add (ad). */
export interface Gem { n: string; t: 'active' | 'support' | 'spirit'; r: string[]; c?: string; i?: string; f?: string; d?: string; s?: string[]; cm?: number; a?: string[]; x?: string[]; ad?: string[] }
const RANK = ['I', 'II', 'III', 'IV', 'V'];
/** "Rapid Casting II" is rank 2 of "Rapid Casting". Names without a numeral are rank 0. */
export function rankOf(name: string) {
  const m = name.match(/^(.*) (I{1,3}|IV|V)$/);
  return m ? { family: m[1], rank: RANK.indexOf(m[2]) + 1 } : { family: name, rank: 0 };
}
/** Higher ranks of the supports in use, and the game's other recommendations at their highest rank. */
export function suggest(skill: { n: string; s: string[] }, gems: Gem[]) {
  const top = new Map<string, { name: string; rank: number }>();
  for (const g of gems) if (g.t === 'support') { const { family, rank } = rankOf(g.n); if (rank >= (top.get(family)?.rank ?? 0)) top.set(family, { name: g.n, rank }); }
  const used = new Set(skill.s.map((s) => rankOf(s).family));
  const upgrades = skill.s.flatMap((s) => { const { family, rank } = rankOf(s), best = top.get(family); return best && rank > 0 && best.rank > rank ? [{ from: s, to: best.name }] : []; });
  const gem = gems.find((g) => g.t !== 'support' && g.n === skill.n);
  const others = [...new Set((gem?.r ?? []).map((r) => rankOf(r).family))].filter((f) => !used.has(f) && top.has(f)).map((f) => top.get(f)!.name);
  return { known: !!gem, upgrades, others };
}
