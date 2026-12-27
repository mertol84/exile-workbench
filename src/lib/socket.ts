// Supports in a skill's sockets: the gem pictures and which supports fit. The numbers come from Path of Building (pobEngine.ts).
import type { SkillPart } from './skillInfo.ts';
import { rankOf, type Gem } from './supports.ts';

/** Gem pictures are loaded from RePoE when the page is viewed. A gem's `i` is a path under this folder. */
export const GEM_ART = 'https://repoe-fork.github.io/poe2/Art/2DArt/';
export const gemArt = (g: Pick<Gem, 'i'>) => (g.i ? `${GEM_ART}${g.i.split('/').map(encodeURIComponent).join('/')}.webp` : undefined);
export const SOCKETS = 5;

/** The game writes these rules with the operator after its operands: ["Hit", "Spell", "AND"] is Hit and Spell. Anything left over counts as "or". */
export function matches(rule: string[] | undefined, types: Set<string>) {
  const stack: boolean[] = [];
  for (const t of rule ?? []) {
    if (t === 'AND' || t === 'OR') { const b = stack.pop() ?? false, a = stack.pop() ?? false; stack.push(t === 'AND' ? a && b : a || b); }
    else if (t === 'NOT') stack.push(!stack.pop());
    else stack.push(types.has(t));
  }
  return stack.some(Boolean);
}
/** Whether a support works with a skill that has these types. */
export const fits = (s: Gem, types: Iterable<string>) => { const have = new Set(types); return (!s.a?.length || matches(s.a, have)) && !matches(s.x, have); };
/** Why a support cannot go into a skill next to the ones already there, or '' when it can. A skill with several parts takes a support that fits any of them. */
export function refusal(s: Gem, parts: SkillPart[], others: Gem[]) {
  if (others.some((o) => o.n === s.n)) return 'Already in a socket';
  if (others.some((o) => rankOf(o.n).family === rankOf(s.n).family)) return `Another rank of ${rankOf(s.n).family} is in a socket`;
  const added = others.flatMap((o) => o.ad ?? []);
  return parts.some((p) => fits(s, [...p.types, ...added])) ? '' : 'Does not support this skill';
}
