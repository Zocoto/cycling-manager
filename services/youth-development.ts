import "server-only";
import { gameDayIndex, gameSeasonDayCount, getSeasonInstallmentDays } from "@/lib/game/season-clock";
import { getTrainingPersonalityBonus, type TrainingPersonalityBonus } from "@/lib/game/training-personality-bonus";

import { COUNTRY_MAP_COORDINATES } from "@/data/country-map-coordinates";
import {
  buildStackedBonusBreakdown,
  type BonusBreakdown,
} from "@/lib/game/bonus-breakdown";
import {
  applyNaturalizationDelayReduction,
  getBestNaturalizationRequiredDays,
  getFederalIntegrationOfficeEffects,
  getFederalScoutReportPrecisionBonusPercentage,
  getFederalStaffInstituteBonusPercentage,
  getFederationInfrastructureEffectPercentage,
  getNationalDetectionNetworkEffects,
  isFederalIntegrationOfficeSpecializationCode,
  isFederalStaffInstituteSpecializationCode,
} from "@/lib/game/federation-infrastructure-effects";
import { getSchoolCyclingPlanTransferPoints } from "@/lib/game/federation-school-cycling-plan";
import {
  calculateCountryBoundNaturalizationDays,
  evaluateNaturalizationEligibility,
  type NaturalizationEligibility,
} from "@/lib/game/naturalization";
import {
  applyInfrastructureEfficiencyBonus,
  applyInternationalCenterPotentialBonus,
  getInternationalCenterNetworkEffects,
} from "@/lib/game/infrastructure";
import { getInfrastructureSpecializationPowerPercentage } from "@/lib/game/infrastructure-specializations";
import {
  calculateCountryWorldReputationFromUciRank,
  calculateYouthScoutingQuality,
  calculateYouthSigningCosts,
  chooseYouthArchetype,
  createSeededRandom,
  generateYouthPotentialSteps,
  generateYouthRatings,
  getCountryYouthSpecialties,
  getScoutNationalityEfficiencyBonus,
  getScoutingCandidateCount,
  getYouthArchetypeProbabilities,
  getYouthScoutingReportDetailLevel,
  rollYouthNativeSpecialAbility,
  YOUTH_ARCHETYPES,
  YOUTH_ARCHETYPE_LABELS,
  YOUTH_RATING_KEYS,
  type YouthArchetype,
  type YouthRatings,
} from "@/lib/game/youth-development";
import { getRiderSportingProfile } from "@/lib/game/rider-profile";
import {
  parseRiderPersonalityKey,
  type RiderPersonalityKey,
} from "@/lib/game/rider-personalities";
import { createThirdGenerationRiderAvatarSeed } from "@/lib/rider-avatar";
import {
  getSpecialAbilityDefinition,
  type SpecialAbilityDefinition,
} from "@/lib/game/special-abilities";
import {
  getScoutingSupervisionPercentageForReport,
  getScoutingSupervisionReportWindow,
  getScoutingSupervisionStatus,
  normalizeScoutingSupervisionEffects,
  type ScoutingSupervisionStatus,
} from "@/lib/game/scouting-supervision";
import {
  createExactTransferScoutingReport,
  createStandardTransferScoutingReport,
  type TransferScoutingReport,
} from "@/lib/game/transfer-scouting";
import {
  TRAINER_SPECIALTY_LABELS,
  getStaffEffectPercentage,
  getScoutYouthBonuses,
  isTrainerSpecialty,
  type TrainerSpecialty,
} from "@/lib/game/staff";
import {
  getYouthCoachTalentSpecialty,
  getScoutTalentBonuses,
  describeStaffTalent,
  isStaffTalentForRole,
  STAFF_TALENT_DEFINITIONS,
  type StaffTalentCode,
  STAFF_NATIONALITY_EFFICIENCY_BONUS_PERCENTAGE,
  YOUTH_COACH_TALENT_PERCENTAGE_PER_LEVEL,
} from "@/lib/game/staff-talents";
import {
  YOUTH_COACH_NATIONALITY_BONUS_PERCENTAGE,
  calculateYouthAutomaticTrainingGain,
  getYouthAutomaticFirstDay,
  getYouthManualTrainingSlot,
  getYouthTrainingGameType,
  getYouthTrainingSessionVariance,
  getYouthTrainingNextRawRating,
  isYouthAutomaticTrainingDue,
  projectYouthRating,
  summarizeYouthSeasonTraining,
  type YouthManualTrainingSlot,
  type YouthSeasonTrainingSummary,
  type YouthTrainingDomain,
  type YouthTrainingGameType,
  type YouthTrainingMode,
} from "@/lib/game/youth-training";
import {
  generateRiderIdentities,
  hasRiderNameLibrary,
} from "@/lib/rider-names/generate-rider-identities";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { createSupabaseServerClient } from "@/lib/supabase/server";
import type { RiderMoraleEvent } from "@/lib/game/rider-morale";
import { loadTeamRosterCapacitySummary } from "@/services/team-roster-capacity";
import { getTeamSeasonScoutingVisibility } from "@/services/scouting-visibility";
import {
  getYouthScoutingCandidateAge,
  getYouthScoutingCandidateStatus,
  type YouthScoutingCandidateStatus,
} from "@/lib/game/youth-scouting-candidate-age";

type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;
type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

type Context = {
  teamId: string;
  teamSeasonId: string;
  teamName: string;
  currency: string;
  balance: number;
  seasonId: string;
  seasonName: string;
  gameYear: number;
  currentDayNumber: number;
  registrationCountryId: string;
  welcomeCenterLevel: number;
  welcomeCenterEfficiencyBonusPercentage: number;
  welcomeCenterSpecializationCode: string | null;
  federalIntegrationLevel: number;
  federalIntegrationSpecializationCode: string | null;
};

type TeamSpecializationState = {
  code: string | null;
  level: number;
  power: number;
};

type CountryRow = {
  id: string;
  name: string;
  iso_alpha2: string;
  is_active: boolean;
};

type CountryUciRankingRow = {
  season_id: string;
  season_name: string;
  country_id: string;
  uci_points: number | string;
  uci_rank: number | string | null;
};

type MissionRow = {
  id: string;
  team_id: string;
  season_id: string;
  scout_contract_id: string;
  country_id: string;
  start_day_number: number;
  duration_days: number;
  completes_day_number: number;
  status: "active" | "completed" | "cancelled";
  report_ready_at: string | null;
  report_viewed_at: string | null;
  scouting_supervision_bonus_percentage: number | string;
  created_at: string;
  federation_detection_bonus_percentage: number | string;
  federal_staff_bonus_percentage: number | string;
  federal_staff_spec_report_bonus_percentage: number | string;
  data_room_quality_bonus_percentage: number | string;
  data_room_report_precision_bonus_percentage: number | string;
  federation_detection_spec_report_bonus_percentage: number | string;
  federation_detection_spec_potential_bonus_percentage: number | string;
};

type CandidateRow = {
  id: string;
  mission_id: string;
  report_slot: number;
  country_id: string;
  first_name: string;
  last_name: string;
  age: number;
  archetype: YouthArchetype;
  potential_steps: number;
  avatar_profile_key: string;
  avatar_seed: string | number;
  mountain: number | string;
  hills: number | string;
  flat: number | string;
  time_trial: number | string;
  cobbles: number | string;
  sprint: number | string;
  acceleration: number | string;
  downhill: number | string;
  endurance: number | string;
  resistance: number | string;
  recovery: number | string;
  breakaway: number | string;
  prologue: number | string;
  signing_fee: number | string;
  tuition_per_season: number | string;
  scout_training_bonus_percentage: number | string;
  status: YouthScoutingCandidateStatus;
  international_center_bonus_applied: boolean;
  international_center_bonus_percentage: number;
  native_special_ability_code: string | null;
  personality_key?: string | null;
  federal_tuition_reduction_percentage: number | string;
  scout_tuition_reduction_percentage: number | string;
  data_room_tuition_reduction_percentage: number | string;
  welcome_center_tuition_reduction_percentage: number | string;
  historical_archetype: YouthArchetype | null;
  school_plan_archetype: YouthArchetype | null;
  school_plan_transfer_points: number | string;
  archetype_probabilities: Record<string, unknown> | null;
  adult_height_cm: number | string | null;
  adult_weight_kg: number | string | null;
  growth_pattern: "early_stop" | "early" | "steady" | "late_spurt" | null;
  physiology_version: number | null;
};

type SchoolCyclingPlanRow = {
  target_archetype: YouthArchetype;
  starts_game_day_index: number;
  completes_game_day_index: number;
  created_at: string;
};

type AcademyRow = Omit<
  CandidateRow,
  | "mission_id"
  | "report_slot"
  | "age"
  | "signing_fee"
  | "status"
  | "international_center_bonus_applied"
  | "international_center_bonus_percentage"
  | "historical_archetype"
  | "school_plan_archetype"
  | "school_plan_transfer_points"
  | "archetype_probabilities"
> & {
  team_id: string;
  joined_season_id: string;
  joined_day_number: number;
  naturalization_country_id: string | null;
  naturalization_started_season_id: string | null;
  naturalization_started_day_number: number | null;
  birth_game_year: number;
  training_priority: YouthTrainingDomain;
  training_mode: YouthTrainingMode;
  automatic_since_season_id: string | null;
  automatic_since_day_number: number | null;
  pending_training_mode: YouthTrainingMode | null;
  pending_training_mode_after_season_id: string | null;
  pending_training_mode_after_day_number: number | null;
  status:
    | "active"
    | "recruited"
    | "release_pending"
    | "promoted"
    | "free_agent"
    | "released";
  promotion_game_year: number | null;
  promoted_rider_id: string | null;
  morale: number | string;
};

type YouthTrainingSessionRow = {
  academy_rider_id: string;
  day_number: number;
  training_mode: YouthTrainingMode;
  slot: "automatic" | YouthManualTrainingSlot;
  game_type: YouthTrainingGameType | null;
  score: number | null;
  rating_changes: Record<string, number>;
  processed_at: string;
  personality_bonus_percentage?: number | string | null;
};

type YouthMoraleEventRow = {
  id: string;
  academy_rider_id: string;
  source_type: string;
  applied_delta: number | string;
  morale_before: number | string;
  morale_after: number | string;
  description: string;
  occurred_at: string;
};

export type YouthCountry = {
  id: string;
  name: string;
  code: string;
  latitude: number;
  longitude: number;
  reputation: number;
  reputationSourceSeasonName: string | null;
  uciNationRank: number | null;
  specialty: YouthArchetype;
  secondarySpecialty: YouthArchetype;
  specialtyLabel: string;
  secondarySpecialtyLabel: string;
  facilityLevel: number;
};

export type YouthScout = {
  id: string;
  contractId: string;
  firstName: string;
  lastName: string;
  level: number;
  countryId: string;
  countryName: string;
  countryCode: string;
  activeMissionId: string | null;
  talents?: Array<{ code: StaffTalentCode; label: string; description: string }>;
};

export type YouthCoach = {
  contractId: string;
  memberId: string;
  firstName: string;
  lastName: string;
  level: number;
  countryId: string;
  countryName: string;
  countryCode: string;
  specialty: TrainerSpecialty;
  specialtyLabel: string;
  talentSpecialties: TrainerSpecialty[];
  talentSpecialtyLabels: string[];
  specialtyBonusPercentage: number;
  talentBonusPercentage: number;
  nationalityBonusPercentage: number;
};

export type YouthCandidate = {
  id: string;
  firstName: string;
  lastName: string;
  age: number;
  heightCm: number | null;
  weightKg: number | null;
  countryName: string;
  countryCode: string;
  archetype: YouthArchetype;
  archetypeLabel: string;
  sportingProfile: string;
  potentialSteps: number;
  profileKey: string;
  avatarSeed: string;
  scoutingReport: TransferScoutingReport;
  signingFee: number;
  tuitionPerSeason: number;
  status: CandidateRow["status"];
  internationalCenterBonusApplied: boolean;
  internationalCenterBonusPercentage: number;
  nativeSpecialAbility: SpecialAbilityDefinition | null;
  personalityKey?: RiderPersonalityKey | null;
  tuitionDiscountBreakdown: BonusBreakdown;
};

export type YouthMission = {
  id: string;
  scoutName: string;
  countryName: string;
  countryCode: string;
  startDayNumber: number;
  durationDays: number;
  completesDayNumber: number;
  supervisionBonusPercentage: number;
  scoutingQualityBonusBreakdown: BonusBreakdown;
  localKnowledgeBonusPercentage: number;
  reportPrecisionBonusPercentage: number;
  potentialPrecisionBonusPercentage: number;
  status: MissionRow["status"];
  unread: boolean;
  viewedAt: string | null;
  generationProfile: YouthGenerationProfile | null;
  candidates: YouthCandidate[];
};

export type YouthGenerationProfile = {
  historicalArchetype: YouthArchetype;
  historicalArchetypeLabel: string;
  schoolPlanArchetype: YouthArchetype | null;
  schoolPlanArchetypeLabel: string | null;
  schoolPlanTransferPoints: number;
  probabilities: Array<{
    archetype: YouthArchetype;
    label: string;
    probabilityPercentage: number;
  }>;
};

export type AcademyYouth = {
  id: string;
  firstName: string;
  lastName: string;
  age: number;
  heightCm: number | null;
  weightKg: number | null;
  countryName: string;
  countryCode: string;
  profileKey: string;
  avatarSeed: string;
  sportingProfile: string;
  potentialSteps: number;
  nativeSpecialAbility: SpecialAbilityDefinition | null;
  personalityKey?: RiderPersonalityKey | null;
  morale: number;
  moraleEvents: RiderMoraleEvent[];
  ratings: YouthRatings;
  trainingPriority: YouthTrainingDomain;
  trainingMode: YouthTrainingMode;
  trainingModePreference: YouthTrainingMode;
  pendingTrainingMode: YouthTrainingMode | null;
  manualTraining: {
    currentSlot: YouthManualTrainingSlot;
    currentSlotLabel: string;
    currentSlotCompleted: boolean;
    completedSlotCount: number;
    gameType: YouthTrainingGameType;
  };
  tuitionPerSeason: number;
  status: AcademyRow["status"];
  promotionGameYear: number | null;
  canRecruit: boolean;
  naturalization: NaturalizationEligibility;
  latestTrainingReport: {
    dayNumber: number;
    ratingChanges: Record<string, number>;
    trainingMode: YouthTrainingMode;
    slot: "automatic" | YouthManualTrainingSlot;
    score: number | null;
    personalityBonus?: TrainingPersonalityBonus | null;
  } | null;
  seasonTrainingReport: YouthSeasonTrainingSummary & {
    fromDayNumber: number;
    toDayNumber: number;
  };
};

export type YouthNotification = {
  id: string;
  type: "promotion_scheduled" | "promoted" | "contract_expired";
  title: string;
  message: string;
  unread: boolean;
  createdAt: string;
};

export type YouthDevelopmentOverview = {
  teamId: string;
  teamName: string;
  teamCountryId: string;
  seasonName: string;
  gameYear: number;
  currentDayNumber: number;
  balance: number;
  currency: string;
  countries: YouthCountry[];
  scouts: YouthScout[];
  youthCoach: YouthCoach | null;
  missions: YouthMission[];
  academy: AcademyYouth[];
  unreadCount: number;
  nextSeasonRosterCommitments: number;
  rosterLimit: number;
  rosterYouthReserveSlots: number;
  canScheduleYouthPromotion: boolean;
  totalTuitionPerSeason: number;
  scoutingSupervision: ScoutingSupervisionStatus;
  scoutingRevealActiveUntil: string | null;
};

export async function settleDueYouthScoutingMissions(): Promise<number> {
  const admin = createSupabaseAdminClient();
  const daySynchronization = await admin.rpc("sync_active_season_day");
  assertQuery(
    daySynchronization.error,
    "la synchronisation de la journée des rapports de scouting",
  );

  const activeSeasonResult = await admin
    .from("seasons")
    .select("id, current_day_number")
    .eq("status", "active")
    .maybeSingle<{ id: string; current_day_number: number | null }>();
  assertQuery(activeSeasonResult.error, "la saison des rapports de scouting");
  const activeSeason = activeSeasonResult.data;
  if (!activeSeason) return 0;

  const currentDayNumber = activeSeason.current_day_number ?? 1;
  const missionsResult = await admin
    .from("youth_scouting_missions")
    .select("*")
    .eq("status", "active")
    .returns<MissionRow[]>();
  assertQuery(
    missionsResult.error,
    "les missions de scouting à finaliser automatiquement",
  );

  const due = (missionsResult.data ?? []).filter(
    (mission) =>
      mission.season_id !== activeSeason.id ||
      mission.completes_day_number <= currentDayNumber,
  );
  let completedReports = 0;
  for (const mission of due) {
    if (await completeMission(admin, mission)) completedReports += 1;
  }
  return completedReports;
}

export type YouthAutomaticTrainingSettlement = {
  currentDayNumber: number | null;
  processedTeamCount: number;
  processedSessionCount: number;
};

export async function settleDueYouthAutomaticTrainingSessions(
  now = new Date(),
): Promise<YouthAutomaticTrainingSettlement> {
  const admin = createSupabaseAdminClient();
  const daySynchronization = await admin.rpc("sync_active_season_day");
  assertQuery(
    daySynchronization.error,
    "la synchronisation de la journée des entraînements juniors",
  );

  const activeSeasonResult = await admin
    .from("seasons")
    .select("id, game_year, current_day_number")
    .eq("status", "active")
    .maybeSingle<{
      id: string;
      game_year: number;
      current_day_number: number | null;
    }>();
  assertQuery(activeSeasonResult.error, "la saison des entraînements juniors");
  const activeSeason = activeSeasonResult.data;
  if (!activeSeason) {
    return {
      currentDayNumber: null,
      processedTeamCount: 0,
      processedSessionCount: 0,
    };
  }

  const currentDayNumber = activeSeason.current_day_number ?? 1;
  if (getParisHour(now) < 8) {
    return {
      currentDayNumber,
      processedTeamCount: 0,
      processedSessionCount: 0,
    };
  }

  const currentDayResult = await admin
    .from("season_days")
    .select("id")
    .eq("season_id", activeSeason.id)
    .eq("day_number", currentDayNumber)
    .maybeSingle<{ id: string }>();
  assertQuery(
    currentDayResult.error,
    "la journée courante des entraînements juniors",
  );
  if (!currentDayResult.data) {
    return {
      currentDayNumber,
      processedTeamCount: 0,
      processedSessionCount: 0,
    };
  }

  const academyResult = await admin
    .from("youth_academy_riders")
    .select(
      "id, team_id, training_mode, pending_training_mode, pending_training_mode_after_season_id, pending_training_mode_after_day_number",
    )
    .in("status", ["active", "recruited"])
    .returns<
      Array<{
        id: string;
        team_id: string;
        training_mode: YouthTrainingMode;
        pending_training_mode: YouthTrainingMode | null;
        pending_training_mode_after_season_id: string | null;
        pending_training_mode_after_day_number: number | null;
      }>
    >();
  assertQuery(academyResult.error, "les jeunes à entraîner automatiquement");
  const academyRiders = academyResult.data ?? [];
  if (!academyRiders.length) {
    return {
      currentDayNumber,
      processedTeamCount: 0,
      processedSessionCount: 0,
    };
  }

  const currentSessionsResult = await admin
    .from("youth_academy_training_sessions")
    .select("academy_rider_id")
    .eq("season_id", activeSeason.id)
    .eq("season_day_id", currentDayResult.data.id)
    .eq("slot", "automatic")
    .returns<Array<{ academy_rider_id: string }>>();
  assertQuery(
    currentSessionsResult.error,
    "les séances juniors automatiques déjà générées",
  );
  const trainedRiderIds = new Set(
    (currentSessionsResult.data ?? []).map((session) => session.academy_rider_id),
  );
  const dueTeamIds = new Set<string>();

  for (const rider of academyRiders) {
    const pendingModeIsDue =
      rider.pending_training_mode !== null &&
      (rider.pending_training_mode_after_season_id !== activeSeason.id ||
        (rider.pending_training_mode_after_day_number ?? 29) <=
          currentDayNumber);
    const automaticSessionIsMissing =
      rider.training_mode === "automatic" && !trainedRiderIds.has(rider.id);
    if (pendingModeIsDue || automaticSessionIsMissing) {
      dueTeamIds.add(rider.team_id);
    }
  }

  let processedSessionCount = 0;
  for (const teamId of dueTeamIds) {
    const settlement = await settleAcademyTrainingSessions(admin, {
      teamId,
      seasonId: activeSeason.id,
      gameYear: activeSeason.game_year,
      currentDayNumber,
    });
    processedSessionCount += settlement.processedSessionCount;
  }

  return {
    currentDayNumber,
    processedTeamCount: dueTeamIds.size,
    processedSessionCount,
  };
}

export async function getYouthDevelopmentOverview(
  supabase: ServerClient,
  authUserId: string,
): Promise<YouthDevelopmentOverview | null> {
  const admin = createSupabaseAdminClient();
  const context = await loadContext(admin, authUserId);
  if (!context) return null;

  await settleDueScoutingMissions(admin, context);
  await settleAcademyDailyOperations(admin, context);
  const financeSettlement = await supabase.rpc("settle_current_team_finances");
  assertQuery(
    financeSettlement.error,
    "l’actualisation des finances du centre",
  );

  const refreshedContext = await loadContext(admin, authUserId);
  return refreshedContext ? loadOverview(admin, refreshedContext) : null;
}

export async function getYouthDevelopmentAlertCount(
  authUserId: string,
): Promise<number> {
  const admin = createSupabaseAdminClient();
  const context = await loadContext(admin, authUserId);
  if (!context) return 0;
  await settleDueScoutingMissions(admin, context);
  await settleAcademyDailyOperations(admin, context);

  const missions = await admin
    .from("youth_scouting_missions")
    .select("id", { count: "exact", head: true })
    .eq("team_id", context.teamId)
    .eq("status", "completed")
    .is("report_viewed_at", null);
  assertQuery(missions.error, "les nouveaux rapports de scouting");
  return missions.count ?? 0;
}

async function loadOverview(admin: AdminClient, context: Context) {
  const [
    countriesResult,
    facilitiesResult,
    contractsResult,
    missionsResult,
    academyResult,
    rosterCapacity,
    scoutingSupervisionResult,
    scoutingVisibility,
  ] = await Promise.all([
    admin
      .from("countries")
      .select("id, name, iso_alpha2, is_active")
      .eq("is_active", true)
      .order("name")
      .returns<CountryRow[]>(),
    admin
      .from("country_cycling_development")
      .select("country_id, facility_level")
      .returns<Array<{ country_id: string; facility_level: number }>>(),
    admin
      .from("staff_contracts")
      .select("id, staff_member_id")
      .eq("team_id", context.teamId)
      .eq("status", "active")
      .returns<Array<{ id: string; staff_member_id: string }>>(),
    admin
      .from("youth_scouting_missions")
      .select("*")
      .eq("team_id", context.teamId)
      .order("created_at", { ascending: false })
      .returns<MissionRow[]>(),
    admin
      .from("youth_academy_riders")
      .select("*")
      .eq("team_id", context.teamId)
      .in("status", ["active", "recruited", "release_pending"])
      .order("signed_at", { ascending: true })
      .returns<AcademyRow[]>(),
    loadTeamRosterCapacitySummary({
      admin,
      teamId: context.teamId,
      gameYear: context.gameYear + 1,
    }),
    admin
      .from("daily_reward_active_effects")
      .select("effect_payload, starts_day_number, ends_day_number")
      .eq("team_id", context.teamId)
      .eq("season_id", context.seasonId)
      .eq("effect_kind", "scouting_boost")
      .eq("status", "active")
      .gte("ends_day_number", Math.max(1, context.currentDayNumber - 1)),
    getTeamSeasonScoutingVisibility(admin, context.teamSeasonId),
  ]);
  for (const [result, label] of [
    [countriesResult, "les pays"],
    [facilitiesResult, "les installations"],
    [contractsResult, "les contrats du staff"],
    [missionsResult, "les missions"],
    [academyResult, "l’école de cyclisme"],
    [scoutingSupervisionResult, "le bonus de supervision du scouting"],
  ] as const)
    assertQuery(result.error, label);

  const countries = countriesResult.data ?? [];
  const scoutingSupervisionEffects = normalizeScoutingSupervisionEffects(
    scoutingSupervisionResult.data,
  );
  const countryById = new Map(
    countries.map((country) => [country.id, country]),
  );
  const contracts = contractsResult.data ?? [];
  const nextSeasonRosterCommitments = rosterCapacity.commitmentCount;
  // A promotion is a provisional choice until the J1 roster arbitration. It
  // must remain schedulable even when the general roster capacity is already
  // committed, otherwise the DS cannot use a youth reserve or prepare a sale.
  const canScheduleYouthPromotion = true;
  const staffIds = contracts.map((contract) => contract.staff_member_id);
  const memberResult = staffIds.length
    ? await admin
        .from("staff_members")
        .select(
          "id, country_id, first_name, last_name, role, level, trainer_specialty, staff_member_talents(slot_number, talent_code)",
        )
        .in("id", staffIds)
        .in("role", ["scout", "youth_coach"])
        .returns<
          Array<{
            id: string;
            country_id: string;
            first_name: string;
            last_name: string;
            role: string;
            level: number;
            trainer_specialty: string | null;
            staff_member_talents: Array<{ slot_number: number; talent_code: string }> | null;
          }>
        >()
    : { data: [], error: null };
  assertQuery(memberResult.error, "les scouts");
  const memberById = new Map(
    (memberResult.data ?? [])
      .filter((member) => member.role === "scout")
      .map((member) => [member.id, member]),
  );
  const activeMissionByContract = new Map(
    (missionsResult.data ?? [])
      .filter((mission) => mission.status === "active")
      .map((mission) => [mission.scout_contract_id, mission.id]),
  );

  const countriesDto = await buildCountryDtos(
    admin,
    countries,
    facilitiesResult.data ?? [],
    context,
  );
  const countryDtoById = new Map(
    countriesDto.map((country) => [country.id, country]),
  );
  const scouts = contracts.flatMap((contract): YouthScout[] => {
    const member = memberById.get(contract.staff_member_id);
    const country = member ? countryById.get(member.country_id) : undefined;
    if (!member || !country) return [];
    return [
      {
        id: member.id,
        contractId: contract.id,
        firstName: member.first_name,
        lastName: member.last_name,
        level: member.level,
        countryId: country.id,
        countryName: country.name,
        countryCode: country.iso_alpha2,
        activeMissionId: activeMissionByContract.get(contract.id) ?? null,
        talents: [...(member.staff_member_talents ?? [])]
          .sort((a, b) => a.slot_number - b.slot_number)
          .flatMap((talent) => isStaffTalentForRole(talent.talent_code, "scout") ? [{
            code: talent.talent_code,
            label: STAFF_TALENT_DEFINITIONS[talent.talent_code].label,
            description: describeStaffTalent(talent.talent_code, member.level),
          }] : []),
      },
    ];
  });
  const coachMember = (memberResult.data ?? []).find(
    (member) =>
      member.role === "youth_coach" &&
      isTrainerSpecialty(member.trainer_specialty ?? ""),
  );
  const coachContract = coachMember
    ? contracts.find(
        (contract) => contract.staff_member_id === coachMember.id,
      )
    : undefined;
  const coachCountry = coachMember
    ? countryById.get(coachMember.country_id)
    : undefined;
  const coachTalentSpecialties = (coachMember?.staff_member_talents ?? []).flatMap(
    (talent) => {
      const specialty = getYouthCoachTalentSpecialty(talent.talent_code);
      return specialty ? [specialty] : [];
    },
  );
  const coachMemberSpecialty = coachMember?.trainer_specialty;
  const coachSpecialty =
    coachMemberSpecialty && isTrainerSpecialty(coachMemberSpecialty)
      ? coachMemberSpecialty
      : null;
  const youthCoach: YouthCoach | null =
    coachMember &&
    coachContract &&
    coachCountry &&
    coachSpecialty
      ? {
          contractId: coachContract.id,
          memberId: coachMember.id,
          firstName: coachMember.first_name,
          lastName: coachMember.last_name,
          level: coachMember.level,
          countryId: coachCountry.id,
          countryName: coachCountry.name,
          countryCode: coachCountry.iso_alpha2,
          specialty: coachSpecialty,
          specialtyLabel: TRAINER_SPECIALTY_LABELS[coachSpecialty],
          talentSpecialties: coachTalentSpecialties,
          talentSpecialtyLabels: coachTalentSpecialties.map(
            (specialty) => TRAINER_SPECIALTY_LABELS[specialty],
          ),
          specialtyBonusPercentage: getStaffEffectPercentage(
            "youth_coach",
            coachMember.level,
          ),
          talentBonusPercentage:
            coachMember.level * YOUTH_COACH_TALENT_PERCENTAGE_PER_LEVEL,
          nationalityBonusPercentage:
            YOUTH_COACH_NATIONALITY_BONUS_PERCENTAGE,
        }
      : null;

  const missionIds = (missionsResult.data ?? []).map((mission) => mission.id);
  const reportSeasonIds = [
    ...new Set((missionsResult.data ?? []).map((mission) => mission.season_id)),
  ];
  const [candidateResult, reportSeasonsResult] = await Promise.all([
    missionIds.length
      ? admin
        .from("youth_scouting_candidates")
        .select("*")
        .in("mission_id", missionIds)
        .order("report_slot")
        .returns<CandidateRow[]>()
      : { data: [], error: null },
    reportSeasonIds.length
      ? admin
          .from("seasons")
          .select("id, game_year")
          .in("id", reportSeasonIds)
          .returns<Array<{ id: string; game_year: number }>>()
      : { data: [], error: null },
  ]);
  assertQuery(candidateResult.error, "les jeunes repérés");
  assertQuery(reportSeasonsResult.error, "les saisons des rapports de scouting");
  const reportGameYearById = new Map(
    (reportSeasonsResult.data ?? []).map((season) => [season.id, season.game_year]),
  );
  const candidatesByMission = groupBy(
    candidateResult.data ?? [],
    (candidate) => candidate.mission_id,
  );
  const scoutByContractId = new Map(
    scouts.map((scout) => [scout.contractId, scout]),
  );
  const missions = (missionsResult.data ?? []).map((mission): YouthMission => {
    const country = countryDtoById.get(mission.country_id);
    const scout = scoutByContractId.get(mission.scout_contract_id);
    const scheduledSupervisionBonusPercentage =
      getScoutingSupervisionPercentageForReport(
        scoutingSupervisionEffects,
        mission.completes_day_number,
      );
    const supervisionBonusPercentage =
      mission.status === "completed"
        ? toNumber(mission.scouting_supervision_bonus_percentage ?? 0)
        : scheduledSupervisionBonusPercentage;
    const federationDetectionBonusPercentage = toNumber(
      mission.federation_detection_bonus_percentage ?? 0,
    );
    const federationSpecializationReportPrecisionBonusPercentage = toNumber(
      mission.federation_detection_spec_report_bonus_percentage ?? 0,
    );
    const federalStaffReportPrecisionBonusPercentage = toNumber(
      mission.federal_staff_spec_report_bonus_percentage ?? 0,
    );
    const potentialPrecisionBonusPercentage = toNumber(
      mission.federation_detection_spec_potential_bonus_percentage ?? 0,
    );
    const reportPrecisionBonusPercentage =
      supervisionBonusPercentage +
      federationDetectionBonusPercentage +
      federationSpecializationReportPrecisionBonusPercentage +
      federalStaffReportPrecisionBonusPercentage +
      toNumber(mission.data_room_report_precision_bonus_percentage ?? 0);
    const teamAffinityBonusPercentage =
      scout?.countryId === context.registrationCountryId
        ? STAFF_NATIONALITY_EFFICIENCY_BONUS_PERCENTAGE
        : 0;
    const missionCandidates = candidatesByMission.get(mission.id) ?? [];
    const reportGameYear = reportGameYearById.get(mission.season_id);
    if (reportGameYear === undefined) {
      throw new Error("La saison du rapport de scouting est introuvable.");
    }
    return {
      id: mission.id,
      scoutName: scout ? `${scout.firstName} ${scout.lastName}` : "Scout",
      countryName: country?.name ?? "Pays inconnu",
      countryCode: country?.code ?? "--",
      startDayNumber: mission.start_day_number,
      durationDays: mission.duration_days,
      completesDayNumber: mission.completes_day_number,
      supervisionBonusPercentage,
      scoutingQualityBonusBreakdown: buildStackedBonusBreakdown([
        {
          key: "scout-team-affinity",
          label: "Affinité du scout avec l’équipe",
          percentage: teamAffinityBonusPercentage,
          detail: "Multiplie la qualité et le rendement de la mission",
        },
        {
          key: "scouting-supervision",
          label: "Supervision de scouting",
          percentage: supervisionBonusPercentage,
          detail: `Qualité des juniors et précision du rapport au retour du J${mission.completes_day_number}`,
        },
        {
          key: "federal-staff-institute",
          label: "Institut fédéral du staff",
          percentage: Number(mission.federal_staff_bonus_percentage ?? 0),
          detail: "Bonus réservé aux scouts de la nation",
        },
        {
          key: "federal-detection-network",
          label: "Réseau national de détection",
          percentage: federationDetectionBonusPercentage,
          detail: "Qualité réelle des juniors et précision du rapport",
        },
        {
          key: "data-room-market-intelligence",
          label: "Intelligence du marché",
          percentage: toNumber(
            mission.data_room_quality_bonus_percentage ?? 0,
          ),
          detail: "Améliore la qualité réelle des juniors détectés",
        },
      ]),
      localKnowledgeBonusPercentage: scout
        ? getScoutNationalityEfficiencyBonus(scout.countryId, mission.country_id)
        : 0,
      reportPrecisionBonusPercentage,
      potentialPrecisionBonusPercentage,
      status: mission.status,
      unread: mission.status === "completed" && !mission.report_viewed_at,
      viewedAt: mission.report_viewed_at,
      generationProfile: toYouthGenerationProfile(missionCandidates[0]),
      candidates: missionCandidates.map((candidate) =>
        toCandidate(
          candidate,
          getYouthScoutingCandidateAge({
            reportedAge: candidate.age,
            reportGameYear,
            currentGameYear: context.gameYear,
          }),
          countryById.get(candidate.country_id),
          scout?.level ?? 1,
          mission.duration_days,
          reportPrecisionBonusPercentage,
          potentialPrecisionBonusPercentage,
          scoutingVisibility.active,
        ),
      ),
    };
  });

  const academyRows = academyResult.data ?? [];
  const naturalizationStartSeasonIds = [
    ...new Set(
      academyRows.flatMap((rider) =>
        rider.naturalization_started_season_id
          ? [rider.naturalization_started_season_id]
          : [],
      ),
    ),
  ];
  const naturalizationStartSeasonsResult = naturalizationStartSeasonIds.length
    ? await admin
        .from("seasons")
        .select("id, game_year")
        .in("id", naturalizationStartSeasonIds)
        .returns<Array<{ id: string; game_year: number }>>()
    : {
        data: [] as Array<{ id: string; game_year: number }>,
        error: null,
      };
  assertQuery(
    naturalizationStartSeasonsResult.error,
    "les débuts de naturalisation des juniors",
  );
  const naturalizationStartGameYearBySeasonId = new Map(
    (naturalizationStartSeasonsResult.data ?? []).map((season) => [
      season.id,
      season.game_year,
    ]),
  );
  const targetCountry = requireData(
    countryById.get(context.registrationCountryId) ?? null,
    "la nationalité de l’équipe",
  );
  const academyIds = academyRows.map((rider) => rider.id);
  const [latestSessionsResult, moraleEventsResult] = academyIds.length
    ? await Promise.all([
        admin
          .from("youth_academy_training_sessions")
          .select(
            "academy_rider_id, day_number, training_mode, slot, game_type, score, rating_changes, processed_at, personality_bonus_percentage",
          )
          .in("academy_rider_id", academyIds)
          .eq("season_id", context.seasonId)
          .order("day_number", { ascending: false })
          .order("processed_at", { ascending: false })
          .returns<YouthTrainingSessionRow[]>(),
        admin
          .from("youth_rider_morale_events")
          .select(
            "id, academy_rider_id, source_type, applied_delta, morale_before, morale_after, description, occurred_at",
          )
          .in("academy_rider_id", academyIds)
          .order("occurred_at", { ascending: false })
          .limit(250)
          .returns<YouthMoraleEventRow[]>(),
      ])
    : [
        { data: [] as YouthTrainingSessionRow[], error: null },
        { data: [] as YouthMoraleEventRow[], error: null },
      ];
  assertQuery(
    latestSessionsResult.error,
    "les rapports d’entraînement des jeunes",
  );
  assertQuery(moraleEventsResult.error, "l’historique de moral des jeunes");
  const moraleEventsByRider = new Map<string, RiderMoraleEvent[]>();
  for (const event of moraleEventsResult.data ?? []) {
    const events = moraleEventsByRider.get(event.academy_rider_id) ?? [];
    if (events.length >= 12) continue;
    events.push({
      id: event.id,
      label: event.description,
      delta: toNumber(event.applied_delta),
      moraleBefore: toNumber(event.morale_before),
      moraleAfter: toNumber(event.morale_after),
      occurredAt: event.occurred_at,
      sourceType: event.source_type,
    });
    moraleEventsByRider.set(event.academy_rider_id, events);
  }
  const sessionRows = latestSessionsResult.data ?? [];
  const academyPersonalityByRiderId = new Map(academyRows.map((rider) => [rider.id, rider.personality_key]));
  const latestByRider = new Map<
    string,
    NonNullable<AcademyYouth["latestTrainingReport"]>
  >();
  const currentSessionsByRider = new Map<string, YouthTrainingSessionRow[]>();
  const seasonSessionsByRider = new Map<
    string,
    Array<{
      trainingMode: YouthTrainingMode;
      ratingChanges: Record<string, number>;
    }>
  >();
  for (const session of sessionRows) {
    const projectedRatingChanges = projectYouthRatingChanges(
      session.rating_changes,
    );
    seasonSessionsByRider.set(session.academy_rider_id, [
      ...(seasonSessionsByRider.get(session.academy_rider_id) ?? []),
      {
        trainingMode: session.training_mode,
        ratingChanges: projectedRatingChanges,
      },
    ]);
    if (!latestByRider.has(session.academy_rider_id)) {
      latestByRider.set(session.academy_rider_id, {
        dayNumber: session.day_number,
        ratingChanges: projectedRatingChanges,
        trainingMode: session.training_mode,
        slot: session.slot,
        score: session.score,
        personalityBonus: getTrainingPersonalityBonus({
          recordedPercentage: session.personality_bonus_percentage,
          currentPersonalityKey: academyPersonalityByRiderId.get(session.academy_rider_id),
        }),
      });
    }
    if (session.day_number === context.currentDayNumber) {
      currentSessionsByRider.set(session.academy_rider_id, [
        ...(currentSessionsByRider.get(session.academy_rider_id) ?? []),
        session,
      ]);
    }
  }
  const currentManualSlot = getYouthManualTrainingSlot(getParisHour());
  const academy = academyRows.map((rider): AcademyYouth => {
    const country = countryById.get(rider.country_id);
    const ratings = rowToRatings(rider);
    const age = context.gameYear - rider.birth_game_year;
    const todaySessions = currentSessionsByRider.get(rider.id) ?? [];
    const currentSlotSession = todaySessions.find(
      (session) => session.slot === currentManualSlot,
    );
    const naturalizationStartGameYear = rider.naturalization_started_season_id
      ? naturalizationStartGameYearBySeasonId.get(
          rider.naturalization_started_season_id,
        )
      : null;
    const elapsedNaturalizationDays =
      rider.naturalization_country_id &&
      naturalizationStartGameYear !== null &&
      naturalizationStartGameYear !== undefined &&
      rider.naturalization_started_day_number !== null
        ? calculateCountryBoundNaturalizationDays({
            trackedCountryId: rider.naturalization_country_id,
            targetCountryId: targetCountry.id,
            startGameYear: naturalizationStartGameYear,
            startDayNumber: rider.naturalization_started_day_number,
            currentGameYear: context.gameYear,
            currentDayNumber: context.currentDayNumber,
          })
        : 0;
    const naturalization = evaluateNaturalizationEligibility({
      level: "youth",
      elapsedDays: elapsedNaturalizationDays,
      currentCountry: {
        id: country?.id ?? rider.country_id,
        name: country?.name ?? "Pays inconnu",
        code: country?.iso_alpha2 ?? "--",
      },
      requiredDays: getBestNaturalizationRequiredDays({
        teamRequiredDays: applyNaturalizationDelayReduction(
          Math.ceil(
            [28, 21, 14, 7, 3, 0][
              Math.max(0, Math.min(5, context.welcomeCenterLevel))
            ] /
              (1 + context.welcomeCenterEfficiencyBonusPercentage / 100),
          ),
          context.welcomeCenterSpecializationCode === "youth_gateway"
            ? 5 *
                (getInfrastructureSpecializationPowerPercentage(
                  context.welcomeCenterLevel,
                  "international_welcome_center",
                ) /
                  100)
            : 0,
        ),
        federalIntegrationLevel: context.federalIntegrationLevel,
        baseDays: 28,
        federalSpecializationCode:
          isFederalIntegrationOfficeSpecializationCode(
            context.federalIntegrationSpecializationCode,
          )
            ? context.federalIntegrationSpecializationCode
            : null,
        naturalizationLevel: "youth",
      }),
      targetCountry: {
        id: targetCountry.id,
        name: targetCountry.name,
        code: targetCountry.iso_alpha2,
      },
    });
    return {
      id: rider.id,
      firstName: rider.first_name,
      lastName: rider.last_name,
      age,
      heightCm: getVisibleYouthHeight(rider, age),
      weightKg: getVisibleYouthWeight(rider, age),
      countryName: country?.name ?? "Pays inconnu",
      countryCode: country?.iso_alpha2 ?? "--",
      profileKey: rider.avatar_profile_key,
      avatarSeed: String(rider.avatar_seed),
      sportingProfile: getRiderSportingProfile(scaleYouthRatings(ratings)),
      potentialSteps: rider.potential_steps,
      nativeSpecialAbility: getSpecialAbilityDefinition(
        rider.native_special_ability_code,
      ),
      personalityKey: parseRiderPersonalityKey(rider.personality_key),
      morale: toNumber(rider.morale ?? 60),
      moraleEvents: moraleEventsByRider.get(rider.id) ?? [],
      ratings: scaleYouthRatings(ratings),
      trainingPriority: rider.training_priority,
      trainingMode: rider.training_mode,
      trainingModePreference:
        rider.pending_training_mode ?? rider.training_mode,
      pendingTrainingMode: rider.pending_training_mode,
      manualTraining: {
        currentSlot: currentManualSlot,
        currentSlotLabel:
          currentManualSlot === "manual_am" ? "Minuit – midi" : "Midi – minuit",
        currentSlotCompleted: Boolean(currentSlotSession),
        completedSlotCount: todaySessions.filter(
          (session) => session.training_mode === "manual",
        ).length,
        gameType: getYouthTrainingGameType(rider.training_priority),
      },
      tuitionPerSeason: toNumber(rider.tuition_per_season),
      status: rider.status,
      promotionGameYear: rider.promotion_game_year,
      canRecruit: rider.status === "active" && age >= 17,
      naturalization,
      latestTrainingReport: latestByRider.get(rider.id) ?? null,
      seasonTrainingReport: {
        fromDayNumber: 1,
        toDayNumber: context.currentDayNumber,
        ...summarizeYouthSeasonTraining(
          seasonSessionsByRider.get(rider.id) ?? [],
        ),
      },
    };
  });
  const unreadCount = missions.filter((mission) => mission.unread).length;

  return {
    teamId: context.teamId,
    teamName: context.teamName,
    teamCountryId: context.registrationCountryId,
    seasonName: context.seasonName,
    gameYear: context.gameYear,
    currentDayNumber: context.currentDayNumber,
    balance: context.balance,
    currency: context.currency,
    countries: countriesDto,
    scouts,
    youthCoach,
    missions,
    academy,
    unreadCount,
    nextSeasonRosterCommitments,
    rosterLimit: rosterCapacity.totalLimit,
    rosterYouthReserveSlots: rosterCapacity.youthReserveSlots,
    canScheduleYouthPromotion,
    totalTuitionPerSeason: academy.reduce(
      (sum, rider) =>
        rider.status === "release_pending"
          ? sum
          : sum + rider.tuitionPerSeason,
      0,
    ),
    scoutingSupervision: getScoutingSupervisionStatus(
      scoutingSupervisionEffects,
      context.currentDayNumber,
    ),
    scoutingRevealActiveUntil: scoutingVisibility.activeUntil,
  } satisfies YouthDevelopmentOverview;
}

async function buildCountryDtos(
  admin: AdminClient,
  countries: CountryRow[],
  facilities: Array<{ country_id: string; facility_level: number }>,
  context: Context,
) {
  const rankingRows = await loadPreviousSeasonCountryUciRankings(
    admin,
    context.seasonId,
  );
  const rankingByCountry = new Map(
    rankingRows.map((row) => [row.country_id, row]),
  );
  const facilityByCountry = new Map(
    facilities.map((entry) => [entry.country_id, entry.facility_level]),
  );
  return countries.flatMap((country): YouthCountry[] => {
    const coordinate =
      COUNTRY_MAP_COORDINATES[country.iso_alpha2.toUpperCase()];
    if (!coordinate) return [];
    const specialties = getCountryYouthSpecialties(country.iso_alpha2);
    const ranking = rankingByCountry.get(country.id);
    const uciNationRank =
      ranking?.uci_rank === null || ranking?.uci_rank === undefined
        ? null
        : Number(ranking.uci_rank);
    return [
      {
        id: country.id,
        name: country.name,
        code: country.iso_alpha2,
        latitude: coordinate.latitude,
        longitude: coordinate.longitude,
        reputation:
          calculateCountryWorldReputationFromUciRank(uciNationRank),
        reputationSourceSeasonName: ranking?.season_name ?? null,
        uciNationRank,
        specialty: specialties.primary,
        secondarySpecialty: specialties.secondary,
        specialtyLabel: YOUTH_ARCHETYPE_LABELS[specialties.primary],
        secondarySpecialtyLabel: YOUTH_ARCHETYPE_LABELS[specialties.secondary],
        facilityLevel: facilityByCountry.get(country.id) ?? 1,
      },
    ];
  });
}

async function loadPreviousSeasonCountryUciRankings(
  admin: AdminClient,
  currentSeasonId: string,
): Promise<CountryUciRankingRow[]> {
  const result = await admin.rpc("get_youth_scouting_country_uci_rankings", {
    p_current_season_id: currentSeasonId,
  });
  assertQuery(
    result.error,
    "le classement UCI national de la saison précédente",
  );
  return (result.data ?? []) as CountryUciRankingRow[];
}

async function settleDueScoutingMissions(admin: AdminClient, context: Context) {
  const result = await admin
    .from("youth_scouting_missions")
    .select("*")
    .eq("team_id", context.teamId)
    .eq("status", "active")
    .returns<MissionRow[]>();
  assertQuery(result.error, "les missions de scouting en cours");
  const due = (result.data ?? []).filter(
    (mission) =>
      mission.season_id !== context.seasonId ||
      mission.completes_day_number <= context.currentDayNumber,
  );
  for (const mission of due) await completeMission(admin, mission);
}

async function completeMission(admin: AdminClient, mission: MissionRow) {
  const supervisionReportWindow = getScoutingSupervisionReportWindow(
    mission.completes_day_number,
  );
  if (!supervisionReportWindow) {
    throw new Error("La date du rapport de scouting est invalide.");
  }
  const specializationSettlement = await admin.rpc(
    "settle_due_infrastructure_specializations",
  );
  assertQuery(
    specializationSettlement.error,
    "l’activation des orientations d’infrastructure",
  );
  const [
    contractResult,
    countryResult,
    seasonResult,
    facilityResult,
    profileResult,
    centersResult,
    countryRankings,
    federationInfrastructureResult,
    federationDetectionSpecializationResult,
    schoolCyclingPlansResult,
  ] = await Promise.all([
    admin
      .from("staff_contracts")
      .select("staff_member_id")
      .eq("id", mission.scout_contract_id)
      .single<{ staff_member_id: string }>(),
    admin
      .from("countries")
      .select("id, name, iso_alpha2, is_active")
      .eq("id", mission.country_id)
      .single<CountryRow>(),
    admin
      .from("seasons")
      .select("id, game_year")
      .eq("id", mission.season_id)
      .single<{ id: string; game_year: number }>(),
    admin
      .from("country_cycling_development")
      .select("facility_level")
      .eq("country_id", mission.country_id)
      .maybeSingle<{ facility_level: number }>(),
    admin
      .from("country_rider_generation_profiles")
      .select("name_profile_code, avatar_profile_key")
      .eq("country_id", mission.country_id)
      .single<{ name_profile_code: string; avatar_profile_key: string }>(),
    admin
      .from("international_youth_centers")
      .select("quality_level, efficiency_bonus_percentage")
      .eq("country_id", mission.country_id)
      .returns<
        Array<{
          quality_level: number;
          efficiency_bonus_percentage: number;
        }>
      >(),
    loadPreviousSeasonCountryUciRankings(admin, mission.season_id),
    admin
      .from("national_federation_infrastructures")
      .select("infrastructure_code, level")
      .eq("country_id", mission.country_id)
      .eq("infrastructure_code", "national_detection_network")
      .returns<Array<{ infrastructure_code: string; level: number }>>(),
    admin
      .from("national_federation_infrastructure_specializations")
      .select("active_specialization_code")
      .eq("country_id", mission.country_id)
      .eq("infrastructure_code", "national_detection_network")
      .maybeSingle<{ active_specialization_code: string | null }>(),
    admin
      .from("national_federation_school_cycling_plans")
      .select(
        "target_archetype, starts_game_day_index, completes_game_day_index, created_at",
      )
      .eq("country_id", mission.country_id)
      .order("starts_game_day_index", { ascending: false })
      .order("created_at", { ascending: false })
      .returns<SchoolCyclingPlanRow[]>(),
  ]);
  assertQuery(contractResult.error, "le contrat du scout");
  assertQuery(countryResult.error, "le pays scouté");
  assertQuery(seasonResult.error, "la saison du rapport de scouting");
  assertQuery(facilityResult.error, "les installations locales");
  assertQuery(profileResult.error, "le profil régional");
  assertQuery(centersResult.error, "les centres internationaux");
  assertQuery(
    federationInfrastructureResult.error,
    "les infrastructures fédérales de détection",
  );
  assertQuery(
    federationDetectionSpecializationResult.error,
    "l’orientation du Réseau national de détection",
  );
  assertQuery(
    schoolCyclingPlansResult.error,
    "le Plan vélo scolaire du pays scouté",
  );
  const contract = requireData(contractResult.data, "le contrat du scout");
  const country = requireData(countryResult.data, "le pays scouté");
  const missionSeason = requireData(
    seasonResult.data,
    "la saison du rapport de scouting",
  );
  const profile = requireData(profileResult.data, "le profil régional");
  const memberResult = await admin
    .from("staff_members")
    .select("country_id, level")
    .eq("id", contract.staff_member_id)
    .single<{ country_id: string; level: number }>();
  assertQuery(memberResult.error, "le scout missionné");
  const scout = requireData(memberResult.data, "le scout missionné");
  const [talentsResult, teamSeasonResult, dailyRewardBoostResult] =
    await Promise.all([
      admin
        .from("staff_member_talents")
        .select("talent_code")
        .eq("staff_member_id", contract.staff_member_id)
        .returns<Array<{ talent_code: string }>>(),
      admin
        .from("team_seasons")
        .select("registration_country_id")
        .eq("team_id", mission.team_id)
        .eq("season_id", mission.season_id)
        .maybeSingle<{ registration_country_id: string }>(),
      admin
        .from("daily_reward_active_effects")
        .select("effect_payload, starts_day_number, ends_day_number")
        .eq("team_id", mission.team_id)
        .eq("season_id", mission.season_id)
        .eq("effect_kind", "scouting_boost")
        .eq("status", "active")
        .lte(
          "starts_day_number",
          supervisionReportWindow.startsOnOrBeforeDayNumber,
        )
        .gte(
          "ends_day_number",
          supervisionReportWindow.endsOnOrAfterDayNumber,
        )
        .returns<
          Array<{
            effect_payload: Record<string, unknown>;
            starts_day_number: number;
            ends_day_number: number;
          }>
        >(),
    ]);
  assertQuery(talentsResult.error, "les talents du scout");
  assertQuery(teamSeasonResult.error, "la nationalité de l’équipe");
  assertQuery(dailyRewardBoostResult.error, "le bonus quotidien de scouting");
  const [dataRoomSpecialization, welcomeCenterSpecialization] =
    await Promise.all([
      loadTeamSpecializationState(
        admin,
        mission.team_id,
        "recruitment_data_room",
      ),
      loadTeamSpecializationState(
        admin,
        mission.team_id,
        "international_welcome_center",
      ),
    ]);
  const dataRoomQualityBonusPercentage =
    dataRoomSpecialization.code === "market_intelligence"
      ? 5 * dataRoomSpecialization.power
      : 0;
  const dataRoomReportPrecisionBonusPercentage =
    dataRoomSpecialization.code === "market_intelligence"
      ? 8 * dataRoomSpecialization.power
      : 0;
  const dataRoomSpecialAbilityBonusPercentage =
    dataRoomSpecialization.code === "talent_network"
      ? 2 * dataRoomSpecialization.power
      : 0;
  const dataRoomTuitionReductionPercentage =
    dataRoomSpecialization.code === "talent_network"
      ? 5 * dataRoomSpecialization.power
      : 0;
  const welcomeCenterTuitionReductionPercentage =
    welcomeCenterSpecialization.code === "youth_gateway" &&
    country.id !== teamSeasonResult.data?.registration_country_id
      ? 4 * welcomeCenterSpecialization.power
      : 0;
  const [
    federalStaffInstituteResult,
    federalStaffSpecializationResult,
    federalIntegrationResult,
    federalIntegrationSpecializationResult,
  ] =
    teamSeasonResult.data
      ? await Promise.all([
          admin
            .from("national_federation_infrastructures")
            .select("level")
            .eq("country_id", teamSeasonResult.data.registration_country_id)
            .eq("infrastructure_code", "federal_staff_institute")
            .maybeSingle<{ level: number }>(),
          admin
            .from("national_federation_infrastructure_specializations")
            .select("active_specialization_code")
            .eq("country_id", teamSeasonResult.data.registration_country_id)
            .eq("infrastructure_code", "federal_staff_institute")
            .maybeSingle<{ active_specialization_code: string | null }>(),
          admin
            .from("national_federation_infrastructures")
            .select("level")
            .eq("country_id", teamSeasonResult.data.registration_country_id)
            .eq("infrastructure_code", "federal_integration_office")
            .maybeSingle<{ level: number }>(),
          admin
            .from("national_federation_infrastructure_specializations")
            .select("active_specialization_code")
            .eq("country_id", teamSeasonResult.data.registration_country_id)
            .eq("infrastructure_code", "federal_integration_office")
            .maybeSingle<{ active_specialization_code: string | null }>(),
        ])
      : [
          { data: null, error: null },
          { data: null, error: null },
          { data: null, error: null },
          { data: null, error: null },
        ];
  assertQuery(
    federalStaffInstituteResult.error,
    "l’Institut fédéral du staff",
  );
  assertQuery(
    federalStaffSpecializationResult.error,
    "l’orientation de l’Institut fédéral du staff",
  );
  assertQuery(
    federalIntegrationResult.error,
    "le Bureau fédéral d’intégration",
  );
  assertQuery(
    federalIntegrationSpecializationResult.error,
    "l’orientation du Bureau fédéral d’intégration",
  );
  const rawFederalIntegrationSpecializationCode =
    federalIntegrationSpecializationResult.data?.active_specialization_code;
  const federalIntegrationEffects = getFederalIntegrationOfficeEffects({
    level: Number(federalIntegrationResult.data?.level ?? 0),
    specializationCode: isFederalIntegrationOfficeSpecializationCode(
      rawFederalIntegrationSpecializationCode,
    )
      ? rawFederalIntegrationSpecializationCode
      : null,
  });
  const federalIntegrationTuitionReductionPercentage =
    country.id !== teamSeasonResult.data?.registration_country_id
      ? federalIntegrationEffects.foreignYouthTuitionReductionPercentage
      : 0;
  const talentCodes = (talentsResult.data ?? []).flatMap((talent) =>
    isStaffTalentForRole(talent.talent_code, "scout")
      ? [talent.talent_code]
      : [],
  );
  const nationalityAffinity =
    scout.country_id === teamSeasonResult.data?.registration_country_id
      ? 1.1
      : 1;
  const federalStaffInstituteLevel = Number(
    federalStaffInstituteResult.data?.level ?? 0,
  );
  const rawFederalStaffSpecializationCode =
    federalStaffSpecializationResult.data?.active_specialization_code;
  const federalStaffSpecializationCode =
    isFederalStaffInstituteSpecializationCode(
      rawFederalStaffSpecializationCode,
    )
      ? rawFederalStaffSpecializationCode
      : null;
  const isNationalScout =
    scout.country_id === teamSeasonResult.data?.registration_country_id;
  const federalStaffBonusPercentage =
    getFederalStaffInstituteBonusPercentage({
      level: federalStaffInstituteLevel,
      specializationCode: federalStaffSpecializationCode,
      role: "scout",
      isNationalStaff: isNationalScout,
    });
  const federalStaffReportPrecisionBonusPercentage =
    getFederalScoutReportPrecisionBonusPercentage({
      level: federalStaffInstituteLevel,
      specializationCode: federalStaffSpecializationCode,
      isNationalStaff: isNationalScout,
    });
  const federalStaffMultiplier = 1 + federalStaffBonusPercentage / 100;
  const dailyScoutingBonusPercentage =
    getScoutingSupervisionPercentageForReport(
      normalizeScoutingSupervisionEffects(dailyRewardBoostResult.data),
      mission.completes_day_number,
    );
  const dailyScoutingQualityMultiplier =
    1 + dailyScoutingBonusPercentage / 100;
  if (!hasRiderNameLibrary(profile.name_profile_code))
    throw new Error(`Aucune bibliothèque de noms pour ${country.name}.`);
  const random = createSeededRandom(mission.id);
  const facilityLevel = facilityResult.data?.facility_level ?? 1;
  const federationInfrastructureLevelByCode = new Map(
    (federationInfrastructureResult.data ?? []).map((infrastructure) => [
      infrastructure.infrastructure_code,
      infrastructure.level,
    ]),
  );
  const federalDetectionNetworkLevel =
    federationInfrastructureLevelByCode.get("national_detection_network") ?? 0;
  const federalDetectionNetworkEffects = getNationalDetectionNetworkEffects({
    level: federalDetectionNetworkLevel,
    specializationCode:
      federationDetectionSpecializationResult.data
        ?.active_specialization_code ?? null,
  });
  const federalDetectionBonusPercentage =
    getFederationInfrastructureEffectPercentage(
      "national_detection_network",
      federalDetectionNetworkLevel,
    );
  const nationalityBonus = getScoutNationalityEfficiencyBonus(
    scout.country_id,
    country.id,
  );
  const baseScoutBonuses = getScoutYouthBonuses(scout.level);
  const talentBonuses = getScoutTalentBonuses(talentCodes, scout.level);
  const scoutBonuses = {
    initialRatingBonus:
      (baseScoutBonuses.initialRatingBonus + talentBonuses.initialRatingBonus) *
      nationalityAffinity *
      federalStaffMultiplier *
      dailyScoutingQualityMultiplier +
      federalDetectionBonusPercentage / 100,
  };
  const totalInternationalCenterStars = (centersResult.data ?? []).reduce(
    (total, center) =>
      total +
      applyInfrastructureEfficiencyBonus(
        center.quality_level,
        center.efficiency_bonus_percentage,
      ),
    0,
  );
  const internationalCenterEffects = getInternationalCenterNetworkEffects(
    totalInternationalCenterStars,
  );
  const count =
    getScoutingCandidateCount({
      scoutLevel:
        scout.level * nationalityAffinity * federalStaffMultiplier,
      durationDays: mission.duration_days,
      facilityLevel,
      random,
    }) +
    talentBonuses.reportSizeBonus +
    internationalCenterEffects.candidateCountBonus +
    (createSeededRandom(`${mission.id}:national-detection-extra-candidate`)() <
    federalDetectionNetworkEffects.additionalCandidateChance
      ? 1
      : 0);
  const identities = generateRiderIdentities(profile.name_profile_code, count);
  const specialties = getCountryYouthSpecialties(country.iso_alpha2);
  const countryRanking = countryRankings.find(
    (ranking) => ranking.country_id === country.id,
  );
  const reputation = calculateCountryWorldReputationFromUciRank(
    countryRanking?.uci_rank === null || countryRanking?.uci_rank === undefined
      ? null
      : Number(countryRanking.uci_rank),
  );
  const scoutingQuality = calculateYouthScoutingQuality({
    scoutLevel: scout.level,
    durationDays: mission.duration_days,
    facilityLevel,
    countryReputation: reputation,
    nationalityBonusPercentage: nationalityBonus,
    scoutExpertiseBonus: talentBonuses.potentialBonus,
    federationDetectionBonusPercentage: federalDetectionBonusPercentage,
    qualityMultiplier:
      nationalityAffinity *
      federalStaffMultiplier *
      dailyScoutingQualityMultiplier *
      (1 + dataRoomQualityBonusPercentage / 100),
  });
  const missionCompletionGameDayIndex =
    gameDayIndex(missionSeason.game_year, mission.completes_day_number);
  const schoolCyclingPlan = (schoolCyclingPlansResult.data ?? []).find(
    (plan) => plan.starts_game_day_index <= missionCompletionGameDayIndex,
  );
  const schoolPlanTransferPoints = schoolCyclingPlan
    ? getSchoolCyclingPlanTransferPoints({
        completesGameDayIndex: schoolCyclingPlan.completes_game_day_index,
        currentGameDayIndex: missionCompletionGameDayIndex,
        currentGameYear: missionSeason.game_year,
      })
    : 0;
  const archetypeProbabilities = getYouthArchetypeProbabilities({
    ...specialties,
    schoolPlanArchetype: schoolCyclingPlan?.target_archetype ?? null,
    schoolPlanTransferPoints,
    atypicalStyleRelativeBonusPercentage:
      federalDetectionNetworkEffects.atypicalStyleRelativeBonusPercentage,
  });
  const candidates = identities.map((identity, index) => {
    const age = clamp(15 + Math.floor(random() * 4), 15, 18);
    const archetype = chooseYouthArchetype({
      ...specialties,
      schoolPlanArchetype: schoolCyclingPlan?.target_archetype ?? null,
      schoolPlanTransferPoints,
      atypicalStyleRelativeBonusPercentage:
        federalDetectionNetworkEffects.atypicalStyleRelativeBonusPercentage,
      random,
    });
    const basePotentialSteps = generateYouthPotentialSteps({
      qualityScore: scoutingQuality,
      elitePotentialRelativeBonusPercentage:
        federalDetectionNetworkEffects.elitePotentialRelativeBonusPercentage,
      random,
    });
    const internationalCenterBonus = applyInternationalCenterPotentialBonus({
      potentialSteps: basePotentialSteps,
      totalQualityStars: totalInternationalCenterStars,
      random,
    });
    const potentialSteps = internationalCenterBonus.potentialSteps;
    const ratings = generateYouthRatings({
      archetype,
      age,
      talent: potentialSteps,
      countryReputation: reputation,
      accuracyBonus: nationalityBonus / 100,
      initialRatingBonus:
        scoutBonuses.initialRatingBonus +
        internationalCenterEffects.initialRatingBonus,
      scoutingQuality,
      random,
    });
    const nativeSpecialAbilityCode = rollYouthNativeSpecialAbility({
      archetype,
      potentialSteps,
      qualityScore: scoutingQuality,
      internationalCenterBonusPercentage:
        internationalCenterEffects.specialAbilityBonusPercentage,
      additionalSpecialAbilityBonusPercentage:
        dataRoomSpecialAbilityBonusPercentage,
      random,
    });
    const costs = calculateYouthSigningCosts({
      potentialSteps,
      ratings,
      countryReputation: reputation,
    });
    const scoutTuitionReductionPercentage =
      talentBonuses.tuitionReductionPercentage *
      nationalityAffinity *
      federalStaffMultiplier;
    return {
      report_slot: index + 1,
      country_id: country.id,
      first_name: identity.first_name,
      last_name: identity.last_name,
      age,
      archetype,
      potential_steps: potentialSteps,
      native_special_ability_code: nativeSpecialAbilityCode,
      international_center_bonus_applied: internationalCenterBonus.bonusApplied,
      international_center_bonus_percentage:
        internationalCenterBonus.bonusPercentage,
      avatar_profile_key: profile.avatar_profile_key,
      // Youth candidates are portraits in their own right. Negative seeds opt
      // only newly generated reports into avatar v2; existing candidates keep
      // their already visible positive-seed face.
      avatar_seed: createThirdGenerationRiderAvatarSeed(identity.avatar_seed),
      ...ratingsToRow(ratings),
      signing_fee: costs.signingFee,
      scout_training_bonus_percentage:
        Math.round(
          talentBonuses.academyTrainingBonusPercentage *
            nationalityAffinity *
            federalStaffMultiplier *
            100,
        ) / 100,
      federal_tuition_reduction_percentage:
        federalIntegrationTuitionReductionPercentage,
      scout_tuition_reduction_percentage:
        Math.round(scoutTuitionReductionPercentage * 100) / 100,
      data_room_tuition_reduction_percentage:
        Math.round(dataRoomTuitionReductionPercentage * 100) / 100,
      welcome_center_tuition_reduction_percentage:
        Math.round(welcomeCenterTuitionReductionPercentage * 100) / 100,
      historical_archetype: specialties.primary,
      school_plan_archetype: schoolCyclingPlan?.target_archetype ?? null,
      school_plan_transfer_points: schoolPlanTransferPoints,
      archetype_probabilities: Object.fromEntries(
        archetypeProbabilities.map((probability) => [
          probability.archetype,
          probability.probabilityPercentage,
        ]),
      ),
      tuition_per_season: Math.max(
        500,
        Math.round(
          (costs.tuitionPerSeason *
            (1 - scoutTuitionReductionPercentage / 100) *
            (1 - dataRoomTuitionReductionPercentage / 100) *
            (1 - welcomeCenterTuitionReductionPercentage / 100) *
            (1 - federalIntegrationTuitionReductionPercentage / 100)) /
            500,
        ) * 500,
      ),
    };
  });
  const completion = await admin.rpc("complete_youth_scouting_report", {
    p_mission_id: mission.id,
    p_candidates: candidates,
    p_bonuses: {
      federation_detection_bonus_percentage:
        federalDetectionBonusPercentage,
      federal_staff_bonus_percentage: federalStaffBonusPercentage,
      federal_staff_spec_report_bonus_percentage:
        federalStaffReportPrecisionBonusPercentage,
      scouting_supervision_bonus_percentage:
        dailyScoutingBonusPercentage,
      data_room_quality_bonus_percentage:
        dataRoomQualityBonusPercentage,
      data_room_report_precision_bonus_percentage:
        dataRoomReportPrecisionBonusPercentage,
      federation_detection_spec_report_bonus_percentage:
        federalDetectionNetworkEffects.reportPrecisionBonusPercentage,
      federation_detection_spec_potential_bonus_percentage:
        federalDetectionNetworkEffects.potentialPrecisionBonusPercentage,
    },
  });
  assertQuery(completion.error, "la finalisation du rapport de scouting");
  return completion.data === true;
}

async function settleAcademyDailyOperations(
  admin: AdminClient,
  context: Context,
) {
  await settleAcademyTransitions(admin, context);
  const settlement = await settleAcademyTrainingSessions(admin, context);
  await scheduleTuition(admin, settlement.riders, context, settlement.days);
}

async function settleAcademyTrainingSessions(
  admin: AdminClient,
  context: Pick<
    Context,
    "teamId" | "seasonId" | "gameYear" | "currentDayNumber"
  >,
) {
  const modeActivation = await admin.rpc("activate_due_youth_training_modes", {
    p_team_id: context.teamId,
    p_current_season_id: context.seasonId,
    p_current_day_number: context.currentDayNumber,
  });
  assertQuery(
    modeActivation.error,
    "la programmation des entraînements juniors",
  );
  const [ridersResult, youthCoach] = await Promise.all([
    admin
      .from("youth_academy_riders")
      .select("*")
      .eq("team_id", context.teamId)
      .in("status", ["active", "recruited"])
      .returns<AcademyRow[]>(),
    loadActiveYouthCoach(admin, context.teamId),
  ]);
  assertQuery(ridersResult.error, "les jeunes à entraîner");
  const riders = ridersResult.data ?? [];
  if (!riders.length) {
    return {
      riders,
      days: [] as Array<{ id: string; day_number: number }>,
      processedSessionCount: 0,
    };
  }

  const daysResult = await admin
    .from("season_days")
    .select("id, day_number, calendar_date")
    .eq("season_id", context.seasonId)
    .lte("day_number", context.currentDayNumber)
    .order("day_number")
    .returns<Array<{ id: string; day_number: number; calendar_date: string }>>();
  assertQuery(daysResult.error, "les journées d’entraînement de l’école");

  const existingResult = await admin
    .from("youth_academy_training_sessions")
    .select("academy_rider_id, season_day_id, slot")
    .eq("season_id", context.seasonId)
    .in(
      "academy_rider_id",
      riders.map((rider) => rider.id),
    )
    .returns<
      Array<{
        academy_rider_id: string;
        season_day_id: string;
        slot: "automatic" | YouthManualTrainingSlot;
      }>
    >();
  assertQuery(existingResult.error, "l’historique d’entraînement de l’école");
  const existingDays = new Set(
    (existingResult.data ?? []).map(
      (row) => `${row.academy_rider_id}:${row.season_day_id}`,
    ),
  );
  const parisHour = getParisHour();
  let processedSessionCount = 0;

  for (const rider of riders) {
    if (rider.training_mode !== "automatic") continue;

    const ratings = rowToRatings(rider);
    const personalityKey = parseRiderPersonalityKey(rider.personality_key);
    const sessions: Array<Record<string, unknown>> = [];
    const age = context.gameYear - rider.birth_game_year;
    const automaticSinceDay = getYouthAutomaticFirstDay({
      automaticSinceSeasonId: rider.automatic_since_season_id,
      automaticSinceDayNumber:
        rider.automatic_since_day_number ?? rider.joined_day_number,
      currentSeasonId: context.seasonId,
    });

    for (const day of daysResult.data ?? []) {
      if (day.day_number < automaticSinceDay) continue;
      if (
        rider.joined_season_id === context.seasonId &&
        day.day_number < rider.joined_day_number
      ) {
        continue;
      }
      if (
        !isYouthAutomaticTrainingDue({
          dayNumber: day.day_number,
          currentDayNumber: context.currentDayNumber,
          parisHour,
        })
      ) {
        continue;
      }

      const sessionKey = `${rider.id}:${day.id}`;
      if (existingDays.has(sessionKey)) continue;

      const changes: Record<string, number> = {};
      const projectedRatings = Object.values(ratings).map(projectYouthRating);
      const profilePeakRating = Math.max(...projectedRatings);
      const profileAverageRating =
        projectedRatings.reduce((sum, rating) => sum + rating, 0) /
        projectedRatings.length;
      const sessionVariance = getYouthTrainingSessionVariance(
        `${rider.id}:${context.seasonId}:${day.id}:automatic`,
      );
      const effectiveYouthCoach =
        youthCoach &&
        wasYouthCoachActiveAtTrainingTime(
          youthCoach.signedAt,
          day.calendar_date,
        )
          ? youthCoach
          : null;
      for (const key of YOUTH_RATING_KEYS) {
        const projectedGain = calculateYouthAutomaticTrainingGain({
          age,
          potentialSteps: rider.potential_steps,
          currentProjectedRating: projectYouthRating(ratings[key]),
          profilePeakRating,
          profileAverageRating,
          sessionVariance,
          schoolTrainingBonusPercentage: toNumber(
            rider.scout_training_bonus_percentage,
          ),
          youthCoachLevel: effectiveYouthCoach?.level ?? 0,
          youthCoachSpecialty: effectiveYouthCoach?.specialty ?? null,
          youthCoachTalentSpecialties:
            effectiveYouthCoach?.talentSpecialties ?? [],
          youthCoachCountryMatch:
            effectiveYouthCoach?.countryId === rider.country_id,
          personalityKey,
          domain: rider.training_priority,
          ratingKey: key,
        });
        const next = getYouthTrainingNextRawRating({
          currentRawRating: ratings[key],
          projectedGain,
          potentialSteps: rider.potential_steps,
        });
        if (next > ratings[key]) {
          changes[key] = Math.round((next - ratings[key]) * 1_000) / 1_000;
        }
        ratings[key] = next;
      }

      sessions.push({
        academy_rider_id: rider.id,
        season_id: context.seasonId,
        season_day_id: day.id,
        day_number: day.day_number,
        training_priority: rider.training_priority,
        training_mode: "automatic",
        slot: "automatic",
        game_type: null,
        score: null,
        personality_bonus_percentage: personalityKey === "assidu" ? 5 : 0,
        rating_changes: changes,
        ratings_after: ratingsToRow(ratings),
      });
      existingDays.add(sessionKey);
    }

    if (sessions.length) {
      const insertion = await admin
        .from("youth_academy_training_sessions")
        .upsert(sessions, {
          onConflict: "academy_rider_id,season_day_id,slot",
          ignoreDuplicates: true,
        });
      assertQuery(
        insertion.error,
        `les séances de ${rider.first_name} ${rider.last_name}`,
      );
      const update = await admin
        .from("youth_academy_riders")
        .update({
          ...ratingsToRow(ratings),
          updated_at: new Date().toISOString(),
        })
        .eq("id", rider.id);
      assertQuery(
        update.error,
        `la progression de ${rider.first_name} ${rider.last_name}`,
      );
      processedSessionCount += sessions.length;
    }
  }

  return {
    riders,
    days: (daysResult.data ?? []).map((day) => ({
      id: day.id,
      day_number: day.day_number,
    })),
    processedSessionCount,
  };
}

async function loadActiveYouthCoach(
  admin: AdminClient,
  teamId: string,
): Promise<{
  level: number;
  countryId: string;
  specialty: TrainerSpecialty;
  talentSpecialties: TrainerSpecialty[];
  signedAt: string;
} | null> {
  const contractsResult = await admin
    .from("staff_contracts")
    .select("id, staff_member_id, signed_at")
    .eq("team_id", teamId)
    .eq("status", "active")
    .returns<
      Array<{ id: string; staff_member_id: string; signed_at: string }>
    >();
  assertQuery(
    contractsResult.error,
    "le responsable de formation de l’école",
  );
  const contracts = contractsResult.data ?? [];
  if (contracts.length === 0) return null;

  const memberResult = await admin
    .from("staff_members")
    .select("id, country_id, level, trainer_specialty")
    .in(
      "id",
      contracts.map((contract) => contract.staff_member_id),
    )
    .eq("role", "youth_coach")
    .limit(1)
    .maybeSingle<{
      id: string;
      country_id: string;
      level: number;
      trainer_specialty: string | null;
    }>();
  assertQuery(memberResult.error, "le profil du responsable de formation");
  const member = memberResult.data;
  const memberSpecialty = member?.trainer_specialty;
  if (!member || !memberSpecialty || !isTrainerSpecialty(memberSpecialty)) {
    return null;
  }
  const coachSpecialty = memberSpecialty;

  const talentsResult = await admin
    .from("staff_member_talents")
    .select("talent_code")
    .eq("staff_member_id", member.id)
    .returns<Array<{ talent_code: string }>>();
  assertQuery(talentsResult.error, "les affixes du responsable de formation");

  return {
    level: member.level,
    countryId: member.country_id,
    specialty: coachSpecialty,
    signedAt:
      contracts.find((contract) => contract.staff_member_id === member.id)
        ?.signed_at ?? new Date().toISOString(),
    talentSpecialties: (talentsResult.data ?? []).flatMap((talent) => {
      const specialty = getYouthCoachTalentSpecialty(talent.talent_code);
      return specialty ? [specialty] : [];
    }),
  };
}

function wasYouthCoachActiveAtTrainingTime(
  signedAt: string,
  trainingCalendarDate: string,
) {
  const signedDate = new Date(signedAt);
  const signedParisDate = formatParisDate(signedDate);
  if (signedParisDate < trainingCalendarDate) return true;
  if (signedParisDate > trainingCalendarDate) return false;
  return getParisHour(signedDate) < 8;
}
async function scheduleTuition(
  admin: AdminClient,
  riders: AcademyRow[],
  context: Context,
  days: Array<{ id: string; day_number: number }>,
) {
  const dayId = new Map(days.map((day) => [day.day_number, day.id]));
  const installmentDays = getSeasonInstallmentDays(gameSeasonDayCount(context.gameYear));
  const transactions = riders.flatMap((rider) =>
    installmentDays.flatMap((installmentDay, index) => {
      if (
        rider.joined_season_id === context.seasonId &&
        installmentDay < rider.joined_day_number
      )
        return [];
      const seasonDayId = dayId.get(installmentDay);
      if (!seasonDayId) return [];
      const tuitionCents = Math.round(toNumber(rider.tuition_per_season) * 100);
      const installmentCents = Math.round(tuitionCents / installmentDays.length);
      const dueCents = index === installmentDays.length - 1
        ? tuitionCents - installmentCents * index
        : installmentCents;
      return [
        {
          team_season_id: context.teamSeasonId,
          season_day_id: seasonDayId,
          day_number: installmentDay,
          amount: -dueCents / 100,
          category: "training",
          status: "pending",
          description: `Frais de scolarité — ${rider.first_name} ${rider.last_name}`,
          source_reference: `youth-tuition:${rider.id}:${context.seasonId}:${index + 1}`,
        },
      ];
    }),
  );
  if (!transactions.length) return;
  const insertion = await admin
    .from("team_finance_transactions")
    .upsert(transactions, {
      onConflict: "team_season_id,source_reference",
      ignoreDuplicates: true,
    });
  assertQuery(insertion.error, "les frais de scolarité de l’école");
}

async function settleAcademyTransitions(admin: AdminClient, context: Context) {
  const result = await admin
    .from("youth_academy_riders")
    .select("*")
    .eq("team_id", context.teamId)
    .in("status", ["active", "recruited"])
    .returns<AcademyRow[]>();
  assertQuery(result.error, "les échéances de l’école");
  for (const academy of result.data ?? []) {
    const age = context.gameYear - academy.birth_game_year;
    if (
      academy.status === "recruited" &&
      academy.promotion_game_year !== null &&
      context.gameYear >= academy.promotion_game_year
    ) {
      const riderId = await createPermanentRider(
        admin,
        academy,
        context,
        "active",
      );
      const contract = await admin
        .from("rider_contracts")
        .insert({
          rider_id: riderId,
          team_id: context.teamId,
          start_season_id: context.seasonId,
          end_season_id: context.seasonId,
          salary_per_season: 0,
          currency: context.currency,
          currency_code: context.currency,
          status: "active",
          signed_at: new Date().toISOString(),
          acquisition_type: "academy",
        });
      assertQuery(contract.error, "le contrat professionnel du jeune");
      const update = await admin
        .from("youth_academy_riders")
        .update({
          status: "promoted",
          promoted_rider_id: riderId,
          updated_at: new Date().toISOString(),
        })
        .eq("id", academy.id)
        .eq("status", "recruited");
      assertQuery(update.error, "la promotion du jeune");
      await createNotification(
        admin,
        academy.team_id,
        "promoted",
        "Promotion en équipe première",
        `${academy.first_name} ${academy.last_name} rejoint officiellement l’effectif professionnel.`,
        `youth-promoted:${academy.id}`,
      );
    } else if (academy.status === "active" && age > 18) {
      const riderId = await createPermanentRider(
        admin,
        academy,
        context,
        "free_agent",
      );
      const update = await admin
        .from("youth_academy_riders")
        .update({
          status: "free_agent",
          promoted_rider_id: riderId,
          updated_at: new Date().toISOString(),
        })
        .eq("id", academy.id)
        .eq("status", "active");
      assertQuery(update.error, "la sortie de l’école");
      await createNotification(
        admin,
        academy.team_id,
        "contract_expired",
        "Fin de cursus jeune",
        `${academy.first_name} ${academy.last_name} a atteint 19 ans sans être recruté et rejoint les agents libres.`,
        `youth-expired:${academy.id}`,
      );
    }
  }
}

async function createPermanentRider(
  admin: AdminClient,
  academy: AcademyRow,
  context: Context,
  status: "active" | "free_agent",
) {
  const riderResult = await admin
    .from("riders")
    .insert({
      country_id: academy.country_id,
      first_name: academy.first_name,
      last_name: academy.last_name,
      status,
      potential_steps: academy.potential_steps,
      height_cm: academy.adult_height_cm,
      weight_kg: academy.adult_weight_kg,
      baseline_weight_kg: academy.adult_weight_kg,
      physiology_version: academy.physiology_version,
    })
    .select("id")
    .single<{ id: string }>();
  assertQuery(riderResult.error, "la création du coureur issu de l’école");
  const rider = requireData(
    riderResult.data,
    "la création du coureur issu de l’école",
  );
  const ratings = ratingsToRow(scaleYouthRatings(rowToRatings(academy)));
  const seasonRatings = await admin
    .from("rider_season_ratings")
    .insert({
      rider_id: rider.id,
      season_id: context.seasonId,
      age: context.gameYear - academy.birth_game_year,
      ...ratings,
    });
  assertQuery(seasonRatings.error, "les notes professionnelles du jeune");
  return rider.id;
}

async function createNotification(
  admin: AdminClient,
  teamId: string,
  type: YouthNotification["type"],
  title: string,
  message: string,
  sourceReference: string,
) {
  const result = await admin
    .from("youth_development_notifications")
    .upsert(
      {
        team_id: teamId,
        notification_type: type,
        title,
        message,
        source_reference: sourceReference,
      },
      { onConflict: "team_id,source_reference", ignoreDuplicates: true },
    );
  assertQuery(result.error, "la notification du centre de formation");
}

async function loadContext(
  admin: AdminClient,
  authUserId: string,
): Promise<Context | null> {
  const directorResult = await admin
    .from("sporting_directors")
    .select("id")
    .eq("auth_user_id", authUserId)
    .eq("status", "active")
    .maybeSingle<{ id: string }>();
  assertQuery(directorResult.error, "le Directeur Sportif");
  if (!directorResult.data) return null;
  const assignmentResult = await admin
    .from("team_manager_assignments")
    .select("team_id")
    .eq("sporting_director_id", directorResult.data.id)
    .eq("role", "general_manager")
    .eq("status", "active")
    .maybeSingle<{ team_id: string }>();
  assertQuery(assignmentResult.error, "l’équipe du Directeur Sportif");
  if (!assignmentResult.data) return null;
  const seasonResult = await admin
    .from("seasons")
    .select("id, name, game_year, current_day_number")
    .eq("status", "active")
    .maybeSingle<{
      id: string;
      name: string;
      game_year: number;
      current_day_number: number | null;
    }>();
  assertQuery(seasonResult.error, "la saison active");
  if (!seasonResult.data) return null;
  const [
    teamSeasonResult,
    welcomeCenterResult,
    welcomeCenterSpecializationResult,
  ] = await Promise.all([
    admin
      .from("team_seasons")
      .select(
        "id, display_name, currency, cash_balance, registration_country_id",
      )
      .eq("team_id", assignmentResult.data.team_id)
      .eq("season_id", seasonResult.data.id)
      .maybeSingle<{
        id: string;
        display_name: string;
        currency: string;
        cash_balance: number | string;
        registration_country_id: string;
      }>(),
    admin
      .from("team_infrastructures")
      .select("level, efficiency_bonus_percentage")
      .eq("team_id", assignmentResult.data.team_id)
      .eq("infrastructure_code", "international_welcome_center")
      .maybeSingle<{
        level: number;
        efficiency_bonus_percentage: number | string;
      }>(),
    admin
      .from("team_infrastructure_specializations")
      .select("active_specialization_code")
      .eq("team_id", assignmentResult.data.team_id)
      .eq("infrastructure_code", "international_welcome_center")
      .maybeSingle<{ active_specialization_code: string | null }>(),
  ]);
  assertQuery(teamSeasonResult.error, "l’équipe de la saison");
  assertQuery(welcomeCenterResult.error, "le Centre d’accueil international");
  assertQuery(
    welcomeCenterSpecializationResult.error,
    "l’orientation du Centre d’accueil international",
  );
  if (!teamSeasonResult.data) return null;
  const [federalIntegrationResult, federalIntegrationSpecializationResult] =
    await Promise.all([
      admin
        .from("national_federation_infrastructures")
        .select("level")
        .eq("country_id", teamSeasonResult.data.registration_country_id)
        .eq("infrastructure_code", "federal_integration_office")
        .maybeSingle<{ level: number }>(),
      admin
        .from("national_federation_infrastructure_specializations")
        .select("active_specialization_code")
        .eq("country_id", teamSeasonResult.data.registration_country_id)
        .eq("infrastructure_code", "federal_integration_office")
        .maybeSingle<{ active_specialization_code: string | null }>(),
    ]);
  assertQuery(
    federalIntegrationResult.error,
    "le Bureau fédéral d’intégration",
  );
  assertQuery(
    federalIntegrationSpecializationResult.error,
    "l’orientation du Bureau fédéral d’intégration",
  );
  return {
    teamId: assignmentResult.data.team_id,
    teamSeasonId: teamSeasonResult.data.id,
    teamName: teamSeasonResult.data.display_name,
    currency: teamSeasonResult.data.currency,
    balance: toNumber(teamSeasonResult.data.cash_balance),
    seasonId: seasonResult.data.id,
    seasonName: seasonResult.data.name,
    gameYear: seasonResult.data.game_year,
    currentDayNumber: seasonResult.data.current_day_number ?? 1,
    registrationCountryId: teamSeasonResult.data.registration_country_id,
    welcomeCenterLevel: Number(welcomeCenterResult.data?.level ?? 0),
    welcomeCenterEfficiencyBonusPercentage: Number(
      welcomeCenterResult.data?.efficiency_bonus_percentage ?? 0,
    ),
    welcomeCenterSpecializationCode:
      welcomeCenterSpecializationResult.data?.active_specialization_code ??
      null,
    federalIntegrationLevel: Number(federalIntegrationResult.data?.level ?? 0),
    federalIntegrationSpecializationCode:
      federalIntegrationSpecializationResult.data
        ?.active_specialization_code ?? null,
  };
}

function toCandidate(
  row: CandidateRow,
  currentAge: number,
  country: CountryRow | undefined,
  scoutLevel: number,
  durationDays: number,
  reportPrecisionBonusPercentage = 0,
  potentialPrecisionBonusPercentage = 0,
  revealExactValues = false,
): YouthCandidate {
  const ratings = scaleYouthRatings(rowToRatings(row));
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    age: currentAge,
    heightCm: getVisibleYouthHeight(row, currentAge),
    weightKg: getVisibleYouthWeight(row, currentAge),
    countryName: country?.name ?? "Pays inconnu",
    countryCode: country?.iso_alpha2 ?? "--",
    archetype: row.archetype,
    archetypeLabel: YOUTH_ARCHETYPE_LABELS[row.archetype],
    sportingProfile: getRiderSportingProfile(ratings),
    potentialSteps: row.potential_steps,
    nativeSpecialAbility: getSpecialAbilityDefinition(
      row.native_special_ability_code,
    ),
    personalityKey: parseRiderPersonalityKey(row.personality_key),
    profileKey: row.avatar_profile_key,
    avatarSeed: String(row.avatar_seed),
    scoutingReport: revealExactValues
      ? createExactTransferScoutingReport({
          ratings,
          potentialSteps: row.potential_steps,
        })
      : createStandardTransferScoutingReport({
          riderId: row.id,
          seasonId: row.mission_id,
          ratings,
          potentialSteps: row.potential_steps,
          dataRoomLevel: getYouthScoutingReportDetailLevel({
            scoutLevel,
            durationDays,
          }),
          precisionBonusPercentage: reportPrecisionBonusPercentage,
          potentialPrecisionBonusPercentage,
        }),
    signingFee: toNumber(row.signing_fee),
    tuitionPerSeason: toNumber(row.tuition_per_season),
    status: getYouthScoutingCandidateStatus(row.status, currentAge),
    internationalCenterBonusApplied: row.international_center_bonus_applied,
    internationalCenterBonusPercentage:
      row.international_center_bonus_percentage,
    tuitionDiscountBreakdown: buildStackedBonusBreakdown([
      {
        key: "scout-tuition",
        label: "Talent du scout",
        percentage: -toNumber(row.scout_tuition_reduction_percentage),
        detail: "Réduction propre au scout qui a découvert ce junior",
      },
      {
        key: "federal-regional-academies",
        label: "Aide fédérale à la formation",
        percentage: -toNumber(row.federal_tuition_reduction_percentage),
        detail: "Réduction fédérale attachée à ce contrat de formation",
      },
      {
        key: "data-room-talent-network",
        label: "Réseau de talents",
        percentage: -toNumber(
          row.data_room_tuition_reduction_percentage ?? 0,
        ),
        detail: "Réduction accordée par la Dataroom",
      },
      {
        key: "welcome-center-youth-gateway",
        label: "Passerelle jeunes",
        percentage: -toNumber(
          row.welcome_center_tuition_reduction_percentage ?? 0,
        ),
        detail: "Réduction réservée aux jeunes étrangers",
      },
    ]),
  };
}

function getVisibleYouthHeight(
  row: Pick<CandidateRow, "adult_height_cm" | "growth_pattern">,
  age: number,
) {
  if (row.adult_height_cm === null || row.growth_pattern === null) return null;
  const adultHeight = toNumber(row.adult_height_cm);
  const remainingGrowth =
    age >= 17 || row.growth_pattern === "early_stop"
      ? 0
      : row.growth_pattern === "early"
        ? age <= 15
          ? 2.5
          : 0.5
        : row.growth_pattern === "late_spurt"
          ? age <= 15
            ? 8
            : 5
          : age <= 15
            ? 5
            : 2;
  return Math.round((adultHeight - remainingGrowth) * 10) / 10;
}

function getVisibleYouthWeight(
  row: Pick<
    CandidateRow,
    "adult_height_cm" | "adult_weight_kg" | "growth_pattern"
  >,
  age: number,
) {
  const currentHeight = getVisibleYouthHeight(row, age);
  if (
    currentHeight === null ||
    row.adult_height_cm === null ||
    row.adult_weight_kg === null
  ) {
    return null;
  }
  const adultHeight = toNumber(row.adult_height_cm);
  const adultWeight = toNumber(row.adult_weight_kg);
  return (
    Math.round(adultWeight * (currentHeight / adultHeight) ** 2 * 10) / 10
  );
}

function toYouthGenerationProfile(
  row: CandidateRow | undefined,
): YouthGenerationProfile | null {
  if (!row?.historical_archetype || !row.archetype_probabilities) return null;

  const probabilities = YOUTH_ARCHETYPES.flatMap((archetype) => {
    const probabilityPercentage = Number(
      row.archetype_probabilities?.[archetype],
    );
    return Number.isFinite(probabilityPercentage) && probabilityPercentage > 0
      ? [
          {
            archetype,
            label: YOUTH_ARCHETYPE_LABELS[archetype],
            probabilityPercentage,
          },
        ]
      : [];
  });

  return {
    historicalArchetype: row.historical_archetype,
    historicalArchetypeLabel:
      YOUTH_ARCHETYPE_LABELS[row.historical_archetype],
    schoolPlanArchetype: row.school_plan_archetype,
    schoolPlanArchetypeLabel: row.school_plan_archetype
      ? YOUTH_ARCHETYPE_LABELS[row.school_plan_archetype]
      : null,
    schoolPlanTransferPoints: Number(row.school_plan_transfer_points ?? 0),
    probabilities,
  };
}

function rowToRatings(row: CandidateRow | AcademyRow): YouthRatings {
  return {
    mountain: toNumber(row.mountain),
    hills: toNumber(row.hills),
    flat: toNumber(row.flat),
    timeTrial: toNumber(row.time_trial),
    cobbles: toNumber(row.cobbles),
    sprint: toNumber(row.sprint),
    acceleration: toNumber(row.acceleration),
    downhill: toNumber(row.downhill),
    endurance: toNumber(row.endurance),
    resistance: toNumber(row.resistance),
    recovery: toNumber(row.recovery),
    breakaway: toNumber(row.breakaway),
    prologue: toNumber(row.prologue),
  };
}

function ratingsToRow(ratings: YouthRatings) {
  return {
    mountain: ratings.mountain,
    hills: ratings.hills,
    flat: ratings.flat,
    time_trial: ratings.timeTrial,
    cobbles: ratings.cobbles,
    sprint: ratings.sprint,
    acceleration: ratings.acceleration,
    downhill: ratings.downhill,
    endurance: ratings.endurance,
    resistance: ratings.resistance,
    recovery: ratings.recovery,
    breakaway: ratings.breakaway,
    prologue: ratings.prologue,
  };
}

function scaleYouthRatings(ratings: YouthRatings): YouthRatings {
  return Object.fromEntries(
    YOUTH_RATING_KEYS.map((key) => [
      key,
      clamp(Math.round(34 + ratings[key] * 8), 0, 100),
    ]),
  ) as YouthRatings;
}

function projectYouthRatingChanges(changes: Record<string, number>) {
  return Object.fromEntries(
    Object.entries(changes).map(([key, value]) => [
      key,
      Math.round(value * 8 * 1_000) / 1_000,
    ]),
  );
}

function getParisHour(now = new Date()) {
  const hourPart = new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Europe/Paris",
    hour: "2-digit",
    hourCycle: "h23",
  })
    .formatToParts(now)
    .find((part) => part.type === "hour");
  return Number(hourPart?.value ?? 0);
}

function formatParisDate(now: Date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Paris",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

async function loadTeamSpecializationState(
  admin: AdminClient,
  teamId: string,
  infrastructureCode: string,
): Promise<TeamSpecializationState> {
  const [infrastructureResult, specializationResult] = await Promise.all([
    admin
      .from("team_infrastructures")
      .select("level")
      .eq("team_id", teamId)
      .eq("infrastructure_code", infrastructureCode)
      .maybeSingle<{ level: number }>(),
    admin
      .from("team_infrastructure_specializations")
      .select("active_specialization_code")
      .eq("team_id", teamId)
      .eq("infrastructure_code", infrastructureCode)
      .maybeSingle<{ active_specialization_code: string | null }>(),
  ]);
  assertQuery(
    infrastructureResult.error,
    `le niveau de l’infrastructure ${infrastructureCode}`,
  );
  assertQuery(
    specializationResult.error,
    `l’orientation de l’infrastructure ${infrastructureCode}`,
  );
  const level = Number(infrastructureResult.data?.level ?? 0);
  return {
    code:
      level >= 3
        ? (specializationResult.data?.active_specialization_code ?? null)
        : null,
    level,
    power:
      getInfrastructureSpecializationPowerPercentage(
        level,
        infrastructureCode,
      ) / 100,
  };
}

function groupBy<T>(rows: T[], key: (row: T) => string) {
  const grouped = new Map<string, T[]>();
  for (const row of rows)
    grouped.set(key(row), [...(grouped.get(key(row)) ?? []), row]);
  return grouped;
}

function toNumber(value: number | string) {
  return typeof value === "number" ? value : Number(value);
}
function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}
function assertQuery(error: { message: string } | null, label: string) {
  if (error)
    throw new Error(`Impossible de charger ${label} : ${error.message}`);
}
function requireData<T>(data: T | null, label: string): T {
  if (!data) throw new Error(`Impossible de charger ${label}.`);
  return data;
}
