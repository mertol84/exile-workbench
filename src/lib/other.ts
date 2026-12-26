import { decodeBuild } from './share.ts';
import { decodeCode, readCharacter, type Gear } from './pob.ts';
import type { Build, Tree } from './tree.ts';

export interface Other { build: Build; name: string; skills: { n: string; s: string[] }[]; gear: Gear[] }
/** Reads someone else's build from a Path of Building code or a planner link. Throws a readable message. */
export async function readOther(code: string, tree: Tree): Promise<Other> {
  const text = code.trim(), at = text.indexOf('#');
  if (/^https?:/.test(text) && at > 0 && new URLSearchParams(text.slice(at + 1)).has('b')) {
    const p = new URLSearchParams(text.slice(at + 1)), b = decodeBuild(p.get('b')!, tree.data);
    if (!b) throw new Error('This build link is incomplete. Ask for it to be copied again.');
    return { build: tree.prune(b), name: 'Shared build', gear: [], skills: (p.get('s') ?? '').split('~').filter(Boolean).map((g) => { const [n, ...s] = g.split('_'); return { n, s }; }) };
  }
  const c = readCharacter(await decodeCode(text), tree);
  return { build: c.build, name: `Level ${c.level} ${c.asc || c.cls}`, skills: c.skills, gear: c.gear };
}
