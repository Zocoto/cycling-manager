import type { RaceCalendarEdition } from "./race-calendar";
import type { RaceStageSegment } from "./race-profiles";
import { hasSpecialAbility } from "./special-abilities";

export type TourWear = { value: number; limit: 100 | 110 };
export type TourWearVersion = 1 | 2;
export const CURRENT_TOUR_WEAR_VERSION = 2;
export const TOUR_WEAR_PER_ENERGY_POINT = 0.05;

export const TOUR_WEAR_START_AT = "2026-12-16T23:00:00.000Z";
// Storage / settlement contract. The sporting rules are versioned separately.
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
  energySpent,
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
  /** Energy spent on this section, excluding the cost of existing wear. */
  energySpent?: number;
}): number {
  const terrainLoad = terrain === "climb"
    ? 1 + clamp(averageGradientPct, 0, 10) * 0.022
    : terrain === "descent" ? 0.82 : 1;
  const exposedEffort = inBreakaway
    ? 1.15 - (clamp(breakawayRating, 30, 100) - 50) * 0.006
    : 0;
  // Tours already running on the original rules have no measured effort.
  const costPerKm = timeTrial ? 0.07 : energySpent === undefined ? 0.038 : 0.0375;
  const load = distanceKm * costPerKm * terrainLoad * (cobbles ? 1.08 : 1) *
    (1 + clamp(effort, 0, 0.5) + exposedEffort - clamp(shelter, 0, 0.27));
  if (energySpent === undefined || distanceKm <= 0) return load;

  // Redistribute the load around a steady pace. Sheltered kilometres cost
  // less and sustained efforts cost more. The bounds scale with distance so
  // splitting a sector into extra simulation ticks cannot inflate the bill.
  const steadyCost = timeTrial ? 0.50 : 0.32;
  const excess = clamp(energySpent - steadyCost * distanceKm,
    -0.085 * distanceKm, (timeTrial ? 0.40 : 0.24) * distanceKm);
  return load + excess * TOUR_WEAR_PER_ENERGY_POINT;
}

function wearPressure(value: number) {
  return clamp((value - 25) / 75, 0, 85 / 75);
}

export function getTourWearEnergyMultiplier(wearValue: number, version: TourWearVersion = CURRENT_TOUR_WEAR_VERSION): number {
  if (version === 1) return 1 + 0.64 * Math.pow(clamp((wearValue - 45) / 55, 0, 1.15), 1.8);
  const pressure = wearPressure(wearValue);
  return 1 + pressure * (0.38 + 0.30 * pressure);
}

/** Temporary loss of pace, also noticeable with energy still in reserve. */
export function getTourWearPerformancePenalty(wearValue: number): number {
  const pressure = wearPressure(wearValue);
  return pressure * (1.8 + 2 * pressure);
}

export function getTourWearAttackMultiplier(wearValue: number, form: number, version: TourWearVersion = CURRENT_TOUR_WEAR_VERSION): number {
  const onset = version === 1 ? 44 : 25;
  const wearMultiplier = 1 - clamp((wearValue - onset) / (94 - onset), 0, 1);
  return wearMultiplier * clamp((form - 25) / 35, 0, 1);
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}
