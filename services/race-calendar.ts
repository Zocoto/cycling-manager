import "server-only";
import { gameDayIndex, gameSeasonDayBase, gameSeasonDayCount } from "@/lib/game/season-clock";
import { readSprintTrainOrder } from "@/lib/game/sprint-train";
import { parseQuadrennialChampionshipType } from "@/lib/game/quadrennial-games";
import { getActiveQuadrennialChampionshipTitlesByDisciplineForRiders, type ActiveQuadrennialChampionshipTitlesByDiscipline } from "@/services/rider-quadrennial-championship-titles";
import { isPerformancePreparationType, type PerformancePreparationType } from "@/lib/game/performance-preparation";

import { compactDataCache } from "@/lib/performance/compact-data-cache";

import { SPONSORS } from "@/data/sponsors";
import type { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  createNationalTeamRiderJersey,
  createSponsoredRiderJersey,
  type RiderJerseyAppearance,
} from "@/lib/rider-jersey";
import {
  consolidateNationalChampionshipEvents,
  getEffectiveSeasonDay,
  isRaceCategoryCode,
  isRaceDaySlot,
  type RaceCalendarEdition,
  type RaceCalendarStage,
  type RaceCompetitionType,
  type RaceFormat,
  type RaceProfileType,
  type RaceStageStatus,
  type RaceStageType,
  type RegistrationPolicy,
  type SeasonCalendarDay,
  type SeasonCalendarEvent,
  type SeasonRaceCalendar,
} from "@/lib/game/race-calendar";
import { buildDevelopmentRaceDisplaySegments } from "@/lib/game/development-race-profile";
import type { RiderRatings } from "@/lib/game/rider-profile";
import { parseRiderPersonalityKey, type RiderPersonalityKey } from "@/lib/game/rider-personalities";
import { readStageEquipmentItems, readPermanentStageEquipmentPayloads, type StageEquipmentChange } from "@/lib/game/race-stage-equipment";
import {
  parseSquadStatus,
  type SquadStatus,
} from "@/lib/game/squad-status";
import type { FanClubRaceBoost } from "@/lib/game/fan-club-race-boost";
import {
  isSecondaryProfessionalNationsCupHeatSlug,
  PROFESSIONAL_NATIONS_CUP_EVENTS,
} from "@/lib/game/nations-cup-heats";
import {
  isRiderSpecialAbility,
  type RiderSpecialAbility,
} from "@/lib/game/special-abilities";
import type { RaceRole } from "@/lib/game/race-simulation";
import { getInitialTourWear, isTourWearScheduled, type TourWear } from "@/lib/game/tour-wear";
import type {
  RaceAttackOrder,
  RaceBreakawayPolicy,
  RaceChasePolicy,
  RaceCollectivePosture,
  RaceStrategyObjective,
  RaceTeamStrategy,
} from "@/lib/game/race-strategy";
import type {
  RaceTacticalBriefing,
  RaceTacticalDoctrineCode,
} from "@/lib/game/race-tactics";
import type {
  TimeTrialEffortMode,
  TimeTrialRiderPlan,
} from "@/lib/game/time-trial-preparation";
import {
  combineEquipmentEffects,
  normalizeEquipmentEffects,
  scaleEquipmentEffect,
  type EquipmentEffects,
} from "@/lib/game/equipment";
import {
  ensureCompleteRaceSegments,
  removeOneDayRaceMountainPrimes,
  resolveRaceProfileType,
} from "@/lib/game/race-profiles";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { TeamDivisionCode } from "@/lib/game/economy";
import {
  getRiderClimateProfile,
  type RiderClimateProfile,
} from "@/lib/game/race-weather";
import {
  isWeatherCenterSpecializationCode,
  type WeatherCenterSpecialization,
} from "@/lib/game/weather-center-specialization";
import {
  isIndoorTrackSpecializationCode,
  isWelcomeCenterSpecializationCode,
  isWindTunnelSpecializationCode,
  type IndoorTrackSpecialization,
  type WelcomeCenterSpecialization,
  type WindTunnelSpecialization,
} from "@/lib/game/race-infrastructure-specializations";
import { canTeamAccessRaceCategory } from "@/lib/game/regional-races";
import { addFavoriteRaceBonusToRiders } from "@/lib/game/rider-favorite-races";
import {
  resolveRaceViewerTeamId,
} from "@/lib/game/race-viewer-riders";
import { loadViewerRaceRiderIdsByEdition } from "@/services/race-viewer-riders";
import {
  getFederalMedicalNetworkEffects,
  getFederationInfrastructureEffectPercentage,
  isFederalMedicalNetworkSpecializationCode,
  isHomeAdvantageProgramSpecializationCode,
  isNationalTechnicalLaboratorySpecializationCode,
  type FederalMedicalNetworkEffects,
  type NationalTechnicalLaboratorySpecialization,
} from "@/lib/game/federation-infrastructure-effects";
import {
  chunkValues,
  collectChunkedPaginatedRows,
  collectPaginatedRows,
} from "@/lib/supabase/pagination";
import { getCurrentTeamDivisionForAuthUser } from "@/services/team-divisions";
import { getFavoriteRaceRiderIdsByRace } from "@/services/rider-favorite-races";
import { loadNationalFederationJerseyDesigns, loadNationalFederationJerseyDesignsByCountryCode } from "@/services/national-federation-jerseys";
import { loadFederationEquipmentEffectsByCountry } from "@/services/federation-equipment";
import {
  loadRaceStaffEffects,
  type RaceStaffEffects,
  type TeamRaceStaffEffects,
} from "@/services/staff-race-effects";
import {
  getActiveNationalChampionshipTitlesByDisciplineForRiders,
  getActiveWorldChampionshipTitlesByDisciplineForRiders,
  type ActiveWorldChampionshipTitlesByDiscipline,
  type ActiveNationalChampionshipTitlesByDiscipline,
} from "@/services/rider-national-championship-titles";
import {
  getActiveContinentalChampionshipTitlesByDisciplineForRiders,
  parseContinentalChampionshipTitleType,
  type ActiveContinentalChampionshipTitlesByDiscipline,
} from "@/services/rider-continental-championship-titles";
import {
  getFanClubRaceBoostKey,
  loadFanClubRaceBoostDirectory,
} from "@/services/fan-club-race-boost";

type SupabaseServerClient = Awaited<
  ReturnType<typeof createSupabaseServerClient>
>;
type SupabaseAdminClient = ReturnType<typeof createSupabaseAdminClient>;

type FederationInfrastructureLevelRow = {
  country_id: string;
  infrastructure_code:
    | "national_technical_laboratory"
    | "home_advantage_program";
  level: number;
};

type TeamRaceInfrastructureRow = {
  team_id: string;
  infrastructure_code: string;
  level: number;
};

type TeamRaceInfrastructureSpecializationRow = {
  team_id: string;
  infrastructure_code: string;
  active_specialization_code: string | null;
};

type TeamSeasonCountryRow = {
  team_id: string;
  registration_country_id: string;
};

type FederationMedicalNetworkInfrastructureRow = {
  country_id: string;
  level: number;
};

type FederationMedicalNetworkSpecializationRow = {
  country_id: string;
  active_specialization_code: string | null;
};

type FederationTechnicalLaboratoryInfrastructureRow = {
  country_id: string;
  level: number;
};

type FederationTechnicalLaboratorySpecializationRow = {
  country_id: string;
  active_specialization_code: string | null;
};

type FederationRaceSpecializationRow = {
  country_id: string;
  infrastructure_code:
    | "national_technical_laboratory"
    | "home_advantage_program";
  active_specialization_code: string | null;
};

type SeasonRow = {
  id: string;
  game_year: number;
  name: string;
  starts_on: string;
  ends_on: string;
  current_day_number: number | null;
};

type SeasonDayRow = {
  id: string;
  day_number: number;
  calendar_date: string;
  label: string | null;
};

type SeasonEventRow = {
  id: string;
  season_day_id: string;
  event_type: SeasonCalendarEvent["eventType"];
  title: string;
  description: string | null;
  href: string | null;
};

type RaceEditionRow = {
  id: string;
  race_id: string;
  host_country_id: string | null;
  is_neutral_host: boolean;
  race_category_id: string;
  display_name: string;
  status: string;
  registration_closes_at: string | null;
  wildcard_closes_at: string | null;
  withdrawal_closes_at: string | null;
  detection_teams_finalized_at?: string | null;
  minimum_reputation: number | null;
  registration_policy: RegistrationPolicy;
  field_limit: number | null;
};

type RaceRow = {
  id: string;
  country_id: string;
  name: string;
  short_name: string | null;
  race_format: RaceFormat;
  slug: string;
  competition_type: RaceCompetitionType;
  is_grand_tour: boolean;
  is_monument: boolean;
};

type RaceCategoryRow = {
  id: string;
  code: string;
  name: string;
  prestige_rank: number;
  minimum_roster_size: number | null;
  maximum_roster_size: number | null;
};

type SponsorObjectiveRaceRow = {
  race_edition_id: string;
  sponsor_role?: "principal" | "secondary";
};

type StageRow = {
  id: string;
  race_edition_id: string;
  season_day_id: string;
  stage_number: number;
  name: string;
  stage_type: RaceStageType;
  status: RaceStageStatus;
  profile_type: RaceProfileType;
  profile_variant?: RaceCalendarStage["profileVariant"];
  distance_km: number | string;
  departure_at: string | null;
  day_slot: string;
};

type JuniorChampionshipEditionRow = {
  id: string;
  slug: string;
  name: string;
  short_name: string;
  location_name: string;
  country_code: string;
  is_neutral_host: boolean;
  start_day_number: number;
  end_day_number: number;
  profile_type: RaceProfileType;
  race_format: RaceFormat;
  competition_type:
    | "continental_road"
    | "continental_time_trial"
    | "world_road"
    | "world_time_trial"
    | "nations_cup_junior";
  selection_minimum: number;
  selection_maximum: number;
  status: "planned" | "completed" | "cancelled";
};

type JuniorChampionshipStageRow = {
  id: string;
  race_edition_id: string;
  stage_number: number;
  day_number: number;
  name: string;
  stage_type: "road" | "individual_time_trial";
  profile_type: RaceProfileType;
  distance_km: number | string;
};

type JuniorFederationRegistrationRow = {
  id: string;
  race_edition_id: string;
  status: "registered" | "withdrawn" | "completed";
};

type JuniorFederationRegistrationRiderRow = {
  registration_id: string;
};

type StageSegmentRow = {
  id: string;
  stage_id: string;
  segment_number: number;
  distance_km: number | string;
  terrain_type: "flat" | "climb" | "descent";
  surface_type: "asphalt" | "cobbles";
  average_gradient_pct: number | string;
  stage_segment_primes: StageSegmentPrimeRow[];
};

type StageSegmentPrimeRow = {
  prime_type: "mountain" | "intermediate_sprint";
  mountain_category: "HC" | "1" | "2" | "3" | "4" | null;
  points_scale: number[];
};

type StageReconnaissanceRow = {
  id: string;
  target_stage_id: string;
  bonus_points: number | string;
};

type StageReconnaissanceRiderRow = {
  reconnaissance_id: string;
  rider_id: string;
};

type StageRoleOverrideRow = {
  stage_id: string;
  rider_id: string;
  race_role: RaceRole;
};

type StageStrategyRow = {
  sprint_train_order?: unknown;
  stage_id: string;
  team_id: string;
  objective: RaceStrategyObjective;
  collective_posture: RaceCollectivePosture;
  breakaway_policy: RaceBreakawayPolicy;
  chase_policy: RaceChasePolicy;
  lieutenant_rider_id: string | null;
  danger_pacer_rider_id: string | null;
  protector_rider_id: string | null;
  breakaway_rider_id: string | null;
  attack_orders: RaceAttackOrder[];
};

type StageTacticalBriefingRow = {
  stage_id: string;
  team_id: string;
  primary_doctrine: RaceTacticalDoctrineCode;
  primary_rider_ids: string[] | null;
  backup_doctrine: RaceTacticalDoctrineCode | null;
  backup_rider_ids: string[] | null;
  center_level_snapshot: number;
};

type TimeTrialPlanRow = {
  stage_id: string;
  rider_id: string;
  effort_mode: TimeTrialEffortMode;
  relay_share_pct: number | string | null;
  updated_at: string;
};

type CountryRow = {
  id: string;
  name: string;
  iso_alpha2: string;
  continent_code: string | null;
};

type RegionalRaceContextRow = {
  team_country_code: string | null;
  team_continent_code: string | null;
  is_amateur: boolean;
};

type VisibleCalendarEditionRow = {
  race_edition_id: string;
};

export type CurrentTeamRaceAccessContext = {
  teamCountryCode: string | null;
  teamContinentCode: string | null;
  isAmateur: boolean;
};

type SportingDirectorReputationRow = {
  reputation_points: number;
};

type RaceRegistrationRow = {
  registration_id: string;
  registration_status: "pending" | "accepted" | "rejected" | "withdrawn";
  registration_registered_at: string | null;
  roster_count: number;
  withdrawal_closes_at: string | null;
};

type CalendarRegistrationRow = {
  race_edition_id: string;
  registration_status: CurrentRaceRegistration["status"];
  roster_count: number;
};

type CalendarEngagedRiderRow = {
  race_edition_id: string;
  rider_id: string;
  rider_first_name: string;
  rider_last_name: string;
  team_id: string;
  team_name: string;
  team_primary_color: string;
  team_secondary_color: string;
  age: number;
  form: number;
  race_role: RaceCalendarEdition["engagedRiders"][number]["role"];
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
  equipment_effects: unknown;
};

type RiderMoraleConditionRow = {
  rider_id: string;
  season_day_id: string;
  morale: number | string;
  form?: number | string | null;
  updated_at?: string | null;
};

type RiderPerformancePreparationRow = {
  rider_id: string;
  preparation_type: PerformancePreparationType;
  bonus_start_game_day: number;
  bonus_end_game_day: number;
  rating_bonus: number;
};

type CalendarStageEquipmentEffectsRow = {
  race_edition_id: string;
  stage_id: string;
  rider_id: string;
  team_id: string;
  equipment_effects: unknown;
};

type CalendarEngagedCountRow = {
  race_edition_id: string;
  engaged_rider_count: number;
};

type CurrentTeamInternationalCalendarCountRow = CalendarEngagedCountRow & {
  rider_category: "professional" | "junior";
};

type ActiveTeamSponsorContractRow = {
  team_id: string;
  sponsor_id: string;
  selected_jersey_id: string | null;
  created_at: string;
};

type SponsorRegistryRow = {
  id: string;
  catalog_key: string;
};

export type RaceTeamSponsorVisual = {
  primaryColor: string;
  secondaryColor: string;
  jersey: RiderJerseyAppearance;
};

type ActiveSeasonCalendarLoadOptions = {
  raceSlug?: string;
  raceEditionIds?: readonly string[];
  includeCancelledEditions?: boolean;
  includeEngagedCounts?: boolean;
  includeEngagedRiders?: boolean;
  includeCurrentRaceForm?: boolean;
  includeDetectionFinalization?: boolean;
  /** Resolved late so the header and calendar can keep loading in parallel. */
  viewerTeamId?: string | null | Promise<string | null>;
  includeIneligibleRegionalRaces?: boolean;
  includeSecondarySponsorObjectives?: boolean;
  includeJuniorChampionships?: boolean;
  /**
   * Les manches secondaires de Nations Cup sont chargées par les crons et
   * leurs pages ciblées. La grille générale conserve une seule tuile par
   * discipline afin de ne pas afficher quarante courses le même jour.
   */
  includeNationsCupHeats?: boolean;
  /**
   * Les profils détaillés ne sont pas affichés dans la grille du calendrier.
   * Les pages de course et le simulateur les conservent par défaut.
   */
  includeStageSegments?: boolean;
  /**
   * Les bonus de simulation sont inutiles lorsqu'un scénario officiel est
   * déjà verrouillé et que le service ne fait que l'homologuer. Les ignorer
   * dans ce cas empêche une fonctionnalité périphérique (staff, supporters,
   * infrastructures) de bloquer la publication d'un classement existant.
   */
  includeSimulationEnhancements?: boolean;
};

export async function getCurrentTeamRaceAccessContext(
  supabase: SupabaseServerClient,
): Promise<CurrentTeamRaceAccessContext | null> {
  const { data, error } = await supabase.rpc(
    "get_current_team_race_access_context",
  );

  if (error) {
    throw new Error(
      `Impossible de vérifier l’éligibilité aux courses réservées : ${error.message}`,
    );
  }

  const row = ((data as RegionalRaceContextRow[] | null) ?? [])[0] ?? null;
  return row
    ? {
        teamCountryCode: row.team_country_code,
        teamContinentCode: row.team_continent_code,
        isAmateur: row.is_amateur,
      }
    : null;
}

async function getCurrentTeamVisibleCalendarEditionIds(
  supabase: SupabaseServerClient,
  seasonId: string,
) {
  const { data, error } = await supabase.rpc(
    "get_current_team_visible_calendar_edition_ids",
    { p_season_id: seasonId },
  );

  if (error) {
    throw new Error(
      `Impossible de charger les courses visibles du calendrier : ${error.message}`,
    );
  }

  return ((data as VisibleCalendarEditionRow[] | null) ?? []).map(
    (row) => row.race_edition_id,
  );
}

export async function getDueRaceJobEditionIds(
  supabase: SupabaseServerClient,
  clock: Date,
  mode: "simulation" | "settlement",
) {
  const { data, error } = await supabase.rpc(
    "get_due_race_job_edition_ids",
    { p_clock: clock.toISOString(), p_mode: mode },
  );

  if (error) {
    throw new Error(
      `Impossible de préparer la file des courses à traiter : ${error.message}`,
    );
  }

  return ((data as VisibleCalendarEditionRow[] | null) ?? []).map(
    (row) => row.race_edition_id,
  );
}

type RiderCountryRow = {
  id: string;
  country_id: string;
  avatar_profile_key: string;
  avatar_seed: number | string;
  career_race_days: number;
  height_cm: number | string | null;
  weight_kg: number | string | null;
  baseline_weight_kg: number | string | null;
  physiology_version: number | null;
  personality_key?: string | null;
};

type RiderSpecialAbilityRow = {
  rider_id: string;
  ability_code: string;
};

type RaceCalendarRiderContextRow = RiderCountryRow & {
  special_ability_codes: unknown;
  performance_preparations: unknown;
  championship_titles: unknown;
};

type RaceCalendarChampionshipTitleRow = {
  rider_id: string;
  championship_type: string;
  country_code: string | null;
  country_name: string | null;
};

export type CurrentRaceRegistration = {
  id: string;
  status: RaceRegistrationRow["registration_status"];
  registeredAt: string | null;
  rosterCount: number;
  withdrawalClosesAt: string | null;
};

export type CurrentRaceUserContext = {
  reputationPoints: number;
  divisionCode: TeamDivisionCode;
  registration: CurrentRaceRegistration | null;
};

export type RacePastWinner = {
  gameYear: number;
  seasonName: string;
  finalRank: number;
  riderId: string;
  riderName: string;
  teamName: string;
};

export type RaceHistoricalRecordType = "overall" | "stage";

export type RaceHistoricalRecord = {
  type: RaceHistoricalRecordType;
  rank: number;
  riderId: string;
  riderName: string;
  victoryCount: number;
  gameYears: number[];
  latestGameYear: number;
  latestTeamName: string;
};

type RacePastWinnerRow = {
  game_year: number;
  season_name: string;
  final_rank: number;
  rider_id: string;
  rider_first_name: string;
  rider_last_name: string;
  team_name: string;
};

type RaceHistoricalRecordRow = {
  record_type: string;
  leaderboard_rank: number;
  rider_id: string;
  rider_first_name: string;
  rider_last_name: string;
  victory_count: number;
  game_years: number[] | null;
  latest_game_year: number;
  latest_team_name: string;
};

export type RaceRosterOption = {
  riderId: string;
  firstName: string;
  lastName: string;
  countryName: string;
  countryCode: string;
  avatarProfileKey: string;
  avatarSeed: number | string;
  age: number;
  mountain: number;
  hills: number;
  flat: number;
  timeTrial: number;
  cobbles: number;
  sprint: number;
  breakaway: number;
  form: number;
  morale: number;
  seasonRaceDays?: number;
  projectedSeasonRaceDays?: number;
  hasEtapovore?: boolean;
  personalityKey?: RiderPersonalityKey | null;
  squadStatus: SquadStatus | null;
  protectedLeaderId: string | null;
  climateProfile: RiderClimateProfile;
  isSelected: boolean;
  currentRole: RaceRole;
  isAvailable: boolean;
  unavailability: {
    type: "injury" | "form_camp" | "reconnaissance" | "race";
    label: string;
    until: string | null;
  } | null;
  conflict: {
    raceSlug: string;
    raceName: string;
    startDay: number;
    endDay: number;
  } | null;
};

export type RaceStageRolePlanRider = {
  riderId: string;
  generalRole: RaceRole;
  stageRoles: Record<string, RaceRole>;
};

export type RacePreparationRider = RaceStageRolePlanRider & {
  firstName: string;
  lastName: string;
  personalityKey?: RiderPersonalityKey | null;
  ratings: RiderRatings;
  timeTrialPlans: Record<string, TimeTrialRiderPlan>;
  tourWear?: TourWear;
};

export type RaceStagePreparationPlan = RaceTeamStrategy & {
  updatedAt: string | null;
  timeTrialUpdatedAt: string | null;
};

export type RacePreparationEditionPlan = {
  editionId: string;
  registrationId: string;
  teamId: string;
  riders: RacePreparationRider[];
  stages: Record<string, RaceStagePreparationPlan>;
};

type RaceStageRolePlanRow = {
  rider_id: string;
  stage_id: string;
  general_role: RaceRole;
  stage_role: RaceRole | null;
};

type RacePreparationRow = {
  sprint_train_order?: unknown;
  race_edition_id: string;
  race_registration_id: string;
  team_id: string;
  stage_id: string;
  rider_id: string;
  rider_first_name: string;
  rider_last_name: string;
  personality_key?: string | null;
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
  general_role: RaceRole;
  stage_role: RaceRole | null;
  time_trial_effort: TimeTrialEffortMode | null;
  relay_share_pct: number | string | null;
  time_trial_updated_at: string | null;
  objective: RaceStrategyObjective;
  collective_posture: RaceCollectivePosture;
  breakaway_policy: RaceBreakawayPolicy;
  chase_policy: RaceChasePolicy;
  lieutenant_rider_id: string | null;
  danger_pacer_rider_id: string | null;
  protector_rider_id: string | null;
  breakaway_rider_id: string | null;
  attack_orders: RaceAttackOrder[];
  strategy_updated_at: string | null;
};

type RaceRosterOptionRow = {
  rider_id: string;
  first_name: string;
  last_name: string;
  country_name: string;
  country_iso_alpha2: string;
  avatar_profile_key: string;
  avatar_seed: number | string;
  age: number;
  mountain: number;
  hills: number;
  flat: number;
  time_trial: number;
  cobbles: number;
  sprint: number;
  breakaway: number;
  current_form: number | string;
  is_selected: boolean;
  current_race_role: RaceRole;
  is_available: boolean;
  unavailability_type:
    "injury" | "form_camp" | "reconnaissance" | "race" | null;
  unavailability_label: string | null;
  unavailable_until: string | null;
  conflicting_race_slug: string | null;
  conflicting_race_name: string | null;
  conflicting_start_day: number | null;
  conflicting_end_day: number | null;
  squad_status: string | null;
  squad_protected_leader_id: string | null;
};

export type RaceEngagedRider = {
  teamId: string;
  teamName: string;
  teamShortName: string | null;
  teamCountryCode: string;
  riderId: string;
  riderName: string;
  countryCode: string;
};

type RaceEngagedRiderRow = {
  team_id: string;
  team_name: string;
  team_short_name: string | null;
  team_country_iso_alpha2: string;
  rider_id: string;
  rider_first_name: string;
  rider_last_name: string;
  country_iso_alpha2: string;
};

/** Load only the official editions represented by the authorized preparation RPC. */
export async function getRacePreparationCalendar(
  supabase: SupabaseServerClient,
  now: Date,
  preparations: readonly RacePreparationEditionPlan[],
): Promise<SeasonRaceCalendar | null> {
  const raceEditionIds = unique(preparations.map((plan) => plan.editionId));
  if (!raceEditionIds.length) return null;
  return getActiveSeasonRaceCalendar(supabase, now, {
    raceEditionIds,
    includeEngagedRiders: false,
    includeEngagedCounts: false,
    // Authorized national plans can include heats hidden by the calendar grid.
    includeNationsCupHeats: true,
    // Keep complete segment profiles for attack orders and equipment choices.
    includeSimulationEnhancements: false,
  });
}

/** Load the settled wear for this squad and the displayed tour only. */
export async function getRacePreparationWithTourWear(
  supabase: SupabaseServerClient,
  edition: RaceCalendarEdition,
  plan: RacePreparationEditionPlan,
  now: Date,
): Promise<RacePreparationEditionPlan> {
  if (edition.id !== plan.editionId || !isTourWearScheduled(edition) || !plan.riders.length) {
    return plan;
  }

  const firstStage = edition.stages.find((stage) => stage.stageNumber === 1);
  if (!firstStage || firstStage.status === "cancelled") return plan;
  const lastCompletedStage = edition.stages.reduce<RaceCalendarStage | undefined>(
    (latest, stage) => stage.status === "completed" &&
      (!latest || stage.stageNumber > latest.stageNumber) ? stage : latest,
    undefined,
  );
  const wearByRiderId = new Map<string, TourWear>();

  if (lastCompletedStage) {
    const { data, error } = await createSupabaseAdminClient()
      .from("stage_results")
      .select("tour_wear, tour_wear_limit, roster:race_rosters!inner(rider_id, race_registration_id)")
      .eq("stage_id", lastCompletedStage.id)
      .eq("roster.race_registration_id", plan.registrationId)
      .not("tour_wear", "is", null)
      .returns<{ tour_wear: number; tour_wear_limit: TourWear["limit"]; roster: { rider_id: string } }[]>();
    if (error) throw new Error(error.message);
    for (const result of data ?? []) {
      wearByRiderId.set(result.roster.rider_id, {
        value: result.tour_wear,
        limit: result.tour_wear_limit,
      });
    }
  } else if (firstStage.departureAt && Date.parse(firstStage.departureAt) > now.getTime()) {
    const { data, error } = await supabase.from("rider_special_abilities")
      .select("rider_id")
      .in("rider_id", plan.riders.map((rider) => rider.riderId))
      .eq("ability_code", "tour_resilience")
      .returns<{ rider_id: string }[]>();
    if (error) throw new Error(error.message);
    const resilientRiderIds = new Set((data ?? []).map((rider) => rider.rider_id));
    for (const rider of plan.riders) {
      wearByRiderId.set(rider.riderId, getInitialTourWear({
        specialAbility: resilientRiderIds.has(rider.riderId) ? "tour_resilience" : null,
      }));
    }
  }

  if (!wearByRiderId.size) return plan;
  return {
    ...plan,
    riders: plan.riders.map((rider) => ({ ...rider, tourWear: wearByRiderId.get(rider.riderId) })),
  };
}

export async function getActiveSeasonRaceCalendar(
  supabase: SupabaseServerClient,
  now = new Date(),
  options: ActiveSeasonCalendarLoadOptions = {},
): Promise<SeasonRaceCalendar | null> {
  const viewerTeamIdPromise = resolveRaceViewerTeamId(options.viewerTeamId);
  if (options.raceSlug && options.raceEditionIds !== undefined) {
    throw new Error(
      "Le calendrier ne peut pas être ciblé à la fois par course et par édition.",
    );
  }

  let scopedRaceEditionIds =
    options.raceEditionIds === undefined
      ? null
      : unique(options.raceEditionIds.filter(Boolean));

  const seasonResult = await supabase
    .from("seasons")
    .select(
      `
          id,
          game_year,
          name,
          starts_on,
          ends_on,
          current_day_number
        `,
    )
    .eq("status", "active")
    .maybeSingle<SeasonRow>();

  const { data: season, error: seasonError } = seasonResult;

  if (seasonError) {
    throw new Error(
      `Impossible de charger la saison active : ${seasonError.message}`,
    );
  }

  if (!season) {
    return null;
  }

  if (
    scopedRaceEditionIds === null &&
    !options.raceSlug &&
    !options.includeIneligibleRegionalRaces
  ) {
    scopedRaceEditionIds = await getCurrentTeamVisibleCalendarEditionIds(
      supabase,
      season.id,
    );
  }

  const scopedRaceResult = options.raceSlug
    ? await supabase
        .from("races")
        .select("id")
        .eq("slug", options.raceSlug)
        .maybeSingle<{ id: string }>()
    : null;

  if (scopedRaceResult?.error) {
    throw new Error(
      `Impossible de charger la course demandée : ${scopedRaceResult.error.message}`,
    );
  }

  if (options.raceSlug && !scopedRaceResult?.data) {
    return null;
  }

  const includeEngagedRiders = options.includeEngagedRiders !== false;
  const includeEngagedCounts =
    !includeEngagedRiders && options.includeEngagedCounts !== false;
  const includeSimulationEnhancements =
    options.includeSimulationEnhancements !== false;
  const includeStageSegments = options.includeStageSegments !== false;

  const fetchEditionsPage = async (
    from: number,
    to: number,
    editionIdChunk: string[] | null = scopedRaceEditionIds,
  ) => {
    let editionsQuery = supabase
      .from("race_editions")
      .select(
        `
          id,
          race_id,
          host_country_id,
          is_neutral_host,
          race_category_id,
          display_name,
          status,
          registration_closes_at,
          withdrawal_closes_at,
          wildcard_closes_at,
          minimum_reputation,
          registration_policy,
          field_limit${options.includeDetectionFinalization ? ", detection_teams_finalized_at" : ""}
        `,
      )
      .eq("season_id", season.id);

    if (!options.includeCancelledEditions) {
      editionsQuery = editionsQuery.neq("status", "cancelled");
    }

    if (scopedRaceResult?.data) {
      editionsQuery = editionsQuery.eq("race_id", scopedRaceResult.data.id);
    }

    if (editionIdChunk) {
      editionsQuery = editionsQuery.in("id", editionIdChunk);
    }

    const result = await editionsQuery
      .order("id", { ascending: true })
      .range(from, to)
      .returns<RaceEditionRow[]>();
    return { data: result.data, error: result.error };
  };

  const [
    daysResult,
    editionsResult,
    registrationsResult,
    sponsorObjectivesResult,
    regionalRaceContextResult,
    earlyEngagedCountsResult,
    earlyCurrentTeamInternationalCountsResult,
  ] = await Promise.all([
    supabase
      .from("season_days")
      .select("id, day_number, calendar_date, label")
      .eq("season_id", season.id)
      .order("day_number", {
        ascending: true,
      })
      .returns<SeasonDayRow[]>(),

    scopedRaceEditionIds
      ? collectChunkedPaginatedRows<
          RaceEditionRow,
          { message: string },
          string
        >({
          values: scopedRaceEditionIds,
          chunkSize: URL_SAFE_UUID_FILTER_CHUNK_SIZE,
          fetchPage: (editionIdChunk, from, to) =>
            fetchEditionsPage(from, to, editionIdChunk),
        })
      : collectPaginatedRows<RaceEditionRow, { message: string }>({
          fetchPage: (from, to) => fetchEditionsPage(from, to, null),
        }),

    supabase.rpc("get_current_team_calendar_registrations"),
    options.includeSecondarySponsorObjectives
      ? supabase.rpc("get_current_team_calendar_sponsor_objective_races")
      : supabase.rpc("get_current_team_sponsor_objective_races"),
    options.includeIneligibleRegionalRaces
      ? Promise.resolve({ data: null, error: null })
      : supabase.rpc("get_current_team_race_access_context"),
    includeEngagedCounts
      ? collectPaginatedRows<CalendarEngagedCountRow, { message: string }>({
          fetchPage: async (from, to) => {
            const result = await supabase
              .rpc("get_active_calendar_engaged_counts")
              .range(from, to);
            return {
              data: result.data as CalendarEngagedCountRow[] | null,
              error: result.error,
            };
          },
        })
      : Promise.resolve(null),
    includeEngagedCounts
      ? supabase.rpc("get_current_team_international_calendar_counts")
      : Promise.resolve(null),
  ]);

  if (daysResult.error) {
    throw new Error(
      `Impossible de charger les journées de saison : ${daysResult.error.message}`,
    );
  }

  if (editionsResult.error) {
    throw new Error(
      `Impossible de charger les éditions de course : ${editionsResult.error.message}`,
    );
  }

  if (registrationsResult.error) {
    throw new Error(
      `Impossible de charger les inscriptions du calendrier : ${registrationsResult.error.message}`,
    );
  }
  if (sponsorObjectivesResult.error) {
    throw new Error(
      `Impossible de charger les objectifs sponsor : ${sponsorObjectivesResult.error.message}`,
    );
  }
  if (regionalRaceContextResult.error) {
    throw new Error(
      `Impossible de vérifier l’éligibilité aux courses réservées : ${regionalRaceContextResult.error.message}`,
    );
  }

  const editionRows = editionsResult.data ?? [];
  const editionIds = editionRows.map((edition) => edition.id);
  const raceIds = unique(editionRows.map((edition) => edition.race_id));
  const sponsorObjectiveEditionIds = new Set<string>();
  const secondarySponsorObjectiveEditionIds = new Set<string>();
  const sponsorObjectives = (sponsorObjectivesResult.data as SponsorObjectiveRaceRow[] | null) ?? [];
  for (const objective of sponsorObjectives) {
    if (objective.sponsor_role === "secondary") {
      secondarySponsorObjectiveEditionIds.add(objective.race_edition_id);
    } else {
      sponsorObjectiveEditionIds.add(objective.race_edition_id);
    }
  }
  const regionalRaceContext = options.includeIneligibleRegionalRaces
    ? null
    : (((regionalRaceContextResult.data as RegionalRaceContextRow[] | null) ??
        [])[0] ?? null);
  // Les RPC sont plafonnées à 1 000 lignes par PostgREST : on pagine pour ne
  // jamais tronquer les startlists (source des simulations officielles).
  const engagedRidersResult = includeEngagedRiders && editionIds.length > 0
    ? await loadCalendarEngagedRiders(supabase, editionIds, {
        isScoped:
          Boolean(scopedRaceResult?.data) || scopedRaceEditionIds !== null,
      })
    : null;
  const stageEquipmentEffectsResult =
    includeEngagedRiders && editionIds.length > 0
      ? await collectPaginatedRows<
          CalendarStageEquipmentEffectsRow,
          { message: string }
        >({
          fetchPage: async (from, to) => {
            const result = await supabase
              .rpc("get_active_calendar_stage_equipment_effects", {
                p_race_edition_ids: editionIds,
              })
              .range(from, to);
            return {
              data: result.data as CalendarStageEquipmentEffectsRow[] | null,
              error: result.error,
            };
          },
        })
      : null;
  const engagedCountsResult = earlyEngagedCountsResult;

  if (engagedRidersResult?.error) {
    throw new Error(
      `Impossible de charger les coureurs engagés : ${engagedRidersResult.error.message}`,
    );
  }

  if (stageEquipmentEffectsResult?.error) {
    throw new Error(
      `Impossible de charger les montages par étape : ${stageEquipmentEffectsResult.error.message}`,
    );
  }

  if (engagedCountsResult?.error) {
    throw new Error(
      `Impossible de charger le nombre de coureurs engagés : ${engagedCountsResult.error.message}`,
    );
  }
  if (earlyCurrentTeamInternationalCountsResult?.error) {
    throw new Error(
      `Impossible de charger les engagements internationaux de l’équipe : ${earlyCurrentTeamInternationalCountsResult.error.message}`,
    );
  }

  const engagedRiderRows =
    (engagedRidersResult?.data as CalendarEngagedRiderRow[] | null) ?? [];
  const stageEquipmentEffectRows =
    (stageEquipmentEffectsResult?.data as
      CalendarStageEquipmentEffectsRow[] | null) ?? [];
  const engagedCountByEditionId = new Map(
    ((engagedCountsResult?.data as CalendarEngagedCountRow[] | null) ?? []).map(
      (row) => [row.race_edition_id, row.engaged_rider_count],
    ),
  );
  const currentTeamInternationalCountRows =
    (earlyCurrentTeamInternationalCountsResult?.data as
      | CurrentTeamInternationalCalendarCountRow[]
      | null) ?? [];
  const currentTeamProfessionalCountByEditionId = new Map(
    currentTeamInternationalCountRows
      .filter((row) => row.rider_category === "professional")
      .map((row) => [row.race_edition_id, row.engaged_rider_count]),
  );
  const currentTeamJuniorCountByEditionId = new Map(
    currentTeamInternationalCountRows
      .filter((row) => row.rider_category === "junior")
      .map((row) => [row.race_edition_id, row.engaged_rider_count]),
  );
  const engagedRiderIds = unique(
    engagedRiderRows.map((rider) => rider.rider_id),
  );
  const engagedTeamIds = unique(engagedRiderRows.map((rider) => rider.team_id));
  const raceDataAdmin = createSupabaseAdminClient();
  const raceStaffEffectsPromise = includeSimulationEnhancements
    ? loadRaceStaffEffects(raceDataAdmin, {
        seasonId: season.id,
        teamIds: engagedTeamIds,
        riderIds: engagedRiderIds,
      })
    : Promise.resolve<RaceStaffEffects>({
        byTeamId: new Map(),
        injuryPreventionByRiderId: new Map(),
      });
  const teamSponsorVisualsPromise = includeSimulationEnhancements
    ? loadActiveRaceTeamSponsorVisuals(raceDataAdmin, engagedTeamIds)
    : Promise.resolve(new Map<string, RaceTeamSponsorVisual>());
  const localRaceCountriesPromise = includeSimulationEnhancements
    ? loadWelcomeCenterLocalRaceCountries(
        raceDataAdmin,
        engagedTeamIds,
        engagedRiderIds,
      )
    : Promise.resolve<WelcomeCenterLocalRaceContext>({
        eligibleTeamIds: new Set(),
        adjacentRaceCountryCodesByRiderId: new Map(),
      });
  const raceInfrastructureSpecializationsPromise =
    includeSimulationEnhancements
      ? loadRaceInfrastructureSpecializations(
          raceDataAdmin,
          season.id,
          season.game_year,
          engagedTeamIds,
        )
      : Promise.resolve<RaceInfrastructureSpecializations>({
          weatherCenter: new Map(),
          indoorTrack: new Map(),
          windTunnel: new Map(),
          welcomeCenter: new Map(),
          federalMedicalNetwork: new Map(),
          federalTechnicalLaboratory: new Map(),
        });
  const teamRegistrationCountryCodesPromise = includeSimulationEnhancements
    ? loadTeamRegistrationCountryCodes(
        raceDataAdmin,
        season.id,
        engagedTeamIds,
      )
    : Promise.resolve(new Map<string, string>());
  const fanClubRaceBoostsPromise = includeSimulationEnhancements
    ? loadFanClubRaceBoostDirectory(raceDataAdmin, {
        raceEditionIds: editionIds,
        teamIds: engagedTeamIds,
      })
    : Promise.resolve(new Map<string, FanClubRaceBoost>());
  const favoriteRaceRiderIdsPromise =
    includeSimulationEnhancements && engagedRiderIds.length > 0
      ? getFavoriteRaceRiderIdsByRace({
          admin: raceDataAdmin,
          seasonId: season.id,
          raceIds,
        }).catch((error: unknown) => {
          console.error("Bonus de course préférée indisponible :", error);
          return new Map<string, Set<string>>();
        })
      : Promise.resolve(new Map<string, Set<string>>());
  const riderContext = await loadRaceCalendarRiderContext({
    supabase,
    admin: raceDataAdmin,
    riderIds: engagedRiderIds,
    gameYear: season.game_year,
  });
  const {
    continentalChampionshipTitlesByRiderId,
    nationalChampionshipTitlesByRiderId,
    performancePreparationRows,
    riderCountryRows,
    specialAbilitiesByRiderId,
    worldChampionshipTitlesByRiderId,
    quadrennialChampionshipTitlesByRiderId,
  } = riderContext;
  const [
    raceStaffEffects,
    teamSponsorVisuals,
    welcomeCenterLocalRaceContext,
    raceInfrastructureSpecializations,
    teamRegistrationCountryCodes,
    fanClubRaceBoosts,
    favoriteRaceRiderIdsByRace,
  ] = await Promise.all([
    raceStaffEffectsPromise,
    teamSponsorVisualsPromise,
    localRaceCountriesPromise,
    raceInfrastructureSpecializationsPromise,
    teamRegistrationCountryCodesPromise,
    fanClubRaceBoostsPromise,
    favoriteRaceRiderIdsPromise,
  ]);

  const dayRows = daysResult.data ?? [];
  const dayIds = dayRows.map((day) => day.id);
  const categoryIds = unique(
    editionRows.map((edition) => edition.race_category_id),
  );

  const [eventsResult, racesResult, categoriesResult, stagesResult] =
    await Promise.all([
      dayIds.length > 0
        ? supabase
            .from("season_events")
            .select(
              `
                id,
                season_day_id,
                event_type,
                title,
                description,
                href
              `,
            )
            .in("season_day_id", dayIds)
            .returns<SeasonEventRow[]>()
        : Promise.resolve(emptyResult<SeasonEventRow>()),

      raceIds.length > 0
        ? collectChunkedPaginatedRows<RaceRow, { message: string }, string>({
            values: raceIds,
            fetchPage: async (chunk, from, to) => {
              const result = await supabase
                .from("races")
                .select(
                  `
                    id,
                    country_id,
                    name,
                    short_name,
                    race_format,
                    slug,
                    competition_type,
                    is_grand_tour,
                    is_monument
                  `,
                )
                .in("id", chunk)
                .order("id", { ascending: true })
                .range(from, to)
                .returns<RaceRow[]>();
              return { data: result.data, error: result.error };
            },
          })
        : Promise.resolve(emptyResult<RaceRow>()),

      categoryIds.length > 0
        ? supabase
            .from("race_categories")
            .select(
              "id, code, name, prestige_rank, minimum_roster_size, maximum_roster_size",
            )
            .in("id", categoryIds)
            .returns<RaceCategoryRow[]>()
        : Promise.resolve(emptyResult<RaceCategoryRow>()),

      editionIds.length > 0
        ? collectChunkedPaginatedRows<StageRow, { message: string }, string>({
            values: editionIds,
            fetchPage: async (chunk, from, to) => {
              const result = await supabase
                .from("stages")
                .select(
                  `
                    id,
                    race_edition_id,
                    season_day_id,
                    stage_number,
                    name,
                    stage_type,
                    status,
                    profile_type,
                    profile_variant,
                    distance_km,
                    day_slot,
                    departure_at
                  `,
                )
                .in("race_edition_id", chunk)
                .order("race_edition_id", { ascending: true })
                .order("stage_number", {
                  ascending: true,
                })
                .range(from, to)
                .returns<StageRow[]>();
              return { data: result.data, error: result.error };
            },
          })
        : Promise.resolve(emptyResult<StageRow>()),
    ]);

  assertQuerySucceeded(eventsResult.error, "les temps forts de la saison");
  assertQuerySucceeded(racesResult.error, "les courses");
  assertQuerySucceeded(categoriesResult.error, "les catégories de course");
  assertQuerySucceeded(stagesResult.error, "les étapes");

  const raceRows = racesResult.data ?? [];
  const raceById = new Map(raceRows.map((race) => [race.id, race]));
  const nationalInternationalEditionIds = new Set(
    season.game_year >= 2
      ? editionRows
          .filter((edition) => {
            const competition = raceById.get(edition.race_id)?.competition_type;
            return competition === "world_championship" ||
              competition === "continental_championship" ||
              competition === "nations_cup";
          })
          .map((edition) => edition.id)
      : [],
  );
  // Optional view metadata loads alongside the remaining enrichments. Federal
  // registration IDs must never be mistaken for original club ownership.
  const viewerRiderIdsByEditionPromise = includeEngagedRiders
    ? loadViewerRaceRiderIdsByEdition(
        supabase,
        viewerTeamIdPromise,
        engagedRiderRows,
        nationalInternationalEditionIds,
      )
    : Promise.resolve(null);

  const stageRows = stagesResult.data ?? [];
  const stageIds = stageRows.map((stage) => stage.id);
  const admin = createSupabaseAdminClient();
  const [
    segmentsResult,
    reconnaissanceResult,
    timeTrialPlansResult,
    stageRoleOverridesResult,
    stageStrategiesResult,
    stageTacticalBriefingsResult,
  ] = await Promise.all([
    includeStageSegments
      ? loadStageSegments(stageIds)
      : Promise.resolve(emptyResult<StageSegmentRow>()),
    stageIds.length > 0 && includeSimulationEnhancements
      ? collectChunkedPaginatedRows<
          StageReconnaissanceRow,
          { message: string },
          string
        >({
          values: stageIds,
          fetchPage: async (chunk, from, to) => {
            const result = await admin
              .from("stage_reconnaissance_targets")
              .select("id, target_stage_id, bonus_points")
              .in("target_stage_id", chunk)
              .neq("status", "cancelled")
              .order("id", { ascending: true })
              .order("target_stage_id", { ascending: true })
              .range(from, to)
              .returns<StageReconnaissanceRow[]>();
            return { data: result.data, error: result.error };
          },
        })
      : Promise.resolve(emptyResult<StageReconnaissanceRow>()),
    stageIds.length > 0 && includeEngagedRiders
      ? collectChunkedPaginatedRows<
          TimeTrialPlanRow,
          { message: string },
          string
        >({
          values: stageIds,
          fetchPage: async (chunk, from, to) => {
            const result = await admin
              .from("race_time_trial_rider_plans")
              .select(
                "stage_id, rider_id, effort_mode, relay_share_pct, updated_at",
              )
              .in("stage_id", chunk)
              .order("stage_id", { ascending: true })
              .order("rider_id", { ascending: true })
              .range(from, to)
              .returns<TimeTrialPlanRow[]>();
            return { data: result.data, error: result.error };
          },
        })
      : Promise.resolve(emptyResult<TimeTrialPlanRow>()),
    stageIds.length > 0 && includeEngagedRiders
      ? collectChunkedPaginatedRows<
          StageRoleOverrideRow,
          { message: string },
          string
        >({
          values: stageIds,
          fetchPage: async (chunk, from, to) => {
            const result = await admin
              .from("race_roster_stage_roles")
              .select("stage_id, rider_id, race_role")
              .in("stage_id", chunk)
              .order("stage_id", { ascending: true })
              .order("rider_id", { ascending: true })
              .range(from, to)
              .returns<StageRoleOverrideRow[]>();
            return { data: result.data, error: result.error };
          },
        })
      : Promise.resolve(emptyResult<StageRoleOverrideRow>()),
    stageIds.length > 0 && includeEngagedRiders
      ? collectChunkedPaginatedRows<
          StageStrategyRow,
          { message: string },
          string
        >({
          values: stageIds,
          fetchPage: async (chunk, from, to) => {
            const result = await admin
              .from("race_stage_strategies")
              .select(
                `
                  stage_id,
                  team_id,
                  objective,
                  collective_posture,
                  breakaway_policy,
                  chase_policy,
                  lieutenant_rider_id,
                  danger_pacer_rider_id,
                  protector_rider_id,
                  breakaway_rider_id,
                  attack_orders,
                  sprint_train_order
                `,
              )
              .in("stage_id", chunk)
              .order("stage_id", { ascending: true })
              .order("team_id", { ascending: true })
              .range(from, to)
              .returns<StageStrategyRow[]>();
            return { data: result.data, error: result.error };
          },
        })
      : Promise.resolve(emptyResult<StageStrategyRow>()),
    stageIds.length > 0 && includeEngagedRiders
      ? collectChunkedPaginatedRows<
          StageTacticalBriefingRow,
          { message: string },
          string
        >({
          values: stageIds,
          fetchPage: async (chunk, from, to) => {
            const result = await admin
              .from("race_stage_tactical_briefings")
              .select(
                "stage_id, team_id, primary_doctrine, primary_rider_ids, backup_doctrine, backup_rider_ids, center_level_snapshot",
              )
              .in("stage_id", chunk)
              .order("stage_id", { ascending: true })
              .order("team_id", { ascending: true })
              .range(from, to)
              .returns<StageTacticalBriefingRow[]>();
            return { data: result.data, error: result.error };
          },
        })
      : Promise.resolve(emptyResult<StageTacticalBriefingRow>()),
  ]);

  assertQuerySucceeded(segmentsResult.error, "les profils tronçonnés");
  assertQuerySucceeded(
    reconnaissanceResult.error,
    "les reconnaissances de course",
  );
  assertQuerySucceeded(
    stageRoleOverridesResult.error,
    "les rôles tactiques par étape",
  );
  assertQuerySucceeded(
    stageStrategiesResult.error,
    "les stratégies de course par étape",
  );
  assertQuerySucceeded(
    stageTacticalBriefingsResult.error,
    "les briefings du Centre tactique",
  );
  assertQuerySucceeded(
    timeTrialPlansResult.error,
    "les consignes de contre-la-montre",
  );

  const segmentRows = segmentsResult.data ?? [];
  const reconnaissanceRows = reconnaissanceResult.data ?? [];
  const reconnaissanceIds = [...new Set(reconnaissanceRows.map(reconnaissance => reconnaissance.id))];
  const reconnaissanceRidersResult =
    reconnaissanceIds.length > 0
      ? await collectChunkedPaginatedRows<
          StageReconnaissanceRiderRow,
          { message: string },
          string
        >({
          values: reconnaissanceIds,
          fetchPage: async (chunk, from, to) => {
            const result = await admin
              .from("stage_reconnaissance_riders")
              .select("reconnaissance_id, rider_id")
              .in("reconnaissance_id", chunk)
              .order("reconnaissance_id", { ascending: true })
              .order("rider_id", { ascending: true })
              .range(from, to)
              .returns<StageReconnaissanceRiderRow[]>();
            return { data: result.data, error: result.error };
          },
        })
      : emptyResult<StageReconnaissanceRiderRow>();

  assertQuerySucceeded(
    reconnaissanceRidersResult.error,
    "les coureurs ayant reconnu une course",
  );
  const reconnaissanceBonusesByStageId = groupReconnaissanceBonuses(
    reconnaissanceRows,
    reconnaissanceRidersResult.data ?? [],
  );
  const riderRoleOverridesByStageId = groupStageRoleOverrides(
    stageRoleOverridesResult.data ?? [],
  );
  const teamStrategiesByStageId = groupStageStrategies(
    stageStrategiesResult.data ?? [],
  );
  const teamTacticalBriefingsByStageId = groupStageTacticalBriefings(
    stageTacticalBriefingsResult.data ?? [],
  );
  const timeTrialPlansByStageId = groupTimeTrialPlans(
    timeTrialPlansResult.data ?? [],
  );

  const countryIds = unique([
    ...raceRows.map((race) => race.country_id),
    ...editionRows.flatMap((edition) =>
      edition.host_country_id ? [edition.host_country_id] : [],
    ),
    ...riderCountryRows.map((rider) => rider.country_id),
  ]);
  const countriesResult =
    countryIds.length > 0
      ? await collectChunkedPaginatedRows<
          CountryRow,
          { message: string },
          string
        >({
          values: countryIds,
          fetchPage: async (chunk, from, to) => {
            const result = await supabase
              .from("countries")
              .select("id, name, iso_alpha2, continent_code")
              .in("id", chunk)
              .order("id", { ascending: true })
              .range(from, to)
              .returns<CountryRow[]>();
            return { data: result.data, error: result.error };
          },
        })
      : emptyResult<CountryRow>();

  assertQuerySucceeded(countriesResult.error, "les pays des courses");
  const [federationInfrastructureResult, federationSpecializationResult] =
    countryIds.length && includeSimulationEnhancements
      ? await Promise.all([
          raceDataAdmin
            .from("national_federation_infrastructures")
            .select("country_id, infrastructure_code, level")
            .in("country_id", countryIds)
            .in("infrastructure_code", [
              "national_technical_laboratory",
              "home_advantage_program",
            ])
            .returns<FederationInfrastructureLevelRow[]>(),
          raceDataAdmin
            .from("national_federation_infrastructure_specializations")
            .select(
              "country_id, infrastructure_code, active_specialization_code",
            )
            .in("infrastructure_code", [
              "national_technical_laboratory",
              "home_advantage_program",
            ])
            .in("country_id", countryIds)
            .returns<FederationRaceSpecializationRow[]>(),
        ])
      : [
          emptyResult<FederationInfrastructureLevelRow>(),
          emptyResult<FederationRaceSpecializationRow>(),
        ];
  assertQuerySucceeded(
    federationInfrastructureResult.error,
    "les bonus fédéraux de course",
  );
  assertQuerySucceeded(
    federationSpecializationResult.error,
    "les orientations fédérales de course",
  );

  const dayById = new Map(dayRows.map((day) => [day.id, day]));
  const persistedDayNumber = season.current_day_number ?? 1;
  const currentDayNumber = getEffectiveSeasonDay({
    gameYear: season.game_year,
    startsOn: season.starts_on,
    persistedDayNumber: season.current_day_number,
    parisDate: formatParisDate(now),
  });
  const includeCurrentRaceForm = options.includeCurrentRaceForm === true;
  const conditionDayIds = dayRows
    .filter((day) =>
      day.day_number <= persistedDayNumber ||
      (includeCurrentRaceForm && day.day_number === currentDayNumber),
    )
    .map((day) => day.id);
  const moraleConditionResult =
    engagedRiderIds.length > 0 && conditionDayIds.length > 0
      ? await collectChunkedPaginatedRows<
          RiderMoraleConditionRow,
          { message: string },
          string
        >({
          values: engagedRiderIds,
          chunkSize: 40,
          fetchPage: async (chunk, from, to) => {
            const query = await raceDataAdmin
              .from("rider_condition_states")
              .select(includeCurrentRaceForm
                ? "rider_id, season_day_id, morale, form, updated_at"
                : "rider_id, season_day_id, morale")
              .in("rider_id", chunk)
              .in("season_day_id", conditionDayIds)
              .order("rider_id", { ascending: true })
              .order("season_day_id", { ascending: true })
              .range(from, to)
              .returns<RiderMoraleConditionRow[]>();
            return { data: query.data, error: query.error };
          },
        })
      : emptyResult<RiderMoraleConditionRow>();
  assertQuerySucceeded(
    moraleConditionResult.error,
    "le moral des coureurs engagés",
  );
  const latestMoraleByRiderId = new Map<
    string,
    { dayNumber: number; morale: number }
  >();
  const currentRaceFormByRiderId: NonNullable<SeasonRaceCalendar["currentRaceFormByRiderId"]> = {};
  for (const condition of moraleConditionResult.data ?? []) {
    const dayNumber = dayById.get(condition.season_day_id)?.day_number ?? 0;
    if (includeCurrentRaceForm && dayNumber === currentDayNumber) {
      const { form: rawForm, updated_at: updatedAt } = condition;
      const form = typeof rawForm === "number" || (typeof rawForm === "string" && rawForm.trim())
        ? Number(rawForm)
        : NaN;
      if (Number.isFinite(form) && form >= 0 && form <= 100 &&
        typeof updatedAt === "string" && Number.isFinite(Date.parse(updatedAt))) {
        currentRaceFormByRiderId[condition.rider_id] = { form, updatedAt };
      }
    }
    if (dayNumber > persistedDayNumber) continue;
    const current = latestMoraleByRiderId.get(condition.rider_id);
    if (!current || dayNumber > current.dayNumber) {
      latestMoraleByRiderId.set(condition.rider_id, {
        dayNumber,
        morale: Number(condition.morale ?? 60),
      });
    }
  }
  const moraleByRiderId = new Map(
    [...latestMoraleByRiderId].map(([riderId, condition]) => [
      riderId,
      condition.morale,
    ]),
  );
  const categoryById = new Map(
    (categoriesResult.data ?? []).map((category) => [category.id, category]),
  );
  const countryById = new Map(
    (countriesResult.data ?? []).map((country) => [country.id, country]),
  );
  // Validate current calendar jerseys, including titles from the compact RPC.
  // Frozen replay/album snapshots retain their originally recorded appearance.
  for (const rider of riderCountryRows) {
    const country = countryById.get(rider.country_id);
    const nationalTitles = nationalChampionshipTitlesByRiderId.get(rider.id);
    const continentalTitles = continentalChampionshipTitlesByRiderId.get(rider.id);
    for (const discipline of ["road", "time_trial"] as const) {
      const nationalTitle = nationalTitles?.[discipline];
      if (nationalTitle && nationalTitle.countryCode.toUpperCase() !== country?.iso_alpha2.toUpperCase()) {
        delete nationalTitles![discipline];
      }
      const continentalTitle = continentalTitles?.[discipline];
      if (continentalTitle && continentalTitle.continentCode !== country?.continent_code) {
        delete continentalTitles![discipline];
      }
    }
    if (nationalTitles && Object.keys(nationalTitles).length === 0) {
      nationalChampionshipTitlesByRiderId.delete(rider.id);
    }
    if (continentalTitles && Object.keys(continentalTitles).length === 0) {
      continentalChampionshipTitlesByRiderId.delete(rider.id);
    }
  }
  const federationInfrastructureLevelByCountryAndCode = new Map(
    (federationInfrastructureResult.data ?? []).map((infrastructure) => [
      `${infrastructure.country_id}:${infrastructure.infrastructure_code}`,
      Number(infrastructure.level),
    ]),
  );
  const technicalLaboratorySpecializationByCountryId = new Map(
    (season.game_year >= 3
      ? (federationSpecializationResult.data ?? []).filter(
          (specialization) =>
            specialization.infrastructure_code ===
            "national_technical_laboratory",
        )
      : []
    ).map((specialization) => [
      specialization.country_id,
      specialization.active_specialization_code,
    ]),
  );
  const homeAdvantageSpecializationByCountryId = new Map(
    (season.game_year >= 3
      ? (federationSpecializationResult.data ?? []).filter(
          (specialization) =>
            specialization.infrastructure_code === "home_advantage_program",
        )
      : []
    ).map((specialization) => [
      specialization.country_id,
      specialization.active_specialization_code,
    ]),
  );
  const stagesByEditionId = groupStages(
    stageRows,
    dayById,
    segmentRows,
    reconnaissanceBonusesByStageId,
    season.game_year,
    includeStageSegments,
  );
  const currentTeamNationsCupCountByProfileSlug = new Map<string, number>();
  const nationsCupRepresentativeByProfileSlug = new Map<string, string>();
  if (!options.includeNationsCupHeats && !options.raceSlug) {
    const countedEditionIds = new Set<string>();
    for (const edition of editionRows) {
      const race = raceById.get(edition.race_id);
      if (
        race?.competition_type !== "nations_cup" ||
        edition.status === "cancelled" ||
        countedEditionIds.has(edition.id) ||
        !(stagesByEditionId.get(edition.id) ?? []).some(
          (stage) => stage.status !== "cancelled",
        )
      ) continue;

      const profileSlug = race.slug.replace(/-d[2-4]-[a-c]$/, "");
      if (!PROFESSIONAL_NATIONS_CUP_EVENTS.some((event) => event.slug === profileSlug)) continue;

      countedEditionIds.add(edition.id);
      if (!nationsCupRepresentativeByProfileSlug.has(profileSlug) || race.slug === profileSlug) {
        nationsCupRepresentativeByProfileSlug.set(profileSlug, edition.id);
      }
      // The grid hides secondary heats. Preserve the club's selections in all
      // national teams on each discipline's representative, using the same RPC.
      currentTeamNationsCupCountByProfileSlug.set(
        profileSlug,
        (currentTeamNationsCupCountByProfileSlug.get(profileSlug) ?? 0) +
          (currentTeamProfessionalCountByEditionId.get(edition.id) ?? 0),
      );
    }
  }
  const registrationByEditionId = new Map(
    ((registrationsResult.data as CalendarRegistrationRow[] | null) ?? []).map(
      (registration) => [registration.race_edition_id, registration],
    ),
  );
  const nationalJerseyDesignByCountryId =
    nationalInternationalEditionIds.size > 0
      ? await loadNationalFederationJerseyDesigns(
          riderCountryRows.map((rider) => rider.country_id),
        )
      : new Map();
  // Fast RPC context titles do not include artwork; enrich all national titles
  // in one cached lookup, including ordinary club races, before serializing.
  const championDesigns = await loadNationalFederationJerseyDesignsByCountryCode([
    ...new Set([...nationalChampionshipTitlesByRiderId.values()].flatMap((titles) =>
      Object.values(titles).flatMap((title) => title ? [title.countryCode] : []))),
  ], "national_champion");
  for (const titles of nationalChampionshipTitlesByRiderId.values()) {
    for (const title of Object.values(titles)) {
      if (title) title.nationalDesign = championDesigns.get(title.countryCode.toUpperCase());
    }
  }
  const federationEquipmentEffectsByCountryId =
    nationalInternationalEditionIds.size > 0 && includeSimulationEnhancements
      ? await loadFederationEquipmentEffectsByCountry({
          seasonId: season.id,
          countryIds: riderCountryRows.map((rider) => rider.country_id),
        })
      : new Map<string, EquipmentEffects>();
  const engagedRidersByEditionId = groupCalendarEngagedRiders(
    engagedRiderRows,
    stageEquipmentEffectRows,
    specialAbilitiesByRiderId,
    moraleByRiderId,
    new Map(riderCountryRows.map((rider) => [rider.id, rider])),
    countryById,
    worldChampionshipTitlesByRiderId,
    quadrennialChampionshipTitlesByRiderId,
    continentalChampionshipTitlesByRiderId,
    nationalInternationalEditionIds,
    nationalJerseyDesignByCountryId,
    nationalChampionshipTitlesByRiderId,
    performancePreparationRows,
    raceStaffEffects,
    teamSponsorVisuals,
    welcomeCenterLocalRaceContext,
    federationInfrastructureLevelByCountryAndCode,
    technicalLaboratorySpecializationByCountryId,
    raceInfrastructureSpecializations,
    teamRegistrationCountryCodes,
    fanClubRaceBoosts,
    federationEquipmentEffectsByCountryId,
  );

  const viewerRiderIdsByEdition = await viewerRiderIdsByEditionPromise;

  const editions = editionRows
    .map((edition): RaceCalendarEdition | null => {
      const race = raceById.get(edition.race_id);
      const category = categoryById.get(edition.race_category_id);
      const country = race
        ? countryById.get(edition.host_country_id ?? race.country_id)
        : null;

      if (
        !race ||
        !category ||
        !country ||
        !isRaceCategoryCode(category.code)
      ) {
        return null;
      }

      const nationsCupProfileSlug = race.slug.replace(/-d[2-4]-[a-c]$/, "");
      const nationsCupRepresentativeId = nationsCupRepresentativeByProfileSlug.get(nationsCupProfileSlug);
      if (
        !options.includeNationsCupHeats &&
        !options.raceSlug &&
        race.competition_type === "nations_cup" &&
        (nationsCupRepresentativeId
          ? nationsCupRepresentativeId !== edition.id
          : isSecondaryProfessionalNationsCupHeatSlug(race.slug))
      ) {
        return null;
      }

      if (
        !options.includeIneligibleRegionalRaces &&
        !canTeamAccessRaceCategory({
          categoryCode: category.code,
          raceCountryCode: country.iso_alpha2,
          raceContinentCode: country.continent_code,
          context: regionalRaceContext
            ? {
                isAmateur: regionalRaceContext.is_amateur,
                teamCountryCode: regionalRaceContext.team_country_code,
                teamContinentCode: regionalRaceContext.team_continent_code,
              }
            : null,
        })
      ) {
        return null;
      }

      const homeAdvantageLevel = edition.is_neutral_host
        ? 0
        : federationInfrastructureLevelByCountryAndCode.get(
          `${country.id}:home_advantage_program`,
        ) ?? 0;
      const homeAdvantageSpecializationCode =
        homeAdvantageSpecializationByCountryId.get(country.id);

      return {
        id: edition.id,
        status: edition.status as RaceCalendarEdition["status"],
        raceId: race.id,
        slug: race.slug,
        name: edition.display_name,
        shortName: race.short_name,
        countryName: country.name,
        countryCode: country.iso_alpha2,
        isNeutralHost: edition.is_neutral_host || undefined,
        continentCode: country.continent_code,
        categoryCode: category.code,
        categoryName: category.name,
        prestigeRank: category.prestige_rank,
        raceFormat: race.race_format,
        competitionType: race.competition_type,
        isGrandTour: race.is_grand_tour,
        isMonument: race.is_monument,
        registrationClosesAt: edition.registration_closes_at,
        isSponsorObjective: sponsorObjectiveEditionIds.has(edition.id),
        isSecondarySponsorObjective: secondarySponsorObjectiveEditionIds.has(edition.id) || undefined,
        federationHomeAdvantageBonus:
          getFederationInfrastructureEffectPercentage(
            "home_advantage_program",
            homeAdvantageLevel,
          ),
        federationHomeAdvantageSpecialization:
          homeAdvantageLevel >= 3 &&
          isHomeAdvantageProgramSpecializationCode(
            homeAdvantageSpecializationCode,
          )
            ? {
                code: homeAdvantageSpecializationCode,
                infrastructureLevel: homeAdvantageLevel,
              }
            : null,
        wildcardClosesAt: edition.wildcard_closes_at,
        withdrawalClosesAt: edition.withdrawal_closes_at,
        ...(options.includeDetectionFinalization
          ? { detectionTeamsFinalizedAt: edition.detection_teams_finalized_at ?? null }
          : {}),
        registrationPolicy: edition.registration_policy,
        minimumReputation: edition.minimum_reputation,
        fieldLimit: edition.field_limit,
        minimumRosterSize:
          race.competition_type === "standard"
            ? (category.minimum_roster_size ?? 1)
            : 1,
        maximumRosterSize:
          race.competition_type === "standard"
            ? (category.maximum_roster_size ?? 1)
            : 200,
        engagedRiderCount:
          engagedCountByEditionId.get(edition.id) ??
          engagedRidersByEditionId.get(edition.id)?.length ??
          0,
        engagedRiders: addFavoriteRaceBonusToRiders(
          engagedRidersByEditionId.get(edition.id) ?? [],
          favoriteRaceRiderIdsByRace.get(race.id),
        ),
        ...(viewerRiderIdsByEdition
          ? { currentTeamRiderIds: viewerRiderIdsByEdition.get(edition.id) ?? [] }
          : {}),
        currentTeamInternationalRiderCount:
          race.competition_type === "world_championship" ||
          race.competition_type === "continental_championship" ||
          race.competition_type === "nations_cup"
            ? (currentTeamNationsCupCountByProfileSlug.get(nationsCupProfileSlug) ??
              currentTeamProfessionalCountByEditionId.get(edition.id) ?? 0)
            : undefined,
        currentTeamRegistration: registrationByEditionId.has(edition.id)
          ? {
              status: registrationByEditionId.get(edition.id)!
                .registration_status,
              rosterCount: registrationByEditionId.get(edition.id)!
                .roster_count,
            }
          : null,
        stages: (stagesByEditionId.get(edition.id) ?? []).map((stage) => ({
          ...stage,
          ...(riderRoleOverridesByStageId.has(stage.id)
            ? {
                riderRoleOverrides: riderRoleOverridesByStageId.get(stage.id),
              }
            : {}),
          ...(teamStrategiesByStageId.has(stage.id)
            ? {
                teamStrategies: teamStrategiesByStageId.get(stage.id),
              }
            : {}),
          ...(teamTacticalBriefingsByStageId.has(stage.id)
            ? {
                teamTacticalBriefings:
                  teamTacticalBriefingsByStageId.get(stage.id),
              }
            : {}),
          ...(timeTrialPlansByStageId.has(stage.id)
            ? {
                timeTrialPlans: timeTrialPlansByStageId.get(stage.id),
              }
            : {}),
          segments: removeOneDayRaceMountainPrimes(
            stage.segments,
            race.race_format,
          ),
        })),
      } satisfies RaceCalendarEdition;
    })
    .filter(
      (edition): edition is RaceCalendarEdition =>
        edition !== null && edition.stages.length > 0,
    );

  const days = dayRows.map((day): SeasonCalendarDay => ({
    id: day.id,
    dayNumber: day.day_number,
    calendarDate: day.calendar_date,
    label: day.label,
  }));
  const events = consolidateNationalChampionshipEvents(
    (eventsResult.data ?? [])
      .map((event) => {
        const day = dayById.get(event.season_day_id);

        if (!day) {
          return null;
        }

        return {
          id: event.id,
          dayNumber: day.day_number,
          eventType: event.event_type,
          title: event.title,
          description: event.description,
          href: event.href,
        } satisfies SeasonCalendarEvent;
      })
      .filter((event): event is SeasonCalendarEvent => event !== null),
  );

  const juniorChampionshipEditions =
    season.game_year >= 3 &&
    options.includeJuniorChampionships === true &&
    !options.raceSlug &&
    options.raceEditionIds === undefined
      ? await loadJuniorChampionshipCalendarEditions(supabase, {
          seasonId: season.id,
          currentDayNumber,
          currentTeamCountByEditionId: currentTeamJuniorCountByEditionId,
        })
      : [];

  return {
    seasonId: season.id,
    seasonName: season.name,
    gameYear: season.game_year,
    startsOn: season.starts_on,
    endsOn: season.ends_on,
    currentDayNumber,
    ...(includeCurrentRaceForm ? { currentRaceFormByRiderId } : {}),
    days,
    events,
    editions: [...editions, ...juniorChampionshipEditions],
  };
}

async function loadJuniorChampionshipCalendarEditions(
  supabase: SupabaseServerClient,
  {
    seasonId,
    currentDayNumber,
    currentTeamCountByEditionId,
  }: {
    seasonId: string;
    currentDayNumber: number;
    currentTeamCountByEditionId: ReadonlyMap<string, number>;
  },
): Promise<RaceCalendarEdition[]> {
  const editionsResult = await supabase
    .from("development_race_editions")
    .select(
      "id, slug, name, short_name, location_name, country_code, is_neutral_host, start_day_number, end_day_number, profile_type, race_format, competition_type, selection_minimum, selection_maximum, status",
    )
    .eq("season_id", seasonId)
    .in("competition_type", [
      "continental_road",
      "continental_time_trial",
      "world_road",
      "world_time_trial",
    ])
    .neq("status", "cancelled")
    .order("start_day_number")
    .returns<JuniorChampionshipEditionRow[]>();
  assertQuerySucceeded(
    editionsResult.error,
    "les championnats internationaux juniors",
  );

  const juniorEditions = editionsResult.data ?? [];
  if (juniorEditions.length === 0) return [];

  const editionIds = juniorEditions.map((edition) => edition.id);
  const registrationsResult = await supabase
    .from("national_federation_junior_race_registrations")
    .select("id, race_edition_id, status")
    .in("race_edition_id", editionIds)
    .in("status", ["registered", "completed"])
    .returns<JuniorFederationRegistrationRow[]>();
  assertQuerySucceeded(
    registrationsResult.error,
    "les inscriptions fédérales juniors",
  );

  const registrations = registrationsResult.data ?? [];
  const [stagesResult, selectedRidersResult] = await Promise.all([
    supabase
      .from("development_race_stages")
      .select(
        "id, race_edition_id, stage_number, day_number, name, stage_type, profile_type, distance_km",
      )
      .in("race_edition_id", editionIds)
      .order("stage_number")
      .returns<JuniorChampionshipStageRow[]>(),
    registrations.length > 0
      ? supabase
          .from("national_federation_junior_race_registration_riders")
          .select("registration_id")
          .in(
            "registration_id",
            registrations.map((registration) => registration.id),
          )
          .returns<JuniorFederationRegistrationRiderRow[]>()
      : Promise.resolve({
          data: [] as JuniorFederationRegistrationRiderRow[],
          error: null,
        }),
  ]);
  assertQuerySucceeded(stagesResult.error, "les parcours juniors officiels");
  assertQuerySucceeded(
    selectedRidersResult.error,
    "les coureurs juniors sélectionnés",
  );

  const stagesByEditionId = groupBy(
    stagesResult.data ?? [],
    (stage) => stage.race_edition_id,
  );
  const editionIdByRegistrationId = new Map(
    registrations.map((registration) => [
      registration.id,
      registration.race_edition_id,
    ]),
  );
  const selectedCountByEditionId = new Map<string, number>();
  for (const rider of selectedRidersResult.data ?? []) {
    const editionId = editionIdByRegistrationId.get(rider.registration_id);
    if (!editionId) continue;
    selectedCountByEditionId.set(
      editionId,
      (selectedCountByEditionId.get(editionId) ?? 0) + 1,
    );
  }

  return juniorEditions.map((edition): RaceCalendarEdition => {
    const isWorld = edition.competition_type.startsWith("world_");
    const isNationsCup =
      edition.competition_type === "nations_cup_junior";
    const stages = stagesByEditionId.get(edition.id) ?? [];
    return {
      id: `junior:${edition.id}`,
      status: edition.status,
      raceId: `junior:${edition.id}`,
      slug: edition.slug,
      name: edition.name,
      shortName: edition.short_name,
      countryName: edition.location_name,
      countryCode: edition.country_code,
      isNeutralHost: edition.is_neutral_host || undefined,
      categoryCode: isWorld ? "world" : "continental",
      categoryName: isNationsCup
        ? "Nations Cup juniors"
        : isWorld
          ? "Mondial junior"
          : "Continental junior",
      prestigeRank: isWorld ? 2 : 3,
      raceFormat: edition.race_format,
      competitionType: isNationsCup
        ? "nations_cup"
        : isWorld
          ? "world_championship"
          : "continental_championship",
      isJuniorChampionship: true,
      calendarHref: `/jeu/resultats-juniors/${encodeURIComponent(edition.slug)}`,
      registrationClosesAt: null,
      wildcardClosesAt: null,
      withdrawalClosesAt: null,
      registrationPolicy: "closed",
      minimumReputation: 0,
      fieldLimit: null,
      minimumRosterSize: edition.selection_minimum,
      maximumRosterSize: edition.selection_maximum,
      engagedRiderCount: selectedCountByEditionId.get(edition.id) ?? 0,
      engagedRiders: [],
      currentTeamInternationalRiderCount:
        currentTeamCountByEditionId.get(edition.id) ?? 0,
      currentTeamRegistration: null,
      stages: stages.map((stage) => {
        const distanceKm = Number(stage.distance_km);
        return {
          id: `junior:${stage.id}`,
          dayNumber: stage.day_number,
          stageNumber: stage.stage_number,
          name: stage.name,
          stageType: stage.stage_type,
          status:
            edition.status === "completed" || stage.day_number < currentDayNumber
              ? "completed"
              : "planned",
          profileType: stage.profile_type,
          distanceKm,
          daySlot:
            stage.stage_type === "individual_time_trial" ? "early" : "late",
          departureAt: null,
          segments: buildDevelopmentRaceDisplaySegments({
            stageId: stage.id,
            distanceKm,
            profileType: stage.profile_type,
          }),
        };
      }),
    };
  });
}

export async function getCurrentRaceUserContext(
  supabase: SupabaseServerClient,
  authUserId: string,
  raceEditionId: string,
): Promise<CurrentRaceUserContext> {
  const [directorResult, registrationResult, teamDivision] = await Promise.all([
    supabase
      .from("sporting_directors")
      .select("reputation_points")
      .eq("auth_user_id", authUserId)
      .maybeSingle<SportingDirectorReputationRow>(),

    supabase.rpc("get_current_team_race_registration", {
      p_race_edition_id: raceEditionId,
    }),
    getCurrentTeamDivisionForAuthUser(authUserId),
  ]);

  if (directorResult.error) {
    throw new Error(
      `Impossible de charger la réputation du Directeur Sportif : ${directorResult.error.message}`,
    );
  }

  if (registrationResult.error) {
    throw new Error(
      `Impossible de charger l'inscription de l'équipe : ${registrationResult.error.message}`,
    );
  }

  const registrationRow = Array.isArray(registrationResult.data)
    ? (registrationResult.data[0] as RaceRegistrationRow | undefined)
    : undefined;

  return {
    reputationPoints: directorResult.data?.reputation_points ?? 0,
    divisionCode: teamDivision?.code ?? "amateur",
    registration: registrationRow
      ? {
          id: registrationRow.registration_id,
          status: registrationRow.registration_status,
          registeredAt: registrationRow.registration_registered_at,
          rosterCount: registrationRow.roster_count,
          withdrawalClosesAt: registrationRow.withdrawal_closes_at,
        }
      : null,
  };
}

export async function getRacePastWinners(
  supabase: SupabaseServerClient,
  raceId: string,
): Promise<RacePastWinner[]> {
  const { data, error } = await supabase.rpc("get_race_past_winners", {
    p_race_id: raceId,
  });

  if (error) {
    throw new Error(
      `Impossible de charger le palmarès de la course : ${error.message}`,
    );
  }

  return ((data as RacePastWinnerRow[] | null) ?? []).map((winner) => ({
    gameYear: winner.game_year,
    seasonName: winner.season_name,
    finalRank: winner.final_rank,
    riderId: winner.rider_id,
    riderName: `${winner.rider_first_name} ${winner.rider_last_name}`,
    teamName: winner.team_name,
  }));
}

export async function getRaceHistoricalRecords(
  supabase: SupabaseServerClient,
  raceId: string,
): Promise<RaceHistoricalRecord[]> {
  const { data, error } = await supabase.rpc("get_race_historical_records", {
    p_race_id: raceId,
  });

  if (error) {
    throw new Error(
      `Impossible de charger les records de la course : ${error.message}`,
    );
  }

  return ((data as RaceHistoricalRecordRow[] | null) ?? [])
    .filter(
      (record): record is RaceHistoricalRecordRow & {
        record_type: RaceHistoricalRecordType;
      } => record.record_type === "overall" || record.record_type === "stage",
    )
    .map((record) => ({
      type: record.record_type,
      rank: record.leaderboard_rank,
      riderId: record.rider_id,
      riderName: `${record.rider_first_name} ${record.rider_last_name}`,
      victoryCount: record.victory_count,
      gameYears: record.game_years ?? [],
      latestGameYear: record.latest_game_year,
      latestTeamName: record.latest_team_name,
    }));
}

export async function getCurrentTeamRaceRosterOptions(
  supabase: SupabaseServerClient,
  raceEditionId: string,
): Promise<RaceRosterOption[]> {
  const { data, error } = await supabase.rpc(
    "get_current_team_race_roster_options",
    { p_race_edition_id: raceEditionId },
  );

  if (error) {
    throw new Error(
      `Impossible de charger votre effectif pour cette course : ${error.message}`,
    );
  }

  const riders = (data as RaceRosterOptionRow[] | null) ?? [];
  const { moraleByRiderId, raceDaysByRiderId } = await loadCurrentRaceRosterCondition(
    riders.map((rider) => rider.rider_id),
  );

  return riders.map((rider) => ({
    riderId: rider.rider_id,
    firstName: rider.first_name,
    lastName: rider.last_name,
    countryName: rider.country_name,
    countryCode: rider.country_iso_alpha2,
    avatarProfileKey: rider.avatar_profile_key,
    avatarSeed: rider.avatar_seed,
    age: rider.age,
    mountain: rider.mountain,
    hills: rider.hills,
    flat: rider.flat,
    timeTrial: rider.time_trial,
    cobbles: rider.cobbles,
    sprint: rider.sprint,
    breakaway: rider.breakaway,
    form: Number(rider.current_form),
    morale: moraleByRiderId.get(rider.rider_id) ?? 60,
    seasonRaceDays: raceDaysByRiderId.get(rider.rider_id)?.season_race_days,
    projectedSeasonRaceDays: raceDaysByRiderId.get(rider.rider_id)?.projected_season_race_days,
    hasEtapovore: raceDaysByRiderId.get(rider.rider_id)?.has_etapovore ??
      raceDaysByRiderId.get(rider.rider_id)?.riders?.rider_special_abilities.some((ability) => ability.ability_code === "etapovore"),
    personalityKey: parseRiderPersonalityKey(
      raceDaysByRiderId.get(rider.rider_id)?.personality_key ??
        raceDaysByRiderId.get(rider.rider_id)?.riders?.personality_key,
    ),
    squadStatus: parseSquadStatus(rider.squad_status),
    protectedLeaderId: rider.squad_protected_leader_id ?? null,
    climateProfile: getRiderClimateProfile({
      riderId: rider.rider_id,
      countryCode: rider.country_iso_alpha2,
    }),
    isSelected: rider.is_selected,
    currentRole: rider.current_race_role,
    isAvailable: rider.is_available,
    unavailability:
      rider.unavailability_type && rider.unavailability_label
        ? {
            type: rider.unavailability_type,
            label: rider.unavailability_label,
            until: rider.unavailable_until,
          }
        : null,
    conflict:
      rider.conflicting_race_slug &&
      rider.conflicting_race_name &&
      rider.conflicting_start_day !== null &&
      rider.conflicting_end_day !== null
        ? {
            raceSlug: rider.conflicting_race_slug,
            raceName: rider.conflicting_race_name,
            startDay: rider.conflicting_start_day,
            endDay: rider.conflicting_end_day,
          }
        : null,
  }));
}

type RegistrationSeasonRaceDaysRow = {
  rider_id: string;
  season_race_days: number;
  projected_season_race_days?: number;
  has_etapovore?: boolean;
  personality_key?: string | null;
  riders?: {
    personality_key: string | null;
    rider_special_abilities: Array<{ ability_code: string }>;
  } | null;
};

async function loadCurrentRaceRosterCondition(riderIds: string[]) {
  const moraleByRiderId = new Map<string, number>();
  const raceDaysByRiderId = new Map<string, RegistrationSeasonRaceDaysRow>();
  const condition = { moraleByRiderId, raceDaysByRiderId };
  const uniqueRiderIds = [...new Set(riderIds)];
  if (uniqueRiderIds.length === 0) return condition;

  const admin = createSupabaseAdminClient();
  const seasonResult = await admin
    .from("seasons")
    .select("id, current_day_number")
    .eq("status", "active")
    .maybeSingle<{ id: string; current_day_number: number | null }>();
  assertQuerySucceeded(seasonResult.error, "la saison active du moral");
  if (!seasonResult.data) return condition;
  const season = seasonResult.data;
  const readRaceDays = (rpc: "get_registration_season_race_days_v3" | "get_registration_season_race_days_v2") =>
    admin.rpc(rpc, { p_season_id: season.id, p_rider_ids: uniqueRiderIds })
      .abortSignal(AbortSignal.timeout(3_000));

  const [dayResult, personalityProjection] = await Promise.all([
    admin
      .from("season_days")
      .select("id")
      .eq("season_id", season.id)
      .eq("day_number", season.current_day_number ?? 1)
      .maybeSingle<{ id: string }>(),
    readRaceDays("get_registration_season_race_days_v3"),
  ]);
  const projectionResult = personalityProjection.error?.code === "PGRST202"
    ? await readRaceDays("get_registration_season_race_days_v2")
    : personalityProjection;
  if (projectionResult.error) {
    console.warn("race_roster_race_days_projection_unavailable", { code: projectionResult.error.code });
  }
  const raceDaysResult = projectionResult.error
    ? await admin
        .from("rider_season_ratings")
        .select("rider_id, season_race_days, riders(personality_key, rider_special_abilities(ability_code))")
        .eq("season_id", season.id)
        .in("rider_id", uniqueRiderIds)
        .eq("riders.rider_special_abilities.ability_code", "etapovore")
        .returns<RegistrationSeasonRaceDaysRow[]>()
    : projectionResult;
  if (raceDaysResult.error) {
    console.warn("race_roster_race_days_unavailable", { code: raceDaysResult.error.code });
  } else if (Array.isArray(raceDaysResult.data)) {
    for (const row of raceDaysResult.data as RegistrationSeasonRaceDaysRow[]) {
      raceDaysByRiderId.set(row.rider_id, row);
    }
  }

  assertQuerySucceeded(dayResult.error, "la journée courante du moral");
  if (!dayResult.data) return condition;

  const conditionsResult = await admin
    .from("rider_condition_states")
    .select("rider_id, morale")
    .eq("season_day_id", dayResult.data.id)
    .in("rider_id", uniqueRiderIds)
    .returns<Array<{ rider_id: string; morale: number | string }>>();
  assertQuerySucceeded(conditionsResult.error, "le moral des coureurs");
  for (const row of conditionsResult.data ?? []) {
    moraleByRiderId.set(row.rider_id, Number(row.morale ?? 60));
  }
  return condition;
}

export async function getCurrentTeamStageRolePlan(
  supabase: SupabaseServerClient,
  raceEditionId: string,
): Promise<RaceStageRolePlanRider[]> {
  const { data, error } = await supabase.rpc(
    "get_current_team_stage_role_plan",
    { p_race_edition_id: raceEditionId },
  );

  if (error) {
    throw new Error(
      `Impossible de charger les rôles par étape : ${error.message}`,
    );
  }

  const planByRiderId = new Map<string, RaceStageRolePlanRider>();

  for (const row of (data as RaceStageRolePlanRow[] | null) ?? []) {
    const riderPlan = planByRiderId.get(row.rider_id) ?? {
      riderId: row.rider_id,
      generalRole: row.general_role,
      stageRoles: {},
    };

    if (row.stage_role) {
      riderPlan.stageRoles[row.stage_id] = row.stage_role;
    }

    planByRiderId.set(row.rider_id, riderPlan);
  }

  return [...planByRiderId.values()];
}

export async function getCurrentTeamRacePreparation(
  supabase: SupabaseServerClient,
): Promise<RacePreparationEditionPlan[]> {
  // Each row represents one stage/rider pair, including past stages. A busy
  // season can exceed PostgREST's 1,000-row cap before any future race appears.
  // Read pages sequentially with a unique order; never return a partial plan.
  const readPreparation = (rpc: "get_current_team_race_preparation_with_personality" | "get_current_team_race_preparation_with_sprint") => collectPaginatedRows<
    RacePreparationRow,
    { message: string; code: string }
  >({
    fetchPage: async (from, to) => {
      const result = await supabase
        .rpc(rpc)
        .order("race_edition_id", { ascending: true })
        .order("race_registration_id", { ascending: true })
        .order("stage_id", { ascending: true })
        .order("rider_id", { ascending: true })
        .range(from, to);
      return {
        data: result.data as RacePreparationRow[] | null,
        error: result.error,
      };
    },
  });
  const personalityPreparation = await readPreparation("get_current_team_race_preparation_with_personality");
  const { data, error } = personalityPreparation.error?.code === "PGRST202"
    ? await readPreparation("get_current_team_race_preparation_with_sprint")
    : personalityPreparation;

  if (error) {
    throw new Error(
      `Impossible de charger la préparation des courses : ${error.message}`,
    );
  }

  return parseRacePreparationRows(data);
}

export function parseRacePreparationRows(
  data: unknown,
): RacePreparationEditionPlan[] {

  const editionsById = new Map<string, RacePreparationEditionPlan>();
  const ridersByEditionId = new Map<
    string,
    Map<string, RacePreparationRider>
  >();

  for (const row of (data as RacePreparationRow[] | null) ?? []) {
    const editionPlan = editionsById.get(row.race_edition_id) ?? {
      editionId: row.race_edition_id,
      registrationId: row.race_registration_id,
      teamId: row.team_id,
      riders: [],
      stages: {},
    };
    const ridersById = ridersByEditionId.get(row.race_edition_id) ?? new Map();
    const riderPlan = ridersById.get(row.rider_id) ?? {
      riderId: row.rider_id,
      firstName: row.rider_first_name,
      lastName: row.rider_last_name,
      personalityKey: parseRiderPersonalityKey(row.personality_key),
      ratings: {
        mountain: Number(row.mountain),
        hills: Number(row.hills),
        flat: Number(row.flat),
        timeTrial: Number(row.time_trial),
        cobbles: Number(row.cobbles),
        sprint: Number(row.sprint),
        acceleration: Number(row.acceleration),
        downhill: Number(row.downhill),
        endurance: Number(row.endurance),
        resistance: Number(row.resistance),
        recovery: Number(row.recovery),
        breakaway: Number(row.breakaway),
        prologue: Number(row.prologue),
      },
      timeTrialPlans: {},
      generalRole: row.general_role,
      stageRoles: {},
    };

    if (row.stage_role) {
      riderPlan.stageRoles[row.stage_id] = row.stage_role;
    }
    if (row.time_trial_effort) {
      riderPlan.timeTrialPlans[row.stage_id] = {
        effortMode: row.time_trial_effort,
        relaySharePct:
          row.relay_share_pct === null ? null : Number(row.relay_share_pct),
      };
    }
    ridersById.set(row.rider_id, riderPlan);
    ridersByEditionId.set(row.race_edition_id, ridersById);

    editionPlan.stages[row.stage_id] ??= {
      teamId: row.team_id,
      objective: row.objective,
      collectivePosture: row.collective_posture,
      breakawayPolicy: row.breakaway_policy,
      chasePolicy: row.chase_policy,
      lieutenantRiderId: row.lieutenant_rider_id,
      dangerPacerRiderId: row.danger_pacer_rider_id,
      protectorRiderId: row.protector_rider_id,
      breakawayRiderId: row.breakaway_rider_id,
      attackOrders: row.attack_orders,
      sprintTrainOrder: readSprintTrainOrder(row.sprint_train_order),
      updatedAt: row.strategy_updated_at,
      timeTrialUpdatedAt: row.time_trial_updated_at,
    };
    editionsById.set(row.race_edition_id, editionPlan);
  }

  for (const [editionId, editionPlan] of editionsById) {
    editionPlan.riders = [
      ...(ridersByEditionId.get(editionId)?.values() ?? []),
    ];

    const availableRiderIds = new Set(
      editionPlan.riders.map((rider) => rider.riderId),
    );

    for (const stagePlan of Object.values(editionPlan.stages)) {
      if (
        stagePlan.lieutenantRiderId &&
        !availableRiderIds.has(stagePlan.lieutenantRiderId)
      ) {
        stagePlan.lieutenantRiderId = null;
      }
      if (
        stagePlan.dangerPacerRiderId &&
        !availableRiderIds.has(stagePlan.dangerPacerRiderId)
      ) {
        stagePlan.dangerPacerRiderId = null;
      }
      if (
        stagePlan.protectorRiderId &&
        !availableRiderIds.has(stagePlan.protectorRiderId)
      ) {
        stagePlan.protectorRiderId = null;
      }
      if (
        stagePlan.breakawayRiderId &&
        !availableRiderIds.has(stagePlan.breakawayRiderId)
      ) {
        stagePlan.breakawayRiderId = null;
      }
      stagePlan.attackOrders = stagePlan.attackOrders.filter((order) =>
        availableRiderIds.has(order.riderId),
      );
    }
  }

  return [...editionsById.values()];
}

export async function getRaceEngagedRiders(
  supabase: SupabaseServerClient,
  raceEditionId: string,
): Promise<RaceEngagedRider[]> {
  const { data, error } = await collectPaginatedRows<
    RaceEngagedRiderRow,
    { message: string }
  >({
    fetchPage: async (from, to) => {
      const result = await supabase
        .rpc("get_race_engaged_riders", {
          p_race_edition_id: raceEditionId,
        })
        .range(from, to);
      return {
        data: result.data as RaceEngagedRiderRow[] | null,
        error: result.error,
      };
    },
  });

  if (error) {
    throw new Error(
      `Impossible de charger les coureurs engagés : ${error.message}`,
    );
  }

  return ((data as RaceEngagedRiderRow[] | null) ?? []).map((rider) => ({
    teamId: rider.team_id,
    teamName: rider.team_name,
    teamShortName: rider.team_short_name,
    teamCountryCode: rider.team_country_iso_alpha2,
    riderId: rider.rider_id,
    riderName: `${rider.rider_first_name} ${rider.rider_last_name}`,
    countryCode: rider.country_iso_alpha2,
  }));
}

export async function loadActiveRaceTeamSponsorVisuals(
  admin: SupabaseAdminClient,
  teamIds: string[],
): Promise<Map<string, RaceTeamSponsorVisual>> {
  if (teamIds.length === 0) return new Map();

  const contractsResult = await admin
    .from("team_sponsor_contracts")
    .select("team_id, sponsor_id, selected_jersey_id, created_at")
    .in("team_id", teamIds)
    .eq("role", "principal")
    .eq("status", "active")
    .order("created_at", { ascending: false })
    .returns<ActiveTeamSponsorContractRow[]>();

  if (contractsResult.error) return new Map();

  const contractByTeamId = new Map<string, ActiveTeamSponsorContractRow>();
  for (const contract of contractsResult.data ?? []) {
    if (!contractByTeamId.has(contract.team_id)) {
      contractByTeamId.set(contract.team_id, contract);
    }
  }

  const sponsorIds = unique(
    [...contractByTeamId.values()].map((contract) => contract.sponsor_id),
  );
  if (sponsorIds.length === 0) return new Map();

  const sponsorsResult = await admin
    .from("sponsors")
    .select("id, catalog_key")
    .in("id", sponsorIds)
    .returns<SponsorRegistryRow[]>();

  if (sponsorsResult.error) return new Map();

  const sponsorRegistryById = new Map(
    (sponsorsResult.data ?? []).map((sponsor) => [sponsor.id, sponsor]),
  );
  const visuals = new Map<string, RaceTeamSponsorVisual>();

  for (const [teamId, contract] of contractByTeamId) {
    const registrySponsor = sponsorRegistryById.get(contract.sponsor_id);
    const sponsor = registrySponsor
      ? SPONSORS.find((entry) => entry.id === registrySponsor.catalog_key)
      : null;
    const selectedJersey =
      sponsor?.jerseys.find(
        (jersey) => jersey.id === contract.selected_jersey_id,
      ) ?? sponsor?.jerseys[0];
    if (!sponsor || !selectedJersey) continue;

    visuals.set(teamId, {
      primaryColor: sponsor.colors.primary,
      secondaryColor: sponsor.colors.secondary,
      jersey: createSponsoredRiderJersey({
        colors: sponsor.colors,
        style: selectedJersey.style,
        imagePath: selectedJersey.imagePath,
      }),
    });
  }

  return visuals;
}

function combineEquipmentEffectsWithStaff({
  values,
  teamStaffEffects,
  injuryPreventionPercentage,
}: {
  values: unknown[];
  teamStaffEffects: TeamRaceStaffEffects | undefined;
  injuryPreventionPercentage: number;
}): EquipmentEffects {
  const adjustedEffects = values.map((value) => {
    const effect = normalizeEquipmentEffects(value);
    const slotType =
      value && typeof value === "object" && !Array.isArray(value)
        ? String((value as Record<string, unknown>)._slotType ?? "")
        : "";
    const efficiencyPercentage =
      slotType === "front_wheel" || slotType === "rear_wheel"
        ? (teamStaffEffects?.wheelEfficiencyPercentage ?? 0)
        : slotType === "frame"
          ? (teamStaffEffects?.frameEfficiencyPercentage ?? 0)
          : 0;

    return scaleEquipmentEffect(effect, efficiencyPercentage);
  });
  const combined = combineEquipmentEffects(adjustedEffects);
  combined.injuryRiskReductionPct = Math.min(
    45,
    Math.max(0, combined.injuryRiskReductionPct + injuryPreventionPercentage),
  );
  return combined;
}

type RaceInfrastructureSpecializations = {
  weatherCenter: Map<string, WeatherCenterSpecialization>;
  indoorTrack: Map<string, IndoorTrackSpecialization>;
  windTunnel: Map<string, WindTunnelSpecialization>;
  welcomeCenter: Map<string, WelcomeCenterSpecialization>;
  federalMedicalNetwork: Map<string, FederalMedicalNetworkEffects>;
  federalTechnicalLaboratory: Map<
    string,
    NationalTechnicalLaboratorySpecialization
  >;
};

const RACE_INFRASTRUCTURE_CODES = [
  "weather_center",
  "indoor_track",
  "wind_tunnel",
  "international_welcome_center",
] as const;

async function loadRaceInfrastructureSpecializations(
  admin: SupabaseAdminClient,
  seasonId: string,
  gameYear: number,
  teamIds: string[],
): Promise<RaceInfrastructureSpecializations> {
  const result: RaceInfrastructureSpecializations = {
    weatherCenter: new Map(),
    indoorTrack: new Map(),
    windTunnel: new Map(),
    welcomeCenter: new Map(),
    federalMedicalNetwork: new Map(),
    federalTechnicalLaboratory: new Map(),
  };
  if (!teamIds.length) return result;

  const settlementResult = await admin.rpc(
    "settle_due_infrastructure_specializations",
  );
  assertQuerySucceeded(
    settlementResult.error,
    "les transitions de spécialisation des infrastructures de course",
  );

  const [infrastructuresResult, specializationsResult] = await Promise.all([
    admin
      .from("team_infrastructures")
      .select("team_id, infrastructure_code, level")
      .in("team_id", teamIds)
      .in("infrastructure_code", [...RACE_INFRASTRUCTURE_CODES])
      .gte("level", 3)
      .returns<TeamRaceInfrastructureRow[]>(),
    admin
      .from("team_infrastructure_specializations")
      .select("team_id, infrastructure_code, active_specialization_code")
      .in("team_id", teamIds)
      .in("infrastructure_code", [...RACE_INFRASTRUCTURE_CODES])
      .returns<TeamRaceInfrastructureSpecializationRow[]>(),
  ]);
  assertQuerySucceeded(
    infrastructuresResult.error,
    "les niveaux des infrastructures de course",
  );
  assertQuerySucceeded(
    specializationsResult.error,
    "les orientations des infrastructures de course",
  );

  const levelByTeamId = new Map(
    (infrastructuresResult.data ?? []).map((row) => [
      `${row.team_id}:${row.infrastructure_code}`,
      Number(row.level),
    ]),
  );
  for (const row of specializationsResult.data ?? []) {
    const level =
      levelByTeamId.get(`${row.team_id}:${row.infrastructure_code}`) ?? 0;
    if (level < 3) continue;
    const code = row.active_specialization_code;
    if (
      row.infrastructure_code === "weather_center" &&
      isWeatherCenterSpecializationCode(code)
    ) {
      result.weatherCenter.set(row.team_id, {
        code,
        infrastructureLevel: level,
      });
    } else if (
      row.infrastructure_code === "indoor_track" &&
      isIndoorTrackSpecializationCode(code)
    ) {
      result.indoorTrack.set(row.team_id, {
        code,
        infrastructureLevel: level,
      });
    } else if (
      row.infrastructure_code === "wind_tunnel" &&
      isWindTunnelSpecializationCode(code)
    ) {
      result.windTunnel.set(row.team_id, {
        code,
        infrastructureLevel: level,
      });
    } else if (
      row.infrastructure_code === "international_welcome_center" &&
      isWelcomeCenterSpecializationCode(code)
    ) {
      result.welcomeCenter.set(row.team_id, {
        code,
        infrastructureLevel: level,
      });
    }
  }

  if (gameYear < 3) return result;

  const teamSeasonsResult = await admin
    .from("team_seasons")
    .select("team_id, registration_country_id")
    .eq("season_id", seasonId)
    .in("team_id", teamIds)
    .returns<TeamSeasonCountryRow[]>();
  assertQuerySucceeded(
    teamSeasonsResult.error,
    "les fédérations d’affiliation des équipes engagées",
  );
  const countryIds = unique(
    (teamSeasonsResult.data ?? []).map((row) => row.registration_country_id),
  );
  if (!countryIds.length) return result;

  const [
    medicalNetworksResult,
    federalMedicalSpecializationsResult,
    technicalLaboratoriesResult,
    federalTechnicalSpecializationsResult,
  ] =
    await Promise.all([
      admin
        .from("national_federation_infrastructures")
        .select("country_id, level")
        .eq("infrastructure_code", "federal_medical_network")
        .in("country_id", countryIds)
        .gte("level", 3)
        .returns<FederationMedicalNetworkInfrastructureRow[]>(),
      admin
        .from("national_federation_infrastructure_specializations")
        .select("country_id, active_specialization_code")
        .eq("infrastructure_code", "federal_medical_network")
        .in("country_id", countryIds)
        .returns<FederationMedicalNetworkSpecializationRow[]>(),
      admin
        .from("national_federation_infrastructures")
        .select("country_id, level")
        .eq("infrastructure_code", "national_technical_laboratory")
        .in("country_id", countryIds)
        .gte("level", 3)
        .returns<FederationTechnicalLaboratoryInfrastructureRow[]>(),
      admin
        .from("national_federation_infrastructure_specializations")
        .select("country_id, active_specialization_code")
        .eq("infrastructure_code", "national_technical_laboratory")
        .in("country_id", countryIds)
        .returns<FederationTechnicalLaboratorySpecializationRow[]>(),
    ]);
  assertQuerySucceeded(
    medicalNetworksResult.error,
    "les Réseaux médicaux fédéraux",
  );
  assertQuerySucceeded(
    federalMedicalSpecializationsResult.error,
    "les orientations des Réseaux médicaux fédéraux",
  );
  assertQuerySucceeded(
    technicalLaboratoriesResult.error,
    "les Laboratoires techniques nationaux",
  );
  assertQuerySucceeded(
    federalTechnicalSpecializationsResult.error,
    "les orientations des Laboratoires techniques nationaux",
  );
  const medicalLevelByCountryId = new Map(
    (medicalNetworksResult.data ?? []).map((row) => [
      row.country_id,
      Number(row.level),
    ]),
  );
  const medicalSpecializationByCountryId = new Map(
    (federalMedicalSpecializationsResult.data ?? []).map((row) => [
      row.country_id,
      row.active_specialization_code,
    ]),
  );
  const technicalLaboratoryLevelByCountryId = new Map(
    (technicalLaboratoriesResult.data ?? []).map((row) => [
      row.country_id,
      Number(row.level),
    ]),
  );
  const technicalSpecializationByCountryId = new Map(
    (federalTechnicalSpecializationsResult.data ?? []).map((row) => [
      row.country_id,
      row.active_specialization_code,
    ]),
  );
  for (const teamSeason of teamSeasonsResult.data ?? []) {
    const medicalLevel =
      medicalLevelByCountryId.get(teamSeason.registration_country_id) ?? 0;
    const medicalSpecializationCode = medicalSpecializationByCountryId.get(
      teamSeason.registration_country_id,
    );
    if (
      medicalLevel >= 3 &&
      isFederalMedicalNetworkSpecializationCode(medicalSpecializationCode)
    ) {
      result.federalMedicalNetwork.set(
        teamSeason.team_id,
        getFederalMedicalNetworkEffects({
          level: medicalLevel,
          specializationCode: medicalSpecializationCode,
        }),
      );
    }

    const technicalLevel =
      technicalLaboratoryLevelByCountryId.get(
        teamSeason.registration_country_id,
      ) ?? 0;
    const technicalSpecializationCode =
      technicalSpecializationByCountryId.get(
        teamSeason.registration_country_id,
      );
    if (
      technicalLevel >= 3 &&
      isNationalTechnicalLaboratorySpecializationCode(
        technicalSpecializationCode,
      )
    ) {
      result.federalTechnicalLaboratory.set(teamSeason.team_id, {
        code: technicalSpecializationCode,
        infrastructureLevel: technicalLevel,
      });
    }
  }

  return result;
}

async function loadTeamRegistrationCountryCodes(
  admin: SupabaseAdminClient,
  seasonId: string,
  teamIds: string[],
) {
  if (!teamIds.length) return new Map<string, string>();
  const teamSeasonsResult = await collectChunkedPaginatedRows<
    TeamSeasonCountryRow,
    { message: string },
    string
  >({
    values: teamIds,
    fetchPage: async (chunk, from, to) => {
      const result = await admin
        .from("team_seasons")
        .select("team_id, registration_country_id")
        .eq("season_id", seasonId)
        .in("team_id", chunk)
        .order("team_id", { ascending: true })
        .range(from, to)
        .returns<TeamSeasonCountryRow[]>();
      return { data: result.data, error: result.error };
    },
  });
  assertQuerySucceeded(
    teamSeasonsResult.error,
    "les nationalités d’inscription des équipes",
  );
  const countryIds = unique(
    (teamSeasonsResult.data ?? []).map((row) => row.registration_country_id),
  );
  if (!countryIds.length) return new Map<string, string>();
  const countriesResult = await collectChunkedPaginatedRows<
    { id: string; iso_alpha2: string },
    { message: string },
    string
  >({
    values: countryIds,
    fetchPage: async (chunk, from, to) => {
      const result = await admin
        .from("countries")
        .select("id, iso_alpha2")
        .in("id", chunk)
        .order("id", { ascending: true })
        .range(from, to)
        .returns<Array<{ id: string; iso_alpha2: string }>>();
      return { data: result.data, error: result.error };
    },
  });
  assertQuerySucceeded(countriesResult.error, "les codes pays des équipes");
  const codeByCountryId = new Map(
    (countriesResult.data ?? []).map((country) => [
      country.id,
      country.iso_alpha2,
    ]),
  );
  return new Map(
    (teamSeasonsResult.data ?? []).flatMap((row) => {
      const code = codeByCountryId.get(row.registration_country_id);
      return code ? [[row.team_id, code] as const] : [];
    }),
  );
}

type WelcomeCenterLocalRaceContext = {
  eligibleTeamIds: Set<string>;
  adjacentRaceCountryCodesByRiderId: Map<string, string[]>;
};

async function loadWelcomeCenterLocalRaceCountries(
  admin: SupabaseAdminClient,
  teamIds: string[],
  riderIds: string[],
): Promise<WelcomeCenterLocalRaceContext> {
  const result: WelcomeCenterLocalRaceContext = {
    eligibleTeamIds: new Set(),
    adjacentRaceCountryCodesByRiderId: new Map(),
  };
  if (!teamIds.length || !riderIds.length) return result;
  const [facilitiesResult, ridersResult] = await Promise.all([
    collectChunkedPaginatedRows<
      { team_id: string },
      { message: string },
      string
    >({
      values: teamIds,
      fetchPage: async (chunk, from, to) => {
        const query = await admin
          .from("team_infrastructures")
          .select("team_id")
          .in("team_id", chunk)
          .eq("infrastructure_code", "international_welcome_center")
          .gte("level", 3)
          .order("team_id", { ascending: true })
          .range(from, to)
          .returns<Array<{ team_id: string }>>();
        return { data: query.data, error: query.error };
      },
    }),
    collectChunkedPaginatedRows<
      { id: string; country_id: string },
      { message: string },
      string
    >({
      values: riderIds,
      fetchPage: async (chunk, from, to) => {
        const query = await admin
          .from("riders")
          .select("id,country_id")
          .in("id", chunk)
          .order("id", { ascending: true })
          .range(from, to)
          .returns<Array<{ id: string; country_id: string }>>();
        return { data: query.data, error: query.error };
      },
    }),
  ]);
  assertQuerySucceeded(
    facilitiesResult.error,
    "les Centres d’accueil internationaux",
  );
  assertQuerySucceeded(ridersResult.error, "les nationalités des coureurs");
  result.eligibleTeamIds = new Set(
    (facilitiesResult.data ?? []).map((row) => row.team_id),
  );
  if (!result.eligibleTeamIds.size) return result;

  const countryIds = unique(
    (ridersResult.data ?? []).map((row) => row.country_id),
  );
  if (!countryIds.length) return result;
  const adjacencyResult = await collectChunkedPaginatedRows<
    { country_id: string; adjacent_country_id: string },
    { message: string },
    string
  >({
    values: countryIds,
    fetchPage: async (chunk, from, to) => {
      const query = await admin
        .from("country_adjacencies")
        .select("country_id,adjacent_country_id")
        .in("country_id", chunk)
        .order("country_id", { ascending: true })
        .order("adjacent_country_id", { ascending: true })
        .range(from, to)
        .returns<Array<{
          country_id: string;
          adjacent_country_id: string;
        }>>();
      return { data: query.data, error: query.error };
    },
  });
  assertQuerySucceeded(adjacencyResult.error, "les pays adjacents");
  const adjacentIds = unique(
    (adjacencyResult.data ?? []).map((row) => row.adjacent_country_id),
  );
  const countriesResult = adjacentIds.length
    ? await collectChunkedPaginatedRows<
        { id: string; iso_alpha2: string },
        { message: string },
        string
      >({
        values: adjacentIds,
        fetchPage: async (chunk, from, to) => {
          const query = await admin
            .from("countries")
            .select("id,iso_alpha2")
            .in("id", chunk)
            .order("id", { ascending: true })
            .range(from, to)
            .returns<Array<{ id: string; iso_alpha2: string }>>();
          return { data: query.data, error: query.error };
        },
      })
    : emptyResult<{ id: string; iso_alpha2: string }>();
  assertQuerySucceeded(countriesResult.error, "les codes des pays adjacents");
  const codeById = new Map(
    (countriesResult.data ?? []).map((country) => [
      country.id,
      country.iso_alpha2,
    ]),
  );
  const adjacentByCountryId = new Map<string, string[]>();
  for (const adjacency of adjacencyResult.data ?? []) {
    const code = codeById.get(adjacency.adjacent_country_id);
    if (!code) continue;
    const codes = adjacentByCountryId.get(adjacency.country_id) ?? [];
    if (!codes.includes(code)) codes.push(code);
    adjacentByCountryId.set(adjacency.country_id, codes);
  }
  for (const rider of ridersResult.data ?? []) {
    result.adjacentRaceCountryCodesByRiderId.set(
      rider.id,
      adjacentByCountryId.get(rider.country_id) ?? [],
    );
  }
  return result;
}

function groupCalendarEngagedRiders(
  rows: CalendarEngagedRiderRow[],
  stageEquipmentRows: CalendarStageEquipmentEffectsRow[],
  specialAbilitiesByRiderId: Map<string, RiderSpecialAbility[]>,
  moraleByRiderId: ReadonlyMap<string, number>,
  riderMetadataById: Map<string, RiderCountryRow>,
  countryById: Map<string, CountryRow>,
  worldChampionshipTitlesByRiderId: Map<
    string,
    ActiveWorldChampionshipTitlesByDiscipline
  >,
  quadrennialChampionshipTitlesByRiderId: Map<string, ActiveQuadrennialChampionshipTitlesByDiscipline>,
  continentalChampionshipTitlesByRiderId: Map<
    string,
    ActiveContinentalChampionshipTitlesByDiscipline
  >,
  nationalInternationalEditionIds: ReadonlySet<string>,
  nationalJerseyDesignByCountryId: Awaited<
    ReturnType<typeof loadNationalFederationJerseyDesigns>
  >,
  nationalChampionshipTitlesByRiderId: Map<
    string,
    ActiveNationalChampionshipTitlesByDiscipline
  >,
  performancePreparationRows: RiderPerformancePreparationRow[],
  raceStaffEffects: RaceStaffEffects,
  teamSponsorVisuals: Map<string, RaceTeamSponsorVisual>,
  welcomeCenterLocalRaceContext: WelcomeCenterLocalRaceContext,
  federationInfrastructureLevelByCountryAndCode: ReadonlyMap<string, number>,
  technicalLaboratorySpecializationByCountryId: ReadonlyMap<
    string,
    string | null
  >,
  raceInfrastructureSpecializations: RaceInfrastructureSpecializations,
  teamRegistrationCountryCodes: ReadonlyMap<string, string>,
  fanClubRaceBoosts: ReadonlyMap<string, FanClubRaceBoost>,
  federationEquipmentEffectsByCountryId: ReadonlyMap<string, EquipmentEffects>,
) {
  const ridersByEditionId = new Map<
    string,
    RaceCalendarEdition["engagedRiders"]
  >();
  const preparationsByRiderId = new Map<
    string,
    RiderPerformancePreparationRow[]
  >();
  for (const preparation of performancePreparationRows) {
    const riderPreparations =
      preparationsByRiderId.get(preparation.rider_id) ?? [];
    riderPreparations.push(preparation);
    preparationsByRiderId.set(preparation.rider_id, riderPreparations);
  }
  const equipmentByEditionRider = new Map<
    string,
    Record<string, EquipmentEffects>
  >();
  const stageEquipmentChangesByEditionRider = new Map<string, Record<string, StageEquipmentChange>>();

  for (const row of stageEquipmentRows) {
    // Les montages par étape appartiennent au club. Le contrat national est
    // appliqué séparément et ne peut jamais être remplacé coureur par coureur.
    if (nationalInternationalEditionIds.has(row.race_edition_id)) continue;

    const key = row.race_edition_id + ":" + row.rider_id;
    const byStage = equipmentByEditionRider.get(key) ?? {};
    byStage[row.stage_id] = combineEquipmentEffectsWithStaff({
      values: Array.isArray(row.equipment_effects) ? row.equipment_effects : [],
      teamStaffEffects: raceStaffEffects.byTeamId.get(row.team_id),
      injuryPreventionPercentage:
        raceStaffEffects.injuryPreventionByRiderId.get(row.rider_id) ?? 0,
    });
    equipmentByEditionRider.set(key, byStage);
    const items = readStageEquipmentItems(Array.isArray(row.equipment_effects) ? row.equipment_effects : []);
    if (items.length > 0) {
      const changesByStage = stageEquipmentChangesByEditionRider.get(key) ?? {};
      changesByStage[row.stage_id] = {
        items,
        permanentEffects: combineEquipmentEffectsWithStaff({
          values: readPermanentStageEquipmentPayloads(Array.isArray(row.equipment_effects) ? row.equipment_effects : []),
          teamStaffEffects: raceStaffEffects.byTeamId.get(row.team_id),
          injuryPreventionPercentage: raceStaffEffects.injuryPreventionByRiderId.get(row.rider_id) ?? 0,
        }),
      };
      stageEquipmentChangesByEditionRider.set(key, changesByStage);
    }
  }

  for (const row of rows) {
    const riders = ridersByEditionId.get(row.race_edition_id) ?? [];
    const specialAbilities = specialAbilitiesByRiderId.get(row.rider_id) ?? [];
    const riderMetadata = riderMetadataById.get(row.rider_id);
    const usesNationalWorldModel = nationalInternationalEditionIds.has(
      row.race_edition_id,
    );
    const fanClubRaceBoost = usesNationalWorldModel
      ? null
      : (fanClubRaceBoosts.get(
          getFanClubRaceBoostKey(row.race_edition_id, row.team_id),
        ) ?? null);
    const nationalChampionships = nationalChampionshipTitlesByRiderId.get(
      row.rider_id,
    );
    const worldChampionships = worldChampionshipTitlesByRiderId.get(
      row.rider_id,
    );
    const continentalChampionships = continentalChampionshipTitlesByRiderId.get(
      row.rider_id,
    );
    const riderCountry = riderMetadata
      ? countryById.get(riderMetadata.country_id)
      : null;
    const nationalTeamJersey =
      usesNationalWorldModel && riderCountry
        ? createNationalTeamRiderJersey(
            riderCountry.iso_alpha2,
            nationalJerseyDesignByCountryId.get(riderMetadata!.country_id),
          )
        : null;
    const teamStaffEffects = usesNationalWorldModel
      ? undefined
      : raceStaffEffects.byTeamId.get(row.team_id);
    const teamSponsorVisual = usesNationalWorldModel
      ? undefined
      : teamSponsorVisuals.get(row.team_id);
    const equipmentEffects = combineEquipmentEffectsWithStaff({
      // Une sélection internationale utilise exclusivement le contrat de sa
      // fédération. Le matériel de club n'est jamais hérité ici.
      values: usesNationalWorldModel
        ? riderMetadata &&
          federationEquipmentEffectsByCountryId.has(riderMetadata.country_id)
          ? [
              federationEquipmentEffectsByCountryId.get(
                riderMetadata.country_id,
              ),
            ]
          : []
        : Array.isArray(row.equipment_effects)
          ? row.equipment_effects
          : [],
      teamStaffEffects,
      injuryPreventionPercentage: usesNationalWorldModel
        ? 0
        : (raceStaffEffects.injuryPreventionByRiderId.get(row.rider_id) ?? 0),
    });
    const equipmentEffectsByStageId = equipmentByEditionRider.get(
      row.race_edition_id + ":" + row.rider_id,
    );
    const stageEquipmentChangesByStageId = stageEquipmentChangesByEditionRider.get(
      row.race_edition_id + ":" + row.rider_id,
    );
    const nationalTechnicalLaboratoryLevel =
      usesNationalWorldModel && riderMetadata
        ? (federationInfrastructureLevelByCountryAndCode.get(
            `${riderMetadata.country_id}:national_technical_laboratory`,
          ) ?? 0)
        : 0;
    const nationalTechnicalLaboratoryCode = riderMetadata
      ? technicalLaboratorySpecializationByCountryId.get(
          riderMetadata.country_id,
        )
      : null;
    const nationalTechnicalLaboratorySpecialization =
      usesNationalWorldModel
        ? nationalTechnicalLaboratoryLevel >= 3 &&
          isNationalTechnicalLaboratorySpecializationCode(
            nationalTechnicalLaboratoryCode,
          )
          ? {
              code: nationalTechnicalLaboratoryCode,
              infrastructureLevel: nationalTechnicalLaboratoryLevel,
            }
          : null
        : (raceInfrastructureSpecializations.federalTechnicalLaboratory.get(
            row.team_id,
          ) ?? null);
    riders.push({
      id: row.rider_id,
      name: `${row.rider_first_name} ${row.rider_last_name}`,
      teamId:
        usesNationalWorldModel && riderMetadata
          ? riderMetadata.country_id
          : row.team_id,
      teamName:
        usesNationalWorldModel && riderCountry
          ? riderCountry.name
          : row.team_name,
      teamPrimaryColor:
        nationalTeamJersey?.primaryColor ??
        teamSponsorVisual?.primaryColor ??
        row.team_primary_color,
      teamSecondaryColor:
        nationalTeamJersey?.secondaryColor ??
        teamSponsorVisual?.secondaryColor ??
        row.team_secondary_color,
      ...(nationalTeamJersey
        ? { teamJersey: nationalTeamJersey }
        : teamSponsorVisual
          ? { teamJersey: teamSponsorVisual.jersey }
          : {}),
      avatarProfileKey: riderMetadata?.avatar_profile_key ?? null,
      avatarSeed: riderMetadata?.avatar_seed ?? null,
      nationalChampionships,
      worldChampionships,
      quadrennialChampionships: quadrennialChampionshipTitlesByRiderId.get(row.rider_id),
      continentalChampionships,
      age: Number(row.age),
      form: Number(row.form),
      morale: moraleByRiderId.get(row.rider_id) ?? 60,
      personalityKey: parseRiderPersonalityKey(riderMetadata?.personality_key),
      physiology:
        riderMetadata?.height_cm != null &&
        riderMetadata.weight_kg != null &&
        riderMetadata.baseline_weight_kg != null
          ? {
              heightCm: Number(riderMetadata.height_cm),
              weightKg: Number(riderMetadata.weight_kg),
              baselineWeightKg: Number(riderMetadata.baseline_weight_kg),
              physiologyVersion: Number(
                riderMetadata.physiology_version ?? 0,
              ),
            }
          : null,
      careerRaceDays: Number(riderMetadata?.career_race_days ?? 0),
      countryCode: riderCountry?.iso_alpha2 ?? null,
      ...(usesNationalWorldModel && riderMetadata
        ? {
            nationalTechnicalLabBonus:
              getFederationInfrastructureEffectPercentage(
                "national_technical_laboratory",
                federationInfrastructureLevelByCountryAndCode.get(
                  `${riderMetadata.country_id}:national_technical_laboratory`,
                ) ?? 0,
              ),
          }
        : {}),
      ...(usesNationalWorldModel
        ? {}
        : {
            localRaceCountryCodes:
              welcomeCenterLocalRaceContext.eligibleTeamIds.has(row.team_id)
                ? (welcomeCenterLocalRaceContext.adjacentRaceCountryCodesByRiderId.get(
                    row.rider_id,
                  ) ?? [])
                : [],
          }),
      role: usesNationalWorldModel ? "auto" : row.race_role,
      specialAbility: specialAbilities[0] ?? null,
      specialAbilities,
      performancePreparations: (
        preparationsByRiderId.get(row.rider_id) ?? []
      ).map((preparation) => ({
        type: preparation.preparation_type,
        bonusStartGameDay: Number(preparation.bonus_start_game_day),
        bonusEndGameDay: Number(preparation.bonus_end_game_day),
        ratingBonus: Number(preparation.rating_bonus),
      })),
      equipmentEffects,
      ...(equipmentEffectsByStageId ? { equipmentEffectsByStageId } : {}),
      ...(stageEquipmentChangesByStageId ? { stageEquipmentChangesByStageId } : {}),
      nationalTechnicalLaboratorySpecialization,
      mechanicalIncidentTimeReductionPct:
        teamStaffEffects?.incidentTimeReductionPercentage ?? 0,
      ...(usesNationalWorldModel
        ? {}
        : {
            weatherCenterSpecialization:
              raceInfrastructureSpecializations.weatherCenter.get(
                row.team_id,
              ) ?? null,
            indoorTrackSpecialization:
              raceInfrastructureSpecializations.indoorTrack.get(row.team_id) ??
              null,
            windTunnelSpecialization:
              raceInfrastructureSpecializations.windTunnel.get(row.team_id) ??
              null,
            welcomeCenterSpecialization:
              raceInfrastructureSpecializations.welcomeCenter.get(
                row.team_id,
              ) ?? null,
            federalMedicalNetworkEffects:
              raceInfrastructureSpecializations.federalMedicalNetwork.get(
                row.team_id,
              ) ?? null,
            teamRegistrationCountryCode:
              teamRegistrationCountryCodes.get(row.team_id) ?? null,
            ...(fanClubRaceBoost && fanClubRaceBoost.mobilizedSupporters > 0
              ? {
                  fanClubSupport: {
                    mobilizedSupporters:
                      fanClubRaceBoost.mobilizedSupporters,
                    fervor: fanClubRaceBoost.fervor,
                    ratingBoost: fanClubRaceBoost.ratingBoost,
                  },
                }
              : {}),
          }),
      ratings: {
        mountain: Number(row.mountain),
        hills: Number(row.hills),
        flat: Number(row.flat),
        timeTrial: Number(row.time_trial),
        cobbles: Number(row.cobbles),
        sprint: Number(row.sprint),
        acceleration: Number(row.acceleration),
        downhill: Number(row.downhill),
        endurance: Number(row.endurance),
        resistance: Number(row.resistance),
        recovery: Number(row.recovery),
        breakaway: Number(row.breakaway),
        prologue: Number(row.prologue),
      },
    });
    ridersByEditionId.set(row.race_edition_id, riders);
  }

  return ridersByEditionId;
}

function groupSpecialAbilities(rows: RiderSpecialAbilityRow[]) {
  const abilitiesByRiderId = new Map<string, RiderSpecialAbility[]>();

  for (const row of rows) {
    if (!isRiderSpecialAbility(row.ability_code)) continue;
    const abilities = abilitiesByRiderId.get(row.rider_id) ?? [];
    if (!abilities.includes(row.ability_code)) abilities.push(row.ability_code);
    abilitiesByRiderId.set(row.rider_id, abilities);
  }

  return abilitiesByRiderId;
}

function groupStages(
  rows: StageRow[],
  dayById: Map<string, SeasonDayRow>,
  segmentRows: StageSegmentRow[],
  reconnaissanceBonusesByStageId: Map<string, Record<string, number>>,
  gameYear: number,
  includeStageSegments = true,
) {
  const stagesByEditionId = new Map<string, RaceCalendarStage[]>();
  const segmentsByStageId = new Map<string, StageSegmentRow[]>();

  for (const segment of segmentRows) {
    const stageSegments = segmentsByStageId.get(segment.stage_id) ?? [];
    stageSegments.push(segment);
    segmentsByStageId.set(segment.stage_id, stageSegments);
  }

  for (const row of rows) {
    const day = dayById.get(row.season_day_id);

    if (!day) {
      continue;
    }

    const loadedSegments = (segmentsByStageId.get(row.id) ?? []).map(
      (segment) => {
        const prime = segment.stage_segment_primes[0];

        return {
          segmentNumber: segment.segment_number,
          distanceKm: Number(segment.distance_km),
          terrain: segment.terrain_type,
          averageGradientPct: Number(segment.average_gradient_pct),
          surface: segment.surface_type,
          prime: prime
            ? {
                type: prime.prime_type,
                category: prime.mountain_category,
                pointsScale: prime.points_scale,
              }
            : null,
        };
      },
    );
    const distanceKm = Number(row.distance_km);
    const segments = includeStageSegments
      ? ensureCompleteRaceSegments({
          segments: loadedSegments,
          distanceKm,
          profileType: row.profile_type,
          seed: row.id,
          includeTourPrimes: loadedSegments.some(
            (segment) => segment.prime !== null,
          ),
        })
      : [];
    const stage: RaceCalendarStage = {
      id: row.id,
      dayNumber: day.day_number,
      gameDayIndex: gameDayIndex(gameYear, day.day_number),
      stageNumber: row.stage_number,
      name: row.name,
      stageType: row.stage_type,
      status: row.status,
      profileType: resolveRaceProfileType(row.profile_type, segments),
      profileVariant: row.profile_variant ?? null,
      distanceKm,
      daySlot: isRaceDaySlot(row.day_slot) ? row.day_slot : "late",
      departureAt: row.departure_at,
      segments,
      reconnaissanceBonuses: reconnaissanceBonusesByStageId.get(row.id) ?? {},
    };
    const editionStages = stagesByEditionId.get(row.race_edition_id) ?? [];

    editionStages.push(stage);
    stagesByEditionId.set(row.race_edition_id, editionStages);
  }

  return stagesByEditionId;
}

function groupReconnaissanceBonuses(
  reconnaissances: StageReconnaissanceRow[],
  participants: StageReconnaissanceRiderRow[],
) {
  const ridersByMission = new Map<string, string[]>();
  for (const participant of participants) {
    const riders = ridersByMission.get(participant.reconnaissance_id) ?? [];
    riders.push(participant.rider_id);
    ridersByMission.set(participant.reconnaissance_id, riders);
  }
  const bonusesByStageId = new Map<string, Record<string, number>>();
  for (const reconnaissance of reconnaissances) {
    const stageBonuses = bonusesByStageId.get(reconnaissance.target_stage_id) ?? {};
    for (const riderId of ridersByMission.get(reconnaissance.id) ?? []) {
      stageBonuses[riderId] = Math.max(stageBonuses[riderId] ?? 0, Number(reconnaissance.bonus_points));
    }
    bonusesByStageId.set(reconnaissance.target_stage_id, stageBonuses);
  }
  return bonusesByStageId;
}

function groupStageRoleOverrides(rows: StageRoleOverrideRow[]) {
  const rolesByStageId = new Map<string, Record<string, RaceRole>>();

  for (const row of rows) {
    const stageRoles = rolesByStageId.get(row.stage_id) ?? {};
    stageRoles[row.rider_id] = row.race_role;
    rolesByStageId.set(row.stage_id, stageRoles);
  }

  return rolesByStageId;
}

function groupStageStrategies(rows: StageStrategyRow[]) {
  const strategiesByStageId = new Map<
    string,
    Record<string, RaceTeamStrategy>
  >();

  for (const row of rows) {
    const stageStrategies = strategiesByStageId.get(row.stage_id) ?? {};
    stageStrategies[row.team_id] = {
      teamId: row.team_id,
      objective: row.objective,
      collectivePosture: row.collective_posture,
      breakawayPolicy: row.breakaway_policy,
      chasePolicy: row.chase_policy,
      lieutenantRiderId: row.lieutenant_rider_id,
      dangerPacerRiderId: row.danger_pacer_rider_id,
      protectorRiderId: row.protector_rider_id,
      breakawayRiderId: row.breakaway_rider_id,
      attackOrders: row.attack_orders,
      sprintTrainOrder: readSprintTrainOrder(row.sprint_train_order),
    };
    strategiesByStageId.set(row.stage_id, stageStrategies);
  }

  return strategiesByStageId;
}

function groupStageTacticalBriefings(rows: StageTacticalBriefingRow[]) {
  const briefingsByStageId = new Map<
    string,
    Record<string, RaceTacticalBriefing>
  >();

  for (const row of rows) {
    const stageBriefings = briefingsByStageId.get(row.stage_id) ?? {};
    stageBriefings[row.team_id] = {
      teamId: row.team_id,
      primaryDoctrine: row.primary_doctrine,
      primaryRiderIds: row.primary_rider_ids ?? [],
      backupDoctrine: row.backup_doctrine,
      backupRiderIds: row.backup_rider_ids ?? [],
      centerLevel: Number(row.center_level_snapshot),
    };
    briefingsByStageId.set(row.stage_id, stageBriefings);
  }

  return briefingsByStageId;
}

function groupTimeTrialPlans(rows: TimeTrialPlanRow[]) {
  const plansByStageId = new Map<
    string,
    Record<string, TimeTrialRiderPlan>
  >();

  for (const row of rows) {
    const stagePlans = plansByStageId.get(row.stage_id) ?? {};
    stagePlans[row.rider_id] = {
      effortMode: row.effort_mode,
      relaySharePct:
        row.relay_share_pct === null ? null : Number(row.relay_share_pct),
    };
    plansByStageId.set(row.stage_id, stagePlans);
  }

  return plansByStageId;
}

const loadCachedStageSegmentBatch = compactDataCache(
  async (stageIdBatch: string[]): Promise<StageSegmentRow[]> => {
    const admin = createSupabaseAdminClient();
    const result = await collectPaginatedRows<
      StageSegmentRow,
      { message: string }
    >({
      fetchPage: async (from, to) => {
        const page = await admin
          .from("stage_segments")
          .select(
            `
              id,
              stage_id,
              segment_number,
              distance_km,
              terrain_type,
              surface_type,
              average_gradient_pct,
              stage_segment_primes (
                prime_type,
                mountain_category,
                points_scale
              )
            `,
          )
          .in("stage_id", stageIdBatch)
          .order("stage_id", { ascending: true })
          .order("segment_number", { ascending: true })
          .range(from, to)
          .returns<StageSegmentRow[]>();

        return {
          data: page.data,
          error: page.error,
        };
      },
    });

    if (result.error) {
      throw new Error(result.error.message);
    }

    return result.data;
  },
  // S4 Olympic stage IDs are preserved while their route changes in-place.
  ["race-calendar-stage-segments-v4-prime-placements"],
  {
    revalidate: 900,
    tags: ["race-calendar-stage-segments"],
  },
);

async function loadStageSegments(stageIds: string[]) {
  if (stageIds.length === 0) {
    return emptyResult<StageSegmentRow>();
  }

  const normalizedStageIds = [...new Set(stageIds)].sort();

  try {
    const batchRows = await Promise.all(
      chunkValues(normalizedStageIds).map((stageIdBatch) =>
        loadCachedStageSegmentBatch(stageIdBatch),
      ),
    );

    return {
      data: batchRows.flat(),
      error: null,
    };
  } catch (error) {
    return {
      data: [] as StageSegmentRow[],
      error: {
        message:
          error instanceof Error
            ? error.message
            : "Impossible de charger les segments de course.",
      },
    };
  }
}

function formatParisDate(date: Date) {
  const parts = new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Europe/Paris",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const partByType = new Map(parts.map((part) => [part.type, part.value]));

  return `${partByType.get("year")}-${partByType.get("month")}-${partByType.get("day")}`;
}

function unique(values: string[]) {
  return [...new Set(values)];
}

function groupBy<T>(
  rows: T[],
  keyForRow: (row: T) => string,
): Map<string, T[]> {
  const grouped = new Map<string, T[]>();
  for (const row of rows) {
    const key = keyForRow(row);
    grouped.set(key, [...(grouped.get(key) ?? []), row]);
  }
  return grouped;
}

const URL_SAFE_UUID_FILTER_CHUNK_SIZE = 40;
const RIDER_CONTEXT_RPC_CHUNK_SIZE = 500;
const RIDER_CONTEXT_RPC_CONCURRENCY = 4;

async function loadRaceCalendarRiderContext({
  supabase,
  admin,
  riderIds,
  gameYear,
}: {
  supabase: SupabaseServerClient;
  admin: SupabaseAdminClient;
  riderIds: string[];
  gameYear: number;
}) {
  if (riderIds.length === 0) {
    return createEmptyRaceCalendarRiderContext();
  }

  // Use the whole requested season, not today's date: past-stage replays and
  // preparations carried over from the previous season need the same bonuses.
  const minGameDay = gameSeasonDayBase(gameYear);
  const maxGameDay = minGameDay + gameSeasonDayCount(gameYear) - 1;
  const contextResult = await loadCompactRaceCalendarRiderContext(
    admin,
    riderIds,
    minGameDay,
    maxGameDay,
  );

  if (!contextResult.error) {
    return parseRaceCalendarRiderContext(contextResult.data);
  }

  // Le repli évite toute fenêtre de panne entre la migration Supabase et le
  // déploiement applicatif. Les petits lots restent sous les limites d'URL de
  // PostgREST, contrairement aux anciens lots de 100 UUID.
  console.warn(
    "La RPC compacte du contexte coureur est indisponible, repli par petits lots :",
    contextResult.error,
  );
  const [
    specialAbilitiesResult,
    riderCountriesResult,
    nationalChampionshipTitlesByRiderId,
    worldChampionshipTitlesByRiderId,
    quadrennialChampionshipTitlesByRiderId,
    continentalChampionshipTitlesByRiderId,
    performancePreparationsResult,
  ] = await Promise.all([
    collectChunkedPaginatedRows<
      RiderSpecialAbilityRow,
      { message: string },
      string
    >({
      values: riderIds,
      chunkSize: URL_SAFE_UUID_FILTER_CHUNK_SIZE,
      fetchPage: async (chunk, from, to) => {
        const result = await supabase
          .from("rider_special_abilities")
          .select("rider_id, ability_code")
          .in("rider_id", chunk)
          .order("rider_id", { ascending: true })
          .order("ability_code", { ascending: true })
          .range(from, to)
          .returns<RiderSpecialAbilityRow[]>();
        return { data: result.data, error: result.error };
      },
    }),
    collectChunkedPaginatedRows<RiderCountryRow, { message: string }, string>({
      values: riderIds,
      chunkSize: URL_SAFE_UUID_FILTER_CHUNK_SIZE,
      fetchPage: async (chunk, from, to) => {
        const result = await admin
          .from("riders")
          .select(
            "id, country_id, avatar_profile_key, avatar_seed, career_race_days, height_cm, weight_kg, baseline_weight_kg, physiology_version, personality_key",
          )
          .in("id", chunk)
          .order("id", { ascending: true })
          .range(from, to)
          .returns<RiderCountryRow[]>();
        return { data: result.data, error: result.error };
      },
    }),
    getActiveNationalChampionshipTitlesByDisciplineForRiders(
      supabase,
      riderIds,
    ).catch((error: unknown) => {
      console.error(
        "Impossible de charger les maillots de champions nationaux du calendrier :",
        error,
      );
      return new Map<string, ActiveNationalChampionshipTitlesByDiscipline>();
    }),
    getActiveWorldChampionshipTitlesByDisciplineForRiders(
      supabase,
      riderIds,
    ).catch((error: unknown) => {
      console.error(
        "Impossible de charger les maillots de champions du monde du calendrier :",
        error,
      );
      return new Map<string, ActiveWorldChampionshipTitlesByDiscipline>();
    }),
    getActiveQuadrennialChampionshipTitlesByDisciplineForRiders(supabase, riderIds).catch((error: unknown) => {
      console.error("Maillots des Jeux indisponibles :", error);
      return new Map<string, ActiveQuadrennialChampionshipTitlesByDiscipline>();
    }),
    getActiveContinentalChampionshipTitlesByDisciplineForRiders(
      supabase,
      riderIds,
    ).catch((error: unknown) => {
      console.error(
        "Impossible de charger les maillots de champions continentaux du calendrier :",
        error,
      );
      return new Map<
        string,
        ActiveContinentalChampionshipTitlesByDiscipline
      >();
    }),
    collectChunkedPaginatedRows<
      RiderPerformancePreparationRow,
      { message: string },
      string
    >({
      values: riderIds,
      chunkSize: URL_SAFE_UUID_FILTER_CHUNK_SIZE,
      fetchPage: async (chunk, from, to) => {
        const result = await admin
          .from("rider_performance_preparations")
          .select(
            "rider_id, preparation_type, bonus_start_game_day, bonus_end_game_day, rating_bonus",
          )
          .in("rider_id", chunk)
          .neq("status", "cancelled")
          .lte("bonus_start_game_day", maxGameDay)
          .gte("bonus_end_game_day", minGameDay)
          .order("rider_id", { ascending: true })
          .range(from, to)
          .returns<RiderPerformancePreparationRow[]>();
        return { data: result.data, error: result.error };
      },
    }),
  ]);

  assertQuerySucceeded(
    specialAbilitiesResult.error,
    "les capacités spéciales des coureurs engagés",
  );
  assertQuerySucceeded(
    riderCountriesResult.error,
    "les nationalités des coureurs engagés",
  );
  assertQuerySucceeded(
    performancePreparationsResult.error,
    "les bonus de préparation des coureurs engagés",
  );

  return {
    riderCountryRows: riderCountriesResult.data,
    specialAbilitiesByRiderId: groupSpecialAbilities(
      specialAbilitiesResult.data,
    ),
    performancePreparationRows: performancePreparationsResult.data,
    nationalChampionshipTitlesByRiderId,
    worldChampionshipTitlesByRiderId,
    quadrennialChampionshipTitlesByRiderId,
    continentalChampionshipTitlesByRiderId,
  };
}

async function loadCompactRaceCalendarRiderContext(
  admin: SupabaseAdminClient,
  riderIds: string[],
  minGameDay: number,
  maxGameDay: number,
) {
  const rows: RaceCalendarRiderContextRow[] = [];
  const riderIdChunks = chunkValues(riderIds, RIDER_CONTEXT_RPC_CHUNK_SIZE);

  for (const requestBatch of chunkValues(
    riderIdChunks,
    RIDER_CONTEXT_RPC_CONCURRENCY,
  )) {
    const results = await Promise.all(
      requestBatch.map(async (riderIdChunk) => {
        const result = await admin.rpc("get_race_calendar_rider_context", {
          p_rider_ids: riderIdChunk,
          p_min_game_day: minGameDay,
          p_max_game_day: maxGameDay,
          p_include_personality: true,
        });
        return {
          data: result.data as RaceCalendarRiderContextRow[] | null,
          error: result.error,
        };
      }),
    );
    const failedResult = results.find((result) => result.error);
    if (failedResult?.error) {
      return {
        data: [] as RaceCalendarRiderContextRow[],
        error: failedResult.error,
      };
    }
    rows.push(...results.flatMap((result) => result.data ?? []));
  }

  return { data: rows, error: null };
}

function createEmptyRaceCalendarRiderContext() {
  return {
    riderCountryRows: [] as RiderCountryRow[],
    specialAbilitiesByRiderId: new Map<string, RiderSpecialAbility[]>(),
    performancePreparationRows: [] as RiderPerformancePreparationRow[],
    nationalChampionshipTitlesByRiderId: new Map<
      string,
      ActiveNationalChampionshipTitlesByDiscipline
    >(),
    worldChampionshipTitlesByRiderId: new Map<
      string,
      ActiveWorldChampionshipTitlesByDiscipline
    >(),
    quadrennialChampionshipTitlesByRiderId: new Map<string, ActiveQuadrennialChampionshipTitlesByDiscipline>(),
    continentalChampionshipTitlesByRiderId: new Map<
      string,
      ActiveContinentalChampionshipTitlesByDiscipline
    >(),
  };
}

function parseRaceCalendarRiderContext(
  rows: RaceCalendarRiderContextRow[],
) {
  const context = createEmptyRaceCalendarRiderContext();
  const specialAbilityRows: RiderSpecialAbilityRow[] = [];

  for (const row of rows) {
    context.riderCountryRows.push({
      id: row.id,
      country_id: row.country_id,
      avatar_profile_key: row.avatar_profile_key,
      avatar_seed: row.avatar_seed,
      career_race_days: row.career_race_days,
      height_cm: row.height_cm,
      weight_kg: row.weight_kg,
      baseline_weight_kg: row.baseline_weight_kg,
      physiology_version: row.physiology_version,
      personality_key: row.personality_key,
    });

    if (Array.isArray(row.special_ability_codes)) {
      for (const abilityCode of row.special_ability_codes) {
        if (typeof abilityCode === "string") {
          specialAbilityRows.push({
            rider_id: row.id,
            ability_code: abilityCode,
          });
        }
      }
    }

    if (Array.isArray(row.performance_preparations)) {
      for (const value of row.performance_preparations) {
        const preparation = parsePerformancePreparation(value, row.id);
        if (preparation) {
          context.performancePreparationRows.push(preparation);
        }
      }
    }

    if (Array.isArray(row.championship_titles)) {
      for (const value of row.championship_titles) {
        const title = parseChampionshipTitle(value, row.id);
        if (title) addChampionshipTitleToContext(context, title);
      }
    }
  }

  context.specialAbilitiesByRiderId = groupSpecialAbilities(
    specialAbilityRows,
  );
  return context;
}

function parsePerformancePreparation(
  value: unknown,
  riderId: string,
): RiderPerformancePreparationRow | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  if (
    !isPerformancePreparationType(row.preparation_type) ||
    !Number.isFinite(row.bonus_start_game_day) ||
    !Number.isFinite(row.bonus_end_game_day) ||
    !Number.isFinite(row.rating_bonus)
  ) {
    return null;
  }

  return {
    rider_id: riderId,
    preparation_type: row.preparation_type,
    bonus_start_game_day: Number(row.bonus_start_game_day),
    bonus_end_game_day: Number(row.bonus_end_game_day),
    rating_bonus: Number(row.rating_bonus),
  };
}

function parseChampionshipTitle(
  value: unknown,
  riderId: string,
): RaceCalendarChampionshipTitleRow | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  if (typeof row.championship_type !== "string") return null;
  return {
    rider_id: riderId,
    championship_type: row.championship_type,
    country_code:
      typeof row.country_code === "string" ? row.country_code : null,
    country_name:
      typeof row.country_name === "string" ? row.country_name : null,
  };
}

function addChampionshipTitleToContext(
  context: ReturnType<typeof createEmptyRaceCalendarRiderContext>,
  title: RaceCalendarChampionshipTitleRow,
) {
  if (
    (title.championship_type === "road" ||
      title.championship_type === "time_trial") &&
    title.country_code &&
    title.country_name
  ) {
    const current =
      context.nationalChampionshipTitlesByRiderId.get(title.rider_id) ?? {};
    current[title.championship_type] = {
      riderId: title.rider_id,
      countryCode: title.country_code,
      countryName: title.country_name,
      championshipType: title.championship_type,
    };
    context.nationalChampionshipTitlesByRiderId.set(title.rider_id, current);
    return;
  }

  if (
    title.championship_type === "world_road" ||
    title.championship_type === "world_time_trial"
  ) {
    const discipline =
      title.championship_type === "world_time_trial" ? "time_trial" : "road";
    const current =
      context.worldChampionshipTitlesByRiderId.get(title.rider_id) ?? {};
    current[discipline] = {
      riderId: title.rider_id,
      countryCode: "",
      countryName: "Monde",
      championshipType: discipline,
    };
    context.worldChampionshipTitlesByRiderId.set(title.rider_id, current);
    return;
  }

  const gamesDiscipline = parseQuadrennialChampionshipType(title.championship_type);
  if (gamesDiscipline) {
    const titles = context.quadrennialChampionshipTitlesByRiderId.get(title.rider_id) ?? {};
    titles[gamesDiscipline] = { riderId: title.rider_id, championshipType: gamesDiscipline };
    context.quadrennialChampionshipTitlesByRiderId.set(title.rider_id, titles);
    return;
  }
  const continental = parseContinentalChampionshipTitleType(
    title.championship_type,
  );
  if (!continental) return;
  const current =
    context.continentalChampionshipTitlesByRiderId.get(title.rider_id) ?? {};
  current[continental.championshipType] = {
    riderId: title.rider_id,
    ...continental,
  };
  context.continentalChampionshipTitlesByRiderId.set(title.rider_id, current);
}

async function loadCalendarEngagedRiders(
  supabase: SupabaseServerClient,
  editionIds: string[],
  { isScoped }: { isScoped: boolean },
) {
  // Small, bounded scopes avoid re-sorting the whole season at every page.
  // UUID order matches the RPC's ORDER BY; pagination still retrieves every row.
  const targetedResult = await collectChunkedPaginatedRows<
    CalendarEngagedRiderRow,
    { message: string },
    string
  >({
    values: [...new Set(editionIds)].sort(),
    chunkSize: 10,
    maxConcurrency: 2,
    fetchPage: async (chunk, from, to) => {
      const result = await supabase
        .rpc("get_calendar_engaged_riders", {
          p_race_edition_ids: chunk,
        })
        .range(from, to);
      return {
        data: result.data as CalendarEngagedRiderRow[] | null,
        error: result.error,
      };
    },
  });
  if (!targetedResult.error) return targetedResult;

  // Déploiement sans coupure : tant que la migration n'est pas encore visible
  // dans le cache PostgREST, l'ancienne RPC reste utilisable. Le filtrage en
  // mémoire ne sert que de repli et disparaît dès que la RPC ciblée répond.
  console.warn(
    "La RPC ciblée des startlists est indisponible, repli temporaire :",
    targetedResult.error,
  );
  const fallbackResult = await collectPaginatedRows<
    CalendarEngagedRiderRow,
    { message: string }
  >({
    fetchPage: async (from, to) => {
      const result =
        isScoped && editionIds.length === 1
          ? await supabase
              .rpc("get_race_edition_engaged_riders", {
                p_race_edition_id: editionIds[0],
              })
              .range(from, to)
          : await supabase
              .rpc("get_active_calendar_engaged_riders")
              .range(from, to);
      return {
        data: result.data as CalendarEngagedRiderRow[] | null,
        error: result.error,
      };
    },
  });
  if (fallbackResult.error || !isScoped || editionIds.length === 1) {
    return fallbackResult;
  }

  const targetedEditionIds = new Set(editionIds);
  return {
    data: fallbackResult.data.filter((row) =>
      targetedEditionIds.has(row.race_edition_id),
    ),
    error: null,
  };
}

function emptyResult<T>() {
  return {
    data: [] as T[],
    error: null,
  };
}

function assertQuerySucceeded(
  error: { message: string } | null,
  subject: string,
): asserts error is null {
  if (error) {
    throw new Error(`Impossible de charger ${subject} : ${error.message}`);
  }
}
