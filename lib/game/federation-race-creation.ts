export const FEDERATION_RACE_CREATION_START_GAME_YEAR = 4;
export const FEDERATION_RACE_CREATION_SCORE_THRESHOLD = 60;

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

const FEDERATION_RACE_CATEGORY_COSTS: Record<
  FederationRaceCategoryCode,
  {
    creationMoney: number;
    moneyPerExtraStage: number;
    creationReputation: number;
    reputationPerExtraStage: number;
    annualMaintenance: number;
    maintenancePerExtraStage: number;
  }
> = {
  regional: {
    creationMoney: 300_000,
    moneyPerExtraStage: 75_000,
    creationReputation: 20,
    reputationPerExtraStage: 4,
    annualMaintenance: 90_000,
    maintenancePerExtraStage: 20_000,
  },
  national: {
    creationMoney: 900_000,
    moneyPerExtraStage: 250_000,
    creationReputation: 50,
    reputationPerExtraStage: 8,
    annualMaintenance: 300_000,
    maintenancePerExtraStage: 75_000,
  },
  continental: {
    creationMoney: 3_000_000,
    moneyPerExtraStage: 750_000,
    creationReputation: 120,
    reputationPerExtraStage: 15,
    annualMaintenance: 1_000_000,
    maintenancePerExtraStage: 250_000,
  },
};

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

export type FederationRaceCreationScore = {
  nationRank: number | null;
  rankingPoints: number;
  completedObjectiveCount: number;
  objectivePoints: number;
  existingRaceCount: number;
  calendarPenaltyPerRace: number;
  calendarPenalty: number;
  organizationPrestige?: number;
  organizationPrestigeBonus?: number;
  total: number;
  threshold: number;
  continentalThreshold: number;
  eligible: boolean;
};

export function buildFederationRaceCreationScore({
  nationRank,
  completedObjectiveCount,
  existingRaceCount,
}: {
  nationRank: number | null;
  completedObjectiveCount: number;
  existingRaceCount: number;
}): FederationRaceCreationScore {
  const normalizedRank = nationRank == null ? 173 : Math.max(1, nationRank);
  const normalizedObjectives = Math.max(
    0,
    Math.min(5, Math.trunc(completedObjectiveCount)),
  );
  const normalizedRaceCount = Math.max(0, Math.trunc(existingRaceCount));
  const rankingPoints = Math.max(0, 41 - normalizedRank);
  const objectivePoints = normalizedObjectives * 15;
  const calendarPenalty = normalizedRaceCount * 10;
  const total = Math.max(
    0,
    Math.min(100, rankingPoints + objectivePoints - calendarPenalty),
  );

  return {
    nationRank,
    rankingPoints,
    completedObjectiveCount: normalizedObjectives,
    objectivePoints,
    existingRaceCount: normalizedRaceCount,
    calendarPenaltyPerRace: 10,
    calendarPenalty,
    total,
    threshold: FEDERATION_RACE_CREATION_SCORE_THRESHOLD,
    continentalThreshold: FEDERATION_RACE_CREATION_SCORE_THRESHOLD,
    eligible: total >= FEDERATION_RACE_CREATION_SCORE_THRESHOLD,
  };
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
}: {
  categoryCode: FederationRaceCategoryCode;
  stageCount: number;
}): FederationRaceCost {
  const category = FEDERATION_RACE_CATEGORY_COSTS[categoryCode];
  const extraStages = Math.max(0, Math.min(7, Math.trunc(stageCount) - 1));
  return {
    creationMoney:
      category.creationMoney + category.moneyPerExtraStage * extraStages,
    creationReputation:
      category.creationReputation +
      category.reputationPerExtraStage * extraStages,
    annualMaintenance:
      category.annualMaintenance +
      category.maintenancePerExtraStage * extraStages,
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
