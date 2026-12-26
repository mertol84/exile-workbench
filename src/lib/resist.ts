export const HARD_CAP = 90;
/** Elemental resistance lost by campaign progress. Chaos Resistance is not affected. */
export const STAGES = [['Act 1', 0], ['Act 2', -10], ['Act 3', -20], ['Act 4', -30], ['Act 5', -40], ['Act 6', -50], ['Endgame', -60]] as const;

export function resistance(gear: number, penalty: number, max: number) {
  const cap = Math.min(HARD_CAP, max), total = gear + penalty, actual = Math.min(total, cap);
  return { total, actual, missing: Math.max(0, cap - total), spare: Math.max(0, total - cap), taken: 1 - actual / 100 };
}
