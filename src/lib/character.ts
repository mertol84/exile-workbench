import type { Character } from './pob.ts';
import type { PlanSkill } from './planStats.ts';
/** What Connect character keeps under "character". The passives live in the planner's own "build". */
export type SavedCharacter = Pick<Character, 'cls' | 'asc' | 'level' | 'life' | 'skills' | 'gear' | 'jewels'> & { points: { passive: number; ascendancy: number }; when: number };
/** The planner's build. `b` holds the passives of every weapon set together with those of set I alone, which `first` names. `second` and `third` are those of the other sets alone. */
export interface SavedBuild {
  b: string; skills: PlanSkill[]; notes: string; first?: number[]; second?: number[]; third?: number[];
  /** Character level, campaign resistance penalty and the place in `skills` of the skill whose damage is shown. Without them the connected character decides. */
  level?: number; penalty?: number; main?: number;
  /** Items put in by hand, by slot: item text, or null for an empty slot. */
  gear?: Record<string, string | null>;
}
