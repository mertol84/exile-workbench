import { ATTRIBUTES, type Attribute, type Build, type TreeData } from './tree.ts';

const toText = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const toBytes = (text: string) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

/** Layout: version, class, ascendancy position + 1, attribute count (2 bytes), attributes (3 bytes each), other nodes (2 bytes each). */
export function encodeBuild(b: Build, data: TreeData) {
  const cls = data.classes.find((c) => c.index === b.cls)!;
  const attrs = [...b.attrs].filter(([id]) => b.nodes.has(id));
  const out = [1, b.cls, cls.ascendancies.findIndex((a) => a.id === b.asc) + 1, attrs.length >> 8, attrs.length & 255];
  for (const [id, a] of attrs) out.push(id >> 8, id & 255, ATTRIBUTES.indexOf(a));
  for (const id of b.nodes) if (!b.attrs.has(id)) out.push(id >> 8, id & 255);
  return toText(Uint8Array.from(out));
}
export function decodeBuild(text: string, data: TreeData): Build | null {
  try {
    const d = toBytes(text);
    const cls = data.classes.find((c) => c.index === d[1]);
    if (d[0] !== 1 || !cls) return null;
    const nodes = new Set<number>(), attrs = new Map<number, Attribute>();
    let at = 5;
    for (let i = (d[3] << 8) | d[4]; i > 0 && at + 2 < d.length; i--, at += 3) {
      const id = (d[at] << 8) | d[at + 1];
      nodes.add(id);
      if (ATTRIBUTES[d[at + 2]]) attrs.set(id, ATTRIBUTES[d[at + 2]]);
    }
    for (; at + 1 < d.length; at += 2) nodes.add((d[at] << 8) | d[at + 1]);
    return { cls: cls.index, asc: cls.ascendancies[d[2] - 1]?.id ?? null, nodes, attrs };
  } catch { return null; }
}

/** Passives as a link carries them when they are not part of the build itself, such as those of the second weapon set: two bytes each. */
export const idsParam = (ids: Iterable<number>) => toText(Uint8Array.from([...ids].flatMap((id) => [id >> 8, id & 255])));
export function readIdsParam(text: string | null, max = Infinity): number[] {
  try { const d = toBytes(text ?? ''), out = new Set<number>(); for (let at = 0; at + 1 < d.length && out.size < max; at += 2) out.add((d[at] << 8) | d[at + 1]); return [...out]; }
  catch { return []; }
}

/** in: the gem this skill is socketed in, such as Cast on Critical. */
export interface LinkSkill { n: string; s: string[]; in?: string }
/** Each skill followed by the ones socketed in it. A skill whose holder is not in the list stands on its own. */
const alone = <T extends LinkSkill>({ in: _, ...rest }: T) => rest as T;
export function nested<T extends LinkSkill>(skills: T[]): T[] {
  const holder = (s: T) => (s.in ? skills.find((x) => x !== s && !x.in && x.n === s.in) : undefined);
  return skills.filter((s) => !holder(s)).flatMap((s) => [s.in ? alone(s) : s, ...skills.filter((x) => holder(x) === s)]);
}
/** Skills as a link carries them: "Skill_Support_Support~Skill". A skill socketed in the one before it starts with "_". */
export const skillsParam = (skills: LinkSkill[]) => nested(skills.filter((s) => s.n)).map((s) => [...(s.in ? [''] : []), s.n, ...s.s.filter(Boolean)].join('_')).join('~');
export function readSkillsParam(text: string | null, max = Infinity, supports = Infinity): LinkSkill[] {
  let top = '';
  return (text ?? '').split('~').filter(Boolean).slice(0, max).map((g) => {
    const [n, ...s] = g.split('_');
    if (n || !s[0]) { top = n; return { n, s: s.slice(0, supports) }; }
    return { n: s[0], s: s.slice(1, supports + 1), ...(top && { in: top }) };
  });
}
