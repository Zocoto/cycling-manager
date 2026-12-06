import { LEGACY_SEASON_DAY_COUNT } from "@/lib/game/season-clock";

export const YOUTH_SCOUTING_MIN_DURATION_DAYS = 3;
export const YOUTH_SCOUTING_MAX_DURATION_DAYS = 7;
export const YOUTH_SCOUTING_LAST_SEASON_DAY = LEGACY_SEASON_DAY_COUNT;

export const YOUTH_SCOUTING_DURATION_OPTIONS = Array.from(
  {
    length:
      YOUTH_SCOUTING_MAX_DURATION_DAYS -
      YOUTH_SCOUTING_MIN_DURATION_DAYS +
      1,
  },
  (_, index) => YOUTH_SCOUTING_MIN_DURATION_DAYS + index,
);

export function isValidYouthScoutingDuration(durationDays: number) {
  return (
    Number.isInteger(durationDays) &&
    durationDays >= YOUTH_SCOUTING_MIN_DURATION_DAYS &&
    durationDays <= YOUTH_SCOUTING_MAX_DURATION_DAYS
  );
}

export function getYouthScoutingCompletionDay(
  startDayNumber: number,
  durationDays: number,
) {
  return startDayNumber + durationDays - 1;
}

export function getYouthScoutingDurationOptionsForDay(
  currentDayNumber: number,
  seasonLength = YOUTH_SCOUTING_LAST_SEASON_DAY,
) {
  if (!Number.isInteger(currentDayNumber)) return [];

  return YOUTH_SCOUTING_DURATION_OPTIONS.filter(
    (durationDays) =>
      getYouthScoutingCompletionDay(currentDayNumber, durationDays) <=
      seasonLength,
  );
}
