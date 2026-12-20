import { GALA_S6_COURSES, SEASON_SIX_GALA, type SeasonSixGalaProgram } from "./season-six-gala";
import type { GalaS6Rider, SeasonSixGalaContext } from "./season-six-gala-registration-schema";

export type { GalaS6Rider, SeasonSixGalaContext };

// Keep the validation schemas and the elevation data out of the editor bundle.
export function getSeasonSixGalaProgramCapacity(context: SeasonSixGalaContext | undefined, program: SeasonSixGalaProgram) {
  const count = context?.programCapacity?.counts[program] ?? null;
  return {
    count,
    limit: SEASON_SIX_GALA.maxTeamsPerProgram,
    isFull: count !== null && count >= SEASON_SIX_GALA.maxTeamsPerProgram,
  };
}

export type GalaS6RegistrationState = {
  status: "idle" | "success" | "error";
  message: string;
};

export const initialGalaS6RegistrationState: GalaS6RegistrationState = {
  status: "idle",
  message: "",
};

export function buildSeasonSixGalaSelections(
  program: SeasonSixGalaProgram,
  selections: Partial<Record<string, string[]>> = {},
): Record<string, string[]> {
  return Object.fromEntries(GALA_S6_COURSES
    .filter((course) => course.program === program)
    .map((course) => [course.id, [...(selections[course.id] ?? [])]]));
}

export function isSeasonSixGalaContinentalRiderEligible(rider: GalaS6Rider): boolean {
  if (rider.continentalAdmitted === true) return true;
  return [rider.mountain, rider.hills, rider.flat, rider.time_trial, rider.cobbles, rider.sprint]
    .every((value) => Number.isFinite(value) && value >= 1 && value <= SEASON_SIX_GALA.continentalCap);
}
