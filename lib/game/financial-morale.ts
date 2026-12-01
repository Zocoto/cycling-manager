export const FINANCIAL_MORALE_SEASON_CAP = 12;
export const FINANCIAL_MORALE_INTERVAL_DAYS = 3;

/** Current cash only: a negative season-end projection is not a cash deficit. */
export function getFinancialMoralePenalty(balance: number | null, isProfessionalTeam: boolean) {
  if (!isProfessionalTeam || balance === null || !Number.isFinite(balance) || balance > -10_000) return 0;
  if (balance <= -150_000) return 3;
  if (balance <= -50_000) return 2;
  return 1;
}
