import { decodeBuild, readSkillsParam } from './share.ts';
import { decodeCode, readCharacter, type Gear } from './pob.ts';
import type { Build, Tree } from './tree.ts';

export interface Other { build: Build; name: string; skills: { n: string; s: string[]; in?: string }[]; gear: Gear[] }
/** Reads someone else's build from a Path of Building code or a planner link. Throws a readable message. */
export async function readOther(code: string, tree: Tree, meta?: ReadonlySet<string>): Promise<Other> {
  const text = code.trim(), at = text.indexOf('#');
  if (/^https?:/.test(text) && at > 0 && new URLSearchParams(text.slice(at + 1)).has('b')) {
    const p = new URLSearchParams(text.slice(at + 1)), b = decodeBuild(p.get('b')!, tree.data);
    if (!b) throw new Error('This build link is incomplete. Ask for it to be copied again.');
    return { build: tree.prune(b), name: 'Shared build', gear: [], skills: readSkillsParam(p.get('s')) };
  }
  const c = readCharacter(await decodeCode(text), tree, meta);
  return { build: c.build, name: `Level ${c.level} ${c.asc || c.cls}`, skills: c.skills, gear: c.gear };
}
