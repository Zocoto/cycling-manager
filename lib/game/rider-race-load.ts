export const RACE_LOAD_START_GAME_YEAR = 5;
export const PROGRESSIVE_RACE_LOAD_START_GAME_YEAR = 6;
export const RACE_LOAD_FREE_DAYS = 30;
export const RACE_LOAD_WARNING_DAYS = 25;
export const ETAPOVORE_RACE_LOAD_BONUS_LABEL = "Étapovore · +0,5 de moral par JDC au-delà de 30.";

export function getRaceLoadMoralePenalty(gameYear: number, raceDay: number): number {
  const day = normalizeDays(raceDay);
  if (!Number.isFinite(gameYear) || gameYear < RACE_LOAD_START_GAME_YEAR || day <= RACE_LOAD_FREE_DAYS) return 0;
  if (gameYear < PROGRESSIVE_RACE_LOAD_START_GAME_YEAR) return 1;
  return Math.min(5, 1 + Math.floor((day - RACE_LOAD_FREE_DAYS - 1) / 5));
}

export function getRaceLoadRuleDescription(gameYear = 5): string {
  return gameYear >= PROGRESSIVE_RACE_LOAD_START_GAME_YEAR
    ? "Au-delà de 30 JDC, le malus de moral par JDC est de −1 (31–35), −2 (36–40), −3 (41–45), −4 (46–50), puis −5 (51+), hors Étapovore."
    : "Au-delà de 30 JDC, le malus est de 1 point de moral par jour supplémentaire pour les coureurs sans le talent Étapovore.";
}

export function getRaceLoadPenaltyLabel(gameYear = 5, raceDay = 31): string {
  if (gameYear < PROGRESSIVE_RACE_LOAD_START_GAME_YEAR) return "−1 de moral par JDC au-delà de 30.";
  const labels = [
    "Aucun malus de moral.",
    "−1 de moral par JDC de 31 à 35.",
    "−2 de moral par JDC de 36 à 40.",
    "−3 de moral par JDC de 41 à 45.",
    "−4 de moral par JDC de 46 à 50.",
    "−5 de moral par JDC à partir de 51.",
  ];
  return labels[getRaceLoadMoralePenalty(gameYear, raceDay)];
}

export type RiderSeasonRaceLoad = {
  gameYear?: number;
  raceDays: number;
  projectedRaceDays: number;
  warning: "overloaded" | "projected" | "approaching" | null;
  hasEtapovore?: true;
};

export function getRiderSeasonRaceLoad(
  gameYear: number,
  raceDays: number,
  remainingRaceDays: number,
  hasEtapovore = false,
): RiderSeasonRaceLoad | null {
  if (!Number.isFinite(gameYear) || gameYear < RACE_LOAD_START_GAME_YEAR) return null;
  const actual = normalizeDays(raceDays);
  const projected = actual + normalizeDays(remainingRaceDays);
  if (hasEtapovore) {
    return { ...(gameYear >= 6 ? { gameYear } : {}), raceDays: actual, projectedRaceDays: projected, warning: null, hasEtapovore: true };
  }
  return {
    ...(gameYear >= 6 ? { gameYear } : {}),
    raceDays: actual,
    projectedRaceDays: projected,
    warning: actual > RACE_LOAD_FREE_DAYS ? "overloaded"
      : projected > RACE_LOAD_FREE_DAYS ? "projected"
      : actual >= RACE_LOAD_WARNING_DAYS ? "approaching" : null,
  };
}

function normalizeDays(value: number) {
  return Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0;
}
