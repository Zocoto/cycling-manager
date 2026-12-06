import { getSeasonInstallmentDays, LEGACY_SEASON_DAY_COUNT } from "@/lib/game/season-clock";

export function getDebtAmount(checkpointBalance: number): number {
  return Math.max(0, -checkpointBalance);
}

export function getNextFinancialCheckpointDay(dayNumber: number, seasonLength = LEGACY_SEASON_DAY_COUNT): number | null {
  return getSeasonInstallmentDays(seasonLength).find((checkpoint) => checkpoint > dayNumber) ?? null;
}
