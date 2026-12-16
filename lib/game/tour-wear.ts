import type { RaceCalendarEdition } from "./race-calendar";
import type { RaceStageSegment } from "./race-profiles";
import { hasSpecialAbility } from "./special-abilities";

export type TourWear = { value: number; limit: 100 | 110 };

export const TOUR_WEAR_START_AT = "2026-12-16T23:00:00.000Z";
export const TOUR_WEAR_ENGINE_SUFFIX = "+tour-wear-v1";

export function isTourWearScheduled(
  edition: Pick<RaceCalendarEdition, "raceFormat" | "stages">,
): boolean {
  const firstDeparture = edition.stages.find((stage) => stage.stageNumber === 1)?.departureAt;
  return edition.raceFormat === "stage_race" && edition.stages.length > 1 &&
    Boolean(firstDeparture && Date.parse(firstDeparture) >= Date.parse(TOUR_WEAR_START_AT));
}

export function getInitialTourWear(rider: Parameters<typeof hasSpecialAbility>[0]): TourWear {
  return { value: 0, limit: hasSpecialAbility(rider, "tour_resilience") ? 110 : 100 };
}

export function recoverTourWear(wear: TourWear, recovery: number, daysElapsed: number): TourWear {
  if (daysElapsed <= 0) return wear;
  const overnightRecovery = 1.4 + (clamp(recovery, 30, 95) - 40) * 0.041;
  const fullRestDays = daysElapsed - 1;
  return {
    ...wear,
    value: Math.max(0, wear.value - overnightRecovery * (1 + fullRestDays * 2)),
  };
}

export function getTourWearIncrement({
  distanceKm,
  terrain,
  averageGradientPct = 0,
  cobbles = false,
  effort = 0,
  shelter = 0,
  breakawayRating = 50,
  inBreakaway = false,
  timeTrial = false,
}: {
  distanceKm: number;
  terrain?: RaceStageSegment["terrain"];
  averageGradientPct?: number;
  cobbles?: boolean;
  effort?: number;
  shelter?: number;
  breakawayRating?: number;
  inBreakaway?: boolean;
  timeTrial?: boolean;
}): number {
  const terrainLoad = terrain === "climb"
    ? 1 + clamp(averageGradientPct, 0, 10) * 0.022
    : terrain === "descent" ? 0.82 : 1;
  const exposedEffort = inBreakaway
    ? 1.15 - (clamp(breakawayRating, 30, 100) - 50) * 0.006
    : 0;
  return distanceKm * (timeTrial ? 0.07 : 0.038) * terrainLoad * (cobbles ? 1.08 : 1) *
    (1 + clamp(effort, 0, 0.5) + exposedEffort - clamp(shelter, 0, 0.27));
}

export function getTourWearEnergyMultiplier(wearValue: number): number {
  return 1 + 0.64 * Math.pow(clamp((wearValue - 45) / 55, 0, 1.15), 1.8);
}

export function getTourWearAttackMultiplier(wearValue: number, form: number): number {
  const wearMultiplier = 1 - clamp((wearValue - 44) / 50, 0, 1);
  return wearMultiplier * clamp((form - 25) / 35, 0, 1);
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}
