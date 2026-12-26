import { url } from './url';
import type { SkillRef } from './skillInfo';

let asked: Promise<Set<string>> | undefined;
/** Names of the gems that hold other skills, such as Cast on Critical. Empty when the list does not load, so skills are then read one by one. */
export const holders = () => (asked ??= fetch(url('/data/skills.json')).then((r) => { if (!r.ok) throw new Error(); return r.json(); })
  .then((all: SkillRef[]) => new Set(all.filter((x) => x.tags.includes('meta')).map((x) => x.n)), () => { asked = undefined; return new Set<string>(); }));
