export const FIRST_FIVE_WEEK_SEASON = 7;
export const LEGACY_SEASON_DAY_COUNT = 28;
export const FIVE_WEEK_SEASON_DAY_COUNT = 35;

export function gameSeasonDayCount(gameYear: number) {
  return gameYear >= FIRST_FIVE_WEEK_SEASON
    ? FIVE_WEEK_SEASON_DAY_COUNT
    : LEGACY_SEASON_DAY_COUNT;
}

export function gameSeasonDayBase(gameYear: number) {
  return gameYear * LEGACY_SEASON_DAY_COUNT +
    Math.max(gameYear - FIRST_FIVE_WEEK_SEASON, 0) *
      (FIVE_WEEK_SEASON_DAY_COUNT - LEGACY_SEASON_DAY_COUNT);
}

/** Continuous, zero-based-in-season ordinal used by persisted game timers. */
export function gameDayIndex(gameYear: number, dayNumber: number) {
  return gameSeasonDayBase(gameYear) + dayNumber - 1;
}

export function gameDateFromDayIndex(index: number) {
  const firstFiveWeekDay = gameSeasonDayBase(FIRST_FIVE_WEEK_SEASON);
  const gameYear = index < firstFiveWeekDay
    ? Math.floor(index / LEGACY_SEASON_DAY_COUNT)
    : FIRST_FIVE_WEEK_SEASON + Math.floor((index - firstFiveWeekDay) / FIVE_WEEK_SEASON_DAY_COUNT);
  return { gameYear, dayNumber: index - gameSeasonDayBase(gameYear) + 1 };
}

export function getSeasonFinalWeekStart(gameYear: number) {
  return gameSeasonDayCount(gameYear) - 6;
}

export function getSeasonNegotiationStartDay(gameYear: number) {
  return gameSeasonDayCount(gameYear) - 7;
}

export function getSeasonInstallmentDays(seasonLength: number) {
  return Array.from({ length: Math.floor(seasonLength / 7) }, (_, index) => (index + 1) * 7);
}
