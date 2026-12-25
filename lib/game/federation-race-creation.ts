export const FEDERATION_RACE_CREATION_START_GAME_YEAR = 4;

// World is reachable by promotion only. Never build the create menu from these keys.
export const FEDERATION_RACE_TIER_REQUIREMENTS = {
  regional: { office: 1, renown: 0 },
  national: { office: 1, renown: 400 },
  continental: { office: 2, renown: 550 },
  world: { office: 3, renown: 700 },
} as const;

export const FEDERATION_RACE_CATEGORY_OPTIONS = [
  { code: "continental", label: "Continentale" },
  { code: "national", label: "Nationale" },
  { code: "regional", label: "Régionale" },
] as const;

export type FederationRaceCategoryCode =
  (typeof FEDERATION_RACE_CATEGORY_OPTIONS)[number]["code"];
export type FederationRaceFormat = "one_day" | "stage_race";
export type FederationRaceStageType =
  | "road"
  | "individual_time_trial"
  | "team_time_trial"
  | "prologue";
export type FederationRaceProfileType =
  | "flat"
  | "sprint"
  | "hilly"
  | "mountain"
  | "cobbles"
  | "time_trial"
  | "mixed";
export type FederationRaceTerrainType = "flat" | "climb" | "descent";
export type FederationRaceSurfaceType = "asphalt" | "cobbles";
export type FederationRaceDaySlot = "early" | "late";

export type FederationRaceCost = {
  creationMoney: number;
  creationReputation: number;
  annualMaintenance: number;
};

export type FederationRaceCreationTerms = {
  officeLevel: number;
  // Only the price uses the renown locked on the first draft.
  renown: number;
  liveRenown?: number;
  denseCalendar: boolean;
  existingRaceCount: number;
  capacity: number;
};

export function meetsFederationRaceCreationTier(
  category: FederationRaceCategoryCode,
  terms?: FederationRaceCreationTerms,
) {
  if (!terms || !FEDERATION_RACE_CATEGORY_OPTIONS.some((option) => option.code === category)) return false;
  const minimum = FEDERATION_RACE_TIER_REQUIREMENTS[category];
  return terms.officeLevel >= minimum.office && (terms.liveRenown ?? terms.renown) >= minimum.renown;
}

const FEDERATION_RACE_CATEGORY_COSTS = {
  regional: { base: 150_000, extra: 50_000, maintenance: 20_000 },
  national: { base: 450_000, extra: 150_000, maintenance: 40_000 },
  continental: { base: 1_200_000, extra: 400_000, maintenance: 80_000 },
};

export function getFederationRaceAdjustments(terms?: FederationRaceCreationTerms) {
  const officeLevel = terms?.officeLevel ?? 0;
  const rate = terms?.denseCalendar && officeLevel >= 3 ? 7 - officeLevel : 5;
  return {
    renownDiscount: Math.min(10, Math.floor((terms?.renown ?? 0) / 100)),
    officeDiscount: Math.min(10, officeLevel * 2),
    calendarIncrease: Math.min(25, rate * (terms?.existingRaceCount ?? 0)),
  };
}

export type FederationRaceSegmentBlueprint = {
  distanceKm: number;
  terrainType: FederationRaceTerrainType;
  surfaceType: FederationRaceSurfaceType;
  averageGradientPct: number;
};

export type FederationRaceStageBlueprint = {
  name: string;
  stageType: FederationRaceStageType;
  profileType: FederationRaceProfileType;
  segments: FederationRaceSegmentBlueprint[];
};

export function getFederationRaceTimeTrialError(
  targetGameYear: number,
  raceFormat: FederationRaceFormat,
  stages: readonly Pick<FederationRaceStageBlueprint, "stageType" | "profileType">[],
): string | null {
  if (targetGameYear < 7 || raceFormat !== "stage_race") return null;
  const hasTeamTimeTrial = stages.some(stage => stage.stageType === "team_time_trial");
  const hasSelectiveStage = stages.some(stage =>
    stage.stageType === "road" && stage.profileType !== "flat" && stage.profileType !== "sprint",
  );
  return hasTeamTimeTrial && !hasSelectiveStage
    ? "Un tour sans étape en ligne sélective doit utiliser un contre-la-montre individuel plutôt que par équipes."
    : null;
}

export function getFederationRaceStageDistance(
  stage: FederationRaceStageBlueprint,
): number {
  return stage.segments.reduce(
    (total, segment) => total + segment.distanceKm,
    0,
  );
}

export function getFederationRaceCost({
  categoryCode,
  stageCount,
  terms,
}: {
  categoryCode: FederationRaceCategoryCode;
  stageCount: number;
  terms?: FederationRaceCreationTerms;
}): FederationRaceCost {
  const category = FEDERATION_RACE_CATEGORY_COSTS[categoryCode];
  const count = Math.max(1, Math.min(8, Math.trunc(stageCount)));
  const base = category.base + category.extra * (count - 1);
  const { renownDiscount, officeDiscount, calendarIncrease } = getFederationRaceAdjustments(terms);
  return {
    creationMoney: Math.round(base * (100 - renownDiscount - officeDiscount + calendarIncrease) / 100_000) * 1_000,
    creationReputation: 0,
    annualMaintenance: category.maintenance * count,
  };
}

export function getFederationRaceScheduledSlot({
  startDay,
  startSlot,
  stageIndex,
}: {
  startDay: number;
  startSlot: FederationRaceDaySlot;
  stageIndex: number;
}): { dayNumber: number; daySlot: FederationRaceDaySlot } {
  const slotIndex =
    (Math.max(1, Math.trunc(startDay)) - 1) * 2 +
    (startSlot === "late" ? 1 : 0) +
    Math.max(0, Math.trunc(stageIndex));
  return {
    dayNumber: Math.floor(slotIndex / 2) + 1,
    daySlot: slotIndex % 2 === 0 ? "early" : "late",
  };
}

type ProfilePreset = Exclude<FederationRaceProfileType, "sprint">;
const PRESETS: Record<ProfilePreset, [number, number, "cobbles"?][]> = {
  flat: [[30, 0], [25, 0], [25, 0], [25, 0], [20, 0], [15, 0], [10, 0]],
  hilly: [[30, 0], [8, 4], [8, -4], [26, 0], [6, 6], [8, -4.5], [30, 0], [5, 6], [6, -5], [18, 0], [5, 5]],
  mountain: [[35, 0], [18, 6], [18, -6], [24, 0], [15, 7], [15, -7], [18, 0], [17, 7.5]],
  cobbles: [[30, 0], [25, 0], [10, 0, "cobbles"], [20, 0], [8, 0, "cobbles"], [15, 0], [10, 0, "cobbles"], [10, 0], [7, 0, "cobbles"], [10, 0], [6, 0, "cobbles"], [4, 0]],
  mixed: [[30, 0], [10, 3], [10, -3], [25, 0], [8, 4], [8, -4], [29, 0], [25, 0], [15, 0]],
  time_trial: [[10, 0], [5, 3], [5, -3], [10, 0]],
};

export function createFederationRaceStage(profileType: ProfilePreset, name: string): FederationRaceStageBlueprint {
  return {
    name,
    profileType,
    stageType: profileType === "time_trial" ? "individual_time_trial" : "road",
    segments: PRESETS[profileType].map(([distanceKm, averageGradientPct, surfaceType]) => ({
      distanceKm,
      averageGradientPct,
      terrainType: averageGradientPct === 0 ? "flat" : averageGradientPct > 0 ? "climb" : "descent",
      surfaceType: surfaceType ?? "asphalt",
    })),
  };
}

// A hand-edited route must keep its advertised profile in sync with the terrain.
export function inferFederationRaceProfile(stage: FederationRaceStageBlueprint): ProfilePreset {
  if (stage.stageType !== "road") return "time_trial";
  if (stage.segments.some(segment => segment.surfaceType === "cobbles")) return "cobbles";
  let climbKm = 0;
  let rise = 0;
  let hills = 0;
  for (const segment of stage.segments) {
    if (segment.terrainType !== "climb") {
      climbKm = 0;
      rise = 0;
      continue;
    }
    climbKm += segment.distanceKm;
    rise += segment.distanceKm * segment.averageGradientPct;
    if (climbKm >= 15 && rise >= 5.5 * climbKm) return "mountain";
    if (climbKm >= 3 && rise >= 4.5 * climbKm) hills++;
  }
  if (hills) return "hilly";
  return stage.segments.some(segment => segment.terrainType === "climb") ? "mixed" : "flat";
}

type CalendarSlot = {
  unavailable: boolean;
  existingRaceCount: number;
  countryConflict?: string | null;
  permitsCobbledClassic?: boolean;
};

type CalendarDay = {
  dayNumber: number;
  forbiddenLabel: string | null;
  early: CalendarSlot;
  late: CalendarSlot;
};

export function getFederationRaceStartOptions(
  calendar: CalendarDay[],
  stages: readonly FederationRaceStageBlueprint[],
) {
  const days = new Map(calendar.map(day => [day.dayNumber, day]));
  const cobbledClassic = stages.length === 1 && stages[0].profileType === "cobbles";
  return calendar.flatMap(({ dayNumber: startDay }) => (["early", "late"] as const).map(startSlot => {
    let competition = 0;
    let reason = "";
    for (let stageIndex = 0; stageIndex < stages.length; stageIndex++) {
      const { dayNumber, daySlot } = getFederationRaceScheduledSlot({ startDay, startSlot, stageIndex });
      const day = days.get(dayNumber);
      const slot = day?.[daySlot];
      if (!day || !slot) reason = "Fin de saison";
      else if (day.forbiddenLabel || dayNumber === 1) reason = `J${dayNumber} · ${day.forbiddenLabel ?? "Ouverture"}`;
      else if (slot.countryConflict && !(cobbledClassic && slot.permitsCobbledClassic)) {
        reason = `J${dayNumber} · ${slot.countryConflict}`;
      } else if (slot.unavailable) reason = `J${dayNumber} · Créneau réservé`;
      else competition += slot.existingRaceCount;
      if (reason) break;
    }
    return { startDay, startSlot, competition, reason, key: `${startDay}-${startSlot}` };
  }));
}
