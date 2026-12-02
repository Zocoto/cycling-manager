export const ROSTER_ARBITRATION_HREF = "/jeu/effectif#arbitrage-effectif";
export const ROSTER_OVERFLOW_RACE_ERROR_CODE = "CR001";

export function getRosterArbitrationTitle(overflowCount: number): string {
  return overflowCount === 1
    ? "Alerte : libérer un coureur"
    : `Alerte : libérer ${overflowCount} coureurs`;
}
