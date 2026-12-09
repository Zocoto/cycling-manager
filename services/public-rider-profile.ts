import "server-only";

import type { RiderArchiveReason } from "@/lib/game/rider-career-archive";
import { isChampionshipTitleEligibleForCurrentNationality } from "@/lib/game/championship-title-eligibility";

import {
  isPersistedEquipmentAssignmentCompatible,
  normalizeEquipmentEffects,
  type EquipmentEffects,
  type EquipmentSlot,
} from "@/lib/game/equipment";
import {
  isSeasonPartOfRiderHistory,
  resolvePublicTeamName,
  type RiderRatings,
} from "@/lib/game/rider-profile";
import {
  parseSquadStatus,
  type SquadStatus,
} from "@/lib/game/squad-status";
import { getDailyConditionHistoryLabel } from "@/lib/game/rider-form-history";
import type { RiderMoraleEvent } from "@/lib/game/rider-morale";
import { parseRiderPersonalityKey, type RiderPersonalityKey } from "@/lib/game/rider-personalities";
import {
  isRiderSpecialAbility,
  type RiderSpecialAbility,
} from "@/lib/game/special-abilities";
import {
  getTeamDivisionLabel,
  normalizeTeamDivisionCode,
} from "@/lib/game/team-divisions";
import {
  RIDER_INJURY_DIAGNOSES,
  type RiderInjuryDiagnosisCode,
} from "@/lib/game/health-center";
import {
  buildNotablePerformanceLabels,
  shortlistNotablePerformances,
  type RiderNotablePerformance,
  type RiderSecondaryPerformance,
} from "@/lib/game/rider-notable-performances";
import {
  createExactTransferScoutingReport,
  createStandardTransferScoutingReport,
  type TransferScoutingReport,
} from "@/lib/game/transfer-scouting";
import type { ContinentalChampionshipCode, RiderJerseyAppearance } from "@/lib/rider-jersey";
import { getRiderChampionshipJerseyOverrides } from "@/services/rider-preview-championship-jersey";
import { parseContinentalChampionshipTitleType } from "@/services/rider-continental-championship-titles";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getArchivedRiderProfile } from "@/services/archived-rider-profile";
import type { NationalJerseyDraft } from "@/lib/game/national-jersey-preview";
import { loadNationalFederationJerseyDesigns } from "@/services/national-federation-jerseys";
import { getRiderDevelopmentHistory } from "@/services/rider-development-history";
import { getViewerScoutingVisibility } from "@/services/scouting-visibility";

export type RiderEquipmentSlot = EquipmentSlot;

export type PublicRiderProfile = {
  id: string;
  personalityKey: RiderPersonalityKey | null;
  firstName: string;
  lastName: string;
  status: string;
  country: {
    id: string;
    name: string;
    code: string;
  };
  avatarProfileKey: string;
  avatarSeed: number | string;
  activeSeason: {
    id: string;
    name: string;
    gameYear: number;
  } | null;
  currentUciRanking: { rank: number | null; points: number } | null;
  age: number | null;
  physique: {
    heightCm: number;
    weightKg: number;
    baselineWeightKg: number;
    physiologyVersion: number;
  } | null;
  careerRaceDays: number;
  seasonRaceDays: number | null;
  potentialSteps: number | null;
  ratings: RiderRatings | null;
  scoutingReport: TransferScoutingReport | null;
  condition: {
    form: number;
    morale: number;
    dayNumber: number | null;
    events: RiderFormEvent[];
    moraleEvents: RiderMoraleEvent[];
  };
  medical: {
    diagnosisCode: string;
    label: string;
    startedAt: string;
    expectedRecoveryAt: string;
    remainingHours: number;
  } | null;
  currentTeam: {
    id: string;
    displayName: string;
    shortName: string | null;
    divisionCode: string;
    divisionName: string;
  } | null;
  squadStatus: SquadStatus | null;
  nationalTitles: Array<{
    type: "road" | "time_trial";
    seasonId: string;
    seasonName: string;
    countryName: string;
    countryCode: string;
    isActive: boolean;
    nationalDesign?: NationalJerseyDraft;
  }>;
  quadrennialTitles?: Array<{ type: "road" | "time_trial"; seasonId: string; seasonName: string; isActive: boolean }>;
  worldTitles: Array<{
    type: "road" | "time_trial";
    seasonId: string;
    seasonName: string;
    isActive: boolean;
  }>;
  continentalTitles: Array<{
    type: "road" | "time_trial";
    continentCode: ContinentalChampionshipCode;
    continentName: string;
    seasonId: string;
    seasonName: string;
    isActive: boolean;
  }>;
  history: Array<{
    seasonId: string;
    seasonName: string;
    gameYear: number;
    teamId: string | null;
    teamName: string;
    transferFee: number | null;
    currencyCode: string;
    joinedDayNumber: number | null;
    leftDayNumber: number | null;
    victories: number | null;
    points: number | null;
    uciRank: number | null;
    nationalTitles: Array<{
      type: "road" | "time_trial";
      countryName: string;
      countryCode: string;
    }>;
    quadrennialTitles?: Array<{ type: "road" | "time_trial" }>;
    worldTitles: Array<{
      type: "road" | "time_trial";
    }>;
    continentalTitles: Array<{
      type: "road" | "time_trial";
      continentCode: ContinentalChampionshipCode;
      continentName: string;
    }>;
    notablePerformances: RiderNotablePerformance[];
    careerLevel: "professional" | "junior";
    juniorRaceCount: number | null;
    juniorPodiums: number | null;
  }>;
  specialAbilities: RiderSpecialAbility[];
  equipment: Partial<
    Record<
      RiderEquipmentSlot,
      {
        id: string;
        name: string;
        catalogKey: string;
        imagePath: string;
        effectSummary: string;
        effects: EquipmentEffects;
      }
    >
  >;
  privateContract: {
    salaryPerSeason: number;
    currencyCode: string;
    startSeasonName: string;
    endSeasonName: string;
    status: string;
    signedAt: string | null;
  } | null;
  canManage: boolean;
  archive: {
    retirementSeasonId: string;
    retirementSeasonName: string;
    retirementGameYear: number;
    retirementAge: number | null;
    reason: RiderArchiveReason;
    reasonLabel: string;
    totalVictories: number;
    totalPoints: number;
    bestUciRank: number | null;
  } | null;
};

export type RiderFormEvent = {
  source: "daily" | "race" | "training" | "injury" | "nutrition";
  label: string;
  delta: number;
  occurredAt: string;
};

type RiderRow = {
  id: string;
  personality_key?: string | null;
  country_id: string;
  first_name: string;
  last_name: string;
  status: string;
  avatar_profile_key: string;
  avatar_seed: number | string;
  potential_steps: number;
  career_race_days: number;
  height_cm: number | string | null;
  weight_kg: number | string | null;
  baseline_weight_kg: number | string | null;
  physiology_version: number | null;
};

type CountryRow = {
  id: string;
  name: string;
  iso_alpha2: string;
};

type SeasonRow = {
  id: string;
  game_year: number;
  name: string;
  status: string;
  current_day_number: number | null;
};

type RatingRow = {
  season_id: string;
  season_race_days: number;
  age: number;
  mountain: number;
  hills: number;
  flat: number;
  time_trial: number;
  cobbles: number;
  sprint: number;
  acceleration: number;
  downhill: number;
  endurance: number;
  resistance: number;
  recovery: number;
  breakaway: number;
  prologue: number;
};

type ContractRow = {
  team_id: string;
  start_season_id: string;
  end_season_id: string;
  salary_per_season: number | string;
  currency_code: string;
  status: string;
  signed_at: string | null;
  joined_day_number: number;
  left_season_id: string | null;
  left_day_number: number | null;
  transfer_fee: number | string | null;
  squad_status: string | null;
};

type SummaryRow = {
  season_id: string;
  victories: number | null;
  points: number | null;
  uci_rank: number | null;
};

type NationalChampionshipTitleRow = {
  country_id: string;
  country: CountryRow | null;
  season_id: string;
  race_edition_id: string;
  championship_type: string;
  relinquished_at: string | null;
};

type TeamRow = {
  id: string;
  internal_name: string;
  amateur_name: string | null;
};

type TeamSeasonRow = {
  id: string;
  team_id: string;
  season_id: string;
  display_name: string;
  short_name: string | null;
  division_id: string | null;
};

type SeasonDayRow = {
  id: string;
  day_number: number;
};

type ConditionRow = {
  season_day_id: string;
  form: number;
  morale: number | string;
};

type MoraleEventRow = {
  id: string;
  source_type: string;
  description: string;
  applied_delta: number | string;
  morale_before: number | string;
  morale_after: number | string;
  occurred_at: string;
};

type DailyConditionEffectRow = {
  effect_type: string;
  form_delta: number | string;
  applied_at: string;
};

type StageConditionEffectRow = {
  form_delta: number | string;
  applied_at: string;
};

type TrainingConditionEffectRow = {
  status: string;
  form_delta: number | string;
  processed_at: string;
};

type InjuryConditionEffectRow = {
  form_delta: number | string;
  applied_at: string;
};

type NutritionInterventionEffectRow = {
  intervention_code: string;
  actual_form_gain: number | string;
  applied_at: string;
};

type DailyNutritionEffectRow = {
  form_delta: number | string;
  contributions: Array<{ name?: string; gain?: number | string }> | null;
  applied_at: string;
};

type InjuryRow = {
  diagnosis_code: string;
  started_at: string;
  expected_recovery_at: string;
};

type EquipmentAssignmentRow = {
  slot_type: RiderEquipmentSlot;
  equipment_item_id: string;
};

type RiderSpecialAbilityRow = {
  ability_code: string;
};

type RewardEventRow = {
  id: string;
  team_season_id: string | null;
  source_reference: string;
  source_type: "race_result" | "stage_result";
  uci_points: number;
  description: string;
};

type PerformanceEditionRow = {
  id: string;
  season_id: string;
  display_name: string;
  race: {
    competition_type: string;
    race_format: "one_day" | "stage_race";
  } | null;
};

type PerformanceRosterRow = {
  id: string;
};

type PerformanceResultRow = {
  race_edition_id: string;
  race_roster_id: string;
  final_rank: number | null;
};

type PerformanceSecondaryRow = {
  race_edition_id: string;
  classification_type: RiderSecondaryPerformance;
  race_roster_id: string | null;
  team_season_id: string | null;
  rank: number;
};

type EquipmentItemRow = {
  id: string;
  catalog_key: string;
  name: string;
  slot_type: RiderEquipmentSlot;
  image_path: string;
  effect_summary: string;
  effect_payload: unknown;
  acquisition_channel:
    "commercial" | "equipment_partner" | "research_prototype";
};

type EquipmentPartnerContractRow = {
  id: string;
  start_season_id: string;
  end_season_id: string;
};

type EquipmentPartnerEffectRow = {
  equipment_item_id: string;
  effect_payload: unknown;
};

type SportingDirectorRow = {
  id: string;
};

type ManagerAssignmentRow = {
  id: string;
};

export type PublicTeamRider = {
  id: string;
  firstName: string;
  lastName: string;
  countryName: string;
  countryCode: string;
  avatarProfileKey: string;
  avatarSeed: number | string;
  age: number | null;
  championshipJersey: RiderJerseyAppearance | null;
  primaryRatings: {
    mountain: number;
    hills: number;
    flat: number;
    timeTrial: number;
    cobbles: number;
    sprint: number;
  } | null;
};

type PublicTeamRiderRow = RiderRow;

export async function getPublicRiderProfile({
  riderIdentifier,
  viewerAuthUserId,
}: {
  riderIdentifier: string;
  viewerAuthUserId: string;
}): Promise<PublicRiderProfile | null> {
  const riderId = riderIdentifier.trim().toLowerCase();

  if (!isUuid(riderId)) {
    return null;
  }

  const archivedProfile = await getArchivedRiderProfile(riderId);
  if (archivedProfile) return archivedProfile;

  const supabase = createSupabaseAdminClient();

  const { data: rider, error: riderError } = await supabase
    .from("riders")
    .select(
      "id, country_id, first_name, last_name, status, avatar_profile_key, avatar_seed, potential_steps, career_race_days, height_cm, weight_kg, baseline_weight_kg, physiology_version, personality_key",
    )
    .eq("id", riderId)
    .maybeSingle<RiderRow>();

  if (riderError) {
    throw new Error(`Impossible de charger le coureur : ${riderError.message}`);
  }

  if (!rider) {
    return null;
  }

  const [
    countryResult,
    seasonsResult,
    ratingsResult,
    contractsResult,
    summariesResult,
    equipmentAssignmentsResult,
    specialAbilitiesResult,
    injuryResult,
    marketListingResult,
    nationalTitlesResult,
    rewardEventsResult,
  ] = await Promise.all([
    supabase
      .from("countries")
      .select("id, name, iso_alpha2, continent_code")
      .eq("id", rider.country_id)
      .maybeSingle<CountryRow & { continent_code: string | null }>(),
    supabase
      .from("seasons")
      .select("id, game_year, name, status, current_day_number")
      .order("game_year", { ascending: false })
      .returns<SeasonRow[]>(),
    supabase
      .from("rider_season_ratings")
      .select(
        ["season_id, age, mountain, hills, flat, time_trial, cobbles, sprint, acceleration, downhill, endurance, resistance, recovery, breakaway, prologue", "season_race_days"].join(","),
      )
      .eq("rider_id", rider.id)
      .returns<RatingRow[]>(),
    supabase
      .from("rider_contracts")
      .select(
        "team_id, start_season_id, end_season_id, salary_per_season, currency_code, status, signed_at, joined_day_number, left_season_id, left_day_number, transfer_fee, squad_status",
      )
      .eq("rider_id", rider.id)
      .in("status", ["planned", "active", "completed", "terminated"])
      .returns<ContractRow[]>(),
    supabase
      .from("rider_season_summaries")
      .select("season_id, victories, points, uci_rank")
      .eq("rider_id", rider.id)
      .returns<SummaryRow[]>(),
    supabase
      .from("rider_equipment_assignments")
      .select("slot_type, equipment_item_id")
      .eq("rider_id", rider.id)
      .returns<EquipmentAssignmentRow[]>(),
    supabase
      .from("rider_special_abilities")
      .select("ability_code")
      .eq("rider_id", rider.id)
      .returns<RiderSpecialAbilityRow[]>(),
    supabase
      .from("rider_injuries")
      .select("diagnosis_code, started_at, expected_recovery_at")
      .eq("rider_id", rider.id)
      .eq("status", "active")
      .gt("expected_recovery_at", new Date().toISOString())
      .order("expected_recovery_at", { ascending: false })
      .limit(1)
      .maybeSingle<InjuryRow>(),
    supabase
      .from("transfer_market_listings")
      .select("id")
      .eq("rider_id", rider.id)
      .eq("status", "open")
      .limit(1)
      .maybeSingle<{ id: string }>(),
    supabase
      .from("rider_national_championship_titles")
      .select(
        "country_id, season_id, race_edition_id, championship_type, relinquished_at, country:countries!rider_national_championship_titles_country_id_fkey(id, name, iso_alpha2)",
      )
      .eq("rider_id", rider.id)
      .returns<NationalChampionshipTitleRow[]>(),
    supabase
      .from("reward_events")
      .select(
        "id, team_season_id, source_reference, source_type, uci_points, description",
      )
      .eq("rider_id", rider.id)
      .in("source_type", ["race_result", "stage_result"])
      .gt("uci_points", 0)
      .returns<RewardEventRow[]>(),
  ]);

  assertQuery(countryResult.error, "le pays du coureur");
  assertQuery(seasonsResult.error, "les saisons");
  assertQuery(ratingsResult.error, "les caractéristiques du coureur");
  assertQuery(contractsResult.error, "l’historique contractuel du coureur");
  assertQuery(summariesResult.error, "les bilans saisonniers du coureur");
  assertQuery(equipmentAssignmentsResult.error, "les équipements du coureur");
  assertQuery(
    specialAbilitiesResult.error,
    "les capacités spéciales du coureur",
  );
  assertQuery(injuryResult.error, "la situation médicale du coureur");
  assertQuery(
    marketListingResult.error,
    "la présence du coureur sur le marché",
  );
  assertQuery(nationalTitlesResult.error, "les titres nationaux du coureur");
  assertQuery(rewardEventsResult.error, "les performances notables du coureur");

  if (!countryResult.data) {
    throw new Error("Le pays du coureur est introuvable.");
  }

  const seasons = seasonsResult.data ?? [];
  const ratings = ratingsResult.data ?? [];
  const contracts = contractsResult.data ?? [];
  const summaries = summariesResult.data ?? [];
  const nationalTitleRows = nationalTitlesResult.data ?? [];
  const isTitleActive = (title: NationalChampionshipTitleRow) =>
    title.relinquished_at === null &&
    isChampionshipTitleEligibleForCurrentNationality({
      championshipType: title.championship_type,
      titleCountryId: title.country_id,
      riderCountryId: rider.country_id,
      riderContinentCode: countryResult.data?.continent_code,
    });
  const nationalDesigns = await loadNationalFederationJerseyDesigns([
    ...new Set(nationalTitleRows.filter((title) => isTitleActive(title) &&
      (title.championship_type === "road" || title.championship_type === "time_trial"))
      .map((title) => title.country_id)),
  ], "national_champion");
  const equipmentAssignments = equipmentAssignmentsResult.data ?? [];
  const specialAbilities = (specialAbilitiesResult.data ?? [])
    .map((row) => row.ability_code)
    .filter(isRiderSpecialAbility);
  const rewardEvents = rewardEventsResult.data ?? [];
  const activeSeason =
    seasons.find((season) => season.status === "active") ?? null;
  const currentSummary = activeSeason
    ? summaries.find((summary) => summary.season_id === activeSeason.id)
    : null;
  const currentContract =
    contracts.find((contract) => contract.status === "active") ?? null;
  const activeRating = activeSeason
    ? ratings.find((rating) => rating.season_id === activeSeason.id)
    : null;
  const currentRating =
    activeRating ??
    [...ratings].sort(
      (left, right) =>
        getSeasonYear(seasons, right.season_id) -
        getSeasonYear(seasons, left.season_id),
    )[0] ??
    null;

  const conditionPromise = getCurrentCondition({
    supabase,
    riderId: rider.id,
    activeSeason,
  });
  const canManagePromise = currentContract
    ? viewerManagesTeam({
        supabase,
        viewerAuthUserId,
        teamId: currentContract.team_id,
      })
    : Promise.resolve(false);
  const juniorDevelopmentHistoryPromise = getRiderDevelopmentHistory({
    supabase,
    riderId: rider.id,
    seasons: seasons.map((season) => ({
      id: season.id,
      name: season.name,
      gameYear: season.game_year,
    })),
  });
  const partnerEffectByItemIdPromise = getActivePartnerEffectByItemId({
    supabase,
    currentContract,
    activeSeason,
    seasons,
  });
  const scoutingVisibilityPromise = activeSeason
    ? getViewerScoutingVisibility({
        admin: supabase,
        authUserId: viewerAuthUserId,
        seasonId: activeSeason.id,
      })
    : Promise.resolve({ active: false, activeUntil: null, dataRoomLevel: 0 });

  const teamIds = [...new Set(contracts.map((contract) => contract.team_id))];
  const equipmentItemIds = [
    ...new Set(
      equipmentAssignments.map((assignment) => assignment.equipment_item_id),
    ),
  ];
  const performanceEditionIds = [
    ...new Set(
      rewardEvents
        .map((reward) =>
          getRaceEditionIdFromRewardReference(reward.source_reference),
        )
        .filter((editionId): editionId is string => Boolean(editionId)),
    ),
  ];

  const [
    teamsResult,
    teamSeasonsResult,
    equipmentItemsResult,
    performanceEditionsResult,
    performanceRostersResult,
  ] = await Promise.all([
    teamIds.length > 0
      ? supabase
          .from("teams")
          .select("id, internal_name, amateur_name")
          .in("id", teamIds)
          .returns<TeamRow[]>()
      : Promise.resolve({ data: [] as TeamRow[], error: null }),
    teamIds.length > 0
      ? supabase
          .from("team_seasons")
          .select(
            "id, team_id, season_id, display_name, short_name, division_id",
          )
          .in("team_id", teamIds)
          .returns<TeamSeasonRow[]>()
      : Promise.resolve({ data: [] as TeamSeasonRow[], error: null }),
    equipmentItemIds.length > 0
      ? supabase
          .from("equipment_catalog_items")
          .select(
            "id, catalog_key, name, slot_type, image_path, effect_summary, effect_payload, acquisition_channel",
          )
          .in("id", equipmentItemIds)
          .eq("status", "active")
          .returns<EquipmentItemRow[]>()
      : Promise.resolve({ data: [] as EquipmentItemRow[], error: null }),
    performanceEditionIds.length > 0
      ? supabase
          .from("race_editions")
          .select(
            "id, season_id, display_name, race:races(competition_type, race_format)",
          )
          .in("id", performanceEditionIds)
          .returns<PerformanceEditionRow[]>()
      : Promise.resolve({
          data: [] as PerformanceEditionRow[],
          error: null,
        }),
    rewardEvents.length > 0
      ? supabase
          .from("race_rosters")
          .select("id")
          .eq("rider_id", rider.id)
          .returns<PerformanceRosterRow[]>()
      : Promise.resolve({
          data: [] as PerformanceRosterRow[],
          error: null,
        }),
  ]);

  assertQuery(teamsResult.error, "les équipes du coureur");
  assertQuery(
    teamSeasonsResult.error,
    "les identités saisonnières des équipes",
  );
  assertQuery(equipmentItemsResult.error, "le catalogue d’équipements");
  assertQuery(
    performanceEditionsResult.error,
    "les courses des performances notables",
  );
  assertQuery(
    performanceRostersResult.error,
    "les start-lists des performances notables",
  );

  const teams = teamsResult.data ?? [];
  const teamSeasons = teamSeasonsResult.data ?? [];
  const performanceRosters = performanceRostersResult.data ?? [];
  const performanceRosterIds = performanceRosters.map((roster) => roster.id);
  const performanceResultsPromise = Promise.all([
      performanceEditionIds.length > 0 && performanceRosterIds.length > 0
        ? supabase
            .from("race_results")
            .select("race_edition_id, race_roster_id, final_rank")
            .in("race_edition_id", performanceEditionIds)
            .in("race_roster_id", performanceRosterIds)
            .returns<PerformanceResultRow[]>()
        : Promise.resolve({
            data: [] as PerformanceResultRow[],
            error: null,
          }),
      performanceEditionIds.length > 0
        ? supabase
            .from("race_secondary_results")
            .select(
              "race_edition_id, classification_type, race_roster_id, team_season_id, rank",
            )
            .in("race_edition_id", performanceEditionIds)
            .eq("rank", 1)
            .returns<PerformanceSecondaryRow[]>()
        : Promise.resolve({
            data: [] as PerformanceSecondaryRow[],
            error: null,
          }),
    ]);
  const divisionIds = [
    ...new Set(
      teamSeasons
        .map((teamSeason) => teamSeason.division_id)
        .filter((divisionId): divisionId is string => Boolean(divisionId)),
    ),
  ];
  const divisionsPromise = divisionIds.length
    ? supabase
        .from("divisions")
        .select("id, code")
        .in("id", divisionIds)
        .returns<Array<{ id: string; code: string }>>()
    : Promise.resolve({
        data: [] as Array<{ id: string; code: string }>,
        error: null,
      });
  const [
    [performanceResultsResult, performanceSecondaryResult],
    divisionsResult,
    condition,
    canManage,
    juniorDevelopmentHistory,
    partnerEffectByItemId,
    scoutingVisibility,
  ] = await Promise.all([
    performanceResultsPromise,
    divisionsPromise,
    conditionPromise,
    canManagePromise,
    juniorDevelopmentHistoryPromise,
    partnerEffectByItemIdPromise,
    scoutingVisibilityPromise,
  ]);
  assertQuery(
    performanceResultsResult.error,
    "les classements des performances notables",
  );
  assertQuery(
    performanceSecondaryResult.error,
    "les maillots distinctifs des performances notables",
  );
  const { data: divisions, error: divisionsError } = divisionsResult;
  assertQuery(divisionsError, "les divisions des équipes");
  const divisionCodeById = new Map(
    (divisions ?? []).map((division) => [division.id, division.code]),
  );
  const currentTeamSeason = currentContract
    ? findTeamSeason({
        teamSeasons,
        teamId: currentContract.team_id,
        seasonId: activeSeason?.id ?? currentContract.end_season_id,
      })
    : null;
  const currentTeam = currentContract
    ? (() => {
        const divisionCode = normalizeTeamDivisionCode(
          currentTeamSeason?.division_id
            ? divisionCodeById.get(currentTeamSeason.division_id)
            : null,
        );
        return {
          id: currentContract.team_id,
          displayName: resolvePublicTeamName({
            seasonDisplayName: currentTeamSeason?.display_name,
            amateurName: teams.find(
              (team) => team.id === currentContract.team_id,
            )?.amateur_name,
            internalName: teams.find(
              (team) => team.id === currentContract.team_id,
            )?.internal_name,
          }),
          shortName: currentTeamSeason?.short_name ?? null,
          divisionCode,
          divisionName: getTeamDivisionLabel(divisionCode),
        };
      })()
    : null;

  const exactRatings = currentRating ? toRatings(currentRating) : null;
  const isTransferTarget =
    rider.status === "free_agent" || Boolean(marketListingResult.data);
  const mustUseScoutingReport =
    !canManage && isTransferTarget && Boolean(exactRatings);
  const scoutingReport =
    mustUseScoutingReport && exactRatings
      ? rider.status === "free_agent" && scoutingVisibility.active
        ? createExactTransferScoutingReport({
            ratings: exactRatings,
            potentialSteps: rider.potential_steps,
          })
        : createStandardTransferScoutingReport({
            riderId: rider.id,
            seasonId:
              activeSeason?.id ?? currentRating?.season_id ?? "hors-saison",
            ratings: exactRatings,
            potentialSteps: rider.potential_steps,
            dataRoomLevel: scoutingVisibility.dataRoomLevel,
          })
      : null;

  const seasonById = new Map(seasons.map((season) => [season.id, season]));
  const summaryBySeasonId = new Map(
    summaries.map((summary) => [summary.season_id, summary]),
  );
  const notablePerformancesBySeasonTeam = buildNotablePerformancesBySeason({
    rewards: rewardEvents,
    teamSeasons,
    editions: performanceEditionsResult.data ?? [],
    results: performanceResultsResult.data ?? [],
    secondaryResults: performanceSecondaryResult.data ?? [],
    performanceRosterIds: new Set(performanceRosterIds),
  });
  const teamById = new Map(teams.map((team) => [team.id, team]));
  const visibleContracts = contracts.filter(
    (contract) => contract.status !== "planned",
  );
  const teamIdsBySeasonId = new Map<string, Set<string>>();
  for (const contract of visibleContracts) {
    const startYear = getSeasonYear(seasons, contract.start_season_id);
    const endYear = getSeasonYear(
      seasons,
      contract.left_season_id ?? contract.end_season_id,
    );
    for (const season of seasons) {
      if (
        isSeasonPartOfRiderHistory(season.status) &&
        season.game_year >= startYear &&
        season.game_year <= endYear
      ) {
        const teamIds = teamIdsBySeasonId.get(season.id) ?? new Set<string>();
        teamIds.add(contract.team_id);
        teamIdsBySeasonId.set(season.id, teamIds);
      }
    }
  }

  const achievementsBySeasonTeam = new Map<
    string,
    { points: number; victoryReferences: Set<string> }
  >();
  const titleTeamIdByEditionId = new Map<string, string>();
  const performanceEditionById = new Map(
    (performanceEditionsResult.data ?? []).map((edition) => [
      edition.id,
      edition,
    ]),
  );
  const performanceResultByEditionId = new Map(
    (performanceResultsResult.data ?? []).map((result) => [
      result.race_edition_id,
      result,
    ]),
  );
  for (const reward of rewardEvents) {
    const teamSeason = reward.team_season_id
      ? teamSeasons.find((candidate) => candidate.id === reward.team_season_id)
      : null;
    const editionId = getRaceEditionIdFromRewardReference(
      reward.source_reference,
    );
    const seasonId =
      teamSeason?.season_id ??
      (editionId ? performanceEditionById.get(editionId)?.season_id : null);
    if (!seasonId) continue;

    const key = historyTeamKey(seasonId, teamSeason?.team_id ?? null);
    const achievements = achievementsBySeasonTeam.get(key) ?? {
      points: 0,
      victoryReferences: new Set<string>(),
    };
    achievements.points += Number(reward.uci_points);
    if (isVictoryReward(reward, performanceResultByEditionId)) {
      achievements.victoryReferences.add(reward.source_reference);
    }
    achievementsBySeasonTeam.set(key, achievements);

    if (editionId && teamSeason) {
      titleTeamIdByEditionId.set(editionId, teamSeason.team_id);
    }
  }

  const contractedHistory: PublicRiderProfile["history"] = visibleContracts
    .flatMap((contract) => {
      const startYear = getSeasonYear(seasons, contract.start_season_id);
      const endYear = getSeasonYear(
        seasons,
        contract.left_season_id ?? contract.end_season_id,
      );

      return seasons
        .filter(
          (season) =>
            isSeasonPartOfRiderHistory(season.status) &&
            season.game_year >= startYear &&
            season.game_year <= endYear,
        )
        .map((season) => {
          const teamSeason = findTeamSeason({
            teamSeasons,
            teamId: contract.team_id,
            seasonId: season.id,
          });
          const summary = summaryBySeasonId.get(season.id);
          const seasonTeamIds = teamIdsBySeasonId.get(season.id);
          const hasSeveralTeams = (seasonTeamIds?.size ?? 0) > 1;
          const hasFreeAgentPoints = achievementsBySeasonTeam.has(
            historyTeamKey(season.id, null),
          );
          const hasSeveralAffiliations =
            hasSeveralTeams || hasFreeAgentPoints;
          const achievements = achievementsBySeasonTeam.get(
            historyTeamKey(season.id, contract.team_id),
          );

          return {
            seasonId: season.id,
            seasonName: season.name,
            gameYear: season.game_year,
            teamId: contract.team_id,
            teamName: resolvePublicTeamName({
              seasonDisplayName: teamSeason?.display_name,
              amateurName: teamById.get(contract.team_id)?.amateur_name,
              internalName: teamById.get(contract.team_id)?.internal_name,
            }),
            transferFee:
              season.id === contract.start_season_id &&
              contract.transfer_fee !== null
                ? Number(contract.transfer_fee)
                : null,
            currencyCode: contract.currency_code,
            joinedDayNumber:
              season.id === contract.start_season_id
                ? contract.joined_day_number
                : 1,
            leftDayNumber:
              season.id === contract.left_season_id
                ? contract.left_day_number
                : null,
            victories: hasSeveralAffiliations
              ? (achievements?.victoryReferences.size ?? 0)
              : (summary?.victories ??
                achievements?.victoryReferences.size ??
                null),
            points: hasSeveralAffiliations
              ? (achievements?.points ?? 0)
              : (summary?.points ?? achievements?.points ?? null),
            uciRank: summary?.uci_rank ?? null,
            nationalTitles: nationalTitleRows
              .filter((title) => {
                if (title.season_id !== season.id) return false;
                const titleTeamId = titleTeamIdByEditionId.get(
                  title.race_edition_id,
                );
                return titleTeamId
                  ? titleTeamId === contract.team_id
                  : !hasSeveralAffiliations;
              })
              .flatMap((title) =>
                title.championship_type === "road" ||
                title.championship_type === "time_trial"
                  ? [
                      {
                        type: title.championship_type as "road" | "time_trial",
                        countryName: title.country?.name ?? "Pays inconnu",
                        countryCode: title.country?.iso_alpha2 ?? "",
                      },
                    ]
                  : [],
              ),
            quadrennialTitles: nationalTitleRows.filter(title => {
              if (title.season_id !== season.id) return false;
              const titleTeamId = titleTeamIdByEditionId.get(title.race_edition_id);
              return titleTeamId ? titleTeamId === contract.team_id : !hasSeveralAffiliations;
            }).flatMap(title => title.championship_type === "quadrennial_road" || title.championship_type === "quadrennial_time_trial"
              ? [{ type: title.championship_type === "quadrennial_time_trial" ? "time_trial" as const : "road" as const }] : []),
            worldTitles: nationalTitleRows
              .filter((title) => {
                if (title.season_id !== season.id) return false;
                const titleTeamId = titleTeamIdByEditionId.get(
                  title.race_edition_id,
                );
                return titleTeamId
                  ? titleTeamId === contract.team_id
                  : !hasSeveralAffiliations;
              })
              .flatMap((title) =>
                title.championship_type === "world_road" ||
                title.championship_type === "world_time_trial"
                  ? [
                      {
                        type:
                          title.championship_type === "world_time_trial"
                            ? ("time_trial" as const)
                            : ("road" as const),
                      },
                    ]
                  : [],
              ),
            continentalTitles: nationalTitleRows
              .filter((title) => {
                if (title.season_id !== season.id) return false;
                const titleTeamId = titleTeamIdByEditionId.get(
                  title.race_edition_id,
                );
                return titleTeamId
                  ? titleTeamId === contract.team_id
                  : !hasSeveralAffiliations;
              })
              .flatMap((title) => {
                const parsed = parseContinentalChampionshipTitleType(
                  title.championship_type,
                );
                return parsed
                  ? [
                      {
                        type: parsed.championshipType,
                        continentCode: parsed.continentCode,
                        continentName: parsed.continentName,
                      },
                    ]
                  : [];
              }),
            notablePerformances:
              notablePerformancesBySeasonTeam.get(
                historyTeamKey(season.id, contract.team_id),
              ) ?? [],
            careerLevel: "professional" as const,
            juniorRaceCount: null,
            juniorPodiums: null,
          };
        });
    })
    .filter(
      (entry, index, entries) =>
        entries.findIndex(
          (candidate) =>
            candidate.seasonId === entry.seasonId &&
            candidate.teamId === entry.teamId,
        ) === index,
    )
    .sort(
      (left, right) =>
        right.gameYear - left.gameYear ||
        (right.joinedDayNumber ?? 1) - (left.joinedDayNumber ?? 1),
    );

  const freeAgentHistory: PublicRiderProfile["history"] = seasons.flatMap(
    (season) => {
      if (!isSeasonPartOfRiderHistory(season.status)) return [];

      const achievements = achievementsBySeasonTeam.get(
        historyTeamKey(season.id, null),
      );
      if (!achievements || achievements.points <= 0) return [];

      return [
        {
          seasonId: season.id,
          seasonName: season.name,
          gameYear: season.game_year,
          teamId: null,
          teamName: "Agent libre",
          transferFee: null,
          currencyCode: "EUR",
          joinedDayNumber: null,
          leftDayNumber: null,
          victories: achievements.victoryReferences.size,
          points: achievements.points,
          uciRank: summaryBySeasonId.get(season.id)?.uci_rank ?? null,
          nationalTitles: [],
          worldTitles: [],
          continentalTitles: [],
          notablePerformances:
            notablePerformancesBySeasonTeam.get(
              historyTeamKey(season.id, null),
            ) ?? [],
          careerLevel: "professional" as const,
          juniorRaceCount: null,
          juniorPodiums: null,
        },
      ];
    },
  );

  const professionalHistory = [...contractedHistory, ...freeAgentHistory].sort(
    (left, right) =>
      right.gameYear - left.gameYear ||
      (right.joinedDayNumber ?? 1) - (left.joinedDayNumber ?? 1),
  );

  const history = [...professionalHistory, ...juniorDevelopmentHistory].sort(
    (left, right) =>
      right.gameYear - left.gameYear ||
      (left.careerLevel === right.careerLevel
        ? (right.joinedDayNumber ?? 1) - (left.joinedDayNumber ?? 1)
        : left.careerLevel === "professional"
          ? -1
          : 1),
  );

  const equipmentItems = new Map(
    (equipmentItemsResult.data ?? []).map((item) => [item.id, item]),
  );
  const equipment: PublicRiderProfile["equipment"] = {};

  for (const assignment of equipmentAssignments) {
    const item = equipmentItems.get(assignment.equipment_item_id);

    if (
      item &&
      isPersistedEquipmentAssignmentCompatible({
        assignmentSlot: assignment.slot_type,
        itemSlot: item.slot_type,
      })
    ) {
      equipment[assignment.slot_type] = {
        id: item.id,
        name: item.name,
        catalogKey: item.catalog_key,
        imagePath: item.image_path,
        effectSummary: item.effect_summary,
        effects: normalizeEquipmentEffects(
          item.acquisition_channel === "equipment_partner"
            ? partnerEffectByItemId.get(item.id)
            : item.effect_payload,
        ),
      };
    }
  }

  const startSeason = currentContract
    ? seasonById.get(currentContract.start_season_id)
    : null;
  const effectiveContract = currentContract
    ? contracts
        .filter(
          (contract) =>
            contract.team_id === currentContract.team_id &&
            (contract.status === "active" || contract.status === "planned"),
        )
        .sort(
          (left, right) =>
            (seasonById.get(right.end_season_id)?.game_year ?? 0) -
            (seasonById.get(left.end_season_id)?.game_year ?? 0),
        )[0] ?? currentContract
    : null;
  const endSeason = effectiveContract
    ? seasonById.get(effectiveContract.end_season_id)
    : null;

  return {
    id: rider.id,
    personalityKey: parseRiderPersonalityKey(rider.personality_key),
    firstName: rider.first_name,
    lastName: rider.last_name,
    status: rider.status,
    country: {
      id: countryResult.data.id,
      name: countryResult.data.name,
      code: countryResult.data.iso_alpha2,
    },
    avatarProfileKey: rider.avatar_profile_key,
    avatarSeed: rider.avatar_seed,
    currentUciRanking: currentSummary ? {
      rank: Number(currentSummary.points ?? 0) > 0 ? currentSummary.uci_rank : null,
      points: Number(currentSummary.points ?? 0),
    } : null,
    activeSeason: activeSeason
      ? {
          id: activeSeason.id,
          name: activeSeason.name,
          gameYear: activeSeason.game_year,
        }
      : null,
    age: currentRating?.age ?? null,
    physique:
      rider.height_cm != null &&
      rider.weight_kg != null &&
      rider.baseline_weight_kg != null
        ? {
            heightCm: Number(rider.height_cm),
            weightKg: Number(rider.weight_kg),
            baselineWeightKg: Number(rider.baseline_weight_kg),
            physiologyVersion: Number(rider.physiology_version ?? 0),
          }
        : null,
    careerRaceDays: Number(rider.career_race_days ?? 0),
    seasonRaceDays: activeRating?.season_race_days ?? null,
    potentialSteps:
      mustUseScoutingReport &&
      !(rider.status === "free_agent" && scoutingVisibility.active)
        ? null
        : rider.potential_steps,
    ratings: mustUseScoutingReport ? null : exactRatings,
    scoutingReport,
    condition,
    medical: injuryResult.data
      ? {
          diagnosisCode: injuryResult.data.diagnosis_code,
          label: getInjuryLabel(injuryResult.data.diagnosis_code),
          startedAt: injuryResult.data.started_at,
          expectedRecoveryAt: injuryResult.data.expected_recovery_at,
          remainingHours: Math.max(
            0,
            Math.ceil(
              (new Date(injuryResult.data.expected_recovery_at).getTime() -
                Date.now()) /
                3_600_000,
            ),
          ),
        }
      : null,
    currentTeam,
    squadStatus: parseSquadStatus(currentContract?.squad_status),
    nationalTitles: nationalTitleRows.flatMap((title) =>
      title.championship_type === "road" ||
      title.championship_type === "time_trial"
        ? [
            {
              type: title.championship_type as "road" | "time_trial",
              seasonId: title.season_id,
              seasonName:
                seasonById.get(title.season_id)?.name ?? "Saison inconnue",
              countryName: title.country?.name ?? "Pays inconnu",
              countryCode: title.country?.iso_alpha2 ?? "",
              isActive: isTitleActive(title),
              nationalDesign: isTitleActive(title) ? nationalDesigns.get(title.country_id) : undefined,
            },
          ]
        : [],
    ),
    quadrennialTitles: nationalTitleRows.flatMap((title) =>
      title.championship_type === "quadrennial_road" || title.championship_type === "quadrennial_time_trial"
        ? [{ type: title.championship_type === "quadrennial_time_trial" ? "time_trial" as const : "road" as const,
          seasonId: title.season_id, seasonName: seasonById.get(title.season_id)?.name ?? "Saison inconnue", isActive: title.relinquished_at === null }] : []),
    worldTitles: nationalTitleRows.flatMap((title) =>
      title.championship_type === "world_road" ||
      title.championship_type === "world_time_trial"
        ? [
            {
              type:
                title.championship_type === "world_time_trial"
                  ? ("time_trial" as const)
                  : ("road" as const),
              seasonId: title.season_id,
              seasonName:
                seasonById.get(title.season_id)?.name ?? "Saison inconnue",
              isActive: title.relinquished_at === null,
            },
          ]
        : [],
    ),
    continentalTitles: nationalTitleRows.flatMap((title) => {
      const parsed = parseContinentalChampionshipTitleType(
        title.championship_type,
      );
      return parsed
        ? [
            {
              type: parsed.championshipType,
              continentCode: parsed.continentCode,
              continentName: parsed.continentName,
              seasonId: title.season_id,
              seasonName:
                seasonById.get(title.season_id)?.name ?? "Saison inconnue",
              isActive: isTitleActive(title),
            },
          ]
        : [];
    }),
    history,
    specialAbilities,
    equipment,
    privateContract:
      currentContract && canManage
        ? {
            salaryPerSeason: Number(currentContract.salary_per_season),
            currencyCode: currentContract.currency_code,
            startSeasonName: startSeason?.name ?? "Saison inconnue",
            endSeasonName: endSeason?.name ?? "Saison inconnue",
            status: currentContract.status,
            signedAt: currentContract.signed_at,
          }
        : null,
    canManage,
    archive: null,
  };
}

async function getActivePartnerEffectByItemId({
  supabase,
  currentContract,
  activeSeason,
  seasons,
}: {
  supabase: ReturnType<typeof createSupabaseAdminClient>;
  currentContract: ContractRow | null;
  activeSeason: SeasonRow | null;
  seasons: SeasonRow[];
}): Promise<Map<string, unknown>> {
  const effectsByItemId = new Map<string, unknown>();
  if (!currentContract || !activeSeason) return effectsByItemId;

  const { data: partnerContract, error: partnerContractError } = await supabase
    .from("equipment_partner_contracts")
    .select("id, start_season_id, end_season_id")
    .eq("team_id", currentContract.team_id)
    .eq("status", "active")
    .maybeSingle<EquipmentPartnerContractRow>();
  assertQuery(partnerContractError, "le contrat équipementier du coureur");

  const contractCoversActiveSeason =
    partnerContract &&
    activeSeason.game_year >=
      getSeasonYear(seasons, partnerContract.start_season_id) &&
    activeSeason.game_year <=
      getSeasonYear(seasons, partnerContract.end_season_id);

  if (!partnerContract || !contractCoversActiveSeason) return effectsByItemId;

  const { data: partnerEffects, error: partnerEffectsError } = await supabase
    .from("equipment_partner_item_effects")
    .select("equipment_item_id, effect_payload")
    .eq("contract_id", partnerContract.id)
    .returns<EquipmentPartnerEffectRow[]>();
  assertQuery(partnerEffectsError, "les effets R&D du coureur");

  for (const effect of partnerEffects ?? []) {
    effectsByItemId.set(effect.equipment_item_id, effect.effect_payload);
  }

  return effectsByItemId;
}

export async function getPublicTeamRiders(
  teamIdentifier: string,
): Promise<PublicTeamRider[]> {
  const teamId = teamIdentifier.trim().toLowerCase();

  if (!isUuid(teamId)) {
    return [];
  }

  const supabase = createSupabaseAdminClient();
  const [activeSeasonResult, contractsResult] = await Promise.all([
    supabase
      .from("seasons")
      .select("id")
      .eq("status", "active")
      .maybeSingle<{ id: string }>(),
    supabase
      .from("rider_contracts")
      .select("rider_id")
      .eq("team_id", teamId)
      .eq("status", "active")
      .returns<Array<{ rider_id: string }>>(),
  ]);

  assertQuery(activeSeasonResult.error, "la saison active");
  assertQuery(contractsResult.error, "l’effectif public de l’équipe");

  const riderIds = [
    ...new Set(
      (contractsResult.data ?? []).map((contract) => contract.rider_id),
    ),
  ];

  if (riderIds.length === 0) {
    return [];
  }

  const [ridersResult, ratingsResult, championshipJerseys] = await Promise.all([
    supabase
      .from("riders")
      .select(
        "id, country_id, first_name, last_name, status, avatar_profile_key, avatar_seed",
      )
      .in("id", riderIds)
      .returns<PublicTeamRiderRow[]>(),
    activeSeasonResult.data
      ? supabase
          .from("rider_season_ratings")
          .select(
            "rider_id, age, mountain, hills, flat, time_trial, cobbles, sprint",
          )
          .eq("season_id", activeSeasonResult.data.id)
          .in("rider_id", riderIds)
          .returns<
            Array<{
              rider_id: string;
              age: number;
              mountain: number;
              hills: number;
              flat: number;
              time_trial: number;
              cobbles: number;
              sprint: number;
            }>
          >()
      : Promise.resolve({
          data: [] as Array<{
            rider_id: string;
            age: number;
            mountain: number;
            hills: number;
            flat: number;
            time_trial: number;
            cobbles: number;
            sprint: number;
          }>,
          error: null,
        }),
    // Keep this inside the streamed roster and share one title batch across
    // all portraits, including the metadata for existing improved jerseys.
    getRiderChampionshipJerseyOverrides(riderIds).catch((error: unknown) => {
      console.error("Unable to load public team championship jerseys:", error);
      return null;
    }),
  ]);

  assertQuery(ridersResult.error, "les coureurs de l’équipe");
  assertQuery(ratingsResult.error, "les statistiques des coureurs de l’équipe");

  const countryIds = [
    ...new Set((ridersResult.data ?? []).map((rider) => rider.country_id)),
  ];
  const { data: countries, error: countriesError } = await supabase
    .from("countries")
    .select("id, name, iso_alpha2")
    .in("id", countryIds)
    .returns<CountryRow[]>();

  assertQuery(countriesError, "les pays des coureurs de l’équipe");

  const countryById = new Map(
    (countries ?? []).map((country) => [country.id, country]),
  );
  const ratingByRiderId = new Map(
    (ratingsResult.data ?? []).map((rating) => [rating.rider_id, rating]),
  );

  return (ridersResult.data ?? [])
    .map((rider) => {
      const country = countryById.get(rider.country_id);

      if (!country) {
        return null;
      }

      const rating = ratingByRiderId.get(rider.id);

      return {
        id: rider.id,
        firstName: rider.first_name,
        lastName: rider.last_name,
        countryName: country.name,
        countryCode: country.iso_alpha2,
        avatarProfileKey: rider.avatar_profile_key,
        avatarSeed: rider.avatar_seed,
        age: rating?.age ?? null,
        championshipJersey: championshipJerseys?.[rider.id] ?? null,
        primaryRatings: rating
          ? {
              mountain: rating.mountain,
              hills: rating.hills,
              flat: rating.flat,
              timeTrial: rating.time_trial,
              cobbles: rating.cobbles,
              sprint: rating.sprint,
            }
          : null,
      } satisfies PublicTeamRider;
    })
    .filter((rider): rider is PublicTeamRider => rider !== null)
    .sort(
      (left, right) =>
        left.lastName.localeCompare(right.lastName, "fr") ||
        left.firstName.localeCompare(right.firstName, "fr"),
    );
}

function toRatings(row: RatingRow): RiderRatings {
  return {
    mountain: row.mountain,
    hills: row.hills,
    recovery: row.recovery,
    endurance: row.endurance,
    resistance: row.resistance,
    breakaway: row.breakaway,
    downhill: row.downhill,
    acceleration: row.acceleration,
    sprint: row.sprint,
    flat: row.flat,
    cobbles: row.cobbles,
    prologue: row.prologue,
    timeTrial: row.time_trial,
  };
}

function getInjuryLabel(diagnosisCode: string) {
  if (diagnosisCode in RIDER_INJURY_DIAGNOSES) {
    return RIDER_INJURY_DIAGNOSES[diagnosisCode as RiderInjuryDiagnosisCode]
      .label;
  }

  return "Blessure en cours";
}

async function getCurrentCondition({
  supabase,
  riderId,
  activeSeason,
}: {
  supabase: ReturnType<typeof createSupabaseAdminClient>;
  riderId: string;
  activeSeason: SeasonRow | null;
}): Promise<PublicRiderProfile["condition"]> {
  if (!activeSeason) {
    return {
      form: 75,
      morale: 60,
      dayNumber: null,
      events: [],
      moraleEvents: [],
    };
  }

  const dayNumber = activeSeason.current_day_number ?? 1;
  const { data: seasonDays, error: seasonDayError } = await supabase
    .from("season_days")
    .select("id, day_number")
    .eq("season_id", activeSeason.id)
    .lte("day_number", dayNumber)
    .order("day_number", { ascending: false })
    .returns<SeasonDayRow[]>();

  assertQuery(seasonDayError, "la journée courante");

  if (!seasonDays || seasonDays.length === 0) {
    return { form: 75, morale: 60, dayNumber, events: [], moraleEvents: [] };
  }

  const [{ data: conditions, error: conditionError }, events, moraleEvents] =
    await Promise.all([
      supabase
        .from("rider_condition_states")
        .select("season_day_id, form, morale")
        .eq("rider_id", riderId)
        .in(
          "season_day_id",
          seasonDays.map((day) => day.id),
        )
        .returns<ConditionRow[]>(),
      getRecentFormEvents({ supabase, riderId }),
      getRecentMoraleEvents({ supabase, riderId }),
    ]);

  assertQuery(conditionError, "la forme du coureur");
  const conditionByDayId = new Map(
    (conditions ?? []).map((condition) => [condition.season_day_id, condition]),
  );
  const condition = seasonDays
    .map((day) => conditionByDayId.get(day.id))
    .find((candidate) => candidate !== undefined);

  return {
    form: Number(condition?.form ?? 75),
    morale: Number(condition?.morale ?? 60),
    dayNumber,
    events,
    moraleEvents,
  };
}

async function getRecentMoraleEvents({
  supabase,
  riderId,
}: {
  supabase: ReturnType<typeof createSupabaseAdminClient>;
  riderId: string;
}): Promise<RiderMoraleEvent[]> {
  const result = await supabase
    .from("rider_morale_events")
    .select(
      "id, source_type, description, applied_delta, morale_before, morale_after, occurred_at",
    )
    .eq("rider_id", riderId)
    .order("occurred_at", { ascending: false })
    .limit(20)
    .returns<MoraleEventRow[]>();
  assertQuery(result.error, "l’historique de moral du coureur");

  return (result.data ?? []).map((event) => ({
    id: event.id,
    label: event.description,
    delta: Number(event.applied_delta),
    moraleBefore: Number(event.morale_before),
    moraleAfter: Number(event.morale_after),
    occurredAt: event.occurred_at,
    sourceType: event.source_type,
  }));
}

async function getRecentFormEvents({
  supabase,
  riderId,
}: {
  supabase: ReturnType<typeof createSupabaseAdminClient>;
  riderId: string;
}): Promise<RiderFormEvent[]> {
  const cutoff = new Date(Date.now() - 48 * 60 * 60 * 1_000).toISOString();
  const [daily, race, training, injury, intervention, nutrition] =
    await Promise.all([
      supabase
        .from("rider_daily_condition_effects")
        .select("effect_type, form_delta, applied_at")
        .eq("rider_id", riderId)
        .gte("applied_at", cutoff)
        .returns<DailyConditionEffectRow[]>(),
      supabase
        .from("stage_rider_condition_effects")
        .select("form_delta, applied_at")
        .eq("rider_id", riderId)
        .gte("applied_at", cutoff)
        .returns<StageConditionEffectRow[]>(),
      supabase
        .from("rider_training_sessions")
        .select("status, form_delta, processed_at")
        .eq("rider_id", riderId)
        .gte("processed_at", cutoff)
        .returns<TrainingConditionEffectRow[]>(),
      supabase
        .from("rider_injury_form_effects")
        .select("form_delta, applied_at")
        .eq("rider_id", riderId)
        .gte("applied_at", cutoff)
        .returns<InjuryConditionEffectRow[]>(),
      supabase
        .from("rider_nutrition_interventions")
        .select("intervention_code, actual_form_gain, applied_at")
        .eq("rider_id", riderId)
        .gte("applied_at", cutoff)
        .returns<NutritionInterventionEffectRow[]>(),
      supabase
        .from("rider_daily_nutrition_effects")
        .select("form_delta, contributions, applied_at")
        .eq("rider_id", riderId)
        .gte("applied_at", cutoff)
        .returns<DailyNutritionEffectRow[]>(),
    ]);

  assertQuery(daily.error, "l’historique quotidien de forme");
  assertQuery(race.error, "l’historique de forme en course");
  assertQuery(training.error, "l’historique de forme à l’entraînement");
  assertQuery(injury.error, "l’historique médical de forme");
  assertQuery(intervention.error, "l’historique des compléments alimentaires");
  assertQuery(nutrition.error, "l’historique des nutritionnistes");

  return [
    ...(daily.data ?? []).flatMap((effect) => {
      const label = getDailyConditionHistoryLabel(effect.effect_type);
      return label
        ? [
            {
              source: "daily" as const,
              label,
              delta: Number(effect.form_delta),
              occurredAt: effect.applied_at,
            },
          ]
        : [];
    }),
    ...(race.data ?? []).map((effect) => ({
      source: "race" as const,
      label: "Coût de l’étape ou de la classique",
      delta: Number(effect.form_delta),
      occurredAt: effect.applied_at,
    })),
    ...(training.data ?? []).map((effect) => ({
      source: "training" as const,
      label:
        effect.status === "skipped_low_form"
          ? "Entraînement remplacé par du repos"
          : "Séance d’entraînement",
      delta: Number(effect.form_delta),
      occurredAt: effect.processed_at,
    })),
    ...(injury.data ?? []).map((effect) => ({
      source: "injury" as const,
      label: "Impact de la blessure",
      delta: Number(effect.form_delta),
      occurredAt: effect.applied_at,
    })),
    ...(intervention.data ?? []).map((effect) => ({
      source: "nutrition" as const,
      label:
        effect.intervention_code === "recovery_snack"
          ? "Collation de récupération"
          : effect.intervention_code === "tailored_plan"
            ? "Plan nutritionnel personnalisé"
            : "Recharge haute performance",
      delta: Number(effect.actual_form_gain),
      occurredAt: effect.applied_at,
    })),
    ...(nutrition.data ?? []).map((effect) => ({
      source: "nutrition" as const,
      label: formatNutritionContributions(effect.contributions),
      delta: Number(effect.form_delta),
      occurredAt: effect.applied_at,
    })),
  ]
    .filter((event) => Number.isFinite(event.delta) && event.delta !== 0)
    .sort(
      (left, right) =>
        new Date(right.occurredAt).getTime() -
        new Date(left.occurredAt).getTime(),
    );
}

function formatNutritionContributions(
  contributions: DailyNutritionEffectRow["contributions"],
) {
  const details = (contributions ?? [])
    .filter((contribution) => contribution.name)
    .map(
      (contribution) =>
        `${contribution.name} +${Number(contribution.gain ?? 0).toLocaleString(
          "fr-FR",
          { maximumFractionDigits: 2 },
        )}`,
    );

  return details.length > 0
    ? `Nutrition quotidienne · ${details.join(" · ")}`
    : "Nutrition quotidienne de l’équipe";
}

async function viewerManagesTeam({
  supabase,
  viewerAuthUserId,
  teamId,
}: {
  supabase: ReturnType<typeof createSupabaseAdminClient>;
  viewerAuthUserId: string;
  teamId: string;
}): Promise<boolean> {
  const normalizedViewerId = viewerAuthUserId.trim();

  if (!normalizedViewerId) {
    return false;
  }

  const { data: director, error: directorError } = await supabase
    .from("sporting_directors")
    .select("id")
    .eq("auth_user_id", normalizedViewerId)
    .eq("status", "active")
    .maybeSingle<SportingDirectorRow>();

  assertQuery(directorError, "le Directeur Sportif connecté");

  if (!director) {
    return false;
  }

  const { data: assignment, error: assignmentError } = await supabase
    .from("team_manager_assignments")
    .select("id")
    .eq("sporting_director_id", director.id)
    .eq("team_id", teamId)
    .eq("role", "general_manager")
    .eq("status", "active")
    .maybeSingle<ManagerAssignmentRow>();

  assertQuery(assignmentError, "l’affectation du Directeur Sportif");

  return Boolean(assignment);
}

function buildNotablePerformancesBySeason({
  rewards,
  teamSeasons,
  editions,
  results,
  secondaryResults,
  performanceRosterIds,
}: {
  rewards: RewardEventRow[];
  teamSeasons: TeamSeasonRow[];
  editions: PerformanceEditionRow[];
  results: PerformanceResultRow[];
  secondaryResults: PerformanceSecondaryRow[];
  performanceRosterIds: Set<string>;
}) {
  const teamSeasonById = new Map(
    teamSeasons.map((teamSeason) => [teamSeason.id, teamSeason]),
  );
  const editionById = new Map(editions.map((edition) => [edition.id, edition]));
  const resultByEditionId = new Map(
    results.map((result) => [result.race_edition_id, result]),
  );
  const performancesBySeasonId = new Map<string, RiderNotablePerformance[]>();
  const rewardsBySeasonAndEdition = new Map<
    string,
    {
      seasonId: string;
      teamId: string | null;
      editionId: string | null;
      rewards: RewardEventRow[];
    }
  >();

  for (const reward of rewards) {
    const teamSeason = reward.team_season_id
      ? teamSeasonById.get(reward.team_season_id)
      : null;
    const editionId = getRaceEditionIdFromRewardReference(
      reward.source_reference,
    );
    const seasonId =
      teamSeason?.season_id ??
      (editionId ? editionById.get(editionId)?.season_id : null);
    if (!seasonId) continue;

    const teamId = teamSeason?.team_id ?? null;
    const key = `${historyTeamKey(
      seasonId,
      teamId,
    )}:${editionId ?? reward.id}`;
    const group = rewardsBySeasonAndEdition.get(key) ?? {
      seasonId,
      teamId,
      editionId,
      rewards: [],
    };
    group.rewards.push(reward);
    rewardsBySeasonAndEdition.set(key, group);
  }

  for (const {
    seasonId,
    teamId,
    editionId,
    rewards: groupedRewards,
  } of rewardsBySeasonAndEdition.values()) {
    const firstReward = groupedRewards[0];
    if (!firstReward) continue;

    const parsedDescription = parseRewardDescription(firstReward.description);
    const edition = editionId ? editionById.get(editionId) : null;
    const result = editionId ? resultByEditionId.get(editionId) : null;
    const hasRaceReward = groupedRewards.some(
      (reward) => reward.source_type === "race_result",
    );
    const stageWinCount = groupedRewards.filter(
      (reward) =>
        getStageRankFromRewardReference(reward.source_reference) === 1,
    ).length;
    if (!hasRaceReward && stageWinCount === 0) continue;

    const secondaryWins = editionId
      ? secondaryResults
          .filter(
            (secondary) =>
              secondary.race_edition_id === editionId &&
              secondary.rank === 1 &&
              ((secondary.race_roster_id !== null &&
                performanceRosterIds.has(secondary.race_roster_id)) ||
                (teamId !== null &&
                  secondary.classification_type === "team" &&
                  secondary.team_season_id === firstReward.team_season_id)),
          )
          .map((secondary) => secondary.classification_type)
      : [];
    const notableFinalRank = hasRaceReward
      ? (result?.final_rank ?? null)
      : null;
    const labels =
      edition || result || secondaryWins.length > 0 || stageWinCount > 0
        ? buildNotablePerformanceLabels({
            finalRank: notableFinalRank,
            nationalChampionshipType: getNationalChampionshipType(
              edition?.race?.competition_type,
            ),
            secondaryWins,
            stageWinCount,
            raceFormat: edition?.race?.race_format ?? null,
          })
        : [parsedDescription.performance];
    const teamKey = historyTeamKey(seasonId, teamId);
    const performances = performancesBySeasonId.get(teamKey) ?? [];

    performances.push({
      raceEditionId: editionId ?? firstReward.id,
      raceName: edition?.display_name ?? parsedDescription.raceName,
      uciPoints: groupedRewards.reduce(
        (total, reward) => total + reward.uci_points,
        0,
      ),
      labels,
      finalRank: notableFinalRank,
    });
    performancesBySeasonId.set(teamKey, performances);
  }

  for (const [seasonId, performances] of performancesBySeasonId) {
    performancesBySeasonId.set(
      seasonId,
      shortlistNotablePerformances(performances),
    );
  }

  return performancesBySeasonId;
}

function getRaceEditionIdFromRewardReference(sourceReference: string) {
  const [, editionId] = sourceReference.split(":");
  return (sourceReference.startsWith("official-race:") ||
    sourceReference.startsWith("official-stage-sporting:")) &&
    editionId &&
    isUuid(editionId)
    ? editionId
    : null;
}

function getStageRankFromRewardReference(sourceReference: string) {
  if (!sourceReference.startsWith("official-stage-sporting:")) return null;

  const rank = Number(sourceReference.match(/:rank:(\d+):v\d+$/)?.[1]);
  return Number.isInteger(rank) && rank > 0 ? rank : null;
}

function historyTeamKey(seasonId: string, teamId: string | null) {
  return `${seasonId}:${teamId ?? "free-agent"}`;
}

function isVictoryReward(
  reward: RewardEventRow,
  resultByEditionId: Map<string, PerformanceResultRow>,
) {
  if (reward.source_type === "stage_result") {
    return getStageRankFromRewardReference(reward.source_reference) === 1;
  }

  const editionId = getRaceEditionIdFromRewardReference(
    reward.source_reference,
  );
  return editionId ? resultByEditionId.get(editionId)?.final_rank === 1 : false;
}

function getNationalChampionshipType(
  competitionType: string | undefined,
): "road" | "time_trial" | null {
  if (competitionType === "national_road") return "road";
  if (competitionType === "national_time_trial") return "time_trial";
  return null;
}

function parseRewardDescription(description: string) {
  const [raceName, ...performanceParts] = description
    .split(/\s+—\s+/)
    .map((part) => part.trim())
    .filter(Boolean);

  return {
    raceName: raceName || "Course",
    performance: performanceParts.join(" — ") || "Performance classée",
  };
}

function findTeamSeason({
  teamSeasons,
  teamId,
  seasonId,
}: {
  teamSeasons: TeamSeasonRow[];
  teamId: string;
  seasonId: string;
}): TeamSeasonRow | null {
  return (
    teamSeasons.find(
      (teamSeason) =>
        teamSeason.team_id === teamId && teamSeason.season_id === seasonId,
    ) ?? null
  );
}

function getSeasonYear(seasons: SeasonRow[], seasonId: string): number {
  return seasons.find((season) => season.id === seasonId)?.game_year ?? 0;
}

function assertQuery(
  error: { message: string } | null,
  resourceName: string,
): asserts error is null {
  if (error) {
    throw new Error(`Impossible de charger ${resourceName} : ${error.message}`);
  }
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}
