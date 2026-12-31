import { getClimbBlocks, type RaceSegmentPrime, type RaceStageSegment } from "./race-profiles";
import { applyEliteNativeRatingPremium } from "./elite-native-ratings";
import {
  getTimeTrialClimbRating,
  withTimeTrialClimbWeights,
  type TimeTrialClimbSegment,
} from "./time-trial-climb-rating";
import { isUrbanCobbles, normalizeUrbanCobblesSegments } from "./urban-cobbles";
import { PERFORMANCE_PREPARATION_FACILITIES, type PerformancePreparationType } from "./performance-preparation";
import type { NationalJerseyDraft } from "./national-jersey-preview";
import { createRaceTeamWorkRecorder } from "./race-team-work";
import { getDomestiqueBreakawayInitiativeChance } from "./race-breakaway-initiative";
import {
  getSprintTrainDelivery,
  MINIMUM_SPRINT_TRAIN_ENERGY,
} from "./sprint-train";
import type { RaceProfileType } from "./race-calendar";
import {
  compareRaceFavoriteCandidates,
  getStageFavoriteScore,
} from "./race-favorites";
import type { StageEquipmentChange, StageEquipmentSnapshot } from "./race-stage-equipment";
import type {
  StageRaceJerseyType,
  StageRaceJerseyVisual,
} from "./stage-race-jerseys";
import type {
  ContinentalChampionshipCode,
  RiderJerseyAppearance,
} from "@/lib/rider-jersey";
import {
  getRiderRaceDuty,
  MAX_RACE_ATTACK_ORDERS,
  type RaceAttackOrder,
  type RaceTeamStrategy,
  type RiderRaceDuty,
} from "./race-strategy";
import {
  applyEquipmentRatingBonuses,
  hasEffectiveOwnResearchBonus,
  type EquipmentEffects,
} from "./equipment";
import {
  BOTTLE_CARRIER_ENERGY_REDUCTION,
  getBottleCarrierSupportEnergyCostMultiplier,
  getLeaderProtectionContributionMultiplier,
  getLocomotiveEnergyCostMultiplier,
  getSupportAbilityMultiplier,
} from "./equipment-support-abilities";
import {
  DEFAULT_TIME_TRIAL_RIDER_PLAN,
  TIME_TRIAL_EFFORT_EFFECTS,
  isTimeTrialEffortMode,
  type TimeTrialRiderPlan,
} from "./time-trial-preparation";
import { getRiderExperienceRaceBonus } from "./rider-experience";
import type { RiderPersonalityKey } from "./rider-personalities";
import {
  DEFAULT_RIDER_MORALE,
  getRiderMoraleExecutionBias,
  getRiderTimeTrialMoraleExecutionBias,
  normalizeRiderMorale,
} from "./rider-morale";
import {
  applyMetronomeToRaceDaySwing,
  doesCyclocrossmanAvoidCobbledCrash,
  FLAHUTE_ENERGY_COST_REDUCTION,
  getCyclocrossmanTerrainBonus,
  getCrowdSurgeBonus,
  getPistardTimeTrialBonus,
  hasSpecialAbility,
  NAIL_LAYER_PUNCTURE_CHANCE,
  NAIL_LAYER_MIN_GAP_SECONDS,
  NAIL_LAYER_MIN_ESCAPE_KM,
  type RiderSpecialAbility,
} from "./special-abilities";
import {
  resolveCrashMedicalOutcome,
  type CrashInjuryType,
  type RiderInjuryDiagnosisCode,
} from "./health-center";
import {
  applyRaceWeatherRatingAdjustments,
  getRiderClimateProfile,
  getRaceCrosswindIncidentRisk,
  getRaceWeatherCrashRiskBonus,
  getRaceWeather,
  isRaceWeatherCharacteristicForCountry,
  type RaceWeather,
  type RiderClimateProfile,
} from "./race-weather";
import {
  getHomeAdvantageProgramEffects,
  getNationalTechnicalLaboratoryEffects,
  type FederalMedicalNetworkEffects,
  type HomeAdvantageProgramSpecialization,
  type NationalTechnicalLaboratorySpecialization,
} from "./federation-infrastructure-effects";
import {
  evolveBreakawayMomentum,
  getContextualBreakawayGapCeiling,
  getContextualBreakawayTargetGapSeconds,
  getContextualBreakawayMaximum,
  getControlledBreakawayGapSeconds,
  splitRaceSegmentIntoSimulationTicks,
} from "./race-dynamics";
import {
  evolveRacePursuitState,
  getLateChaseClosingSeconds,
  getPelotonBreakawayReleaseChance,
  getRacePursuitTargetPressure,
  INITIAL_RACE_PURSUIT_STATE,
  shouldResumePelotonChase,
} from "./race-pursuit-dynamics";
import {
  DYNAMIC_COUNTER_ATTACK_COOLDOWN_KM,
  DYNAMIC_DECISIVE_ATTACK_COOLDOWN_KM,
  findBestDynamicAttackWindow,
  isDynamicAttackCooldownReady,
  type DynamicAttackWindow,
} from "./race-attack-dynamics";
import {
  INITIAL_BREAKAWAY_COOPERATION_STATE,
  evolveBreakawayCooperation,
  type BreakawayCooperationState,
} from "./race-breakaway-cooperation";
import {
  RACE_TACTICAL_DOCTRINES_ENABLED,
  RACE_TACTICAL_DOCTRINES,
  isRaceTacticalDoctrineCode,
  isRaceTacticalDoctrineEligible,
  isRaceTacticalDoctrineUnlocked,
  validateRaceTacticalAssignments,
  type RaceTacticalBriefing,
  type RaceTacticalDoctrineCode,
  type RaceTacticalReport,
} from "./race-tactics";
import {
  applyWeatherCenterEnergyCostReduction,
  applyWeatherCenterPerformanceBonus,
  getWeatherCenterSpecializationEffects,
  type WeatherCenterSpecialization,
} from "./weather-center-specialization";
import {
  applyPercentageToRating,
  getSpecializationScaledPercentage,
  isDifficultAeroWeather,
  type IndoorTrackSpecialization,
  type WelcomeCenterSpecialization,
  type WindTunnelSpecialization,
} from "./race-infrastructure-specializations";
import { applyFanClubRaceRatingBoost } from "./fan-club-race-boost";
import { applyFavoriteRaceRatingBonus } from "./rider-favorite-races";
import {
  getRiderPhysiologyProfileModifier,
  getRiderPhysiologyTerrainModifier,
  lockRiderPhysiology,
  type RiderPhysiology,
} from "./rider-physiology";
import {
  getTeamTimeTrialCohesionMultiplier,
  getTeamTimeTrialCoreSize,
} from "./team-time-trial";
import {
  CURRENT_TOUR_WEAR_VERSION,
  TOUR_WEAR_PER_ENERGY_POINT,
  getInitialTourWear,
  getTourWearAttackMultiplier,
  getTourWearEnergyMultiplier,
  getTourWearIncrement,
  getTourWearPerformancePenalty,
  type TourWear,
  type TourWearVersion,
} from "./tour-wear";

export {
  RIDER_SPECIAL_ABILITIES,
  type RiderSpecialAbility,
} from "./special-abilities";

export const RACE_ROLES = [
  "auto",
  "leader",
  "sprinter",
  "leader_sprinter",
  "protected_rider",
  "leadout",
  "free_agent",
  "domestique",
  "mountain_classification",
] as const;

export type RaceRole = (typeof RACE_ROLES)[number];

export const RACE_ROLE_LABELS: Record<RaceRole, string> = {
  auto: "Automatique",
  leader: "Leader",
  sprinter: "Sprinteur",
  leader_sprinter: "Leader / sprinteur",
  protected_rider: "Coureur protégé",
  leadout: "Poisson pilote",
  free_agent: "Électron libre",
  domestique: "Équipier",
  mountain_classification: "Classement montagne",
};

export function isRaceLeaderRole(role: RaceRole) {
  return role === "leader" || role === "leader_sprinter";
}

export function isRaceSprinterRole(role: RaceRole) {
  return role === "sprinter" || role === "leader_sprinter";
}

export function isRaceProtectedRiderRole(role: RaceRole) {
  return role === "protected_rider";
}

/** Only a designated role may shelter a rider; rankings never override a DS role. */
function isRaceProtectionRole(role: RaceRole) {
  return isRaceLeaderRole(role) || isRaceSprinterRole(role) || isRaceProtectedRiderRole(role);
}

export type SimulationStageType =
  "road" | "individual_time_trial" | "team_time_trial" | "prologue";

export type RiderSimulationRatings = {
  flat: number;
  mountain: number;
  hills: number;
  cobbles: number;
  downhill: number;
  sprint: number;
  acceleration: number;
  timeTrial: number;
  prologue: number;
  endurance: number;
  resistance: number;
  recovery: number;
  breakaway: number;
};

export type RiderNationalChampionship = {
  countryCode: string;
  championshipType: "road" | "time_trial";
  nationalDesign?: NationalJerseyDraft;
};
export type RiderWorldChampionship = {
  championshipType: "road" | "time_trial";
};
export type RiderContinentalChampionship = {
  continentCode: ContinentalChampionshipCode;
  championshipType: "road" | "time_trial";
};

export type RiderSimulationInput = {
  id: string;
  name: string;
  teamId: string;
  teamName: string;
  teamPrimaryColor: string;
  teamSecondaryColor: string;
  teamJersey?: RiderJerseyAppearance;
  avatarProfileKey?: string | null;
  avatarSeed?: number | string | null;
  nationalChampionships?: Partial<
    Record<
      RiderNationalChampionship["championshipType"],
      RiderNationalChampionship
    >
  >;
  activeNationalChampion?: RiderNationalChampionship | null;
  worldChampionships?: Partial<
    Record<RiderWorldChampionship["championshipType"], RiderWorldChampionship>
  >;
  activeWorldChampion?: RiderWorldChampionship | null;
  quadrennialChampionships?: Partial<Record<"road" | "time_trial", RiderWorldChampionship>>;
  activeQuadrennialChampion?: RiderWorldChampionship | null;
  continentalChampionships?: Partial<
    Record<
      RiderContinentalChampionship["championshipType"],
      RiderContinentalChampionship
    >
  >;
  activeContinentalChampion?: RiderContinentalChampionship | null;
  classificationJersey?: StageRaceJerseyType | null;
  classificationJerseyVisual?: StageRaceJerseyVisual | null;
  age: number;
  form: number;
  tourWear?: TourWear;
  morale?: number;
  popularity?: number;
  crowdSurgeSegmentNumber?: number;
  personalityKey?: RiderPersonalityKey | null;
  physiology?: RiderPhysiology | null;
  careerRaceDays?: number;
  countryCode?: string | null;
  climateProfile?: RiderClimateProfile;
  localRaceBonus?: number;
  favoriteRaceBonus?: number;
  nationalTechnicalLabBonus?: number;
  localRaceCountryCodes?: string[];
  reconnaissanceBonus?: number;
  fanClubSupport?: {
    mobilizedSupporters: number;
    fervor: number;
    ratingBoost: number;
  };
  performancePreparations?: Array<{
    type: PerformancePreparationType;
    bonusStartGameDay: number;
    bonusEndGameDay: number;
    ratingBonus: number;
  }>;
  role: RaceRole;
  raceDuty?: RiderRaceDuty | null;
  generalClassificationProtected?: boolean;
  mountainPointsTarget?: boolean;
  specialAbility?: RiderSpecialAbility | null;
  specialAbilities?: RiderSpecialAbility[];
  ratings: RiderSimulationRatings;
  equipmentEffects?: EquipmentEffects;
  equipmentEffectsByStageId?: Record<string, EquipmentEffects>;
  stageEquipmentChangesByStageId?: Record<string, StageEquipmentChange>;
  stageEquipmentSnapshot?: StageEquipmentSnapshot;
  ownResearchBonusApplied?: boolean;
  mechanicalIncidentTimeReductionPct?: number;
  weatherCenterSpecialization?: WeatherCenterSpecialization | null;
  weatherCenterEnergyCostReductionPercentage?: number;
  indoorTrackSpecialization?: IndoorTrackSpecialization | null;
  windTunnelSpecialization?: WindTunnelSpecialization | null;
  welcomeCenterSpecialization?: WelcomeCenterSpecialization | null;
  federalMedicalNetworkEffects?: FederalMedicalNetworkEffects | null;
  nationalTechnicalLaboratorySpecialization?: NationalTechnicalLaboratorySpecialization | null;
  federalTechnicalLaboratoryRelayAllowancePercentage?: number;
  teamRegistrationCountryCode?: string | null;
  infrastructureEnergyCostReductionPercentage?: number;
};

export type StageSimulationInput = {
  /** Public pre-race favorite ranking, frozen before running the engine. */
  careerAchievementFavorites?: string[];
  /** Explicit DS appointments for result morale, frozen before automatic roles. */
  personalityLeadershipByRiderId?: Record<string, {
    personalityKey: "ambitieux" | "colerique";
    stageRole?: RaceRole;
    generalRole?: RaceRole;
  }>;
  id: string;
  name: string;
  stageType: SimulationStageType;
  profileType: RaceProfileType;
  raceCountryCode?: string | null;
  federationHomeAdvantageBonus?: number;
  federationHomeAdvantageSpecialization?: HomeAdvantageProgramSpecialization | null;
  gameDayIndex?: number;
  isStageRace: boolean;
  /** Frozen with the first official simulation of this tour. */
  tourWearEnabled?: true;
  tourWearVersion?: TourWearVersion;
  stageNumber?: number;
  stageCount?: number;
  /** Calendar editions use one road final for the Imprévisible effect. */
  isFinalRoadStage?: boolean;
  seed: string | number;
  weather?: RaceWeather;
  segments: RaceStageSegment[];
  riders: RiderSimulationInput[];
  unavailableRiderIds?: string[];
  generalClassification?: Array<{
    riderId: string;
    elapsedTimeSeconds: number;
  }>;
  mountainObjectiveRiderIds?: Record<string, string>;
  teamStrategies?: RaceTeamStrategy[];
  teamTacticalBriefings?: RaceTacticalBriefing[];
  timeTrialPlans?: Record<string, TimeTrialRiderPlan>;
};

export type RaceGroupSnapshot = {
  id: string;
  label: string;
  type: "breakaway" | "chase" | "peloton" | "dropped" | "time_trial";
  riderIds: string[];
  gapToLeaderSeconds: number;
  elapsedTimeSeconds?: number;
  averageEnergy: number;
};

export const RACE_INCIDENT_TYPES = [
  "puncture",
  "crosswind",
  "crash_individual",
  "crash_mass",
] as const;

export type RaceIncidentType = (typeof RACE_INCIDENT_TYPES)[number];

export type RaceIncident = {
  id: string;
  type: RaceIncidentType;
  riderIds: string[];
  abandonedRiderIds: string[];
  label: string;
};

export const RACE_INJURY_SEVERITIES = ["minor", "moderate", "serious"] as const;

export type RaceInjurySeverity = (typeof RACE_INJURY_SEVERITIES)[number];

export type RaceInjury = {
  riderId: string;
  segmentNumber: number;
  type: CrashInjuryType;
  diagnosisCode: RiderInjuryDiagnosisCode;
  label: string;
  severity: RaceInjurySeverity;
  recoveryHours: number;
  recoveryDays: number;
};

type RaceAbandonmentBase = {
  riderId: string;
  segmentNumber: number;
};

export type RaceAbandonment = RaceAbandonmentBase & ({
  reason: "crash";
  injury: Omit<RaceInjury, "riderId" | "segmentNumber">;
} | {
  reason: "tour_wear";
  injury?: undefined;
});

export type RaceTimelineSnapshot = {
  segmentNumber: number;
  completedDistanceKm: number;
  groups: RaceGroupSnapshot[];
  /** Whole-percent energy at the checkpoint, in resolvedRiders order. */
  riderEnergies?: number[];
  /** Whole points of tour wear at the checkpoint, in resolvedRiders order. */
  riderTourWear?: number[];
  incidents: RaceIncident[];
  abandonments: RaceAbandonment[];
  commentary: string[];
  /** Road contacts recorded independently of the shortened commentary and finish groups. */
  pelotonCatches?: RacePelotonCatch[];
};

export type RacePelotonCatch = { riderId: string; rejoined: boolean };

export type RaceVisualFrame = {
  segmentNumber: number;
  completedDistanceKm: number;
  groups: RaceGroupSnapshot[];
  sourceTimelineIndex: number;
  /** Optional tactical data only produced by the dynamic road engine. */
  frontDynamics?: {
    breakawayCooperation: number;
    activeRelayRiderIds: string[];
    chasePressure: number;
  };
};

export type RacePrimeResult = {
  segmentNumber: number;
  prime: RaceSegmentPrime;
  classification: Array<{
    riderId: string;
    rank: number;
    points: number;
  }>;
};

export type StageSimulationResult = {
  /** Frozen sporting finish category; absent on historical locks. */
  roadFinishMode?: RoadFinishMode;
  teamWork?: import("./race-team-work").RaceTeamWorkPeriod[];
  personalityEvents?: RacePersonalityEvent[];
  stageId: string;
  seed: string;
  resolvedRiders: RiderSimulationInput[];
  timeline: RaceTimelineSnapshot[];
  /**
   * Optional high-frequency visual stream. Official sporting events stay in
   * `timeline`; this stream only makes live and replay movement more fluid.
   * Keeping it optional preserves simulations saved before its introduction.
   */
  visualTimeline?: RaceVisualFrame[];
  results: Array<{
    riderId: string;
    rank: number | null;
    status: "finished" | "did_not_finish" | "outside_time_limit";
    elapsedTimeSeconds: number;
    gapToWinnerSeconds: number;
    energyAfter: number;
    tourWear?: TourWear;
    injury: RaceInjury | null;
    abandonment: RaceAbandonment | null;
  }>;
  primes: RacePrimeResult[];
  mountainPoints: Record<string, number>;
  sprintPoints: Record<string, number>;
  tacticalReports?: RaceTacticalReport[];
};

export type RacePersonalityEvent = {
  riderId: string;
  distanceKm: number;
} & (
  | { kind: "solo_effort" }
  | { kind: "followed_move"; targetRiderId: string }
  | { kind: "saved_reserves" }
  | { kind: "recovery_support"; targetRiderId: string }
  | { kind: "finish_fluctuation"; effect: "positive" | "negative" }
  | { kind: "seized_counterattack" }
  | { kind: "cooperative_relay" }
  | { kind: "steady_relay" }
  | { kind: "sustained_pursuit" }
  | { kind: "cautious_descent" }
  | { kind: "avoided_wet_crash" }
);

export type StageAttackParticipant = {
  riderId: string;
  participationType: "breakaway" | "chase";
  firstSegmentNumber: number;
};

export function getStageAttackParticipants(
  simulation: StageSimulationResult,
): StageAttackParticipant[] {
  const participantByRiderId = new Map<string, StageAttackParticipant>();

  for (const snapshot of simulation.timeline) {
    for (const group of snapshot.groups) {
      if (group.type !== "breakaway" && group.type !== "chase") continue;

      for (const riderId of group.riderIds) {
        const existing = participantByRiderId.get(riderId);
        const participationType =
          existing?.participationType === "breakaway" ||
          group.type === "breakaway"
            ? "breakaway"
            : "chase";
        participantByRiderId.set(riderId, {
          riderId,
          participationType,
          firstSegmentNumber: Math.min(
            existing?.firstSegmentNumber ?? snapshot.segmentNumber,
            snapshot.segmentNumber,
          ),
        });
      }
    }
  }

  return [...participantByRiderId.values()].sort(
    (left, right) =>
      left.firstSegmentNumber - right.firstSegmentNumber ||
      left.riderId.localeCompare(right.riderId),
  );
}

export type StageRaceStandings = {
  general: Array<{
    riderId: string;
    elapsedTimeSeconds: number;
  }>;
  mountain: Array<{ riderId: string; points: number }>;
  sprint: Array<{ riderId: string; points: number }>;
  youth: Array<{ riderId: string; elapsedTimeSeconds: number }>;
  teams: Array<{
    teamId: string;
    teamName: string;
    elapsedTimeSeconds: number;
  }>;
};

export const FINAL_BATTLE_MAX_VISIBLE_RIDERS = 15;

export type FinalBattleScenario = {
  contenderIds: string[];
  decisiveContenderIds: string[];
  droppedRiderIds: string[];
  entryLeaderIds: string[];
  entryGroupLabel: string;
  entryGroups: Array<{
    id: string;
    label: string;
    gapToLeaderSeconds: number;
    riderIds: string[];
  }>;
  lateJoiners: Array<{
    riderId: string;
    fromGroupLabel: string;
    gapToLeaderSeconds: number;
  }>;
};

export function getFinalBattleRiderIds(simulation: StageSimulationResult) {
  return getFinalBattleScenario(simulation).contenderIds;
}

export function getLeadingFinishGroupRiderIds(
  simulation: StageSimulationResult,
) {
  const finalSnapshot = simulation.timeline.at(-1);
  if (!finalSnapshot) return [];

  const eligibleGroups = finalSnapshot.groups.filter(
    (group) => group.type !== "dropped" && group.type !== "time_trial",
  );
  if (eligibleGroups.length === 0) return [];

  const leadingGap = Math.min(
    ...eligibleGroups.map((group) => group.gapToLeaderSeconds),
  );
  return eligibleGroups
    .filter((group) => group.gapToLeaderSeconds === leadingGap)
    .flatMap((group) => group.riderIds);
}

export function isMassGroupFinish(
  simulation: StageSimulationResult,
  minimumGroupSize = 10,
) {
  // A compact group is not necessarily a mass sprint (mountains, classics,
  // reduced sprints). Historical locks keep their former visual fallback.
  if (simulation.roadFinishMode && simulation.roadFinishMode !== "mass_sprint") {
    return false;
  }
  const scenario = getFinalBattleScenario(simulation);
  const entrySnapshot =
    simulation.timeline.at(-2) ?? simulation.timeline.at(-1);
  if (!entrySnapshot) return false;

  const eligibleGroups = entrySnapshot.groups.filter(
    (group) => group.type !== "dropped" && group.type !== "time_trial",
  );
  const leadingGap = Math.min(
    ...eligibleGroups.map((group) => group.gapToLeaderSeconds),
  );
  const leadingGroups = eligibleGroups.filter(
    (group) => group.gapToLeaderSeconds === leadingGap,
  );
  const hasAttackAtTheFront = leadingGroups.some(
    (group) => group.type === "breakaway" || group.type === "chase",
  );
  const leadingFinishGroupRiderIds = getLeadingFinishGroupRiderIds(simulation);

  return (
    Number.isFinite(leadingGap) &&
    !hasAttackAtTheFront &&
    scenario.lateJoiners.length === 0 &&
    scenario.entryLeaderIds.length >= minimumGroupSize &&
    scenario.decisiveContenderIds.length >= minimumGroupSize &&
    leadingFinishGroupRiderIds.length >= minimumGroupSize
  );
}

export function getFinalBattleScenario(
  simulation: StageSimulationResult,
): FinalBattleScenario {
  const finalSnapshot = simulation.timeline.at(-1);
  const entrySnapshot = simulation.timeline.at(-2) ?? finalSnapshot;
  const orderedFinishers = simulation.results
    .filter(
      (result): result is typeof result & { rank: number } =>
        result.status === "finished" && result.rank !== null,
    )
    .sort((first, second) => first.rank - second.rank);
  const finisherIds = new Set(orderedFinishers.map((result) => result.riderId));
  const decisiveContenderIds = orderedFinishers
    .filter((result) => result.gapToWinnerSeconds === 0)
    .map((result) => result.riderId);

  if (!entrySnapshot || orderedFinishers.length === 0) {
    const contenderIds = (
      decisiveContenderIds.length > 0
        ? decisiveContenderIds
        : orderedFinishers.slice(0, 8).map((result) => result.riderId)
    ).slice(0, FINAL_BATTLE_MAX_VISIBLE_RIDERS);
    return {
      contenderIds,
      decisiveContenderIds: contenderIds,
      droppedRiderIds: [],
      entryLeaderIds: contenderIds,
      entryGroupLabel: "Groupe de tête",
      entryGroups: [
        {
          id: "fallback-leading-group",
          label: "Groupe de tête",
          gapToLeaderSeconds: 0,
          riderIds: contenderIds,
        },
      ],
      lateJoiners: [],
    };
  }

  const eligibleEntryGroups = entrySnapshot.groups.filter(
    (group) => group.type !== "dropped" && group.type !== "time_trial",
  );
  const leadingGap =
    eligibleEntryGroups.length > 0
      ? Math.min(
          ...eligibleEntryGroups.map((group) => group.gapToLeaderSeconds),
        )
      : 0;
  const leadingGroups = eligibleEntryGroups.filter(
    (group) => group.gapToLeaderSeconds === leadingGap,
  );
  const rankByRiderId = new Map(
    orderedFinishers.map((result) => [result.riderId, result.rank]),
  );
  const maximumVisibleRiders = FINAL_BATTLE_MAX_VISIBLE_RIDERS;
  const selectedEntryRiderIds: string[] = [];
  for (const group of [...eligibleEntryGroups].sort(
    (first, second) => first.gapToLeaderSeconds - second.gapToLeaderSeconds,
  )) {
    const groupFinishers = group.riderIds
      .filter((riderId) => finisherIds.has(riderId))
      .sort(
        (first, second) =>
          (rankByRiderId.get(first) ?? 999) -
          (rankByRiderId.get(second) ?? 999),
      );
    selectedEntryRiderIds.push(
      ...groupFinishers.slice(
        0,
        Math.max(0, maximumVisibleRiders - selectedEntryRiderIds.length),
      ),
    );
    if (selectedEntryRiderIds.length >= maximumVisibleRiders) break;
  }

  // Keep the entire timing group at the fifth position within the camera
  // limit. A chaser can finish in that group without catching the winner.
  const fifthGap = orderedFinishers[4]?.gapToWinnerSeconds;
  const candidateRiderIds = new Set([
    ...selectedEntryRiderIds,
    ...decisiveContenderIds,
    ...orderedFinishers
      .filter((result) => result.rank <= 5 || result.gapToWinnerSeconds === fifthGap)
      .map((result) => result.riderId),
  ]);
  const contenderIds = orderedFinishers
    .filter((result) => candidateRiderIds.has(result.riderId))
    .slice(0, maximumVisibleRiders)
    .map((result) => result.riderId);
  const contenderSet = new Set(contenderIds);
  const entryLeaderSet = new Set(
    leadingGroups
      .flatMap((group) => group.riderIds)
      .filter((riderId) => contenderSet.has(riderId)),
  );
  const entryGroups = entrySnapshot.groups
    .filter((group) => group.type !== "time_trial")
    .sort(
      (first, second) => first.gapToLeaderSeconds - second.gapToLeaderSeconds,
    )
    .map((group) => ({
      id: group.id,
      label: group.label,
      gapToLeaderSeconds: Math.max(0, group.gapToLeaderSeconds - leadingGap),
      riderIds: group.riderIds
        .filter((riderId) => contenderSet.has(riderId))
        .sort(
          (first, second) =>
            (rankByRiderId.get(first) ?? 999) -
            (rankByRiderId.get(second) ?? 999),
        ),
    }))
    .filter((group) => group.riderIds.length > 0);
  const entryLeaderIds = contenderIds.filter((riderId) =>
    entryLeaderSet.has(riderId),
  );
  const decisiveContenderSet = new Set(decisiveContenderIds);
  const lateJoiners = decisiveContenderIds
    .filter(
      (riderId) => contenderSet.has(riderId) && !entryLeaderSet.has(riderId),
    )
    .map((riderId) => {
      // Revenir dans le temps du vainqueur est distinct d'une simple place
      // dans le top 5. Conserver l'écart réel à l'entrée du dernier tronçon.
      const origin = entrySnapshot.groups.find(
        (group) =>
          group.type !== "time_trial" && group.riderIds.includes(riderId),
      );

      return {
        riderId,
        fromGroupLabel: origin?.label ?? "Groupe intercalé",
        gapToLeaderSeconds: origin
          ? Math.max(0, origin.gapToLeaderSeconds - leadingGap)
          : 0,
      };
    });

  return {
    contenderIds,
    decisiveContenderIds,
    droppedRiderIds: contenderIds.filter(
      (riderId) => !decisiveContenderSet.has(riderId),
    ),
    entryLeaderIds,
    entryGroupLabel: leadingGroups[0]?.label ?? "Groupe de tête",
    entryGroups,
    lateJoiners,
  };
}

type RiderState = {
  rider: RiderSimulationInput;
  energy: number;
  tourWear?: TourWear & { version: TourWearVersion; surgeEnergy: number };
  tourWearAbandonment?: Extract<RaceAbandonment, { reason: "tour_wear" }>;
  raceDayExecutionBonus: number;
  cobblesSectorExecutionBonus: number;
  decisiveAttackBonus: number;
  decisiveAttackGapPotentialSeconds?: number;
  injuryPerformancePenalty: number;
  finalSprintCrashFinishPenalty: number;
  elapsedTimeSeconds: number;
  group:
    | "breakaway"
    | "breakaway_2"
    | "chase"
    | "peloton"
    | "delayed"
    | "dropped"
    | "abandoned";
  groupSinceSegment: number;
  lostTimeSeconds: number;
  leaderRecoveryStatus?: "active" | "failed" | "survival";
  supportingLeaderId?: string;
  grupettoStatus?: "active" | "dropped";
  grupettoPacePressure?: number;
  collectiveWorkload?: number;
  lateRecoveryEffortSeconds?: number;
  tacticalFinishBonus?: number;
  tacticalNoiseMultiplier?: number;
  personalitySoloKm?: number;
  personalityFollowUsed?: boolean;
  personalityCounterUsed?: boolean;
  personalityPursuitUsed?: boolean;
  personalityCautiousKm?: number;
  personalityFinishVariation?: number;
};

const FRANC_TIREUR_SOLO_ENERGY_REDUCTION = 0.065;
const FRANC_TIREUR_SOLO_DISTANCE_LIMIT_KM = 24;
const SOLIDAIRE_RECOVERY_HELPER_SCORE_BONUS = 3.5;
const FONCEUR_COUNTERATTACK_PROBABILITY = 0.1;
const FONCEUR_COUNTERATTACK_ENERGY = 1;
const IMPREVISIBLE_FINISH_SCORE = 0.85;
const METRONOME_RELAY_COST_REDUCTION = 0.08;
const TENACE_MAX_GAP_SECONDS = 45;
const TENACE_PURSUIT_ENERGY = 0.6;
const PRUDENT_DESCENT_MAX_KM = 10;
const PRUDENT_WET_CRASH_AVOIDANCE = 0.3;

export type RoadFinishMode = "mass_sprint" | "reduced_sprint" | "selective";

export type CobblesFinishArchetype =
  | "rolling"
  | "attritional"
  | "hilly";

const SCORE_NOISE = 3.2;
const SAME_TIME_MAX_GAP_SECONDS = 3;
// A selective finish keeps genuine gaps, but differences of one or two
// seconds inside the same line of riders are not separate sporting groups.
const SELECTIVE_FINISH_SAME_TIME_MAX_GAP_SECONDS = SAME_TIME_MAX_GAP_SECONDS;
const SELECTIVE_FINISH_COHESION_SPAN_SECONDS = 8;
// The three-second official timing rule is not a physical group-cohesion
// rule. Riders spread over a handful of seconds still share the same chase,
// shelter and pacing dynamics. Reusing the official threshold here caused a
// single selective segment to manufacture dozens of isolated riders, who
// could then never cooperate again on a climb.
export const DETACHED_ROAD_GROUP_MAX_SPAN_SECONDS = 24;
const DELAYED_GROUP_MAX_GAP_SECONDS = DETACHED_ROAD_GROUP_MAX_SPAN_SECONDS;
const DROPPED_GROUP_MAX_GAP_SECONDS = DETACHED_ROAD_GROUP_MAX_SPAN_SECONDS;
const FLAT_RUN_IN_GROUP_SPRINT_MINIMUM_RIDERS = 10;
const FINAL_MASS_SPRINT_CRASH_MINIMUM_RIDERS = 16;
const ABSOLUTE_EXHAUSTION_ENERGY = 3.5;
const LEADOUT_FINAL_WORK_DISTANCE_KM = 8;
const RACE_INJURY_PERFORMANCE_PENALTY = {
  minor: 2.5,
  moderate: 6,
  serious: 10,
} satisfies Record<RaceInjurySeverity, number>;
export const LARGE_BREAKAWAY_RIDER_THRESHOLD = 10;
export const LARGE_BREAKAWAY_EFFORT_MULTIPLIER = 2;
const LARGE_BREAKAWAY_PACE_PENALTY_PER_RIDER = 0.004;
const LARGE_BREAKAWAY_MAXIMUM_PACE_PENALTY = 0.035;

type StageFavoriteTier = "major" | "medium" | "none";

type StageTeamStrategy = {
  teamId: string;
  favoriteTier: StageFavoriteTier;
  protectedRiderIds: Set<string>;
};

type StageStrategyContext = {
  favoriteTierByTeamId: Map<string, StageFavoriteTier>;
  protectedRiderIds: Set<string>;
  controllingTeamIds: Set<string>;
  favoriteRankByRiderId: Map<string, number>;
  majorFavoriteCount: number;
  outsiderFavoriteCount: number;
};

export function getLargeBreakawayDynamics(riderCount: number) {
  const excessRiders = Math.max(
    0,
    Math.floor(riderCount) - LARGE_BREAKAWAY_RIDER_THRESHOLD,
  );

  return {
    effortMultiplier: excessRiders > 0 ? LARGE_BREAKAWAY_EFFORT_MULTIPLIER : 1,
    pacePenalty: Math.min(
      LARGE_BREAKAWAY_MAXIMUM_PACE_PENALTY,
      excessRiders * LARGE_BREAKAWAY_PACE_PENALTY_PER_RIDER,
    ),
  };
}

export type LargeBreakawayStandoffDecision =
  "peloton_gives_up" | "breakaway_gives_up" | null;

export function decideLargeBreakawayStandoff({
  breakawaySize,
  pelotonSize,
  completedDistanceKm,
  raceProgress,
  gapSeconds,
  breakawayAverageEnergy,
  pelotonAverageEnergy,
  chasePressure,
  likelyMassSprint,
  roll,
  previousDecision = null,
  mustChase = false,
  breakawayRiderEnergies = [breakawayAverageEnergy],
}: {
  breakawaySize: number;
  pelotonSize: number;
  completedDistanceKm: number;
  raceProgress: number;
  gapSeconds: number;
  breakawayAverageEnergy: number;
  pelotonAverageEnergy: number;
  chasePressure: number;
  likelyMassSprint: boolean;
  roll: number;
  previousDecision?: LargeBreakawayStandoffDecision;
  mustChase?: boolean;
  breakawayRiderEnergies?: number[];
}): LargeBreakawayStandoffDecision {
  if (breakawaySize <= 0 || pelotonSize === 0 || gapSeconds <= 0) return null;
  // A tactical concession survives a segment boundary and a shrinking escape.
  // Only an actual threat or chase order can mobilize the peloton again.
  if (previousDecision === "peloton_gives_up" && !mustChase) {
    return previousDecision;
  }
  const canBreakawayYield =
    gapSeconds <= 120 &&
    chasePressure >= 0.7 &&
    breakawayAverageEnergy < 30 &&
    !breakawayRiderEnergies.some((energy) => energy >= 30);
  if (previousDecision === "breakaway_gives_up" && canBreakawayYield) {
    return previousDecision;
  }
  if (
    breakawaySize <= LARGE_BREAKAWAY_RIDER_THRESHOLD ||
    pelotonSize === 0 ||
    completedDistanceKm < 60 ||
    raceProgress < 0.45 ||
    gapSeconds <= 0
  ) {
    return null;
  }

  const breakawayFatigue = clamp((42 - breakawayAverageEnergy) / 28, 0, 1);
  const pelotonEnergyAdvantage = clamp(
    (pelotonAverageEnergy - breakawayAverageEnergy - 4) / 24,
    0,
    1,
  );
  const catchableGap = clamp((160 - gapSeconds) / 140, 0, 1);
  const sustainedPressure = clamp((chasePressure - 0.55) / 0.35, 0, 1);
  const breakawayYieldChance = canBreakawayYield
    ? clamp(
        breakawayFatigue * 0.42 +
          pelotonEnergyAdvantage * 0.25 +
          catchableGap * 0.18 +
          sustainedPressure * 0.15,
        0,
        0.72,
      )
    : 0;

  const pelotonFatigue = clamp((38 - pelotonAverageEnergy) / 24, 0, 1);
  const gapOutOfReach = clamp((gapSeconds - 90) / 260, 0, 1);
  const groupBurden = clamp(
    (breakawaySize - LARGE_BREAKAWAY_RIDER_THRESHOLD) / 8,
    0,
    1,
  );
  const breakawayEnergyAdvantage = clamp(
    (breakawayAverageEnergy - pelotonAverageEnergy - 4) / 24,
    0,
    1,
  );
  const pelotonYieldChance = clamp(
    pelotonFatigue * 0.38 +
      gapOutOfReach * 0.3 +
      groupBurden * 0.18 +
      breakawayEnergyAdvantage * 0.12 -
      (likelyMassSprint ? 0.24 : 0),
    0,
    0.68,
  );

  const normalizedRoll = clamp(roll, 0, 1);
  if (normalizedRoll < breakawayYieldChance) {
    return "breakaway_gives_up";
  }
  if (!mustChase && normalizedRoll > 1 - pelotonYieldChance) {
    return "peloton_gives_up";
  }
  return null;
}
export function areFinishersInSameTimeGroup(
  previousElapsedTimeSeconds: number,
  elapsedTimeSeconds: number,
  maximumGapSeconds = SAME_TIME_MAX_GAP_SECONDS,
) {
  const gapSeconds = elapsedTimeSeconds - previousElapsedTimeSeconds;
  return gapSeconds >= 0 && gapSeconds <= Math.max(0, maximumGapSeconds);
}

/**
 * Moteur V1 : déterministe, sans dépendance à React ou Supabase. Cette
 * séparation permet de le tester, le rejouer et, plus tard, de l'exécuter
 * côté serveur au moment du départ officiel.
 */
export function reduceMechanicalIncidentTimeLoss(
  timeLossSeconds: number,
  reductionPercentage: number,
) {
  return (
    Math.max(0, timeLossSeconds) * (1 - clamp(reductionPercentage, 0, 80) / 100)
  );
}

export function getRaceInjuryInRaceImpact({
  energy,
  currentPenalty = 0,
  severity,
}: {
  energy: number;
  currentPenalty?: number;
  severity: RaceInjurySeverity;
}) {
  const performancePenalty = Math.max(
    currentPenalty,
    RACE_INJURY_PERFORMANCE_PENALTY[severity],
  );

  return {
    performancePenalty,
    energyAfter: clamp(
      energy - RACE_INJURY_PERFORMANCE_PENALTY[severity] * 0.75,
      0,
      100,
    ),
  };
}

export function getControlledRaceDayExecutionSwing({
  firstRoll,
  secondRoll,
  experienceRaceBonus,
  hasMetronome = false,
}: {
  firstRoll: number;
  secondRoll: number;
  experienceRaceBonus: number;
  hasMetronome?: boolean;
}) {
  const centeredTriangularRoll =
    clamp(firstRoll, 0, 1) + clamp(secondRoll, 0, 1) - 1;
  const experienceRatio = clamp(experienceRaceBonus / 1.5, 0, 1);
  const rawSwing = centeredTriangularRoll * 5;
  const composedSwing =
    rawSwing < 0 ? rawSwing * (1 - experienceRatio * 0.24) : rawSwing;

  return round(
    clamp(
      applyMetronomeToRaceDaySwing({ swing: composedSwing, hasMetronome }),
      -5,
      5,
    ),
    3,
  );
}

export function simulateRaceStage(
  input: StageSimulationInput,
): StageSimulationResult {
  if (input.isStageRace && input.tourWearEnabled && input.riders.length && input.unavailableRiderIds?.length) {
    const unavailableRiderIds = new Set(input.unavailableRiderIds);
    if (input.riders.every((rider) => unavailableRiderIds.has(rider.id))) {
      // The stage still needs a frozen record so settlement can close the tour.
      return {
        stageId: input.id,
        seed: String(input.seed),
        resolvedRiders: [],
        timeline: [{
          segmentNumber: input.segments[0]?.segmentNumber ?? 1,
          completedDistanceKm: 0,
          groups: [],
          incidents: [],
          abandonments: [],
          commentary: ["Aucun coureur ne prend le départ."],
        }],
        results: [],
        primes: [],
        mountainPoints: {},
        sprintPoints: {},
      };
    }
  }

  const normalizedInput = normalizeStageSimulationInput(input);

  let simulation: StageSimulationResult;

  if (
    normalizedInput.stageType === "individual_time_trial" ||
    normalizedInput.stageType === "prologue"
  ) {
    simulation = simulateIndividualTimeTrial(normalizedInput);
  } else if (normalizedInput.stageType === "team_time_trial") {
    simulation = simulateTeamTimeTrial(normalizedInput);
  } else {
    simulation = simulateRoadStage(normalizedInput);
  }

  return applyStageTimeLimit(simulation, normalizedInput);
}

/**
 * Produit uniquement un classement déterministe, sans chronologie, incidents,
 * primes intermédiaires ni replay. Ce moteur est réservé aux championnats
 * nationaux à partir de la saison 2 afin que tous les pays puissent être
 * résolus dans la même tâche serveur sans fabriquer de lourds JSON de live.
 */
export function simulateRaceStageResultsOnly(
  input: StageSimulationInput,
): StageSimulationResult {
  const normalizedInput = normalizeStageSimulationInput(input);
  const distanceKm = Math.max(
    1,
    normalizedInput.segments.reduce(
      (total, segment) => total + segment.distanceKm,
      0,
    ),
  );
  const averageSpeedKph =
    normalizedInput.segments.reduce(
      (total, segment) => total + getBaseSpeed(segment) * segment.distanceKm,
      0,
    ) / distanceKm;
  const winnerElapsedTimeSeconds = Math.max(
    1,
    Math.round((distanceKm / Math.max(1, averageSpeedKph)) * 3_600),
  );
  const isTimeTrial =
    normalizedInput.stageType === "individual_time_trial" ||
    normalizedInput.stageType === "team_time_trial" ||
    normalizedInput.stageType === "prologue";
  const isIndividualTimeTrial =
    normalizedInput.stageType === "individual_time_trial" ||
    normalizedInput.stageType === "prologue";
  const scoredRiders = normalizedInput.riders
    .map((rider) => {
      const random = createSeededRandom(
        `${normalizedInput.seed}:${rider.id}:results-only`,
      );
      const performanceRating = isTimeTrial
        ? getResultsOnlyTimeTrialRating(rider, normalizedInput)
        : getResultsOnlyRoadRating(rider, normalizedInput);
      const rawNoise = (random() - 0.5) * (isTimeTrial ? 4 : 6);
      const noise = applyMetronomeToRaceDaySwing({
        swing: rawNoise,
        hasMetronome: hasSpecialAbility(rider, "metronome"),
      });
      // CN gaps use a fixed seconds-per-rating-point scale. Apply effort to
      // that rating, as for TTT relays, rather than scaling the whole elapsed
      // time and accidentally erasing specialist gaps on longer courses.
      const paceMultiplier = isIndividualTimeTrial
        ? TIME_TRIAL_EFFORT_EFFECTS[
            getTimeTrialPlan(normalizedInput, rider.id).effortMode
          ].paceMultiplier
        : 1;

      return {
        rider,
        score: performanceRating * paceMultiplier + noise,
      };
    })
    .sort(
      (first, second) =>
        second.score - first.score ||
        first.rider.id.localeCompare(second.rider.id),
    );
  const winnerScore = scoredRiders[0]?.score ?? 0;
  const gapMultiplier = isTimeTrial
    ? 5.5
    : {
        flat: 0.55,
        sprint: 0.45,
        hilly: 4.5,
        mountain: 7.5,
        cobbles: 3.5,
        time_trial: 5.5,
        mixed: 4,
      }[normalizedInput.profileType];
  const winnerPaceMultiplier =
    isIndividualTimeTrial && scoredRiders[0]
      ? TIME_TRIAL_EFFORT_EFFECTS[
          getTimeTrialPlan(normalizedInput, scoredRiders[0].rider.id).effortMode
        ].paceMultiplier
      : 1;
  // Reflect the winner's effort in the reference time too, including when
  // there is only one entrant. An all-normal race keeps its exact old clock.
  const adjustedWinnerElapsedTimeSeconds = Math.max(
    1,
    Math.round(winnerElapsedTimeSeconds / winnerPaceMultiplier),
  );

  const results: StageSimulationResult["results"] = scoredRiders.map(
    ({ rider, score }, index) => {
      const gapToWinnerSeconds =
        index === 0
          ? 0
          : Math.max(0, Math.round((winnerScore - score) * gapMultiplier));
      const baselineEnergyAfter = round(
        clamp(
          rider.form -
            applyWeatherCenterEnergyCostReduction(
              distanceKm / 6,
              (rider.weatherCenterEnergyCostReductionPercentage ?? 0) +
                (rider.infrastructureEnergyCostReductionPercentage ?? 0),
            ),
          5,
          100,
        ),
        2,
      );
      const effort = isIndividualTimeTrial
        ? TIME_TRIAL_EFFORT_EFFECTS[
            getTimeTrialPlan(normalizedInput, rider.id).effortMode
          ]
        : TIME_TRIAL_EFFORT_EFFECTS.normal;
      return {
        riderId: rider.id,
        rank: index + 1,
        status: "finished" as const,
        elapsedTimeSeconds: adjustedWinnerElapsedTimeSeconds + gapToWinnerSeconds,
        gapToWinnerSeconds,
        energyAfter:
          effort.energyCostMultiplier === 1
            ? baselineEnergyAfter
            : round(
                applyTimeTrialEnergyCost(
                  clamp(rider.form, 5, 100),
                  baselineEnergyAfter,
                  effort.energyCostMultiplier,
                ),
                2,
              ),
        injury: null,
        abandonment: null,
      };
    },
  );

  return {
    stageId: normalizedInput.id,
    seed: String(normalizedInput.seed),
    resolvedRiders: normalizedInput.riders,
    timeline: [],
    results,
    primes: [],
    mountainPoints: {},
    sprintPoints: {},
  };
}

type TerrainRatingSegment = RaceStageSegment & {
  terrainRatingClimbLengthKm?: number;
};

function withContinuousClimbLengths(segments: RaceStageSegment[]): TerrainRatingSegment[] {
  const ratedSegments: TerrainRatingSegment[] = [...segments];
  for (const climb of getClimbBlocks(segments)) {
    if (climb.startIndex === climb.finishIndex) continue;

    // Fade in the extra length from 4.5% to 5.5% average gradient.
    const continuousLengthShare = clamp(climb.averageGradientPct - 4.5, 0, 1);
    if (continuousLengthShare === 0) continue;

    for (let index = climb.startIndex; index <= climb.finishIndex; index++) {
      const segment = segments[index];
      ratedSegments[index] = {
        ...segment,
        terrainRatingClimbLengthKm: segment.distanceKm +
          (climb.distanceKm - segment.distanceKm) * continuousLengthShare,
      };
    }
  }
  return ratedSegments;
}

export function getCrowdSurgeSegmentNumber(
  segments: readonly RaceStageSegment[],
  profileType: RaceProfileType,
) {
  let chosen = segments.at(-1)?.segmentNumber;
  let hardest = 0;
  for (const segment of segments) {
    const difficulty = getSegmentSelectionDifficulty(segment, profileType, 0) * segment.distanceKm;
    if (difficulty > 0 && difficulty >= hardest) {
      hardest = difficulty;
      chosen = segment.segmentNumber;
    }
  }
  return chosen;
}

function getCrowdSurgePerformanceBonus(
  rider: RiderSimulationInput,
  segment: Pick<RaceStageSegment, "segmentNumber">,
) {
  return rider.crowdSurgeSegmentNumber === segment.segmentNumber &&
    hasSpecialAbility(rider, "crowd_surge")
    ? getCrowdSurgeBonus({
        popularity: rider.popularity ?? 0,
        hasTravelingSupporters: (rider.fanClubSupport?.mobilizedSupporters ?? 0) > 0,
      })
    : 0;
}

function getCrowdSurgeCommentary(
  riders: readonly RiderSimulationInput[],
  segment: RaceStageSegment,
) {
  return riders.flatMap((rider) => {
    const bonus = getCrowdSurgePerformanceBonus(rider, segment);
    return bonus > 0
      ? [`Coup de pression · ${rider.name} répond aux encouragements et hausse sa performance de +${round(bonus, 2)} sur ce secteur décisif.`]
      : [];
  });
}

function normalizeStageSimulationInput(
  input: StageSimulationInput,
): StageSimulationInput & { automaticFavoriteScores: ReadonlyMap<string, number> } {
  validateTimeTrialPlans(input);
  const weather =
    input.weather ??
    getRaceWeather(input.seed, {
      countryCode: input.raceCountryCode,
      profileType: input.profileType,
    });
  const unavailableRiderIds = new Set(input.unavailableRiderIds ?? []);
  const crowdSurgeSegmentNumber = input.riders.some((rider) => hasSpecialAbility(rider, "crowd_surge"))
    ? getCrowdSurgeSegmentNumber(input.segments, input.profileType)
    : undefined;
  // Match the public forecast before equipment, weather, form and other race
  // adjustments. These bonuses still affect performance, not the Auto hierarchy.
  const automaticFavoriteScores = new Map(
    (input.stageType === "team_time_trial" ? [] : input.riders)
      .filter((rider) => !unavailableRiderIds.has(rider.id))
      .map((rider) => [rider.id, getStageFavoriteScore(input, rider)]),
  );
  const sanitizeUnavailableRiderId = (riderId: string | null) =>
    riderId && unavailableRiderIds.has(riderId) ? null : riderId;
  const eligibleTeamStrategies = input.teamStrategies?.map((strategy) => ({
    ...strategy,
    lieutenantRiderId: sanitizeUnavailableRiderId(strategy.lieutenantRiderId),
    dangerPacerRiderId: sanitizeUnavailableRiderId(strategy.dangerPacerRiderId),
    protectorRiderId: sanitizeUnavailableRiderId(strategy.protectorRiderId),
    breakawayRiderId: sanitizeUnavailableRiderId(strategy.breakawayRiderId),
    attackOrders: strategy.attackOrders.filter(
      (order) => !unavailableRiderIds.has(order.riderId),
    ),
  }));
  const eligibleTeamTacticalBriefings = RACE_TACTICAL_DOCTRINES_ENABLED
    ? input.teamTacticalBriefings?.map((briefing) => ({
        ...briefing,
        primaryRiderIds: [...briefing.primaryRiderIds],
        backupRiderIds: [...briefing.backupRiderIds],
      }))
    : undefined;
  const eligibleSegments = withContinuousClimbLengths(normalizeUrbanCobblesSegments({
    stageType: input.stageType,
    profileType: input.profileType,
    segments: input.segments,
  }));
  const eligibleInput = {
    ...input,
    segments: input.stageType === "road"
      ? eligibleSegments
      : withTimeTrialClimbWeights(eligibleSegments, input.stageType),
    weather,
    ...(eligibleTeamStrategies
      ? { teamStrategies: eligibleTeamStrategies }
      : {}),
    teamTacticalBriefings: eligibleTeamTacticalBriefings,
    riders: input.riders
      .filter((rider) => !unavailableRiderIds.has(rider.id))
      .map((rider) => {
        const normalizedRaceCountryCode =
          input.raceCountryCode?.trim().toUpperCase() ?? "";
        const isFederationNationalRider = Boolean(
          normalizedRaceCountryCode &&
          rider.countryCode?.trim().toUpperCase() === normalizedRaceCountryCode,
        );
        const hasTeamLocalStatus = Boolean(
          normalizedRaceCountryCode &&
          rider.localRaceCountryCodes?.some(
            (countryCode) =>
              countryCode.trim().toUpperCase() === normalizedRaceCountryCode,
          ),
        );
        const homeAdvantageEffects = getHomeAdvantageProgramEffects({
          specialization: isFederationNationalRider
            ? input.federationHomeAdvantageSpecialization
            : null,
          profileType: input.profileType,
          characteristicWeather:
            isFederationNationalRider &&
            isRaceWeatherCharacteristicForCountry(
              normalizedRaceCountryCode,
              weather,
            ),
        });
        const preparationAdjustedRatings = applyPerformancePreparationBonuses(
          rider.ratings,
          rider.performancePreparations,
          input.gameDayIndex,
        );
        const federationAdjustedRatings = applyNationalTechnicalLabBonus(
          preparationAdjustedRatings,
          input.stageType,
          rider.nationalTechnicalLabBonus,
        );
        const nationalTechnicalLaboratoryEffects =
          getNationalTechnicalLaboratoryEffects({
            specialization: rider.nationalTechnicalLaboratorySpecialization,
            stageType: input.stageType,
            isNationalSelection: rider.nationalTechnicalLabBonus !== undefined,
          });
        const federalSpecializationAdjustedRatings =
          applyPercentageToAllRatings(
            federationAdjustedRatings,
            nationalTechnicalLaboratoryEffects.performanceBonusPercentage,
          );
        const equipmentAdjustedRatings = rider.equipmentEffects
          ? applyEquipmentRatingBonuses(
              federalSpecializationAdjustedRatings,
              rider.equipmentEffects,
              {
                isTimeTrial:
                  input.stageType === "individual_time_trial" ||
                  input.stageType === "team_time_trial" ||
                  input.stageType === "prologue",
              },
            )
          : federalSpecializationAdjustedRatings;
        const climateProfile =
          rider.climateProfile ??
          getRiderClimateProfile({
            riderId: rider.id,
            countryCode: rider.countryCode,
          });
        const weatherCenterEffects = getWeatherCenterSpecializationEffects({
          specialization: rider.weatherCenterSpecialization,
          weather,
        });
        const weatherAdjustedRatings = applyRaceWeatherRatingAdjustments(
          equipmentAdjustedRatings,
          weather,
          hasSpecialAbility(rider, "flahute"),
          climateProfile,
          rider.equipmentEffects?.ignoreWeatherPenalties === true,
        );
        const reconnaissanceAdjustedRatings = applyReconnaissanceRatingBonus(
          weatherAdjustedRatings,
          (rider.reconnaissanceBonus ?? 0) *
            (1 +
              homeAdvantageEffects.reconnaissanceEffectivenessBonusPercentage /
                100),
          equipmentAdjustedRatings,
        );
        const weatherCenterAdjustedRatings = applyWeatherCenterPerformanceBonus(
          reconnaissanceAdjustedRatings,
          weatherCenterEffects.performanceBonusPercentage,
        );
        const infrastructureEnergyCostReductionPercentage =
          getRaceInfrastructureEnergyCostReduction({
            rider,
            stageType: input.stageType,
            weather,
          }) +
          nationalTechnicalLaboratoryEffects.energyCostReductionPercentage +
          homeAdvantageEffects.weatherEnergyCostReductionPercentage;

        return {
          ...rider,
          ...(input.isStageRace && input.tourWearEnabled
            ? { tourWear: rider.tourWear ?? getInitialTourWear(rider) }
            : {}),
          ...(hasSpecialAbility(rider, "crowd_surge") && crowdSurgeSegmentNumber !== undefined
            ? { crowdSurgeSegmentNumber }
            : {}),
          ownResearchBonusApplied: hasEffectiveOwnResearchBonus(
            federalSpecializationAdjustedRatings, rider.equipmentEffects,
            { isTimeTrial: input.stageType !== "road" },
          ),
          ...(rider.physiology ? {
            physiology: lockRiderPhysiology(rider.physiology, rider.ratings),
          } : {}),
          morale: normalizeRiderMorale(rider.morale),
          climateProfile,
          weatherCenterEnergyCostReductionPercentage:
            weatherCenterEffects.energyCostReductionPercentage,
          infrastructureEnergyCostReductionPercentage,
          federalTechnicalLaboratoryRelayAllowancePercentage:
            nationalTechnicalLaboratoryEffects.strongRiderRelayAllowancePercentage,
          mechanicalIncidentTimeReductionPct: Math.min(
            80,
            Math.max(0, rider.mechanicalIncidentTimeReductionPct ?? 0) +
              nationalTechnicalLaboratoryEffects.mechanicalIncidentTimeReductionPercentage,
          ),
          localRaceBonus:
            isFederationNationalRider || hasTeamLocalStatus
              ? 2 +
                (isFederationNationalRider
                  ? Math.max(0, input.federationHomeAdvantageBonus ?? 0) +
                    homeAdvantageEffects.localExecutionBonusPoints
                  : 0)
              : 0,
          // Contextual bonuses do not cross native thresholds. Add the native
          // premium last so equipment/weather/preparation caps cannot erase it.
          ratings: applyEliteNativeRatingPremium(
            applyFavoriteRaceRatingBonus(
              applyFanClubRaceRatingBoost({
                ratings: applyRaceInfrastructurePerformanceBonuses({
                  ratings: weatherCenterAdjustedRatings,
                  rider,
                  stageType: input.stageType,
                  raceCountryCode: input.raceCountryCode,
                }),
                ratingBoost:
                  (rider.fanClubSupport?.ratingBoost ?? 0) *
                  (1 +
                    homeAdvantageEffects.fanClubBoostEffectivenessPercentage / 100),
                profileType: input.profileType,
                stageType: input.stageType,
              }),
              rider.favoriteRaceBonus,
            ),
            rider.ratings,
          ),
        };
      }),
  };
  validateSimulationInput(eligibleInput);
  const resolvedRiders = assignAutomaticRaceRoles(
    eligibleInput.riders,
    eligibleInput.segments,
    eligibleInput.profileType,
    eligibleInput.generalClassification,
    eligibleInput.teamStrategies,
    { scores: automaticFavoriteScores, stageType: input.stageType },
  );
  const normalizedInput = {
    ...eligibleInput,
    automaticFavoriteScores,
    riders: assignRaceObjectiveDuties({
      ...eligibleInput,
      riders: resolvedRiders,
    }),
  };

  return normalizedInput;
}

function applyRaceInfrastructurePerformanceBonuses({
  ratings,
  rider,
  stageType,
  raceCountryCode,
}: {
  ratings: RiderSimulationRatings;
  rider: RiderSimulationInput;
  stageType: SimulationStageType;
  raceCountryCode?: string | null;
}) {
  let result = ratings;
  const windTunnel = rider.windTunnelSpecialization;
  const soloTimeTrial =
    stageType === "individual_time_trial" || stageType === "prologue";
  const teamTimeTrial = stageType === "team_time_trial";
  if (windTunnel?.code === "solo_aero" && soloTimeTrial) {
    result = applyPercentageToAllRatings(
      result,
      getSpecializationScaledPercentage(windTunnel, 1.5),
    );
  } else if (windTunnel?.code === "team_aero" && teamTimeTrial) {
    result = applyPercentageToAllRatings(
      result,
      getSpecializationScaledPercentage(windTunnel, 1.5),
    );
  }

  const welcomeCenter = rider.welcomeCenterSpecialization;
  const normalizedRaceCountry = raceCountryCode?.toUpperCase();
  const normalizedTeamCountry =
    rider.teamRegistrationCountryCode?.toUpperCase();
  const normalizedRiderCountry = rider.countryCode?.toUpperCase();
  if (
    welcomeCenter?.code === "sporting_integration" &&
    normalizedRaceCountry &&
    normalizedTeamCountry &&
    normalizedRaceCountry === normalizedTeamCountry &&
    normalizedRiderCountry &&
    normalizedRiderCountry !== normalizedTeamCountry
  ) {
    result = applyPercentageToAllRatings(
      result,
      getSpecializationScaledPercentage(welcomeCenter, 1),
    );
  }

  return result;
}

function getRaceInfrastructureEnergyCostReduction({
  rider,
  stageType,
  weather,
}: {
  rider: RiderSimulationInput;
  stageType: SimulationStageType;
  weather: RaceWeather;
}) {
  const windTunnel = rider.windTunnelSpecialization;
  if (
    windTunnel?.code === "solo_aero" &&
    (stageType === "individual_time_trial" || stageType === "prologue")
  ) {
    return getSpecializationScaledPercentage(windTunnel, 3);
  }
  if (
    windTunnel?.code === "versatile_aero" &&
    isDifficultAeroWeather(weather)
  ) {
    return getSpecializationScaledPercentage(windTunnel, 2);
  }
  return 0;
}

function applyPercentageToAllRatings(
  ratings: RiderSimulationRatings,
  percentage: number,
) {
  return Object.fromEntries(
    Object.entries(ratings).map(([key, value]) => [
      key,
      applyPercentageToRating(value, percentage),
    ]),
  ) as RiderSimulationRatings;
}

function getResultsOnlyTimeTrialRating(
  rider: RiderSimulationInput,
  input: StageSimulationInput,
) {
  const totalDistance = Math.max(
    1,
    input.segments.reduce((total, segment) => total + segment.distanceKm, 0),
  );
  const pistardBonus = getPistardTimeTrialBonus({
    hasPistard: hasSpecialAbility(rider, "pistard"),
    distanceKm: totalDistance,
  });
  return input.segments.reduce(
    (total, segment) =>
      total +
      getTimeTrialSegmentRating(rider, segment, input.stageType, pistardBonus) *
        (segment.distanceKm / totalDistance),
    0,
  );
}

function getResultsOnlyRoadRating(
  rider: RiderSimulationInput,
  input: StageSimulationInput,
) {
  const finishRating =
    input.profileType === "flat" || input.profileType === "sprint"
      ? rider.ratings.sprint * 0.48 +
        rider.ratings.acceleration * 0.25 +
        rider.ratings.flat * 0.15 +
        rider.ratings.resistance * 0.12
      : input.profileType === "hilly"
        ? rider.ratings.hills * 0.45 +
          rider.ratings.acceleration * 0.22 +
          rider.ratings.resistance * 0.15 +
          rider.ratings.endurance * 0.1 +
          rider.ratings.sprint * 0.08
        : input.profileType === "mountain"
          ? rider.ratings.mountain * 0.5 +
            rider.ratings.hills * 0.16 +
            rider.ratings.endurance * 0.16 +
            rider.ratings.resistance * 0.1 +
            rider.ratings.acceleration * 0.08
          : input.profileType === "cobbles"
            ? rider.ratings.cobbles * 0.46 +
              rider.ratings.flat * 0.18 +
              rider.ratings.resistance * 0.16 +
              rider.ratings.endurance * 0.12 +
              rider.ratings.acceleration * 0.08
            : getDecisiveRoadFinishRating(rider, input.segments);

  const pistardSprintBonus =
    isLikelyMassSprint(input.segments) && hasSpecialAbility(rider, "pistard")
      ? 2
      : 0;

  return (
    getStageSuitability(rider, input.segments) * 0.72 +
    (finishRating + getCrowdSurgePerformanceBonus(rider, input.segments.at(-1)!)) * 0.28 +
    getRiderPhysiologyProfileModifier({
      physiology: rider.physiology,
      ratings: rider.ratings,
      profileType: input.profileType,
      abilities: rider,
    }) +
    pistardSprintBonus
  );
}

export function getStageTimeLimitAllowanceSeconds({
  winnerElapsedTimeSeconds,
  profileType,
  stageType,
}: {
  winnerElapsedTimeSeconds: number;
  profileType: RaceProfileType;
  stageType: SimulationStageType;
}) {
  const isTimeTrial =
    stageType === "individual_time_trial" ||
    stageType === "team_time_trial" ||
    stageType === "prologue";
  const percentage = isTimeTrial
    ? 0.25
    : {
        flat: 0.12,
        sprint: 0.12,
        hilly: 0.16,
        mountain: 0.22,
        cobbles: 0.18,
        time_trial: 0.25,
        mixed: 0.18,
      }[profileType];
  const minimumAllowanceSeconds = isTimeTrial
    ? 12 * 60
    : {
        flat: 15 * 60,
        sprint: 15 * 60,
        hilly: 20 * 60,
        mountain: 35 * 60,
        cobbles: 25 * 60,
        time_trial: 12 * 60,
        mixed: 25 * 60,
      }[profileType];

  return Math.round(
    Math.max(
      minimumAllowanceSeconds,
      Math.max(0, winnerElapsedTimeSeconds) * percentage,
    ),
  );
}

export function applyStageTimeLimit(
  simulation: StageSimulationResult,
  input: Pick<StageSimulationInput, "profileType" | "stageType" | "segments">,
): StageSimulationResult {
  const finishers = simulation.results
    .filter((result) => result.status === "finished")
    .sort(
      (first, second) =>
        first.elapsedTimeSeconds - second.elapsedTimeSeconds ||
        (first.rank ?? Number.MAX_SAFE_INTEGER) -
          (second.rank ?? Number.MAX_SAFE_INTEGER),
    );
  const winnerElapsedTimeSeconds = finishers[0]?.elapsedTimeSeconds;
  if (!winnerElapsedTimeSeconds || finishers.length <= 1) {
    return simulation;
  }

  const allowanceSeconds = getStageTimeLimitAllowanceSeconds({
    winnerElapsedTimeSeconds,
    profileType: input.profileType,
    stageType: input.stageType,
  });
  const timeLimitSeconds = winnerElapsedTimeSeconds + allowanceSeconds;
  const outsideTimeLimitRiderIds = new Set(
    finishers
      .filter((result) => result.elapsedTimeSeconds > timeLimitSeconds)
      .map((result) => result.riderId),
  );
  if (outsideTimeLimitRiderIds.size === 0) {
    return simulation;
  }

  const classifiedResults = finishers
    .filter((result) => !outsideTimeLimitRiderIds.has(result.riderId))
    .map((result, index) => ({
      ...result,
      rank: index + 1,
      gapToWinnerSeconds: Math.max(
        0,
        result.elapsedTimeSeconds - winnerElapsedTimeSeconds,
      ),
    }));
  const outsideTimeLimitResults = finishers
    .filter((result) => outsideTimeLimitRiderIds.has(result.riderId))
    .map((result) => ({
      ...result,
      rank: null,
      status: "outside_time_limit" as const,
      gapToWinnerSeconds: Math.max(
        0,
        result.elapsedTimeSeconds - winnerElapsedTimeSeconds,
      ),
    }));
  const otherNonFinishers = simulation.results.filter(
    (result) => result.status !== "finished",
  );
  const results: StageSimulationResult["results"] = [
    ...classifiedResults,
    ...outsideTimeLimitResults,
    ...otherNonFinishers,
  ];
  const primes = simulation.primes.map((primeResult) => ({
    ...primeResult,
    classification: primeResult.classification
      .filter((entry) => !outsideTimeLimitRiderIds.has(entry.riderId))
      .map((entry, index) => ({
        ...entry,
        rank: index + 1,
        points: primeResult.prime.pointsScale[index] ?? 0,
      }))
      .filter((entry) => entry.points > 0),
  }));
  const mountainPoints: Record<string, number> = {};
  const sprintPoints: Record<string, number> = {};
  for (const primeResult of primes) {
    const pointsByRiderId =
      primeResult.prime.type === "mountain" ? mountainPoints : sprintPoints;
    for (const entry of primeResult.classification) {
      pointsByRiderId[entry.riderId] =
        (pointsByRiderId[entry.riderId] ?? 0) + entry.points;
    }
  }
  if (input.stageType === "road") {
    awardFinishClassificationPoints({
      results,
      segments: input.segments,
      mountainPoints,
      sprintPoints,
    });
  }

  const finalSnapshot = simulation.timeline.at(-1);
  const timeline = finalSnapshot
    ? simulation.timeline.map((snapshot, index) => {
        if (index !== simulation.timeline.length - 1) return snapshot;
        const groups = snapshot.groups
          .map((group) => ({
            ...group,
            riderIds: group.riderIds.filter(
              (riderId) => !outsideTimeLimitRiderIds.has(riderId),
            ),
          }))
          .filter((group) => group.riderIds.length > 0);
        groups.push({
          id: `outside-time-limit-${[...outsideTimeLimitRiderIds]
            .sort()
            .join("-")}`,
          label: "Hors délais",
          type: "dropped",
          riderIds: [...outsideTimeLimitRiderIds],
          gapToLeaderSeconds: Math.min(
            ...outsideTimeLimitResults.map(
              (result) => result.gapToWinnerSeconds,
            ),
          ),
          averageEnergy: round(
            average(
              outsideTimeLimitResults.map((result) => result.energyAfter),
            ),
            1,
          ),
        });

        return {
          ...snapshot,
          groups: accumulateRaceGroupGapsFromLeader(groups),
          commentary: [
            ...snapshot.commentary,
            `${outsideTimeLimitRiderIds.size} coureur${
              outsideTimeLimitRiderIds.size > 1 ? "s terminent" : " termine"
            } hors délais et quitte${
              outsideTimeLimitRiderIds.size > 1 ? "nt" : ""
            } la course.`,
          ],
        };
      })
    : simulation.timeline;

  return {
    ...simulation,
    timeline,
    results,
    primes,
    mountainPoints,
    sprintPoints,
  };
}
function applyReconnaissanceRatingBonus(
  ratings: RiderSimulationRatings,
  bonus: number | null | undefined,
  ratingMaximums: RiderSimulationRatings,
): RiderSimulationRatings {
  const safeBonus = Number.isFinite(bonus) ? Math.max(0, bonus ?? 0) : 0;
  if (safeBonus === 0) return ratings;

  return Object.fromEntries(
    Object.entries(ratings).map(([key, value]) => [
      key,
      Math.min(
        Math.max(100, ratingMaximums[key as keyof RiderSimulationRatings]),
        value + safeBonus,
      ),
    ]),
  ) as RiderSimulationRatings;
}

export function assignAutomaticRaceRoles(
  riders: RiderSimulationInput[],
  segments: RaceStageSegment[],
  profileType: RaceProfileType = "mixed",
  generalClassification?: StageSimulationInput["generalClassification"],
  teamStrategies: readonly RaceTeamStrategy[] = [],
  favoriteContext?: {
    scores: ReadonlyMap<string, number>;
    stageType: SimulationStageType;
  },
) {
  validateExplicitRoles(riders);
  const resolved = riders.map((rider) => ({
    ...rider,
    generalClassificationProtected:
      isRaceProtectionRole(rider.role) && rider.generalClassificationProtected === true,
  }));
  const teams = groupBy(resolved, (rider) => rider.teamId);
  const strategiesByTeamId = new Map(
    teamStrategies.map((strategy) => [strategy.teamId, strategy]),
  );
  // TTT favorites are teams: retain their existing shelter/relay hierarchy.
  const isTeamTimeTrial = favoriteContext?.stageType === "team_time_trial";
  const likelySprint =
    (!favoriteContext || favoriteContext.stageType === "road" || isTeamTimeTrial) &&
    isLikelyMassSprint(segments);
  const automaticFavoriteScores = favoriteContext?.scores ?? new Map(
    riders.map((rider) => [rider.id, getStageFavoriteScore({
      stageType: profileType === "time_trial" ? "individual_time_trial" : "road",
      profileType,
      segments,
    }, rider)]),
  );

  for (const teamRiders of teams.values()) {
    const automatic = () => teamRiders.filter((rider) => rider.role === "auto");
    // A booked preparation may improve this rider's ranking, but an explicit
    // support/breakaway mission still outranks an automatic protected role.
    // Leadout and other support roles remain eligible, as in mission validation.
    const automaticProtected = () =>
      automatic().filter(
        (rider) =>
          !rider.raceDuty &&
          !getRiderRaceDuty(strategiesByTeamId.get(rider.teamId), rider.id),
      );
    const automaticSupport = () =>
      automatic().filter(
        (rider) => rider.generalClassificationProtected !== true,
      );
    const hasRole = (role: RaceRole) =>
      teamRiders.some((rider) => rider.role === role);
    const hasSprinterRole = () =>
      teamRiders.some((rider) => isRaceSprinterRole(rider.role));

    if (likelySprint && !hasSprinterRole()) {
      if (isTeamTimeTrial) {
        setBestAutomaticRole(automaticProtected(), "leader_sprinter", (rider) =>
          rider.ratings.sprint * 0.62 +
          rider.ratings.acceleration * 0.25 +
          rider.ratings.flat * 0.13,
        );
      } else {
        setBestAutomaticFavoriteRole(
          automaticProtected(), "leader_sprinter", automaticFavoriteScores,
        );
      }
    }

    if (!hasRole("leader")) {
      if (isTeamTimeTrial) {
        setBestAutomaticRole(automaticProtected(), "leader", (rider) =>
          getTeamTimeTrialAutomaticLeaderScore(rider, segments, profileType),
        );
      } else {
        setBestAutomaticFavoriteRole(
          automaticProtected(), "leader", automaticFavoriteScores,
        );
      }
    }

    if (likelySprint && !hasRole("leadout")) {
      setBestAutomaticRole(
        automaticSupport(),
        "leadout",
        (rider) =>
          rider.ratings.flat * 0.34 +
          rider.ratings.sprint * 0.25 +
          rider.ratings.acceleration * 0.2 +
          rider.ratings.resistance * 0.21,
      );
    }

    if (!hasRole("free_agent")) {
      setBestAutomaticRole(
        automaticSupport(),
        "free_agent",
        (rider) =>
          rider.ratings.breakaway * 0.56 +
          rider.ratings.acceleration * 0.24 +
          rider.ratings.endurance * 0.2,
      );
    }

    for (const rider of automatic()) {
      rider.role = "domestique";
    }
  }

  // Resolve only the roles left on Auto, then prioritize GC contenders among
  // those designated leaders. Never turn a domestique into a protected rider.
  const gcProtectedIds = getGeneralClassificationProtectedRiderIds(generalClassification, resolved);
  return resolved.map((rider) => ({
    ...rider,
    generalClassificationProtected:
      isRaceProtectionRole(rider.role) &&
      (rider.generalClassificationProtected || gcProtectedIds.has(rider.id)),
  }));
}

export function assignRaceObjectiveDuties(
  input: StageSimulationInput,
): RiderSimulationInput[] {
  const generalClassificationProtectedRiderIds =
    getGeneralClassificationProtectedRiderIds(input.generalClassification, input.riders);
  const riders = input.riders.map((rider) => {
    const generalClassificationProtected =
      isRaceProtectionRole(rider.role) &&
      (rider.generalClassificationProtected === true || generalClassificationProtectedRiderIds.has(rider.id));
    const resolved = {
      ...rider,
      generalClassificationProtected,
      ...(generalClassificationProtected ? { raceDuty: null } : {}),
    };
    delete resolved.mountainPointsTarget;
    return resolved;
  });
  const ridersByTeamId = groupBy(riders, (rider) => rider.teamId);
  const strategiesByTeamId = new Map(
    (input.teamStrategies ?? []).map((strategy) => [strategy.teamId, strategy]),
  );
  const hasMountainPrime =
    input.isStageRace &&
    input.segments.some((segment) => segment.prime?.type === "mountain");
  const stageWinMode = getStageWinObjectiveMode(input.segments);

  for (const [teamId, teamRiders] of ridersByTeamId) {
    const strategy = strategiesByTeamId.get(teamId);
    if (!strategy) continue;

    if (strategy.objective === "mountain_points" && input.isStageRace) {
      const carriedRiderId = input.mountainObjectiveRiderIds?.[teamId];
      const target =
        findObjectiveCandidate(teamRiders, carriedRiderId) ??
        findObjectiveCandidate(teamRiders, strategy.breakawayRiderId) ??
        rankObjectiveCandidates(teamRiders, getMountainObjectiveScore, true)[0];

      if (target) {
        target.mountainPointsTarget = true;
        if (hasMountainPrime) target.raceDuty = "breakaway_candidate";
      }
      continue;
    }

    if (
      strategy.objective === "stage_win" &&
      (strategy.breakawayPolicy !== "avoid" || strategy.breakawayRiderId != null) &&
      (stageWinMode === "breakaway" ||
        strategy.breakawayPolicy === "target" ||
        strategy.breakawayRiderId !== null)
    ) {
      const target =
        findObjectiveCandidate(teamRiders, strategy.breakawayRiderId) ??
        rankObjectiveCandidates(teamRiders.filter((rider) =>
          rider.role !== "leadout" &&
          (strategy.breakawayPolicy === "target" ||
            rider.role === "free_agent" ||
            rider.role === "mountain_classification"),
        ), (rider) =>
          getStageWinBreakawayScore(rider, input.segments),
        )[0];
      if (target) target.raceDuty = "breakaway_candidate";
    }
  }

  return riders;
}

export function getMountainObjectiveRiderIdsByTeam(
  riders: RiderSimulationInput[],
) {
  return Object.fromEntries(
    riders
      .filter((rider) => rider.mountainPointsTarget)
      .sort(
        (first, second) =>
          first.teamId.localeCompare(second.teamId) ||
          first.id.localeCompare(second.id),
      )
      .map((rider) => [rider.teamId, rider.id]),
  );
}

export function getStageWinObjectiveMode(
  segments: RaceStageSegment[],
): "sprint" | "breakaway" {
  return isLikelyMassSprint(segments) ? "sprint" : "breakaway";
}

function findObjectiveCandidate(
  riders: RiderSimulationInput[],
  riderId: string | null | undefined,
) {
  if (!riderId) return null;
  const rider = riders.find((candidate) => candidate.id === riderId) ?? null;
  return rider && isAvailableObjectiveCandidate(rider) ? rider : null;
}

function rankObjectiveCandidates(
  riders: RiderSimulationInput[],
  score: (rider: RiderSimulationInput) => number,
  preferMountainRole = false,
) {
  const candidates = riders.filter(isAvailableObjectiveCandidate);
  const roleCandidates = preferMountainRole
    ? candidates.filter((rider) => rider.role === "mountain_classification")
    : [];
  const rankedPool = roleCandidates.length > 0 ? roleCandidates : candidates;
  return [...rankedPool].sort(
    (first, second) =>
      score(second) - score(first) || first.id.localeCompare(second.id),
  );
}

function isAvailableObjectiveCandidate(rider: RiderSimulationInput) {
  return (
    rider.generalClassificationProtected !== true &&
    !isRaceLeaderRole(rider.role) &&
    !isRaceSprinterRole(rider.role) &&
    !isRaceProtectedRiderRole(rider.role) &&
    (rider.raceDuty === undefined ||
      rider.raceDuty === null ||
      rider.raceDuty === "breakaway_candidate")
  );
}

function getMountainObjectiveScore(rider: RiderSimulationInput) {
  return (
    rider.ratings.mountain * 0.32 +
    rider.ratings.breakaway * 0.24 +
    rider.ratings.hills * 0.16 +
    rider.ratings.acceleration * 0.12 +
    rider.ratings.endurance * 0.1 +
    rider.form * 0.06
  );
}

function getStageWinBreakawayScore(
  rider: RiderSimulationInput,
  segments: RaceStageSegment[],
) {
  return (
    getStageSuitability(rider, segments) * 0.4 +
    getDecisiveRoadFinishRating(rider, segments) * 0.2 +
    rider.ratings.breakaway * 0.18 +
    rider.ratings.acceleration * 0.12 +
    rider.ratings.endurance * 0.1
  );
}

type RaceTacticalResolution = {
  reports: RaceTacticalReport[];
  controlTeamIds: Set<string>;
};

function applyRaceTacticalBriefings({
  input,
  states,
  plannedBreakawayIds,
  likelyMassSprint,
}: {
  input: StageSimulationInput;
  states: Map<string, RiderState>;
  plannedBreakawayIds: Set<string>;
  likelyMassSprint: boolean;
}): RaceTacticalResolution {
  const reports: RaceTacticalReport[] = [];
  const controlTeamIds = new Set<string>();
  const briefings = [...(input.teamTacticalBriefings ?? [])].sort(
    (left, right) => left.teamId.localeCompare(right.teamId),
  );

  for (const briefing of briefings) {
    const primaryTrigger = canTriggerRaceTacticalDoctrine({
      briefing,
      doctrine: briefing.primaryDoctrine,
      riderIds: briefing.primaryRiderIds,
      input,
      states,
      plannedBreakawayIds,
      likelyMassSprint,
    });
    const canUseBackup = briefing.centerLevel >= 4 && briefing.backupDoctrine;
    const backupTrigger =
      !primaryTrigger && canUseBackup
        ? canTriggerRaceTacticalDoctrine({
            briefing,
            doctrine: briefing.backupDoctrine!,
            riderIds: briefing.backupRiderIds,
            input,
            states,
            plannedBreakawayIds,
            likelyMassSprint,
          })
        : false;
    const appliedDoctrine = primaryTrigger
      ? briefing.primaryDoctrine
      : backupTrigger
        ? briefing.backupDoctrine
        : null;
    const appliedRiderIds = primaryTrigger
      ? briefing.primaryRiderIds
      : backupTrigger
        ? briefing.backupRiderIds
        : [];

    if (!appliedDoctrine) {
      reports.push({
        teamId: briefing.teamId,
        requestedDoctrine: briefing.primaryDoctrine,
        appliedDoctrine: null,
        source: "none",
        triggered: false,
        summary: `${RACE_TACTICAL_DOCTRINES[briefing.primaryDoctrine].name} : les conditions n’ont pas été réunies.`,
        impacts: ["Aucun bonus et aucun coût d’énergie n’ont été appliqués."],
        energyCosts: [],
      });
      continue;
    }

    const random = createSeededRandom(
      `${input.id}:${input.seed}:tactical:${briefing.teamId}:${appliedDoctrine}`,
    );
    const energyCosts: RaceTacticalReport["energyCosts"] = [];
    const impacts: string[] = [];
    const chargeEnergy = (riderId: string, percentage: number) => {
      const state = states.get(riderId);
      if (!state) return;
      spendRoadEffort(state, percentage);
      energyCosts.push({ riderId, percentage });
    };
    const improveFinish = (
      riderId: string,
      bonus: number,
      noiseMultiplier = 1,
    ) => {
      const state = states.get(riderId);
      if (!state) return;
      state.tacticalFinishBonus = Math.min(
        1.5,
        (state.tacticalFinishBonus ?? 0) + bonus,
      );
      state.tacticalNoiseMultiplier = Math.max(
        0.85,
        Math.min(state.tacticalNoiseMultiplier ?? 1, noiseMultiplier),
      );
    };

    if (appliedDoctrine === "breakaway_control") {
      appliedRiderIds.forEach((riderId) =>
        chargeEnergy(riderId, 5 + Math.floor(random() * 4)),
      );
      controlTeamIds.add(briefing.teamId);
      impacts.push("Pression de poursuite du peloton augmentée de 8 %.");
    } else if (appliedDoctrine === "crosswind_offensive") {
      improveFinish(appliedRiderIds[0], 1.1, 0.9);
      chargeEnergy(appliedRiderIds[1], 8);
      impacts.push(
        "Placement du coureur protégé stabilisé dans le vent latéral.",
      );
    } else if (appliedDoctrine === "satellite_rider") {
      const leaderState = states.get(appliedRiderIds[0]);
      if (leaderState)
        leaderState.energy = clamp(leaderState.energy + 4, 0, 100);
      improveFinish(appliedRiderIds[0], 0.7, 0.96);
      chargeEnergy(appliedRiderIds[1], 8);
      impacts.push(
        "Le leader économise 4 % d’énergie grâce au relais satellite.",
      );
    } else if (appliedDoctrine === "sprint_train") {
      improveFinish(appliedRiderIds[0], 1.2, 0.85);
      appliedRiderIds.slice(1).forEach((riderId) => chargeEnergy(riderId, 8));
      impacts.push("Variance de placement du sprinteur réduite de 15 %.");
    } else {
      improveFinish(appliedRiderIds[0], 0.8, 0.94);
      appliedRiderIds.slice(1).forEach((riderId) => chargeEnergy(riderId, 6));
      impacts.push(
        "Exécution du leader stabilisée face aux attaques lointaines.",
      );
    }

    reports.push({
      teamId: briefing.teamId,
      requestedDoctrine: briefing.primaryDoctrine,
      appliedDoctrine,
      source: primaryTrigger ? "primary" : "backup",
      triggered: true,
      summary: `${RACE_TACTICAL_DOCTRINES[appliedDoctrine].name} déclenchée${primaryTrigger ? "" : " comme plan de repli"}.`,
      impacts,
      energyCosts,
    });
  }

  return { reports, controlTeamIds };
}

function canTriggerRaceTacticalDoctrine({
  briefing,
  doctrine,
  riderIds,
  input,
  states,
  plannedBreakawayIds,
  likelyMassSprint,
}: {
  briefing: RaceTacticalBriefing;
  doctrine: RaceTacticalDoctrineCode;
  riderIds: string[];
  input: StageSimulationInput;
  states: Map<string, RiderState>;
  plannedBreakawayIds: Set<string>;
  likelyMassSprint: boolean;
}) {
  if (
    !isRaceTacticalDoctrineUnlocked(doctrine, briefing.centerLevel) ||
    !isRaceTacticalDoctrineEligible({
      code: doctrine,
      stageType: input.stageType,
      profileType: input.profileType,
      weather: input.weather,
    }) ||
    !validateRaceTacticalAssignments(doctrine, riderIds) ||
    riderIds.some(
      (riderId) => states.get(riderId)?.rider.teamId !== briefing.teamId,
    )
  ) {
    return false;
  }

  if (doctrine === "breakaway_control") {
    if (input.teamStrategies?.some(s => s.teamId === briefing.teamId && s.chasePolicy === "never")) return false;
    return [...plannedBreakawayIds].some(
      (riderId) => states.get(riderId)?.rider.teamId !== briefing.teamId,
    );
  }
  if (doctrine === "satellite_rider") {
    return plannedBreakawayIds.has(riderIds[1]);
  }
  if (doctrine === "sprint_train") return likelyMassSprint;

  return true;
}

function getHardStageAttrition(
  segments: RaceStageSegment[],
  distanceKm: number,
) {
  let elevationGain = 0;
  let hardCobblesKm = 0;
  for (const segment of segments) {
    if (segment.terrain === "climb") {
      elevationGain += segment.distanceKm * Math.max(0, segment.averageGradientPct) * 10;
    }
    if (segment.surface === "cobbles" && !isUrbanCobbles(segment)) {
      hardCobblesKm += segment.distanceKm;
    }
  }

  const mountain = clamp((elevationGain - 2900) / 2400, 0, 1);
  const hasRepeatedClimbs = elevationGain > 1450 && distanceKm > 145 &&
    getClimbBlocks(segments).filter((climb) => climb.distanceKm * climb.averageGradientPct >= 7).length >= 4;
  const repeatedHills = hasRepeatedClimbs
    ? clamp((distanceKm - 145) / 70, 0, 1) * clamp((elevationGain - 1450) / 1400, 0, 1)
    : 0;
  const cobbles = clamp((distanceKm - 160) / 70, 0, 1) *
    clamp((hardCobblesKm - 38) / 65, 0, 1);
  return Math.max(mountain, repeatedHills, cobbles);
}

function simulateRoadStage(
  input: ReturnType<typeof normalizeStageSimulationInput>,
): StageSimulationResult {
  const tourWearEnabled = input.isStageRace && input.tourWearEnabled === true;
  const teamWorkRecorder = createRaceTeamWorkRecorder();
  const personalityEvents = new Map<string, RacePersonalityEvent>();
  const recordPersonalityEvent = (event: RacePersonalityEvent) => {
    const key = `${event.riderId}:${event.kind}`;
    if (!personalityEvents.has(key)) personalityEvents.set(key, event);
  };
  const random = createSeededRandom(`${input.id}:${input.seed}:road`);
  const nailLayerRandom = createSeededRandom(`${input.id}:${input.seed}:nail-layer`);
  const nailLayerEscapeStartKm = new Map<string, { distanceKm: number; groupSinceSegment: number }>();
  let nailLayerAttempted = false;
  const roadWeather = input.weather ?? getRaceWeather(input.seed);
  const dynamicAttackRandom = createSeededRandom(
    `${input.id}:${input.seed}:road:dynamic-attacks`,
  );
  const tacticalReleaseRandom = createSeededRandom(
    `${input.id}:${input.seed}:road:peloton-release`,
  );
  const states = new Map<string, RiderState>(
    input.riders.map((rider) => [
      rider.id,
      {
        rider,
        energy: clamp(rider.form, 5, 100),
        tourWear: createStageWear(input, rider),
        raceDayExecutionBonus: getRiderRaceDayExecutionBonus(input, rider),
        cobblesSectorExecutionBonus:
          getRiderCobblesSectorExecutionBonus(input, rider),
        decisiveAttackBonus: 0,
        injuryPerformancePenalty: 0,
        finalSprintCrashFinishPenalty: 0,
        elapsedTimeSeconds: 0,
        group: "peloton",
        groupSinceSegment: 0,
        lostTimeSeconds: 0,
      },
    ]),
  );
  const crowdSurgeStates = [...states.values()].filter((state) => hasSpecialAbility(state.rider, "crowd_surge"));
  const nailLayerStates = [...states.values()].filter((state) => hasSpecialAbility(state.rider, "nail_layer"));
  const strategyContext = buildStageStrategyContext(
    input.riders,
    input.segments,
  );
  const attackPlan = selectStageAttackPlan(
    input.riders,
    input.segments,
    random,
    input.generalClassification,
    input.teamStrategies ?? [],
    input.raceCountryCode,
    tourWearEnabled ? createSeededRandom(`${input.id}:${input.seed}:tour-wear-attacks`) : undefined,
    input.tourWearVersion,
  );
  const generalClassificationLeaderId = getGeneralClassificationLeaderId(
    input.generalClassification,
  );
  const teamGeneralClassificationLeaderRiderIds =
    getTeamGeneralClassificationLeaderRiderIds(
      input.riders,
      input.generalClassification,
    );
  const plannedBreakawayIds = attackPlan.initialAttackIds;
  const totalDistanceKm = Math.max(
    1,
    input.segments.reduce((total, segment) => total + segment.distanceKm, 0),
  );
  const attrition = getHardStageAttrition(input.segments, totalDistanceKm);
  const timeline: RaceTimelineSnapshot[] = [];
  const visualTimeline: RaceVisualFrame[] = [];
  const abandonments: RaceAbandonment[] = [];
  const injuries: RaceInjury[] = [];
  const primes: RacePrimeResult[] = [];
  const mountainPoints: Record<string, number> = {};
  const sprintPoints: Record<string, number> = {};
  const breakawayRiders = [...plannedBreakawayIds]
    .map((riderId) => input.riders.find((rider) => rider.id === riderId))
    .filter((rider): rider is RiderSimulationInput => Boolean(rider));
  const selectiveTerrainShare =
    input.segments.filter(
      (segment) => segment.terrain === "climb" ||
        (segment.surface === "cobbles" && !isUrbanCobbles(segment)),
    ).length / input.segments.length;
  const likelyMassSprint = isLikelyMassSprint(input.segments);
  const tacticalResolution = applyRaceTacticalBriefings({
    input,
    states,
    plannedBreakawayIds,
    likelyMassSprint,
  });
  const hasEstablishedGeneralClassification =
    input.isStageRace && (input.generalClassification?.length ?? 0) > 1;
  const tourProgress =
    input.stageNumber !== undefined &&
    input.stageCount !== undefined &&
    input.stageCount > 1
      ? clamp((input.stageNumber - 1) / (input.stageCount - 1), 0, 1)
      : hasEstablishedGeneralClassification
        ? 0.45
        : 0;
  const generalClassificationStageInterest =
    getStageGeneralClassificationInterest(input.profileType, input.segments);
  const controllingTeamIds = getRaceObjectiveControllingTeamIds({
    baseControllingTeamIds: strategyContext.controllingTeamIds,
    teamStrategies: input.teamStrategies ?? [],
    likelyMassSprint,
  });
  for (const teamId of tacticalResolution.controlTeamIds) {
    controllingTeamIds.add(teamId);
  }
  const explicitControlTeamIds = new Set(
    (input.teamStrategies ?? [])
      .filter((strategy) => strategy.chasePolicy === "always")
      .map((strategy) => strategy.teamId),
  );
  for (const teamId of tacticalResolution.controlTeamIds) {
    explicitControlTeamIds.add(teamId);
  }
  const tacticalChaseMultiplier = Math.min(
    1.16,
    1 + tacticalResolution.controlTeamIds.size * 0.08,
  );
  const initialPelotonChaseCapacity = clamp(
    getPelotonChaseCapacity(
      [...states.values()],
      input.segments[0],
      controllingTeamIds,
    ) * tacticalChaseMultiplier,
    0.08,
    1,
  );
  const breakawayQuality = average(
    breakawayRiders.map(
      (rider) =>
        rider.ratings.breakaway * 0.46 +
        rider.ratings.endurance * 0.34 +
        rider.form * 0.2,
    ),
  );
  const breakawayChaseResistance = clamp(
    breakawayQuality * 0.003 +
      selectiveTerrainShare * 0.45 +
      (1 - initialPelotonChaseCapacity) * 0.16 +
      random() * 0.35 -
      (likelyMassSprint ? 0.32 : 0.08) +
      (input.weather?.isWet ? 0.04 : 0),
    0,
    0.72,
  );
  const breakawayMomentumSeedRoll = random();
  let breakawayMomentum = clamp(
    breakawayChaseResistance + (breakawayMomentumSeedRoll - 0.5) * 0.3,
    0,
    1,
  );
  let breakawayGapSeconds = 0;
  let pursuitState = INITIAL_RACE_PURSUIT_STATE;
  let breakawayCooperationState: BreakawayCooperationState =
    INITIAL_BREAKAWAY_COOPERATION_STATE;
  let breakawayRelayTickIndex = 0;
  let lastAnnouncedCooperationBand: "organized" | "fractured" | null = null;
  let completedDistanceKm = 0;
  let breakawayWasCaught = false;
  let delayedAttackLaunched = attackPlan.delayedAttackIds.size === 0;
  let dangerousBreakawayReactionAnnounced = false;
  let lastOpportunisticAttackAtKm = Number.NEGATIVE_INFINITY;
  let lastDecisiveFavoriteAttackAtKm = Number.NEGATIVE_INFINITY;
  let previousLargeBreakawayDecision: LargeBreakawayStandoffDecision = null;
  let pelotonHasReleasedSafeBreakaway = false;
  const breakawayTargetGapSeconds = getContextualBreakawayTargetGapSeconds({
    randomRoll: random(),
    explicitControllerCount: explicitControlTeamIds.size,
    naturalControllerCount: Math.max(
      0,
      controllingTeamIds.size - explicitControlTeamIds.size,
    ),
    likelyMassSprint,
  });
  let hillyClimbLoad = 0;
  let cobblesExecutionCommentaryPublished = false;

  input.segments.forEach((segment, segmentIndex) => {
    if (tourWearEnabled && abandonments.length === states.size) return;
    const commentary: string[] = [];
    const pelotonCatches: RacePelotonCatch[] = [];
    const recordPelotonCatch = (riderId: string, rejoined: boolean) => {
      pelotonCatches.push({ riderId, rejoined });
    };
    commentary.push(...getCrowdSurgeCommentary(
      crowdSurgeStates.filter((state) => state.group !== "abandoned").map((state) => state.rider),
      segment,
    ));
    for (const state of nailLayerStates) {
      if (state.group !== "breakaway") {
        nailLayerEscapeStartKm.delete(state.rider.id);
      } else if (nailLayerEscapeStartKm.get(state.rider.id)?.groupSinceSegment !== state.groupSinceSegment) {
        nailLayerEscapeStartKm.set(state.rider.id, {
          distanceKm: completedDistanceKm,
          groupSinceSegment: state.groupSinceSegment,
        });
      }
    }
    if (segmentIndex === 0) {
      commentary.push(
        ...tacticalResolution.reports
          .filter((report) => report.triggered)
          .map((report) => report.summary),
      );
    }
    if (
      input.profileType === "cobbles" &&
      segment.surface === "cobbles" &&
      !cobblesExecutionCommentaryPublished
    ) {
      const activeStates = [...states.values()].filter(
        (state) => state.group !== "abandoned",
      );
      const mostComfortable = [...activeStates].sort(
        (left, right) =>
          right.cobblesSectorExecutionBonus -
          left.cobblesSectorExecutionBonus,
      )[0];
      const leastComfortable = [...activeStates].sort(
        (left, right) =>
          left.cobblesSectorExecutionBonus -
          right.cobblesSectorExecutionBonus,
      )[0];
      if ((mostComfortable?.cobblesSectorExecutionBonus ?? 0) >= 1.8) {
        commentary.push(
          `${mostComfortable.rider.name} trouve immédiatement les bonnes trajectoires et paraît particulièrement à l’aise sur les pavés aujourd’hui.`,
        );
      }
      if ((leastComfortable?.cobblesSectorExecutionBonus ?? 0) <= -1.8) {
        commentary.push(
          `${leastComfortable.rider.name} peine davantage à trouver son rythme dans les premiers secteurs pavés.`,
        );
      }
      cobblesExecutionCommentaryPublished = true;
    }
    const incidents: RaceIncident[] = [];
    const newBreakawayLead = attemptPlannedStrategyAttacks({
      orders: attackPlan.strategyAttackOrders.filter(
        (order) => order.segmentNumber === segment.segmentNumber,
      ),
      states,
      segment,
      segmentIndex,
      segmentCount: input.segments.length,
      completedDistanceKm,
      totalDistanceKm,
      teamStrategies: input.teamStrategies ?? [],
      generalClassification: input.generalClassification,
      eligibleUnplannedAttackIds: attackPlan.eligibleUnplannedAttackIds,
      random,
      commentary,
      recordPersonalityEvent,
    });
    if (newBreakawayLead > 0) breakawayGapSeconds = newBreakawayLead;
    const raceProgress = clamp(completedDistanceKm / totalDistanceKm, 0, 1);
    const segmentEndProgress = clamp(
      (completedDistanceKm + segment.distanceKm) / totalDistanceKm,
      0,
      1,
    );

    releaseUnviableLeaderRecoverySupport({
      states,
      segment,
      segmentIndex,
      profileType: input.profileType,
      hillyClimbLoad,
      commentary,
    });

    // On selective terrain riders need an immediate chance to catch the wheel
    // before the next split. On flat roads and descents, one resolution after
    // the segment is enough and avoids repeating the same expensive grouping.
    if (segment.terrain === "climb" || segment.surface === "cobbles") {
      resolveNearbyDetachedGroupLatching({
        states,
        segment,
        segmentIndex,
        profileType: input.profileType,
        hillyClimbLoad,
        commentary,
      });
    }

    if (
      !delayedAttackLaunched &&
      completedDistanceKm >= attackPlan.delayedAttackAtKm
    ) {
      const hasLeadingBreakaway =
        getStatesInGroup(states, "breakaway").length > 0;
      const pelotonIsGrouped =
        !hasLeadingBreakaway || breakawayGapSeconds <= 25;
      const remainingDistanceKm = totalDistanceKm - completedDistanceKm;
      const canLaunch =
        !attackPlan.delayedAttackRequiresGroupedPeloton || pelotonIsGrouped;

      if (canLaunch) {
        const delayedAttackers = [...attackPlan.delayedAttackIds]
          .map((riderId) => states.get(riderId))
          .filter((state): state is RiderState => {
            if (!state || state.group !== "peloton") return false;
            const willingness = getStateTourWearAttackMultiplier(state);
            return willingness > 0 && state.energy >= 16 + (1 - willingness) * 12;
          });

        for (const state of delayedAttackers) {
          state.group = hasLeadingBreakaway ? "chase" : "breakaway";
          state.groupSinceSegment = segmentIndex;
          spendRoadEffort(state, 2.2 + random() * 1.8);
        }

        if (delayedAttackers.length > 0) {
          // The sector clock below only adds the CHANGE in the gap. Credit
          // the initial move once, just as for a DS-planned attack. A counter
          // behind an existing escape must still bridge the remaining gap.
          const initiative = hasLeadingBreakaway
            ? clamp(breakawayGapSeconds * 0.4, 0, 15)
            : Math.round(14 + random() * 18);
          for (const state of delayedAttackers) state.elapsedTimeSeconds -= initiative;
          if (!hasLeadingBreakaway) breakawayGapSeconds = initiative;
          commentary.push(
            formatRiderList(delayedAttackers) +
              " ont gardé des réserves et passent à l’attaque à " +
              Math.round(remainingDistanceKm) +
              " km de l’arrivée.",
          );
        }
        delayedAttackLaunched = true;
      } else if (remainingDistanceKm <= 10) {
        delayedAttackLaunched = true;
      }
    }
    const peloton = getStatesInGroup(states, "peloton");
    const breakaway = getStatesInGroup(states, "breakaway");
    const secondaryBreakaway = getStatesInGroup(states, "breakaway_2");
    const chase = getStatesInGroup(states, "chase");
    const pelotonTimeAtSegmentStart = (chase.length > 0 || secondaryBreakaway.length > 0) && peloton.length > 0
      ? average(peloton.map((state) => state.elapsedTimeSeconds))
      : null;
    const chaserGapsAtSegmentStart = new Map(
      chase.map((state) => [
        state.rider.id,
        pelotonTimeAtSegmentStart === null
          ? Number.POSITIVE_INFINITY
          : state.elapsedTimeSeconds - pelotonTimeAtSegmentStart,
      ]),
    );
    const secondaryBreakawayAheadAtSegmentStart = new Set(
      secondaryBreakaway.filter((state) => pelotonTimeAtSegmentStart !== null &&
        state.elapsedTimeSeconds <= pelotonTimeAtSegmentStart + SAME_TIME_MAX_GAP_SECONDS)
        .map((state) => state.rider.id),
    );
    const delayed = getStatesInGroup(states, "delayed");
    const dropped = getStatesInGroup(states, "dropped");
    const delayedGroupsAtSegmentStart = splitElapsedRiderGroups(
      delayed,
      DELAYED_GROUP_MAX_GAP_SECONDS,
    );
    const droppedGroupsAtSegmentStart = splitElapsedRiderGroups(
      dropped,
      DROPPED_GROUP_MAX_GAP_SECONDS,
    );
    const grupettoAtSegmentStart = dropped.filter(
      (state) => state.grupettoStatus === "active",
    );
    // Physical shelter and pace belong to the group on the road, not to
    // the reason each rider originally lost contact. A mixed catch group
    // keeps cooperating without promoting dropped riders into "delayed".
    const detachedGroupsAtSegmentStart = splitElapsedRiderGroups(
      [...delayed, ...dropped],
      DROPPED_GROUP_MAX_GAP_SECONDS,
    );
    const delayedGroupByRiderId = indexRiderStateGroupsByRiderId(
      detachedGroupsAtSegmentStart,
    );
    const droppedGroupByRiderId = delayedGroupByRiderId;
    const detachedGroupSnapshotsAtSegmentStart = detachedGroupsAtSegmentStart
      .filter((group) => group.length >= 2)
      .map((group) => ({
        riderIds: new Set(group.map((state) => state.rider.id)),
        elapsedTimeSeconds: average(
          group.map((state) => state.elapsedTimeSeconds),
        ),
      }));
    const detachedElapsedTimeAtSegmentStartByRiderId = new Map(
      [...delayed, ...dropped].map((state) => [
        state.rider.id,
        state.elapsedTimeSeconds,
      ]),
    );
    const activeBreakawaySize = breakaway.length + secondaryBreakaway.length;
    const fieldPaceStates =
      peloton.length > 0
        ? peloton
        : delayedGroupsAtSegmentStart.length > 0
          ? delayedGroupsAtSegmentStart[0]
          : droppedGroupsAtSegmentStart.length > 0
            ? droppedGroupsAtSegmentStart[0]
            : chase.length > 0
              ? chase
              : secondaryBreakaway.length > 0
                ? secondaryBreakaway
                : breakaway;
    const frontTerrainRating = getFrontTerrainRating(
      fieldPaceStates,
      segment,
      input.profileType,
      hillyClimbLoad,
    );
    const ridersAhead = [...breakaway, ...secondaryBreakaway, ...chase];
    const breakawayThreat = getBreakawayThreat({
      breakaway: ridersAhead,
      peloton,
      segments: input.segments,
      fieldSize: input.riders.length,
      gapSeconds: breakawayGapSeconds,
      generalClassification: input.generalClassification,
      isStageRace: input.isStageRace,
    });
    const breakawayGeneralClassificationThreat =
      getBreakawayGeneralClassificationThreat(
        ridersAhead.map((state) => state.rider.id),
        input.generalClassification,
        breakawayGapSeconds,
      );
    const strategyChaseModifier = getStrategyChaseModifier({
      states,
      explicitControlTeamIds,
      teamStrategies: input.teamStrategies ?? [],
      breakawayThreat,
      raceProgress,
      generalClassificationLeaderId,
      likelyMassSprint,
    });
    const explicitChaseDemand = getExplicitPelotonChaseDemand({
      states,
      teamStrategies: input.teamStrategies ?? [],
      breakawayThreat,
      generalClassificationLeaderId,
      likelyMassSprint,
    });
    // A team with a rider up the road leaves the chase to its rivals,
    // unless the director explicitly ordered control.
    const chaseTeams = new Set(controllingTeamIds);
    for (const { rider } of ridersAhead) {
      if (!explicitControlTeamIds.has(rider.teamId)) chaseTeams.delete(rider.teamId);
    }
    const pelotonChaseCapacity = clamp(
      getPelotonChaseCapacity(peloton, segment, chaseTeams) *
        tacticalChaseMultiplier,
      0.08,
      1,
    );
    const breakawayAverageEnergy = average(
      breakaway.map((state) => state.energy),
    );
    const pelotonAverageEnergy = average(peloton.map((state) => state.energy));
    const baseChasePressure = getRacePursuitTargetPressure({
      raceProgress,
      hasBreakaway: activeBreakawaySize > 0,
      breakawayGapSeconds,
      breakawayThreat,
      chaseCapacity: pelotonChaseCapacity,
      strategyModifier: strategyChaseModifier,
      pelotonAverageEnergy,
      breakawayAverageEnergy,
      terrain: segment.terrain,
      surface: segment.surface,
      isWet: input.weather?.isWet ?? false,
      likelyMassSprint,
      pelotonHasGivenUp: false,
    });
    const releaseChance = getPelotonBreakawayReleaseChance({
      isStageRace: input.isStageRace,
      hasEstablishedGeneralClassification,
      raceProgress,
      tourProgress,
      breakawaySize: activeBreakawaySize,
      breakawayGapSeconds,
      generalClassificationThreat: breakawayGeneralClassificationThreat,
      generalClassificationStageInterest,
      explicitChaseDemand,
      pelotonAverageEnergy,
      breakawayAverageEnergy,
      likelyMassSprint,
    });
    const pelotonWasReleased = pelotonHasReleasedSafeBreakaway;

    if (activeBreakawaySize === 0) {
      pelotonHasReleasedSafeBreakaway = false;
    } else if (
      pelotonHasReleasedSafeBreakaway &&
      shouldResumePelotonChase({
        generalClassificationThreat: breakawayGeneralClassificationThreat,
        explicitChaseDemand,
      })
    ) {
      pelotonHasReleasedSafeBreakaway = false;
    } else if (
      !pelotonHasReleasedSafeBreakaway &&
      tacticalReleaseRandom() < releaseChance
    ) {
      pelotonHasReleasedSafeBreakaway = true;
    }

    if (!pelotonWasReleased && pelotonHasReleasedSafeBreakaway) {
      commentary.push(
        "L’échappée ne menace pas le général : les équipes de leaders coupent leur effort et choisissent de préserver leurs équipiers.",
      );
    } else if (pelotonWasReleased && !pelotonHasReleasedSafeBreakaway) {
      commentary.push(
        "L’avance devient tactiquement dangereuse : le peloton remet des équipiers en poursuite.",
      );
    }
    const largeBreakawayDecision =
      !pelotonHasReleasedSafeBreakaway &&
      (breakaway.length > LARGE_BREAKAWAY_RIDER_THRESHOLD ||
        previousLargeBreakawayDecision !== null) &&
      peloton.length > 0
        ? decideLargeBreakawayStandoff({
            breakawaySize: breakaway.length,
            pelotonSize: peloton.length,
            completedDistanceKm,
            raceProgress,
            gapSeconds: breakawayGapSeconds,
            breakawayAverageEnergy,
            pelotonAverageEnergy,
            chasePressure: baseChasePressure,
            likelyMassSprint,
            roll: random(),
            previousDecision: previousLargeBreakawayDecision,
            mustChase:
              shouldResumePelotonChase({
                generalClassificationThreat: breakawayGeneralClassificationThreat,
                explicitChaseDemand,
              }) ||
              (likelyMassSprint && raceProgress >= 0.7) ||
              (breakawayThreat >= 0.65 && raceProgress >= 0.75),
            breakawayRiderEnergies: breakaway.map((state) => state.energy),
          })
        : null;

    if (largeBreakawayDecision !== previousLargeBreakawayDecision) {
      if (largeBreakawayDecision === "breakaway_gives_up") {
        commentary.push(
          "La grande \u00e9chapp\u00e9e coupe son effort et accepte d\u2019\u00eatre reprise pour pr\u00e9server ses r\u00e9serves.",
        );
      } else if (largeBreakawayDecision === "peloton_gives_up") {
        commentary.push(
          "Le peloton renonce \u00e0 la poursuite : la grande \u00e9chapp\u00e9e peut creuser son avance.",
        );
      }
    }
    previousLargeBreakawayDecision = largeBreakawayDecision;

    const pelotonHasGivenUp =
      pelotonHasReleasedSafeBreakaway ||
      largeBreakawayDecision === "peloton_gives_up";
    const breakawayHasGivenUp = largeBreakawayDecision === "breakaway_gives_up";
    const automaticLeaderAttackInterest = getAutomaticLeaderAttackInterest({
      isStageRace: input.isStageRace,
      hasEstablishedGeneralClassification,
      generalClassificationThreat: breakawayGeneralClassificationThreat,
      generalClassificationStageInterest,
    });
    const simulationTicks = splitRaceSegmentIntoSimulationTicks(segment);
    const visualTickGapSeconds: number[] = [];
    const visualTickChasePressures: number[] = [];
    const breakawayCooperationTicks: BreakawayCooperationState[] = [];
    const momentumPursuitFactor =
      raceProgress > 0.42 ? 1 - breakawayMomentum * 0.46 : 1;
    let chasePressure = pelotonHasGivenUp
      ? Math.min(0.14, baseChasePressure * 0.25)
      : clamp(
          Math.max(
            baseChasePressure * momentumPursuitFactor,
            breakawayThreat >= 0.5 ? 0.42 + breakawayThreat * 0.28 : 0,
          ),
          0,
          1,
        );
    const pelotonChaseWorkers = selectActivePelotonChaseWorkers({
      peloton,
      controllingTeamIds: chaseTeams,
      segment,
      chasePressure,
    });
    const selectiveTempoWorkers = selectSelectiveTeamTempoWorkers({
      peloton,
      controllingTeamIds: chaseTeams,
      protectedRiderIds: strategyContext.protectedRiderIds,
      segment,
      segmentIndex,
      segmentCount: input.segments.length,
    });
    const activePelotonWorkers = [
      ...new Map(
        [...pelotonChaseWorkers, ...selectiveTempoWorkers].map((state) => [
          state.rider.id,
          state,
        ]),
      ).values(),
    ];
    const pelotonWorkerIds = new Set(
      activePelotonWorkers.map((state) => state.rider.id),
    );
    // A concession changes the peloton's real pace rather than gifting seconds
    // to the escape. Selective stages still keep the pace required for the GC.
    // Sheltered riders are not relays. A depleted rotation loses up to
    // one percent of pace while chasing, without slowing a grouped field.
    const thinRotation = 1 - clamp(activePelotonWorkers.length / 8, 0, 1);
    const pelotonConservationFactor = pelotonHasGivenUp
      ? 1 + (1 - generalClassificationStageInterest) * 0.08
      : breakaway.length > 0 ? 1 + thinRotation * chasePressure * 0.01 : 1;
    const pelotonSeconds =
      getGroupSegmentTime(
        fieldPaceStates,
        segment,
        "peloton",
        chasePressure,
        random,
        activePelotonWorkers.length > 0 ? activePelotonWorkers : undefined,
      ) * pelotonConservationFactor;
    const breakawayGapAtSegmentStart = breakawayGapSeconds;
    let breakawaySeconds = breakaway.length
      ? getGroupSegmentTime(breakaway, segment, "breakaway", 0.58, random)
      : pelotonSeconds;

    if (breakaway.length > 0 && breakawayHasGivenUp) {
      breakawaySeconds *= 1.025;
    } else if (breakaway.length > 0 && raceProgress > 0.35) {
      const momentumPaceBonus =
        breakawayMomentum * (0.025 + raceProgress * 0.03);
      breakawaySeconds *= 1 - momentumPaceBonus;
    }

    if (segmentIndex === 0) {
      commentary.push(
        "Le départ est donné : le peloton reste groupé tandis que les premières offensives se préparent.",
      );
    } else if (segmentIndex === 1 && breakaway.length > 0) {
      breakawayGapSeconds = Math.round(24 + random() * 24);
      commentary.push(
        `${formatRiderList(breakaway)} passent à l’attaque et ouvrent un premier écart de ${formatGap(breakawayGapSeconds)}.`,
      );
    } else if (breakaway.length > 0) {
      let tickCompletedDistanceKm = completedDistanceKm;
      let dynamicBreakawaySeconds = 0;

      for (const [tickIndex, tick] of simulationTicks.entries()) {
        const tickShare = tick.distanceKm / segment.distanceKm;
        const tickRaceProgress = clamp(
          tickCompletedDistanceKm / totalDistanceKm,
          0,
          1,
        );
        pursuitState = evolveRacePursuitState({
          previousState: pursuitState,
          context: {
            raceProgress: tickRaceProgress,
            hasBreakaway: activeBreakawaySize > 0,
            breakawayGapSeconds,
            breakawayThreat,
            chaseCapacity: pelotonChaseCapacity,
            strategyModifier: strategyChaseModifier,
            pelotonAverageEnergy,
            breakawayAverageEnergy,
            terrain: tick.terrain,
            surface: tick.surface,
            isWet: input.weather?.isWet ?? false,
            likelyMassSprint,
            pelotonHasGivenUp,
          },
        });
        breakawayCooperationState = evolveBreakawayCooperation({
          previousState: breakawayCooperationState,
          candidates: breakaway.map((state) => ({
            riderId: state.rider.id,
            teamId: state.rider.teamId,
            energy: state.energy,
            breakawayRating: state.rider.ratings.breakaway,
            enduranceRating: state.rider.ratings.endurance,
            role: state.rider.role,
            hasLocomotive: hasSpecialAbility(state.rider, "locomotive"),
            locomotiveAbilityMultiplier: getSupportAbilityMultiplier(state.rider, "locomotive"),
            hasPanache: hasSpecialAbility(state.rider, "panache"),
            volunteersForRelays: canVolunteerForPersonalityRelay(state) &&
              !strategyContext.protectedRiderIds.has(state.rider.id),
          })),
          tickIndex: breakawayRelayTickIndex,
          raceProgress: tickRaceProgress,
          gapSeconds: breakawayGapSeconds,
          chasePressure: pursuitState.pressure,
          segment: tick,
          isWet: input.weather?.isWet ?? false,
          frontGroupIsYielding: breakawayHasGivenUp,
          frontGroupIsUncontested: pelotonHasGivenUp,
        });
        breakawayCooperationTicks.push(breakawayCooperationState);
        breakawayRelayTickIndex += 1;
        breakawayMomentum = evolveBreakawayMomentum({
          previousMomentum: breakawayMomentum,
          raceProgress: tickRaceProgress,
          gapSeconds: breakawayGapSeconds,
          targetGapSeconds: breakawayTargetGapSeconds,
          breakawaySize: activeBreakawaySize,
          pelotonSize: peloton.length,
          breakawayAverageEnergy,
          pelotonAverageEnergy,
          chasePressure: pursuitState.pressure,
          cooperation: breakawayCooperationState.cooperation,
          selectiveTerrainShare,
          likelyMassSprint,
          // Seeded variability is initialized once for the stage. The live
          // balance then changes only because the situation changes.
          randomRoll: 0.5,
        });
        const tickMomentumPursuitFactor =
          tickRaceProgress > 0.42 ? 1 - breakawayMomentum * 0.46 : 1;
        chasePressure = pelotonHasGivenUp
          ? Math.min(0.14, pursuitState.pressure)
          : clamp(
              Math.max(
                pursuitState.pressure * tickMomentumPursuitFactor,
                breakawayThreat >= 0.5 ? 0.42 + breakawayThreat * 0.28 : 0,
              ),
              0,
              1,
            );
        visualTickChasePressures.push(chasePressure);
        const breakawayGapCeiling = Math.max(
          breakawayGapSeconds,
          getContextualBreakawayGapCeiling({
            raceProgress: tickRaceProgress,
            breakawaySize: activeBreakawaySize,
            pelotonSize: peloton.length,
            chasePressure,
            pelotonHasGivenUp,
          }),
        );
        const naturalGap =
          breakawayGapSeconds +
          pelotonSeconds * tickShare -
          breakawaySeconds *
            tickShare *
            breakawayCooperationState.paceTimeMultiplier;
        dynamicBreakawaySeconds +=
          breakawaySeconds *
          tickShare *
          breakawayCooperationState.paceTimeMultiplier;

        if (breakawayHasGivenUp) {
          breakawayGapSeconds = clamp(
            naturalGap,
            -30,
            breakawayGapCeiling,
          );
        } else if (pelotonHasGivenUp) {
          breakawayGapSeconds = clamp(
            naturalGap,
            0,
            breakawayGapCeiling,
          );
        } else if (tickRaceProgress < 0.3) {
          const allowedGap = Math.min(
            breakawayTargetGapSeconds * (1 - breakawayThreat * 0.28),
            95 + (segmentIndex + tickIndex / simulationTicks.length) * 58,
          );
          const convergenceShare = 1 - (1 - 0.48) ** tickShare;
          breakawayGapSeconds = clamp(
            Math.max(
              naturalGap,
              breakawayGapSeconds +
                Math.max(
                  8 * tickShare,
                  (allowedGap - breakawayGapSeconds) * convergenceShare,
                ),
            ),
            0,
            breakawayGapCeiling,
          );
        } else if (tickRaceProgress < 0.62) {
          const controlledTargetGap =
            breakawayTargetGapSeconds * 0.72 * (1 - breakawayThreat * 0.55);
          const dangerousGroupClosing =
            Math.max(0, chasePressure - 0.5) *
            (18 + breakawayThreat * 42) *
            tickShare;
          breakawayGapSeconds = clamp(
            getControlledBreakawayGapSeconds({
              previousGapSeconds: breakawayGapSeconds,
              naturalGapSeconds: naturalGap,
              targetGapSeconds: controlledTargetGap,
              chasePressure,
              additionalClosingSeconds: dangerousGroupClosing,
            }),
            0,
            breakawayGapCeiling,
          );
        } else {
          const chaseClosingSeconds = getLateChaseClosingSeconds({
            raceProgress: tickRaceProgress,
            distanceKm: tick.distanceKm,
            likelyMassSprint,
            resistance: breakawayChaseResistance,
            momentum: breakawayMomentum,
            chasePressure,
            workers: pelotonChaseWorkers.length,
          });
          breakawayGapSeconds = clamp(
            naturalGap - chaseClosingSeconds,
            -30,
            breakawayGapCeiling,
          );
        }

        visualTickGapSeconds.push(breakawayGapSeconds);
        tickCompletedDistanceKm += tick.distanceKm;
      }
      breakawaySeconds = dynamicBreakawaySeconds;
    }

    if (breakaway.length > 0) {
      // The pursuit gap is also shown to players, so keep the accumulated
      // rider times on that same clock. A group displayed four minutes ahead
      // must not be classified behind the peloton at the finish.
      breakawaySeconds = Math.max(
        0,
        pelotonSeconds - (breakawayGapSeconds - breakawayGapAtSegmentStart),
      );
    }

    while (visualTickGapSeconds.length < simulationTicks.length) {
      visualTickGapSeconds.push(breakawayGapSeconds);
    }
    let pursuitCompletedDistanceKm = completedDistanceKm;
    while (visualTickChasePressures.length < simulationTicks.length) {
      const tickIndex = visualTickChasePressures.length;
      const tick = simulationTicks[tickIndex];
      const tickRaceProgress = clamp(
        pursuitCompletedDistanceKm / totalDistanceKm,
        0,
        1,
      );
      pursuitState = evolveRacePursuitState({
        previousState: pursuitState,
        context: {
          raceProgress: tickRaceProgress,
          hasBreakaway: activeBreakawaySize > 0,
          breakawayGapSeconds,
          breakawayThreat,
          chaseCapacity: pelotonChaseCapacity,
          strategyModifier: strategyChaseModifier,
          pelotonAverageEnergy,
          breakawayAverageEnergy,
          terrain: tick.terrain,
          surface: tick.surface,
          isWet: input.weather?.isWet ?? false,
          likelyMassSprint,
          pelotonHasGivenUp,
        },
      });
      const tickMomentumPursuitFactor =
        tickRaceProgress > 0.42 ? 1 - breakawayMomentum * 0.46 : 1;
      chasePressure = pelotonHasGivenUp
        ? Math.min(0.14, pursuitState.pressure)
        : clamp(
            Math.max(
              pursuitState.pressure * tickMomentumPursuitFactor,
              breakawayThreat >= 0.5 ? 0.42 + breakawayThreat * 0.28 : 0,
            ),
            0,
            1,
          );
      visualTickChasePressures.push(chasePressure);
      pursuitCompletedDistanceKm += tick.distanceKm;
    }
    let cooperationCompletedDistanceKm = completedDistanceKm;
    while (breakawayCooperationTicks.length < simulationTicks.length) {
      const tickIndex = breakawayCooperationTicks.length;
      const tick = simulationTicks[tickIndex];
      if (breakaway.length === 0) {
        breakawayCooperationState = INITIAL_BREAKAWAY_COOPERATION_STATE;
        lastAnnouncedCooperationBand = null;
      } else {
        breakawayCooperationState = evolveBreakawayCooperation({
          previousState: breakawayCooperationState,
          candidates: breakaway.map((state) => ({
            riderId: state.rider.id,
            teamId: state.rider.teamId,
            energy: state.energy,
            breakawayRating: state.rider.ratings.breakaway,
            enduranceRating: state.rider.ratings.endurance,
            role: state.rider.role,
            hasLocomotive: hasSpecialAbility(state.rider, "locomotive"),
            locomotiveAbilityMultiplier: getSupportAbilityMultiplier(state.rider, "locomotive"),
            hasPanache: hasSpecialAbility(state.rider, "panache"),
            volunteersForRelays: canVolunteerForPersonalityRelay(state) &&
              !strategyContext.protectedRiderIds.has(state.rider.id),
          })),
          tickIndex: breakawayRelayTickIndex,
          raceProgress: clamp(
            cooperationCompletedDistanceKm / totalDistanceKm,
            0,
            1,
          ),
          gapSeconds: visualTickGapSeconds[tickIndex] ?? breakawayGapSeconds,
          chasePressure: visualTickChasePressures[tickIndex] ?? chasePressure,
          segment: tick,
          isWet: input.weather?.isWet ?? false,
          frontGroupIsYielding: breakawayHasGivenUp,
          frontGroupIsUncontested: pelotonHasGivenUp,
        });
        breakawayRelayTickIndex += 1;
      }
      breakawayCooperationTicks.push(breakawayCooperationState);
      cooperationCompletedDistanceKm += tick.distanceKm;
    }
    let relayDistanceKm = completedDistanceKm;
    for (const [tickIndex, cooperation] of breakawayCooperationTicks.entries()) {
      for (const riderId of cooperation.volunteerRelayRiderIds ?? []) {
        recordPersonalityEvent({ kind: "cooperative_relay", riderId, distanceKm: relayDistanceKm });
      }
      relayDistanceKm += simulationTicks[tickIndex].distanceKm;
    }
    const secondaryBreakawaySeconds = secondaryBreakaway.length
      ? Math.max(
          breakawaySeconds + 3 + random() * 5,
          getGroupSegmentTime(
            secondaryBreakaway, segment, "breakaway", 0.58, () => 0.5,
          ),
        )
      : breakawaySeconds;
    const chaseSeconds = chase.length
      ? breakaway.length > 0
        ? breakawaySeconds + (pelotonSeconds - breakawaySeconds) * 0.58
        : pelotonSeconds + 3 + random() * 5
      : pelotonSeconds;

    if (
      breakaway.length > 0 &&
      raceProgress > 0.12 &&
      raceProgress < 0.58 &&
      commentary.length < 3
    ) {
      if (breakawayThreat >= 0.5 && chasePressure >= 0.6) {
        if (!dangerousBreakawayReactionAnnounced) {
          commentary.push(
            "Le groupe de t\u00eate est jug\u00e9 dangereux : plusieurs \u00e9quipes haussent nettement le rythme du peloton.",
          );
          dangerousBreakawayReactionAnnounced = true;
        }
      } else {
        commentary.push(
          `Le peloton contr\u00f4le l\u2019\u00e9cart autour de ${formatGap(breakawayGapSeconds)} sans lancer la poursuite.`,
        );
      }
    }

    const finalCooperation = breakawayCooperationTicks.at(-1)?.cooperation;
    const cooperationBand =
      finalCooperation !== undefined && finalCooperation >= 0.69
        ? "organized"
        : finalCooperation !== undefined && finalCooperation <= 0.36
          ? "fractured"
          : null;
    if (
      breakaway.length > 1 &&
      cooperationBand &&
      cooperationBand !== lastAnnouncedCooperationBand &&
      commentary.length < 3
    ) {
      commentary.push(
        cooperationBand === "organized"
          ? "Les relais tournent bien dans l’échappée, chacun prend sa part de travail."
          : "L’entente se fissure à l’avant : plusieurs coureurs commencent à sauter des relais.",
      );
      lastAnnouncedCooperationBand = cooperationBand;
    }

    const sprintApproachByTeam = likelyMassSprint &&
      totalDistanceKm - completedDistanceKm - segment.distanceKm < LEADOUT_FINAL_WORK_DISTANCE_KM
      ? getPrimarySprintContenders(peloton)
      : null;

    for (const state of states.values()) {
      if (state.group === "abandoned") continue;

      if (state.group === "breakaway") {
        state.elapsedTimeSeconds += breakawaySeconds;
      } else if (state.group === "breakaway_2") {
        state.elapsedTimeSeconds += secondaryBreakawaySeconds;
        state.lostTimeSeconds += Math.max(
          0,
          secondaryBreakawaySeconds - breakawaySeconds,
        );
      } else if (state.group === "chase") {
        state.elapsedTimeSeconds += chaseSeconds;
      } else if (state.group === "peloton") {
        state.elapsedTimeSeconds += pelotonSeconds;
      } else if (
        state.group === "delayed" &&
        segment.terrain !== "climb" &&
        segment.surface !== "cobbles"
      ) {
        // Flat-road and descending incident recovery already accounts for
        // shelter and the chase. Retain that behavior; the missing physical
        // terrain selection concerned climbs and cobbled sectors.
        state.elapsedTimeSeconds += pelotonSeconds;
      } else {
        const survivalEscortFactor =
          state.leaderRecoveryStatus === "survival" &&
          getLeaderRecoveryHelpers(state, states).length > 0
            ? 0.82
            : 1;
        const grupettoFactor =
          state.grupettoStatus === "active"
            ? getGrupettoLossMultiplier({
                groupSize: grupettoAtSegmentStart.length,
                terrain: segment.terrain,
                surface: segment.surface,
                pacePressure: state.grupettoPacePressure ?? 0.35,
              })
            : 1;
        const rawExtraLoss = getDroppedRiderLoss(
          state,
          segment,
          frontTerrainRating,
          input.profileType,
          hillyClimbLoad,
          // Adding physical losses for incident-delayed riders must not
          // consume the shared event rolls of otherwise unchanged races.
          state.group === "delayed"
            ? createSeededRandom(
                `${input.id}:${input.seed}:detached-loss:${segmentIndex}:${state.rider.id}`,
              )
            : random,
        );
        const pursuit =
          state.leaderRecoveryStatus === undefined &&
          state.grupettoStatus !== "active" &&
          (segment.terrain === "climb" || segment.surface === "cobbles")
            ? getDetachedRiderPursuitOutcome({
                terrainLossSeconds: rawExtraLoss,
                riderTerrainRating: getStateSelectionTerrainRating(
                  state,
                  segment,
                  input.profileType,
                  hillyClimbLoad,
                ),
                fieldTerrainRating: frontTerrainRating,
                resistanceRating: state.rider.ratings.resistance,
                enduranceRating: state.rider.ratings.endurance,
                energy: state.energy,
                form: state.rider.form,
                segmentDistanceKm: segment.distanceKm,
                selectionDifficulty: getSegmentSelectionDifficulty(
                  segment,
                  input.profileType,
                  hillyClimbLoad,
                ),
                terrain: segment.terrain,
                surface: segment.surface,
                isPriorityRider:
                  isRaceLeaderRole(state.rider.role) ||
                  isRaceProtectedRiderRole(state.rider.role) ||
                  state.rider.generalClassificationProtected === true,
              })
            : { canPursue: false, lossMultiplier: 1, energyCost: 0 };
        const extraLoss =
          rawExtraLoss *
          survivalEscortFactor *
          grupettoFactor *
          pursuit.lossMultiplier;
        const prolongPursuit =
          pursuit.canPursue &&
          state.rider.personalityKey === "tenace" &&
          !state.personalityPursuitUsed &&
          state.lostTimeSeconds <= TENACE_MAX_GAP_SECONDS &&
          state.energy >= Math.max(20, pursuit.energyCost + TENACE_PURSUIT_ENERGY);
        const prolongedPursuitRecovery = prolongPursuit ? extraLoss * 0.08 : 0;
        if (pursuit.canPursue && rawExtraLoss > 0) {
          const energyCost = pursuit.energyCost + (prolongPursuit ? TENACE_PURSUIT_ENERGY : 0);
          spendRoadEffort(state, energyCost);
          state.lateRecoveryEffortSeconds =
            (state.lateRecoveryEffortSeconds ?? 0) +
            energyCost * 2.5;
        }
        state.lostTimeSeconds += extraLoss - prolongedPursuitRecovery;
        state.elapsedTimeSeconds += pelotonSeconds + extraLoss - prolongedPursuitRecovery;
        if (prolongPursuit) {
          state.personalityPursuitUsed = true;
          recordPersonalityEvent({
            kind: "sustained_pursuit",
            riderId: state.rider.id,
            distanceKm: completedDistanceKm,
          });
        }
      }

      const localDelayedGroup =
        delayedGroupByRiderId.get(state.rider.id) ?? [state];
      const localDroppedGroup =
        droppedGroupByRiderId.get(state.rider.id) ?? [state];
      const groupRiders =
        state.group === "breakaway"
          ? breakaway
          : state.group === "breakaway_2"
            ? secondaryBreakaway
            : state.group === "chase"
              ? chase
              : state.group === "delayed"
                ? localDelayedGroup
                : state.group === "peloton"
                  ? peloton
                  : localDroppedGroup;
      const groupSize = Math.max(1, groupRiders.length);
      if (
        state.rider.personalityKey === "prudent" &&
        roadWeather.isWet &&
        segment.terrain === "descent" &&
        groupSize === 1 &&
        state.group !== "peloton"
      ) {
        const distanceKm = clamp(PRUDENT_DESCENT_MAX_KM - (state.personalityCautiousKm ?? 0), 0, segment.distanceKm);
        if (distanceKm > 0) {
          const timeLostSeconds = distanceKm * 0.35;
          state.elapsedTimeSeconds += timeLostSeconds;
          state.lostTimeSeconds += timeLostSeconds;
          state.personalityCautiousKm = (state.personalityCautiousKm ?? 0) + distanceKm;
          recordPersonalityEvent({ kind: "cautious_descent", riderId: state.rider.id, distanceKm: completedDistanceKm });
        }
      }
      const supportGroup = attrition > 0 ? groupRiders : undefined;
      const groupPaceRating =
        state.group === "peloton"
          ? frontTerrainRating
          : state.group === "breakaway"
            ? getFrontTerrainRating(
                breakaway,
                segment,
                input.profileType,
                hillyClimbLoad,
              )
            : state.group === "breakaway_2"
              ? getFrontTerrainRating(
                  secondaryBreakaway,
                  segment,
                  input.profileType,
                  hillyClimbLoad,
                )
              : state.group === "chase"
                ? getFrontTerrainRating(
                    chase,
                    segment,
                    input.profileType,
                    hillyClimbLoad,
                  )
                : state.group === "delayed"
                  ? getFrontTerrainRating(
                      localDelayedGroup,
                      segment,
                      input.profileType,
                      hillyClimbLoad,
                    )
                  : getFrontTerrainRating(
                      localDroppedGroup,
                      segment,
                      input.profileType,
                      hillyClimbLoad,
                    );

      let energyCompletedDistanceKm = completedDistanceKm;
      for (const [tickIndex, tick] of simulationTicks.entries()) {
        energyCompletedDistanceKm += tick.distanceKm;
        const physicalSegmentIndex =
          segmentIndex + tickIndex / simulationTicks.length;
        const tickChasePressure =
          visualTickChasePressures[tickIndex] ?? chasePressure;
        const leaderProtectionStrength = getLeaderProtectionStrength({
          state,
          states,
          segment: tick,
          // Tactical duties are attached to the authored profile segment;
          // internal physical ticks must not shorten their active window.
          segmentIndex,
          segmentCount: input.segments.length,
          supportGroup,
        });
        const leaderRecoverySupportActive = hasActiveLeaderRecoverySupport(
          state,
          states,
        );
        const supportingDetachedLeader = isSupportingDetachedLeader(
          state,
          states,
        );
        const protectingLeader = isProtectingTeamLeader({
          state,
          states,
          segmentIndex,
          segmentCount: input.segments.length,
          supportGroup,
        });
        const pelotonWorker =
          state.group === "peloton" && pelotonWorkerIds.has(state.rider.id);
        const leadoutTarget = sprintApproachByTeam?.get(state.rider.teamId);
        const leadoutFinalWork =
          leadoutTarget !== undefined &&
          state.group === "peloton" && leadoutTarget.group === state.group &&
          state.rider.role === "leadout" && state.energy > MINIMUM_SPRINT_TRAIN_ENERGY &&
          !pelotonWorker && !supportingDetachedLeader &&
          totalDistanceKm - energyCompletedDistanceKm <=
            LEADOUT_FINAL_WORK_DISTANCE_KM;
        const workPeriod = {
          riderId: state.rider.id,
          startKm: energyCompletedDistanceKm - tick.distanceKm,
          endKm: energyCompletedDistanceKm,
        };
        if (supportingDetachedLeader) {
          teamWorkRecorder.record({ ...workPeriod, kind: "recovery",
            targetRiderIds: state.supportingLeaderId ? [state.supportingLeaderId] : [] });
        }
        if (protectingLeader) {
          teamWorkRecorder.record({ ...workPeriod, kind: "protection",
            targetRiderIds: (supportGroup ?? [...states.values()]).filter((teammate) =>
              teammate.rider.teamId === state.rider.teamId && teammate.group === state.group &&
              (isRaceLeaderRole(teammate.rider.role) || isRaceProtectedRiderRole(teammate.rider.role) ||
                teammate.rider.generalClassificationProtected === true),
            ).map((teammate) => teammate.rider.id) });
        }
        if (pelotonWorker) {
          teamWorkRecorder.record({ ...workPeriod, kind: "peloton", targetRiderIds: [] });
        }
        if (leadoutFinalWork) {
          teamWorkRecorder.record({
            ...workPeriod,
            startKm: Math.max(workPeriod.startKm, totalDistanceKm - LEADOUT_FINAL_WORK_DISTANCE_KM),
            kind: "leadout",
            targetRiderIds: [leadoutTarget.rider.id],
          });
        }
        const soloDistance =
          state.rider.personalityKey === "franc_tireur" &&
          groupSize === 1 &&
          state.energy > 0 &&
          (state.group === "breakaway" || state.group === "breakaway_2" || state.group === "chase") &&
          tick.terrain !== "descent"
            ? clamp(FRANC_TIREUR_SOLO_DISTANCE_LIMIT_KM - (state.personalitySoloKm ?? 0), 0, tick.distanceKm)
            : 0;
        const energyBefore = state.energy;
        const energy = updateRiderEnergy({
          state,
          segment: tick,
          segmentIndex: physicalSegmentIndex,
          segmentCount: input.segments.length,
          groupSize,
          chasePressure: tickChasePressure,
          frontBreakawaySize:
            state.group === "breakaway_2"
              ? secondaryBreakaway.length
              : breakaway.length,
          frontGroupIsYielding: breakawayHasGivenUp,
          frontGroupIsUncontested: pelotonHasGivenUp,
          breakawayRelayLoad:
            state.group === "breakaway"
              ? (breakawayCooperationTicks[tickIndex]?.relayLoadByRiderId[
                  state.rider.id
                ] ?? 1)
              : 1,
          bottleCarrierEnergyCostMultiplier: getTeammateBottleCarrierEnergyCostMultiplier(
            state,
            states,
            supportGroup,
          ),
          leaderProtectionStrength,
          leaderRecoverySupportActive,
          supportingDetachedLeader,
          protectingLeader,
          pelotonWorker,
          leadoutFinalWork,
          profileType: input.profileType,
          hillyClimbLoad,
          groupPaceRating,
          attrition,
          distanceProgress: energyCompletedDistanceKm / totalDistanceKm,
        });
        if (soloDistance > 0 && energy < state.energy) {
          const saved = (state.energy - energy) *
            FRANC_TIREUR_SOLO_ENERGY_REDUCTION * (soloDistance / tick.distanceKm);
          state.energy = energy + saved;
          state.personalitySoloKm = (state.personalitySoloKm ?? 0) + soloDistance;
          recordPersonalityEvent({
            kind: "solo_effort",
            riderId: state.rider.id,
            distanceKm: energyCompletedDistanceKm - tick.distanceKm,
          });
        } else {
          state.energy = energy;
        }
        accrueCollectiveWorkload({
          state,
          segment: tick,
          chasePressure: tickChasePressure,
          supportingDetachedLeader,
          protectingLeader,
          pelotonWorker,
          leadoutFinalWork,
        });
        if (state.tourWear) {
          const relayLoad = breakawayCooperationTicks[tickIndex]?.relayLoadByRiderId[state.rider.id] ?? 1;
          const effort = supportingDetachedLeader || pelotonWorker ? 0.24
            : protectingLeader || leadoutFinalWork ? 0.12
            : state.group === "breakaway" && !breakawayHasGivenUp
              ? Math.max(0, relayLoad - 1) * 0.25
              : 0;
          const abandonment = advanceTourWear(state, tick, energyBefore, effort, leaderProtectionStrength);
          if (abandonment) {
            abandonments.push(abandonment);
            commentary.unshift(`${state.rider.name} abandonne sur usure.`);
            break;
          }
        }
      }
    }

    let visualCompletedDistanceKm = completedDistanceKm;
    const intermediateVisualFrames = simulationTicks.map((tick, tickIndex) => {
      visualCompletedDistanceKm += tick.distanceKm;
      return toRaceVisualFrame(
        buildRoadSnapshot({
          states,
          segmentNumber: segment.segmentNumber,
          completedDistanceKm: visualCompletedDistanceKm,
          breakawayGapSeconds:
            visualTickGapSeconds[tickIndex] ?? breakawayGapSeconds,
          chaseTiming: {
            startGaps: chaserGapsAtSegmentStart,
            progress: (visualCompletedDistanceKm - completedDistanceKm) / segment.distanceKm,
          },
          incidents: [],
          abandonments: [],
          commentary: [],
        }),
        segmentIndex,
        breakaway.length > 0
          ? {
              breakawayCooperation:
                breakawayCooperationTicks[tickIndex]?.cooperation ?? 0,
              activeRelayRiderIds:
                breakawayCooperationTicks[tickIndex]?.activeRelayRiderIds ?? [],
              chasePressure:
                visualTickChasePressures[tickIndex] ?? chasePressure,
            }
          : undefined,
      );
    });

    const counterAttackWindow = findBestDynamicAttackWindow({
      kind: "counter_attack",
      ticks: simulationTicks,
      completedDistanceKm,
      totalDistanceKm,
      profileType: input.profileType,
      breakawayGapSeconds,
      chasePressure,
      hasBreakaway: getStatesInGroup(states, "breakaway").length > 0,
      likelyMassSprint,
      isWet: input.weather?.isWet ?? false,
    });
    const decisiveAttackWindow = findBestDynamicAttackWindow({
      kind: "decisive_attack",
      ticks: simulationTicks,
      completedDistanceKm,
      totalDistanceKm,
      profileType: input.profileType,
      breakawayGapSeconds,
      chasePressure,
      hasBreakaway: getStatesInGroup(states, "breakaway").length > 0,
      likelyMassSprint,
      isWet: input.weather?.isWet ?? false,
    });
    let firstDynamicAttackVisualTick: number | null = null;

    if (
      counterAttackWindow &&
      isDynamicAttackCooldownReady({
        window: counterAttackWindow,
        lastAttackAtKm: lastOpportunisticAttackAtKm,
        cooldownKm: DYNAMIC_COUNTER_ATTACK_COOLDOWN_KM,
      }) &&
      maybeLaunchCounterAttack({
        states,
        segmentIndex,
        breakawayGapSeconds,
        chasePressure,
        attackWindow: counterAttackWindow,
        strategy: strategyContext,
        eligibleUnplannedAttackIds: attackPlan.eligibleUnplannedAttackIds,
        random: dynamicAttackRandom,
        commentary,
        recordPersonalityEvent,
      })
    ) {
      lastOpportunisticAttackAtKm = counterAttackWindow.atDistanceKm;
      firstDynamicAttackVisualTick = counterAttackWindow.tickIndex;
    }

    if (
      decisiveAttackWindow &&
      isDynamicAttackCooldownReady({
        window: decisiveAttackWindow,
        lastAttackAtKm: lastDecisiveFavoriteAttackAtKm,
        cooldownKm: DYNAMIC_DECISIVE_ATTACK_COOLDOWN_KM,
      }) &&
      maybeLaunchDecisiveFavoriteAttack({
        states,
        segment,
        profileType: input.profileType,
        likelyMassSprint,
        automaticAttackInterest: automaticLeaderAttackInterest,
        hillyClimbLoad,
        attackWindow: decisiveAttackWindow,
        strategy: strategyContext,
        random: dynamicAttackRandom,
        commentary,
      })
    ) {
      lastDecisiveFavoriteAttackAtKm = decisiveAttackWindow.atDistanceKm;
    }

    if (firstDynamicAttackVisualTick !== null) {
      let attackVisualDistanceKm = completedDistanceKm;
      for (const [tickIndex, tick] of simulationTicks.entries()) {
        attackVisualDistanceKm += tick.distanceKm;
        if (tickIndex < firstDynamicAttackVisualTick) continue;
        intermediateVisualFrames[tickIndex] = toRaceVisualFrame(
          buildRoadSnapshot({
            states,
            segmentNumber: segment.segmentNumber,
            completedDistanceKm: attackVisualDistanceKm,
            breakawayGapSeconds:
              visualTickGapSeconds[tickIndex] ?? breakawayGapSeconds,
            chaseTiming: {
              startGaps: chaserGapsAtSegmentStart,
              progress: (attackVisualDistanceKm - completedDistanceKm) / segment.distanceKm,
            },
            incidents: [],
            abandonments: [],
            commentary: [],
          }),
          segmentIndex,
          breakaway.length > 0
            ? {
                breakawayCooperation:
                  breakawayCooperationTicks[tickIndex]?.cooperation ?? 0,
                activeRelayRiderIds:
                  breakawayCooperationTicks[tickIndex]?.activeRelayRiderIds ??
                  [],
                chasePressure:
                  visualTickChasePressures[tickIndex] ?? chasePressure,
              }
            : undefined,
        );
      }
    }

    resolveExistingChasers({
      states,
      segmentIndex,
      breakawayGapSeconds,
      chaserGapsAtSegmentStart,
      random,
      commentary,
      recordPelotonCatch,
    });

    resolveSupportedLeaderRecovery({
      states,
      segment,
      segmentIndex,
      raceProgress: segmentEndProgress,
      random,
      commentary,
    });

    resolveDelayedRiders({
      states,
      segment,
      segmentIndex,
      profileType: input.profileType,
      hillyClimbLoad,
      random,
      commentary,
    });

    resolveDroppedGroupPursuit({
      states,
      segment,
      segmentIndex,
      profileType: input.profileType,
      hillyClimbLoad,
      droppedGroupsAtSegmentStart,
      commentary,
    });

    mergeDetachedGroupsAfterCatch({
      states,
      segment,
      segmentIndex,
      profileType: input.profileType,
      hillyClimbLoad,
      detachedGroupsAtSegmentStart: detachedGroupSnapshotsAtSegmentStart,
      detachedElapsedTimeAtSegmentStartByRiderId,
      commentary,
    });

    resolveNearbyDetachedGroupLatching({
      states,
      segment,
      segmentIndex,
      profileType: input.profileType,
      hillyClimbLoad,
      commentary,
    });

    dropStrugglingRiders({
      states,
      segment,
      segmentIndex,
      raceDistanceProgress: segmentEndProgress,
      segmentCount: input.segments.length,
      profileType: input.profileType,
      chasePressure,
      hillyClimbLoad,
      random,
      commentary,
    });

    maybeSplitBreakaway({
      states,
      segment,
      segmentIndex,
      random,
      commentary,
    });

    const incident = maybeCreateRaceIncident({
      states,
      segment,
      segmentIndex,
      segmentCount: input.segments.length,
      weather: roadWeather,
      protectedRiderId: generalClassificationLeaderId,
      random,
      prudentCrashRoll: (id) => createSeededRandom(`${input.id}:${input.seed}:prudent:${segmentIndex}:${id}`)(),
      onPrudentAvoidedCrash: (riderId) => recordPersonalityEvent({
        kind: "avoided_wet_crash",
        riderId,
        distanceKm: completedDistanceKm + segment.distanceKm,
      }),
    });
    if (incident) {
      incidents.push(incident.incident);
      abandonments.push(...incident.abandonments);
      injuries.push(...incident.injuries);
      commentary.unshift(incident.commentary);
    }

    if (nailLayerStates.length > 0 && !nailLayerAttempted && breakawayGapSeconds >= NAIL_LAYER_MIN_GAP_SECONDS &&
      segmentIndex < input.segments.length - 1) {
      const holders = nailLayerStates.filter((state) => state.group === "breakaway" &&
        hasSpecialAbility(state.rider, "nail_layer") &&
        nailLayerEscapeStartKm.get(state.rider.id)?.groupSinceSegment === state.groupSinceSegment &&
        completedDistanceKm - (nailLayerEscapeStartKm.get(state.rider.id)?.distanceKm ?? Number.POSITIVE_INFINITY) >= NAIL_LAYER_MIN_ESCAPE_KM,
      );
      const allStates = [...states.values()];
      const chaseWorkerIds = new Set(pelotonChaseWorkers.map((state) => state.rider.id));
      const targetPools = holders.map((holder) => ({
        holder,
        pursuers: getNailLayerPursuitTargets(allStates, holder, chaseWorkerIds)
          .filter((state) => !incidents.some((incident) => incident.riderIds.includes(state.rider.id))),
      })).filter(({ pursuers }) => pursuers.length > 0);
      if (targetPools.length > 0) {
        nailLayerAttempted = true;
        if (nailLayerRandom() < NAIL_LAYER_PUNCTURE_CHANCE) {
          const { holder, pursuers } = targetPools[Math.floor(nailLayerRandom() * targetPools.length)];
          const victim = pursuers[Math.floor(nailLayerRandom() * pursuers.length)];
          const timeLoss = reduceMechanicalIncidentTimeLoss(
            12 + nailLayerRandom() * 12,
            victim.rider.mechanicalIncidentTimeReductionPct ?? 0,
          );
          victim.energy = clamp(victim.energy - 1.5, 0, 100);
          victim.elapsedTimeSeconds += timeLoss;
          victim.lostTimeSeconds += timeLoss;
          if (victim.group === "peloton") victim.group = "delayed";
          victim.groupSinceSegment = segmentIndex;
          incidents.push({
            id: `${segment.segmentNumber}-nail-layer-${victim.rider.id}`,
            type: "puncture",
            riderIds: [victim.rider.id],
            abandonedRiderIds: [],
            label: `Poseur de clous · Crevaison de ${victim.rider.name}`,
          });
          commentary.unshift(
            `Poseur de clous · ${holder.rider.name} piège la poursuite. ${victim.rider.name} crève et doit retrouver son groupe.`,
          );
        }
      }
    }

    deployLeaderRecoverySupport({
      states,
      segment,
      segmentIndex,
      segmentCount: input.segments.length,
      raceProgress: segmentEndProgress,
      profileType: input.profileType,
      hillyClimbLoad,
      protectedRiderId: generalClassificationLeaderId,
      teamGeneralClassificationLeaderRiderIds,
      incidentRiderIds: new Set(
        incidents.flatMap((raceIncident) => raceIncident.riderIds),
      ),
      random,
      commentary,
      distanceKm: completedDistanceKm + segment.distanceKm,
      recordPersonalityEvent,
    });

    organizeGrupetto({
      states,
      segment,
      segmentIndex,
      segmentCount: input.segments.length,
      raceProgress: segmentEndProgress,
      profileType: input.profileType,
      hillyClimbLoad,
      commentary,
      distanceKm: completedDistanceKm + segment.distanceKm,
      recordPersonalityEvent,
    });

    // Chases and attacks can happen after the last energy tick. Settle them
    // before regrouping and awarding primes, even on the final sector.
    if (tourWearEnabled && input.tourWearVersion !== 1) {
      for (const state of states.values()) {
        if (!state.tourWear?.surgeEnergy || state.group === "abandoned") continue;
        const abandonment = applyTourWearLoad(state, segment, 0);
        if (abandonment) {
          abandonments.push(abandonment);
          commentary.unshift(`${state.rider.name} abandonne sur usure.`);
        }
      }
    }

    const exhaustedBreakaway = getStatesInGroup(states, "breakaway").filter(
      (state) => state.energy < 9,
    );
    for (const state of exhaustedBreakaway) {
      state.group = "breakaway_2";
      state.groupSinceSegment = segmentIndex;
      state.lostTimeSeconds += 12;
      commentary.push(
        `${state.rider.name} lâche l’échappée principale et tente de résister dans un deuxième groupe.`,
      );
    }

    promoteSecondaryBreakawayWhenNeeded(states, segmentIndex);

    const activePeloton = getStatesInGroup(states, "peloton");
    if (
      activePeloton.length > 0 &&
      getStatesInGroup(states, "breakaway").length > 0 &&
      breakawayGapSeconds <= 0
    ) {
      const pelotonTime = average(
        activePeloton.map((item) => item.elapsedTimeSeconds),
      );
      const exhaustedCaughtRiders: RiderState[] = [];
      for (const state of [...states.values()].filter(
        (candidate) =>
          candidate.group === "breakaway" ||
          candidate.group === "breakaway_2" ||
          candidate.group === "chase",
      )) {
        const riderId = state.rider.id;
        const cameFromAhead =
          state.group === "breakaway" ||
          breakaway.includes(state) ||
          secondaryBreakawayAheadAtSegmentStart.has(riderId) ||
          (chaserGapsAtSegmentStart.get(riderId) ?? Number.POSITIVE_INFINITY) <= SAME_TIME_MAX_GAP_SECONDS;
        state.groupSinceSegment = segmentIndex;
        if (state.energy < ABSOLUTE_EXHAUSTION_ENERGY) {
          state.group = "dropped";
          state.elapsedTimeSeconds = resolveCaughtBreakawayElapsedTime(
            state.elapsedTimeSeconds,
            pelotonTime,
          );
          state.lostTimeSeconds = Math.max(
            0,
            state.elapsedTimeSeconds - pelotonTime,
          );
          exhaustedCaughtRiders.push(state);
        } else {
          state.group = "peloton";
          state.elapsedTimeSeconds = pelotonTime;
          state.lostTimeSeconds = 0;
        }
        if (cameFromAhead) recordPelotonCatch(riderId, state.group === "peloton");
      }
      breakawayGapSeconds = 0;
      breakawayWasCaught = true;
      commentary.push(
        "L’échappée est reprise : le peloton est de nouveau groupé.",
      );
      if (exhaustedCaughtRiders.length > 0 && commentary.length < 4) {
        commentary.push(
          `${formatRiderList(exhaustedCaughtRiders)} ne peuvent pas suivre le regroupement et restent distancés.`,
        );
      }
    }

    const finalMassSprintIncident =
      segmentIndex === input.segments.length - 1 &&
      likelyMassSprint &&
      getStatesInGroup(states, "breakaway").length === 0 &&
      getStatesInGroup(states, "breakaway_2").length === 0 &&
      getStatesInGroup(states, "chase").length === 0 &&
      isFlatRunInGroupSprint(
        input.segments,
        getStatesInGroup(states, "peloton").length,
      )
        ? maybeCreateRaceIncident({
            states,
            segment,
            segmentIndex,
            segmentCount: input.segments.length,
            weather: roadWeather,
            protectedRiderId: generalClassificationLeaderId,
            random,
            finalMassSprint: true,
          })
        : null;
    if (finalMassSprintIncident) {
      incidents.push(finalMassSprintIncident.incident);
      abandonments.push(...finalMassSprintIncident.abandonments);
      injuries.push(...finalMassSprintIncident.injuries);
      commentary.unshift(finalMassSprintIncident.commentary);
    }

    reconcileDetachedRoadGroupsWithPeloton(
      states,
      segmentIndex,
      segment,
      secondaryBreakawayAheadAtSegmentStart,
      incidents,
      recordPelotonCatch,
    );

    if (segment.prime) {
      const primeResult = resolvePrime({
        states,
        segment,
        prime: segment.prime,
        segmentNumber: segment.segmentNumber,
        breakawayGapSeconds,
        random,
      });
      primes.push(primeResult);
      const target =
        segment.prime.type === "mountain" ? mountainPoints : sprintPoints;

      for (const classified of primeResult.classification) {
        target[classified.riderId] =
          (target[classified.riderId] ?? 0) + classified.points;
      }

      const winner = states.get(primeResult.classification[0]?.riderId)?.rider;
      if (winner) {
        commentary.push(
          `${winner.name} passe en tête ${segment.prime.type === "mountain" ? "du GPM" : "du sprint intermédiaire"}.`,
        );
      }
    }

    if (
      segmentIndex > input.segments.length * 0.62 &&
      getStatesInGroup(states, "breakaway").length > 0 &&
      chasePressure > 0.7
    ) {
      commentary.push(
        "Les équipes de sprinteurs organisent la poursuite en tête de peloton.",
      );
    }

    completedDistanceKm += segment.distanceKm;
    const officialSnapshot = buildRoadSnapshot({
      states,
      segmentNumber: segment.segmentNumber,
      completedDistanceKm,
      breakawayGapSeconds,
      incidents,
      abandonments,
      commentary,
    });
    if (pelotonCatches.length > 0) {
      officialSnapshot.pelotonCatches = pelotonCatches;
    }
    validateRoadSnapshotGroups(
      officialSnapshot.groups,
      [...states.values()]
        .filter((state) => state.group !== "abandoned")
        .map((state) => state.rider.id),
    );
    const progressiveVisualFrames =
      segment.terrain === "climb" || segment.surface === "cobbles"
        ? spreadRoadGroupTransitionsAcrossFrames({
            frames: intermediateVisualFrames,
            finalSnapshot: officialSnapshot,
          })
        : intermediateVisualFrames;
    timeline.push({
      ...officialSnapshot,
      riderEnergies: snapshotRiderEnergies(states),
      ...(tourWearEnabled ? { riderTourWear: snapshotRiderTourWear(states) } : {}),
    });
    visualTimeline.push(
      ...progressiveVisualFrames.slice(0, -1),
      toRaceVisualFrame(
        officialSnapshot,
        segmentIndex,
        breakaway.length > 0
          ? {
              breakawayCooperation:
                breakawayCooperationTicks.at(-1)?.cooperation ?? 0,
              activeRelayRiderIds:
                breakawayCooperationTicks.at(-1)?.activeRelayRiderIds ?? [],
              chasePressure: visualTickChasePressures.at(-1) ?? chasePressure,
            }
          : undefined,
      ),
    );
    hillyClimbLoad = getNextHillyClimbLoad(
      hillyClimbLoad,
      segment,
      input.profileType,
    );

    if (segmentIndex === 0) {
      for (const riderId of plannedBreakawayIds) {
        const state = states.get(riderId);
        if (state && state.group === "peloton") {
          state.group = "breakaway";
          state.groupSinceSegment = 1;
        }
      }
    }
  });

  const finalCommentary = timeline.at(-1)?.commentary ?? [];
  // Each physical group sprints for its own placing, including dropped groups.
  const roadFinishMode = getRoadFinishMode(
    input.segments,
    Math.max(
      0,
      ...(timeline.at(-1)?.groups ?? []).map((group) => group.riderIds.length),
    ),
  );
  const massSprintFinish = roadFinishMode === "mass_sprint";
  const preserveFinalRoadGroups =
    roadFinishMode !== "selective" ||
    shouldPreserveFinalRoadGroupTimes(input.segments);
  const finalRoadGroups = timeline.at(-1)?.groups ?? [];
  if (input.isFinalRoadStage !== false) {
    for (const group of finalRoadGroups) {
      if (group.riderIds.length < 2 || group.type === "dropped") continue;
      for (const riderId of group.riderIds) {
        const state = states.get(riderId);
        if (state?.rider.personalityKey !== "imprevisible") continue;
        const roll = createSeededRandom(`${input.id}:${input.seed}:imprevisible:${riderId}`)();
        const variation = roll < 1 / 3 ? -IMPREVISIBLE_FINISH_SCORE
          : roll >= 2 / 3 ? IMPREVISIBLE_FINISH_SCORE : 0;
        if (!variation) continue;
        state.personalityFinishVariation = variation;
        recordPersonalityEvent({
          kind: "finish_fluctuation",
          riderId,
          distanceKm: completedDistanceKm,
          effect: variation > 0 ? "positive" : "negative",
        });
      }
    }
  }
  const finishScores = getRoadFinishScores(
    states,
    input.segments,
    input.profileType,
    roadFinishMode,
    `${input.id}:${input.seed}:sprint-position`,
    random,
    attrition,
    finalCommentary,
    input.teamStrategies,
    finalRoadGroups,
  );
  const terminalPrime = primes.at(-1);
  applySuccessfulFinalClimbAttackGap({
    states,
    finishScores,
    segments: input.segments,
    profileType: input.profileType,
    finishMode: roadFinishMode,
    finalRoadGroups,
    terminalPrime: terminalPrime?.segmentNumber === input.segments.at(-1)?.segmentNumber
      ? terminalPrime
      : undefined,
    commentary: finalCommentary,
  });
  const finalEffortGapSecondsByRiderId = buildNonMassFinishEffortGaps({
    states,
    finishScores,
    groups: finalRoadGroups,
    segments: input.segments,
    profileType: input.profileType,
    finishMode: roadFinishMode,
  });
  applyContestedRoadFinishExecution({
    scores: finishScores,
    leadingGroup: finalRoadGroups[0],
    finishMode: roadFinishMode,
    profileScores: input.automaticFavoriteScores,
    seed: `${input.id}:${input.seed}:road-finish-execution`,
  });
  const fixedRoadGroupFinishTimes = buildPreservedRoadGroupFinishTimes({
    groups: finalRoadGroups,
    elapsedTimeByRiderId: new Map(
      [...states.values()]
        .filter((state) => state.group !== "abandoned")
        .map((state) => [state.rider.id, state.elapsedTimeSeconds]),
    ),
    preserveAllGroups: preserveFinalRoadGroups,
  });
  const preservedDroppedRiderIds = new Set(
    finalRoadGroups
      .filter((group) => group.type === "dropped")
      .flatMap((group) => group.riderIds),
  );
  const rawResults = applyChronologicalRoadFinishEffort({
    groups: finalRoadGroups,
    effortGapSecondsByRiderId: new Map(
      [...finalEffortGapSecondsByRiderId].filter(
        ([riderId]) => !preservedDroppedRiderIds.has(riderId),
      ),
    ),
    results: [...states.values()]
      .filter((state) => state.group !== "abandoned")
      .map((state) => ({
        riderId: state.rider.id,
        score: finishScores.get(state.rider.id) ?? 0,
        elapsedTimeSeconds: getRoadFinishTime(
          state,
          states,
          massSprintFinish,
          fixedRoadGroupFinishTimes.get(state.rider.id),
        ),
        energyAfter: round(state.energy, 1),
      })),
  });
  const winnerTime = rawResults[0]?.elapsedTimeSeconds ?? 0;
  const results: StageSimulationResult["results"] = rawResults.map(
    (result, index) => ({
      riderId: result.riderId,
      rank: index + 1,
      status: "finished" as const,
      // Compare real crossings before rounding the official group clocks.
      elapsedTimeSeconds: result.elapsedTimeSeconds,
      gapToWinnerSeconds: Math.max(
        0,
        Math.round(result.elapsedTimeSeconds - winnerTime),
      ),
      energyAfter: result.energyAfter,
      ...getTourWearResultFields(states.get(result.riderId)!),
      injury:
        injuries.find((injury) => injury.riderId === result.riderId) ?? null,
      abandonment: null,
    }),
  );

  for (const abandonment of abandonments) {
    const state = states.get(abandonment.riderId)!;
    results.push({
      riderId: abandonment.riderId,
      rank: null,
      status: "did_not_finish",
      elapsedTimeSeconds: Math.round(state.elapsedTimeSeconds),
      gapToWinnerSeconds: 0,
      energyAfter: round(state.energy, 1),
      ...getTourWearResultFields(state),
      injury:
        injuries.find((injury) => injury.riderId === abandonment.riderId) ??
        null,
      abandonment,
    });
  }

  const finishGroups = normalizeRoadFinishGroupTimes({
    results,
    sameTimeMaximumGapSeconds: massSprintFinish
      ? SAME_TIME_MAX_GAP_SECONDS
      : SELECTIVE_FINISH_SAME_TIME_MAX_GAP_SECONDS,
  });

  awardFinishClassificationPoints({
    results,
    segments: input.segments,
    mountainPoints,
    sprintPoints,
  });

  updateFinalRoadGroups({
    timeline,
    finishGroups,
  });

  const finalOfficialSnapshot = timeline.at(-1);
  if (finalOfficialSnapshot && visualTimeline.length > 0) {
    const finalFrontDynamics = visualTimeline.at(-1)?.frontDynamics;
    visualTimeline[visualTimeline.length - 1] = toRaceVisualFrame(
      finalOfficialSnapshot,
      timeline.length - 1,
      finalFrontDynamics,
    );
  }

  if (finalCommentary.length === 0) {
    finalCommentary.push(
      breakawayWasCaught
        ? "Le regroupement conduit le peloton vers l’explication finale."
        : "Les meilleurs coureurs se départagent dans le dernier kilomètre.",
    );
  }

  const winnerState = states.get(results[0]?.riderId ?? "");
  if (
    (winnerState?.group === "breakaway" ||
      winnerState?.group === "breakaway_2") &&
    breakawayGapSeconds > 0
  ) {
    finalCommentary.push(
      `L’échappée résiste jusqu’à la ligne avec ${formatGap(breakawayGapSeconds)} d’avance : le peloton a trop attendu.`,
    );
  }

  return {
    stageId: input.id,
    seed: String(input.seed),
    resolvedRiders: input.riders,
    roadFinishMode,
    timeline,
    visualTimeline,
    results,
    primes,
    mountainPoints,
    sprintPoints,
    tacticalReports: tacticalResolution.reports,
    teamWork: teamWorkRecorder.periods,
    ...(personalityEvents.size > 0 ? { personalityEvents: [...personalityEvents.values()] } : {}),
  };
}

export function normalizeTeamTimeTrialRelayShares(
  riderIds: string[],
  plans: Record<string, TimeTrialRiderPlan> = {},
) {
  if (riderIds.length === 0) return {};

  const configuredShares = riderIds.map((riderId) =>
    Math.max(0, plans[riderId]?.relaySharePct ?? 0),
  );
  const configuredTotal = configuredShares.reduce(
    (total, share) => total + share,
    0,
  );

  if (configuredTotal <= 0) {
    const equalShare = 1 / riderIds.length;
    return Object.fromEntries(riderIds.map((riderId) => [riderId, equalShare]));
  }

  return Object.fromEntries(
    riderIds.map((riderId, index) => [
      riderId,
      configuredShares[index] / configuredTotal,
    ]),
  );
}

function getTimeTrialPlan(input: StageSimulationInput, riderId: string) {
  return input.timeTrialPlans?.[riderId] ?? DEFAULT_TIME_TRIAL_RIDER_PLAN;
}

function applyTimeTrialEnergyCost(
  energyBefore: number,
  baselineEnergyAfter: number,
  multiplier: number,
) {
  return clamp(
    energyBefore - Math.max(0, energyBefore - baselineEnergyAfter) * multiplier,
    0,
    100,
  );
}

function simulateIndividualTimeTrial(
  input: StageSimulationInput,
): StageSimulationResult {
  const tourWearEnabled = input.isStageRace && input.tourWearEnabled === true;
  const random = createSeededRandom(`${input.id}:${input.seed}:itt`);
  const states = new Map<string, RiderState>(
    input.riders.map((rider) => [
      rider.id,
      {
        rider,
        energy: clamp(rider.form, 5, 100),
        tourWear: createStageWear(input, rider),
        raceDayExecutionBonus: getRiderTimeTrialMoraleExecutionBias(
          rider.morale ?? DEFAULT_RIDER_MORALE,
        ),
        cobblesSectorExecutionBonus: 0,
        decisiveAttackBonus: 0,
        injuryPerformancePenalty: 0,
        finalSprintCrashFinishPenalty: 0,
        elapsedTimeSeconds: 0,
        group: "peloton",
        groupSinceSegment: 0,
        lostTimeSeconds: 0,
      },
    ]),
  );
  const timeline: RaceTimelineSnapshot[] = [];
  const abandonments: RaceAbandonment[] = [];
  let completedDistanceKm = 0;
  const totalDistanceKm = input.segments.reduce(
    (total, segment) => total + segment.distanceKm,
    0,
  );

  input.segments.forEach((segment, segmentIndex) => {
    if (tourWearEnabled && abandonments.length === states.size) return;
    for (const state of states.values()) {
      if (state.group === "abandoned") continue;
      const rating = getTimeTrialSegmentRating(
        state.rider,
        segment,
        input.stageType,
        getPistardTimeTrialBonus({
          hasPistard: hasSpecialAbility(state.rider, "pistard"),
          distanceKm: totalDistanceKm,
        }),
      );
      const baseSpeed = getBaseSpeed(segment);
      const effort =
        TIME_TRIAL_EFFORT_EFFECTS[
          getTimeTrialPlan(input, state.rider.id).effortMode
        ];
      const fatiguePenalty = Math.max(0, 28 - state.energy) * 0.0045 +
        getStateWearPenalty(state) * 0.0041;
      const speed = Math.max(
        8,
        baseSpeed *
          (0.82 + rating * 0.0041 - fatiguePenalty + (random() - 0.5) * 0.014) *
          effort.paceMultiplier,
      );
      state.elapsedTimeSeconds += (segment.distanceKm / speed) * 3_600;
      const energyBefore = state.energy;
      const baselineEnergyAfter = updateRiderEnergy({
        state,
        segment,
        segmentIndex,
        segmentCount: input.segments.length,
        groupSize: 1,
        chasePressure: 1,
        bottleCarrierEnergyCostMultiplier: 1,
        timeTrial: true,
      });
      state.energy = applyTimeTrialEnergyCost(
        energyBefore,
        baselineEnergyAfter,
        effort.energyCostMultiplier,
      );
      if (state.tourWear) {
        const abandonment = advanceTourWear(
          state, segment, energyBefore, effort.energyCostMultiplier - 1, 0, true,
        );
        if (abandonment) abandonments.push(abandonment);
      }
    }

    completedDistanceKm += segment.distanceKm;
    const ordered = [...states.values()]
      .filter((state) => state.group !== "abandoned")
      .sort((first, second) => first.elapsedTimeSeconds - second.elapsedTimeSeconds);
    const leader = ordered[0];
    const leaderTime = leader?.elapsedTimeSeconds ?? 0;
    timeline.push({
      segmentNumber: segment.segmentNumber,
      completedDistanceKm: round(completedDistanceKm, 1),
      riderEnergies: snapshotRiderEnergies(states),
      ...(tourWearEnabled ? { riderTourWear: snapshotRiderTourWear(states) } : {}),
      groups: ordered.map((state, index) => ({
        id: `chrono-${state.rider.id}`,
        label:
          index === 0 ? "Meilleur temps provisoire" : `Chrono n°${index + 1}`,
        type: "time_trial",
        riderIds: [state.rider.id],
        gapToLeaderSeconds: Math.max(
          0,
          Math.round(state.elapsedTimeSeconds - leaderTime),
        ),
        elapsedTimeSeconds: round(state.elapsedTimeSeconds, 3),
        averageEnergy: round(state.energy, 1),
      })),
      incidents: [],
      abandonments: [...abandonments],
      commentary: [
        ...(leader
          ? [`${leader.rider.name} possède le meilleur temps au pointage des ${formatDistance(completedDistanceKm)} km.`]
          : []),
        ...getCrowdSurgeCommentary(
          tourWearEnabled ? ordered.map((state) => state.rider) : input.riders,
          segment,
        ),
      ],
    });
  });

  return buildTimedResult(input, states, timeline);
}

function simulateTeamTimeTrial(
  input: StageSimulationInput,
): StageSimulationResult {
  const tourWearEnabled = input.isStageRace && input.tourWearEnabled === true;
  const random = createSeededRandom(`${input.id}:${input.seed}:ttt`);
  const teams = groupBy(input.riders, (rider) => rider.teamId);
  const teamGroupTimes = new Map<string, number>();
  const activeRiderIdsByTeam = new Map(
    [...teams].map(([teamId, riders]) => [
      teamId,
      new Set(riders.map((rider) => rider.id)),
    ]),
  );
  const startingRiderCountByTeam = new Map(
    [...teams].map(([teamId, riders]) => [teamId, riders.length]),
  );
  const strainedSegmentCountByRiderId = new Map<string, number>();
  const states = new Map<string, RiderState>(
    input.riders.map((rider) => [
      rider.id,
      {
        rider,
        energy: clamp(rider.form, 5, 100),
        tourWear: createStageWear(input, rider),
        raceDayExecutionBonus: getRiderTimeTrialMoraleExecutionBias(
          rider.morale ?? DEFAULT_RIDER_MORALE,
        ),
        cobblesSectorExecutionBonus: 0,
        decisiveAttackBonus: 0,
        injuryPerformancePenalty: 0,
        finalSprintCrashFinishPenalty: 0,
        elapsedTimeSeconds: 0,
        group: "peloton",
        groupSinceSegment: 0,
        lostTimeSeconds: 0,
      },
    ]),
  );
  const timeline: RaceTimelineSnapshot[] = [];
  const abandonments: RaceAbandonment[] = [];
  const metronomeEvents = new Map<string, RacePersonalityEvent>();
  let completedDistanceKm = 0;
  const totalDistanceKm = input.segments.reduce(
    (total, segment) => total + segment.distanceKm,
    0,
  );

  input.segments.forEach((segment, segmentIndex) => {
    if (tourWearEnabled && abandonments.length === states.size) return;
    const droppedThisSegment: RiderState[] = [];
    const shelteredThisSegment: RiderState[] = [];
    const waitedForThisSegment: RiderState[] = [];

    for (const [teamId, riders] of teams) {
      const activeRiderIds = activeRiderIdsByTeam.get(teamId)!;
      const activeRiders = riders.filter((rider) =>
        activeRiderIds.has(rider.id),
      );
      const alreadyDroppedRiders = riders.filter(
        (rider) => !activeRiderIds.has(rider.id),
      );

      for (const rider of alreadyDroppedRiders) {
        const state = states.get(rider.id)!;
        if (state.group === "abandoned") continue;
        const effort =
          TIME_TRIAL_EFFORT_EFFECTS[
            getTimeTrialPlan(input, rider.id).effortMode
          ];
        const rating = getTimeTrialSegmentRating(
          rider,
          segment,
          "team_time_trial",
          getPistardTimeTrialBonus({
            hasPistard: hasSpecialAbility(rider, "pistard"),
            distanceKm: totalDistanceKm,
          }),
        );
        const fatiguePenalty = Math.max(0, 28 - state.energy) * 0.0045 +
          getStateWearPenalty(state) * 0.0041;
        const soloSpeed = Math.max(
          8,
          getBaseSpeed(segment) *
            (0.82 +
              rating * 0.0041 -
              fatiguePenalty +
              (random() - 0.5) * 0.012) *
            effort.paceMultiplier,
        );
        state.elapsedTimeSeconds += (segment.distanceKm / soloSpeed) * 3_600;
        const energyBefore = state.energy;
        const baselineEnergyAfter = updateRiderEnergy({
          state,
          segment,
          segmentIndex,
          segmentCount: input.segments.length,
          groupSize: 1,
          chasePressure: 1,
          bottleCarrierEnergyCostMultiplier: 1,
          timeTrial: true,
        });
        state.energy = applyTimeTrialEnergyCost(
          energyBefore,
          baselineEnergyAfter,
          effort.energyCostMultiplier,
        );
        if (state.tourWear) {
          const abandonment = advanceTourWear(
            state, segment, energyBefore, effort.energyCostMultiplier - 1, 0, true,
          );
          if (abandonment) abandonments.push(abandonment);
        }
      }

      if (activeRiders.length === 0) continue;
      const plannedRelayShares = normalizeTeamTimeTrialRelayShares(
        activeRiders.map((rider) => rider.id),
        input.timeTrialPlans,
      );
      const equalRelayShare = 1 / Math.max(1, activeRiders.length);
      const timeTrialRatingByRiderId = new Map(
        activeRiders.map((rider) => [
          rider.id,
          getTimeTrialSegmentRating(
            rider,
            segment,
            "team_time_trial",
            getPistardTimeTrialBonus({
              hasPistard: hasSpecialAbility(rider, "pistard"),
              distanceKm: totalDistanceKm,
            }),
          ) - getStateWearPenalty(states.get(rider.id)!),
        ]),
      );
      const averageTeamTimeTrialRating = average([
        ...timeTrialRatingByRiderId.values(),
      ]);
      const sustainableRatingByRiderId = new Map(
        activeRiders.map((rider) => {
          const riderRating = timeTrialRatingByRiderId.get(rider.id) ?? 0;
          return [
            rider.id,
            riderRating * 0.72 +
              rider.ratings.endurance * 0.16 +
              rider.ratings.resistance * 0.12,
          ];
        }),
      );
      const followCapacityByRiderId = new Map(
        activeRiders.map((rider) => {
          const state = states.get(rider.id)!;
          const energyBuffer = clamp((state.energy - 25) * 0.15, 0, 10);
          return [
            rider.id,
            (sustainableRatingByRiderId.get(rider.id) ?? 0) + energyBuffer,
          ];
        }),
      );
      const getPlannedTeamRating = () =>
        activeRiders.reduce((total, rider) => {
          const effort =
            TIME_TRIAL_EFFORT_EFFECTS[
              getTimeTrialPlan(input, rider.id).effortMode
            ];
          return (
            total +
            (timeTrialRatingByRiderId.get(rider.id) ?? 0) *
              effort.paceMultiplier *
              plannedRelayShares[rider.id]
          );
        }, 0);
      const plannedTeamRating = getPlannedTeamRating();
      const shelteredRiderIds = new Set(
        activeRiders
          .filter((rider) => {
            const state = states.get(rider.id)!;
            const followCapacity = followCapacityByRiderId.get(rider.id) ?? 0;
            const isProtected = isTeamTimeTrialProtectedRider(rider);
            const hasLightRelayPlan =
              plannedRelayShares[rider.id] <= equalRelayShare * 0.75;
            return (
              state.energy < 28 ||
              (followCapacity < plannedTeamRating - 4 &&
                (isProtected || hasLightRelayPlan))
            );
          })
          .map((rider) => rider.id),
      );
      const relayShares = normalizeRelaySharesAfterSheltering({
        riders: activeRiders,
        plannedRelayShares,
        shelteredRiderIds,
      });
      shelteredThisSegment.push(
        ...activeRiders
          .filter((rider) => shelteredRiderIds.has(rider.id))
          .map((rider) => states.get(rider.id)!),
      );
      const rawTeamRating = activeRiders.reduce((total, rider) => {
        const effort =
          TIME_TRIAL_EFFORT_EFFECTS[
            getTimeTrialPlan(input, rider.id).effortMode
          ];
        return (
          total +
          (timeTrialRatingByRiderId.get(rider.id) ?? 0) *
            effort.paceMultiplier *
            relayShares[rider.id]
        );
      }, 0);
      const slowestFollowCapacity = Math.min(
        ...activeRiders.map(
          (rider) => (followCapacityByRiderId.get(rider.id) ?? 0) + 4,
        ),
      );
      const teamRating = Math.min(rawTeamRating, slowestFollowCapacity);
      if (teamRating < rawTeamRating - 0.5) {
        const limitingRider = [...activeRiders].sort(
          (first, second) =>
            (followCapacityByRiderId.get(first.id) ?? 0) -
            (followCapacityByRiderId.get(second.id) ?? 0),
        )[0];
        if (limitingRider) {
          waitedForThisSegment.push(states.get(limitingRider.id)!);
        }
      }
      const startingRiderCount = startingRiderCountByTeam.get(teamId) ?? 1;
      const cohesionMultiplier = getTeamTimeTrialCohesionMultiplier({
        activeRiderCount: activeRiders.length,
        startingRiderCount,
      });
      const speed = Math.max(
        8,
        getBaseSpeed(segment) *
          (0.87 +
            teamRating * 0.0038 +
            Math.log2(activeRiders.length + 1) * 0.012 +
            (random() - 0.5) * 0.01) *
          cohesionMultiplier,
      );
      const segmentSeconds = (segment.distanceKm / speed) * 3_600;
      const groupTime = (teamGroupTimes.get(teamId) ?? 0) + segmentSeconds;
      teamGroupTimes.set(teamId, groupTime);

      const dropScores: Array<{ state: RiderState; score: number }> = [];
      for (const rider of activeRiders) {
        const state = states.get(rider.id)!;
        const plan = getTimeTrialPlan(input, rider.id);
        const effort = TIME_TRIAL_EFFORT_EFFECTS[plan.effortMode];
        const normalizedRelayShare = relayShares[rider.id];
        const windTunnel = rider.windTunnelSpecialization;
        const hasAboveAverageTimeTrialRating =
          (timeTrialRatingByRiderId.get(rider.id) ?? 0) >=
          averageTeamTimeTrialRating;
        const windTunnelRelayAllowance =
          windTunnel?.code === "team_aero" && hasAboveAverageTimeTrialRating
            ? getSpecializationScaledPercentage(windTunnel, 4)
            : 0;
        const federalRelayAllowance = hasAboveAverageTimeTrialRating
          ? (rider.federalTechnicalLaboratoryRelayAllowancePercentage ?? 0)
          : 0;
        const freeRelayAllowance =
          1 + (windTunnelRelayAllowance + federalRelayAllowance) / 100;
        const energyChargedRelayShare =
          normalizedRelayShare > equalRelayShare
            ? normalizedRelayShare / freeRelayAllowance
            : normalizedRelayShare;
        const relayLoadMultiplier = clamp(
          0.55 + (energyChargedRelayShare / equalRelayShare) * 0.45,
          0.45,
          2.2,
        );
        state.elapsedTimeSeconds = groupTime;
        const energyBefore = state.energy;
        const baselineEnergyAfter = updateRiderEnergy({
          state,
          segment,
          segmentIndex,
          segmentCount: input.segments.length,
          groupSize: activeRiders.length,
          chasePressure: 0.82,
          bottleCarrierEnergyCostMultiplier: getBottleCarrierSupportEnergyCostMultiplier(rider, activeRiders),
          timeTrial: true,
        });
        const smoothsRelay = rider.personalityKey === "metronome" &&
          normalizedRelayShare > 0 &&
          !shelteredRiderIds.has(rider.id) &&
          activeRiders.length > 1;
        const relaySaving = smoothsRelay
          ? Math.max(0, relayLoadMultiplier - 0.55) * METRONOME_RELAY_COST_REDUCTION
          : 0;
        state.energy = applyTimeTrialEnergyCost(
          energyBefore,
          baselineEnergyAfter,
          effort.energyCostMultiplier * (relayLoadMultiplier - relaySaving),
        );
        if (state.tourWear) {
          const abandonment = advanceTourWear(
            state,
            segment,
            energyBefore,
            effort.energyCostMultiplier - 1 + (relayLoadMultiplier - 1) * 0.3,
            isTeamTimeTrialProtectedRider(rider) && activeRiders.length > 1
              ? Math.max(0, 1 - normalizedRelayShare / equalRelayShare) * 0.25
              : 0,
            true,
          );
          if (abandonment) {
            abandonments.push(abandonment);
            activeRiderIds.delete(rider.id);
            continue;
          }
        }
        if (relaySaving > 0 && state.energy > 0 && energyBefore > baselineEnergyAfter && !metronomeEvents.has(rider.id)) {
          metronomeEvents.set(rider.id, { kind: "steady_relay", riderId: rider.id, distanceKm: completedDistanceKm });
        }

        const sustainableRating =
          sustainableRatingByRiderId.get(rider.id) ?? 0;
        const postEffortEnergyBuffer = clamp((state.energy - 25) * 0.15, 0, 10);
        const followDeficit =
          rawTeamRating - sustainableRating - postEffortEnergyBuffer;
        const previousStrainedSegments =
          strainedSegmentCountByRiderId.get(rider.id) ?? 0;
        const strainedSegments =
          followDeficit > 6 && state.energy <= 42
            ? previousStrainedSegments + 1
            : Math.max(0, previousStrainedSegments - 1);
        strainedSegmentCountByRiderId.set(rider.id, strainedSegments);
        const fatiguePressure = Math.max(0, 32 - state.energy) * 0.32;
        const relayPressure =
          Math.max(0, normalizedRelayShare / equalRelayShare - 1) *
          Math.max(0, 38 - state.energy) *
          0.16;
        dropScores.push({
          state,
          score: followDeficit + fatiguePressure + relayPressure,
        });
      }

      if (segmentIndex < input.segments.length - 1 && activeRiderIds.size > 1) {
        const minimumCoreSize = getTeamTimeTrialCoreSize(startingRiderCount);
        const availableDropSlots = Math.max(
          0,
          activeRiderIds.size - minimumCoreSize,
        );
        const candidates = dropScores
          .filter(
            ({ state, score }) =>
              !isTeamTimeTrialProtectedRider(state.rider) &&
              (strainedSegmentCountByRiderId.get(state.rider.id) ?? 0) >= 2 &&
              state.energy <= 42 &&
              score > 8 + random() * 2,
          )
          .sort(
            (first, second) =>
              second.score - first.score ||
              first.state.energy - second.state.energy,
          )
          .slice(0, Math.min(1, availableDropSlots));

        for (const { state, score } of candidates) {
          activeRiderIds.delete(state.rider.id);
          state.group = "dropped";
          state.groupSinceSegment = segmentIndex;
          const immediateLossSeconds = 4 + Math.max(0, score) * 1.4;
          state.lostTimeSeconds += immediateLossSeconds;
          state.elapsedTimeSeconds += immediateLossSeconds;
          droppedThisSegment.push(state);
        }
      }
    }

    completedDistanceKm += segment.distanceKm;
    const groups = [...teams].flatMap(([teamId, riders]) => {
      const activeIds = activeRiderIdsByTeam.get(teamId)!;
      const activeStates = riders
        .filter((rider) => activeIds.has(rider.id))
        .map((rider) => states.get(rider.id)!);
      const droppedStates = riders
        .filter((rider) => !activeIds.has(rider.id))
        .map((rider) => states.get(rider.id)!)
        .filter((state) => state.group !== "abandoned");
      const activeGroup =
        activeStates.length > 0
          ? [
              {
                id: `team-chrono-${teamId}`,
                label: riders[0].teamName,
                type: "time_trial" as const,
                riderIds: activeStates.map((state) => state.rider.id),
                elapsedTimeSeconds: teamGroupTimes.get(teamId)!,
                averageEnergy: average(
                  activeStates.map((state) => state.energy),
                ),
              },
            ]
          : [];
      return [
        ...activeGroup,
        ...droppedStates.map((state) => ({
          id: `chrono-dropped-${state.rider.id}`,
          label: `${state.rider.name} · lâché`,
          type: "dropped" as const,
          riderIds: [state.rider.id],
          elapsedTimeSeconds: state.elapsedTimeSeconds,
          averageEnergy: state.energy,
        })),
      ];
    });
    const orderedGroups = groups.sort(
      (first, second) =>
        first.elapsedTimeSeconds - second.elapsedTimeSeconds ||
        first.id.localeCompare(second.id),
    );
    const leader = orderedGroups[0];
    const leaderTime = leader?.elapsedTimeSeconds ?? 0;
    timeline.push({
      segmentNumber: segment.segmentNumber,
      completedDistanceKm: round(completedDistanceKm, 1),
      riderEnergies: snapshotRiderEnergies(states),
      ...(tourWearEnabled ? { riderTourWear: snapshotRiderTourWear(states) } : {}),
      groups: orderedGroups.map((group, index) => ({
        ...group,
        label: index === 0 ? `${group.label} · meilleur temps` : group.label,
        gapToLeaderSeconds: Math.max(
          0,
          Math.round(group.elapsedTimeSeconds - leaderTime),
        ),
        elapsedTimeSeconds: round(group.elapsedTimeSeconds, 3),
        averageEnergy: round(group.averageEnergy, 1),
      })),
      incidents: [],
      abandonments: [...abandonments],
      commentary: [
        ...(leader ? [`${leader.label} signe le meilleur temps intermédiaire.`] : []),
        ...getCrowdSurgeCommentary(
          tourWearEnabled ? input.riders.filter((rider) => states.get(rider.id)?.group !== "abandoned") : input.riders,
          segment,
        ),
        ...shelteredThisSegment
          .filter(
            (state, index, entries) =>
              entries.findIndex(
                (candidate) => candidate.rider.id === state.rider.id,
              ) === index,
          )
          .slice(0, 2)
          .map(
            (state) =>
              `${state.rider.name} ne prend plus de relais et reste abrité dans le collectif.`,
          ),
        ...waitedForThisSegment
          .filter(
            (state, index, entries) =>
              entries.findIndex(
                (candidate) => candidate.rider.id === state.rider.id,
              ) === index,
          )
          .slice(0, 2)
          .map((state) =>
            `${state.rider.teamName} adapte son rythme pour conserver ${state.rider.name} dans son noyau.`,
          ),
        ...droppedThisSegment
          .slice(0, 3)
          .map(
            (state) =>
              `${state.rider.name} ne peut plus suivre le rythme de ses coéquipiers et poursuit seul.`,
          ),
      ],
    });
  });

  const result = buildTimedResult(input, states, timeline);
  return metronomeEvents.size
    ? { ...result, personalityEvents: [...metronomeEvents.values()] }
    : result;
}

function isTeamTimeTrialProtectedRider(rider: RiderSimulationInput) {
  return (
    rider.generalClassificationProtected === true ||
    isRaceLeaderRole(rider.role) ||
    isRaceProtectedRiderRole(rider.role)
  );
}

function normalizeRelaySharesAfterSheltering({
  riders,
  plannedRelayShares,
  shelteredRiderIds,
}: {
  riders: readonly RiderSimulationInput[];
  plannedRelayShares: Record<string, number>;
  shelteredRiderIds: ReadonlySet<string>;
}) {
  const contributingRiders = riders.filter(
    (rider) => !shelteredRiderIds.has(rider.id),
  );
  if (contributingRiders.length === 0) return plannedRelayShares;

  const contributingTotal = contributingRiders.reduce(
    (total, rider) => total + plannedRelayShares[rider.id],
    0,
  );
  if (contributingTotal <= 0) return plannedRelayShares;

  return Object.fromEntries(
    riders.map((rider) => [
      rider.id,
      shelteredRiderIds.has(rider.id)
        ? 0
        : plannedRelayShares[rider.id] / contributingTotal,
    ]),
  );
}

function snapshotRiderEnergies(states: ReadonlyMap<string, RiderState>) {
  return Array.from(states.values(), (state) => Math.round(state.energy));
}

function snapshotRiderTourWear(states: ReadonlyMap<string, RiderState>) {
  return Array.from(states.values(), (state) => Math.floor(state.tourWear?.value ?? 0));
}

function createStageWear(input: StageSimulationInput, rider: RiderSimulationInput) {
  if (!input.isStageRace || !input.tourWearEnabled || !rider.tourWear) return undefined;
  return { ...rider.tourWear, version: input.tourWearVersion ?? CURRENT_TOUR_WEAR_VERSION, surgeEnergy: 0 };
}

function getStateWearPenalty(state: RiderState) {
  const wear = state.tourWear;
  return wear?.version === 2 ? getTourWearPerformancePenalty(wear.value) : 0;
}

function getTourWearResultFields(state: RiderState): { tourWear?: TourWear } {
  const wear = state.tourWear;
  // Keep the published value below the limit until the rider actually reaches it.
  return wear ? { tourWear: { value: Math.floor(wear.value * 100) / 100, limit: wear.limit } } : {};
}

function getStateTourWearAttackMultiplier(state: RiderState) {
  return state.tourWear
    ? getTourWearAttackMultiplier(state.tourWear.value, state.rider.form, state.tourWear.version)
    : 1;
}

// Keep tactical bursts separate from riding at pace. An incident, a low
// starting form or a later descent must not count as effort or erase it.
function spendRoadEffort(state: RiderState, cost: number) {
  const remaining = Math.max(0, state.energy - cost);
  if (state.tourWear?.version === 2) state.tourWear.surgeEnergy += state.energy - remaining;
  state.energy = remaining;
}

function advanceTourWear(
  state: RiderState,
  segment: RaceStageSegment,
  energyBefore: number,
  effort: number,
  shelter: number,
  timeTrial = false,
) {
  const wear = state.tourWear;
  if (!wear) return undefined;
  const load = getTourWearIncrement({
    distanceKm: segment.distanceKm,
    terrain: segment.terrain,
    averageGradientPct: segment.averageGradientPct,
    cobbles: segment.surface === "cobbles",
    effort,
    shelter,
    timeTrial,
    // Charge actual riding after shelter and savings. Exclude the extra
    // energy cost of existing wear to avoid a runaway drain over a long tour.
    energySpent: wear.version === 2
      ? Math.max(0, energyBefore - state.energy) / getTourWearEnergyMultiplier(wear.value)
      : undefined,
    breakawayRating: state.rider.ratings.breakaway,
    inBreakaway: state.group === "breakaway" || state.group === "breakaway_2" || state.group === "chase",
  });
  return applyTourWearLoad(state, segment, load);
}

function applyTourWearLoad(state: RiderState, segment: RaceStageSegment, load: number) {
  const wear = state.tourWear!;
  wear.value = Math.min(wear.limit, wear.value + load + wear.surgeEnergy * TOUR_WEAR_PER_ENERGY_POINT);
  wear.surgeEnergy = 0;
  if (wear.value < wear.limit) return undefined;
  state.group = "abandoned";
  state.tourWearAbandonment = {
    riderId: state.rider.id,
    segmentNumber: segment.segmentNumber,
    reason: "tour_wear",
  };
  return state.tourWearAbandonment;
}

function buildTimedResult(
  input: StageSimulationInput,
  states: Map<string, RiderState>,
  timeline: RaceTimelineSnapshot[],
): StageSimulationResult {
  const ordered = [...states.values()]
    .filter((state) => state.group !== "abandoned")
    .sort((first, second) => first.elapsedTimeSeconds - second.elapsedTimeSeconds);
  const winnerTime = ordered[0]?.elapsedTimeSeconds ?? 0;
  const results: StageSimulationResult["results"] = ordered.map((state, index) => ({
    riderId: state.rider.id,
    rank: index + 1,
    status: "finished",
    elapsedTimeSeconds: Math.round(state.elapsedTimeSeconds),
    gapToWinnerSeconds: Math.max(
      0,
      Math.round(state.elapsedTimeSeconds - winnerTime),
    ),
    energyAfter: round(state.energy, 1),
    ...getTourWearResultFields(state),
    injury: null,
    abandonment: null,
  }));
  for (const state of states.values()) {
    if (!state.tourWearAbandonment) continue;
    results.push({
      riderId: state.rider.id,
      rank: null,
      status: "did_not_finish",
      elapsedTimeSeconds: Math.round(state.elapsedTimeSeconds),
      gapToWinnerSeconds: 0,
      energyAfter: round(state.energy, 1),
      ...getTourWearResultFields(state),
      injury: null,
      abandonment: state.tourWearAbandonment,
    });
  }

  return {
    stageId: input.id,
    seed: String(input.seed),
    resolvedRiders: input.riders,
    timeline,
    results,
    primes: [],
    mountainPoints: {},
    sprintPoints: {},
  };
}

export type StageAttackPlan = {
  initialAttackIds: Set<string>;
  eligibleUnplannedAttackIds: Set<string>;
  delayedAttackIds: Set<string>;
  delayedAttackAtKm: number;
  delayedAttackRequiresGroupedPeloton: boolean;
  strategyAttackOrders: Array<RaceAttackOrder & { teamId: string }>;
};

export function selectStageAttackPlan(
  riders: RiderSimulationInput[],
  segments: RaceStageSegment[],
  random: () => number,
  generalClassification?: StageSimulationInput["generalClassification"],
  teamStrategies: RaceTeamStrategy[] = [],
  raceCountryCode?: string | null,
  tourWearRandom?: () => number,
  tourWearVersion?: TourWearVersion,
): StageAttackPlan {
  const strategy = buildStageStrategyContext(riders, segments);
  const strategiesByTeamId = new Map(
    teamStrategies.map((teamStrategy) => [teamStrategy.teamId, teamStrategy]),
  );
  const generalClassificationProtectedRiderIds =
    getGeneralClassificationProtectedRiderIds(generalClassification, riders);
  const riderById = new Map(riders.map((rider) => [rider.id, rider]));
  const availableSegmentNumbers = new Set(
    segments.map((segment) => segment.segmentNumber),
  );
  const strategyAttackOrders = teamStrategies.flatMap((teamStrategy) =>
    teamStrategy.attackOrders
      .filter(
        (order) =>
          riderById.get(order.riderId)?.teamId === teamStrategy.teamId &&
          availableSegmentNumbers.has(order.segmentNumber),
      )
      .map((order) => ({ ...order, teamId: teamStrategy.teamId })),
  );
  const plannedAttackerIds = new Set(strategyAttackOrders.map((order) => order.riderId));
  const fieldAverage = average(
    riders.map((rider) => getStageSuitability(rider, segments)),
  );
  const rankedEligibleCandidates = riders
    .map((rider) => {
      const duty = getRiderRaceDuty(strategiesByTeamId.get(rider.teamId), rider.id)
        ?? rider.raceDuty;
      return duty ? { ...rider, raceDuty: duty } : rider;
    })
    .filter((rider) => {
      const teamStrategy = strategiesByTeamId.get(rider.teamId);
      return (
        !generalClassificationProtectedRiderIds.has(rider.id) &&
        !isRaceProtectionRole(rider.role) &&
        (!rider.raceDuty || rider.raceDuty === "breakaway_candidate") &&
        (rider.role !== "leadout" || rider.raceDuty === "breakaway_candidate") &&
        (!strategy.protectedRiderIds.has(rider.id) ||
          rider.raceDuty === "breakaway_candidate") &&
        (teamStrategy?.breakawayPolicy !== "avoid" ||
          rider.raceDuty === "breakaway_candidate") &&
        !plannedAttackerIds.has(rider.id)
      );
    })
    .map((rider) => {
      const favoriteTier =
        strategy.favoriteTierByTeamId.get(rider.teamId) ?? "none";
      const teamStrategy = strategiesByTeamId.get(rider.teamId);
      const tacticalBonus =
        (rider.raceDuty === "breakaway_candidate" ? 36 : 0) +
        (teamStrategy?.breakawayPolicy === "target" ? 8 : 0) +
        (teamStrategy?.objective === "breakaway" ? 8 : 0) +
        (teamStrategy?.collectivePosture === "aggressive" ? 4 : 0);
      const spontaneousPersonalityBonus = rider.raceDuty !== "breakaway_candidate" &&
        teamStrategy?.breakawayPolicy !== "target" && teamStrategy?.objective !== "breakaway"
        ? rider.personalityKey === "franc_tireur" ? 4 : rider.personalityKey === "opportuniste" ? -4 : 0
        : 0;
      const roleBonus =
        rider.role === "free_agent"
          ? 14
          : rider.role === "mountain_classification"
            ? 9
            : 0;
      const abilityBonus = hasSpecialAbility(rider, "panache") ? 10 : 0;
      const favoriteTeamPenalty =
        favoriteTier === "major" ? 21 : favoriteTier === "medium" ? 11 : 0;
      const score =
        rider.ratings.breakaway * 0.5 +
        rider.ratings.acceleration * 0.19 +
        rider.ratings.endurance * 0.16 +
        rider.form * 0.15 +
        roleBonus +
        abilityBonus +
        tacticalBonus -
        favoriteTeamPenalty +
        spontaneousPersonalityBonus +
        random() * 15;
      return { rider, score, favoriteTier };
    })
    .sort((first, second) => second.score - first.score)
    .filter(({ rider }) => {
      if (!tourWearRandom || !rider.tourWear) return true;
      const willingness = getTourWearAttackMultiplier(rider.tourWear.value, rider.form, tourWearVersion);
      return willingness >= 1 || (willingness > 0 && tourWearRandom() < willingness);
    });
  const isSpontaneousDomestique = (rider: RiderSimulationInput) => {
    const teamStrategy = strategiesByTeamId.get(rider.teamId);
    return (rider.role === "domestique" || rider.role === "auto") &&
      rider.raceDuty !== "breakaway_candidate" &&
      teamStrategy?.breakawayPolicy !== "target" &&
      teamStrategy?.objective !== "breakaway";
  };
  // One opportunity per team for this stage, not one roll per helper or
  // per attack window. Designated attackers and free agents keep their remit.
  const initiativeByTeam = new Map<string, { riderId: string; chance: number }>();
  for (const { rider, favoriteTier } of rankedEligibleCandidates) {
    if (!isSpontaneousDomestique(rider)) continue;
    const teamStrategy = strategiesByTeamId.get(rider.teamId);
    const chance = getDomestiqueBreakawayInitiativeChance({
      breakawayRating: rider.ratings.breakaway,
      form: rider.form,
      favoriteRaceBonus: rider.favoriteRaceBonus,
      riderCountryCode: rider.countryCode,
      raceCountryCode,
      hasPanache: hasSpecialAbility(rider, "panache"),
      collectivePosture: teamStrategy?.collectivePosture,
      objective: teamStrategy?.objective,
      favoriteTier,
    });
    if (chance > (initiativeByTeam.get(rider.teamId)?.chance ?? -1)) {
      initiativeByTeam.set(rider.teamId, { riderId: rider.id, chance });
    }
  }
  const approvedDomestiqueIds = new Set<string>();
  for (const { riderId, chance } of initiativeByTeam.values()) {
    if (chance > 0 && random() < chance) approvedDomestiqueIds.add(riderId);
  }
  const rankedCandidates = rankedEligibleCandidates.filter(({ rider }) =>
    !isSpontaneousDomestique(rider) || approvedDomestiqueIds.has(rider.id),
  );
  // The named rider carries the team's breakaway instruction. Late reserves
  // still use the wider pool.
  const breakawayCandidates = rankedCandidates.filter(({ rider }) => {
    const teamStrategy = strategiesByTeamId.get(rider.teamId);
    return (
      teamStrategy?.breakawayPolicy !== "target" ||
      !teamStrategy.breakawayRiderId ||
      teamStrategy.breakawayRiderId === rider.id
    );
  });
  const eligibleUnplannedAttackIds = new Set(breakawayCandidates.map(({ rider }) => rider.id));
  const candidates = breakawayCandidates.filter(({ rider, score }) => {
    const stageStrength = getStageSuitability(rider, segments) - fieldAverage;
    return (
      rider.raceDuty === "breakaway_candidate" ||
      score > 61 + Math.max(0, stageStrength * 0.72)
    );
  });
  const maximum = getContextualBreakawayMaximum({
    riderCount: riders.length,
    teamCount: new Set(riders.map((rider) => rider.teamId)).size,
  });
  const initialAttackIds = new Set<string>();
  const morningTeamCounts = new Map<string, number>();

  for (const candidate of candidates.filter(
    ({ rider }) => rider.raceDuty === "breakaway_candidate",
  )) {
    if (initialAttackIds.size >= maximum) break;
    if (morningTeamCounts.has(candidate.rider.teamId)) continue;
    initialAttackIds.add(candidate.rider.id);
    morningTeamCounts.set(candidate.rider.teamId, 1);
  }

  for (const candidate of candidates) {
    if (initialAttackIds.size >= maximum) break;

    const existingTeamCount =
      morningTeamCounts.get(candidate.rider.teamId) ?? 0;
    const rareSecondRider =
      existingTeamCount === 1 &&
      candidate.favoriteTier === "none" &&
      initialAttackIds.size >= 5 &&
      random() < 0.06;
    if (existingTeamCount > 0 && !rareSecondRider) continue;

    const launchChance =
      candidate.favoriteTier === "major"
        ? 0.12
        : candidate.favoriteTier === "medium"
          ? 0.32
          : candidate.rider.role === "free_agent"
            ? 0.82
            : 0.68;
    if (random() > launchChance) continue;

    initialAttackIds.add(candidate.rider.id);
    morningTeamCounts.set(candidate.rider.teamId, existingTeamCount + 1);
  }

  if (initialAttackIds.size === 0 && candidates.length > 0) {
    const fallback = candidates.find(({ rider }) => !isSpontaneousDomestique(rider));
    if (fallback) {
      initialAttackIds.add(fallback.rider.id);
      morningTeamCounts.set(fallback.rider.teamId, 1);
    }
  }

  const totalDistanceKm = segments.reduce(
    (total, segment) => total + segment.distanceKm,
    0,
  );
  const lateAttackWindow = getLateAttackWindow(segments, random);
  const reserveCandidates = rankedCandidates
    .filter(({ rider, favoriteTier, score }) => {
      if (initialAttackIds.has(rider.id) || score < 60) return false;
      if (rider.form < 58 || rider.ratings.acceleration < 55) return false;
      if (favoriteTier === "major" && rider.role !== "free_agent") {
        return false;
      }
      return true;
    })
    .map(({ rider, favoriteTier }) => {
      const favoriteRank =
        strategy.favoriteRankByRiderId.get(rider.id) ??
        Number.POSITIVE_INFINITY;
      const outsiderBonus =
        favoriteRank > strategy.majorFavoriteCount &&
        favoriteRank <= strategy.outsiderFavoriteCount &&
        rider.form >= 70
          ? 10
          : 0;
      return {
        rider,
        reserveScore:
          rider.ratings.endurance * 0.31 +
          rider.ratings.breakaway * 0.29 +
          rider.ratings.acceleration * 0.24 +
          rider.form * 0.16 +
          (rider.role === "free_agent" ? 7 : 0) +
          (hasSpecialAbility(rider, "panache") ? 6 : 0) +
          outsiderBonus -
          (favoriteTier === "major" ? 18 : favoriteTier === "medium" ? 7 : 0) +
          random() * 6,
      };
    })
    .filter(({ reserveScore }) => reserveScore >= 64)
    .sort((first, second) => second.reserveScore - first.reserveScore);
  const canPlanLateAttack =
    totalDistanceKm >= 70 && reserveCandidates.length > 0 && random() < 0.68;
  const delayedAttackCount = canPlanLateAttack
    ? Math.min(
        3,
        reserveCandidates.length,
        Math.max(1, Math.ceil(riders.length / 28)),
      )
    : 0;
  const delayedAttackIds = new Set<string>();
  const delayedTeams = new Set<string>();

  for (const { rider } of reserveCandidates) {
    if (delayedAttackIds.size >= delayedAttackCount) break;
    if (delayedTeams.has(rider.teamId)) continue;
    delayedAttackIds.add(rider.id);
    delayedTeams.add(rider.teamId);
  }

  return {
    initialAttackIds,
    eligibleUnplannedAttackIds,
    delayedAttackIds,
    delayedAttackAtKm:
      delayedAttackIds.size > 0
        ? Math.max(0, totalDistanceKm - lateAttackWindow.remainingDistanceKm)
        : Number.POSITIVE_INFINITY,
    delayedAttackRequiresGroupedPeloton:
      delayedAttackIds.size > 0 && lateAttackWindow.requiresGroupedPeloton,
    strategyAttackOrders,
  };
}

function attemptPlannedStrategyAttacks({
  orders,
  states,
  segment,
  segmentIndex,
  segmentCount,
  completedDistanceKm,
  totalDistanceKm,
  teamStrategies,
  generalClassification,
  eligibleUnplannedAttackIds,
  random,
  commentary,
  recordPersonalityEvent,
}: {
  orders: Array<RaceAttackOrder & { teamId: string }>;
  states: Map<string, RiderState>;
  segment: RaceStageSegment;
  segmentIndex: number;
  segmentCount: number;
  completedDistanceKm: number;
  totalDistanceKm: number;
  teamStrategies: RaceTeamStrategy[];
  generalClassification?: StageSimulationInput["generalClassification"];
  eligibleUnplannedAttackIds: ReadonlySet<string>;
  random: () => number;
  commentary: string[];
  recordPersonalityEvent: (event: RacePersonalityEvent) => void;
}) {
  if (orders.length === 0) return 0;

  const strategiesByTeamId = new Map(
    teamStrategies.map((strategy) => [strategy.teamId, strategy]),
  );
  const successfulAttackers: RiderState[] = [];
  let strongestIntensity: RaceAttackOrder["intensity"] = "measured";

  for (const order of orders) {
    const state = states.get(order.riderId);
    if (
      !state ||
      state.rider.teamId !== order.teamId ||
      !canLaunchPlannedAttackFromRoadGroup(state.group) ||
      getStateTourWearAttackMultiplier(state) <= 0 ||
      state.energy < getPlannedAttackMinimumEnergy(order.intensity) ||
      !isPlannedAttackConditionMet({
        order,
        state,
        states,
        segmentIndex,
        segmentCount,
        generalClassification,
      })
    ) {
      continue;
    }

    const strategy = strategiesByTeamId.get(order.teamId);
    const postureModifier =
      strategy?.collectivePosture === "aggressive"
        ? 0.08
        : strategy?.collectivePosture === "conservative"
          ? -0.07
          : 0;
    const intensityChance = {
      measured: 0.78,
      strong: 0.67,
      all_in: 0.56,
    }[order.intensity];
    const executionChance = clamp(
      intensityChance +
        postureModifier +
        (state.rider.ratings.acceleration - 68) * 0.004 +
        (state.rider.form - 65) * 0.002,
      0.28,
      0.92,
    );

    // A prepared move remains more reliable than an improvised one, but
    // carrying wear into the sector still reduces the chance of executing it.
    const executionFactor = state.tourWear?.version === 2
      ? 0.45 + 0.55 * getTourWearAttackMultiplier(state.tourWear.value, 100)
      : 1;
    if (random() >= executionChance * executionFactor) continue;

    successfulAttackers.push(state);
    if (
      order.intensity === "all_in" ||
      (order.intensity === "strong" && strongestIntensity === "measured")
    ) {
      strongestIntensity = order.intensity;
    }
    spendRoadEffort(state, { measured: 2.2, strong: 3.8, all_in: 5.8 }[order.intensity] + random() * 1.2);
  }

  if (successfulAttackers.length === 0) return 0;

  const leaders = getStatesInGroup(states, "breakaway");
  const hasLeadingBreakaway = leaders.length > 0;
  const attackSeconds =
    ({ measured: 8, strong: 13, all_in: 18 }[strongestIntensity] ?? 8) +
    random() * 12;
  // An order can bridge to the front, not skip over it before the sector starts.
  const initiativeSeconds = hasLeadingBreakaway
    ? clamp(
        Math.min(...successfulAttackers.map(state => state.elapsedTimeSeconds)) -
          Math.min(...leaders.map(state => state.elapsedTimeSeconds)),
        0,
        attackSeconds,
      )
    : attackSeconds;

  for (const state of successfulAttackers) {
    state.group = hasLeadingBreakaway ? "chase" : "breakaway";
    state.groupSinceSegment = segmentIndex;
    state.elapsedTimeSeconds -= initiativeSeconds;
  }
  const mainAttacker = successfulAttackers[0];
  followAttackAsOpportunist({
    attacker: mainAttacker,
    states,
    eligibleUnplannedAttackIds,
    attackStartElapsedTime: mainAttacker.elapsedTimeSeconds + initiativeSeconds,
    distanceKm: completedDistanceKm,
    recordPersonalityEvent,
  });

  const remainingDistanceKm = Math.max(
    0,
    totalDistanceKm - completedDistanceKm,
  );
  commentary.push(
    formatRiderList(successfulAttackers) +
      " déclenchent l’attaque préparée sur le tronçon " +
      segment.segmentNumber +
      ", à " +
      Math.round(remainingDistanceKm) +
      " km de l’arrivée.",
  );

  // A chase does not change the lead of the existing escape.
  return hasLeadingBreakaway ? 0 : initiativeSeconds;
}

function followAttackAsOpportunist({
  attacker,
  states,
  eligibleUnplannedAttackIds,
  attackStartElapsedTime,
  distanceKm,
  recordPersonalityEvent,
}: {
  attacker: RiderState;
  states: ReadonlyMap<string, RiderState>;
  eligibleUnplannedAttackIds: ReadonlySet<string>;
  attackStartElapsedTime: number;
  distanceKm: number;
  recordPersonalityEvent: (event: RacePersonalityEvent) => void;
}) {
  const explosiveRating = getExplosiveAccelerationRating(attacker.rider);
  const follower = [...states.values()]
    .filter((state) => {
      const willingness = getStateTourWearAttackMultiplier(state);
      return willingness > 0 &&
      state.group === "peloton" &&
      state.rider.personalityKey === "opportuniste" &&
      state.rider.teamId !== attacker.rider.teamId &&
      eligibleUnplannedAttackIds.has(state.rider.id) &&
      !isRaceProtectionRole(state.rider.role) &&
      !state.personalityFollowUsed &&
      state.energy >= Math.max(32, attacker.energy - 12) + (1 - willingness) * 12 &&
      Math.abs(state.elapsedTimeSeconds - attackStartElapsedTime) <= 3 &&
      getExplosiveAccelerationRating(state.rider) >= Math.max(62, explosiveRating - 5);
    })
    .sort((left, right) =>
      getExplosiveAccelerationRating(right.rider) - getExplosiveAccelerationRating(left.rider) ||
      right.energy - left.energy ||
      left.rider.id.localeCompare(right.rider.id),
    )[0];
  if (!follower) return;

  follower.personalityFollowUsed = true;
  follower.group = attacker.group;
  follower.groupSinceSegment = attacker.groupSinceSegment;
  follower.elapsedTimeSeconds = attacker.elapsedTimeSeconds + 1.5;
  spendRoadEffort(follower, 3);
  recordPersonalityEvent({
    kind: "followed_move",
    riderId: follower.rider.id,
    targetRiderId: attacker.rider.id,
    distanceKm,
  });
}

/**
 * Un coureur déjà distancé ne transforme pas un ordre préparé en attaque
 * individuelle. Il reste avec son groupe pour économiser ses réserves et
 * contribuer à la poursuite collective jusqu'à l'arrivée.
 */
export function canLaunchPlannedAttackFromRoadGroup(
  group: RiderState["group"],
) {
  return group === "peloton";
}

function getPlannedAttackMinimumEnergy(
  intensity: RaceAttackOrder["intensity"],
) {
  return { measured: 18, strong: 28, all_in: 40 }[intensity];
}

function isPlannedAttackConditionMet({
  order,
  state,
  states,
  segmentIndex,
  segmentCount,
  generalClassification,
}: {
  order: RaceAttackOrder;
  state: RiderState;
  states: Map<string, RiderState>;
  segmentIndex: number;
  segmentCount: number;
  generalClassification?: StageSimulationInput["generalClassification"];
}) {
  if (order.condition === "always") return true;
  if (order.condition === "high_energy") return state.energy >= 58;
  if (order.condition === "leader_isolated") {
    return [...states.values()].some((candidate) => {
      if (
        candidate.rider.teamId === state.rider.teamId ||
        !isRaceLeaderRole(candidate.rider.role) ||
        candidate.group !== state.group
      ) {
        return false;
      }

      const helpers = getPreferredGeneralSupportHelpers(
        [...states.values()].filter(
          (helper) =>
            helper.rider.teamId === candidate.rider.teamId &&
            helper.rider.id !== candidate.rider.id &&
            helper.group === candidate.group,
        ),
      );
      return helpers.length <= 1;
    });
  }

  if (!generalClassification || generalClassification.length === 0) {
    return segmentIndex >= Math.floor(segmentCount * 0.68);
  }

  const generalTimes = new Map(
    generalClassification.map((entry) => [
      entry.riderId,
      entry.elapsedTimeSeconds,
    ]),
  );
  const leaderTime = Math.min(...generalTimes.values());
  const bestTeamTime = Math.min(
    ...[...states.values()]
      .filter((candidate) => candidate.rider.teamId === state.rider.teamId)
      .map(
        (candidate) =>
          generalTimes.get(candidate.rider.id) ?? Number.POSITIVE_INFINITY,
      ),
  );
  return bestTeamTime - leaderTime >= 20;
}

function buildStageStrategyContext(
  riders: RiderSimulationInput[],
  segments: RaceStageSegment[],
): StageStrategyContext {
  const rankedFavorites = [...riders]
    .map((rider) => ({
      rider,
      rating: getStageFavoriteRating(rider, segments),
    }))
    .sort(
      (first, second) =>
        second.rating - first.rating ||
        first.rider.id.localeCompare(second.rider.id),
    );
  const favoriteRankByRiderId = new Map(
    rankedFavorites.map(({ rider }, index) => [rider.id, index + 1]),
  );
  const majorFavoriteCount = Math.max(
    1,
    Math.min(3, Math.ceil(riders.length * 0.08)),
  );
  const mediumFavoriteCount = Math.max(
    majorFavoriteCount,
    Math.min(10, Math.ceil(riders.length * 0.22)),
  );
  const outsiderFavoriteCount = Math.max(
    mediumFavoriteCount,
    Math.min(20, Math.ceil(riders.length * 0.42)),
  );
  const strategies: StageTeamStrategy[] = [];
  const protectedRiderIds = new Set(
    riders
      .filter(
        (rider) =>
          isRaceLeaderRole(rider.role) ||
          isRaceSprinterRole(rider.role) ||
          isRaceProtectedRiderRole(rider.role),
      )
      .map((rider) => rider.id),
  );

  for (const [teamId, teamRiders] of groupBy(riders, (rider) => rider.teamId)) {
    const rankedTeam = [...teamRiders].sort(
      (first, second) =>
        (favoriteRankByRiderId.get(first.id) ?? Number.POSITIVE_INFINITY) -
        (favoriteRankByRiderId.get(second.id) ?? Number.POSITIVE_INFINITY),
    );
    const bestRider = rankedTeam[0];
    const bestRank =
      favoriteRankByRiderId.get(bestRider.id) ?? Number.POSITIVE_INFINITY;
    const favoriteTier: StageFavoriteTier =
      bestRank <= majorFavoriteCount
        ? "major"
        : bestRank <= mediumFavoriteCount
          ? "medium"
          : "none";
    const teamProtectedIds = new Set<string>();

    if (favoriteTier !== "none" && isRaceProtectionRole(bestRider.role)) {
      teamProtectedIds.add(bestRider.id);
      protectedRiderIds.add(bestRider.id);
    }

    strategies.push({
      teamId,
      favoriteTier,
      protectedRiderIds: teamProtectedIds,
    });
  }

  return {
    favoriteTierByTeamId: new Map(
      strategies.map((strategy) => [strategy.teamId, strategy.favoriteTier]),
    ),
    protectedRiderIds,
    controllingTeamIds: new Set(
      strategies
        .filter((strategy) => strategy.favoriteTier !== "none")
        .map((strategy) => strategy.teamId),
    ),
    favoriteRankByRiderId,
    majorFavoriteCount,
    outsiderFavoriteCount,
  };
}

function getStageFavoriteRating(
  rider: RiderSimulationInput,
  segments: RaceStageSegment[],
) {
  if (isLikelyMassSprint(segments)) {
    return (
      rider.ratings.sprint * 0.44 +
      rider.ratings.acceleration * 0.24 +
      rider.ratings.flat * 0.13 +
      rider.ratings.resistance * 0.09 +
      rider.form * 0.1 +
      (isRaceSprinterRole(rider.role) ? 4 : 0)
    );
  }

  return (
    getStageSuitability(rider, segments) * 0.57 +
    getDecisiveRoadFinishRating(rider, segments) * 0.24 +
    rider.ratings.acceleration * 0.08 +
    rider.ratings.resistance * 0.06 +
    rider.form * 0.05 +
    (isRaceLeaderRole(rider.role) ? 2 : 0)
  );
}

function getLateAttackWindow(
  segments: RaceStageSegment[],
  random: () => number,
) {
  const climbShare =
    segments.filter((segment) => segment.terrain === "climb").length /
    Math.max(1, segments.length);
  const cobbleShare =
    segments.filter((segment) => segment.surface === "cobbles").length /
    Math.max(1, segments.length);

  if (isLikelyMassSprint(segments) && climbShare < 0.2) {
    return {
      remainingDistanceKm: 36 + random() * 8,
      requiresGroupedPeloton: true,
    };
  }
  if (climbShare >= 0.2) {
    return {
      remainingDistanceKm: 10 + random() * 10,
      requiresGroupedPeloton: false,
    };
  }
  if (cobbleShare > 0) {
    return {
      remainingDistanceKm: 22 + random() * 13,
      requiresGroupedPeloton: false,
    };
  }
  return {
    remainingDistanceKm: 24 + random() * 12,
    requiresGroupedPeloton: false,
  };
}

export function getGeneralClassificationLeaderId(
  generalClassification?: StageSimulationInput["generalClassification"],
) {
  if (!generalClassification || generalClassification.length === 0) {
    return null;
  }

  return (
    [...generalClassification].sort(
      (first, second) =>
        first.elapsedTimeSeconds - second.elapsedTimeSeconds ||
        first.riderId.localeCompare(second.riderId),
    )[0]?.riderId ?? null
  );
}

/**
 * Priorise au général uniquement les leaders, sprinteurs et protégés désignés.
 * Le classement ne peut jamais dispenser un équipier de sa mission du DS.
 */
export function getGeneralClassificationProtectedRiderIds(
  generalClassification: StageSimulationInput["generalClassification"],
  riders: readonly Pick<RiderSimulationInput, "id" | "role">[],
) {
  if (!generalClassification || generalClassification.length === 0) {
    return new Set<string>();
  }

  const ordered = [...generalClassification].sort(
    (first, second) =>
      first.elapsedTimeSeconds - second.elapsedTimeSeconds ||
      first.riderId.localeCompare(second.riderId),
  );
  const leaderTime = ordered[0]?.elapsedTimeSeconds ?? 0;
  const eligibleIds = new Set(
    riders.filter((rider) => isRaceProtectionRole(rider.role)).map((rider) => rider.id),
  );

  return new Set(
    ordered.flatMap((entry, index) => {
      const rank = index + 1;
      const gapSeconds = Math.max(0, entry.elapsedTimeSeconds - leaderTime);
      const protectedByPlace = rank <= 5;
      const protectedTopTen = rank <= 10 && gapSeconds <= 10 * 60;
      const protectedByTime = rank <= 20 && gapSeconds <= 2 * 60;

      return eligibleIds.has(entry.riderId) && (protectedByPlace || protectedTopTen || protectedByTime)
        ? [entry.riderId]
        : [];
    }),
  );
}

/** A GC place can protect tactics without making every close teammate a rescue leader. */
export function getTeamGeneralClassificationLeaderRiderIds(
  riders: RiderSimulationInput[],
  generalClassification?: StageSimulationInput["generalClassification"],
) {
  const protectedRiderIds = getGeneralClassificationProtectedRiderIds(
    generalClassification,
    riders,
  );
  const teamIdByRiderId = new Map(
    riders.map((rider) => [rider.id, rider.teamId]),
  );
  const selectedByTeamId = new Map<string, string>();

  for (const entry of [...(generalClassification ?? [])].sort(
    (first, second) =>
      first.elapsedTimeSeconds - second.elapsedTimeSeconds ||
      first.riderId.localeCompare(second.riderId),
  )) {
    if (!protectedRiderIds.has(entry.riderId)) continue;
    const teamId = teamIdByRiderId.get(entry.riderId);
    if (teamId && !selectedByTeamId.has(teamId)) {
      selectedByTeamId.set(teamId, entry.riderId);
    }
  }

  return new Set(selectedByTeamId.values());
}

export function getBreakawayGeneralClassificationThreat(
  breakawayRiderIds: string[],
  generalClassification:
    StageSimulationInput["generalClassification"] | undefined,
  breakawayGapSeconds = 0,
) {
  if (generalClassification === undefined) return 0.5;
  if (breakawayRiderIds.length === 0 || generalClassification.length === 0) {
    return 0;
  }

  const generalTimeByRiderId = new Map(
    generalClassification.map((entry) => [
      entry.riderId,
      entry.elapsedTimeSeconds,
    ]),
  );
  const generalLeaderTime = Math.min(...generalTimeByRiderId.values());
  const closestGeneralGap = Math.min(
    ...breakawayRiderIds.map((riderId) => {
      const time = generalTimeByRiderId.get(riderId);
      return time === undefined
        ? Number.POSITIVE_INFINITY
        : Math.max(0, time - generalLeaderTime);
    }),
  );

  const closestVirtualGeneralGap = Math.max(
    0,
    closestGeneralGap - Math.max(0, breakawayGapSeconds),
  );

  return Number.isFinite(closestGeneralGap)
    ? clamp((9 * 60 - closestVirtualGeneralGap) / (8 * 60), 0, 1)
    : 0;
}

export function getStageGeneralClassificationInterest(
  profileType: RaceProfileType,
  segments: RaceStageSegment[],
) {
  const finalSegment = segments.at(-1);
  if (!finalSegment) return 0.5;

  const finishingClimbInterest =
    finalSegment.terrain === "climb"
      ? clamp(
          0.22 +
            Math.abs(finalSegment.averageGradientPct) / 11 +
            finalSegment.distanceKm / 24,
          0.25,
          1,
        )
      : finalSegment.surface === "cobbles"
        ? 0.72
        : finalSegment.terrain === "descent"
          ? 0.12
          : 0.08;
  const summitFinishInterest = getLongSummitFinishFactor(segments);

  const interest =
    profileType === "sprint" || profileType === "flat"
      ? 0.08
      : profileType === "cobbles"
        ? 0.62 + finishingClimbInterest * 0.18
        : profileType === "mountain"
          ? 0.38 + finishingClimbInterest * 0.34 + summitFinishInterest * 0.28
          : profileType === "hilly"
            ? 0.18 + finishingClimbInterest * 0.38 + summitFinishInterest * 0.22
            : profileType === "mixed"
              ? 0.26 + finishingClimbInterest * 0.34
              : 0.9;

  return clamp(interest, 0.05, 1);
}

function getBreakawayThreat({
  breakaway,
  peloton,
  segments,
  fieldSize,
  gapSeconds,
  generalClassification,
  isStageRace,
}: {
  breakaway: RiderState[];
  peloton: RiderState[];
  segments: RaceStageSegment[];
  fieldSize: number;
  gapSeconds: number;
  generalClassification?: StageSimulationInput["generalClassification"];
  isStageRace: boolean;
}) {
  if (breakaway.length === 0) return 0;

  const breakawaySuitability = average(
    [...breakaway]
      .sort(
        (first, second) =>
          getStageSuitability(second.rider, segments) -
          getStageSuitability(first.rider, segments),
      )
      .slice(0, Math.min(3, breakaway.length))
      .map((state) => getStageSuitability(state.rider, segments)),
  );
  const pelotonContenders = [...peloton]
    .sort(
      (first, second) =>
        getStageSuitability(second.rider, segments) -
        getStageSuitability(first.rider, segments),
    )
    .slice(0, Math.max(1, Math.ceil(peloton.length * 0.25)));
  const pelotonReference = average(
    (pelotonContenders.length > 0 ? pelotonContenders : breakaway).map(
      (state) => getStageSuitability(state.rider, segments),
    ),
  );
  const suitabilityThreat = clamp(
    (breakawaySuitability - pelotonReference + 6) / 16,
    0,
    1,
  );
  const groupThreat = clamp(
    breakaway.length / Math.max(3, fieldSize * 0.2),
    0,
    1,
  );
  const gapThreat = clamp((gapSeconds - 45) / 285, 0, 1);
  const generalThreat = getBreakawayGeneralClassificationThreat(
    breakaway.map((state) => state.rider.id),
    generalClassification,
    gapSeconds,
  );
  const protectedRoleThreat = breakaway.some(
    (state) =>
      isRaceLeaderRole(state.rider.role) ||
      isRaceSprinterRole(state.rider.role),
  )
    ? 0.1
    : 0;

  if (isStageRace) {
    return clamp(
      suitabilityThreat * 0.34 +
        groupThreat * 0.2 +
        gapThreat * 0.16 +
        generalThreat * 0.3 +
        protectedRoleThreat,
      0,
      1,
    );
  }

  return clamp(
    suitabilityThreat * 0.52 +
      groupThreat * 0.25 +
      gapThreat * 0.18 +
      protectedRoleThreat,
    0,
    1,
  );
}
function getGroupSegmentTime(
  states: RiderState[],
  segment: RaceStageSegment,
  group: "breakaway" | "peloton",
  chasePressure: number,
  random: () => number,
  paceSetterCandidates?: RiderState[],
) {
  if (states.length === 0) return 0;
  const scoringShare = group === "peloton" ? 0.42 : 0.72;
  const paceSetterPool =
    paceSetterCandidates && paceSetterCandidates.length > 0
      ? paceSetterCandidates
      : states;
  const paceSetters = getGroupPaceSetters(
    paceSetterPool,
    segment,
    paceSetterPool === states ? scoringShare : 0.72,
  );
  const groupRating = average(
    paceSetters.map((state) => getStateTerrainRating(state, segment)),
  );
  const paceSettersEnergy = average(paceSetters.map((state) => state.energy));
  const draftingBonus =
    group === "peloton"
      ? Math.min(0.095, Math.log2(states.length + 1) * 0.018)
      : Math.min(0.055, Math.log2(states.length + 1) * 0.013);
  // Only riders actually setting the pace can use their breakaway skill.
  // Tired riders lose this edge. The local terrain remains decisive.
  const chaseBonus = group === "peloton"
    ? chasePressure * 0.055
    : 0.018 + average(paceSetters.map(state =>
        clamp((state.rider.ratings.breakaway - 60) / 30, 0, 1) *
        clamp((state.energy - 15) / 30, 0, 1),
      )) * 0.012;
  const fatiguePenalty = Math.max(0, 30 - paceSettersEnergy) * 0.0035;
  const largeBreakawayPacePenalty =
    group === "breakaway"
      ? getLargeBreakawayDynamics(states.length).pacePenalty
      : 0;
  const speed = Math.max(
    8,
    getBaseSpeed(segment) *
      (0.69 +
        groupRating * 0.0029 +
        draftingBonus +
        chaseBonus -
        fatiguePenalty -
        largeBreakawayPacePenalty +
        (random() - 0.5) * 0.012),
  );

  return (segment.distanceKm / speed) * 3_600;
}

function getGroupPaceSetters(
  states: RiderState[],
  segment: RaceStageSegment,
  scoringShare: number,
) {
  const ridersAbleToSetPace = states.filter((state) => state.energy >= 18);
  const candidates =
    ridersAbleToSetPace.length > 0 ? ridersAbleToSetPace : states;
  const scoringCount = Math.max(
    1,
    Math.min(candidates.length, Math.ceil(states.length * scoringShare)),
  );

  return [...candidates]
    .sort(
      (first, second) =>
        getStateTerrainRating(second, segment) +
        second.rider.ratings.endurance * 0.08 -
        (getStateTerrainRating(first, segment) +
          first.rider.ratings.endurance * 0.08),
    )
    .slice(0, scoringCount);
}

function updateRiderEnergy({
  state,
  segment,
  segmentIndex,
  segmentCount,
  groupSize,
  chasePressure,
  frontBreakawaySize = 0,
  frontGroupIsYielding = false,
  frontGroupIsUncontested = false,
  breakawayRelayLoad = 1,
  bottleCarrierEnergyCostMultiplier,
  leaderProtectionStrength = 0,
  leaderRecoverySupportActive = false,
  supportingDetachedLeader = false,
  protectingLeader = false,
  pelotonWorker = false,
  leadoutFinalWork = false,
  groupPaceRating,
  profileType,
  hillyClimbLoad = 0,
  attrition = 0,
  distanceProgress = 0,
  timeTrial = false,
}: {
  state: RiderState;
  segment: RaceStageSegment;
  segmentIndex: number;
  segmentCount: number;
  groupSize: number;
  chasePressure: number;
  frontBreakawaySize?: number;
  frontGroupIsYielding?: boolean;
  frontGroupIsUncontested?: boolean;
  breakawayRelayLoad?: number;
  bottleCarrierEnergyCostMultiplier: number;
  leaderProtectionStrength?: number;
  leaderRecoverySupportActive?: boolean;
  supportingDetachedLeader?: boolean;
  protectingLeader?: boolean;
  pelotonWorker?: boolean;
  leadoutFinalWork?: boolean;
  groupPaceRating?: number;
  profileType?: RaceProfileType;
  hillyClimbLoad?: number;
  attrition?: number;
  distanceProgress?: number;
  timeTrial?: boolean;
}) {
  const rider = state.rider;
  const terrainLoad =
    segment.terrain === "climb"
      ? 1 + Math.abs(segment.averageGradientPct) / 8
      : segment.surface === "cobbles"
        ? isUrbanCobbles(segment)
          ? 1.02
          : 1.28
        : segment.terrain === "descent"
          ? 0.62
          : 0.9;
  const isWorking =
    timeTrial ||
    supportingDetachedLeader ||
    state.group === "breakaway" ||
    state.group === "breakaway_2" ||
    state.group === "chase" ||
    state.group === "delayed" ||
    (pelotonWorker &&
      (rider.role === "domestique" || rider.role === "leadout")) ||
    leadoutFinalWork ||
    (rider.raceDuty === "danger_pacer" && chasePressure > 0.34) ||
    ((rider.raceDuty === "protector" || rider.raceDuty === "lieutenant") &&
      protectingLeader);
  const largeBreakawayEffortMultiplier =
    frontBreakawaySize > LARGE_BREAKAWAY_RIDER_THRESHOLD &&
    !frontGroupIsYielding &&
    !frontGroupIsUncontested &&
    (state.group === "breakaway" ||
      state.group === "breakaway_2" ||
      state.group === "chase" ||
      (state.group === "peloton" && isWorking))
      ? LARGE_BREAKAWAY_EFFORT_MULTIPLIER
      : 1;
  const baseGroupShelter = timeTrial
    ? 1
    : state.group === "peloton"
      ? Math.max(0.55, 0.77 - Math.log2(groupSize + 1) * 0.035)
      : state.group === "breakaway" ||
          state.group === "breakaway_2" ||
          state.group === "chase" ||
          state.group === "delayed"
        ? Math.max(0.74, 0.93 - Math.log2(groupSize + 1) * 0.035)
        : 0.88;
  const draftingRelevance =
    segment.terrain === "climb"
      ? clamp(0.8 - Math.abs(segment.averageGradientPct) / 10, 0.18, 0.55)
      : segment.terrain === "descent"
        ? 1
        : 0.95;
  const groupShelter = timeTrial
    ? 1
    : 1 - (1 - baseGroupShelter) * draftingRelevance;
  const breakawayCanSaveEnergy =
    (frontGroupIsYielding || frontGroupIsUncontested) &&
    (state.group === "breakaway" || state.group === "breakaway_2");
  const workFactor = leaderRecoverySupportActive
    ? 0.55
    : supportingDetachedLeader
      ? 1.68
      : state.group === "breakaway" ||
          state.group === "breakaway_2" ||
          state.group === "chase" ||
          state.group === "delayed"
        ? breakawayCanSaveEnergy
          ? frontGroupIsUncontested
            ? 1.18
            : 0.9
          : 1.48
        : isWorking
          ? 1.5
          : protectingLeader
            ? 1.24
            : 0.86;
  const relayWorkloadFactor =
    state.group === "breakaway" ? clamp(breakawayRelayLoad, 0.64, 1.85) : 1;
  const enduranceFactor = 1.2 - rider.ratings.endurance / 300;
  const longEffortFactor =
    1 + (segmentIndex / Math.max(1, segmentCount - 1)) * 0.22;
  const riderTerrainRating =
    (profileType
      ? getSelectionTerrainRating(rider, segment, profileType, hillyClimbLoad)
      : getTerrainRating(rider, segment)) +
    state.raceDayExecutionBonus * 0.65 -
    state.injuryPerformancePenalty - getStateWearPenalty(state) +
    (segment.surface === "cobbles"
      ? state.cobblesSectorExecutionBonus
      : 0);
  const terrainDeficit = Math.max(
    0,
    (groupPaceRating ?? riderTerrainRating) - riderTerrainRating,
  );
  const paceSustainabilityFactor =
    1 + terrainDeficit * (segment.terrain === "climb" ? 0.025 : 0.015);
  let abilityFactor = 1;

  if (
    hasSpecialAbility(rider, "flahute") &&
    (segmentIndex > segmentCount * 0.45 || terrainLoad > 1.25)
  ) {
    abilityFactor *= 1 - FLAHUTE_ENERGY_COST_REDUCTION;
  }
  abilityFactor *= getLocomotiveEnergyCostMultiplier(rider, isWorking);
  if (
    rider.role === "leadout" &&
    rider.indoorTrackSpecialization?.code === "leadout_school"
  ) {
    abilityFactor *=
      1 -
      getSpecializationScaledPercentage(rider.indoorTrackSpecialization, 6) /
        100;
  }

  const teamSupport = bottleCarrierEnergyCostMultiplier;
  const roughCobbles = attrition > 0 && segment.surface === "cobbles" && !isUrbanCobbles(segment);
  // Riders who have eased off in a dropped group no longer pay the same price
  // as those trying to sustain the pace at the front.
  const activeAttrition = state.group === "dropped" ? attrition * 0.25 : attrition;
  let effortMultiplier = 1;
  if (activeAttrition > 0) {
    const stamina = (rider.ratings.endurance + rider.ratings.resistance) / 2;
    const climbingLoad = segment.terrain === "climb"
      ? Math.min(1, Math.abs(segment.averageGradientPct) / 8)
      : 0;
    const hardTerrainLoad = climbingLoad + (roughCobbles ? 0.75 : 0);
    const remainingEffort = 0.45 + 0.55 * clamp((state.energy - 12) / 30, 0, 1);
    effortMultiplier += activeAttrition * remainingEffort *
      (0.16 + 0.19 * hardTerrainLoad + 0.14 * distanceProgress) *
      clamp(1 + (73 - stamina) / 72, 0.7, 1.55);
  }
  const protectionReduction = clamp(
    leaderProtectionStrength * (1.35 + attrition * 1.5),
    0,
    0.3 + attrition * 0.13,
  );
  const loss =
    (segment.distanceKm / 10) *
    (2.05 + terrainLoad * 1.18) *
    groupShelter *
    workFactor *
    relayWorkloadFactor *
    largeBreakawayEffortMultiplier *
    enduranceFactor *
    longEffortFactor *
    paceSustainabilityFactor *
    abilityFactor *
    teamSupport *
    (1 + state.injuryPerformancePenalty * 0.035) *
    effortMultiplier *
    (1 - protectionReduction) *
    (state.tourWear ? getTourWearEnergyMultiplier(state.tourWear.value, state.tourWear.version) : 1);

  if (segment.terrain === "descent" && !timeTrial) {
    const recoveryCeiling = clamp(
      rider.form - state.injuryPerformancePenalty * 1.25,
      5,
      100,
    );
    const groupRecoveryFactor =
      state.group === "peloton"
        ? 1
        : state.group === "breakaway" ||
            state.group === "breakaway_2" ||
            state.group === "chase"
          ? 0.68
          : 0.82;
    const workloadRecoveryFactor = isWorking ? 0.68 : 1;
    const recoveryGain =
      ((segment.distanceKm / 10) *
        (0.65 +
          (rider.ratings.downhill / 100) * 0.65 +
          (rider.ratings.recovery / 100) * 0.45) *
        groupRecoveryFactor *
        workloadRecoveryFactor) /
      largeBreakawayEffortMultiplier /
      (1 + state.injuryPerformancePenalty * 0.04);

    const descentCost = roughCobbles ? activeAttrition * loss * 0.25 : 0;
    return clamp(
      state.energy + recoveryGain * (1 - activeAttrition * 0.42) - descentCost,
      0,
      recoveryCeiling,
    );
  }

  return clamp(
    state.energy -
      applyWeatherCenterEnergyCostReduction(
        loss,
        (rider.weatherCenterEnergyCostReductionPercentage ?? 0) +
          (rider.infrastructureEnergyCostReductionPercentage ?? 0),
      ),
    0,
    100,
  );
}

function getTeammateBottleCarrierEnergyCostMultiplier(
  state: RiderState,
  states: Map<string, RiderState>,
  supportGroup?: readonly RiderState[],
) {
  let strongestMultiplier = 0;
  for (const teammate of supportGroup ?? states.values()) {
    if (teammate.rider.id === state.rider.id || teammate.rider.teamId !== state.rider.teamId || teammate.group !== state.group) continue;
    strongestMultiplier = Math.max(strongestMultiplier, getSupportAbilityMultiplier(teammate.rider, "bottle_carrier"));
    if (strongestMultiplier === 2) break;
  }
  return 1 - BOTTLE_CARRIER_ENERGY_REDUCTION * strongestMultiplier;
}

function getPreferredGeneralSupportHelpers(candidates: RiderState[]) {
  const availableCandidates = candidates.filter(
    (candidate) =>
      candidate.energy >= 10 &&
      candidate.rider.generalClassificationProtected !== true &&
      !isRaceLeaderRole(candidate.rider.role) &&
      !isRaceSprinterRole(candidate.rider.role) &&
      !isRaceProtectedRiderRole(candidate.rider.role),
  );
  const regularHelpers = availableCandidates.filter(
    (candidate) =>
      candidate.rider.role !== "leadout" &&
      (candidate.rider.role === "domestique" ||
        candidate.rider.raceDuty === "danger_pacer" ||
        candidate.rider.raceDuty === "protector" ||
        candidate.rider.raceDuty === "lieutenant"),
  );

  return regularHelpers.length > 0
    ? regularHelpers
    : availableCandidates.filter(
        (candidate) => candidate.rider.role === "leadout",
      );
}

function getLeaderProtectionStrength({
  state,
  states,
  segment,
  segmentIndex,
  segmentCount,
  supportGroup,
}: {
  state: RiderState;
  states: Map<string, RiderState>;
  segment: RaceStageSegment;
  segmentIndex: number;
  segmentCount: number;
  supportGroup?: readonly RiderState[];
}) {
  if (
    (!isRaceLeaderRole(state.rider.role) &&
      !isRaceProtectedRiderRole(state.rider.role) &&
      state.rider.generalClassificationProtected !== true) ||
    (state.group !== "peloton" && state.group !== "delayed")
  ) {
    return 0;
  }

  const helpers = getPreferredGeneralSupportHelpers(
    (supportGroup ?? [...states.values()]).filter(
      (teammate) =>
        teammate.rider.id !== state.rider.id &&
        teammate.rider.teamId === state.rider.teamId &&
        teammate.group === state.group &&
        teammate.energy >= 12,
    ),
  );
  if (helpers.length === 0) return 0;

  const gradient = Math.abs(segment.averageGradientPct);
  const terrainRelevance =
    segment.surface === "cobbles"
      ? 0.78
      : segment.terrain === "climb"
        ? clamp(1 - Math.max(0, gradient - 3) / 9, 0.32, 0.88)
        : 1;
  const raceProgress = segmentIndex / Math.max(1, segmentCount - 1);
  const progressRelevance = clamp(
    1 - Math.max(0, raceProgress - 0.68) * 1.4,
    0.48,
    1,
  );
  const helperQuality = average(
    helpers.map(
      (helper) =>
        helper.energy * 0.55 +
        helper.rider.ratings.endurance * 0.25 +
        helper.rider.ratings.resistance * 0.2 +
        (helper.rider.raceDuty === "protector"
          ? 12
          : helper.rider.raceDuty === "lieutenant"
            ? 12
            : 0),
    ),
  );

  const protectionLevel = isRaceProtectedRiderRole(state.rider.role) ? 0.5 : 1;

  return clamp(
    helpers.reduce((total, helper) => total + getLeaderProtectionContributionMultiplier(helper.rider.equipmentEffects), 0) *
      0.045 *
      clamp(helperQuality / 65, 0.72, 1.18) *
      terrainRelevance *
      progressRelevance *
      protectionLevel,
    0,
    0.27,
  );
}

function isProtectingTeamLeader({
  state,
  states,
  segmentIndex,
  segmentCount,
  supportGroup,
}: {
  state: RiderState;
  states: Map<string, RiderState>;
  segmentIndex: number;
  segmentCount: number;
  supportGroup?: readonly RiderState[];
}) {
  if (state.rider.generalClassificationProtected === true) {
    return false;
  }
  if (
    supportGroup
      ? (state.group !== "peloton" && state.group !== "delayed") || state.energy < 12
      : segmentIndex >= segmentCount - 1 || state.energy < 10
  ) {
    return false;
  }

  const candidates = supportGroup ?? [...states.values()];
  const preferredHelpers = getPreferredGeneralSupportHelpers(
    candidates.filter(
      (candidate) =>
        candidate.rider.teamId === state.rider.teamId &&
        candidate.group === state.group,
    ),
  );
  if (
    !preferredHelpers.some(
      (candidate) => candidate.rider.id === state.rider.id,
    )
  ) {
    return false;
  }

  return candidates.some(
    (teammate) =>
      teammate.rider.teamId === state.rider.teamId &&
      (isRaceLeaderRole(teammate.rider.role) ||
        isRaceProtectedRiderRole(teammate.rider.role) ||
        teammate.rider.generalClassificationProtected === true) &&
      teammate.group === state.group,
  );
}

export function getLeaderRecoveryTargetPriority({
  role,
  isOverallGeneralClassificationLeader = false,
  isTeamGeneralClassificationLeader = false,
  generalClassificationProtected = false,
}: {
  role: RaceRole;
  isOverallGeneralClassificationLeader?: boolean;
  isTeamGeneralClassificationLeader?: boolean;
  generalClassificationProtected?: boolean;
}) {
  if (!isRaceProtectionRole(role)) return 0;
  if (isOverallGeneralClassificationLeader) return 5;
  if (isTeamGeneralClassificationLeader) return 4;
  if (generalClassificationProtected) return 3;
  if (isRaceLeaderRole(role)) return 2;
  if (isRaceProtectedRiderRole(role)) return 1;
  return 0;
}

export function getLeaderRecoveryHelperLimit({
  targetPriority,
  teammateTargetPriorities,
  availableHelperCount,
}: {
  targetPriority: number;
  teammateTargetPriorities: number[];
  availableHelperCount: number;
}) {
  const normalizedAvailable = Math.max(0, Math.floor(availableHelperCount));
  if (normalizedAvailable === 0 || targetPriority <= 0) return 0;
  const mustShareSupport = teammateTargetPriorities.some(
    (priority) => priority >= targetPriority,
  );
  return Math.min(mustShareSupport ? 1 : 3, normalizedAvailable);
}

export function canLeaderFollowRecoveryPace({
  leaderTerrainRating,
  fieldTerrainRating,
  leaderEnergy,
  leaderForm,
  helperCount,
  selectionDifficulty,
  terrain,
  surface,
}: {
  leaderTerrainRating: number;
  fieldTerrainRating: number;
  leaderEnergy: number;
  leaderForm: number;
  helperCount: number;
  selectionDifficulty: number;
  terrain: RaceStageSegment["terrain"];
  surface: RaceStageSegment["surface"];
}) {
  const isSelectiveTerrain = terrain === "climb" || surface === "cobbles";
  if (!isSelectiveTerrain) return true;

  const normalizedDifficulty = clamp(selectionDifficulty, 0, 1.4);
  const minimumEnergy =
    ABSOLUTE_EXHAUSTION_ENERGY + normalizedDifficulty * 3.5;
  if (leaderEnergy < minimumEnergy) return false;
  const minimumForm =
    terrain === "climb"
      ? 38 + normalizedDifficulty * 10
      : 34 + normalizedDifficulty * 8;
  if (leaderForm < minimumForm) return false;

  const supportAllowance = Math.min(3, Math.max(0, helperCount)) * 0.75;
  const maximumSustainableDeficit =
    terrain === "climb"
      ? clamp(14 - normalizedDifficulty * 2.5 + supportAllowance, 9, 14.5)
      : clamp(15 - normalizedDifficulty * 1.5 + supportAllowance, 11, 16);

  return fieldTerrainRating - leaderTerrainRating <= maximumSustainableDeficit;
}

export function getDetachedRiderLatchOutcome({
  riderTerrainRating,
  targetPaceRating,
  resistanceRating,
  enduranceRating,
  energy,
  form,
  gapSeconds,
  targetGroupSize,
  selectionDifficulty,
  terrain,
  surface,
  isPriorityRider,
}: {
  riderTerrainRating: number;
  targetPaceRating: number;
  resistanceRating: number;
  enduranceRating: number;
  energy: number;
  form: number;
  gapSeconds: number;
  targetGroupSize: number;
  selectionDifficulty: number;
  terrain: RaceStageSegment["terrain"];
  surface: RaceStageSegment["surface"];
  isPriorityRider: boolean;
}) {
  const normalizedGapSeconds = Math.max(0, gapSeconds);
  const normalizedDifficulty = clamp(selectionDifficulty, 0, 1.4);
  const selectiveTerrain = terrain === "climb" || surface === "cobbles";
  const staminaRating = resistanceRating * 0.55 + enduranceRating * 0.45;
  const draftAllowance = Math.min(
    1.2,
    Math.log2(Math.max(1, targetGroupSize) + 1) *
      (terrain === "climb" ? 0.22 : 0.38),
  );
  const maximumLatchGapSeconds = selectiveTerrain
    ? clamp(
        5.5 +
          (isPriorityRider ? 2 : 0) +
          Math.max(0, energy - 30) * 0.035 +
          draftAllowance -
          normalizedDifficulty * 0.45,
        4,
        9,
      )
    : clamp(
        (terrain === "descent" ? 11 : 9.5) +
          (isPriorityRider ? 2 : 0) +
          Math.max(0, energy - 25) * 0.055 +
          draftAllowance,
        terrain === "descent" ? 9 : 8,
        terrain === "descent" ? 20 : 17,
      );
  const minimumEnergy = selectiveTerrain
    ? ABSOLUTE_EXHAUSTION_ENERGY + 2 + normalizedDifficulty * 3.2
    : ABSOLUTE_EXHAUSTION_ENERGY + 1;
  const minimumForm = selectiveTerrain
    ? 35 + normalizedDifficulty * 8
    : 28;
  const maximumSustainableDeficit = selectiveTerrain
    ? clamp(
        5.7 +
          (isPriorityRider ? 1.4 : 0) +
          (staminaRating - 60) * 0.065 +
          Math.max(0, energy - 24) * 0.045 +
          draftAllowance -
          normalizedDifficulty * 0.8,
        4.5,
        9.5,
      )
    : clamp(
        8 +
          (isPriorityRider ? 1.2 : 0) +
          (staminaRating - 60) * 0.05 +
          draftAllowance,
        6,
        12,
      );
  const terrainDeficit = targetPaceRating - riderTerrainRating;
  const canLatch =
    normalizedGapSeconds <= maximumLatchGapSeconds &&
    energy >= minimumEnergy &&
    form >= minimumForm &&
    terrainDeficit <= maximumSustainableDeficit;
  const energyCost = canLatch
    ? clamp(
        0.45 +
          Math.max(0, normalizedGapSeconds - SAME_TIME_MAX_GAP_SECONDS) *
            (selectiveTerrain ? 0.24 : 0.15) +
          normalizedDifficulty * 0.8 +
          Math.max(0, terrainDeficit) * 0.08,
        0.45,
        3.8,
      )
    : 0;

  return {
    canLatch,
    energyCost,
    maximumLatchGapSeconds,
    maximumSustainableDeficit,
  };
}

export function getDetachedRiderPursuitOutcome({
  terrainLossSeconds = Number.POSITIVE_INFINITY,
  riderTerrainRating,
  fieldTerrainRating,
  resistanceRating,
  enduranceRating,
  energy,
  form,
  segmentDistanceKm,
  selectionDifficulty,
  terrain,
  surface,
  isPriorityRider,
}: {
  terrainLossSeconds?: number;
  riderTerrainRating: number;
  fieldTerrainRating: number;
  resistanceRating: number;
  enduranceRating: number;
  energy: number;
  form: number;
  segmentDistanceKm: number;
  selectionDifficulty: number;
  terrain: RaceStageSegment["terrain"];
  surface: RaceStageSegment["surface"];
  isPriorityRider: boolean;
}) {
  const selectiveTerrain = terrain === "climb" || surface === "cobbles";
  const normalizedDifficulty = clamp(selectionDifficulty, 0, 1.4);
  const terrainDeficit = Math.max(0, fieldTerrainRating - riderTerrainRating);
  const staminaRating = resistanceRating * 0.55 + enduranceRating * 0.45;
  const energyFactor = clamp((energy - 16) / 42, 0, 1);
  const maximumPursuitDeficit = selectiveTerrain
    ? clamp(
        10 +
          (isPriorityRider ? 5 : 0) +
          (staminaRating - 60) * 0.08 +
          energyFactor * 2 -
          normalizedDifficulty * 0.7,
        7,
        19,
      )
    : 16;
  const canPursue =
    terrainLossSeconds > 0 &&
    energy >= (selectiveTerrain ? 18 : 12) &&
    form >= (selectiveTerrain ? 45 : 35) &&
    terrainDeficit <= maximumPursuitDeficit;
  if (!canPursue) {
    return { canPursue: false, lossMultiplier: 1, energyCost: 0 };
  }

  const commitment = clamp(
    energyFactor * (isPriorityRider ? 1 : 0.78),
    0.18,
    1,
  );
  const lossMultiplier = selectiveTerrain
    ? clamp(
        0.86 -
          commitment * 0.32 +
          terrainDeficit * 0.0075 +
          normalizedDifficulty * 0.02,
        0.54,
        0.9,
      )
    : clamp(0.84 - commitment * 0.2, 0.58, 0.84);
  const energyCost = clamp(
    Math.max(0.5, segmentDistanceKm) *
      (selectiveTerrain
        ? 0.13 + normalizedDifficulty * 0.11
        : 0.055) *
      (0.72 + commitment * 0.38),
    0.45,
    3.6,
  );

  return { canPursue: true, lossMultiplier, energyCost };
}

export function getLeaderRecoverySuccessChance({
  helperCount,
  helperStrength,
  leaderEnergy,
  gapSeconds,
  raceProgress,
  wasDropped,
}: {
  helperCount: number;
  helperStrength: number;
  leaderEnergy: number;
  gapSeconds: number;
  raceProgress: number;
  wasDropped: boolean;
}) {
  return clamp(
    0.62 +
      Math.min(3, Math.max(0, helperCount)) * 0.075 +
      (helperStrength - 60) * 0.004 +
      (leaderEnergy - 35) * 0.002 -
      Math.max(0, gapSeconds - 20) * 0.002 -
      Math.max(0, raceProgress - 0.75) * 0.4 -
      (wasDropped ? 0.05 : 0),
    0.58,
    0.94,
  );
}

function getLeaderRecoveryHelpers(
  leader: RiderState,
  states: Map<string, RiderState>,
) {
  return [...states.values()].filter(
    (helper) =>
      helper.supportingLeaderId === leader.rider.id &&
      helper.group === leader.group &&
      helper.group !== "abandoned",
  );
}

function clearLeaderRecoveryAssignment(
  leader: RiderState,
  states: Map<string, RiderState>,
) {
  delete leader.leaderRecoveryStatus;
  for (const helper of states.values()) {
    if (helper.supportingLeaderId === leader.rider.id) {
      delete helper.supportingLeaderId;
    }
  }
}

function getStateLeaderRecoveryTargetPriority({
  state,
  protectedRiderId,
  teamGeneralClassificationLeaderRiderIds,
}: {
  state: RiderState;
  protectedRiderId: string | null;
  teamGeneralClassificationLeaderRiderIds: Set<string>;
}) {
  return getLeaderRecoveryTargetPriority({
    role: state.rider.role,
    isOverallGeneralClassificationLeader:
      state.rider.id === protectedRiderId,
    isTeamGeneralClassificationLeader:
      teamGeneralClassificationLeaderRiderIds.has(state.rider.id),
    generalClassificationProtected:
      state.rider.generalClassificationProtected === true &&
      (isRaceLeaderRole(state.rider.role) ||
        isRaceProtectedRiderRole(state.rider.role)),
  });
}

function rebalanceLeaderRecoveryAssignments({
  states,
  protectedRiderId,
  teamGeneralClassificationLeaderRiderIds,
  commentary,
}: {
  states: Map<string, RiderState>;
  protectedRiderId: string | null;
  teamGeneralClassificationLeaderRiderIds: Set<string>;
  commentary: string[];
}) {
  const transferTargetIds = new Set<string>();
  const supportedLeaders = [...states.values()].filter(
    (state) =>
      state.leaderRecoveryStatus !== undefined &&
      getLeaderRecoveryHelpers(state, states).length > 0,
  );

  for (const supportedLeader of supportedLeaders) {
    const currentPriority = getStateLeaderRecoveryTargetPriority({
      state: supportedLeader,
      protectedRiderId,
      teamGeneralClassificationLeaderRiderIds,
    });
    const replacement = [...states.values()]
      .filter(
        (candidate) =>
          candidate.rider.teamId === supportedLeader.rider.teamId &&
          candidate.rider.id !== supportedLeader.rider.id &&
          candidate.leaderRecoveryStatus === undefined &&
          (candidate.group === "delayed" || candidate.group === "dropped") &&
          candidate.group === supportedLeader.group &&
          areFinishersInSameTimeGroup(
            candidate.elapsedTimeSeconds,
            supportedLeader.elapsedTimeSeconds,
          ) &&
          getStateLeaderRecoveryTargetPriority({
            state: candidate,
            protectedRiderId,
            teamGeneralClassificationLeaderRiderIds,
          }) > currentPriority,
      )
      .sort(
        (first, second) =>
          getStateLeaderRecoveryTargetPriority({
            state: second,
            protectedRiderId,
            teamGeneralClassificationLeaderRiderIds,
          }) -
            getStateLeaderRecoveryTargetPriority({
              state: first,
              protectedRiderId,
              teamGeneralClassificationLeaderRiderIds,
            }) || first.rider.id.localeCompare(second.rider.id),
      )[0];
    if (!replacement) continue;

    clearLeaderRecoveryAssignment(supportedLeader, states);
    transferTargetIds.add(replacement.rider.id);
    if (commentary.length < 4) {
      commentary.push(
        `${supportedLeader.rider.teamName} réorganise son escorte autour de ${replacement.rider.name}, prioritaire pour le classement général.`,
      );
    }
  }

  return transferTargetIds;
}

function releaseUnviableLeaderRecoverySupport({
  states,
  segment,
  segmentIndex,
  profileType,
  hillyClimbLoad,
  commentary,
}: {
  states: Map<string, RiderState>;
  segment: RaceStageSegment;
  segmentIndex: number;
  profileType: RaceProfileType;
  hillyClimbLoad: number;
  commentary: string[];
}) {
  if (segment.terrain !== "climb" && segment.surface !== "cobbles") return;

  const peloton = getStatesInGroup(states, "peloton");
  if (peloton.length === 0) return;
  const pelotonTime = average(peloton.map((state) => state.elapsedTimeSeconds));
  const fieldTerrainRating = getFrontTerrainRating(
    peloton,
    segment,
    profileType,
    hillyClimbLoad,
  );
  const selectionDifficulty = getSegmentSelectionDifficulty(
    segment,
    profileType,
    hillyClimbLoad,
  );
  const supportedLeaders = [...states.values()].filter(
    (state) => state.leaderRecoveryStatus === "active",
  );

  for (const leader of supportedLeaders) {
    const helpers = getLeaderRecoveryHelpers(leader, states);
    if (helpers.length === 0) continue;
    const canFollow = canLeaderFollowRecoveryPace({
      leaderTerrainRating: getStateSelectionTerrainRating(
        leader,
        segment,
        profileType,
        hillyClimbLoad,
      ),
      fieldTerrainRating,
      leaderEnergy: leader.energy,
      leaderForm: leader.rider.form,
      helperCount: helpers.length,
      selectionDifficulty,
      terrain: segment.terrain,
      surface: segment.surface,
    });
    if (canFollow) continue;

    const survivalHelper = [...helpers].sort(
      (first, second) =>
        getLeaderRecoveryHelperPriority(first) -
          getLeaderRecoveryHelperPriority(second) ||
        getLeaderRecoveryHelperStrength(first, segment) -
          getLeaderRecoveryHelperStrength(second, segment) ||
        first.rider.id.localeCompare(second.rider.id),
    )[0];
    clearLeaderRecoveryAssignment(leader, states);
    leader.group = "dropped";
    leader.groupSinceSegment = segmentIndex;
    leader.lostTimeSeconds = Math.max(
      leader.lostTimeSeconds,
      leader.elapsedTimeSeconds - pelotonTime,
    );
    for (const helper of helpers) {
      const staysForSurvival = helper.rider.id === survivalHelper?.rider.id;
      helper.group = staysForSurvival ? "dropped" : "delayed";
      helper.groupSinceSegment = segmentIndex;
      helper.lostTimeSeconds = Math.max(
        0,
        helper.elapsedTimeSeconds - pelotonTime,
      );
      if (staysForSurvival) {
        helper.supportingLeaderId = leader.rider.id;
      }
    }
    if (survivalHelper) leader.leaderRecoveryStatus = "survival";
    if (commentary.length < 4) {
      commentary.push(
        `${leader.rider.name} ne peut plus soutenir le rythme de retour dans la difficulté ; ${survivalHelper?.rider.name ?? "un équipier"} reste à ses côtés tandis que le reste de l’escorte repart vers le leader.`,
      );
    }
  }
}

function hasActiveLeaderRecoverySupport(
  state: RiderState,
  states: Map<string, RiderState>,
) {
  return (
    state.leaderRecoveryStatus !== undefined &&
    getLeaderRecoveryHelpers(state, states).length > 0
  );
}

function isSupportingDetachedLeader(
  state: RiderState,
  states: Map<string, RiderState>,
) {
  if (!state.supportingLeaderId) return false;
  const leader = states.get(state.supportingLeaderId);
  return Boolean(
    leader &&
    leader.leaderRecoveryStatus !== undefined &&
    leader.group === state.group &&
    leader.group !== "abandoned",
  );
}

function getLeaderRecoveryHelperStrength(
  helper: RiderState,
  segment: RaceStageSegment,
) {
  return (
    getStateTerrainRating(helper, segment) * 0.22 +
    helper.rider.ratings.flat * 0.28 +
    helper.rider.ratings.endurance * 0.22 +
    helper.rider.ratings.resistance * 0.18 +
    helper.energy * 0.1
  );
}

function getLeaderRecoveryHelperPriority(helper: RiderState) {
  if (helper.rider.raceDuty === "protector") return 5;
  if (helper.rider.raceDuty === "lieutenant") return 4;
  if (helper.rider.role === "domestique") return 3;
  if (helper.rider.role === "leadout") return 2;
  return 0;
}

function deployLeaderRecoverySupport({
  states,
  segment,
  segmentIndex,
  segmentCount,
  raceProgress,
  profileType,
  hillyClimbLoad,
  protectedRiderId,
  teamGeneralClassificationLeaderRiderIds,
  incidentRiderIds,
  random,
  commentary,
  distanceKm,
  recordPersonalityEvent,
}: {
  states: Map<string, RiderState>;
  segment: RaceStageSegment;
  segmentIndex: number;
  segmentCount: number;
  raceProgress: number;
  profileType: RaceProfileType;
  hillyClimbLoad: number;
  protectedRiderId: string | null;
  teamGeneralClassificationLeaderRiderIds: Set<string>;
  incidentRiderIds: Set<string>;
  random: () => number;
  commentary: string[];
  distanceKm: number;
  recordPersonalityEvent: (event: RacePersonalityEvent) => void;
}) {
  if (segmentIndex >= segmentCount - 1) return;

  const peloton = getStatesInGroup(states, "peloton");
  if (peloton.length === 0) return;
  const pelotonTime = average(peloton.map((state) => state.elapsedTimeSeconds));
  const transferTargetIds = rebalanceLeaderRecoveryAssignments({
    states,
    protectedRiderId,
    teamGeneralClassificationLeaderRiderIds,
    commentary,
  });
  const detachedLeaders = [...states.values()]
    .filter(
      (state) =>
        getStateLeaderRecoveryTargetPriority({
          state,
          protectedRiderId,
          teamGeneralClassificationLeaderRiderIds,
        }) > 0 &&
        (state.group === "delayed" || state.group === "dropped") &&
        (state.groupSinceSegment === segmentIndex ||
          transferTargetIds.has(state.rider.id)) &&
        state.leaderRecoveryStatus === undefined,
    )
    .sort(
      (first, second) =>
        getStateLeaderRecoveryTargetPriority({
          state: second,
          protectedRiderId,
          teamGeneralClassificationLeaderRiderIds,
        }) -
          getStateLeaderRecoveryTargetPriority({
            state: first,
            protectedRiderId,
            teamGeneralClassificationLeaderRiderIds,
          }) || first.rider.id.localeCompare(second.rider.id),
    );
  const fieldTerrainRating = getFrontTerrainRating(
    peloton,
    segment,
    profileType,
    hillyClimbLoad,
  );
  const selectionDifficulty = getSegmentSelectionDifficulty(
    segment,
    profileType,
    hillyClimbLoad,
  );

  for (const leader of detachedLeaders) {
    const eligibleHelperCandidates = [...states.values()]
      .filter((candidate) => {
        const candidatePriority = getLeaderRecoveryHelperPriority(candidate);
        const availableDuty =
          candidate.rider.raceDuty === undefined ||
          candidate.rider.raceDuty === null ||
          candidate.rider.raceDuty === "protector" ||
          candidate.rider.raceDuty === "lieutenant";
        const canReachLeader =
          candidate.group === "peloton" ||
          (candidate.group === leader.group &&
            areFinishersInSameTimeGroup(
              candidate.elapsedTimeSeconds,
              leader.elapsedTimeSeconds,
            ));

        return (
          candidate.rider.id !== leader.rider.id &&
          candidate.rider.teamId === leader.rider.teamId &&
          !teamGeneralClassificationLeaderRiderIds.has(candidate.rider.id) &&
          candidate.energy >= 10 &&
          candidatePriority > 0 &&
          availableDuty &&
          candidate.supportingLeaderId === undefined &&
          candidate.leaderRecoveryStatus === undefined &&
          !incidentRiderIds.has(candidate.rider.id) &&
          canReachLeader
        );
      })
      .sort(
        (first, second) =>
          getLeaderRecoveryHelperPriority(second) -
            getLeaderRecoveryHelperPriority(first) ||
          getLeaderRecoveryHelperStrength(second, segment) -
            getLeaderRecoveryHelperStrength(first, segment) ||
          first.rider.id.localeCompare(second.rider.id),
      );
    const eligibleHelpers = getPreferredGeneralSupportHelpers(
      eligibleHelperCandidates,
    );
    if (eligibleHelpers.length === 0) continue;

    const targetPriority = getStateLeaderRecoveryTargetPriority({
      state: leader,
      protectedRiderId,
      teamGeneralClassificationLeaderRiderIds,
    });
    const teammateTargetPriorities = [...states.values()]
      .filter(
        (candidate) =>
          candidate.rider.id !== leader.rider.id &&
          candidate.rider.teamId === leader.rider.teamId &&
          candidate.group !== "abandoned",
      )
      .map((candidate) =>
        getStateLeaderRecoveryTargetPriority({
          state: candidate,
          protectedRiderId,
          teamGeneralClassificationLeaderRiderIds,
        }),
      )
      .filter((priority) => priority > 0);
    const helperLimit = getLeaderRecoveryHelperLimit({
      targetPriority,
      teammateTargetPriorities,
      availableHelperCount: eligibleHelpers.length,
    });
    const conventionalHelpers = eligibleHelpers.slice(0, helperLimit);
    const volunteeringHelpers = eligibleHelpers.filter(({ rider }) =>
      rider.personalityKey === "solidaire" && !rider.raceDuty,
    );
    const volunteerIds = new Set(volunteeringHelpers.map(({ rider }) => rider.id));
    const volunteerBonus = ({ rider }: RiderState) =>
      volunteerIds.has(rider.id) ? SOLIDAIRE_RECOVERY_HELPER_SCORE_BONUS : 0;
    const helpers = volunteeringHelpers.length
      ? [...eligibleHelpers].sort((first, second) =>
          getLeaderRecoveryHelperPriority(second) - getLeaderRecoveryHelperPriority(first) ||
          (getLeaderRecoveryHelperStrength(second, segment) + volunteerBonus(second)) -
            (getLeaderRecoveryHelperStrength(first, segment) + volunteerBonus(first)) ||
          first.rider.id.localeCompare(second.rider.id),
        ).slice(0, helperLimit)
      : conventionalHelpers;
    const recoveryRoll = random();
    const canFollow = canLeaderFollowRecoveryPace({
      leaderTerrainRating: getStateSelectionTerrainRating(
        leader,
        segment,
        profileType,
        hillyClimbLoad,
      ),
      fieldTerrainRating,
      leaderEnergy: leader.energy,
      leaderForm: leader.rider.form,
      helperCount: helpers.length,
      selectionDifficulty,
      terrain: segment.terrain,
      surface: segment.surface,
    });
    if (!canFollow) {
      const conventionalSurvivalHelper = eligibleHelpers.at(-1)!;
      const survivalHelper = volunteeringHelpers.find((helper) =>
        getLeaderRecoveryHelperPriority(helper) === getLeaderRecoveryHelperPriority(conventionalSurvivalHelper),
      ) ?? conventionalSurvivalHelper;
      const survivalGroupTime = Math.max(
        leader.elapsedTimeSeconds,
        survivalHelper.elapsedTimeSeconds,
      );
      const survivalGroupLostTime = Math.max(
        leader.lostTimeSeconds,
        survivalHelper.lostTimeSeconds,
      );
      leader.leaderRecoveryStatus = "survival";
      leader.elapsedTimeSeconds = survivalGroupTime;
      leader.lostTimeSeconds = survivalGroupLostTime;
      survivalHelper.group = leader.group;
      survivalHelper.groupSinceSegment = segmentIndex;
      survivalHelper.elapsedTimeSeconds = survivalGroupTime;
      survivalHelper.lostTimeSeconds = survivalGroupLostTime;
      survivalHelper.supportingLeaderId = leader.rider.id;
      if (survivalHelper !== conventionalSurvivalHelper) {
        recordPersonalityEvent({
          kind: "recovery_support",
          riderId: survivalHelper.rider.id,
          targetRiderId: leader.rider.id,
          distanceKm,
        });
      }
      const message = `${leader.rider.name} n’a pas les jambes pour soutenir un retour vers le peloton dans cette difficulté ; ${survivalHelper.rider.name} reste avec lui pour limiter les dégâts, les autres équipiers restent disponibles pour le leader.`;
      if (commentary.length >= 4) commentary[3] = message;
      else commentary.push(message);
      continue;
    }

    const groupTime = Math.max(
      leader.elapsedTimeSeconds,
      ...helpers.map((helper) => helper.elapsedTimeSeconds),
    );
    const groupLostTime = Math.max(
      leader.lostTimeSeconds,
      ...helpers.map((helper) => helper.lostTimeSeconds),
    );
    const gapSeconds = Math.max(0, groupTime - pelotonTime);
    const helperStrength = average(
      helpers.map((helper) => getLeaderRecoveryHelperStrength(helper, segment)),
    );
    const successChance = getLeaderRecoverySuccessChance({
      helperCount: helpers.length,
      helperStrength,
      leaderEnergy: leader.energy,
      gapSeconds,
      raceProgress,
      wasDropped:
        leader.group === "dropped" && !incidentRiderIds.has(leader.rider.id),
    });

    leader.leaderRecoveryStatus =
      recoveryRoll < successChance ? "active" : "failed";
    leader.elapsedTimeSeconds = groupTime;
    leader.lostTimeSeconds = groupLostTime;
    for (const helper of helpers) {
      helper.group = leader.group;
      helper.groupSinceSegment = segmentIndex;
      helper.elapsedTimeSeconds = groupTime;
      helper.lostTimeSeconds = groupLostTime;
      helper.supportingLeaderId = leader.rider.id;
      if (volunteerIds.has(helper.rider.id) && !conventionalHelpers.includes(helper)) {
        recordPersonalityEvent({
          kind: "recovery_support",
          riderId: helper.rider.id,
          targetRiderId: leader.rider.id,
          distanceKm,
        });
      }
    }

    const message =
      formatRiderList(helpers) +
      (helpers.length > 1 ? " se relèvent" : " se relève") +
      " pour attendre " +
      leader.rider.name +
      " et organiser son retour dans le peloton.";
    if (commentary.length >= 4) commentary[3] = message;
    else commentary.push(message);
  }
}

function resolveSupportedLeaderRecovery({
  states,
  segment,
  segmentIndex,
  raceProgress,
  random,
  commentary,
}: {
  states: Map<string, RiderState>;
  segment: RaceStageSegment;
  segmentIndex: number;
  raceProgress: number;
  random: () => number;
  commentary: string[];
}) {
  const peloton = getStatesInGroup(states, "peloton");
  if (peloton.length === 0) return;
  const pelotonTime = average(peloton.map((state) => state.elapsedTimeSeconds));
  const leaders = [...states.values()].filter(
    (state) => state.leaderRecoveryStatus !== undefined,
  );

  for (const leader of leaders) {
    const helpers = getLeaderRecoveryHelpers(leader, states);
    if (
      leader.group === "abandoned" ||
      (leader.group !== "delayed" && leader.group !== "dropped") ||
      helpers.length === 0
    ) {
      clearLeaderRecoveryAssignment(leader, states);
      continue;
    }
    if (leader.groupSinceSegment >= segmentIndex) continue;

    const group = [leader, ...helpers];
    const groupTime = Math.max(
      ...group.map((state) => state.elapsedTimeSeconds),
    );
    const gapSeconds = Math.max(0, groupTime - pelotonTime);
    for (const state of group) {
      state.elapsedTimeSeconds = groupTime;
      state.lostTimeSeconds = Math.max(state.lostTimeSeconds, gapSeconds);
    }

    if (leader.leaderRecoveryStatus === "survival") {
      continue;
    }

    if (leader.leaderRecoveryStatus === "failed") {
      if (
        segmentIndex === leader.groupSinceSegment + 1 &&
        commentary.length < 4
      ) {
        commentary.push(
          "Malgré le renfort de ses équipiers, " +
            leader.rider.name +
            " ne parvient pas à réduire l’écart avec le peloton.",
        );
      }
      for (const helper of helpers) {
        helper.group = "delayed";
        helper.groupSinceSegment = segmentIndex;
        helper.lostTimeSeconds = Math.max(
          0,
          helper.elapsedTimeSeconds - pelotonTime,
        );
      }
      clearLeaderRecoveryAssignment(leader, states);
      continue;
    }

    const helperStrength = average(
      helpers.map((helper) => getLeaderRecoveryHelperStrength(helper, segment)),
    );
    const terrainFactor =
      segment.terrain === "climb"
        ? clamp(0.78 - Math.abs(segment.averageGradientPct) / 28, 0.4, 0.72)
        : segment.terrain === "descent"
          ? 1.3
          : 1;
    const recoveredSeconds = Math.min(
      gapSeconds,
      clamp(
        7 + helpers.length * 3 + (helperStrength - 55) * 0.22 + random() * 4,
        4,
        28,
      ) *
        terrainFactor *
        (1 - Math.max(0, raceProgress - 0.8) * 0.35),
    );
    const remainingGapSeconds = Math.max(0, gapSeconds - recoveredSeconds);
    const lateRaceEffortFactor = clamp((raceProgress - 0.7) / 0.3, 0, 1);

    for (const state of group) {
      state.group = "delayed";
      state.elapsedTimeSeconds = pelotonTime + remainingGapSeconds;
      state.lostTimeSeconds = remainingGapSeconds;
      state.lateRecoveryEffortSeconds =
        (state.lateRecoveryEffortSeconds ?? 0) +
        recoveredSeconds * lateRaceEffortFactor;
    }

    if (remainingGapSeconds <= 3) {
      for (const state of group) {
        state.group = "peloton";
        state.groupSinceSegment = segmentIndex;
        state.elapsedTimeSeconds = pelotonTime;
        state.lostTimeSeconds = 0;
        delete state.supportingLeaderId;
      }
      delete leader.leaderRecoveryStatus;
      const message =
        formatRiderList(group) +
        " recollent au peloton grâce au travail des équipiers.";
      if (commentary.length >= 4) commentary[3] = message;
      else commentary.push(message);
    } else if (
      segmentIndex === leader.groupSinceSegment + 1 &&
      commentary.length < 4
    ) {
      commentary.push(
        "Les équipiers de " +
          leader.rider.name +
          " ramènent progressivement leur leader vers le peloton.",
      );
    }
  }
}

function dropStrugglingRiders({
  states,
  segment,
  segmentIndex,
  segmentCount,
  raceDistanceProgress,
  profileType,
  chasePressure,
  hillyClimbLoad,
  random,
  commentary,
}: {
  states: Map<string, RiderState>;
  segment: RaceStageSegment;
  segmentIndex: number;
  segmentCount: number;
  raceDistanceProgress: number;
  profileType: RaceProfileType;
  chasePressure: number;
  hillyClimbLoad: number;
  random: () => number;
  commentary: string[];
}) {
  if (segmentIndex === 0 || segment.terrain === "descent") return;
  const peloton = getStatesInGroup(states, "peloton");

  const isSelectiveTerrain =
    segment.terrain === "climb" || segment.surface === "cobbles";
  if (!isSelectiveTerrain) {
    // Les cassures sur le plat viennent des bordures et incidents dédiés :
    // une simple note de plaine faible ne suffit pas à sortir du peloton.
    return;
  }

  if (peloton.length < 4) {
    const exhaustedRiders = [...peloton]
      .filter((state) => state.energy < ABSOLUTE_EXHAUSTION_ENERGY)
      .sort((first, second) => first.energy - second.energy)
      .slice(0, Math.max(0, peloton.length - 1));

    for (const state of exhaustedRiders) {
      const immediateLossSeconds =
        8 + (ABSOLUTE_EXHAUSTION_ENERGY - state.energy) * 4;
      state.group = "dropped";
      state.groupSinceSegment = segmentIndex;
      state.lostTimeSeconds += immediateLossSeconds;
      state.elapsedTimeSeconds += immediateLossSeconds;
      if (commentary.length < 4) {
        commentary.push(
          `${state.rider.name} n’a plus les réserves nécessaires pour suivre ce petit groupe et reste distancé.`,
        );
      }
    }
    return;
  }

  const selectionDifficulty = getSegmentSelectionDifficulty(
    segment,
    profileType,
    hillyClimbLoad,
  );
  const ranked = [...peloton].sort(
    (first, second) =>
      getStateSelectionTerrainRating(
        second,
        segment,
        profileType,
        hillyClimbLoad,
      ) -
      getStateSelectionTerrainRating(
        first,
        segment,
        profileType,
        hillyClimbLoad,
      ),
  );
  const decisiveClimbProgress =
    segment.terrain === "climb"
      ? clamp((raceDistanceProgress - 0.68) / 0.32, 0, 1)
      : 0;
  const mountainPaceSetterShare =
    profileType === "mountain"
      ? 0.2 - decisiveClimbProgress * 0.12
      : profileType === "hilly"
        ? 0.2 - decisiveClimbProgress * 0.08
        : 0.2;
  const frontRiders = ranked.slice(
    0,
    Math.max(2, Math.ceil(ranked.length * mountainPaceSetterShare)),
  );
  const frontTerrainRating = average(
    frontRiders.map((state) =>
      getStateSelectionTerrainRating(
        state,
        segment,
        profileType,
        hillyClimbLoad,
      ),
    ),
  );
  const frontResistance = average(
    frontRiders.map((state) => state.rider.ratings.resistance),
  );
  const frontEnergy = average(frontRiders.map((state) => state.energy));
  const tolerance =
    segment.surface === "cobbles"
      ? 5.5
      : profileType === "mountain"
        ? 4.5
        : profileType === "hilly"
          ? 6.5
          : 5.5;
  const initialPelotonCohesion = clamp(
    (0.3 - raceDistanceProgress) / 0.3,
    0,
    1,
  );
  const earlyTerrainTolerance =
    initialPelotonCohesion * (profileType === "mountain" ? 5 : 6.5);
  const lateRaceSelectivity =
    clamp((raceDistanceProgress - 0.62) / 0.38, 0, 1) *
    (profileType === "mountain" ? 2.4 : profileType === "hilly" ? 1.4 : 0.8);

  for (const state of peloton) {
    const lateClimbThresholdReduction =
      segment.terrain === "climb" ? decisiveClimbProgress * 0.06 : 0;
    const meaningfulDifficultyThreshold =
      (profileType === "mountain"
        ? 0.58
        : profileType === "hilly"
          ? 0.62
          : 0.68) +
      initialPelotonCohesion * 0.08 -
      lateClimbThresholdReduction;
    const isMeaningfulDifficulty =
      selectionDifficulty >= meaningfulDifficultyThreshold ||
      state.energy < 8;
    if (!isMeaningfulDifficulty) continue;

    const terrainDeficit =
      frontTerrainRating -
      getStateSelectionTerrainRating(
        state,
        segment,
        profileType,
        hillyClimbLoad,
      );
    const secondarySupport =
      Math.max(0, state.rider.ratings.resistance - frontResistance) * 0.12 +
      Math.max(0, state.energy - frontEnergy) * 0.06;
    const leaderProtectionStrength = getLeaderProtectionStrength({
      state,
      states,
      segment,
      segmentIndex,
      segmentCount,
    });
    const leaderProtection =
      isRaceLeaderRole(state.rider.role) ||
      state.rider.generalClassificationProtected === true
        ? 1.5 + leaderProtectionStrength * 22
        : isRaceProtectedRiderRole(state.rider.role)
          ? 0.75 + leaderProtectionStrength * 14
          : 0;
    const freshRiderProtection =
      clamp((state.energy - 24) / 38, 0, 1) *
      (selectionDifficulty < 0.9 ? 3.5 : 1.5);
    const fatiguePenalty = Math.max(0, 22 - state.energy) * 0.12;
    const exceptionalSuperiorityRelief = getExceptionalTeamSuperiorityRelief({
      state,
      peloton,
      segment,
      profileType,
      hillyClimbLoad,
    });
    const collectiveFatiguePenalty =
      Math.max(0, (state.collectiveWorkload ?? 0) - 2) *
      0.45 *
      clamp(selectionDifficulty, 0.55, 1) *
      (0.72 + raceDistanceProgress * 0.55) *
      (1 - exceptionalSuperiorityRelief);
    const effectiveDeficit =
      terrainDeficit -
      secondarySupport -
      leaderProtection -
      freshRiderProtection +
      fatiguePenalty +
      collectiveFatiguePenalty;
    const difficultyTolerance = clamp((0.9 - selectionDifficulty) * 5, 0, 4);
    const ruptureThreshold =
      tolerance +
      difficultyTolerance +
      earlyTerrainTolerance +
      random() * 2.5 -
      lateRaceSelectivity;
    const minimumReserveToFollow = Math.max(
      2.5,
      3 +
        selectionDifficulty * 5 +
        chasePressure * (1 + selectionDifficulty * 3) +
        Math.max(0, terrainDeficit) * 0.12 -
        leaderProtectionStrength * 12 +
        Math.max(0, (state.collectiveWorkload ?? 0) - 5) *
          0.08 *
          (1 - exceptionalSuperiorityRelief) +
        lateRaceSelectivity * 0.8 -
        initialPelotonCohesion * 3,
    );
    const losesContactFromExhaustion =
      state.energy < minimumReserveToFollow &&
      (selectionDifficulty >= 0.55 ||
        state.energy < ABSOLUTE_EXHAUSTION_ENERGY) &&
      random() > 0.08;
    const exceptionalHoldChance = clamp(
      0.07 - Math.max(0, effectiveDeficit - tolerance) * 0.008,
      0.015,
      0.05,
    );
    const exceptionallyHoldsOn =
      effectiveDeficit > ruptureThreshold &&
      effectiveDeficit < 17 &&
      random() < exceptionalHoldChance;
    const wheelFollowingOutcome = getDetachedRiderLatchOutcome({
      riderTerrainRating: getStateSelectionTerrainRating(
        state,
        segment,
        profileType,
        hillyClimbLoad,
      ),
      targetPaceRating: frontTerrainRating,
      resistanceRating: state.rider.ratings.resistance,
      enduranceRating: state.rider.ratings.endurance,
      energy: state.energy,
      form: state.rider.form,
      gapSeconds: Math.max(
        0,
        Math.min(5, effectiveDeficit - ruptureThreshold + 1),
      ),
      targetGroupSize: peloton.length,
      selectionDifficulty,
      terrain: segment.terrain,
      surface: segment.surface,
      isPriorityRider:
        isRaceLeaderRole(state.rider.role) ||
        isRaceProtectedRiderRole(state.rider.role) ||
        state.rider.generalClassificationProtected === true,
    });
    const spendsReserveToHoldWheels =
      !losesContactFromExhaustion &&
      state.energy >= 24 &&
      effectiveDeficit > ruptureThreshold &&
      wheelFollowingOutcome.canLatch;

    if (
      state.energy < ABSOLUTE_EXHAUSTION_ENERGY ||
      losesContactFromExhaustion ||
      (effectiveDeficit > ruptureThreshold &&
        !exceptionallyHoldsOn &&
        !spendsReserveToHoldWheels)
    ) {
      const immediateLossSeconds =
        5 +
        selectionDifficulty * 10 +
        Math.max(0, effectiveDeficit) * (1.8 + selectionDifficulty * 1.7);
      state.group = "dropped";
      state.groupSinceSegment = segmentIndex;
      state.lostTimeSeconds += immediateLossSeconds;
      state.elapsedTimeSeconds += immediateLossSeconds;
      if (commentary.length < 4) {
        commentary.push(
          (state.collectiveWorkload ?? 0) >= 8
            ? `${state.rider.name} se relève après son travail pour l’équipe et bascule parmi les attardés.`
            : state.energy < minimumReserveToFollow ||
                state.energy < ABSOLUTE_EXHAUSTION_ENERGY
              ? `${state.rider.name} n’a plus les réserves pour suivre et bascule parmi les attardés.`
              : segment.surface === "cobbles"
                ? `${state.rider.name} perd le contact sur les pavés et bascule parmi les attardés.`
                : `${state.rider.name} ne tient pas l’allure dans la montée et bascule parmi les attardés.`,
        );
      }
    } else if (spendsReserveToHoldWheels) {
      spendRoadEffort(state, wheelFollowingOutcome.energyCost);
      state.lateRecoveryEffortSeconds =
        (state.lateRecoveryEffortSeconds ?? 0) +
        wheelFollowingOutcome.energyCost * 2;
      if (commentary.length < 4) {
        commentary.push(
          `${state.rider.name} puise dans ses réserves pour accrocher les roues et rester dans le groupe.`,
        );
      }
    } else if (exceptionallyHoldsOn && commentary.length < 4) {
      commentary.push(
        `${state.rider.name} est à la limite mais s’accroche au groupe de tête.`,
      );
    }
  }
}

function maybeLaunchCounterAttack({
  states,
  segmentIndex,
  breakawayGapSeconds,
  chasePressure,
  attackWindow,
  strategy,
  eligibleUnplannedAttackIds,
  random,
  commentary,
  recordPersonalityEvent,
}: {
  states: Map<string, RiderState>;
  segmentIndex: number;
  breakawayGapSeconds: number;
  chasePressure: number;
  attackWindow: DynamicAttackWindow;
  strategy: StageStrategyContext;
  eligibleUnplannedAttackIds: ReadonlySet<string>;
  random: () => number;
  commentary: string[];
  recordPersonalityEvent: (event: RacePersonalityEvent) => void;
}) {
  if (
    attackWindow.opportunity < 0.42 ||
    breakawayGapSeconds < 35 ||
    breakawayGapSeconds > 245 ||
    chasePressure > 0.72
  ) {
    return false;
  }

  const candidate = getStatesInGroup(states, "peloton")
    .filter((state) => {
      const rider = state.rider;
      if (
        !eligibleUnplannedAttackIds.has(rider.id) ||
        strategy.protectedRiderIds.has(rider.id) ||
        isRaceLeaderRole(rider.role) ||
        isRaceSprinterRole(rider.role) ||
        getStateTourWearAttackMultiplier(state) <= 0 ||
        state.energy < 28
      ) {
        return false;
      }
      return (
        hasSpecialAbility(rider, "chase_potato") ||
        hasSpecialAbility(rider, "panache") ||
        rider.role === "free_agent" ||
        (rider.ratings.breakaway >= 66 &&
          getExplosiveAccelerationRating(rider) >= 60)
      );
    })
    .map((state) => {
      const favoriteTier =
        strategy.favoriteTierByTeamId.get(state.rider.teamId) ?? "none";
      return {
        state,
        favoriteTier,
        score:
          getExplosiveAccelerationRating(state.rider) * 0.34 +
          state.rider.ratings.breakaway * 0.36 +
          state.rider.ratings.endurance * 0.12 +
          state.rider.form * 0.1 +
          state.energy * 0.08 +
          (hasSpecialAbility(state.rider, "chase_potato") ? 8 : 0) +
          (hasSpecialAbility(state.rider, "panache") ? 5 : 0) -
          (1 - getStateTourWearAttackMultiplier(state)) * 12 -
          (favoriteTier === "major" ? 16 : favoriteTier === "medium" ? 7 : 0),
      };
    })
    .sort((first, second) => second.score - first.score)[0];

  if (!candidate) return false;

  const baseChance =
    0.08 +
      (candidate.state.rider.role === "free_agent" ? 0.08 : 0) +
      (hasSpecialAbility(candidate.state.rider, "chase_potato") ? 0.17 : 0) +
      (hasSpecialAbility(candidate.state.rider, "panache") ? 0.08 : 0) +
      Math.max(0, candidate.state.rider.form - 72) * 0.006 +
      Math.max(0, attackWindow.opportunity - 0.42) * 0.24 -
      (candidate.favoriteTier === "major"
        ? 0.08
        : candidate.favoriteTier === "medium"
          ? 0.03
          : 0);
  const personality = candidate.state.rider.personalityKey;
  const isFonceur = personality === "fonceur" && !candidate.state.personalityCounterUsed;
  const personalityAdjustment = personality === "calculateur"
    ? attackWindow.opportunity < 0.65 ? -0.08 : -0.03
    : personality === "franc_tireur" ? 0.04 : isFonceur ? FONCEUR_COUNTERATTACK_PROBABILITY : 0;
  const willingness = getStateTourWearAttackMultiplier(candidate.state);
  const launchChance = clamp(baseChance + personalityAdjustment, 0.05, 0.42) * willingness;
  const neutralChance = clamp(baseChance, 0.05, 0.42) * willingness;
  const initiativeRoll = random();
  if (initiativeRoll >= launchChance) {
    if (personality === "calculateur" && initiativeRoll < neutralChance) {
      recordPersonalityEvent({
        kind: "saved_reserves",
        riderId: candidate.state.rider.id,
        distanceKm: attackWindow.atDistanceKm,
      });
    }
    return false;
  }
  const attackStartElapsedTime = candidate.state.elapsedTimeSeconds;
  if (isFonceur && initiativeRoll >= neutralChance) {
    spendRoadEffort(candidate.state, FONCEUR_COUNTERATTACK_ENERGY);
    candidate.state.personalityCounterUsed = true;
    recordPersonalityEvent({
      kind: "seized_counterattack",
      riderId: candidate.state.rider.id,
      distanceKm: attackWindow.atDistanceKm,
    });
  }
  candidate.state.group = "chase";
  candidate.state.groupSinceSegment = segmentIndex;
  candidate.state.elapsedTimeSeconds -= Math.min(
    18,
    breakawayGapSeconds * 0.18,
  );
  followAttackAsOpportunist({
    attacker: candidate.state,
    states,
    eligibleUnplannedAttackIds,
    attackStartElapsedTime,
    distanceKm: attackWindow.atDistanceKm,
    recordPersonalityEvent,
  });
  commentary.push(
    hasSpecialAbility(candidate.state.rider, "chase_potato")
      ? candidate.state.rider.name +
          " profite d’un temps mort et part seul en chasse-patate."
      : candidate.state.rider.name +
          " profite d’un peloton encore attentiste pour tenter de rejoindre la tête.",
  );
  return true;
}

function maybeLaunchDecisiveFavoriteAttack({
  states,
  segment,
  profileType,
  likelyMassSprint,
  automaticAttackInterest,
  hillyClimbLoad,
  attackWindow,
  strategy,
  random,
  commentary,
}: {
  states: Map<string, RiderState>;
  segment: RaceStageSegment;
  profileType: RaceProfileType;
  likelyMassSprint: boolean;
  automaticAttackInterest: number;
  hillyClimbLoad: number;
  attackWindow: DynamicAttackWindow;
  strategy: StageStrategyContext;
  random: () => number;
  commentary: string[];
}) {
  const selectiveTerrain =
    segment.terrain === "climb" || segment.surface === "cobbles";
  if (
    attackWindow.opportunity < 0.46 ||
    (likelyMassSprint && profileType !== "cobbles") ||
    (!selectiveTerrain && profileType !== "hilly")
  ) {
    return false;
  }

  const pelotonStates = getStatesInGroup(states, "peloton");
  const decisiveFavoriteLimit = Math.max(
    strategy.outsiderFavoriteCount,
    Math.min(5, pelotonStates.length),
  );
  const candidate = pelotonStates
    .flatMap((state) => {
      const favoriteRank =
        strategy.favoriteRankByRiderId.get(state.rider.id) ??
        Number.POSITIVE_INFINITY;
      if (
        favoriteRank > decisiveFavoriteLimit ||
        getStateTourWearAttackMultiplier(state) <= 0 ||
        state.energy < 22 ||
        state.decisiveAttackBonus > 0 ||
        state.injuryPerformancePenalty >= 8 ||
        (!isRaceLeaderRole(state.rider.role) &&
          !strategy.protectedRiderIds.has(state.rider.id))
      ) {
        return [];
      }

      const terrainRating = getStateSelectionTerrainRating(
        state,
        segment,
        profileType,
        hillyClimbLoad,
      );
      const challengerInitiative = Math.min(3, (favoriteRank - 1) * 0.45);
      const score =
        terrainRating * 0.34 +
        getExplosiveAccelerationRating(state.rider) * 0.27 +
        state.energy * 0.17 +
        state.rider.ratings.resistance * 0.08 +
        getRiderExperienceRaceBonus(state.rider.careerRaceDays ?? 0) * 2.4 +
        state.raceDayExecutionBonus * 0.55 +
        challengerInitiative +
        (hasSpecialAbility(state.rider, "giclette") ? 5 : 0) +
        (hasSpecialAbility(state.rider, "panache") ? 3 : 0) +
        (getStateTourWearAttackMultiplier(state) - 1) * 12 +
        random() * 5;

      return [{ state, favoriteRank, score, terrainRating }];
    })
    .sort((first, second) => second.score - first.score)[0];

  if (!candidate) return false;

  const launchChance = clamp(
    (0.17 +
      (selectiveTerrain ? 0.11 : 0) +
      Math.max(0, getExplosiveAccelerationRating(candidate.state.rider) - 70) *
        0.007 +
      Math.min(0.08, (candidate.favoriteRank - 1) * 0.012) +
      (hasSpecialAbility(candidate.state.rider, "giclette") ? 0.08 : 0) +
      (hasSpecialAbility(candidate.state.rider, "panache") ? 0.06 : 0) +
      Math.max(0, candidate.state.raceDayExecutionBonus) * 0.012 +
      (attackWindow.remainingDistanceKm <= 12
        ? 0.11
        : attackWindow.remainingDistanceKm <= 24
          ? 0.055
          : 0) +
      Math.max(0, attackWindow.opportunity - 0.46) * 0.22) *
      clamp(automaticAttackInterest, 0.08, 1),
    0.035,
    0.68,
  );
  if (random() >= launchChance * getStateTourWearAttackMultiplier(candidate.state)) return false;

  const timingQuality =
    candidate.terrainRating * 0.38 +
    getExplosiveAccelerationRating(candidate.state.rider) * 0.34 +
    candidate.state.energy * 0.18 +
    candidate.state.rider.ratings.resistance * 0.1;
  candidate.state.decisiveAttackBonus = clamp(
    1.2 +
      Math.max(0, timingQuality - 66) * 0.07 +
      Math.max(0, candidate.state.raceDayExecutionBonus) * 0.22 +
      random() * 1.8,
    1.2,
    4.5,
  );
  candidate.state.decisiveAttackGapPotentialSeconds = clamp(
    4 +
      Math.max(0, attackWindow.opportunity - 0.46) * 16 +
      Math.max(0, 18 - attackWindow.remainingDistanceKm) * 0.38 +
      Math.max(0, timingQuality - 68) * 0.2,
    4,
    profileType === "mountain" ? 36 : 24,
  );
  spendRoadEffort(candidate.state, 3.2 + random() * 2.3);
  commentary.push(
    `${candidate.state.rider.name}, favori n°${candidate.favoriteRank}, refuse d’attendre et place une attaque dans le final.`,
  );
  return true;
}

export function resolveExistingChasers({
  states,
  segmentIndex,
  breakawayGapSeconds,
  chaserGapsAtSegmentStart,
  random,
  commentary,
  recordPelotonCatch,
}: {
  states: Map<string, RiderState>;
  segmentIndex: number;
  breakawayGapSeconds: number;
  chaserGapsAtSegmentStart: ReadonlyMap<string, number>;
  random: () => number;
  commentary: string[];
  recordPelotonCatch?: (riderId: string, rejoined: boolean) => void;
}) {
  const peloton = getStatesInGroup(states, "peloton");
  const pelotonTime = average(peloton.map((state) => state.elapsedTimeSeconds));

  for (const state of getStatesInGroup(states, "chase")) {
    const startGap = chaserGapsAtSegmentStart.get(state.rider.id);
    const justLaunched = state.groupSinceSegment >= segmentIndex;
    // A scheduled attack at the start rode this sector. A dynamic attack
    // launched after the sector times were applied has yet to ride one.
    if (justLaunched && startGap === undefined) continue;

    const bridgeScore = justLaunched
      ? 0
      : state.rider.ratings.breakaway * 0.42 +
        getExplosiveAccelerationRating(state.rider) * 0.34 +
        state.energy * 0.24 +
        (hasSpecialAbility(state.rider, "chase_potato") ? 11 : 0) +
        random() * 10;

    // Contact takes precedence over a bridge roll. If the field overtook the
    // rider in this sector, the solo pace after contact must not create a gap.
    const gapToPelotonSeconds = state.elapsedTimeSeconds - pelotonTime;
    if (peloton.length > 0 && gapToPelotonSeconds >= -SAME_TIME_MAX_GAP_SECONDS) {
      state.groupSinceSegment = segmentIndex;
      const caughtFromAhead =
        (startGap ?? Number.POSITIVE_INFINITY) <= SAME_TIME_MAX_GAP_SECONDS;
      if (gapToPelotonSeconds > SAME_TIME_MAX_GAP_SECONDS && !caughtFromAhead) {
        state.group = "dropped";
        state.lostTimeSeconds = gapToPelotonSeconds;
      } else {
        state.group = "peloton";
        state.elapsedTimeSeconds = pelotonTime;
        state.lostTimeSeconds = 0;
        if (caughtFromAhead) recordPelotonCatch?.(state.rider.id, true);
        const catchCommentary = `${state.rider.name} est repris par le peloton et se replace dans les roues.`;
        if (commentary.length < 4) {
          commentary.push(catchCommentary);
        } else if (justLaunched) {
          const attackIndex = commentary.findIndex((message) =>
            message.includes(state.rider.name) && /attaque/iu.test(message),
          );
          commentary.splice(Math.min(attackIndex < 0 ? 3 : attackIndex + 1, 3), 0, catchCommentary);
        }
      }
      continue;
    }

    if (
      breakawayGapSeconds > 0 &&
      breakawayGapSeconds < 150 &&
      bridgeScore > 77
    ) {
      state.group = "breakaway_2";
      state.groupSinceSegment = segmentIndex;
      state.lostTimeSeconds += 8;
      commentary.push(
        `${state.rider.name} se rapproche de l’échappée, mais reste dans un groupe intercalé.`,
      );
    }
  }
}

function resolveDelayedRiders({
  states,
  segment,
  segmentIndex,
  profileType,
  hillyClimbLoad,
  random,
  commentary,
}: {
  states: Map<string, RiderState>;
  segment: RaceStageSegment;
  segmentIndex: number;
  profileType: RaceProfileType;
  hillyClimbLoad: number;
  random: () => number;
  commentary: string[];
}) {
  const peloton = getStatesInGroup(states, "peloton");
  if (peloton.length === 0) return;

  const pelotonTime = average(peloton.map((state) => state.elapsedTimeSeconds));
  const rejoined: RiderState[] = [];
  const fieldTerrainRating = getFrontTerrainRating(
    peloton,
    segment,
    profileType,
    hillyClimbLoad,
  );

  for (const state of getStatesInGroup(states, "delayed").filter(
    (candidate) =>
      candidate.leaderRecoveryStatus === undefined &&
      candidate.supportingLeaderId === undefined,
  )) {
    if (state.groupSinceSegment >= segmentIndex) continue;

    // Keep one deterministic roll per eligible delayed rider, including when
    // exhaustion now prevents the pursuit, so unrelated race events retain
    // the same seeded chronology across engine versions.
    const recoveryRoll = random();
    const selectionDifficulty = getSegmentSelectionDifficulty(
      segment,
      profileType,
      hillyClimbLoad,
    );
    const gapSeconds = Math.max(0, state.elapsedTimeSeconds - pelotonTime);
    const catchUpScore =
      getStateTerrainRating(state, segment) * 0.45 +
      state.rider.ratings.flat * 0.15 +
      state.rider.ratings.acceleration * 0.15 +
      state.rider.ratings.resistance * 0.15 +
      state.energy * 0.1;
    const pursuit = getDelayedRiderPursuitOutcome({
      riderTerrainRating: getStateSelectionTerrainRating(
        state,
        segment,
        profileType,
        hillyClimbLoad,
      ),
      fieldTerrainRating,
      energy: state.energy,
      selectionDifficulty,
      terrain: segment.terrain,
      surface: segment.surface,
      catchUpScore,
      gapSeconds,
      recoveryRoll,
    });

    if (pursuit.shouldDrop) {
      state.group = "dropped";
      state.groupSinceSegment = segmentIndex;
      state.elapsedTimeSeconds += pursuit.additionalLossSeconds;
      state.lostTimeSeconds += pursuit.additionalLossSeconds;
      continue;
    }

    const remainingGapSeconds = Math.max(
      0,
      gapSeconds - pursuit.recoveredSeconds,
    );

    state.elapsedTimeSeconds = pelotonTime + remainingGapSeconds;
    state.lostTimeSeconds = Math.max(
      0,
      state.lostTimeSeconds - pursuit.recoveredSeconds,
    );
    spendRoadEffort(state, pursuit.energyCost);

    if (remainingGapSeconds <= 3) {
      state.group = "peloton";
      state.groupSinceSegment = segmentIndex;
      state.elapsedTimeSeconds = pelotonTime;
      state.lostTimeSeconds = 0;
      rejoined.push(state);
    }
  }

  if (rejoined.length > 0 && commentary.length < 4) {
    commentary.push(
      `${formatRiderList(rejoined)} recollent au peloton apr\u00e8s leur poursuite.`,
    );
  }
}

export function getDelayedRiderPursuitOutcome({
  riderTerrainRating,
  fieldTerrainRating,
  energy,
  selectionDifficulty,
  terrain,
  surface,
  catchUpScore,
  gapSeconds,
  recoveryRoll,
}: {
  riderTerrainRating: number;
  fieldTerrainRating: number;
  energy: number;
  selectionDifficulty: number;
  terrain: RaceStageSegment["terrain"];
  surface: RaceStageSegment["surface"];
  catchUpScore: number;
  gapSeconds: number;
  recoveryRoll: number;
}) {
  const selectiveTerrain = terrain === "climb" || surface === "cobbles";
  const minimumPursuitEnergy = selectiveTerrain
    ? ABSOLUTE_EXHAUSTION_ENERGY + selectionDifficulty * 4.5
    : 2.5;

  if (energy < minimumPursuitEnergy) {
    return {
      shouldDrop: true,
      recoveredSeconds: 0,
      energyCost: 0,
      additionalLossSeconds: clamp(
        2 +
          selectionDifficulty * 4 +
          (minimumPursuitEnergy - energy) *
            (terrain === "climb" ? 2.2 : 1.2),
        2,
        20,
      ),
    };
  }

  const energyFactor = clamp(
    (energy - minimumPursuitEnergy) /
      Math.max(1, 28 - minimumPursuitEnergy),
    0,
    1,
  );
  const terrainFactor =
    terrain === "climb"
      ? clamp(0.82 - selectionDifficulty * 0.35, 0.32, 0.72)
      : surface === "cobbles"
        ? clamp(0.9 - selectionDifficulty * 0.25, 0.5, 0.8)
        : 1;
  // Closing a gap on selective terrain requires an actual pace advantage.
  // The incident label and spare energy alone do not make a weaker climber
  // faster than the riders setting the pace ahead.
  const relativePaceFactor = selectiveTerrain
    ? clamp((riderTerrainRating - fieldTerrainRating) / 6, 0, 1)
    : 1;
  const recoveredSeconds = Math.min(
    gapSeconds,
    clamp(
      2 + (catchUpScore - 50) * 0.15 + clamp(recoveryRoll, 0, 1) * 4,
      0,
      12,
    ) *
      energyFactor *
      terrainFactor *
      relativePaceFactor,
  );

  return {
    shouldDrop: false,
    recoveredSeconds,
    energyCost: selectiveTerrain && recoveredSeconds > 0
      ? clamp(0.25 + recoveredSeconds * 0.09, 0.25, 1.5)
      : 0,
    additionalLossSeconds: 0,
  };
}

export function getDroppedGroupPursuitOutcome({
  groupSize,
  groupTerrainRating,
  pelotonTerrainRating,
  averageEnergy,
  gapSeconds,
  segmentDistanceKm,
  terrain,
  surface,
  recoveryRoll,
}: {
  groupSize: number;
  groupTerrainRating: number;
  pelotonTerrainRating: number;
  averageEnergy: number;
  gapSeconds: number;
  segmentDistanceKm: number;
  terrain: RaceStageSegment["terrain"];
  surface: RaceStageSegment["surface"];
  recoveryRoll: number;
}) {
  if (
    groupSize < 2 ||
    gapSeconds <= SAME_TIME_MAX_GAP_SECONDS ||
    averageEnergy < 8 ||
    terrain === "climb" ||
    surface === "cobbles"
  ) {
    return { recoveredSeconds: 0, energyCost: 0 };
  }

  const cooperationBonus = Math.min(5.5, Math.log2(groupSize + 1) * 2.1);
  const strengthDifference = groupTerrainRating - pelotonTerrainRating;
  const energyBonus = clamp((averageEnergy - 18) * 0.08, -0.8, 3.2);
  const terrainFactor = terrain === "descent" ? 1.16 : 1;
  const distanceFactor = clamp(segmentDistanceKm / 10, 0.45, 1.5);
  const largeGapFactor = clamp(
    1 - Math.max(0, gapSeconds - 90) / 300,
    0.35,
    1,
  );
  const maximumRecoverySeconds = Math.max(
    0,
    gapSeconds - SAME_TIME_MAX_GAP_SECONDS,
  );
  const recoveredSeconds = Math.min(
    maximumRecoverySeconds,
    clamp(
      1.5 +
        cooperationBonus +
        strengthDifference * 0.18 +
        energyBonus +
        clamp(recoveryRoll, 0, 1) * 2.2,
      0,
      12,
    ) *
      terrainFactor *
      distanceFactor *
      largeGapFactor,
  );

  return {
    recoveredSeconds,
    energyCost:
      recoveredSeconds > 0
        ? clamp(0.35 + recoveredSeconds * 0.09, 0.35, 1.75)
        : 0,
  };
}

function resolveDroppedGroupPursuit({
  states,
  segment,
  segmentIndex,
  profileType,
  hillyClimbLoad,
  droppedGroupsAtSegmentStart,
  commentary,
}: {
  states: Map<string, RiderState>;
  segment: RaceStageSegment;
  segmentIndex: number;
  profileType: RaceProfileType;
  hillyClimbLoad: number;
  droppedGroupsAtSegmentStart: RiderState[][];
  commentary: string[];
}) {
  const peloton = getStatesInGroup(states, "peloton");
  if (peloton.length === 0) return;

  const pelotonTimeSeconds = average(
    peloton.map((state) => state.elapsedTimeSeconds),
  );
  const pelotonTerrainRating = getFrontTerrainRating(
    peloton,
    segment,
    profileType,
    hillyClimbLoad,
  );
  const rejoined: RiderState[] = [];

  for (const startGroup of droppedGroupsAtSegmentStart) {
    const remainingDroppedStates = startGroup.filter(
      (state) => states.get(state.rider.id)?.group === "dropped",
    );
    const currentGroups = splitElapsedRiderGroups(
      remainingDroppedStates,
      DROPPED_GROUP_MAX_GAP_SECONDS,
    );

    for (const group of currentGroups) {
      const groupElapsedTimeSeconds = average(
        group.map((state) => state.elapsedTimeSeconds),
      );
      const gapSeconds = Math.max(
        0,
        groupElapsedTimeSeconds - pelotonTimeSeconds,
      );
      // Une étiquette « attardé » peut subsister après une poursuite, un
      // incident ou une transition de groupe. Dès que l'écart réel rentre dans
      // la fenêtre du peloton, le groupe est officiellement réintégré au lieu
      // d'être affiché par-dessus lui avec un écart nul.
      if (gapSeconds <= SAME_TIME_MAX_GAP_SECONDS) {
        for (const state of group) {
          state.group = "peloton";
          state.groupSinceSegment = segmentIndex;
          state.elapsedTimeSeconds = pelotonTimeSeconds;
          state.lostTimeSeconds = 0;
        }
        rejoined.push(...group);
        continue;
      }
      if (group.length < 2) continue;

      const pursuit = getDroppedGroupPursuitOutcome({
        groupSize: group.length,
        groupTerrainRating: average(
          group.map((state) =>
            getStateSelectionTerrainRating(
              state,
              segment,
              profileType,
              hillyClimbLoad,
            ),
          ),
        ),
        pelotonTerrainRating,
        averageEnergy: average(group.map((state) => state.energy)),
        gapSeconds,
        segmentDistanceKm: segment.distanceKm,
        terrain: segment.terrain,
        surface: segment.surface,
        recoveryRoll:
          hashSeed(
            `${segmentIndex}:${group
              .map((state) => state.rider.id)
              .sort()
              .join(":")}`,
          ) / 0xffff_ffff,
      });
      if (pursuit.recoveredSeconds <= 0) continue;

      const remainingGapSeconds = Math.max(
        0,
        gapSeconds - pursuit.recoveredSeconds,
      );
      for (const state of group) {
        state.elapsedTimeSeconds = Math.max(
          pelotonTimeSeconds,
          state.elapsedTimeSeconds - pursuit.recoveredSeconds,
        );
        state.lostTimeSeconds = Math.max(
          0,
          state.elapsedTimeSeconds - pelotonTimeSeconds,
        );
        spendRoadEffort(state, pursuit.energyCost);
      }

      if (remainingGapSeconds <= SAME_TIME_MAX_GAP_SECONDS) {
        for (const state of group) {
          state.group = "peloton";
          state.groupSinceSegment = segmentIndex;
          state.elapsedTimeSeconds = pelotonTimeSeconds;
          state.lostTimeSeconds = 0;
        }
        rejoined.push(...group);
      }
    }
  }

  if (rejoined.length > 0 && commentary.length < 4) {
    commentary.push(
      `${formatRiderList(rejoined)} recollent au peloton grâce à une poursuite collective bien organisée.`,
    );
  }
}

export function findDroppedRiderIdsCaughtByDelayedGroup({
  delayedGroupSize,
  delayedGroupStartElapsedTimeSeconds,
  delayedGroupEndElapsedTimeSeconds,
  droppedRiders,
}: {
  delayedGroupSize: number;
  delayedGroupStartElapsedTimeSeconds: number;
  delayedGroupEndElapsedTimeSeconds: number;
  droppedRiders: Array<{
    riderId: string;
    startElapsedTimeSeconds: number;
    endElapsedTimeSeconds: number;
  }>;
}) {
  if (delayedGroupSize < 2) return [];

  return droppedRiders
    .filter(
      (rider) =>
        delayedGroupStartElapsedTimeSeconds > rider.startElapsedTimeSeconds &&
        delayedGroupEndElapsedTimeSeconds <=
          rider.endElapsedTimeSeconds + SAME_TIME_MAX_GAP_SECONDS,
    )
    .map((rider) => rider.riderId);
}

export function mergeDetachedGroupsAfterCatch({
  states,
  segment,
  segmentIndex,
  profileType,
  hillyClimbLoad,
  detachedGroupsAtSegmentStart,
  detachedElapsedTimeAtSegmentStartByRiderId,
  commentary,
}: {
  states: Map<string, RiderState>;
  segment: RaceStageSegment;
  segmentIndex: number;
  profileType: RaceProfileType;
  hillyClimbLoad: number;
  detachedGroupsAtSegmentStart: Array<{
    riderIds: Set<string>;
    elapsedTimeSeconds: number;
  }>;
  detachedElapsedTimeAtSegmentStartByRiderId: Map<string, number>;
  commentary: string[];
}) {
  const peloton = getStatesInGroup(states, "peloton");
  const referenceTimeSeconds = peloton.length > 0
    ? average(peloton.map((state) => state.elapsedTimeSeconds))
    : null;

  for (const detachedGroupAtSegmentStart of detachedGroupsAtSegmentStart) {
    const detachedStatesAtSegmentEnd = [...detachedGroupAtSegmentStart.riderIds]
      .map((riderId) => states.get(riderId))
      .filter((state): state is RiderState =>
        Boolean(state?.group === "delayed" || state?.group === "dropped"),
      );
    const detachedGroupsAtSegmentEnd = splitElapsedRiderGroups(
      detachedStatesAtSegmentEnd,
      DROPPED_GROUP_MAX_GAP_SECONDS,
    )
      .filter((group) => group.length >= 2)
      .sort(
        (first, second) =>
          average(first.map((state) => state.elapsedTimeSeconds)) -
          average(second.map((state) => state.elapsedTimeSeconds)),
      );

    for (const detachedGroupAtSegmentEnd of detachedGroupsAtSegmentEnd) {
      const detachedGroupEndElapsedTimeSeconds = average(
        detachedGroupAtSegmentEnd.map((state) => state.elapsedTimeSeconds),
      );
      const caughtRiderIds = findDroppedRiderIdsCaughtByDelayedGroup({
        delayedGroupSize: detachedGroupAtSegmentEnd.length,
        delayedGroupStartElapsedTimeSeconds: average(
          detachedGroupAtSegmentEnd.map((state) =>
            detachedElapsedTimeAtSegmentStartByRiderId.get(state.rider.id) ??
            detachedGroupAtSegmentStart.elapsedTimeSeconds,
          ),
        ),
        delayedGroupEndElapsedTimeSeconds: detachedGroupEndElapsedTimeSeconds,
        droppedRiders: [...detachedElapsedTimeAtSegmentStartByRiderId]
          .map(([riderId, startElapsedTimeSeconds]) => {
            const state = states.get(riderId);
            return state &&
              !detachedGroupAtSegmentStart.riderIds.has(riderId) &&
              (state.group === "delayed" || state.group === "dropped")
              ? {
                  riderId,
                  startElapsedTimeSeconds,
                  endElapsedTimeSeconds: state.elapsedTimeSeconds,
                }
              : null;
          })
          .filter(
            (
              rider,
            ): rider is {
              riderId: string;
              startElapsedTimeSeconds: number;
              endElapsedTimeSeconds: number;
            } => rider !== null,
          ),
      });
      if (caughtRiderIds.length === 0) continue;

      const catchingGroupTerrainRating = getFrontTerrainRating(
        detachedGroupAtSegmentEnd,
        segment,
        profileType,
        hillyClimbLoad,
      );
      const selectionDifficulty = getSegmentSelectionDifficulty(
        segment,
        profileType,
        hillyClimbLoad,
      );
      const physicallyAbleCaughtStates = caughtRiderIds
        .map((riderId) => states.get(riderId))
        .filter((state): state is RiderState => Boolean(state))
        .filter((state) =>
          canLeaderFollowRecoveryPace({
            leaderTerrainRating: getStateSelectionTerrainRating(
              state,
              segment,
              profileType,
              hillyClimbLoad,
            ),
            fieldTerrainRating: catchingGroupTerrainRating,
            leaderEnergy: state.energy,
            leaderForm: state.rider.form,
            helperCount: detachedGroupAtSegmentEnd.length,
            selectionDifficulty,
            terrain: segment.terrain,
            surface: segment.surface,
          }),
        );
      const physicallyAbleCaughtRiderIds = new Set(
        physicallyAbleCaughtStates.map((state) => state.rider.id),
      );
      const caughtStates = physicallyAbleCaughtStates.filter(
        (state) =>
          !state.supportingLeaderId ||
          physicallyAbleCaughtRiderIds.has(state.supportingLeaderId),
      );
      if (caughtStates.length === 0) continue;
      // The catch can shelter a rider for the rest of this sector, but it
      // cannot rewrite the pursuers' own clocks or transfer an incident
      // label to physically dropped riders. Both labels now use the same
      // terrain loss on the following sector.
      for (const state of caughtStates) {
        state.groupSinceSegment = segmentIndex;
        state.elapsedTimeSeconds = Math.max(
          detachedGroupEndElapsedTimeSeconds,
          detachedElapsedTimeAtSegmentStartByRiderId.get(state.rider.id) ?? 0,
        );
        state.lostTimeSeconds = Math.max(
          0,
          state.elapsedTimeSeconds -
            (referenceTimeSeconds ?? detachedGroupEndElapsedTimeSeconds),
        );
      }

      if (commentary.length < 4) {
        commentary.push(
          `${formatRiderList(caughtStates)} ${caughtStates.length > 1 ? "s’intègrent" : "s’intègre"} au groupe retardé qui vient de les reprendre : les deux groupes fusionnent.`,
        );
      }
    }
  }
}

export function resolveNearbyDetachedGroupLatching({
  states,
  segment,
  segmentIndex,
  profileType,
  hillyClimbLoad,
  commentary,
}: {
  states: Map<string, RiderState>;
  segment: RaceStageSegment;
  segmentIndex: number;
  profileType: RaceProfileType;
  hillyClimbLoad: number;
  commentary: string[];
}) {
  const peloton = getStatesInGroup(states, "peloton");
  const pelotonTime = peloton.length
    ? average(peloton.map((state) => state.elapsedTimeSeconds))
    : null;
  const latchableDetachedStates = [...states.values()].filter(
    (state) =>
      (state.group === "delayed" || state.group === "dropped") &&
      state.leaderRecoveryStatus === undefined &&
      state.supportingLeaderId === undefined,
  );
  if (latchableDetachedStates.length === 0) return;
  const selectiveTerrain =
    segment.terrain === "climb" || segment.surface === "cobbles";
  // A lone incident victim already has dedicated recovery mechanics. The
  // broader flat-road latching pass is only useful once real fragmentation
  // appears, which keeps ordinary sprint simulations inexpensive.
  if (!selectiveTerrain && latchableDetachedStates.length < 4) return;
  const selectionDifficulty = getSegmentSelectionDifficulty(
    segment,
    profileType,
    hillyClimbLoad,
  );
  const latchedStates: RiderState[] = [];
  const maximumIterations = Math.min(24, latchableDetachedStates.length);

  for (let iteration = 0; iteration < maximumIterations; iteration += 1) {
    const currentPeloton = getStatesInGroup(states, "peloton");
    const detachedGroups = splitElapsedRiderGroups(
      [...states.values()].filter(
        (state) =>
          (state.group === "delayed" || state.group === "dropped") &&
          state.leaderRecoveryStatus === undefined &&
          state.supportingLeaderId === undefined,
      ),
      DROPPED_GROUP_MAX_GAP_SECONDS,
    );
    const orderedGroups = [
      ...(currentPeloton.length > 0 ? [currentPeloton] : []),
      ...detachedGroups,
    ].sort(
      (first, second) =>
        average(first.map((state) => state.elapsedTimeSeconds)) -
        average(second.map((state) => state.elapsedTimeSeconds)),
    );
    let mergedThisIteration = false;

    for (let groupIndex = 1; groupIndex < orderedGroups.length; groupIndex += 1) {
      const frontGroup = orderedGroups[groupIndex - 1];
      const rearGroup = orderedGroups[groupIndex];
      const frontTime = average(
        frontGroup.map((state) => state.elapsedTimeSeconds),
      );
      const rearTime = average(
        rearGroup.map((state) => state.elapsedTimeSeconds),
      );
      const gapSeconds = Math.max(0, rearTime - frontTime);
      const targetPaceRating = getFrontTerrainRating(
        frontGroup,
        segment,
        profileType,
        hillyClimbLoad,
      );
      const outcomes = new Map(
        rearGroup.map((state) => [
          state.rider.id,
          getDetachedRiderLatchOutcome({
            riderTerrainRating: getStateSelectionTerrainRating(
              state,
              segment,
              profileType,
              hillyClimbLoad,
            ),
            targetPaceRating,
            resistanceRating: state.rider.ratings.resistance,
            enduranceRating: state.rider.ratings.endurance,
            energy: state.energy,
            form: state.rider.form,
            gapSeconds,
            targetGroupSize: frontGroup.length,
            selectionDifficulty,
            terrain: segment.terrain,
            surface: segment.surface,
            isPriorityRider:
              isRaceLeaderRole(state.rider.role) ||
              isRaceProtectedRiderRole(state.rider.role) ||
              state.rider.generalClassificationProtected === true,
          }),
        ]),
      );
      const physicallyAbleIds = new Set(
        rearGroup
          .filter((state) => outcomes.get(state.rider.id)?.canLatch)
          .map((state) => state.rider.id),
      );
      const frontRiderIds = new Set(
        frontGroup.map((state) => state.rider.id),
      );
      const followers = rearGroup.filter(
        (state) =>
          physicallyAbleIds.has(state.rider.id) &&
          (!state.supportingLeaderId ||
            physicallyAbleIds.has(state.supportingLeaderId) ||
            frontRiderIds.has(state.supportingLeaderId)),
      );
      if (followers.length === 0) continue;

      const targetIsPeloton = frontGroup.some((state) => state.group === "peloton");
      for (const state of followers) {
        if (state.leaderRecoveryStatus !== undefined) {
          clearLeaderRecoveryAssignment(state, states);
        }
      }
      for (const state of followers) {
        const outcome = outcomes.get(state.rider.id)!;
        // Sharing wheels does not change the cause of detachment. Only an
        // actual return to the peloton clears the detached state.
        if (targetIsPeloton) state.group = "peloton";
        state.groupSinceSegment = segmentIndex;
        state.elapsedTimeSeconds = frontTime;
        state.lostTimeSeconds =
          targetIsPeloton || pelotonTime === null
            ? 0
            : Math.max(0, frontTime - pelotonTime);
        spendRoadEffort(state, outcome.energyCost);
        state.lateRecoveryEffortSeconds =
          (state.lateRecoveryEffortSeconds ?? 0) +
          Math.max(1, gapSeconds) *
            (segment.terrain === "climb" ? 0.7 : 0.45);
        delete state.supportingLeaderId;
        delete state.grupettoStatus;
        delete state.grupettoPacePressure;
      }
      latchedStates.push(...followers);
      mergedThisIteration = true;
      break;
    }

    if (!mergedThisIteration) break;
  }

  if (latchedStates.length > 0 && commentary.length < 4) {
    const uniqueLatchedStates = [
      ...new Map(
        latchedStates.map((state) => [state.rider.id, state]),
      ).values(),
    ];
    commentary.push(
      `${formatRiderList(uniqueLatchedStates)} ${uniqueLatchedStates.length > 1 ? "font l’effort pour prendre les roues du groupe qui les précède" : "fait l’effort pour prendre les roues du groupe qui le précède"}.`,
    );
  }
}

export function canRiderStayInGrupetto({
  riderTerrainRating,
  grupettoPaceRating,
  resistanceRating,
  enduranceRating,
  energy,
  form,
  selectionDifficulty,
}: {
  riderTerrainRating: number;
  grupettoPaceRating: number;
  resistanceRating: number;
  enduranceRating: number;
  energy: number;
  form: number;
  selectionDifficulty: number;
}) {
  if (energy < 2.5) return false;

  const staminaRating = resistanceRating * 0.55 + enduranceRating * 0.45;
  const sustainableDeficit = clamp(
    8.5 -
      selectionDifficulty * 1.6 +
      (staminaRating - 60) * 0.09 +
      (form - 70) * 0.045 +
      Math.min(40, energy) * 0.055,
    5.5,
    15,
  );

  return grupettoPaceRating - riderTerrainRating <= sustainableDeficit;
}

export function getGrupettoLossMultiplier({
  groupSize,
  terrain,
  surface,
  pacePressure,
}: {
  groupSize: number;
  terrain: RaceStageSegment["terrain"];
  surface: RaceStageSegment["surface"];
  pacePressure: number;
}) {
  if (groupSize < 4) return 1;

  const baseMultiplier =
    terrain === "climb" ? 0.95 : surface === "cobbles" ? 0.94 : 0.9;
  const cooperationGain = Math.min(0.09, Math.log2(groupSize) * 0.018);
  const deadlineEffortGain = clamp(pacePressure, 0, 1) * 0.035;
  return clamp(
    baseMultiplier - cooperationGain - deadlineEffortGain,
    0.8,
    0.97,
  );
}

function canVolunteerForPersonalityRelay({ rider, supportingLeaderId }: RiderState) {
  return rider.personalityKey === "cooperatif" &&
    (!rider.raceDuty || rider.raceDuty === "breakaway_candidate") &&
    !isRaceProtectionRole(rider.role) &&
    !rider.generalClassificationProtected &&
    !supportingLeaderId;
}

function organizeGrupetto({
  states,
  segment,
  segmentIndex,
  segmentCount,
  raceProgress,
  profileType,
  hillyClimbLoad,
  commentary,
  distanceKm,
  recordPersonalityEvent,
}: {
  states: Map<string, RiderState>;
  segment: RaceStageSegment;
  segmentIndex: number;
  segmentCount: number;
  raceProgress: number;
  profileType: RaceProfileType;
  hillyClimbLoad: number;
  commentary: string[];
  distanceKm: number;
  recordPersonalityEvent: (event: RacePersonalityEvent) => void;
}) {
  for (const state of states.values()) {
    if (
      state.grupettoStatus === "active" &&
      state.group !== "delayed" &&
      state.group !== "dropped"
    ) {
      state.grupettoStatus = undefined;
      state.grupettoPacePressure = undefined;
    }
  }

  if (
    segmentCount < 3 ||
    raceProgress < 0.16 ||
    (profileType !== "mountain" &&
      profileType !== "mixed" &&
      profileType !== "hilly" &&
      profileType !== "cobbles")
  ) {
    return;
  }

  const peloton = getStatesInGroup(states, "peloton");
  if (peloton.length === 0) return;
  const pelotonTime = average(
    peloton.map((state) => state.elapsedTimeSeconds),
  );
  const frontTerrainRating = getFrontTerrainRating(
    peloton,
    segment,
    profileType,
    hillyClimbLoad,
  );
  const selectionDifficulty = getSegmentSelectionDifficulty(
    segment,
    profileType,
    hillyClimbLoad,
  );
  const minimumGapSeconds =
    profileType === "mountain"
      ? 75
      : profileType === "mixed"
        ? 90
        : 105;
  const detachedStates = [...states.values()].filter(
    (state) =>
      (state.group === "delayed" || state.group === "dropped") &&
      state.elapsedTimeSeconds - pelotonTime >= minimumGapSeconds,
  );
  const existingMembers = detachedStates.filter(
    (state) => state.grupettoStatus === "active",
  );
  const existingMemberIds = new Set(
    existingMembers.map((state) => state.rider.id),
  );
  const candidateStates = detachedStates.filter((state) => {
    if (state.grupettoStatus === "dropped") return false;
    if (state.grupettoStatus === "active") return true;
    const terrainRating = getStateSelectionTerrainRating(
      state,
      segment,
      profileType,
      hillyClimbLoad,
    );
    const sprinterAllowance = isRaceSprinterRole(state.rider.role) ? 3.5 : 0;
    return (
      terrainRating + sprinterAllowance <= frontTerrainRating - 7 ||
      state.energy < 16
    );
  });
  const candidateIds = new Set(
    candidateStates.map((state) => state.rider.id),
  );

  for (const helper of detachedStates) {
    if (
      helper.supportingLeaderId &&
      candidateIds.has(helper.supportingLeaderId) &&
      !candidateIds.has(helper.rider.id)
    ) {
      candidateStates.push(helper);
      candidateIds.add(helper.rider.id);
    }
  }

  const formationWindowSeconds = clamp(
    28 + segment.distanceKm * 1.5,
    38,
    62,
  );
  const candidateGroups = splitElapsedRiderGroups(
    candidateStates,
    formationWindowSeconds,
  ).sort((first, second) => {
    const activeDifference =
      second.filter((state) => existingMemberIds.has(state.rider.id)).length -
      first.filter((state) => existingMemberIds.has(state.rider.id)).length;
    if (activeDifference !== 0) return activeDifference;
    if (second.length !== first.length) return second.length - first.length;
    return (
      average(second.map((state) => state.elapsedTimeSeconds)) -
      average(first.map((state) => state.elapsedTimeSeconds))
    );
  });
  const selectedGroup = candidateGroups[0] ?? [];
  const minimumGroupSize = existingMembers.length > 0 ? 3 : 5;

  if (selectedGroup.length < minimumGroupSize) {
    for (const member of existingMembers) {
      member.grupettoStatus = "dropped";
      member.grupettoPacePressure = undefined;
    }
    return;
  }

  const orderedTerrainRatings = selectedGroup
    .map((state) =>
      getStateSelectionTerrainRating(
        state,
        segment,
        profileType,
        hillyClimbLoad,
      ),
    )
    .sort((first, second) => first - second);
  const grupettoPaceRating =
    orderedTerrainRatings[
      Math.floor((orderedTerrainRatings.length - 1) * 0.68)
    ] ?? frontTerrainRating;
  const physicallyAbleStates = selectedGroup.filter((state) =>
    canRiderStayInGrupetto({
      riderTerrainRating: getStateSelectionTerrainRating(
        state,
        segment,
        profileType,
        hillyClimbLoad,
      ),
      grupettoPaceRating,
      resistanceRating: state.rider.ratings.resistance,
      enduranceRating: state.rider.ratings.endurance,
      energy: state.energy,
      form: state.rider.form,
      selectionDifficulty,
    }),
  );
  const physicallyAbleIds = new Set(
    physicallyAbleStates.map((state) => state.rider.id),
  );
  const viableMembers = physicallyAbleStates.filter(
    (state) =>
      !state.supportingLeaderId ||
      physicallyAbleIds.has(state.supportingLeaderId),
  );
  const viableMemberIds = new Set(
    viableMembers.map((state) => state.rider.id),
  );
  const droppedMembers = existingMembers.filter(
    (state) => !viableMemberIds.has(state.rider.id),
  );

  for (const member of droppedMembers) {
    member.grupettoStatus = "dropped";
    member.grupettoPacePressure = undefined;
  }
  if (viableMembers.length < minimumGroupSize) return;

  const orderedTimes = viableMembers
    .map((state) => state.elapsedTimeSeconds)
    .sort((first, second) => first - second);
  const slowestTime = orderedTimes.at(-1) ?? pelotonTime;
  const fastestTime = orderedTimes[0] ?? slowestTime;
  const cooperationRecoverySeconds =
    existingMembers.length >= 3
      ? Math.min(8, Math.max(0, slowestTime - fastestTime) * 0.35)
      : 0;
  const extraRelayers = existingMembers.length >= 3 && segment.terrain !== "descent"
    ? viableMembers
      .filter((state) => canVolunteerForPersonalityRelay(state) && state.energy >= 24 &&
        state.grupettoStatus === "active")
      .sort((first, second) => second.energy - first.energy || first.rider.id.localeCompare(second.rider.id))
      .slice(0, 2)
    : [];
  const extraRecoverySeconds = Math.min(
    extraRelayers.length * 0.65,
    Math.max(0, slowestTime - pelotonTime - minimumGapSeconds - cooperationRecoverySeconds),
  );
  if (extraRecoverySeconds > 0) {
    for (const relayer of extraRelayers) {
      spendRoadEffort(relayer, 0.25);
      recordPersonalityEvent({ kind: "cooperative_relay", riderId: relayer.rider.id, distanceKm });
    }
  }
  const grupettoTime = slowestTime - cooperationRecoverySeconds - extraRecoverySeconds;
  const projectedWinnerTime = pelotonTime / Math.max(0.16, raceProgress);
  const projectedAllowance = getStageTimeLimitAllowanceSeconds({
    winnerElapsedTimeSeconds: projectedWinnerTime,
    profileType,
    stageType: "road",
  });
  const safeGapTarget = projectedAllowance * raceProgress * 0.9;
  const grupettoGap = Math.max(0, grupettoTime - pelotonTime);
  const pacePressure = clamp(
    0.32 +
      (grupettoGap - safeGapTarget) /
        Math.max(120, safeGapTarget * 0.3),
    0.2,
    1,
  );
  const wasAlreadyFormed = existingMembers.length >= 3;

  for (const member of viableMembers) {
    const wasActive = member.grupettoStatus === "active";
    member.group = "dropped";
    member.groupSinceSegment = segmentIndex;
    member.elapsedTimeSeconds = grupettoTime;
    member.lostTimeSeconds = grupettoGap;
    member.grupettoStatus = "active";
    member.grupettoPacePressure = pacePressure;
    if (wasActive) {
      spendRoadEffort(member, 0.15 + pacePressure * 0.35);
    }
  }

  if (!wasAlreadyFormed && commentary.length < 4) {
    commentary.push(
      `Un grupetto de ${viableMembers.length} coureurs se forme loin des meilleurs et règle son allure pour rester dans les délais.`,
    );
  }
  if (droppedMembers.length > 0 && commentary.length < 4) {
    commentary.push(
      `${formatRiderList(droppedMembers)} ${droppedMembers.length > 1 ? "lâchent" : "lâche"} le grupetto et risquent désormais de terminer hors délais.`,
    );
  }
}

function maybeSplitBreakaway({
  states,
  segment,
  segmentIndex,
  random,
  commentary,
}: {
  states: Map<string, RiderState>;
  segment: RaceStageSegment;
  segmentIndex: number;
  random: () => number;
  commentary: string[];
}) {
  const breakaway = getStatesInGroup(states, "breakaway");
  if (
    segmentIndex < 3 ||
    breakaway.length < 3 ||
    getStatesInGroup(states, "breakaway_2").length > 0
  ) {
    return;
  }

  const selectiveTerrain =
    segment.terrain === "climb" || segment.surface === "cobbles";
  const tiredRiders = breakaway.filter((state) => state.energy < 24);

  if (tiredRiders.length === 0 && (!selectiveTerrain || random() > 0.42)) {
    return;
  }

  const splitCount = Math.min(2, Math.max(1, Math.floor(breakaway.length / 3)));
  const detached = [...breakaway]
    .sort(
      (first, second) =>
        first.energy +
        getStateTerrainRating(first, segment) * 0.45 -
        (second.energy + getStateTerrainRating(second, segment) * 0.45),
    )
    .slice(0, splitCount);

  for (const state of detached) {
    state.group = "breakaway_2";
    state.groupSinceSegment = segmentIndex;
    state.lostTimeSeconds += 10 + random() * 14;
  }

  commentary.push(
    `${formatRiderList(detached)} lâchent prise : l’échappée se scinde en deux groupes.`,
  );
}

function promoteSecondaryBreakawayWhenNeeded(
  states: Map<string, RiderState>,
  segmentIndex: number,
) {
  if (getStatesInGroup(states, "breakaway").length > 0) {
    return;
  }

  const secondary = getStatesInGroup(states, "breakaway_2").sort(
    (first, second) => second.energy - first.energy,
  );
  // Tant que ce groupe roule encore devant le peloton, son meilleur élément
  // devient la nouvelle référence de l'échappée, même épuisé. Le reclasser
  // « dropped » uniquement à cause de son énergie créerait un attardé situé
  // devant le peloton. Il ne basculera derrière qu'au moment réel de la reprise.
  const newLeader = secondary[0];

  if (newLeader) {
    const promotedGapSeconds = Math.max(0, newLeader.lostTimeSeconds);
    for (const state of secondary) {
      state.lostTimeSeconds = Math.max(
        0,
        state.lostTimeSeconds - promotedGapSeconds,
      );
    }
    newLeader.group = "breakaway";
    newLeader.groupSinceSegment = segmentIndex;
    newLeader.lostTimeSeconds = 0;
  }
}

/**
 * Invariant central de chronologie : le statut détaché est dérivé de l'horloge,
 * jamais l'inverse. Toute transition (attaque avortée, incident, soutien ou
 * grupetto) repasse ici avant la publication du snapshot officiel.
 */
export function reconcileDetachedRoadGroupsWithPeloton(
  states: Map<string, RiderState>,
  segmentIndex: number,
  segment: RaceStageSegment,
  secondaryBreakawayAheadAtSegmentStart: ReadonlySet<string>,
  incidents: RaceIncident[],
  recordPelotonCatch?: (riderId: string, rejoined: boolean) => void,
) {
  const peloton = getStatesInGroup(states, "peloton");
  if (peloton.length === 0) return;
  const pelotonTimeSeconds = average(
    peloton.map((state) => state.elapsedTimeSeconds),
  );

  // An intercalated group can cross the peloton's clock during a long sector.
  // Once caught on nonselective terrain, a rider able to follow shares its pace.
  for (const state of getStatesInGroup(states, "breakaway_2")) {
    const gapSeconds = state.elapsedTimeSeconds - pelotonTimeSeconds;
    if (gapSeconds < -SAME_TIME_MAX_GAP_SECONDS) continue;

    const startedAhead = secondaryBreakawayAheadAtSegmentStart.has(state.rider.id);
    const canRejoinAfterCatch =
      startedAhead &&
      segment.terrain !== "climb" &&
      segment.surface !== "cobbles" &&
      state.energy >= ABSOLUTE_EXHAUSTION_ENERGY &&
      !incidents.some((incident) => incident.riderIds.includes(state.rider.id));
    state.group = gapSeconds <= SAME_TIME_MAX_GAP_SECONDS || canRejoinAfterCatch
      ? "peloton"
      : "dropped";
    state.groupSinceSegment = segmentIndex;
    if (state.group === "peloton") {
      state.elapsedTimeSeconds = pelotonTimeSeconds;
      state.lostTimeSeconds = 0;
    } else {
      state.lostTimeSeconds = gapSeconds;
    }
    if (startedAhead) recordPelotonCatch?.(state.rider.id, state.group === "peloton");
  }

  for (const state of states.values()) {
    if (state.group !== "delayed" && state.group !== "dropped") continue;
    const gapSeconds = state.elapsedTimeSeconds - pelotonTimeSeconds;
    if (gapSeconds > SAME_TIME_MAX_GAP_SECONDS) {
      state.lostTimeSeconds = Math.max(0, gapSeconds);
      continue;
    }

    if (state.leaderRecoveryStatus !== undefined) {
      clearLeaderRecoveryAssignment(state, states);
    }
    state.group = "peloton";
    state.groupSinceSegment = segmentIndex;
    state.elapsedTimeSeconds = pelotonTimeSeconds;
    state.lostTimeSeconds = 0;
    delete state.supportingLeaderId;
    delete state.grupettoStatus;
    delete state.grupettoPacePressure;
  }
}

export function getRoadCrashRiskProfile({
  segment,
  weather,
  finalMassSprint = false,
  pelotonSize = 0,
}: {
  segment: Pick<RaceStageSegment, "terrain" | "surface">;
  weather: RaceWeather;
  finalMassSprint?: boolean;
  pelotonSize?: number;
}) {
  // Climbs are never crash zones, even on wet cobbles or at the finish.
  if (segment.terrain === "climb") {
    return { individualCrashProbability: 0, massCrashProbability: 0 };
  }

  const rainCrashRisk = getRaceWeatherCrashRiskBonus(weather);

  if (finalMassSprint) {
    const densityRisk = clamp(
      (pelotonSize - FINAL_MASS_SPRINT_CRASH_MINIMUM_RIDERS) * 0.0005,
      0,
      0.025,
    );

    return {
      individualCrashProbability: 0,
      massCrashProbability:
        pelotonSize >= FINAL_MASS_SPRINT_CRASH_MINIMUM_RIDERS &&
        segment.terrain === "flat" &&
        segment.surface === "asphalt"
          ? clamp(0.055 + densityRisk + rainCrashRisk * 0.35, 0, 0.11)
          : 0,
    };
  }

  // About +15% on dry roads outside climbs; the larger increase is reserved
  // for the one final mass-sprint draw, not every segment of a sprint race.
  const terrainMultiplier =
    segment.terrain === "descent"
      ? 1.25
      : segment.surface === "cobbles"
        ? 1.35
        : 1;

  return {
    individualCrashProbability:
      (0.0115 + rainCrashRisk * 0.14) * terrainMultiplier,
    massCrashProbability: (0.004 + rainCrashRisk * 0.07) * terrainMultiplier,
  };
}

export function getNailLayerPursuitTargets<T extends {
  rider: { id: string; teamId: string };
  group: string;
  elapsedTimeSeconds: number;
}>(
  states: readonly T[],
  holder: T,
  pelotonChaseWorkerIds: ReadonlySet<string>,
) {
  return states.filter((state) =>
    state.rider.teamId !== holder.rider.teamId &&
    state.elapsedTimeSeconds > holder.elapsedTimeSeconds + 0.5 &&
    (state.group === "chase" || state.group === "breakaway_2" ||
      state.group === "peloton" && pelotonChaseWorkerIds.has(state.rider.id)),
  );
}

function maybeCreateRaceIncident({
  states,
  segment,
  segmentIndex,
  segmentCount,
  weather,
  protectedRiderId,
  random,
  finalMassSprint = false,
  prudentCrashRoll,
  onPrudentAvoidedCrash,
}: {
  states: Map<string, RiderState>;
  segment: RaceStageSegment;
  segmentIndex: number;
  segmentCount: number;
  weather: RaceWeather;
  protectedRiderId: string | null;
  random: () => number;
  finalMassSprint?: boolean;
  prudentCrashRoll?: (riderId: string) => number;
  onPrudentAvoidedCrash?: (riderId: string) => void;
}): {
  incident: RaceIncident;
  abandonments: RaceAbandonment[];
  injuries: RaceInjury[];
  commentary: string;
} | null {
  const isFinalSegment = segmentIndex === segmentCount - 1;
  if (
    finalMassSprint
      ? !isFinalSegment
      : segmentIndex < 2 || segmentIndex >= segmentCount - 1
  ) {
    return null;
  }

  const activeStates = [...states.values()].filter(
    (state) => state.group !== "dropped" && state.group !== "abandoned",
  );
  if (activeStates.length === 0) return null;

  const peloton = getStatesInGroup(states, "peloton");
  const incidentRoll = random();
  const rainCrashRisk = getRaceWeatherCrashRiskBonus(weather);
  const crashRisk = getRoadCrashRiskProfile({
    segment,
    weather,
    finalMassSprint,
    pelotonSize: peloton.length,
  });
  const punctureThreshold = finalMassSprint
    ? 0
    : (segment.surface === "cobbles" ? 0.105 : 0.065) + rainCrashRisk * 0.25;
  const individualCrashThreshold =
    punctureThreshold + crashRisk.individualCrashProbability;
  const massCrashThreshold =
    individualCrashThreshold + crashRisk.massCrashProbability;
  const crosswindRisk = finalMassSprint
    ? 0
    : getRaceCrosswindIncidentRisk(weather, segment.terrain === "flat");
  const crosswindThreshold = massCrashThreshold + crosswindRisk;

  let type: RaceIncidentType;
  if (incidentRoll < punctureThreshold) {
    type = "puncture";
  } else if (incidentRoll < individualCrashThreshold) {
    type = "crash_individual";
  } else if (incidentRoll < massCrashThreshold) {
    type = "crash_mass";
  } else if (incidentRoll < crosswindThreshold) {
    type = "crosswind";
  } else {
    return null;
  }

  if ((type === "crosswind" || type === "crash_mass") && peloton.length < 4) {
    return null;
  }
  if (
    (type === "crash_individual" || type === "crash_mass") &&
    activeStates.length <= 1
  ) {
    return null;
  }
  let affected: RiderState[];

  if (type === "crash_mass" || type === "crosswind") {
    const candidates = peloton;
    const maximumAffectedCount = Math.max(1, candidates.length - 1);
    const finalSprintMaximumAffectedCount = Math.min(
      12,
      Math.max(4, Math.ceil(candidates.length * 0.14)),
    );
    const finalSprintAffectedCount =
      4 +
      Math.floor(random() * Math.max(1, finalSprintMaximumAffectedCount - 3));
    const affectedCount = Math.min(
      maximumAffectedCount,
      type === "crash_mass"
        ? finalMassSprint
          ? finalSprintAffectedCount
          : 3 + Math.floor(random() * 4)
        : 2 + Math.floor(random() * 4),
    );

    const holdingScoreByRiderId = new Map(
      candidates.map((state) => [
        state.rider.id,
        type === "crosswind"
          ? getCrosswindHoldingScore(state, candidates, protectedRiderId) +
            random() * 7
          : finalMassSprint
            ? random() * 55 -
              (state.rider.ratings.sprint * 0.25 +
                state.rider.ratings.acceleration * 0.15 +
                (isRaceSprinterRole(state.rider.role) ? 15 : 0) +
                (state.rider.role === "leadout" ? 12 : 0)) +
              getDesignatedProtectionBonus(state, candidates) * 0.3
            : state.rider.ratings.flat * 0.55 +
              state.rider.ratings.resistance * 0.45 +
              getDesignatedProtectionBonus(state, candidates) +
              random() * 10,
      ]),
    );
    affected = [...candidates]
      .sort(
        (first, second) =>
          (holdingScoreByRiderId.get(first.rider.id) ?? 0) -
          (holdingScoreByRiderId.get(second.rider.id) ?? 0),
      )
      .slice(0, affectedCount);
  } else if (type === "crash_individual") {
    affected = [
      activeStates
        .map((state) => ({
          state,
          exposure:
            random() * 20 - getDesignatedProtectionBonus(state, activeStates),
        }))
        .sort((first, second) => second.exposure - first.exposure)[0].state,
    ];
  } else {
    affected = [activeStates[Math.floor(random() * activeStates.length)]];
  }

  const crashVictim = affected[0];
  if (
    type === "crash_individual" &&
    weather.isWet &&
    (segment.terrain === "descent" || segment.surface === "cobbles") &&
    crashVictim.rider.personalityKey === "prudent" &&
    prudentCrashRoll &&
    prudentCrashRoll(crashVictim.rider.id) < PRUDENT_WET_CRASH_AVOIDANCE
  ) {
    onPrudentAvoidedCrash?.(crashVictim.rider.id);
    return null;
  }

  if (
    segment.surface === "cobbles" &&
    (type === "crash_individual" || type === "crash_mass")
  ) {
    affected = affected.filter((state) => {
      const hasCyclocrossman = hasSpecialAbility(state.rider, "cyclocrossman");
      if (!hasCyclocrossman) return true;

      return !doesCyclocrossmanAvoidCobbledCrash({
        hasCyclocrossman,
        isCobbled: true,
        roll: random(),
      });
    });
    if (affected.length === 0) return null;
  }

  const abandonments: RaceAbandonment[] = [];
  const injuries: RaceInjury[] = [];

  for (const state of affected) {
    let timeLossSeconds: number;

    if (type === "puncture") {
      state.energy = clamp(state.energy - 1.5, 0, 100);
      timeLossSeconds = 12 + random() * 12;
    } else if (type === "crosswind") {
      state.energy = clamp(state.energy - 2.5, 0, 100);
      timeLossSeconds = 9 + random() * 10;
    } else {
      state.energy = clamp(
        state.energy - (type === "crash_mass" ? 6 : 4),
        0,
        100,
      );
      timeLossSeconds = finalMassSprint
        ? 0
        : (type === "crash_mass" ? 18 : 14) + random() * 16;
      if (finalMassSprint) {
        state.finalSprintCrashFinishPenalty = Math.max(
          state.finalSprintCrashFinishPenalty,
          32 + random() * 14,
        );
      }
    }

    if (type === "puncture") {
      timeLossSeconds = reduceMechanicalIncidentTimeLoss(
        timeLossSeconds,
        state.rider.mechanicalIncidentTimeReductionPct ?? 0,
      );
    }

    state.lostTimeSeconds += timeLossSeconds;
    state.elapsedTimeSeconds += timeLossSeconds;

    const crashMedicalResult =
      type === "crash_individual" || type === "crash_mass"
        ? maybeCreateCrashMedicalResult(state, segmentIndex, random)
        : null;

    if (crashMedicalResult?.injury) {
      injuries.push(crashMedicalResult.injury);
      if (!crashMedicalResult.abandonment) {
        const inRaceImpact = getRaceInjuryInRaceImpact({
          energy: state.energy,
          currentPenalty: state.injuryPerformancePenalty,
          severity: crashMedicalResult.injury.severity,
        });
        state.energy = inRaceImpact.energyAfter;
        state.injuryPerformancePenalty = inRaceImpact.performancePenalty;
      }
    }

    if (crashMedicalResult?.abandonment) {
      abandonments.push(crashMedicalResult.abandonment);
      state.group = "abandoned";
      state.energy = 0;
    } else if (finalMassSprint) {
      // Dans l'emballage final, le coureur qui repart reste crédité du temps
      // de son groupe, mais sa chute le sort de la lutte pour les places.
    } else if (state.group === "breakaway") {
      state.group = "breakaway_2";
    } else if (state.group === "peloton" || state.group === "delayed") {
      state.group = "delayed";
    } else if (state.group !== "breakaway_2" && state.group !== "chase") {
      state.group = "chase";
    }
    state.groupSinceSegment = segmentIndex;
  }

  if (type === "crash_mass" && !finalMassSprint) {
    const continuingStates = affected.filter(
      (state) => state.group !== "abandoned",
    );
    const crashGroupElapsedTimeSeconds = Math.max(
      ...continuingStates.map((state) => state.elapsedTimeSeconds),
    );
    const crashGroupLostTimeSeconds = Math.max(
      ...continuingStates.map((state) => state.lostTimeSeconds),
    );

    for (const state of continuingStates) {
      state.elapsedTimeSeconds = crashGroupElapsedTimeSeconds;
      state.lostTimeSeconds = crashGroupLostTimeSeconds;
    }
  }

  const affectedNames = formatRiderList(affected);
  const details = {
    puncture: {
      label: `Crevaison · ${affected[0].rider.name}`,
      commentary: `Crevaison pour ${affected[0].rider.name}, contraint de chasser pour retrouver son groupe.`,
    },
    crosswind: {
      label: `Bordure · ${affected.length} piégés`,
      commentary: `Le vent provoque une bordure : ${affectedNames} sont piégés derrière une cassure.`,
    },
    crash_individual: {
      label: `Chute · ${affected[0].rider.name}`,
      commentary: `${affected[0].rider.name} chute seul et repart avec du retard.`,
    },
    crash_mass: {
      label: `Chute massive · ${affected.length} coureurs`,
      commentary: finalMassSprint
        ? `Ça frotte dans l’emballage final : ${affectedNames} sont pris dans une chute massive. Les coureurs qui repartent conservent le temps du groupe, mais ne peuvent plus disputer la victoire.`
        : `Chute massive dans le peloton : ${affectedNames} sont retardés.`,
    },
  } satisfies Record<RaceIncidentType, { label: string; commentary: string }>;

  return {
    incident: {
      id: `${segmentIndex + 1}-${type}-${affected
        .map((state) => state.rider.id)
        .join("-")}`,
      type,
      riderIds: affected.map((state) => state.rider.id),
      abandonedRiderIds: abandonments.map((abandonment) => abandonment.riderId),
      label: abandonments.length
        ? `${details[type].label} · ${abandonments.length} abandon${
            abandonments.length > 1 ? "s" : ""
          }`
        : details[type].label,
    },
    abandonments,
    injuries,
    commentary: abandonments.length
      ? `${details[type].commentary} ${formatRiderList(
          abandonments.map((abandonment) => states.get(abandonment.riderId)!),
        )} ${abandonments.length > 1 ? "abandonnent" : "abandonne"}, sur blessure.`
      : injuries.length
        ? `${details[type].commentary} ${formatRiderList(
            injuries.map((injury) => states.get(injury.riderId)!),
          )} ${injuries.length > 1 ? "repartent diminués" : "repart diminué"} malgré une blessure diagnostiquée.`
        : details[type].commentary,
  };
}

function getDesignatedProtectionBonus(
  state: RiderState,
  activeStates: RiderState[],
) {
  if (
    !isRaceLeaderRole(state.rider.role) &&
    !isRaceProtectedRiderRole(state.rider.role)
  ) {
    return 0;
  }

  const protectionLevel = isRaceProtectedRiderRole(state.rider.role) ? 0.5 : 1;

  return activeStates.reduce((bonus, teammate) => {
    if (
      teammate.rider.teamId !== state.rider.teamId ||
      teammate.rider.id === state.rider.id ||
      teammate.group !== state.group ||
      teammate.energy < 12
    ) {
      return bonus;
    }
    if (teammate.rider.raceDuty === "protector") {
      return bonus + 22 * protectionLevel;
    }
    if (teammate.rider.raceDuty === "lieutenant") {
      return bonus + 22 * protectionLevel;
    }
    return bonus;
  }, 0);
}

function getCrosswindHoldingScore(
  state: RiderState,
  peloton: RiderState[],
  protectedRiderId: string | null,
) {
  const isProtectedLeader =
    isRaceLeaderRole(state.rider.role) ||
    isRaceProtectedRiderRole(state.rider.role) ||
    (state.rider.id === protectedRiderId && isRaceSprinterRole(state.rider.role));
  const protectorCount = isProtectedLeader
    ? getPreferredGeneralSupportHelpers(
        peloton.filter(
          (teammate) =>
            teammate.rider.id !== state.rider.id &&
            teammate.rider.teamId === state.rider.teamId &&
            teammate.energy >= 12,
        ),
      ).length
    : 0;
  const protectionBonus = Math.min(
    18,
    protectorCount * 2.5 + getDesignatedProtectionBonus(state, peloton),
  );
  const isolationPenalty = isProtectedLeader && protectorCount === 0 ? 3 : 0;

  return (
    state.rider.ratings.flat * 0.5 +
    state.rider.ratings.resistance * 0.3 +
    state.energy * 0.12 +
    protectionBonus -
    isolationPenalty
  );
}

function maybeCreateCrashMedicalResult(
  state: RiderState,
  segmentIndex: number,
  random: () => number,
): { injury: RaceInjury; abandonment: RaceAbandonment | null } | null {
  const outcome = resolveCrashMedicalOutcome({
    random,
    injuryRiskReductionPct:
      (state.rider.equipmentEffects?.injuryRiskReductionPct ?? 0) +
      (state.rider.federalMedicalNetworkEffects
        ?.injuryRiskReductionPercentage ?? 0),
    moderateInjuryAbandonmentRiskReductionPct:
      state.rider.federalMedicalNetworkEffects
        ?.moderateInjuryAbandonmentRiskReductionPercentage ?? 0,
  });

  if (!outcome) return null;

  const injury: RaceInjury = {
    riderId: state.rider.id,
    segmentNumber: segmentIndex + 1,
    type: outcome.type,
    diagnosisCode: outcome.diagnosisCode,
    label: outcome.label,
    severity: outcome.severity,
    recoveryHours: outcome.recoveryHours,
    recoveryDays: outcome.recoveryDays,
  };

  return {
    injury,
    abandonment: outcome.causesAbandonment
      ? {
          riderId: injury.riderId,
          segmentNumber: injury.segmentNumber,
          reason: "crash",
          injury: {
            type: injury.type,
            diagnosisCode: injury.diagnosisCode,
            label: injury.label,
            severity: injury.severity,
            recoveryHours: injury.recoveryHours,
            recoveryDays: injury.recoveryDays,
          },
        }
      : null,
  };
}

function awardFinishClassificationPoints({
  results,
  segments,
  mountainPoints,
  sprintPoints,
}: {
  results: StageSimulationResult["results"];
  segments: RaceStageSegment[];
  mountainPoints: Record<string, number>;
  sprintPoints: Record<string, number>;
}) {
  const finishers = results.filter((result) => result.status === "finished");
  const finalSegment = segments.at(-1);
  if (!finalSegment) return;

  let climbingLoad = 0;
  for (let index = segments.length - 1; index >= 0; index -= 1) {
    const segment = segments[index];
    if (segment.terrain !== "climb") break;
    climbingLoad +=
      segment.distanceKm * Math.max(1, segment.averageGradientPct);
  }

  if (finalSegment.terrain === "climb") {
    const scale =
      climbingLoad >= 180
        ? [30, 24, 20, 16, 12, 10, 8, 6, 4, 2]
        : climbingLoad >= 100
          ? [20, 15, 12, 10, 8, 6, 4, 2]
          : [10, 8, 6, 4, 2, 1];
    scale.forEach((points, index) => {
      const riderId = finishers[index]?.riderId;
      if (riderId)
        mountainPoints[riderId] = (mountainPoints[riderId] ?? 0) + points;
    });
  }

  const flatFinish =
    finalSegment.terrain === "flat" &&
    segments.slice(-3).filter((segment) => segment.terrain === "flat").length >=
      2;
  if (flatFinish) {
    [50, 35, 25, 20, 16, 14, 12, 10, 8, 7, 6, 5, 4, 3, 2].forEach(
      (points, index) => {
        const riderId = finishers[index]?.riderId;
        if (riderId)
          sprintPoints[riderId] = (sprintPoints[riderId] ?? 0) + points;
      },
    );
  }
}

export function buildStageRaceStandings(
  stageResults: StageSimulationResult[],
): StageRaceStandings {
  const riderById = new Map(
    stageResults
      .flatMap((stage) => stage.resolvedRiders)
      .map((rider) => [rider.id, rider]),
  );
  const eliminatedRiderIds = new Set(
    stageResults.flatMap((stage) =>
      stage.results
        .filter((result) => result.status !== "finished")
        .map((result) => result.riderId),
    ),
  );
  const medicallyWithdrawnRiderIds = new Set(
    stageResults
      .slice(0, -1)
      .flatMap((stage) =>
        stage.results
          .filter((result) => result.injury !== null)
          .map((result) => result.riderId),
      ),
  );
  const riderTimes = new Map<string, number>();
  const teamTimes = new Map<string, number>();
  const registeredRiderIdsByTeam = new Map<string, Set<string>>();
  const teamNameById = new Map<string, string>();
  const mountainPoints = new Map<string, number>();
  const sprintPoints = new Map<string, number>();

  for (const rider of riderById.values()) {
    const registeredRiderIds =
      registeredRiderIdsByTeam.get(rider.teamId) ?? new Set<string>();
    registeredRiderIds.add(rider.id);
    registeredRiderIdsByTeam.set(rider.teamId, registeredRiderIds);
    teamNameById.set(rider.teamId, rider.teamName);
  }

  for (const stage of stageResults) {
    for (const result of stage.results) {
      if (result.status !== "finished") continue;
      const rider = riderById.get(result.riderId);
      if (!rider) continue;
      riderTimes.set(
        rider.id,
        (riderTimes.get(rider.id) ?? 0) + result.elapsedTimeSeconds,
      );
    }

    const finishedTimeByRiderId = new Map(
      stage.results.flatMap((result) =>
        result.status === "finished"
          ? [[result.riderId, result.elapsedTimeSeconds] as const]
          : [],
      ),
    );
    const slowestFinisherTime = Math.max(0, ...finishedTimeByRiderId.values());
    const nonFinisherTime = slowestFinisherTime + 5 * 60;

    for (const [teamId, registeredRiderIds] of registeredRiderIdsByTeam) {
      if (registeredRiderIds.size === 0) continue;
      const weightedStageTime =
        [...registeredRiderIds].reduce(
          (total, riderId) =>
            total + (finishedTimeByRiderId.get(riderId) ?? nonFinisherTime),
          0,
        ) / registeredRiderIds.size;
      teamTimes.set(teamId, (teamTimes.get(teamId) ?? 0) + weightedStageTime);
    }

    for (const [riderId, points] of Object.entries(stage.mountainPoints)) {
      mountainPoints.set(riderId, (mountainPoints.get(riderId) ?? 0) + points);
    }
    for (const [riderId, points] of Object.entries(stage.sprintPoints)) {
      sprintPoints.set(riderId, (sprintPoints.get(riderId) ?? 0) + points);
    }
  }

  const activeRider = ([riderId]: [string, number]) =>
    !eliminatedRiderIds.has(riderId) &&
    !medicallyWithdrawnRiderIds.has(riderId);
  const byPoints = (first: [string, number], second: [string, number]) =>
    second[1] - first[1];
  const general = [...riderTimes.entries()]
    .filter(activeRider)
    .sort(
      (first, second) =>
        first[1] - second[1] || first[0].localeCompare(second[0]),
    );
  const activeTeamIds = new Set(
    general.flatMap(([riderId]) => {
      const teamId = riderById.get(riderId)?.teamId;
      return teamId ? [teamId] : [];
    }),
  );

  return {
    general: general.map(([riderId, elapsedTimeSeconds]) => ({
      riderId,
      elapsedTimeSeconds,
    })),
    mountain: [...mountainPoints.entries()]
      .filter(activeRider)
      .sort(byPoints)
      .map(([riderId, points]) => ({ riderId, points })),
    sprint: [...sprintPoints.entries()]
      .filter(activeRider)
      .sort(byPoints)
      .map(([riderId, points]) => ({ riderId, points })),
    youth: general
      .filter(([riderId]) => (riderById.get(riderId)?.age ?? 99) < 25)
      .map(([riderId, elapsedTimeSeconds]) => ({
        riderId,
        elapsedTimeSeconds,
      })),
    teams: [...teamTimes.entries()]
      .filter(([teamId]) => activeTeamIds.has(teamId))
      .sort((first, second) => first[1] - second[1])
      .map(([teamId, elapsedTimeSeconds]) => ({
        teamId,
        teamName: teamNameById.get(teamId) ?? teamId,
        elapsedTimeSeconds: Math.round(elapsedTimeSeconds),
      })),
  };
}

function resolvePrime({
  states,
  segment,
  prime,
  segmentNumber,
  breakawayGapSeconds,
  random,
}: {
  states: Map<string, RiderState>;
  segment: RaceStageSegment;
  prime: RaceSegmentPrime;
  segmentNumber: number;
  breakawayGapSeconds: number;
  random: () => number;
}): RacePrimeResult {
  const frontGroup =
    breakawayGapSeconds > 0 && getStatesInGroup(states, "breakaway").length > 0
      ? getStatesInGroup(states, "breakaway")
      : getStatesInGroup(states, "peloton");
  const ordered = [...frontGroup].sort((first, second) => {
    const firstScore = getPrimeScore(first, segment, prime, random);
    const secondScore = getPrimeScore(second, segment, prime, random);
    return secondScore - firstScore;
  });

  return {
    segmentNumber,
    prime,
    classification: ordered
      .slice(0, prime.pointsScale.length)
      .map((state, index) => ({
        riderId: state.rider.id,
        rank: index + 1,
        points: prime.pointsScale[index],
      })),
  };
}

function getPrimeScore(
  state: RiderState,
  segment: RaceStageSegment,
  prime: RaceSegmentPrime,
  random: () => number,
) {
  const roleBonus =
    prime.type === "mountain" && state.rider.role === "mountain_classification"
      ? 16
      : prime.type === "intermediate_sprint" &&
          isRaceSprinterRole(state.rider.role)
        ? 10
        : isRaceLeaderRole(state.rider.role)
          ? -4
          : 0;
  const objectiveBonus =
    prime.type === "mountain" && state.rider.mountainPointsTarget ? 18 : 0;
  return (
    (prime.type === "mountain"
      ? getStateTerrainRating(state, segment) * 0.68 +
        state.rider.ratings.acceleration * 0.2 +
        getRaceDayBonus(state.rider) * 0.32
      : state.rider.ratings.sprint * 0.58 +
        state.rider.ratings.acceleration * 0.3 +
        getRaceDayBonus(state.rider)) +
    state.energy * 0.12 +
    roleBonus +
    objectiveBonus +
    random() * SCORE_NOISE -
    state.injuryPerformancePenalty * 0.45
  );
}

function getRoadFinishScores(
  states: Map<string, RiderState>,
  segments: RaceStageSegment[],
  profileType: RaceProfileType,
  finishMode: RoadFinishMode,
  positioningSeed: string,
  random: () => number,
  attrition: number,
  commentary: string[],
  teamStrategies: RaceTeamStrategy[] = [],
  finishGroups: readonly RaceGroupSnapshot[] = [],
) {
  const scores = new Map<string, number>();
  const massSprintFinish = finishMode === "mass_sprint";
  const reducedSprintFinish = finishMode === "reduced_sprint";
  const compactSprintFinish = massSprintFinish || reducedSprintFinish;
  const sprintPositioning = compactSprintFinish
    ? getSprintFinishPositioning(states, finishGroups, teamStrategies, commentary, positioningSeed)
    : null;
  const longSummitFinishFactor = getLongSummitFinishFactor(segments);
  const cobblesFinishArchetype =
    profileType === "cobbles" ? getCobblesFinishArchetype(segments) : null;
  const finalAttackScores: Array<{ state: RiderState; score: number }> = [];

  for (const state of states.values()) {
    const rider = state.rider;
    const physiologyFinishProfile: RaceProfileType =
      longSummitFinishFactor > 0
        ? "mountain"
        : compactSprintFinish
          ? "sprint"
          : profileType;
    const physiologyFinishBonus = getRiderPhysiologyProfileModifier({
      physiology: rider.physiology,
      ratings: rider.ratings,
      profileType: physiologyFinishProfile,
      abilities: rider,
    });
    let score: number;
    let scoreNoiseFactor = 1;

    if (longSummitFinishFactor > 0) {
      const attackBonus = hasSpecialAbility(rider, "giclette") ? 1.5 : 0;
      const roleBonus = isRaceLeaderRole(rider.role)
        ? 3
        : rider.role === "mountain_classification"
          ? 1
          : 0;
      const mountainWeight = 0.68 + longSummitFinishFactor * 0.08;
      const hillsWeight = 0.1 - longSummitFinishFactor * 0.02;
      const energyWeight = 0.07 - longSummitFinishFactor * 0.02;
      score =
        rider.ratings.mountain * mountainWeight +
        rider.ratings.hills * hillsWeight +
        rider.ratings.endurance * 0.07 +
        rider.ratings.resistance * 0.05 +
        state.energy * energyWeight +
        getRaceDayBonus(rider) * 0.8 +
        attackBonus +
        roleBonus +
        random() * (1.2 - longSummitFinishFactor * 0.7);
      scoreNoiseFactor = 0.3;
      if (state.group === "peloton") {
        finalAttackScores.push({ state, score });
      }
    } else if (massSprintFinish && state.group !== "abandoned") {
      const positioningBonus = sprintPositioning?.get(rider.id) ?? 0;
      const pistardPositioningBonus = hasSpecialAbility(rider, "pistard")
        ? 2
        : 0;
      const roleFactor = isRaceSprinterRole(rider.role)
        ? 3
        : rider.role === "leadout"
          ? -3
          : 0;
      score =
        getFlatSprintFinishBaseScore({ rider, energy: state.energy }) +
        getRaceDayBonus(rider) +
        positioningBonus +
        pistardPositioningBonus +
        roleFactor;
      if (
        isRaceSprinterRole(rider.role) &&
        rider.indoorTrackSpecialization?.code === "pure_speed"
      ) {
        score *=
          1 +
          getSpecializationScaledPercentage(
            rider.indoorTrackSpecialization,
            2.8,
          ) /
            100;
      }
    } else if (reducedSprintFinish && state.group !== "abandoned") {
      // Earlier sectors have already selected the group and spent its energy.
      // Never count the course's climbing/cobbles ratings again at a flat sprint.
      const positioningBonus = (sprintPositioning?.get(rider.id) ?? 0) * 0.62;
      const roleBonus = isRaceSprinterRole(rider.role)
        ? 1.5
        : isRaceLeaderRole(rider.role)
          ? 2
          : rider.role === "leadout" ? -2 : 0;
      score =
        getFlatSprintFinishBaseScore({ rider, energy: state.energy }) +
        getRaceDayBonus(rider) * 0.8 + positioningBonus + roleBonus;
      scoreNoiseFactor = 0.65;
    } else if (
      profileType === "cobbles" &&
      cobblesFinishArchetype &&
      state.group !== "abandoned"
    ) {
      const roleBonus = getCobblesFinishRoleBonus({
        role: rider.role,
        archetype: cobblesFinishArchetype,
        finishMode,
      });
      const specialistBonus = hasSpecialAbility(rider, "cyclocrossman")
        ? 1.2
        : 0;
      score =
        getCobblesFinishBaseScore({
          rider,
          segments,
          energy: state.energy,
          finishMode,
          archetype: cobblesFinishArchetype,
        }) +
        getRaceDayBonus(rider) * 0.55 +
        roleBonus +
        specialistBonus +
        state.cobblesSectorExecutionBonus * 0.8;
      scoreNoiseFactor = cobblesFinishArchetype === "rolling" ? 0.95 : 0.85;
      if (!reducedSprintFinish && state.group === "peloton") {
        finalAttackScores.push({ state, score });
      }
    } else if (profileType === "hilly") {
      const attackBonus = hasSpecialAbility(rider, "giclette") ? 6 : 0;
      const roleBonus = isRaceLeaderRole(rider.role) ? 4 : 0;
      const timingBonus = isBreakawaySpecialist(rider)
        ? 0
        : random() * 1.5 + (random() < 0.06 ? 2 + random() * 2 : 0);
      score =
        rider.ratings.hills * 0.62 +
        rider.ratings.acceleration * 0.12 +
        rider.ratings.resistance * 0.05 +
        rider.ratings.endurance * 0.04 +
        getDecisiveRoadFinishRating(rider, segments) * 0.08 +
        state.energy * 0.04 +
        getRaceDayBonus(rider) * 0.92 +
        attackBonus * 0.65 +
        roleBonus +
        timingBonus;
      scoreNoiseFactor = 0.7;
      if (state.group === "peloton") {
        finalAttackScores.push({ state, score });
      }
    } else if (profileType === "mountain") {
      const attackBonus = hasSpecialAbility(rider, "giclette") ? 2.5 : 0;
      const roleBonus = isRaceLeaderRole(rider.role) ? 3.5 : 0;
      const initiativeBonus = isBreakawaySpecialist(rider) ? 0 : random() * 1.5;
      score =
        rider.ratings.mountain * 0.68 +
        rider.ratings.hills * 0.08 +
        rider.ratings.acceleration * 0.05 +
        rider.ratings.resistance * 0.04 +
        rider.ratings.endurance * 0.05 +
        state.energy * 0.05 +
        getRaceDayBonus(rider) +
        attackBonus +
        roleBonus +
        initiativeBonus;
      scoreNoiseFactor = 0.7;
      if (state.group === "peloton") {
        finalAttackScores.push({ state, score });
      }
    } else {
      const attackBonus = hasSpecialAbility(rider, "giclette") ? 6 : 0;
      const roleBonus = isRaceLeaderRole(rider.role)
        ? 5
        : rider.role === "free_agent"
          ? 2
          : 0;
      score =
        getDecisiveRoadFinishRating(rider, segments) * 0.68 +
        rider.ratings.acceleration * 0.14 +
        rider.ratings.resistance * 0.06 +
        state.energy * 0.06 +
        getRaceDayBonus(rider) * 0.42 +
        attackBonus * 0.75 +
        roleBonus;
      scoreNoiseFactor = 0.8;
    }

    scores.set(
      rider.id,
      score - getStateWearPenalty(state) +
        getCrowdSurgePerformanceBonus(rider, segments.at(-1)!) +
        physiologyFinishBonus -
        (compactSprintFinish ? 0 : getLowEnergyPerformancePenalty(state, attrition)) -
        getCollectiveWorkFinishPenalty({
          state,
          states,
          segments,
          sprintFinish: compactSprintFinish,
        }) +
        random() *
          SCORE_NOISE *
          scoreNoiseFactor *
          (state.tacticalNoiseMultiplier ?? 1) +
        state.raceDayExecutionBonus *
          (compactSprintFinish ? 0.7 : profileType === "cobbles" ? 1.15 : 1) +
        (state.personalityFinishVariation ?? 0) +
        (compactSprintFinish || longSummitFinishFactor > 0 ? 0 : state.decisiveAttackBonus) -
        state.injuryPerformancePenalty +
        (state.tacticalFinishBonus ?? 0) -
        Math.min(6, (state.lateRecoveryEffortSeconds ?? 0) * 0.18) -
        state.finalSprintCrashFinishPenalty,
    );
  }

  applyTeamFinishHierarchy({
    scores,
    states,
    sprintFinish: compactSprintFinish,
  });

  const finalAttacker = finalAttackScores.sort(
    (first, second) => (second.score - getStateWearPenalty(second.state)) -
      (first.score - getStateWearPenalty(first.state)),
  )[0]?.state.rider;
  if (finalAttacker) {
    commentary.push(
      longSummitFinishFactor > 0
        ? `${finalAttacker.name} impose son rythme dans la longue ascension finale ; les purs grimpeurs prennent progressivement le dessus.`
        : profileType === "mountain"
          ? `${finalAttacker.name} déclenche la bataille des leaders dans la dernière ascension ; chacun tente de suivre à son rythme.`
          : profileType === "cobbles"
            ? cobblesFinishArchetype === "hilly"
              ? `${finalAttacker.name} accélère dans les derniers pavés vallonnés, où placement et explosivité font la différence.`
              : cobblesFinishArchetype === "attritional"
                ? `${finalAttacker.name} profite de l’usure des secteurs pavés pour durcir la course jusque dans le final.`
                : `${finalAttacker.name} se place au bon moment dans le final pavé roulant et tente de surprendre les sprinteurs.`
          : `${finalAttacker.name} choisit son moment et place une accélération tranchante dans le final vallonné.`,
    );
  }

  return scores;
}

/**
 * Les courses pavées ne racontent pas toutes la même finale. On regarde les
 * 45 derniers kilomètres, puis l'usure accumulée sur l'ensemble du parcours,
 * afin de distinguer un final roulant, une course d'usure et des pavés
 * vallonnés. Le classement reste déterministe pour un même tracé.
 */
export function getCobblesFinishArchetype(
  segments: RaceStageSegment[],
): CobblesFinishArchetype {
  const finishWindowKm = 45;
  let remainingFinishDistanceKm = finishWindowKm;
  let finishCobblesDistanceKm = 0;
  let finishClimbDistanceKm = 0;
  let finishClimbLoad = 0;

  for (
    let index = segments.length - 1;
    index >= 0 && remainingFinishDistanceKm > 0;
    index -= 1
  ) {
    const segment = segments[index];
    const distanceInsideWindowKm = Math.min(
      segment.distanceKm,
      remainingFinishDistanceKm,
    );
    if (segment.surface === "cobbles") {
      finishCobblesDistanceKm += distanceInsideWindowKm;
    }
    if (segment.terrain === "climb") {
      finishClimbDistanceKm += distanceInsideWindowKm;
      finishClimbLoad +=
        distanceInsideWindowKm * Math.max(0, segment.averageGradientPct);
    }
    remainingFinishDistanceKm -= distanceInsideWindowKm;
  }

  if (finishClimbDistanceKm >= 4 && finishClimbLoad >= 24) {
    return "hilly";
  }

  const totalDistanceKm = segments.reduce(
    (total, segment) => total + segment.distanceKm,
    0,
  );
  const totalCobblesDistanceKm = segments.reduce(
    (total, segment) =>
      total + (segment.surface === "cobbles" ? segment.distanceKm : 0),
    0,
  );
  if (
    finishCobblesDistanceKm >= 18 ||
    (totalDistanceKm >= 180 && totalCobblesDistanceKm >= 55)
  ) {
    return "attritional";
  }

  return "rolling";
}

export function getCobblesFinishRoleBonus({
  role,
  archetype,
  finishMode,
}: {
  role: RaceRole;
  archetype: CobblesFinishArchetype;
  finishMode: RoadFinishMode;
}) {
  const reducedSprint = finishMode === "reduced_sprint";

  if (role === "leader") return reducedSprint ? 1.25 : 3.5;
  if (role === "leader_sprinter") {
    return reducedSprint ? 1.5 : archetype === "rolling" ? 0.75 : 0;
  }
  if (role === "sprinter") {
    return reducedSprint ? 1.5 : archetype === "rolling" ? 0.75 : 0;
  }
  if (role === "protected_rider") return 0.75;
  if (role === "free_agent") return 0.5;
  return 0;
}

export function getCobblesFinishBaseScore({
  rider,
  segments,
  energy,
  finishMode,
  archetype = getCobblesFinishArchetype(segments),
}: {
  rider: RiderSimulationInput;
  segments: RaceStageSegment[];
  energy: number;
  finishMode: RoadFinishMode;
  archetype?: CobblesFinishArchetype;
}) {
  if (finishMode === "reduced_sprint") {
    return getFlatSprintFinishBaseScore({ rider, energy });
  }
  const decisiveFinishRating = getDecisiveRoadFinishRating(rider, segments);

  if (archetype === "rolling") {
    return (
      rider.ratings.cobbles * 0.28 + rider.ratings.flat * 0.17 +
      rider.ratings.sprint * 0.1 + rider.ratings.acceleration * 0.15 +
      rider.ratings.resistance * 0.1 + rider.ratings.endurance * 0.08 +
      decisiveFinishRating * 0.08 + energy * 0.04
    );
  }

  if (archetype === "hilly") {
    return (
      rider.ratings.cobbles * 0.3 + rider.ratings.hills * 0.24 +
      rider.ratings.sprint * 0.04 + rider.ratings.acceleration * 0.14 +
      rider.ratings.resistance * 0.11 + rider.ratings.endurance * 0.08 +
      decisiveFinishRating * 0.05 + energy * 0.04
    );
  }

  return (
    rider.ratings.cobbles * 0.37 + rider.ratings.flat * 0.08 +
    rider.ratings.sprint * 0.04 + rider.ratings.acceleration * 0.09 +
    rider.ratings.resistance * 0.16 + rider.ratings.endurance * 0.14 +
    decisiveFinishRating * 0.08 + energy * 0.04
  );
}

export function getReducedSprintFinishBaseScore({
  rider,
  energy,
}: {
  rider: RiderSimulationInput;
  segments: RaceStageSegment[];
  energy: number;
}) {
  return getFlatSprintFinishBaseScore({ rider, energy });
}

/** The physical race has already accounted for terrain, resistance and stamina. */
export function getFlatSprintFinishBaseScore({
  rider,
  energy,
}: {
  rider: Pick<RiderSimulationInput, "ratings">;
  energy: number;
}) {
  return rider.ratings.sprint * 0.7 + clamp(energy, 0, 100) * 0.3;
}

function applyTeamFinishHierarchy({
  scores,
  states,
  sprintFinish,
}: {
  scores: Map<string, number>;
  states: Map<string, RiderState>;
  sprintFinish: boolean;
}) {
  const activeStates = [...states.values()].filter(
    (state) => state.group !== "abandoned",
  );
  const statesByGroup = groupBy(activeStates, (state) => state.group);

  for (const groupStates of statesByGroup.values()) {
    const statesByTeam = groupBy(groupStates, (state) => state.rider.teamId);
    for (const teamStates of statesByTeam.values()) {
      if (teamStates.length < 3) continue;

      const explicitlyProtected = teamStates
        .filter(
          (state) =>
            state.rider.generalClassificationProtected === true ||
            isRaceProtectedRiderRole(state.rider.role) ||
            (sprintFinish
              ? isRaceSprinterRole(state.rider.role)
              : isRaceLeaderRole(state.rider.role)),
        )
        .sort(
          (first, second) =>
            (scores.get(second.rider.id) ?? 0) -
            (scores.get(first.rider.id) ?? 0),
        );
      const protectedIds = new Set(
        explicitlyProtected.slice(0, 2).map((state) => state.rider.id),
      );
      for (const state of [...teamStates].sort(
        (first, second) =>
          (scores.get(second.rider.id) ?? 0) -
          (scores.get(first.rider.id) ?? 0),
      )) {
        if (protectedIds.size >= 2) break;
        protectedIds.add(state.rider.id);
      }

      const unprotected = teamStates
        .filter((state) => !protectedIds.has(state.rider.id))
        .sort(
          (first, second) =>
            (scores.get(second.rider.id) ?? 0) -
            (scores.get(first.rider.id) ?? 0),
        );
      const bestOutsideScore = Math.max(
        ...groupStates
          .filter((state) => state.rider.teamId !== teamStates[0].rider.teamId)
          .map((state) => scores.get(state.rider.id) ?? 0),
      );

      for (const [index, state] of unprotected.entries()) {
        const score = scores.get(state.rider.id) ?? 0;
        const exceptionalSuperiorityRelief = Number.isFinite(bestOutsideScore)
          ? clamp((score - bestOutsideScore - 8) / 10, 0, 0.85)
          : 0;
        const hierarchyPenalty =
          7 +
          index * 4.5 +
          Math.max(0, (state.collectiveWorkload ?? 0) - 4) * 0.14;
        scores.set(
          state.rider.id,
          score - hierarchyPenalty * (1 - exceptionalSuperiorityRelief),
        );
      }
    }
  }
}

function getRoadFinishTime(
  state: RiderState,
  states: Map<string, RiderState>,
  massSprintFinish: boolean,
  fixedGroupFinishTimeSeconds?: number,
) {
  if (
    fixedGroupFinishTimeSeconds !== undefined &&
    Number.isFinite(fixedGroupFinishTimeSeconds)
  ) {
    return fixedGroupFinishTimeSeconds;
  }

  const sprintFinish =
    massSprintFinish &&
    (state.group === "peloton" ||
      state.group === "breakaway" ||
      state.group === "breakaway_2" ||
      state.group === "chase");

  if (sprintFinish) {
    // La photo-finish ordonne les coureurs, mais un groupe qui franchit la
    // ligne compact reçoit un seul temps officiel. Les écarts ne viennent que
    // des cassures entre groupes, jamais de la longueur d'un vélo.
    return average(
      [...states.values()]
        .filter((peer) => peer.group === "peloton")
        .map((peer) => peer.elapsedTimeSeconds),
    );
  }

  // Les tronçons, attaques et cassures fournissent le temps de base. Sur un
  // final non massif, l'ajustement d'effort final est ajouté séparément afin
  // de matérialiser les dernières différences de niveau et de fraîcheur.
  return state.elapsedTimeSeconds;
}

type FinishEffortGapProfile = {
  scoreTolerance: number;
  secondsPerScorePoint: number;
  freshnessTolerance: number;
  secondsPerFreshnessPoint: number;
  maximumGapSeconds: number;
};

/**
 * L'effort jusqu'à la ligne ne doit pas être une simple photo-finish sur un
 * final sélectif. Le score de finish contient déjà le niveau du terrain, la
 * forme du jour et le travail collectif ; la réserve restante ajoute la part
 * de fraîcheur qui distingue deux coureurs encore ensemble au pied du dernier
 * effort. Les sprints plats sont exclus : leur fraîcheur entre déjà dans le
 * score du sprint et les coureurs d'un même groupe gardent un temps commun.
 */
export function getNonMassFinishEffortGapSeconds({
  score,
  bestScore,
  energy,
  referenceEnergy,
  profile,
}: {
  score: number;
  bestScore: number;
  energy: number;
  referenceEnergy: number;
  profile: FinishEffortGapProfile;
}) {
  const scoreDeficit = Math.max(
    0,
    bestScore - score - profile.scoreTolerance,
  );
  const freshnessDeficit = Math.max(
    0,
    referenceEnergy - energy - profile.freshnessTolerance,
  );

  return clamp(
    scoreDeficit * profile.secondsPerScorePoint +
      freshnessDeficit * profile.secondsPerFreshnessPoint,
    0,
    profile.maximumGapSeconds,
  );
}

function getNonMassFinishEffortGapProfile({
  segments,
  profileType,
  finishMode,
}: {
  segments: RaceStageSegment[];
  profileType: RaceProfileType;
  finishMode: RoadFinishMode;
}): FinishEffortGapProfile | null {
  if (
    finishMode === "mass_sprint" ||
    finishMode === "reduced_sprint" ||
    shouldPreserveFinalRoadGroupTimes(segments)
  ) {
    return null;
  }

  const longSummitFinishFactor = getLongSummitFinishFactor(segments);
  if (longSummitFinishFactor > 0) {
    return {
      scoreTolerance: 0.45,
      secondsPerScorePoint: 1.35 + longSummitFinishFactor * 0.75,
      freshnessTolerance: 2,
      secondsPerFreshnessPoint: 0.16 + longSummitFinishFactor * 0.14,
      maximumGapSeconds: 120,
    };
  }

  const finalSegment = segments.at(-1);
  if (finalSegment?.terrain === "climb") {
    const climbDifficulty = clamp(
      (finalSegment.distanceKm *
        Math.max(0, finalSegment.averageGradientPct)) /
        70,
      0,
      1,
    );
    const mountainFinish = profileType === "mountain";
    return {
      scoreTolerance: 0.6,
      secondsPerScorePoint:
        (mountainFinish ? 0.95 : 0.65) + climbDifficulty * 0.35,
      freshnessTolerance: 3,
      secondsPerFreshnessPoint:
        (mountainFinish ? 0.14 : 0.1) + climbDifficulty * 0.08,
      maximumGapSeconds: mountainFinish ? 65 : 40,
    };
  }

  if (profileType === "hilly" || profileType === "mixed") {
    return {
      scoreTolerance: 0.75,
      secondsPerScorePoint: 0.55,
      freshnessTolerance: 4,
      secondsPerFreshnessPoint: 0.09,
      maximumGapSeconds: 32,
    };
  }

  return {
    scoreTolerance: 0.85,
    secondsPerScorePoint: profileType === "mountain" ? 0.65 : 0.45,
    freshnessTolerance: 4,
    secondsPerFreshnessPoint: profileType === "mountain" ? 0.11 : 0.07,
    maximumGapSeconds: profileType === "mountain" ? 45 : 28,
  };
}

function buildNonMassFinishEffortGaps({
  states,
  finishScores,
  groups,
  segments,
  profileType,
  finishMode,
}: {
  states: Map<string, RiderState>;
  finishScores: ReadonlyMap<string, number>;
  groups: ReadonlyArray<Pick<RaceGroupSnapshot, "riderIds">>;
  segments: RaceStageSegment[];
  profileType: RaceProfileType;
  finishMode: RoadFinishMode;
}) {
  const profile = getNonMassFinishEffortGapProfile({
    segments,
    profileType,
    finishMode,
  });
  const gapSecondsByRiderId = new Map<string, number>();
  if (!profile) return gapSecondsByRiderId;

  for (const group of groups) {
    const groupStates = group.riderIds.flatMap((riderId) => {
      const state = states.get(riderId);
      return state && state.group !== "abandoned" ? [state] : [];
    });
    if (groupStates.length < 2) continue;

    let referenceState: RiderState | undefined;
    let bestScore = Number.NEGATIVE_INFINITY;
    for (const state of groupStates) {
      const score = finishScores.get(state.rider.id);
      if (score !== undefined && Number.isFinite(score) && score > bestScore) {
        referenceState = state;
        bestScore = score;
      }
    }
    if (!referenceState || !Number.isFinite(bestScore)) continue;

    for (const state of groupStates) {
      const score = finishScores.get(state.rider.id);
      if (score === undefined || !Number.isFinite(score)) continue;
      gapSecondsByRiderId.set(
        state.rider.id,
        getNonMassFinishEffortGapSeconds({
          score,
          bestScore,
          energy: state.energy,
          referenceEnergy: referenceState.energy,
          profile,
        }),
      );
    }
  }

  return finishMode === "selective"
    ? normalizeFinishEffortGapsWithinRoadGroups({
        gapSecondsByRiderId,
        groups,
      })
    : gapSecondsByRiderId;
}

/** A close finish can swing on execution. The road clock and gaps are already fixed. */
export function applyContestedRoadFinishExecution({
  scores,
  leadingGroup,
  finishMode,
  profileScores,
  seed,
}: {
  scores: Map<string, number>;
  leadingGroup: Pick<RaceGroupSnapshot, "type" | "riderIds"> | undefined;
  finishMode: RoadFinishMode;
  profileScores: ReadonlyMap<string, number>;
  seed: string;
}) {
  if (!leadingGroup || leadingGroup.type === "dropped" || leadingGroup.riderIds.length < 2) return;

  // Sprint positioning already has its own effect, so leave more room for
  // execution when a small, selected road group is contesting the finish.
  const maximumExecutionBonus = finishMode === "selective" ? 5 : 3.5;
  const groupScores = leadingGroup.riderIds.flatMap((id) => {
    const score = scores.get(id);
    return score === undefined || !Number.isFinite(score) ? [] : [{ id, score }];
  });
  const bestScore = Math.max(...groupScores.map(({ score }) => score));
  const closeScores = groupScores.filter(({ score }) => bestScore - score < maximumExecutionBonus);
  // In an already selected group, being present is not enough to earn extra
  // variation on a course clearly unsuited to the rider. The existing actual
  // finish score alone qualifies riders in a full peloton sprint.
  const bestProfileScore = Math.max(...closeScores.map(({ id }) => profileScores.get(id) ?? 0));
  const contenders = closeScores.filter(({ id }) =>
    finishMode === "mass_sprint" || bestProfileScore - (profileScores.get(id) ?? 0) <= 8,
  );
  if (contenders.length < 2) return;

  for (const { id, score } of contenders) {
    const random = createSeededRandom(`${seed}:${id}`);
    // The common offset is neutral between contenders. It keeps riders outside
    // the profile window from gaining places because a contender got a bad roll.
    // Timing matters most in a sprint. Keep the same ceiling and eligibility
    // window, without averaging away a particularly good or poor launch.
    const timing = (finishMode === "selective" ? (random() + random()) / 2 : random()) *
      maximumExecutionBonus;
    scores.set(id, score + timing);
  }
}

export function normalizeFinishEffortGapsWithinRoadGroups({
  gapSecondsByRiderId,
  groups,
  maximumGroupSpanSeconds = SELECTIVE_FINISH_COHESION_SPAN_SECONDS,
}: {
  gapSecondsByRiderId: ReadonlyMap<string, number>;
  groups: ReadonlyArray<Pick<RaceGroupSnapshot, "riderIds">>;
  maximumGroupSpanSeconds?: number;
}) {
  const normalizedGaps = new Map(gapSecondsByRiderId);

  for (const group of groups) {
    const effortRows = group.riderIds.flatMap((riderId) => {
      const gapSeconds = gapSecondsByRiderId.get(riderId);
      return gapSeconds === undefined ? [] : [{ riderId, gapSeconds }];
    });

    for (const effortGroup of splitElapsedRiderGroups(
      effortRows.map((row) => ({
        ...row,
        elapsedTimeSeconds: row.gapSeconds,
      })),
      maximumGroupSpanSeconds,
    )) {
      const sharedGapSeconds = effortGroup[0]?.gapSeconds;
      if (sharedGapSeconds === undefined) continue;
      for (const row of effortGroup) {
        normalizedGaps.set(row.riderId, sharedGapSeconds);
      }
    }
  }

  return normalizedGaps;
}

function applySuccessfulFinalClimbAttackGap({
  states,
  finishScores,
  segments,
  profileType,
  finishMode,
  finalRoadGroups,
  terminalPrime,
  commentary,
}: {
  states: Map<string, RiderState>;
  finishScores: Map<string, number>;
  segments: RaceStageSegment[];
  profileType: RaceProfileType;
  finishMode: RoadFinishMode;
  finalRoadGroups: readonly RaceGroupSnapshot[];
  terminalPrime: RacePrimeResult | undefined;
  commentary: string[];
}) {
  const finalSegment = segments.at(-1);
  if (
    finishMode !== "selective" ||
    finalSegment?.terrain !== "climb" ||
    (profileType !== "mountain" &&
      profileType !== "hilly" &&
      profileType !== "mixed")
  ) {
    return;
  }

  const peloton = getStatesInGroup(states, "peloton");
  const attackingCandidates = peloton
    .filter(
      (state) => (state.decisiveAttackGapPotentialSeconds ?? 0) >= 4,
    )
    .sort(
      (first, second) =>
        (finishScores.get(second.rider.id) ?? 0) +
          (second.decisiveAttackGapPotentialSeconds ?? 0) * 0.06 -
          ((finishScores.get(first.rider.id) ?? 0) +
            (first.decisiveAttackGapPotentialSeconds ?? 0) * 0.06),
    );
  const attacker = attackingCandidates[0];
  if (!attacker) return;

  const attackerScore = finishScores.get(attacker.rider.id) ?? 0;
  const bestChaserScore = Math.max(
    ...peloton
      .filter((state) => state.rider.id !== attacker.rider.id)
      .map((state) => finishScores.get(state.rider.id) ?? 0),
  );
  if (!Number.isFinite(bestChaserScore)) return;

  const finalClimbDifficulty = clamp(
    (finalSegment.distanceKm *
      Math.max(0, Math.abs(finalSegment.averageGradientPct))) /
      72,
    0.2,
    1,
  );
  const longSummitFinishFactor = getLongSummitFinishFactor(segments);
  // On a long summit finish the score measures how much strength the rider
  // has left. The attack can earn time against a comparable climber, but
  // cannot also make the rider look stronger when checking if it will stick.
  const catchTolerance = longSummitFinishFactor > 0
    ? 1.6 - longSummitFinishFactor * 0.6
    : 0.8 + attacker.decisiveAttackBonus * 0.38 + finalClimbDifficulty * 0.9;
  const scoreMargin = attackerScore - bestChaserScore;
  if (scoreMargin < -catchTolerance) return;

  const maximumGapSeconds = profileType === "mountain" ? 42 : 26;
  let realizedGapSeconds = Math.round(
    clamp(
      (attacker.decisiveAttackGapPotentialSeconds ?? 4) *
        (0.55 + finalClimbDifficulty * 0.35) +
        Math.max(0, scoreMargin) * 0.8,
      4,
      maximumGapSeconds,
    ),
  );
  const attackerGroupIndex = finalRoadGroups.findIndex(group => group.riderIds.includes(attacker.rider.id));
  if (attackerGroupIndex === -1) return;
  const attackerGroup = finalRoadGroups[attackerGroupIndex];
  // A GPM at the end of the final sector has no simulated road after it.
  // The finish shortcut cannot make an attacker leapfrog a rider from the
  // same group who had already crossed that checkpoint first.
  const firstInGroupAtPrime = terminalPrime?.prime.type === "mountain"
    ? terminalPrime.classification.find(row => attackerGroup.riderIds.includes(row.riderId))
    : undefined;
  if (firstInGroupAtPrime && firstInGroupAtPrime.riderId !== attacker.rider.id) return;
  // A finish adjustment only separates this rider from their own group.
  // An escape still ahead at the end of the last sector keeps its place.
  for (const [index, group] of finalRoadGroups.entries()) {
    const ahead = group.gapToLeaderSeconds - attackerGroup.gapToLeaderSeconds ||
      index - attackerGroupIndex;
    if (ahead >= 0) continue;
    for (const riderId of group.riderIds) {
      const rider = states.get(riderId);
      if (!rider) continue;
      realizedGapSeconds = Math.min(
        realizedGapSeconds,
        Math.floor(attacker.elapsedTimeSeconds - rider.elapsedTimeSeconds) - 1,
      );
    }
  }
  if (realizedGapSeconds < 4) return;
  attacker.elapsedTimeSeconds = Math.max(
    0,
    attacker.elapsedTimeSeconds - realizedGapSeconds,
  );
  attacker.lostTimeSeconds = Math.max(
    0,
    attacker.lostTimeSeconds - realizedGapSeconds,
  );
  commentary.push(
    `${attacker.rider.name} prolonge son attaque jusqu’à la ligne et conserve ${realizedGapSeconds} s sur ses premiers poursuivants.`,
  );
}

/**
 * Une descente finale ne crée pas spontanément des minutes d'écart entre des
 * coureurs qui l'abordent encore dans le même groupe. Les éventuelles
 * cassures doivent être produites par la chronologie (attaque, incident ou
 * groupe déjà distancé), puis conservées au classement.
 */
export function shouldPreserveFinalRoadGroupTimes(
  segments: RaceStageSegment[],
) {
  return segments.at(-1)?.terrain === "descent";
}

/**
 * Un dernier secteur plat peut départager les coureurs à l'intérieur de leur
 * groupe, mais ne peut pas faire remonter un groupe attardé devant ceux qui le
 * précèdent. Le snapshot final est la source canonique des groupes et de leurs
 * écarts après le dernier secteur simulé.
 */
export function buildFlatGroupFinishTimes({
  groups,
  elapsedTimeByRiderId,
}: {
  groups: ReadonlyArray<
    Pick<RaceGroupSnapshot, "riderIds" | "gapToLeaderSeconds">
  >;
  elapsedTimeByRiderId: ReadonlyMap<string, number>;
}) {
  const orderedGroups = [...groups].sort(
    (first, second) => first.gapToLeaderSeconds - second.gapToLeaderSeconds,
  );
  const leadingGroup = orderedGroups.find((group) =>
    group.riderIds.some((riderId) => elapsedTimeByRiderId.has(riderId)),
  );
  if (!leadingGroup) return new Map<string, number>();

  const leadingGroupTimes = leadingGroup.riderIds.flatMap((riderId) => {
    const elapsedTimeSeconds = elapsedTimeByRiderId.get(riderId);
    return elapsedTimeSeconds === undefined ? [] : [elapsedTimeSeconds];
  });
  if (leadingGroupTimes.length === 0) return new Map<string, number>();

  const leadingGroupTimeSeconds = average(leadingGroupTimes);
  const finishTimes = new Map<string, number>();

  for (const group of orderedGroups) {
    const groupTimeSeconds =
      leadingGroupTimeSeconds + Math.max(0, group.gapToLeaderSeconds);
    for (const riderId of group.riderIds) {
      if (elapsedTimeByRiderId.has(riderId)) {
        finishTimes.set(riderId, groupTimeSeconds);
      }
    }
  }

  return finishTimes;
}

/** Reject a contradictory sporting snapshot before it can become an official
 * finish. In v36 exhausted detached riders could retain a zero displayed gap;
 * converting that snapshot to finish times silently put them ahead of leaders.
 * Genuine escapees remain valid, including riders dropped from an escape. */
export function validateRoadSnapshotGroups(
  groups: readonly RaceGroupSnapshot[],
  activeRiderIds: readonly string[],
) {
  const peloton = groups.filter((group) => group.type === "peloton");
  if (peloton.length > 1) {
    throw new Error("Simulation incohérente : plusieurs pelotons principaux.");
  }
  const expectedIds = new Set(activeRiderIds);
  const seenIds = new Set<string>();
  for (const group of groups) {
    if (
      group.riderIds.length === 0 ||
      !Number.isFinite(group.gapToLeaderSeconds) ||
      group.gapToLeaderSeconds < 0 ||
      !Number.isFinite(group.averageEnergy) ||
      (group.elapsedTimeSeconds !== undefined &&
        !Number.isFinite(group.elapsedTimeSeconds))
    ) {
      throw new Error("Simulation incohérente : groupe ou horloge invalide.");
    }
    if (
      peloton[0] &&
      group.type === "dropped" &&
      group.gapToLeaderSeconds <= peloton[0].gapToLeaderSeconds
    ) {
      throw new Error("Simulation incohérente : groupe attardé sans retard réel.");
    }
    for (const riderId of group.riderIds) {
      if (!expectedIds.has(riderId) || seenIds.has(riderId)) {
        throw new Error("Simulation incohérente : coureur dupliqué ou inconnu.");
      }
      seenIds.add(riderId);
    }
  }
  if (seenIds.size !== expectedIds.size) {
    throw new Error("Simulation incohérente : coureur absent des groupes.");
  }
}

/**
 * La cohésion sur la route (jusqu'à 24 s) n'est pas une égalité sur la ligne.
 * Un lâché a déjà payé son retard et conserve son chrono individuel. Seule
 * normalizeRoadFinishGroupTimes attribue ensuite un temps commun à 3 s.
 */
export function buildPreservedRoadGroupFinishTimes({
  groups,
  elapsedTimeByRiderId,
  preserveAllGroups,
}: {
  groups: ReadonlyArray<
    Pick<RaceGroupSnapshot, "type" | "riderIds" | "gapToLeaderSeconds">
  >;
  elapsedTimeByRiderId: ReadonlyMap<string, number>;
  preserveAllGroups: boolean;
}) {
  const times = preserveAllGroups
    ? buildFlatGroupFinishTimes({ groups, elapsedTimeByRiderId })
    : new Map<string, number>();
  const peloton = groups.find((group) => group.type === "peloton");
  const pelotonTime = peloton && times.get(peloton.riderIds[0]);
  for (const group of groups) {
    if (group.type !== "dropped") continue;
    const riders = group.riderIds.flatMap((id) => {
      const time = elapsedTimeByRiderId.get(id);
      return time === undefined ? [] : [{ id, time }];
    });
    if (!riders.length) continue;

    // Sur le plat et en descente, garder la référence du groupe sur la
    // route sans gommer les écarts entre ses membres ni dépasser le peloton.
    const anchor = times.get(riders[0].id);
    const clocks = riders.map((rider) => rider.time);
    const offset = anchor === undefined ? 0 : Math.max(
      anchor - average(clocks),
      (pelotonTime ?? 0) - Math.min(...clocks),
    );
    for (const { id, time } of riders) times.set(id, time + offset);
  }
  return times;
}

/**
 * Finish scores may separate riders still in the same physical road group.
 * They cannot manufacture a catch of another group after the last simulated
 * sector. Limit only the added effort, using the next group's existing clock;
 * never move a trailing group or erase a gap already earned on the road.
 *
 * Use individual base clocks rather than snapshot averages here: a dispersed
 * escape can already straddle a chaser's clock, and a successful final climb
 * attack has already advanced its rider's clock before this calculation.
 */
export function applyChronologicalRoadFinishEffort<
  Result extends { riderId: string; elapsedTimeSeconds: number; score: number },
>({
  results,
  groups,
  effortGapSecondsByRiderId,
}: {
  results: readonly Result[];
  groups: ReadonlyArray<Pick<RaceGroupSnapshot, "riderIds" | "gapToLeaderSeconds">>;
  effortGapSecondsByRiderId: ReadonlyMap<string, number>;
}): Result[] {
  // Keep physical group boundaries even without extra effort or when clocks
  // tie. A sprinter's score only orders riders in the same road group.
  const roadGroupByRiderId = new Map<string, number>();
  [...groups]
    .sort((first, second) => first.gapToLeaderSeconds - second.gapToLeaderSeconds)
    .forEach((group, groupIndex) => {
      for (const riderId of group.riderIds) {
        roadGroupByRiderId.set(riderId, groupIndex);
      }
    });
  const physicalRows = results.map((result, index) => ({
    result,
    // An ungrouped rider must not accidentally share a physical group with
    // another missing rider. Normal road simulations include every finisher.
    groupIndex: roadGroupByRiderId.get(result.riderId) ?? groups.length + index,
  }));
  const finishedRows = physicalRows.map((row) => {
    const baseTime = row.result.elapsedTimeSeconds;
    const effortGap = Math.max(
      0,
      effortGapSecondsByRiderId.get(row.result.riderId) ?? 0,
    );
    let latestFinishTime = Number.POSITIVE_INFINITY;
    if (effortGap > 0) {
      for (const other of physicalRows) {
        if (other.groupIndex === row.groupIndex) continue;
        const physicalOrder =
          baseTime - other.result.elapsedTimeSeconds ||
          row.groupIndex - other.groupIndex;
        if (physicalOrder < 0) {
          latestFinishTime = Math.min(
            latestFinishTime,
            other.result.elapsedTimeSeconds,
          );
        }
      }
    }
    return {
      ...row,
      finishTime: Math.min(baseTime + effortGap, latestFinishTime),
    };
  });
  finishedRows.sort(
    (first, second) =>
      first.finishTime - second.finishTime ||
      first.result.elapsedTimeSeconds - second.result.elapsedTimeSeconds ||
      first.groupIndex - second.groupIndex,
  );
  // A single comparator mixing same-group scores and cross-group clocks is
  // not transitive if a dispersed escape straddles another group's clock.
  // Establish the physical tie order first, then score only contiguous riders
  // from the same group. No score comparison can cross another road group.
  for (let start = 0; start < finishedRows.length;) {
    let end = start + 1;
    while (
      end < finishedRows.length &&
      finishedRows[end].finishTime === finishedRows[start].finishTime &&
      finishedRows[end].groupIndex === finishedRows[start].groupIndex
    ) {
      end += 1;
    }
    const rankedGroup = finishedRows.slice(start, end).sort(
      (first, second) => second.result.score - first.result.score,
    );
    finishedRows.splice(start, end - start, ...rankedGroup);
    start = end;
  }
  return finishedRows.map((row) => ({
    ...row.result,
    elapsedTimeSeconds: row.finishTime,
  }));
}

export function getLongSummitFinishFactor(segments: RaceStageSegment[]) {
  let distanceKm = 0;
  let weightedGradient = 0;
  let segmentCount = 0;

  for (let index = segments.length - 1; index >= 0; index -= 1) {
    const segment = segments[index];
    if (segment.terrain !== "climb") break;
    distanceKm += segment.distanceKm;
    weightedGradient +=
      segment.distanceKm * Math.max(0, segment.averageGradientPct);
    segmentCount += 1;
  }

  if (distanceKm <= 0) return 0;
  const averageGradientPct = weightedGradient / distanceKm;
  const difficulty = distanceKm * averageGradientPct;
  const isSubstantialSingleClimbFinish =
    segmentCount === 1 &&
    distanceKm >= 8 &&
    averageGradientPct >= 6 &&
    difficulty >= 60;

  if (segmentCount === 1) {
    return isSubstantialSingleClimbFinish
      ? clamp(0.35 + (difficulty - 60) / 220, 0.35, 0.72)
      : 0;
  }

  if (difficulty < 100) return 0;

  return clamp(
    0.45 + (difficulty - 100) / 220 + (segmentCount - 2) * 0.08,
    0.45,
    1,
  );
}

function getLowEnergyPerformancePenalty(state: RiderState, attrition: number) {
  const resistanceBuffer = (state.rider.ratings.resistance - 50) * 0.12;
  const criticalReserve = clamp(34 - resistanceBuffer, 26, 36);
  if (state.energy >= criticalReserve) return 0;
  const depletion = (criticalReserve - state.energy) / criticalReserve;
  return depletion ** 2 * 6 + attrition * depletion * 4.5;
}

function getCollectiveWorkFinishPenalty({
  state,
  states,
  segments,
  sprintFinish,
}: {
  state: RiderState;
  states: Map<string, RiderState>;
  segments: RaceStageSegment[];
  sprintFinish: boolean;
}) {
  const workload = state.collectiveWorkload ?? 0;
  if (workload <= 2) return 0;

  const finishRating = (candidate: RiderState) => sprintFinish
    ? getFlatSprintFinishBaseScore({ rider: candidate.rider, energy: candidate.energy })
    : getStageFavoriteRating(candidate.rider, segments);
  const ownRating = finishRating(state);
  const bestOutsideRating = Math.max(
    ...[...states.values()]
      .filter(
        (candidate) =>
          candidate.group !== "abandoned" &&
          candidate.rider.teamId !== state.rider.teamId,
      )
      .map(finishRating),
  );
  const exceptionalSuperiorityRelief = Number.isFinite(bestOutsideRating)
    ? clamp((ownRating - bestOutsideRating - 6) / 8, 0, 0.82)
    : 0;
  const roleMultiplier = state.rider.role === "leadout" ? 1.12 : 1;
  const rawPenalty = clamp(
    (workload - 2) * 0.95 * roleMultiplier,
    0,
    sprintFinish ? 18 : 15,
  );

  return rawPenalty * (1 - exceptionalSuperiorityRelief);
}

function updateFinalRoadGroups({
  timeline,
  finishGroups,
}: {
  timeline: RaceTimelineSnapshot[];
  finishGroups: ClassifiedStageResult[][];
}) {
  const finalSnapshot = timeline.at(-1);
  if (!finalSnapshot) return;
  const pelotonRiderIds = new Set(
    finalSnapshot.groups
      .filter((group) => group.type === "peloton")
      .flatMap((group) => group.riderIds),
  );
  const firstPelotonFinishGroupIndex = finishGroups.findIndex((group) =>
    group.some((result) => pelotonRiderIds.has(result.riderId)),
  );
  const pelotonFinishGroupIndex =
    firstPelotonFinishGroupIndex >= 0
      ? firstPelotonFinishGroupIndex
      : finishGroups.reduce(
          (best, group, index) =>
            group.length > best.groupSize
              ? { index, groupSize: group.length }
              : best,
          { index: 0, groupSize: -1 },
        ).index;

  finalSnapshot.groups = normalizeRoadSnapshotGroups(
    finishGroups.map((group, index) => {
      const type =
        index < pelotonFinishGroupIndex
          ? ("breakaway" as const)
          : index === pelotonFinishGroupIndex
            ? ("peloton" as const)
            : ("dropped" as const);
      return {
        id: `finish-group-${index + 1}`,
        label: type === "peloton" ? "Peloton" : "Groupe",
        type,
        riderIds: group.map((result) => result.riderId),
        gapToLeaderSeconds: group[0].gapToWinnerSeconds,
        averageEnergy: round(
          average(group.map((result) => result.energyAfter)),
          1,
        ),
      } satisfies RaceGroupSnapshot;
    }),
  );

  if (finishGroups.length > 1) {
    finalSnapshot.commentary.push(
      `${finishGroups.length} groupes franchissent la ligne : la sélection a créé des écarts durables.`,
    );
  }
}

type ClassifiedStageResult = StageSimulationResult["results"][number] & {
  rank: number;
  status: "finished";
};

export function normalizeRoadFinishGroupTimes({
  results,
  sameTimeMaximumGapSeconds = SAME_TIME_MAX_GAP_SECONDS,
}: {
  results: StageSimulationResult["results"];
  sameTimeMaximumGapSeconds?: number;
}): ClassifiedStageResult[][] {
  const finishers = results
    .filter(
      (result): result is ClassifiedStageResult =>
        result.status === "finished" && result.rank !== null,
    )
    .sort((first, second) => first.rank - second.rank);
  const finishGroups = splitFinishGroupByTime(
    finishers,
    sameTimeMaximumGapSeconds,
  );
  const winnerTime = Math.round(finishGroups[0]?.[0]?.elapsedTimeSeconds ?? 0);

  for (const group of finishGroups) {
    const groupTime = Math.round(group[0].elapsedTimeSeconds);

    for (const result of group) {
      result.elapsedTimeSeconds = groupTime;
      result.gapToWinnerSeconds = Math.max(0, groupTime - winnerTime);
    }
  }

  return finishGroups;
}

function splitFinishGroupByTime(
  finishers: ClassifiedStageResult[],
  sameTimeMaximumGapSeconds: number,
) {
  const groups: ClassifiedStageResult[][] = [];

  for (const finisher of finishers) {
    const current = groups.at(-1);
    const groupLeader = current?.[0];
    if (
      !current ||
      !groupLeader ||
      !areFinishersInSameTimeGroup(
        groupLeader.elapsedTimeSeconds,
        finisher.elapsedTimeSeconds,
        sameTimeMaximumGapSeconds,
      )
    ) {
      groups.push([finisher]);
    } else {
      current.push(finisher);
    }
  }

  return groups;
}

function getSprintLaunchRating(state: RiderState) {
  return (
    getFlatSprintFinishBaseScore({ rider: state.rider, energy: state.energy }) -
    state.injuryPerformancePenalty * 0.7
  );
}

function getExplosiveAccelerationRating(rider: RiderSimulationInput) {
  const specialization = rider.indoorTrackSpecialization;
  return specialization?.code === "explosiveness"
    ? applyPercentageToRating(
        rider.ratings.acceleration,
        getSpecializationScaledPercentage(specialization, 1.5),
      )
    : rider.ratings.acceleration;
}

function getPrimarySprintContenders(states: readonly RiderState[]) {
  const contendersByTeam = new Map<string, RiderState>();
  for (const state of states) {
    if (!isRaceSprinterRole(state.rider.role) || state.energy <= 8) continue;
    const current = contendersByTeam.get(state.rider.teamId);
    if (!current || getSprintLaunchRating(state) > getSprintLaunchRating(current)) {
      contendersByTeam.set(state.rider.teamId, state);
    }
  }
  return contendersByTeam;
}

function getSprintFinishPositioning(
  states: ReadonlyMap<string, RiderState>,
  groups: readonly RaceGroupSnapshot[],
  teamStrategies: readonly RaceTeamStrategy[],
  commentary: string[],
  positioningSeed: string,
) {
  const adjustmentByRiderId = new Map<string, number>();
  const orderByTeam = new Map(teamStrategies.map((strategy) => [strategy.teamId, strategy.sprintTrainOrder]));

  for (const [groupIndex, group] of groups.entries()) {
    if (group.type === "dropped" || group.riderIds.length < 2) continue;
    const groupStates = group.riderIds.flatMap((id) => {
      const state = states.get(id);
      return state && state.group !== "abandoned" ? [state] : [];
    });
    const groupTeams = groupBy(groupStates, (state) => state.rider.teamId);
    if (groupTeams.size < 2) continue;

    const contenders = groupStates.filter((state) => isRaceSprinterRole(state.rider.role) && state.energy > 8)
      .sort((first, second) => getSprintLaunchRating(second) - getSprintLaunchRating(first));
    const sprinterByTeam = getPrimarySprintContenders(contenders);
    const trains = [...sprinterByTeam].flatMap(([teamId, sprinter]) => {
      const teammates = groupTeams.get(teamId)!;
      const availablePilots = teammates.filter((state) =>
        state.rider.role === "leadout" && state.energy > MINIMUM_SPRINT_TRAIN_ENERGY);
      const usesDedicatedPilots = availablePilots.length > 0;
      const helpers = usesDedicatedPilots ? availablePilots : teammates
        .filter((state) => state.rider.role === "domestique" && state.energy > MINIMUM_SPRINT_TRAIN_ENERGY)
        .sort((first, second) =>
          second.rider.ratings.flat + second.rider.ratings.acceleration + second.energy -
          first.rider.ratings.flat - first.rider.ratings.acceleration - first.energy,
        )
        .slice(0, 1);
      const delivery = getSprintTrainDelivery(helpers.map((state) => ({
        id: state.rider.id,
        ratings: state.rider.ratings,
        energy: state.energy,
        injuryPenalty: state.injuryPerformancePenalty,
      })), orderByTeam.get(teamId));
      const lastPilot = delivery.relays.at(-1);
      if (!lastPilot) return [];

      const specialization = sprinter.rider.indoorTrackSpecialization;
      const multiplier = usesDedicatedPilots
        ? delivery.relays.length >= 2 && specialization?.code === "leadout_school"
          ? 1 + getSpecializationScaledPercentage(specialization, 4) / 100
          : 1
        : 0.27;
      return [{
        sprinter,
        pilotName: states.get(lastPilot.id)?.rider.name,
        positioning: delivery.positioning * multiplier,
        benefit: Math.min(10, (delivery.positioning + delivery.launch) * multiplier),
        usesDedicatedPilots,
      }];
    }).sort((first, second) => second.positioning - first.positioning || second.benefit - first.benefit);
    for (const train of trains) {
      adjustmentByRiderId.set(train.sprinter.rider.id, train.benefit);
    }

    // A front wheel is a finite opportunity. An isolated rider cannot take
    // the same wheel as every other sprinter or receive the full leadout.
    const openWheels = trains.filter((train) => train.usesDedicatedPilots && train.positioning >= 0.75).slice(0, 3);
    // A sprinter has to get onto a wheel before top speed matters. Work off
    // the same group, with an independent roll so no incident draws change.
    const placement = contenders.map(state => {
      const random = createSeededRandom(`${positioningSeed}:${state.rider.id}`);
      const acceleration = getExplosiveAccelerationRating(state.rider);
      const priority = getSprintLaunchRating(state) * 0.72 + acceleration * 0.28 +
        state.raceDayExecutionBonus * 0.6 + random() * 5;
      return { state, priority, trafficRoll: random() };
    });
    placement.sort((a, b) => b.priority - a.priority || a.state.rider.id.localeCompare(b.state.rider.id));
    let firstBorrowedWheel: { follower: RiderState; target: RiderState } | undefined;
    for (const { state: sprinter } of placement) {
      const ownBenefit = adjustmentByRiderId.get(sprinter.rider.id) ?? 0;
      if (ownBenefit >= 0.65) continue;
      const wheelIndex = openWheels.findIndex(({ sprinter: rival }) =>
        rival.rider.teamId !== sprinter.rider.teamId &&
        getSprintLaunchRating(sprinter) >= getSprintLaunchRating(rival) - 8);
      if (wheelIndex >= 0) {
        const [wheel] = openWheels.splice(wheelIndex, 1);
        adjustmentByRiderId.set(sprinter.rider.id, Math.min(1.7, wheel.positioning * 0.5));
        firstBorrowedWheel ??= { follower: sprinter, target: wheel.sprinter };
      } else if (groupStates.length >= 4) {
        const explosivePlacement = getExplosiveAccelerationRating(sprinter.rider);
        const positioningLoss = clamp(1.4 - (explosivePlacement - 60) * 0.024, 0.45, 1.9);
        const specialization = sprinter.rider.indoorTrackSpecialization;
        const placementRelief = specialization?.code === "pure_speed"
          ? getSpecializationScaledPercentage(specialization, 5) / 100
          : 0;
        adjustmentByRiderId.set(sprinter.rider.id, -positioningLoss * (1 - placementRelief));
      }
    }

    // In a crowded sprint, even a good train sometimes has to brake and
    // relaunch. Its delivery protects against getting boxed in. This only
    // affects placement, never group times, fatigue or the risk of a crash.
    const traffic = clamp((groupStates.length - 10) / 40, 0, 1) *
      clamp((sprinterByTeam.size - 2) / 4, 0, 1);
    let blocked: RiderState | undefined;
    for (const { state, trafficRoll } of placement) {
      const benefit = adjustmentByRiderId.get(state.rider.id) ?? 0;
      const protection = clamp(benefit / 9, 0, 1);
      const exposure = traffic * (0.32 - 0.14 * protection);
      if (trafficRoll >= exposure) continue;
      const response = clamp((getExplosiveAccelerationRating(state.rider) - 60) / 35, 0, 1);
      const loss = (1 - trafficRoll / exposure) * (6 - response * 1.5);
      adjustmentByRiderId.set(state.rider.id, benefit - loss);
      if (loss >= 2 && !blocked) blocked = state;
    }

    if (groupIndex !== 0 || !contenders[0]) continue;
    if (firstBorrowedWheel) {
      commentary.push(
        `${firstBorrowedWheel.follower.rider.name} n’a pas de train encore opérationnel et choisit la roue de ${firstBorrowedWheel.target.rider.name} pour lancer son sprint.`,
      );
    } else if (trains[0]?.usesDedicatedPilots && trains[0].pilotName) {
      commentary.push(`${trains[0].pilotName} lance ${trains[0].sprinter.rider.name} après le dernier relais de son train.`);
    } else if (contenders[1]) {
      commentary.push(`${contenders[0].rider.name} et ${contenders[1].rider.name} se découvrent pour jouer la victoire.`);
    } else {
      commentary.push(`${contenders[0].rider.name} lance le sprint en position de favori.`);
    }
    if (blocked) {
      commentary.push(`${blocked.rider.name} se retrouve enfermé et doit relancer son sprint.`);
    }
  }

  return adjustmentByRiderId;
}

function buildRoadSnapshot({
  states,
  segmentNumber,
  completedDistanceKm,
  breakawayGapSeconds,
  chaseTiming,
  incidents,
  abandonments,
  commentary,
}: {
  states: Map<string, RiderState>;
  segmentNumber: number;
  completedDistanceKm: number;
  breakawayGapSeconds: number;
  chaseTiming?: { startGaps: ReadonlyMap<string, number>; progress: number };
  incidents: RaceIncident[];
  abandonments: RaceAbandonment[];
  commentary: string[];
}): RaceTimelineSnapshot {
  const breakaway = getStatesInGroup(states, "breakaway");
  const secondaryBreakaway = getStatesInGroup(states, "breakaway_2");
  const chase = getStatesInGroup(states, "chase");
  const peloton = getStatesInGroup(states, "peloton");
  const activeGrupetto = [...states.values()].filter(
    (state) =>
      state.grupettoStatus === "active" &&
      (state.group === "delayed" || state.group === "dropped"),
  );
  const activeGrupettoRiderIds = new Set(
    activeGrupetto.map((state) => state.rider.id),
  );
  const grupettoDropouts = [...states.values()].filter(
    (state) =>
      state.grupettoStatus === "dropped" &&
      (state.group === "delayed" || state.group === "dropped"),
  );
  const grupettoDropoutRiderIds = new Set(
    grupettoDropouts.map((state) => state.rider.id),
  );
  const delayed = getStatesInGroup(states, "delayed").filter(
    (state) =>
      !activeGrupettoRiderIds.has(state.rider.id) &&
      !grupettoDropoutRiderIds.has(state.rider.id),
  );
  const dropped = getStatesInGroup(states, "dropped").filter(
    (state) =>
      !activeGrupettoRiderIds.has(state.rider.id) &&
      !grupettoDropoutRiderIds.has(state.rider.id),
  );
  const groups: RaceGroupSnapshot[] = [];
  const hasBreakaway = breakaway.length > 0 && breakawayGapSeconds > 0;
  const projectedPeloton = hasBreakaway ? peloton : [...breakaway, ...peloton];
  const fieldReferenceStates =
    projectedPeloton.length > 0
      ? projectedPeloton
      : splitElapsedRiderGroups(
          [...delayed, ...dropped],
          SAME_TIME_MAX_GAP_SECONDS,
        )[0] ?? [];
  const fieldReferenceTimeSeconds = average(
    fieldReferenceStates.map((state) => state.elapsedTimeSeconds),
  );
  const chaseGroups = splitElapsedRiderGroups(chase, SAME_TIME_MAX_GAP_SECONDS)
    .map((riders) => ({
      riders,
      gapToField: fieldReferenceStates.length > 0
        ? average(riders.map((state) => {
            const endGap = state.elapsedTimeSeconds - fieldReferenceTimeSeconds;
            const startGap = chaseTiming?.startGaps.get(state.rider.id);
            if (!chaseTiming || startGap === undefined || !Number.isFinite(startGap)) {
              return endGap;
            }
            // The solo-pace forecast after contact is not a physical deficit.
            const visualEndGap = startGap <= SAME_TIME_MAX_GAP_SECONDS
              ? Math.min(endGap, 0)
              : endGap;
            return startGap + (visualEndGap - startGap) * clamp(chaseTiming.progress, 0, 1);
          }))
        : null,
    }));
  const fieldGapToLeaderSeconds = hasBreakaway
    ? Math.max(0, breakawayGapSeconds)
    : Math.max(0, ...chaseGroups.map(({ gapToField }) => -(gapToField ?? 0)));

  if (hasBreakaway) {
    groups.push(toGroupSnapshot("breakaway", "Échappée", breakaway, 0));
  }

  if (secondaryBreakaway.length > 0 && hasBreakaway) {
    groups.push(
      toGroupSnapshot(
        "breakaway",
        "Échappée 2 · lâchés",
        secondaryBreakaway,
        Math.round(
          Math.max(
            8,
            average(secondaryBreakaway.map((state) => state.lostTimeSeconds)),
          ),
        ),
      ),
    );
  }

  for (const { riders, gapToField } of chaseGroups) {
    const gapToLeader = gapToField === null
      ? average(riders.map((state) => state.lostTimeSeconds))
      : fieldGapToLeaderSeconds + gapToField;
    groups.push(
      toGroupSnapshot(
        "chase",
        "Chasse-patate",
        riders,
        Math.round(Math.max(0, gapToLeader)),
      ),
    );
  }

  if (projectedPeloton.length > 0) {
    groups.push(
      toGroupSnapshot(
        "peloton",
        "Peloton",
        projectedPeloton,
        Math.round(fieldGapToLeaderSeconds),
      ),
    );
  }

  if (activeGrupetto.length > 0) {
    groups.push(
      toGroupSnapshot(
        "dropped",
        "Grupetto · course au délai",
        activeGrupetto,
        Math.round(
          fieldGapToLeaderSeconds +
            getElapsedGroupGapSeconds(
              activeGrupetto,
              fieldReferenceTimeSeconds,
            ),
        ),
      ),
    );
  }

  if (grupettoDropouts.length > 0) {
    splitElapsedRiderGroups(
      grupettoDropouts,
      DROPPED_GROUP_MAX_GAP_SECONDS,
    ).forEach((dropoutGroup, index) => {
      groups.push(
        toGroupSnapshot(
          "dropped",
          index === 0
            ? "Lâchés du grupetto"
            : `Lâchés du grupetto ${index + 1}`,
          dropoutGroup,
          Math.round(
            fieldGapToLeaderSeconds +
              getElapsedGroupGapSeconds(
                dropoutGroup,
                fieldReferenceTimeSeconds,
              ),
          ),
        ),
      );
    });
  }

  if (delayed.length > 0) {
    const crosswindRiderIds = new Set(
      incidents
        .filter((incident) => incident.type === "crosswind")
        .flatMap((incident) => incident.riderIds),
    );
    splitElapsedRiderGroups(
      delayed,
      DELAYED_GROUP_MAX_GAP_SECONDS,
    ).forEach((delayedGroup, index) => {
      const isCurrentCrosswindGroup = delayedGroup.some((state) =>
        crosswindRiderIds.has(state.rider.id),
      );
      const baseLabel = isCurrentCrosswindGroup
        ? "Groupe pi\u00e9g\u00e9 par la bordure"
        : "Groupe retard\u00e9";

      groups.push(
        toGroupSnapshot(
          "dropped",
          index === 0 ? baseLabel : `${baseLabel} ${index + 1}`,
          delayedGroup,
          Math.round(
            fieldGapToLeaderSeconds +
              Math.max(
                1,
                getElapsedGroupGapSeconds(
                  delayedGroup,
                  fieldReferenceTimeSeconds,
                ),
              ),
          ),
        ),
      );
    });
  }

  if (secondaryBreakaway.length > 0 && !hasBreakaway) {
    groups.push(
      toGroupSnapshot(
        "chase",
        "Intercalés",
        secondaryBreakaway,
        Math.round(
          Math.max(
            8,
            average(secondaryBreakaway.map((state) => state.lostTimeSeconds)),
          ),
        ),
      ),
    );
  }

  if (dropped.length > 0) {
    splitElapsedRiderGroups(
      dropped,
      DROPPED_GROUP_MAX_GAP_SECONDS,
    ).forEach((droppedGroup, index) => {
      groups.push(
        toGroupSnapshot(
          "dropped",
          index === 0 ? "Groupe attardé" : `Groupe attardé ${index + 1}`,
          droppedGroup,
          Math.round(
            fieldGapToLeaderSeconds +
              getElapsedGroupGapSeconds(
                droppedGroup,
                fieldReferenceTimeSeconds,
              ),
          ),
        ),
      );
    });
  }

  return {
    segmentNumber,
    completedDistanceKm: round(completedDistanceKm, 1),
    groups: normalizeRoadSnapshotGroups(
      accumulateRaceGroupGapsFromLeader(
        groups.sort(
          (first, second) =>
            first.gapToLeaderSeconds - second.gapToLeaderSeconds ||
            first.id.localeCompare(second.id),
        ),
      ),
    ),
    incidents,
    abandonments: [...abandonments],
    commentary:
      commentary.length > 0
        ? commentary.slice(0, 4)
        : [
            `Le rythme se stabilise après ${formatDistance(completedDistanceKm)} km.`,
          ],
  };
}

function toRaceVisualFrame(
  snapshot: RaceTimelineSnapshot,
  sourceTimelineIndex: number,
  frontDynamics?: RaceVisualFrame["frontDynamics"],
): RaceVisualFrame {
  const visibleBreakawayRiderIds = new Set(
    snapshot.groups
      .filter((group) => group.type === "breakaway")
      .flatMap((group) => group.riderIds),
  );
  const normalizedFrontDynamics = frontDynamics
    ? {
        ...frontDynamics,
        activeRelayRiderIds: frontDynamics.activeRelayRiderIds.filter(
          (riderId) => visibleBreakawayRiderIds.has(riderId),
        ),
      }
    : undefined;

  return {
    segmentNumber: snapshot.segmentNumber,
    completedDistanceKm: snapshot.completedDistanceKm,
    groups: snapshot.groups,
    sourceTimelineIndex,
    ...(normalizedFrontDynamics
      ? { frontDynamics: normalizedFrontDynamics }
      : {}),
  };
}

export function spreadRoadGroupTransitionsAcrossFrames({
  frames,
  finalSnapshot,
}: {
  frames: RaceVisualFrame[];
  finalSnapshot: RaceTimelineSnapshot;
}) {
  if (frames.length < 3 || finalSnapshot.groups.length === 0) return frames;
  const referenceFrame = frames.at(-1)!;
  const referenceGroupByRiderId = new Map(
    referenceFrame.groups.flatMap((group) =>
      group.riderIds.map((riderId) => [riderId, group] as const),
    ),
  );
  const finalGroupByRiderId = new Map(
    finalSnapshot.groups.flatMap((group) =>
      group.riderIds.map((riderId) => [riderId, group] as const),
    ),
  );
  const hasGroupTransition = [...finalGroupByRiderId].some(
    ([riderId, finalGroup]) =>
      referenceGroupByRiderId.get(riderId)?.id !== finalGroup.id,
  );
  if (!hasGroupTransition) return frames;

  const transitionFrameCount = Math.min(
    4,
    Math.max(2, Math.ceil(frames.length * 0.35)),
  );
  const transitionStartIndex = Math.max(
    0,
    frames.length - transitionFrameCount,
  );

  return frames.map((frame, frameIndex) => {
    if (frameIndex < transitionStartIndex) return frame;
    const transitionProgress =
      (frameIndex - transitionStartIndex + 1) /
      (frames.length - transitionStartIndex + 1);
    const groups = finalSnapshot.groups.map((finalGroup) => {
      const sourceGroups = finalGroup.riderIds
        .map((riderId) => referenceGroupByRiderId.get(riderId))
        .filter((group): group is RaceGroupSnapshot => Boolean(group));
      const sourceGap =
        sourceGroups.length > 0
          ? average(sourceGroups.map((group) => group.gapToLeaderSeconds))
          : finalGroup.gapToLeaderSeconds;
      const sourceEnergy =
        sourceGroups.length > 0
          ? average(sourceGroups.map((group) => group.averageEnergy))
          : finalGroup.averageEnergy;

      return {
        ...finalGroup,
        gapToLeaderSeconds: Math.round(
          sourceGap +
            (finalGroup.gapToLeaderSeconds - sourceGap) * transitionProgress,
        ),
        averageEnergy: round(
          sourceEnergy +
            (finalGroup.averageEnergy - sourceEnergy) * transitionProgress,
          1,
        ),
      };
    });

    const visibleBreakawayRiderIds = new Set(
      groups
        .filter((group) => group.type === "breakaway")
        .flatMap((group) => group.riderIds),
    );

    return {
      ...frame,
      groups: normalizeRoadSnapshotGroups(
        accumulateRaceGroupGapsFromLeader(
          groups.sort(
            (first, second) =>
              first.gapToLeaderSeconds - second.gapToLeaderSeconds ||
              first.id.localeCompare(second.id),
          ),
        ),
      ),
      ...(frame.frontDynamics
        ? {
            frontDynamics: {
              ...frame.frontDynamics,
              activeRelayRiderIds:
                frame.frontDynamics.activeRelayRiderIds.filter((riderId) =>
                  visibleBreakawayRiderIds.has(riderId),
                ),
            },
          }
        : {}),
    };
  });
}

export function accumulateRaceGroupGapsFromLeader(
  groups: RaceGroupSnapshot[],
): RaceGroupSnapshot[] {
  let previousGapSeconds = 0;

  return groups.map((group, index) => {
    const gapToLeaderSeconds =
      index === 0
        ? 0
        : Math.max(previousGapSeconds, Math.max(0, group.gapToLeaderSeconds));
    previousGapSeconds = gapToLeaderSeconds;

    return {
      ...group,
      gapToLeaderSeconds,
    };
  });
}

/**
 * Nomenclature publique unique, fondée uniquement sur la position par rapport
 * au peloton : E1..En devant, A1..An derrière. L'origine du groupe (attaque,
 * poursuite, chute, fatigue ou grupetto) ne change jamais son nom affiché.
 */
export function normalizeRoadSnapshotGroups(
  groups: RaceGroupSnapshot[],
): RaceGroupSnapshot[] {
  const sortedGroups = groups
    .map(cloneRaceGroupSnapshot)
    .sort(
      (first, second) =>
        first.gapToLeaderSeconds - second.gapToLeaderSeconds ||
        first.id.localeCompare(second.id),
    );
  const explicitPelotonIndex = sortedGroups.findIndex(
    (group) => group.type === "peloton",
  );
  const initialPelotonIndex =
    explicitPelotonIndex >= 0
      ? explicitPelotonIndex
      : sortedGroups.reduce((bestIndex, group, index) => {
          if (group.type === "time_trial") return bestIndex;
          if (bestIndex < 0) return index;
          const bestGroup = sortedGroups[bestIndex];
          return group.riderIds.length > bestGroup.riderIds.length
            ? index
            : bestIndex;
        }, -1);
  if (initialPelotonIndex < 0) return sortedGroups;

  const initialPeloton = sortedGroups[initialPelotonIndex];
  const groupsAtPelotonPosition = sortedGroups.filter(
    (group) =>
      group.gapToLeaderSeconds === initialPeloton.gapToLeaderSeconds,
  );
  const groupsAwayFromPeloton = sortedGroups.filter(
    (group) => !groupsAtPelotonPosition.includes(group),
  );
  const mergedPelotonRiderIds = [
    ...new Set(groupsAtPelotonPosition.flatMap((group) => group.riderIds)),
  ].sort();
  const mergedPelotonRiderCount = groupsAtPelotonPosition.reduce(
    (total, group) => total + group.riderIds.length,
    0,
  );
  const mergedPeloton: RaceGroupSnapshot = {
    ...cloneRaceGroupSnapshot(initialPeloton),
    id:
      groupsAtPelotonPosition.length === 1
        ? initialPeloton.id
        : `peloton-${mergedPelotonRiderIds.join("-")}`,
    label: "Peloton",
    type: "peloton",
    riderIds: mergedPelotonRiderIds,
    averageEnergy:
      mergedPelotonRiderCount > 0
        ? round(
            groupsAtPelotonPosition.reduce(
              (total, group) =>
                total + group.averageEnergy * group.riderIds.length,
              0,
            ) / mergedPelotonRiderCount,
            1,
          )
        : initialPeloton.averageEnergy,
  };
  const normalizedGroups = [...groupsAwayFromPeloton, mergedPeloton].sort(
    (first, second) =>
      first.gapToLeaderSeconds - second.gapToLeaderSeconds ||
      (first.type === "peloton" ? -1 : second.type === "peloton" ? 1 : 0) ||
      first.id.localeCompare(second.id),
  );
  const leadingGapSeconds = normalizedGroups[0]?.gapToLeaderSeconds ?? 0;
  for (const group of normalizedGroups) {
    group.gapToLeaderSeconds = Math.max(
      0,
      group.gapToLeaderSeconds - leadingGapSeconds,
    );
  }
  const pelotonIndex = normalizedGroups.findIndex(
    (group) => group.type === "peloton",
  );

  let escapedGroupNumber = 0;
  let delayedGroupNumber = 0;
  return normalizedGroups.map((group, index) => {
    if (index < pelotonIndex) {
      escapedGroupNumber += 1;
      return {
        ...cloneRaceGroupSnapshot(group),
        label: `Échappée E${escapedGroupNumber}`,
        type: "breakaway",
      };
    }
    if (index === pelotonIndex) {
      return {
        ...cloneRaceGroupSnapshot(group),
        label: "Peloton",
        type: "peloton",
      };
    }

    delayedGroupNumber += 1;
    return {
      ...cloneRaceGroupSnapshot(group),
      label: `Attardés A${delayedGroupNumber}`,
      type: "dropped",
    };
  });
}

function cloneRaceGroupSnapshot(group: RaceGroupSnapshot): RaceGroupSnapshot {
  return { ...group, riderIds: [...group.riderIds] };
}

/**
 * Lorsqu'une échappée est reprise, son retard réel est déjà contenu dans son
 * horloge. `lostTimeSeconds` a pu être mesuré par rapport à plusieurs groupes
 * successifs et ne doit jamais être ajouté une seconde fois au temps du
 * peloton.
 */
export function resolveCaughtBreakawayElapsedTime(
  riderElapsedTimeSeconds: number,
  pelotonElapsedTimeSeconds: number,
) {
  return (
    pelotonElapsedTimeSeconds +
    Math.max(8, riderElapsedTimeSeconds - pelotonElapsedTimeSeconds)
  );
}

function toGroupSnapshot(
  type: "breakaway" | "chase" | "peloton" | "dropped",
  label: string,
  states: RiderState[],
  gapToLeaderSeconds: number,
): RaceGroupSnapshot {
  return {
    id: `${type}-${states
      .map((state) => state.rider.id)
      .sort()
      .join("-")}`,
    label,
    type,
    riderIds: states.map((state) => state.rider.id),
    gapToLeaderSeconds,
    elapsedTimeSeconds: round(
      average(states.map((state) => state.elapsedTimeSeconds)),
      3,
    ),
    averageEnergy: round(average(states.map((state) => state.energy)), 1),
  };
}

export function getRaceObjectiveControllingTeamIds({
  baseControllingTeamIds,
  teamStrategies,
  likelyMassSprint,
}: {
  baseControllingTeamIds: Set<string>;
  teamStrategies: RaceTeamStrategy[];
  likelyMassSprint: boolean;
}) {
  const controllingTeamIds = new Set(baseControllingTeamIds);

  for (const strategy of teamStrategies) {
    if (strategy.chasePolicy === "never") {
      controllingTeamIds.delete(strategy.teamId);
      continue;
    }
    if (strategy.chasePolicy === "always") {
      controllingTeamIds.add(strategy.teamId);
      continue;
    }
    if (
      strategy.objective === "stage_win" &&
      !stageWinTargetsBreakaway(strategy, likelyMassSprint)
    ) {
      controllingTeamIds.add(strategy.teamId);
      continue;
    }
    if (
      strategy.objective === "mountain_points" ||
      (strategy.objective === "stage_win" &&
        stageWinTargetsBreakaway(strategy, likelyMassSprint))
    ) {
      controllingTeamIds.delete(strategy.teamId);
    }
  }

  return controllingTeamIds;
}

function stageWinTargetsBreakaway(
  strategy: RaceTeamStrategy,
  likelyMassSprint: boolean,
) {
  return (
    !likelyMassSprint ||
    strategy.breakawayPolicy === "target" ||
    strategy.breakawayRiderId !== null
  );
}

function getExplicitPelotonChaseDemand({
  states,
  teamStrategies,
  breakawayThreat,
  generalClassificationLeaderId,
  likelyMassSprint,
}: {
  states: Map<string, RiderState>;
  teamStrategies: RaceTeamStrategy[];
  breakawayThreat: number;
  generalClassificationLeaderId: string | null;
  likelyMassSprint: boolean;
}) {
  if (teamStrategies.length === 0) return 0;

  const generalLeaderTeamId = generalClassificationLeaderId
    ? states.get(generalClassificationLeaderId)?.rider.teamId
    : null;
  let demand = 0;

  for (const strategy of teamStrategies) {
    if (strategy.chasePolicy === "never") continue;
    const activeTeamStates = [...states.values()].filter(
      (state) =>
        state.rider.teamId === strategy.teamId &&
        state.group === "peloton" &&
        state.energy >= 12,
    );
    if (activeTeamStates.length === 0) continue;

    const teamRiderIsAhead = [...states.values()].some(
      (state) =>
        state.rider.teamId === strategy.teamId &&
        (state.group === "breakaway" ||
          state.group === "breakaway_2" ||
          state.group === "chase"),
    );
    if (teamRiderIsAhead && strategy.chasePolicy !== "always") continue;

    if (strategy.chasePolicy === "always") demand = Math.max(demand, 1);
    if (strategy.objective === "sprint" && likelyMassSprint) {
      demand = Math.max(demand, 0.96);
    }
    if (
      strategy.objective === "stage_win" &&
      !stageWinTargetsBreakaway(strategy, likelyMassSprint)
    ) {
      demand = Math.max(demand, 0.88);
    }
    if (
      strategy.chasePolicy === "protect_lead" &&
      breakawayThreat >= 0.3 &&
      (generalLeaderTeamId === strategy.teamId ||
        activeTeamStates.some((state) => isRaceLeaderRole(state.rider.role)))
    ) {
      demand = Math.max(demand, 0.82);
    }
    if (
      strategy.chasePolicy === "dangerous_breakaway" &&
      breakawayThreat >= 0.35
    ) {
      demand = Math.max(demand, 0.68);
    }
    if (
      strategy.objective === "general_classification" &&
      breakawayThreat >= 0.42
    ) {
      demand = Math.max(demand, 0.74);
    }
  }

  return demand;
}

export function getAutomaticLeaderAttackInterest({
  isStageRace,
  hasEstablishedGeneralClassification,
  generalClassificationThreat,
  generalClassificationStageInterest,
}: {
  isStageRace: boolean;
  hasEstablishedGeneralClassification: boolean;
  generalClassificationThreat: number;
  generalClassificationStageInterest: number;
}) {
  if (!isStageRace || !hasEstablishedGeneralClassification) return 1;

  const naturalInterest = clamp(
    generalClassificationStageInterest * 0.72 +
      generalClassificationThreat * 0.52,
    0.08,
    1,
  );

  // Letting a harmless breakaway contest the stage must not neutralize the
  // battle between GC riders behind it. On decisive terrain the favourites
  // still attack one another even when they have no sporting reason to spend
  // domestiques bringing the escape back.
  return naturalInterest;
}

function getStrategyChaseModifier({
  states,
  explicitControlTeamIds,
  teamStrategies,
  breakawayThreat,
  raceProgress,
  generalClassificationLeaderId,
  likelyMassSprint,
}: {
  states: Map<string, RiderState>;
  explicitControlTeamIds: ReadonlySet<string>;
  teamStrategies: RaceTeamStrategy[];
  breakawayThreat: number;
  raceProgress: number;
  generalClassificationLeaderId: string | null;
  likelyMassSprint: boolean;
}) {
  if (teamStrategies.length === 0) return 0;

  const generalLeaderTeamId = generalClassificationLeaderId
    ? states.get(generalClassificationLeaderId)?.rider.teamId
    : null;
  const modifiers = teamStrategies.map((strategy) => {
    const activeTeamStates = [...states.values()].filter(
      (state) =>
        state.rider.teamId === strategy.teamId &&
        state.group === "peloton" &&
        state.energy >= 12,
    );
    if (activeTeamStates.length === 0) return 0;
    if (strategy.chasePolicy === "never") return -0.08;

    const dangerPacerIsAvailable = activeTeamStates.some(
      (state) =>
        state.rider.id === strategy.dangerPacerRiderId &&
        state.rider.generalClassificationProtected !== true,
    );
    const teamLeaderIsPresent = activeTeamStates.some((state) =>
      isRaceLeaderRole(state.rider.role),
    );
    const teamRiderIsAhead = [...states.values()].some(
      (state) =>
        state.rider.teamId === strategy.teamId &&
        (state.group === "breakaway" ||
          state.group === "breakaway_2" ||
          state.group === "chase"),
    );
    const mountainTargetIsAhead = [...states.values()].some(
      (state) =>
        state.rider.teamId === strategy.teamId &&
        state.rider.mountainPointsTarget &&
        (state.group === "breakaway" ||
          state.group === "breakaway_2" ||
          state.group === "chase"),
    );
    let modifier =
      strategy.collectivePosture === "aggressive"
        ? 0.035
        : strategy.collectivePosture === "conservative"
          ? -0.035
          : 0;

    if (strategy.chasePolicy === "always") {
      modifier += 0.11;
    } else if (
      strategy.chasePolicy === "dangerous_breakaway" &&
      breakawayThreat >= 0.35
    ) {
      modifier += 0.08;
    } else if (
      strategy.chasePolicy === "protect_lead" &&
      breakawayThreat >= 0.3 &&
      (generalLeaderTeamId === strategy.teamId || teamLeaderIsPresent)
    ) {
      modifier += 0.09;
    }

    if (
      dangerPacerIsAvailable &&
      breakawayThreat >= 0.32
    ) {
      modifier += 0.07;
    }
    if (
      strategy.objective === "stage_win" &&
      !stageWinTargetsBreakaway(strategy, likelyMassSprint) &&
      raceProgress >= 0.4
    ) {
      modifier += 0.075;
    } else if (
      strategy.objective === "stage_win" &&
      stageWinTargetsBreakaway(strategy, likelyMassSprint) &&
      teamRiderIsAhead
    ) {
      modifier -= 0.1;
    } else if (strategy.objective === "mountain_points") {
      modifier -= mountainTargetIsAhead ? 0.1 : 0.035;
    } else if (strategy.objective === "sprint" && raceProgress >= 0.48) {
      modifier += 0.055;
    } else if (
      strategy.objective === "general_classification" &&
      breakawayThreat >= 0.42
    ) {
      modifier += 0.04;
    } else if (strategy.objective === "breakaway") {
      modifier -= 0.035;
    }

    return teamRiderIsAhead && !explicitControlTeamIds.has(strategy.teamId)
      ? Math.min(0, modifier)
      : modifier;
  });
  const strongestPositive = Math.max(0, ...modifiers);
  const strongestNegative = Math.min(0, ...modifiers);
  return clamp(strongestPositive + strongestNegative, -0.1, 0.24);
}

function getPelotonChaseWorkers(
  peloton: RiderState[],
  controllingTeamIds: Set<string>,
) {
  return [...groupBy(peloton, (state) => state.rider.teamId).entries()]
    .filter(([teamId]) => controllingTeamIds.has(teamId))
    .flatMap(([, teamStates]) =>
      getPreferredGeneralSupportHelpers(teamStates),
    );
}

function accrueCollectiveWorkload({
  state,
  segment,
  chasePressure,
  supportingDetachedLeader,
  protectingLeader,
  pelotonWorker,
  leadoutFinalWork,
}: {
  state: RiderState;
  segment: RaceStageSegment;
  chasePressure: number;
  supportingDetachedLeader: boolean;
  protectingLeader: boolean;
  pelotonWorker: boolean;
  leadoutFinalWork: boolean;
}) {
  if (
    isRaceLeaderRole(state.rider.role) ||
    isRaceSprinterRole(state.rider.role) ||
    isRaceProtectedRiderRole(state.rider.role) ||
    state.rider.generalClassificationProtected === true
  ) {
    return;
  }

  const effortPerTenKilometers = supportingDetachedLeader
    ? 2.35
    : pelotonWorker
      ? 1.9 + chasePressure * 0.7
      : leadoutFinalWork
        ? 1.45
        : protectingLeader
          ? 0.9
          : 0;
  if (effortPerTenKilometers <= 0) return;

  state.collectiveWorkload = clamp(
    (state.collectiveWorkload ?? 0) +
      (segment.distanceKm / 10) * effortPerTenKilometers,
    0,
    48,
  );
}

function selectActivePelotonChaseWorkers({
  peloton,
  controllingTeamIds,
  segment,
  chasePressure,
}: {
  peloton: RiderState[];
  controllingTeamIds: Set<string>;
  segment: RaceStageSegment;
  chasePressure: number;
}) {
  if (chasePressure < 0.35) return [];

  const workersByTeam = groupBy(
    getPelotonChaseWorkers(peloton, controllingTeamIds),
    (state) => state.rider.teamId,
  );

  return [...workersByTeam.values()].flatMap((teamWorkers) => {
    const activeCount =
      chasePressure >= 0.72 && teamWorkers.length >= 2 ? 2 : 1;

    return [...teamWorkers]
      .sort(
        (first, second) =>
          (first.collectiveWorkload ?? 0) - (second.collectiveWorkload ?? 0) ||
          (second.rider.raceDuty === "danger_pacer" ? 1 : 0) -
            (first.rider.raceDuty === "danger_pacer" ? 1 : 0) ||
          getStateTerrainRating(second, segment) -
            getStateTerrainRating(first, segment),
      )
      .slice(0, activeCount);
  });
}

function selectSelectiveTeamTempoWorkers({
  peloton,
  controllingTeamIds,
  protectedRiderIds,
  segment,
  segmentIndex,
  segmentCount,
}: {
  peloton: RiderState[];
  controllingTeamIds: Set<string>;
  protectedRiderIds: Set<string>;
  segment: RaceStageSegment;
  segmentIndex: number;
  segmentCount: number;
}) {
  const selectiveTerrain =
    segment.terrain === "climb" || segment.surface === "cobbles";
  if (
    !selectiveTerrain ||
    segmentIndex < Math.max(1, Math.floor(segmentCount * 0.45))
  ) {
    return [];
  }

  return [...groupBy(peloton, (state) => state.rider.teamId).entries()].flatMap(
    ([teamId, teamStates]) => {
      if (!controllingTeamIds.has(teamId) || teamStates.length < 3) return [];
      const hasProtectedTarget = teamStates.some(
        (state) =>
          protectedRiderIds.has(state.rider.id) ||
          isRaceLeaderRole(state.rider.role) ||
          isRaceProtectedRiderRole(state.rider.role) ||
          state.rider.generalClassificationProtected === true,
      );
      if (!hasProtectedTarget) return [];

      const helpers = getPreferredGeneralSupportHelpers(
        teamStates.filter((state) => state.energy >= 12),
      );
      const activeCount =
        segmentIndex >= segmentCount - 2 && helpers.length >= 3 ? 2 : 1;

      return [...helpers]
        .sort(
          (first, second) =>
            (first.collectiveWorkload ?? 0) -
              (second.collectiveWorkload ?? 0) ||
            (second.rider.raceDuty === "lieutenant" ? 1 : 0) -
              (first.rider.raceDuty === "lieutenant" ? 1 : 0) ||
            getStateTerrainRating(second, segment) -
              getStateTerrainRating(first, segment),
        )
        .slice(0, activeCount);
    },
  );
}

function getPelotonChaseCapacity(
  peloton: RiderState[],
  segment: RaceStageSegment,
  controllingTeamIds: Set<string>,
) {
  if (peloton.length === 0 || controllingTeamIds.size === 0) {
    return 0.08;
  }

  const workers = getPelotonChaseWorkers(peloton, controllingTeamIds);
  if (workers.length === 0) return 0.12;

  const workerStrength = average(
    workers.map(
      (state) =>
        getStateTerrainRating(state, segment) * 0.64 +
        state.rider.ratings.endurance * 0.2 +
        state.energy * 0.16 -
        Math.max(0, (state.collectiveWorkload ?? 0) - 5) * 0.25,
    ),
  );
  const expectedWorkers = Math.max(2, controllingTeamIds.size * 1.7);
  const workerCoverage = clamp(workers.length / expectedWorkers, 0, 1);
  const representedTeams =
    new Set(workers.map((state) => state.rider.teamId)).size /
    controllingTeamIds.size;

  return clamp(
    workerCoverage * 0.42 +
      representedTeams * 0.24 +
      clamp((workerStrength - 48) / 30, 0, 1) * 0.34,
    0.08,
    1,
  );
}

function getTerrainRating(
  rider: RiderSimulationInput,
  segment: TerrainRatingSegment,
  climbRatingOverride?: number,
) {
  let rating: number;

  if (segment.terrain === "climb") {
    const gradient = Math.abs(segment.averageGradientPct);
    const climbLengthKm = segment.terrainRatingClimbLengthKm ?? segment.distanceKm;
    const mountainWeight = clamp(
      0.18 +
        Math.max(0, gradient - 3) * 0.07 +
        Math.max(0, climbLengthKm - 5) * 0.025,
      0.18,
      0.82,
    );
    rating = climbRatingOverride ?? (
      rider.ratings.mountain * mountainWeight +
      rider.ratings.hills * (1 - mountainWeight)
    );
  } else if (segment.terrain === "descent") {
    rating = rider.ratings.downhill * 0.72 + rider.ratings.resistance * 0.28;
  } else {
    rating = rider.ratings.flat;
  }

  if (segment.surface === "cobbles") {
    rating = isUrbanCobbles(segment)
      ? rating * 0.82 + rider.ratings.cobbles * 0.18
      : rating * 0.36 + rider.ratings.cobbles * 0.64;
  }

  rating += getRiderPhysiologyTerrainModifier({
    physiology: rider.physiology,
    ratings: rider.ratings,
    segment,
    abilities: rider,
  });

  return (
    rating +
    getCrowdSurgePerformanceBonus(rider, segment) +
    getRaceDayBonus(rider) +
    getCyclocrossmanTerrainBonus({
      hasCyclocrossman: hasSpecialAbility(rider, "cyclocrossman"),
      terrain: segment.terrain,
      surface: segment.surface,
      distanceKm: segment.distanceKm,
      averageGradientPct: segment.averageGradientPct,
    })
  );
}

export function getHillyClimbSelectionRating(
  rider: RiderSimulationInput,
  segment: RaceStageSegment,
  accumulatedClimbLoad: number,
) {
  const baseRating = getTerrainRating(rider, segment);
  const gradient = Math.abs(segment.averageGradientPct);
  if (segment.terrain !== "climb" || gradient >= 6) {
    return baseRating;
  }

  const mountainAdvantage = Math.max(
    0,
    rider.ratings.mountain - rider.ratings.hills,
  );
  const freshMountainSupport =
    mountainAdvantage * 0.32 * clamp(1 - accumulatedClimbLoad / 54, 0, 1);
  const repetitionPenalty =
    Math.max(0, accumulatedClimbLoad - 28) * (mountainAdvantage / 25) * 0.3;

  return baseRating + freshMountainSupport - repetitionPenalty;
}

export function getNextHillyClimbLoad(
  currentLoad: number,
  segment: RaceStageSegment,
  profileType: RaceProfileType,
) {
  if (profileType !== "hilly" && profileType !== "mountain") return 0;

  const gradient = Math.abs(segment.averageGradientPct);
  if (segment.terrain === "climb") {
    const gradientFactor =
      profileType === "mountain"
        ? clamp(0.72 + gradient / 20, 0.82, 1.28)
        : gradient < 6
          ? 0.55 + gradient / 12
          : 0.38;
    return currentLoad + segment.distanceKm * gradientFactor;
  }

  const recoveryPerKm =
    profileType === "mountain"
      ? segment.terrain === "descent"
        ? 0.1
        : 0.04
      : segment.terrain === "descent"
        ? 0.04
        : 0.02;
  return Math.max(0, currentLoad - segment.distanceKm * recoveryPerKm);
}

function getSegmentSelectionDifficulty(
  segment: RaceStageSegment,
  profileType: RaceProfileType,
  hillyClimbLoad: number,
) {
  if (segment.surface === "cobbles") {
    // Rolling urban paving costs energy and rewards handling, but does not
    // create classic-style terrain ruptures in a fresh, compact peloton.
    if (isUrbanCobbles(segment)) {
      return clamp(0.35 + segment.distanceKm / 40, 0.35, 0.5);
    }
    return clamp(
      0.65 +
        segment.distanceKm / 30 +
        Math.abs(segment.averageGradientPct) / 15,
      0.65,
      1.35,
    );
  }
  if (segment.terrain !== "climb") return 0;

  const gradient = Math.abs(segment.averageGradientPct);
  const intrinsicDifficulty =
    (gradient / 8) * 0.55 + (Math.min(20, segment.distanceKm) / 20) * 0.45;
  const repetitionDifficulty =
    profileType === "hilly"
      ? clamp((hillyClimbLoad - 12) / 35, 0, 0.55)
      : profileType === "mountain"
        ? clamp((hillyClimbLoad - 4) / 24, 0, 0.65)
        : 0;

  return clamp(intrinsicDifficulty + repetitionDifficulty, 0, 1.4);
}
function getSelectionTerrainRating(
  rider: RiderSimulationInput,
  segment: RaceStageSegment,
  profileType: RaceProfileType,
  hillyClimbLoad: number,
) {
  if (profileType !== "hilly") {
    return getTerrainRating(rider, segment);
  }

  return getHillyClimbSelectionRating(rider, segment, hillyClimbLoad);
}

function getStateTerrainRating(state: RiderState, segment: RaceStageSegment) {
  return (
    getTerrainRating(state.rider, segment) +
    state.raceDayExecutionBonus * 0.65 -
    state.injuryPerformancePenalty - getStateWearPenalty(state) +
    (segment.surface === "cobbles"
      ? state.cobblesSectorExecutionBonus
      : 0)
  );
}

function getStateSelectionTerrainRating(
  state: RiderState,
  segment: RaceStageSegment,
  profileType: RaceProfileType,
  hillyClimbLoad: number,
) {
  return (
    getSelectionTerrainRating(
      state.rider,
      segment,
      profileType,
      hillyClimbLoad,
    ) +
    state.raceDayExecutionBonus * 0.65 -
    state.injuryPerformancePenalty - getStateWearPenalty(state) +
    (segment.surface === "cobbles"
      ? state.cobblesSectorExecutionBonus
      : 0)
  );
}

export function splitElapsedRiderGroups<
  TState extends { elapsedTimeSeconds: number },
>(
  states: TState[],
  maximumGapSeconds: number,
) {
  const ordered = states
    .map((state, sourceIndex) => ({ state, sourceIndex }))
    .sort(
      (first, second) =>
        first.state.elapsedTimeSeconds - second.state.elapsedTimeSeconds ||
        first.sourceIndex - second.sourceIndex,
    )
    .map(({ state }) => state);
  const groups: TState[][] = [];

  for (const state of ordered) {
    const current = groups.at(-1);
    const groupLeader = current?.[0];
    if (
      !current ||
      !groupLeader ||
      state.elapsedTimeSeconds - groupLeader.elapsedTimeSeconds >
        maximumGapSeconds
    ) {
      groups.push([state]);
    } else {
      current.push(state);
    }
  }

  return groups;
}

function indexRiderStateGroupsByRiderId(groups: RiderState[][]) {
  const groupsByRiderId = new Map<string, RiderState[]>();

  for (const group of groups) {
    for (const state of group) {
      groupsByRiderId.set(state.rider.id, group);
    }
  }

  return groupsByRiderId;
}

export function getElapsedGroupGapSeconds(
  states: Array<{ elapsedTimeSeconds: number }>,
  referenceTimeSeconds: number,
) {
  return Math.max(
    0,
    average(states.map((state) => state.elapsedTimeSeconds)) -
      referenceTimeSeconds,
  );
}

function getDecisiveRoadFinishRating(
  rider: RiderSimulationInput,
  segments: RaceStageSegment[],
) {
  const decisiveSegments = segments.slice(-4);
  let weightedRating = 0;
  let totalWeight = 0;

  decisiveSegments.forEach((segment, index) => {
    const recency =
      0.85 + (index / Math.max(1, decisiveSegments.length - 1)) * 0.3;
    const selectivity =
      segment.terrain === "climb"
        ? 1.45
        : segment.surface === "cobbles"
          ? 1.3
          : segment.terrain === "descent"
            ? 0.45
            : 1;
    const weight = Math.max(1, segment.distanceKm) * recency * selectivity;
    weightedRating += (getTerrainRating(rider, segment) - getCrowdSurgePerformanceBonus(rider, segment)) * weight;
    totalWeight += weight;
  });

  return totalWeight > 0
    ? weightedRating / totalWeight
    : getTerrainRating(rider, segments.at(-1)!);
}

function getTimeTrialSegmentRating(
  rider: RiderSimulationInput,
  segment: TimeTrialClimbSegment,
  stageType: SimulationStageType,
  pistardBonus = 0,
) {
  const clockRating =
    stageType === "prologue" ? rider.ratings.prologue : rider.ratings.timeTrial;
  const climbWeights = segment.timeTrialClimbWeights;
  if (climbWeights) {
    const terrainWeight = climbWeights.mountain + climbWeights.hills + climbWeights.flat;
    const terrainRating = (
      rider.ratings.mountain * climbWeights.mountain +
      rider.ratings.hills * climbWeights.hills +
      rider.ratings.flat * climbWeights.flat
    ) / terrainWeight;
    const terrainAdjustment = (getTerrainRating(rider, segment, terrainRating) - terrainRating) * terrainWeight;
    return getTimeTrialClimbRating({ ...rider.ratings, timeTrial: clockRating }, climbWeights) +
      rider.form * climbWeights.form + terrainAdjustment +
      getCrowdSurgePerformanceBonus(rider, segment) * 0.73 +
      getRaceDayBonus(rider) * 0.73 +
      getRiderPhysiologyProfileModifier({
        physiology: rider.physiology,
        ratings: rider.ratings,
        profileType: "time_trial",
        abilities: rider,
      }) * 0.73 + pistardBonus;
  }
  return (
    clockRating * 0.58 +
    getTerrainRating(rider, segment) * 0.27 +
    rider.ratings.endurance * 0.1 +
    rider.form * 0.05 +
    getCrowdSurgePerformanceBonus(rider, segment) * 0.73 +
    getRaceDayBonus(rider) * 0.73 +
    getRiderPhysiologyProfileModifier({
      physiology: rider.physiology,
      ratings: rider.ratings,
      profileType: "time_trial",
      abilities: rider,
    }) *
      0.73 +
    pistardBonus
  );
}

function getStageSuitability(
  rider: RiderSimulationInput,
  segments: RaceStageSegment[],
) {
  const distance = Math.max(
    1,
    segments.reduce((total, segment) => total + segment.distanceKm, 0),
  );
  const terrainScore = segments.reduce(
    (total, segment) =>
      total + getTerrainRating(rider, segment) * segment.distanceKm,
    0,
  );
  return (
    (terrainScore / distance) * 0.75 +
    rider.ratings.endurance * 0.15 +
    rider.form * 0.1 +
    getRaceDayBonus(rider) * 0.25
  );
}

// A TTT has no individual public favorite. Keep its existing automatic roles:
// changing the protected rider would also change shelter and relay allocation.
function getTeamTimeTrialAutomaticLeaderScore(
  rider: RiderSimulationInput,
  segments: RaceStageSegment[],
  profileType: RaceProfileType,
) {
  const physiologyModifier = getRiderPhysiologyProfileModifier({
    physiology: rider.physiology,
    ratings: rider.ratings,
    profileType,
    abilities: rider,
  });
  if (profileType === "hilly") {
    return (
      rider.ratings.hills * 0.5 +
      rider.ratings.acceleration * 0.22 +
      rider.ratings.resistance * 0.1 +
      rider.ratings.endurance * 0.08 +
      rider.form * 0.1 +
      getRaceDayBonus(rider) +
      physiologyModifier
    );
  }

  if (profileType === "mountain") {
    return (
      rider.ratings.mountain * 0.5 +
      rider.ratings.hills * 0.14 +
      rider.ratings.endurance * 0.12 +
      rider.ratings.recovery * 0.12 +
      rider.form * 0.12 +
      getRaceDayBonus(rider) +
      physiologyModifier
    );
  }

  if (profileType === "cobbles") {
    return (
      rider.ratings.cobbles * 0.46 +
      rider.ratings.flat * 0.16 +
      rider.ratings.resistance * 0.14 +
      rider.ratings.endurance * 0.12 +
      rider.form * 0.12 +
      getRaceDayBonus(rider) +
      physiologyModifier
    );
  }

  return getStageSuitability(rider, segments);
}

function isBreakawaySpecialist(rider: RiderSimulationInput) {
  const competingProfileRating = Math.max(
    rider.ratings.mountain,
    rider.ratings.hills,
    rider.ratings.sprint,
    rider.ratings.cobbles,
    rider.ratings.flat,
    rider.ratings.timeTrial,
  );
  return rider.ratings.breakaway > competingProfileRating;
}

function applyPerformancePreparationBonuses(
  ratings: RiderSimulationRatings,
  preparations: RiderSimulationInput["performancePreparations"],
  gameDayIndex: number | undefined,
): RiderSimulationRatings {
  if (gameDayIndex === undefined || !preparations?.length) return ratings;
  const activePreparations = preparations.filter(
    (preparation) =>
      gameDayIndex >= preparation.bonusStartGameDay &&
      gameDayIndex <= preparation.bonusEndGameDay,
  );
  if (!activePreparations.length) return ratings;
  const next = { ...ratings };
  for (const preparation of activePreparations) {
    for (const key of PERFORMANCE_PREPARATION_FACILITIES[preparation.type]?.ratingKeys ?? []) {
      next[key] = Math.min(100, next[key] + preparation.ratingBonus);
    }
  }
  return next;
}

export function applyNationalTechnicalLabBonus(
  ratings: RiderSimulationRatings,
  stageType: SimulationStageType,
  bonusPercentage = 0,
): RiderSimulationRatings {
  const isTimeTrial =
    stageType === "individual_time_trial" ||
    stageType === "team_time_trial" ||
    stageType === "prologue";
  const normalizedBonus = clamp(bonusPercentage, 0, 1);
  if (!isTimeTrial || normalizedBonus === 0) return ratings;

  const multiplier = 1 + normalizedBonus / 100;
  return {
    ...ratings,
    timeTrial: Math.min(100, ratings.timeTrial * multiplier),
    prologue: Math.min(100, ratings.prologue * multiplier),
  };
}

function getRaceDayBonus(rider: RiderSimulationInput) {
  return (
    (rider.localRaceBonus ?? 0) +
    getRiderExperienceRaceBonus(rider.careerRaceDays ?? 0)
  );
}

function getRiderRaceDayExecutionBonus(
  input: StageSimulationInput,
  rider: RiderSimulationInput,
) {
  const random = createSeededRandom(
    `${input.id}:${input.seed}:race-execution:${rider.id}`,
  );

  return round(
    clamp(
      getControlledRaceDayExecutionSwing({
        firstRoll: random(),
        secondRoll: random(),
        experienceRaceBonus: getRiderExperienceRaceBonus(
          rider.careerRaceDays ?? 0,
        ),
        hasMetronome: hasSpecialAbility(rider, "metronome"),
      }) +
        getRiderMoraleExecutionBias(
          rider.morale ?? DEFAULT_RIDER_MORALE,
        ),
      -5,
      5,
    ),
    3,
  );
}

export function getRiderCobblesSectorExecutionBonus(
  input: Pick<StageSimulationInput, "id" | "seed" | "profileType">,
  rider: Pick<
    RiderSimulationInput,
    "id" | "specialAbility" | "specialAbilities"
  >,
) {
  if (input.profileType !== "cobbles") return 0;

  const random = createSeededRandom(
    `${input.id}:${input.seed}:cobbles-sector-execution:${rider.id}`,
  );
  const rawBonus = (random() * 2 - 1) * 3;
  const adjustedBonus =
    hasSpecialAbility(rider, "cyclocrossman") && rawBonus < 0
      ? rawBonus * 0.6
      : rawBonus;
  return round(adjustedBonus, 3);
}

function getBaseSpeed(segment: RaceStageSegment) {
  if (segment.terrain === "climb") {
    return Math.max(13, 30 - Math.abs(segment.averageGradientPct) * 1.55);
  }
  if (segment.terrain === "descent") return 54;
  if (segment.surface === "cobbles") return 36;
  return 43;
}

function getDroppedRiderLoss(
  state: RiderState,
  segment: RaceStageSegment,
  frontTerrainRating: number,
  profileType: RaceProfileType,
  hillyClimbLoad: number,
  random: () => number,
) {
  return getDetachedRiderTerrainLoss({
    energy: state.energy,
    riderTerrainRating: getStateSelectionTerrainRating(
      state,
      segment,
      profileType,
      hillyClimbLoad,
    ),
    fieldTerrainRating: frontTerrainRating,
    selectionDifficulty: getSegmentSelectionDifficulty(
      segment,
      profileType,
      hillyClimbLoad,
    ),
    terrain: segment.terrain,
    surface: segment.surface,
    recoveryRoll: random(),
  });
}

export function getDetachedRiderTerrainLoss({
  energy = 100,
  riderTerrainRating,
  fieldTerrainRating,
  selectionDifficulty,
  terrain,
  surface,
  recoveryRoll,
}: {
  energy?: number;
  riderTerrainRating: number;
  fieldTerrainRating: number;
  selectionDifficulty: number;
  terrain: RaceStageSegment["terrain"];
  surface: RaceStageSegment["surface"];
  recoveryRoll: number;
}) {
  const terrainDeficit = Math.max(0, fieldTerrainRating - riderTerrainRating);
  const roll = clamp(recoveryRoll, 0, 1);
  const exhaustionLoss = terrain === "climb" || surface === "cobbles"
    ? Math.max(0, ABSOLUTE_EXHAUSTION_ENERGY - energy) *
      (2 + selectionDifficulty * 3)
    : 0;

  if (terrain === "climb") {
    // Detachment does not itself make an equally strong rider slower. This
    // preserves physically viable recovery after a mechanical or a wait,
    // while every weaker rider pays the same terrain deficit regardless
    // of whether their original detachment was physical or accidental.
    const deficitFactor = clamp(terrainDeficit / 4, 0, 1);
    return Math.max(exhaustionLoss,
      (2 + selectionDifficulty * 8 + roll * (2 + selectionDifficulty * 4)) *
        deficitFactor +
      terrainDeficit * (1.4 + selectionDifficulty * 2.6),
    );
  }

  if (terrain === "descent") {
    return 0.5 + terrainDeficit * 0.4 + roll * 1.5;
  }

  // Une fois distancé, le coureur ne continue pas à perdre des dizaines de
  // secondes sur chaque portion roulante : le gruppetto limite les dégâts.
  const flatLoss = 1 + terrainDeficit * 0.25 + roll * 2;
  return surface === "cobbles"
    ? Math.max(exhaustionLoss, flatLoss * clamp(terrainDeficit / 4, 0, 1))
    : flatLoss;
}

function getFrontTerrainRating(
  states: RiderState[],
  segment: RaceStageSegment,
  profileType: RaceProfileType,
  hillyClimbLoad: number,
) {
  if (states.length === 0) return 60;
  return average(
    getGroupPaceSetters(states, segment, 0.2).map((state) =>
      getStateSelectionTerrainRating(
        state,
        segment,
        profileType,
        hillyClimbLoad,
      ),
    ),
  );
}

/**
 * Un final roulant ne suffit pas à faire disparaître la sélection produite par
 * une difficulté proche de l'arrivée. En particulier, une côte raide placée
 * avant le dernier plat conduit à un sprint réduit, pas à un sprint massif.
 */
export function isLikelyMassSprint(segments: RaceStageSegment[]) {
  const finalSegment = segments.at(-1);
  if (
    !finalSegment ||
    finalSegment.terrain !== "flat" ||
    (finalSegment.surface !== "asphalt" && !isUrbanCobbles(finalSegment))
  ) {
    return false;
  }

  let distanceAfterSegmentKm = 0;
  const decisiveFinishWindowKm = 35;
  for (let index = segments.length - 1; index >= 0; index -= 1) {
    const segment = segments[index];
    if (distanceAfterSegmentKm >= decisiveFinishWindowKm) break;
    const distanceInsideWindowKm = Math.min(
      segment.distanceKm,
      decisiveFinishWindowKm - distanceAfterSegmentKm,
    );
    const gradient = Math.max(0, segment.averageGradientPct);
    const climbLoad = distanceInsideWindowKm * gradient;
    const decisiveClimb =
      segment.terrain === "climb" &&
      distanceInsideWindowKm >= 3 &&
      (gradient >= 8 ||
        climbLoad >= 28 ||
        (distanceInsideWindowKm >= 6 && gradient >= 5.5));
    const decisiveCobbles =
      segment.surface === "cobbles" && !isUrbanCobbles(segment) &&
      distanceInsideWindowKm >= 4;
    if (decisiveClimb || decisiveCobbles) return false;

    distanceAfterSegmentKm += segment.distanceKm;
  }

  const finalSegments = segments.slice(-3);
  return (
    finalSegments.length > 0 &&
    finalSegments.filter((segment) => segment.terrain === "flat").length >=
      Math.ceil(finalSegments.length * 0.66)
  );
}

export function getRoadFinishMode(
  segments: RaceStageSegment[],
  largestGroupSize: number,
): RoadFinishMode {
  if (isLikelyMassSprint(segments)) return "mass_sprint";

  return largestGroupSize >= 2 && isFlatSprintFinish(segments)
    ? "reduced_sprint"
    : "selective";
}

/** Surface has already affected speed, selection and energy in the final sector. */
export function isFlatSprintFinish(segments: RaceStageSegment[]) {
  return segments.at(-1)?.terrain === "flat";
}

export function isFlatRunInGroupSprint(
  segments: RaceStageSegment[],
  groupSize: number,
) {
  const finalSegment = segments.at(-1);

  return (
    groupSize >= FLAT_RUN_IN_GROUP_SPRINT_MINIMUM_RIDERS &&
    finalSegment?.terrain === "flat" &&
    (finalSegment.surface === "asphalt" || isUrbanCobbles(finalSegment))
  );
}

function setBestAutomaticFavoriteRole(
  riders: RiderSimulationInput[],
  role: "leader" | "leader_sprinter",
  scores: ReadonlyMap<string, number>,
) {
  const best = riders
    .map((rider) => ({ rider, score: scores.get(rider.id) ?? 0 }))
    .sort(compareRaceFavoriteCandidates)[0];
  if (best) best.rider.role = role;
}

function setBestAutomaticRole(
  riders: RiderSimulationInput[],
  role: RaceRole,
  score: (rider: RiderSimulationInput) => number,
) {
  const best = [...riders].sort(
    (first, second) => score(second) - score(first),
  )[0];
  if (best) best.role = role;
}

function validateSimulationInput(input: StageSimulationInput) {
  if (input.riders.length < 1) {
    throw new Error("Une simulation requiert au moins un coureur.");
  }
  if (input.segments.length === 0) {
    throw new Error("Une simulation requiert au moins un tronçon.");
  }
  if (
    new Set(input.riders.map((rider) => rider.id)).size !== input.riders.length
  ) {
    throw new Error("Chaque coureur doit posséder un identifiant unique.");
  }
  validateExplicitRoles(input.riders);
  validateTeamStrategies(input);
  validateTeamTacticalBriefings(input);
}

function validateTeamTacticalBriefings(input: StageSimulationInput) {
  const briefings = input.teamTacticalBriefings ?? [];
  if (
    new Set(briefings.map((briefing) => briefing.teamId)).size !==
    briefings.length
  ) {
    throw new Error(
      "Une équipe ne peut transmettre qu’un briefing tactique par étape.",
    );
  }

  for (const briefing of briefings) {
    if (
      !isRaceTacticalDoctrineCode(briefing.primaryDoctrine) ||
      (briefing.backupDoctrine !== null &&
        !isRaceTacticalDoctrineCode(briefing.backupDoctrine)) ||
      !Number.isInteger(briefing.centerLevel) ||
      briefing.centerLevel < 1 ||
      briefing.centerLevel > 5 ||
      !Array.isArray(briefing.primaryRiderIds) ||
      !Array.isArray(briefing.backupRiderIds)
    ) {
      throw new Error("Un briefing tactique transmis est invalide.");
    }
  }
}

function validateTimeTrialPlans(input: StageSimulationInput) {
  const plans = input.timeTrialPlans ?? {};
  if (Object.keys(plans).length === 0) return;
  if (
    input.stageType !== "individual_time_trial" &&
    input.stageType !== "team_time_trial" &&
    input.stageType !== "prologue"
  ) {
    throw new Error(
      "Une préparation chrono ne peut viser qu’un contre-la-montre.",
    );
  }

  const ridersById = new Map(input.riders.map((rider) => [rider.id, rider]));
  for (const [riderId, plan] of Object.entries(plans)) {
    if (!ridersById.has(riderId) || !isTimeTrialEffortMode(plan.effortMode)) {
      throw new Error(
        "Une consigne chrono vise un coureur ou un effort invalide.",
      );
    }
    if (
      plan.relaySharePct !== null &&
      (!Number.isFinite(plan.relaySharePct) ||
        plan.relaySharePct < 0 ||
        plan.relaySharePct > 100)
    ) {
      throw new Error("Un pourcentage de relais est invalide.");
    }
  }

  // Les RPC de préparation garantissent normalement une consigne complète à
  // 100 %. Une startlist peut toutefois évoluer après son enregistrement
  // (restauration d'urgence, blessure ou forfait). Le moteur sait déjà
  // renormaliser les relais présents et appliquer l'effort normal aux
  // coureurs sans consigne : refuser cet état historique bloquerait toute
  // l'homologation de la course.
}
function validateTeamStrategies(input: StageSimulationInput) {
  const strategies = input.teamStrategies ?? [];
  const ridersById = new Map(input.riders.map((rider) => [rider.id, rider]));
  const segmentNumbers = new Set(
    input.segments.map((segment) => segment.segmentNumber),
  );

  if (
    new Set(strategies.map((strategy) => strategy.teamId)).size !==
    strategies.length
  ) {
    throw new Error(
      "Une \u00e9quipe ne peut transmettre qu\u2019une strat\u00e9gie par \u00e9tape.",
    );
  }

  for (const strategy of strategies) {
    const dutyRiderIds = [
      strategy.lieutenantRiderId,
      strategy.dangerPacerRiderId,
      strategy.protectorRiderId,
      strategy.breakawayRiderId,
    ].filter((riderId): riderId is string => Boolean(riderId));
    if (new Set(dutyRiderIds).size !== dutyRiderIds.length) {
      throw new Error(
        "Un m\u00eame coureur ne peut pas cumuler deux missions tactiques.",
      );
    }
    if (
      dutyRiderIds.some(
        (riderId) => ridersById.get(riderId)?.teamId !== strategy.teamId,
      )
    ) {
      throw new Error(
        "Une mission tactique vise un coureur hors de l\u2019\u00e9quipe.",
      );
    }
    if (
      dutyRiderIds.some((riderId) => {
        const role = ridersById.get(riderId)?.role;
        return (
          role !== undefined &&
          (isRaceLeaderRole(role) ||
            isRaceSprinterRole(role) ||
            isRaceProtectedRiderRole(role))
        );
      })
    ) {
      throw new Error(
        "Les missions tactiques doivent être confiées à des équipiers.",
      );
    }
    if (strategy.attackOrders.length > MAX_RACE_ATTACK_ORDERS) {
      throw new Error(
        `Une \u00e9quipe ne peut pr\u00e9parer que ${MAX_RACE_ATTACK_ORDERS} attaques par \u00e9tape.`,
      );
    }
    if (
      strategy.attackOrders.some(
        (order) =>
          ridersById.get(order.riderId)?.teamId !== strategy.teamId ||
          !segmentNumbers.has(order.segmentNumber),
      )
    ) {
      throw new Error(
        "Un ordre d\u2019attaque vise un coureur ou un tron\u00e7on invalide.",
      );
    }
  }
}

function validateExplicitRoles(riders: RiderSimulationInput[]) {
  const teams = groupBy(riders, (rider) => rider.teamId);

  for (const teamRiders of teams.values()) {
    if (teamRiders.filter((rider) => rider.role === "leader").length > 1) {
      throw new Error("Une équipe ne peut désigner qu’un seul leader.");
    }
    if (
      teamRiders.filter((rider) => isRaceSprinterRole(rider.role)).length > 1
    ) {
      throw new Error(
        "Une équipe ne peut désigner qu’un seul sprinteur, simple ou protégé.",
      );
    }
    if (
      teamRiders.filter((rider) => isRaceProtectedRiderRole(rider.role))
        .length > 1
    ) {
      throw new Error(
        "Une équipe ne peut désigner qu’un seul coureur protégé.",
      );
    }
  }
}

function getExceptionalTeamSuperiorityRelief({
  state,
  peloton,
  segment,
  profileType,
  hillyClimbLoad,
}: {
  state: RiderState;
  peloton: RiderState[];
  segment: RaceStageSegment;
  profileType: RaceProfileType;
  hillyClimbLoad: number;
}) {
  const bestOutsideRating = Math.max(
    ...peloton
      .filter((candidate) => candidate.rider.teamId !== state.rider.teamId)
      .map((candidate) =>
        getStateSelectionTerrainRating(
          candidate,
          segment,
          profileType,
          hillyClimbLoad,
        ),
      ),
  );
  if (!Number.isFinite(bestOutsideRating)) return 0;

  const ownRating = getStateSelectionTerrainRating(
    state,
    segment,
    profileType,
    hillyClimbLoad,
  );
  return clamp((ownRating - bestOutsideRating - 6) / 8, 0, 0.82);
}

function getStatesInGroup(
  states: Map<string, RiderState>,
  group: RiderState["group"],
) {
  return [...states.values()].filter((state) => state.group === group);
}

function formatRiderList(states: RiderState[]) {
  const names = states.slice(0, 3).map((state) => state.rider.name);
  return states.length > 3
    ? `${names.join(", ")} et ${states.length - 3} autres`
    : names.join(", ");
}

function formatGap(seconds: number) {
  const rounded = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(rounded / 60);
  const remainingSeconds = rounded % 60;
  return minutes > 0
    ? `${minutes}’${String(remainingSeconds).padStart(2, "0")}”`
    : `${remainingSeconds}”`;
}

function formatDistance(distance: number) {
  return Number.isInteger(distance) ? String(distance) : distance.toFixed(1);
}

function groupBy<T, K>(items: T[], key: (item: T) => K) {
  const groups = new Map<K, T[]>();
  for (const item of items) {
    const itemKey = key(item);
    groups.set(itemKey, [...(groups.get(itemKey) ?? []), item]);
  }
  return groups;
}

function average(values: number[]) {
  return values.length === 0
    ? 0
    : values.reduce((total, value) => total + value, 0) / values.length;
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

function round(value: number, precision: number) {
  const factor = 10 ** precision;
  return Math.round(value * factor) / factor;
}

function createSeededRandom(seed: string | number) {
  let state = hashSeed(seed);
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function hashSeed(seed: string | number) {
  const value = String(seed);
  let hash = 2_166_136_261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16_777_619);
  }
  return hash >>> 0;
}
