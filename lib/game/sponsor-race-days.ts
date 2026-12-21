// An edition occupies its actual racing days, regardless of the departure slot.
export const SPONSOR_UNIQUE_RACE_DAYS_START_GAME_YEAR = 7;

export function isSponsorRaceAvailable(
  race: { seasonDayIds?: readonly string[] },
  reservedDays: ReadonlySet<string>,
): boolean {
  const days = race.seasonDayIds;
  return !!days?.length && days.every(day => !!day && !reservedDays.has(day));
}
