import type { Character } from './pob.ts';
/** What Connect character keeps under "character". The passives live in the planner's own "build". */
export type SavedCharacter = Pick<Character, 'cls' | 'asc' | 'level' | 'life' | 'skills' | 'gear' | 'jewels'> & { points: { passive: number; ascendancy: number }; when: number };
export interface SavedBuild { b: string; skills: { n: string; s: string[]; l?: number; in?: string }[]; notes: string }
