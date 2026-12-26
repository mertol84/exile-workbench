import { RESISTS, type Resist } from './item.ts';
export const HARD_CAP = 90;
/** Elemental resistance lost by campaign progress. Chaos Resistance is not affected. */
export const STAGES = [['Act 1', 0], ['Act 2', -10], ['Act 3', -20], ['Act 4', -30], ['Act 5', -40], ['Act 6', -50], ['Endgame', -60]] as const;
export const SLOTS = ['Helmet', 'Body Armour', 'Gloves', 'Boots', 'Belt', 'Amulet', 'Ring 1', 'Ring 2', 'Main hand', 'Off hand', 'Jewels', 'Passives', 'Campaign bonuses', 'Other'];
export type Row = Record<Resist, number>;
export interface ResistState { stage: number; life: number; hit: number; max: Row; rows: Record<string, Row> }
export const freshResists = (): ResistState => ({ stage: 6, life: 2000, hit: 1000, max: { fire: 75, cold: 75, lightning: 75, chaos: 75 }, rows: {} });

export function resistance(gear: number, penalty: number, max: number) {
  const cap = Math.min(HARD_CAP, max), total = gear + penalty, actual = Math.min(total, cap);
  return { total, actual, missing: Math.max(0, cap - total), spare: Math.max(0, total - cap), taken: 1 - actual / 100 };
}
export const allResists = (s: ResistState) => RESISTS.map((r) => ({
  r, cap: Math.min(HARD_CAP, s.max[r]), ...resistance(SLOTS.reduce((n, x) => n + (s.rows[x]?.[r] ?? 0), 0), r === 'chaos' ? 0 : STAGES[s.stage][1], s.max[r]),
}));
