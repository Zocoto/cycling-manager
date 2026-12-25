import "server-only";

import { parseRiderPersonalityKey, type RiderPersonalityKey } from "@/lib/game/rider-personalities";

import { getPublishedDevelopmentRaces, getSelectedDevelopmentRace } from "@/lib/game/development-result-highlights";
import { buildTourCheckpoints, type TourCheckpoint } from "@/lib/game/development-tour-standings";
import type { AmateurJerseyConfig } from "@/lib/amateur-team";
import { rankNationRidersByMetric } from "@/lib/game/nation-rider-ranking";
import {
  RIDER_RATING_AXES,
  getRiderSportingProfile,
  type RiderRatingKey,
  type RiderRatings,
} from "@/lib/game/rider-profile";
import {
  getRiderClimateProfile,
  type RiderClimateProfile,
} from "@/lib/game/race-weather";
import {
  getSpecialAbilityDefinition,
  type SpecialAbilityDefinition,
} from "@/lib/game/special-abilities";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { collectChunkedPaginatedRows } from "@/lib/supabase/pagination";
import type { NationalJerseyDraft } from "@/lib/game/national-jersey-preview";
import { loadNationalFederationJerseyDesignsByCountryCode } from "@/services/national-federation-jerseys";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

type DevelopmentContext = {
  directorId: string;
  teamId: string;
  seasonId: string;
  seasonName: string;
  gameYear: number;
  currentDayNumber: number;
  teamName: string;
  teamPrimaryColor: string;
  teamSecondaryColor: string;
  teamAccentColor: string;
  teamJerseyPattern: AmateurJerseyConfig["pattern"];
};

type AcademyRow = {
  id: string;
  team_id: string;
  joined_season_id: string;
  joined_day_number: number;
  country_id: string;
  first_name: string;
  last_name: string;
  birth_game_year: number;
  archetype: string;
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
  training_priority: string;
  native_special_ability_code: string | null;
  personality_key?: string | null;
  status: "active" | "recruited" | "promoted" | "free_agent";
  promotion_game_year: number | null;
  career_race_days: number;
};

type DevelopmentTeamRow = {
  id: string;
  team_id: string;
  season_id: string;
  display_name: string;
  jersey_pattern: AmateurJerseyConfig["pattern"];
  jersey_primary_color: string;
  jersey_secondary_color: string;
  jersey_accent_color: string;
  status: "active" | "completed";
  roster_locked_at: string;
};

type RosterRow = {
  development_team_id: string;
  academy_rider_id: string;
  race_number: number;
};

type CountryRow = {
  id: string;
  name: string;
  iso_alpha2: string;
};

type EditionRow = {
  id: string;
  season_id: string;
  slug: string;
  name: string;
  short_name: string;
  location_name: string;
  country_code: string;
  start_day_number: number;
  end_day_number: number;
  profile_type: DevelopmentRaceProfile;
  race_format: "one_day" | "stage_race";
  is_world_championship: boolean;
  competition_type:
    | "open"
    | "national_road"
    | "national_time_trial"
    | "continental_road"
    | "continental_time_trial"
    | "world_road"
    | "world_time_trial"
    | "nations_cup_junior";
  selection_mode: "manual" | "automatic";
  points_scale: "standard" | "national" | "piccolo" | "world";
  reward_pool: number | string;
  selection_minimum: number;
  selection_maximum: number;
  status: "planned" | "completed" | "cancelled";
  simulated_at: string | null;
};

type StageRow = {
  id: string;
  race_edition_id: string;
  stage_number: number;
  day_number: number;
  name: string;
  stage_type: "road" | "individual_time_trial";
  profile_type: DevelopmentRaceProfile;
  distance_km: number | string;
};

type RegistrationRow = {
  id: string;
  development_team_id: string;
  race_edition_id: string;
  status: "registered" | "completed" | "withdrawn";
};

type SelectionRow = {
  registration_id: string;
  academy_rider_id: string;
};

type FederationRegistrationRow = {
  race_edition_id: string;
  national_federation_junior_race_registration_riders: Array<{
    academy_rider_id: string;
  }>;
};

type StageParticipationRow = Pick<ResultRow,
  "race_edition_id" | "stage_id" | "result_scope" | "rider_name" | "rank"
> & { academy_rider_id: string };

type StandingsRow = ResultRow & { competitor_key: string };

type ResultRow = {
  id: string;
  race_edition_id: string;
  stage_id: string | null;
  result_scope: "stage" | "general";
  academy_rider_id: string | null;
  development_team_id: string | null;
  rider_name: string;
  team_name: string;
  country_code: string;
  rank: number;
  elapsed_time_seconds: number;
  gap_to_winner_seconds: number;
  points: number;
};

type JuniorChampionshipTitleRow = {
  academy_rider_id: string;
  title_level: "national" | "world";
  championship_type: "road" | "time_trial";
  country_code: string;
  won_at: string;
};

type AcademyCompetitionLinkRow = {
  academy_rider_id: string;
};

type PodiumProgressionRow = {
  race_edition_id: string;
  academy_rider_id: string;
  stage_number: number | null;
  final_rank: number;
  profile_type: DevelopmentRaceProfile;
  primary_rating_key: string;
  projected_rating_changes: Record<string, number | string>;
};

const PODIUM_PROGRESSION_SELECT =
  "race_edition_id, academy_rider_id, stage_number, final_rank, profile_type, primary_rating_key, projected_rating_changes";

export type DevelopmentRaceProfile =
  | "flat"
  | "sprint"
  | "hilly"
  | "mountain"
  | "cobbles"
  | "time_trial"
  | "mixed";

export type DevelopmentRider = {
  id: string;
  firstName: string;
  lastName: string;
  age: number;
  countryName: string;
  countryCode: string;
  profileKey: string;
  avatarSeed: string;
  potentialSteps: number;
  sportingProfile: string;
  nativeSpecialAbility: SpecialAbilityDefinition | null;
  personalityKey?: RiderPersonalityKey | null;
  ratings: RiderRatings;
  trainingPriority: string;
  status: AcademyRow["status"];
  promotionGameYear: number | null;
  careerRaceDays: number;
  seasonRaceDays?: number;
  projectedSeasonRaceDays?: number;
  raceNumber: number | null;
  championshipTitle: JuniorChampionshipTitle | null;
  proNationalCallup: boolean;
};

export type JuniorChampionshipTitle = {
  level: JuniorChampionshipTitleRow["title_level"];
  discipline: JuniorChampionshipTitleRow["championship_type"];
  countryCode: string;
  nationalDesign?: NationalJerseyDraft;
};

export type DevelopmentTeamIdentity = {
  id: string;
  displayName: string;
  status: DevelopmentTeamRow["status"];
  rosterLockedAt: string;
  jersey: AmateurJerseyConfig;
};

export type DevelopmentRaceStage = {
  id: string;
  number: number;
  dayNumber: number;
  name: string;
  stageType: StageRow["stage_type"];
  profileType: DevelopmentRaceProfile;
  distanceKm: number;
};

export type DevelopmentRace = {
  id: string;
  slug: string;
  name: string;
  shortName: string;
  locationName: string;
  countryCode: string;
  startDayNumber: number;
  endDayNumber: number;
  profileType: DevelopmentRaceProfile;
  raceFormat: EditionRow["race_format"];
  isWorldChampionship: boolean;
  competitionType: EditionRow["competition_type"];
  selectionMode: EditionRow["selection_mode"];
  pointsScale: EditionRow["points_scale"];
  rewardPool: number;
  selectionMinimum: number;
  selectionMaximum: number;
  status: EditionRow["status"];
  simulatedAt: string | null;
  publishedStageCount: number;
  bestOwnResult?: {
    rank: number;
    riderName: string;
    scope: "general" | "stage";
    stageNumber: number | null;
  } | null;
  stages: DevelopmentRaceStage[];
  registration: null | {
    id: string;
    status: RegistrationRow["status"];
    riderIds: string[];
  };
  canRegister: boolean;
};

export type DevelopmentRaceResult = {
  id: string;
  checkpoint?: TourCheckpoint;
  raceEditionId: string;
  stageId: string | null;
  scope: ResultRow["result_scope"];
  academyRiderId: string | null;
  developmentTeamId: string | null;
  riderName: string;
  teamName: string;
  countryCode: string;
  rank: number;
  elapsedTimeSeconds: number;
  gapToWinnerSeconds: number;
  points: number;
  podiumProgression: DevelopmentPodiumProgression | null;
};

export type DevelopmentPodiumProgression = {
  rank: number;
  profileType: DevelopmentRaceProfile;
  stageNumber: number | null;
  primaryRatingKey: RiderRatingKey;
  ratingChanges: Partial<Record<RiderRatingKey, number>>;
};

export type DevelopmentTeamOverview = {
  seasonId: string;
  seasonName: string;
  gameYear: number;
  currentDayNumber: number;
  seasonThreeCompetitionEnabled: boolean;
  creationWindowOpen: boolean;
  rosterEditable: boolean;
  expectedTeamName: string;
  defaultJersey: AmateurJerseyConfig;
  eligibleRiders: DevelopmentRider[];
  team: DevelopmentTeamIdentity | null;
  roster: DevelopmentRider[];
  races: DevelopmentRace[];
  results: DevelopmentRaceResult[];
  resultRiders?: Record<string, {
    profileKey: string;
    avatarSeed: string;
    age: number;
    jersey: AmateurJerseyConfig | null;
  }>;
  previousWinningRiderIds?: string[];
  statistics: {
    registrations: number;
    completedRaces: number;
    podiums: number;
    wins: number;
  };
};

export type DevelopmentTeamDataView =
  | "effectif"
  | "calendrier"
  | "resultats"
  | "maillot";

export type PublicDevelopmentTeam = {
  seasonName: string;
  gameYear: number;
  team: DevelopmentTeamIdentity;
  roster: DevelopmentRider[];
};

export type DevelopmentRiderProfile = DevelopmentRider & {
  teamId: string;
  currentDevelopmentTeam: DevelopmentTeamIdentity | null;
  climateProfile: RiderClimateProfile;
  history: Array<{
    seasonId: string;
    seasonName: string;
    gameYear: number;
    teamName: string;
    raceCount: number;
    wins: number;
    podiums: number;
  }>;
  results: Array<DevelopmentRaceResult & { raceName: string; stageName: string | null }>;
};

export function indexDevelopmentCalendarResults(
  rows: StageParticipationRow[],
  stages: Pick<StageRow, "id" | "stage_number">[],
) {
  const stageNumbers = new Map(stages.map((stage) => [stage.id, stage.stage_number]));
  const best = new Map<string, NonNullable<DevelopmentRace["bestOwnResult"]>>();
  for (const row of rows) {
    const stageNumber = row.stage_id ? stageNumbers.get(row.stage_id) : null;
    if (row.result_scope === "stage" && !stageNumber) continue;
    const previous = best.get(row.race_edition_id);
    // The final classification supersedes all stages, otherwise use the latest stage.
    const priority = stageNumber ?? Infinity;
    if (previous) {
      const previousPriority = previous.stageNumber ?? Infinity;
      if (priority < previousPriority || (priority === previousPriority && row.rank >= previous.rank)) continue;
    }
    best.set(row.race_edition_id, {
      rank: row.rank,
      riderName: row.rider_name,
      scope: row.result_scope,
      stageNumber: stageNumber ?? null,
    });
  }
  return best;
}

async function loadJuniorPodiumPortraits(
  admin: AdminClient,
  gameYear: number,
  selectedRace: DevelopmentRace | undefined,
  results: DevelopmentRaceResult[],
): Promise<NonNullable<DevelopmentTeamOverview["resultRiders"]>> {
  if (!selectedRace) return {};
  const podium = results.filter((row) =>
    row.raceEditionId === selectedRace.id && (row.rank <= 3 || (row.checkpoint?.rank ?? Infinity) <= 3) && row.academyRiderId,
  );
  const riderIds = unique(podium.flatMap((row) => row.academyRiderId ? [row.academyRiderId] : []));
  if (!riderIds.length) return {};
  const teamIds = unique(podium.flatMap((row) => row.developmentTeamId ? [row.developmentTeamId] : []));
  const [profiles, teams] = await Promise.all([
    admin.from("youth_academy_riders")
      .select("id, avatar_profile_key, avatar_seed, birth_game_year")
      .in("id", riderIds)
      .returns<Pick<AcademyRow, "id" | "avatar_profile_key" | "avatar_seed" | "birth_game_year">[]>(),
    teamIds.length
      ? admin.from("development_teams")
          .select("id, jersey_pattern, jersey_primary_color, jersey_secondary_color, jersey_accent_color")
          .in("id", teamIds)
          .returns<Pick<DevelopmentTeamRow, "id" | "jersey_pattern" | "jersey_primary_color" | "jersey_secondary_color" | "jersey_accent_color">[]>()
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (profiles.error || teams.error) console.warn("development_podium_portrait_unavailable");
  const jerseyByTeam = new Map((teams.data ?? []).map((team) => [team.id, developmentTeamJersey(team)]));
  const teamByRider = new Map(podium.map((row) => [row.academyRiderId, row.developmentTeamId]));
  return Object.fromEntries((profiles.data ?? []).map((profile) => [
    profile.id,
    {
      profileKey: profile.avatar_profile_key,
      avatarSeed: String(profile.avatar_seed),
      age: gameYear - profile.birth_game_year,
      jersey: jerseyByTeam.get(teamByRider.get(profile.id) ?? "") ?? null,
    },
  ]));
}

async function loadPreviousJuniorWinners(
  admin: AdminClient,
  roster: DevelopmentRider[],
  seasonId: string,
) {
  if (!roster.length) return [];
  const { data, error } = await admin.from("development_race_results")
    .select("academy_rider_id, development_race_editions!inner(season_id)")
    .in("academy_rider_id", roster.map((rider) => rider.id))
    .eq("result_scope", "general")
    .eq("rank", 1)
    .neq("development_race_editions.season_id", seasonId)
    .limit(1000)
    .returns<Array<{ academy_rider_id: string }>>();
  if (error || data.length === 1000) return undefined;
  return unique(data.map((row) => row.academy_rider_id));
}

export async function getDevelopmentTeamOverview(
  authUserId: string,
  view: DevelopmentTeamDataView = "effectif",
  initialRaceSlug?: string,
): Promise<DevelopmentTeamOverview | null> {
  const admin = createSupabaseAdminClient();
  const context = await loadContext(admin, authUserId);
  if (!context) return null;

  const [academyResult, teamResult, editionsResult] = await Promise.all([
    admin
      .from("youth_academy_riders")
      .select("*")
      .eq("team_id", context.teamId)
      .in("status", ["active", "recruited"])
      .order("last_name")
      .returns<AcademyRow[]>(),
    admin
      .from("development_teams")
      .select("*")
      .eq("team_id", context.teamId)
      .eq("season_id", context.seasonId)
      .maybeSingle<DevelopmentTeamRow>(),
    admin
      .from("development_race_editions")
      .select("*")
      .eq("season_id", context.seasonId)
      .neq("competition_type", "nations_cup_junior")
      .order("start_day_number")
      .returns<EditionRow[]>(),
  ]);
  assertQuery(academyResult.error, "les juniors éligibles");
  assertQuery(teamResult.error, "la Development Team");
  assertQuery(editionsResult.error, "les épreuves juniors");

  const academyRows = academyResult.data ?? [];
  const teamRow = teamResult.data;
  const editions = editionsResult.data ?? [];
  const academyCountryIds = unique(academyRows.map((rider) => rider.country_id));
  const academyIds = academyRows.map((rider) => rider.id);
  const loadRaceDays = view === "calendrier" && Boolean(teamRow) && academyIds.length > 0;
  const upcomingFederationEditionIds = loadRaceDays
    ? editions.filter((edition) =>
        edition.status === "planned" &&
        edition.end_day_number >= context.currentDayNumber &&
        (edition.competition_type.startsWith("world_") || edition.competition_type.startsWith("continental_")),
      ).map((edition) => edition.id)
    : [];
  const [countriesResult, stagesResult, titlesResult, callupsResult, raceDaysResult, federationRegistrationsResult] = await Promise.all([
    academyCountryIds.length
      ? admin
          .from("countries")
          .select("id, name, iso_alpha2")
          .in("id", academyCountryIds)
          .returns<CountryRow[]>()
      : Promise.resolve({ data: [] as CountryRow[], error: null }),
    editions.length
      ? admin
          .from("development_race_stages")
          .select("*")
          .in("race_edition_id", editions.map((edition) => edition.id))
          .order("stage_number")
          .returns<StageRow[]>()
      : Promise.resolve({ data: [] as StageRow[], error: null }),
    context.gameYear >= 3 && academyIds.length
      ? admin
          .from("junior_championship_titles")
          .select(
            "academy_rider_id, title_level, championship_type, country_code, won_at",
          )
          .eq("season_id", context.seasonId)
          .in("academy_rider_id", academyIds)
          .order("won_at", { ascending: false })
          .returns<JuniorChampionshipTitleRow[]>()
      : Promise.resolve({ data: [] as JuniorChampionshipTitleRow[], error: null }),
    context.gameYear >= 3 && academyIds.length
      ? admin
          .from("academy_competition_rider_links")
          .select("academy_rider_id")
          .eq("season_id", context.seasonId)
          .in("academy_rider_id", academyIds)
          .returns<AcademyCompetitionLinkRow[]>()
      : Promise.resolve({ data: [] as AcademyCompetitionLinkRow[], error: null }),
    loadRaceDays
      ? collectChunkedPaginatedRows<StageParticipationRow, { message: string }, string>({
          values: academyIds,
          fetchPage: async (riderIds, from, to) => {
            const result = await admin
              .from("development_race_results")
              .select("academy_rider_id, race_edition_id, stage_id, result_scope, rider_name, rank, development_race_editions!inner(season_id)")
              .eq("development_race_editions.season_id", context.seasonId)
              .in("academy_rider_id", riderIds)
              .order("id", { ascending: true })
              .range(from, to)
              .returns<StageParticipationRow[]>();
            return { data: result.data, error: result.error };
          },
        })
      : Promise.resolve(null),
    upcomingFederationEditionIds.length
      ? admin
          .from("national_federation_junior_race_registrations")
          .select("race_edition_id, national_federation_junior_race_registration_riders!inner(academy_rider_id)")
          .in("race_edition_id", upcomingFederationEditionIds)
          .eq("status", "registered")
          .in("national_federation_junior_race_registration_riders.academy_rider_id", academyIds)
          .abortSignal(AbortSignal.timeout(2_000))
          .returns<FederationRegistrationRow[]>()
      : Promise.resolve({ data: [] as FederationRegistrationRow[], error: null }),
  ]);
  assertQuery(countriesResult.error, "les nationalités des juniors");
  assertQuery(stagesResult.error, "les étapes juniors");
  assertQuery(titlesResult.error, "les titres juniors");
  assertQuery(callupsResult.error, "les renforts juniors des CN professionnels");

  const countriesById = new Map(
    (countriesResult.data ?? []).map((country) => [country.id, country]),
  );
  const academyCountryCodes = new Set(
    (countriesResult.data ?? []).map((country) => country.iso_alpha2),
  );
  const visibleEditions = editions.filter((edition) => {
    return (
      !edition.competition_type.startsWith("national_") ||
      academyCountryCodes.has(edition.country_code)
    );
  });
  let rosterRows: RosterRow[] = [];
  let registrationRows: RegistrationRow[] = [];
  let selectionRows: SelectionRow[] = [];
  let resultRows: StandingsRow[] = [];
  let progressionRows: PodiumProgressionRow[] = [];

  const publishedRaceDayStageIds = new Set<string>();
  if (teamRow) {
    // The calendar also links to an ongoing tour when our team did not enter.
    const activeTourIds = view === "calendrier" ? visibleEditions
      .filter((edition) => edition.race_format === "stage_race" && edition.status === "planned" &&
        edition.start_day_number <= context.currentDayNumber)
      .map((edition) => edition.id) : [];
    const [rosterResult, registrationsResult, publishedStages] = await Promise.all([
      admin
        .from("development_team_roster")
        .select("development_team_id, academy_rider_id, race_number")
        .eq("development_team_id", teamRow.id)
        .order("race_number")
        .returns<RosterRow[]>(),
      admin
        .from("development_race_registrations")
        .select("id, development_team_id, race_edition_id, status")
        .eq("development_team_id", teamRow.id)
        .returns<RegistrationRow[]>(),
      activeTourIds.length
        ? admin.from("development_race_results")
            .select("stage_id")
            .eq("result_scope", "stage")
            .eq("rank", 1)
            .in("race_edition_id", activeTourIds)
            .returns<Array<{ stage_id: string }>>()
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (publishedStages.error) console.warn("development_stage_calendar_unavailable");
    for (const stage of publishedStages.data ?? []) publishedRaceDayStageIds.add(stage.stage_id);
    assertQuery(rosterResult.error, "l’effectif de la Development Team");
    assertQuery(registrationsResult.error, "les inscriptions juniors");
    rosterRows = rosterResult.data ?? [];
    registrationRows = registrationsResult.data ?? [];

    if (registrationRows.length) {
      const selectionsResult = await admin
        .from("development_race_registration_riders")
        .select("registration_id, academy_rider_id")
        .in("registration_id", registrationRows.map((registration) => registration.id))
        .returns<SelectionRow[]>();
      assertQuery(selectionsResult.error, "les sélections juniors");
      selectionRows = selectionsResult.data ?? [];
    }
  }

  if (view === "resultats" && visibleEditions.length) {
    const visibleEditionIds = visibleEditions.map((edition) => edition.id);
    const completedEditionIds = visibleEditions
      .filter((edition) => edition.status === "completed")
      .map((edition) => edition.id);
    const [raceResults, progressionResult, stageProgressionResult] = await Promise.all([
      collectChunkedPaginatedRows<StandingsRow, { message: string }, string>({
        values: visibleEditionIds,
        fetchPage: async (editionIdChunk, from, to) => {
          const result = await admin
            .from("development_race_results")
            .select("id, race_edition_id, stage_id, result_scope, competitor_key, academy_rider_id, development_team_id, rider_name, team_name, country_code, rank, elapsed_time_seconds, gap_to_winner_seconds, points")
            .in("race_edition_id", editionIdChunk)
            .order("race_edition_id", { ascending: true })
            .order("result_scope", { ascending: true })
            .order("rank", { ascending: true })
            .order("id", { ascending: true })
            .range(from, to)
            .returns<StandingsRow[]>();
          return { data: result.data, error: result.error };
        },
      }),
      completedEditionIds.length
        ? admin
            .from("development_race_podium_progression")
            .select(PODIUM_PROGRESSION_SELECT)
            .in("race_edition_id", completedEditionIds)
            .is("stage_number", null)
            .returns<PodiumProgressionRow[]>()
        : Promise.resolve({
            data: [] as PodiumProgressionRow[],
            error: null,
          }),
      admin
        .from("development_race_podium_progression")
        .select(`${PODIUM_PROGRESSION_SELECT}, youth_academy_riders!inner(team_id)`)
        .in("race_edition_id", visibleEditionIds)
        .not("stage_number", "is", null)
        .eq("youth_academy_riders.team_id", context.teamId)
        .returns<PodiumProgressionRow[]>(),
    ]);
    assertQuery(raceResults.error, "les classements juniors");
    assertQuery(
      progressionResult.error ?? stageProgressionResult.error,
      "les progressions acquises sur les podiums juniors",
    );
    resultRows = raceResults.data;
    progressionRows = [
      ...(progressionResult.data ?? []),
      ...(stageProgressionResult.data ?? []),
    ];
  }

  const raceNumberByRiderId = new Map(
    rosterRows.map((row) => [row.academy_rider_id, row.race_number]),
  );
  const titleByRiderId = await indexJuniorTitles(titlesResult.data ?? []);
  const proCallupRiderIds = new Set(
    (callupsResult.data ?? []).map((link) => link.academy_rider_id),
  );
  const riddenStageIdsByRiderId = new Map<string, Set<string>>();
  if (raceDaysResult?.error) {
    console.warn("development_race_days_unavailable");
  } else {
    for (const row of raceDaysResult?.data ?? []) {
      if (row.result_scope !== "stage" || !row.stage_id) continue;
      const ridden = riddenStageIdsByRiderId.get(row.academy_rider_id) ?? new Set<string>();
      ridden.add(row.stage_id);
      riddenStageIdsByRiderId.set(row.academy_rider_id, ridden);
      publishedRaceDayStageIds.add(row.stage_id);
    }
  }
  const stagesByEditionId = groupBy(
    stagesResult.data ?? [],
    (stage) => stage.race_edition_id,
  );
  if (federationRegistrationsResult.error) {
    console.warn("development_race_day_projection_unavailable");
  }
  const remainingStagesByRiderId = raceDaysResult && !raceDaysResult.error && !federationRegistrationsResult.error
    ? getRemainingDevelopmentStagesByRider({
        currentDayNumber: context.currentDayNumber,
        editions,
        stagesByEditionId,
        registrations: registrationRows,
        selections: selectionRows,
        federationRegistrations: federationRegistrationsResult.data ?? [],
        publishedStageIds: publishedRaceDayStageIds,
      })
    : null;
  const riders = academyRows.map((rider) => {
    const seasonRaceDays = raceDaysResult && !raceDaysResult.error
      ? riddenStageIdsByRiderId.get(rider.id)?.size ?? 0
      : undefined;
    return {
      ...toDevelopmentRider(
        rider,
        countriesById.get(rider.country_id),
        context.gameYear,
        raceNumberByRiderId.get(rider.id) ?? null,
        titleByRiderId.get(rider.id) ?? null,
        proCallupRiderIds.has(rider.id),
      ),
      seasonRaceDays,
      projectedSeasonRaceDays: seasonRaceDays !== undefined && remainingStagesByRiderId
        ? seasonRaceDays + (remainingStagesByRiderId.get(rider.id)?.size ?? 0)
        : undefined,
    };
  });
  const riderById = new Map(riders.map((rider) => [rider.id, rider]));
  const roster = rosterRows.flatMap((row) => {
    const rider = riderById.get(row.academy_rider_id);
    return rider ? [{ ...rider, raceNumber: row.race_number }] : [];
  });
  const selectionsByRegistrationId = groupBy(
    selectionRows,
    (selection) => selection.registration_id,
  );
  const registrationByEditionId = new Map(
    registrationRows.map((registration) => [registration.race_edition_id, registration]),
  );
  for (const result of resultRows) {
    if (result.result_scope === "stage" && result.stage_id) publishedRaceDayStageIds.add(result.stage_id);
  }
  const calendarResults = indexDevelopmentCalendarResults(raceDaysResult?.data ?? [], stagesResult.data ?? []);
  const races = visibleEditions.map((edition): DevelopmentRace => {
    const registration = registrationByEditionId.get(edition.id);
    return {
      id: edition.id,
      slug: edition.slug,
      name: edition.name,
      shortName: edition.short_name,
      locationName: edition.location_name,
      countryCode: edition.country_code,
      startDayNumber: edition.start_day_number,
      endDayNumber: edition.end_day_number,
      profileType: edition.profile_type,
      raceFormat: edition.race_format,
      isWorldChampionship: edition.is_world_championship,
      competitionType: edition.competition_type,
      selectionMode: edition.selection_mode,
      pointsScale: edition.points_scale,
      rewardPool: Number(edition.reward_pool),
      selectionMinimum: edition.selection_minimum,
      selectionMaximum: edition.selection_maximum,
      status: edition.status,
      simulatedAt: edition.simulated_at,
      bestOwnResult: calendarResults.get(edition.id) ?? null,
      publishedStageCount: (stagesByEditionId.get(edition.id) ?? []).filter(
        (stage) => publishedRaceDayStageIds.has(stage.id),
      ).length,
      stages: (stagesByEditionId.get(edition.id) ?? []).map(toDevelopmentStage),
      registration: registration
        ? {
            id: registration.id,
            status: registration.status,
            riderIds: (selectionsByRegistrationId.get(registration.id) ?? []).map(
              (selection) => selection.academy_rider_id,
            ),
          }
        : null,
      canRegister: Boolean(
        teamRow &&
          teamRow.status === "active" &&
          edition.status === "planned" &&
          context.currentDayNumber < edition.start_day_number &&
          edition.selection_mode === "manual",
        ),
    };
  });
  const stageNumberById = new Map(
    (stagesResult.data ?? []).map((stage) => [stage.id, stage.stage_number]),
  );
  const progressionByResultKey =
    indexDevelopmentPodiumProgressions(progressionRows);
  const results = resultRows.map((row) =>
    toDevelopmentResult(
      row,
      getResultPodiumProgression(
        row,
        progressionByResultKey,
        row.stage_id ? stageNumberById.get(row.stage_id) : undefined,
      ),
    ),
  );
  const selectedRace = results.length
    ? getSelectedDevelopmentRace(getPublishedDevelopmentRaces(races, results), initialRaceSlug)
    : undefined;
  if (selectedRace?.raceFormat === "stage_race") {
    const checkpoints = buildTourCheckpoints(selectedRace, resultRows);
    for (const result of results) {
      const checkpoint = checkpoints.get(result.id);
      if (checkpoint) result.checkpoint = checkpoint;
    }
  }
  const [resultRiders, previousWinningRiderIds] = view === "resultats" && results.length
    ? await Promise.all([
        loadJuniorPodiumPortraits(admin, context.gameYear, selectedRace, results),
        loadPreviousJuniorWinners(admin, roster, context.seasonId),
      ])
    : [undefined, undefined];
  const ownFinalResults = results.filter(
    (result) =>
      result.scope === "general" && result.developmentTeamId === teamRow?.id,
  );
  let podiumCount = ownFinalResults.filter((result) => result.rank <= 3).length;
  let winCount = ownFinalResults.filter((result) => result.rank === 1).length;
  if (view !== "resultats" && teamRow) {
    const [podiumsResult, winsResult] = await Promise.all([
      admin
        .from("development_race_results")
        .select("id", { count: "exact", head: true })
        .eq("development_team_id", teamRow.id)
        .eq("result_scope", "general")
        .lte("rank", 3),
      admin
        .from("development_race_results")
        .select("id", { count: "exact", head: true })
        .eq("development_team_id", teamRow.id)
        .eq("result_scope", "general")
        .eq("rank", 1),
    ]);
    assertQuery(podiumsResult.error, "le total des podiums juniors");
    assertQuery(winsResult.error, "le total des victoires juniors");
    podiumCount = podiumsResult.count ?? 0;
    winCount = winsResult.count ?? 0;
  }

  return {
    seasonId: context.seasonId,
    seasonName: context.seasonName,
    gameYear: context.gameYear,
    currentDayNumber: context.currentDayNumber,
    seasonThreeCompetitionEnabled: context.gameYear >= 3,
    creationWindowOpen: context.currentDayNumber >= 1 && context.currentDayNumber <= 7,
    rosterEditable: context.currentDayNumber >= 1 && context.currentDayNumber <= 7,
    expectedTeamName: `${context.teamName.trim()} Dev Team`,
    defaultJersey: {
      pattern: context.teamJerseyPattern,
      primaryColor: context.teamPrimaryColor,
      secondaryColor: context.teamSecondaryColor,
      accentColor: context.teamAccentColor,
    },
    eligibleRiders: rankNationRidersByMetric(riders, "overall"),
    team: teamRow ? toDevelopmentTeamIdentity(teamRow) : null,
    roster,
    races,
    results,
    resultRiders,
    previousWinningRiderIds,
    statistics: {
      registrations: registrationRows.filter(
        (registration) => registration.status !== "withdrawn",
      ).length,
      completedRaces: races.filter((race) => race.status === "completed").length,
      podiums: podiumCount,
      wins: winCount,
    },
  };
}

export async function getDevelopmentRiderProfile(
  authUserId: string,
  academyRiderId: string,
): Promise<DevelopmentRiderProfile | null> {
  const admin = createSupabaseAdminClient();
  const context = await loadContext(admin, authUserId);
  if (!context) return null;

  const rosterResult = await admin
    .from("development_team_roster")
    .select("development_team_id, academy_rider_id, race_number")
    .eq("academy_rider_id", academyRiderId)
    .returns<RosterRow[]>();
  assertQuery(rosterResult.error, "l’historique Development Team du junior");
  const rosterRows = rosterResult.data ?? [];
  if (!rosterRows.length) return null;

  const teamResult = await admin
    .from("development_teams")
    .select("*")
    .in("id", unique(rosterRows.map((row) => row.development_team_id)))
    .order("created_at", { ascending: false })
    .returns<DevelopmentTeamRow[]>();
  assertQuery(teamResult.error, "les équipes juniors du coureur");
  const teamRows = teamResult.data ?? [];
  if (!teamRows.length) return null;

  const riderResult = await admin
    .from("youth_academy_riders")
    .select("*")
    .eq("id", academyRiderId)
    .maybeSingle<AcademyRow>();
  assertQuery(riderResult.error, "la fiche du junior");
  if (!riderResult.data) return null;

  const seasonIds = unique(teamRows.map((team) => team.season_id));
  const [
    countryResult,
    seasonsResult,
    resultRowsResult,
    titlesResult,
    callupResult,
  ] = await Promise.all([
    admin
      .from("countries")
      .select("id, name, iso_alpha2")
      .eq("id", riderResult.data.country_id)
      .maybeSingle<CountryRow>(),
    admin
      .from("seasons")
      .select("id, name, game_year")
      .in("id", seasonIds)
      .returns<Array<{ id: string; name: string; game_year: number }>>(),
    admin
      .from("development_race_results")
      .select("*")
      .eq("academy_rider_id", academyRiderId)
      .order("created_at", { ascending: false })
      .returns<ResultRow[]>(),
    context.gameYear >= 3
      ? admin
          .from("junior_championship_titles")
          .select(
            "academy_rider_id, title_level, championship_type, country_code, won_at",
          )
          .eq("season_id", context.seasonId)
          .eq("academy_rider_id", academyRiderId)
          .order("won_at", { ascending: false })
          .returns<JuniorChampionshipTitleRow[]>()
      : Promise.resolve({ data: [] as JuniorChampionshipTitleRow[], error: null }),
    context.gameYear >= 3
      ? admin
          .from("academy_competition_rider_links")
          .select("academy_rider_id")
          .eq("season_id", context.seasonId)
          .eq("academy_rider_id", academyRiderId)
          .returns<AcademyCompetitionLinkRow[]>()
      : Promise.resolve({ data: [] as AcademyCompetitionLinkRow[], error: null }),
  ]);
  assertQuery(countryResult.error, "la nationalité du junior");
  assertQuery(seasonsResult.error, "les saisons juniors");
  assertQuery(resultRowsResult.error, "les résultats du junior");
  assertQuery(titlesResult.error, "les titres du junior");
  assertQuery(callupResult.error, "la sélection du junior en CN professionnel");

  const resultRows = resultRowsResult.data ?? [];
  const editionIds = unique(resultRows.map((result) => result.race_edition_id));
  const stageIds = unique(
    resultRows.flatMap((result) => (result.stage_id ? [result.stage_id] : [])),
  );
  const progressionQuery = admin
    .from("development_race_podium_progression")
    .select(PODIUM_PROGRESSION_SELECT)
    .eq("academy_rider_id", academyRiderId)
    .in("race_edition_id", editionIds);
  const visibleProgressionQuery = riderResult.data.team_id === context.teamId
    ? progressionQuery
    : progressionQuery.is("stage_number", null);
  const [editionsResult, stagesResult, progressionResult] = await Promise.all([
    editionIds.length
      ? admin
          .from("development_race_editions")
          .select("id, name, season_id")
          .in("id", editionIds)
          .returns<Array<{ id: string; name: string; season_id: string }>>()
      : Promise.resolve({ data: [] as Array<{ id: string; name: string; season_id: string }>, error: null }),
    stageIds.length
      ? admin
          .from("development_race_stages")
          .select("id, name, stage_number")
          .in("id", stageIds)
          .returns<Array<Pick<StageRow, "id" | "name" | "stage_number">>>()
      : Promise.resolve({
          data: [] as Array<Pick<StageRow, "id" | "name" | "stage_number">>,
          error: null,
        }),
    editionIds.length
      ? visibleProgressionQuery.returns<PodiumProgressionRow[]>()
      : Promise.resolve({
          data: [] as PodiumProgressionRow[],
          error: null,
        }),
  ]);
  assertQuery(editionsResult.error, "les courses du palmarès junior");
  assertQuery(stagesResult.error, "les étapes du palmarès junior");
  assertQuery(
    progressionResult.error,
    "la progression acquise sur les podiums juniors",
  );

  const country = countryResult.data;
  const currentRoster = rosterRows.find(
    (row) =>
      row.development_team_id ===
      teamRows.find((team) => team.season_id === context.seasonId)?.id,
  );
  const rider = toDevelopmentRider(
    riderResult.data,
    country ?? undefined,
    context.gameYear,
    currentRoster?.race_number ?? null,
    (await indexJuniorTitles(titlesResult.data ?? [])).get(academyRiderId) ?? null,
    Boolean(callupResult.data?.length),
  );
  const seasonById = new Map(
    (seasonsResult.data ?? []).map((season) => [season.id, season]),
  );
  const editionById = new Map(
    (editionsResult.data ?? []).map((edition) => [edition.id, edition]),
  );
  const stageById = new Map(
    (stagesResult.data ?? []).map((stage) => [stage.id, stage]),
  );
  const progressionByResultKey = indexDevelopmentPodiumProgressions(
    progressionResult.data ?? [],
  );
  const resultDtos = resultRows.map((result) => {
    const stage = result.stage_id ? stageById.get(result.stage_id) : undefined;
    return {
      ...toDevelopmentResult(
        result,
        getResultPodiumProgression(
          result,
          progressionByResultKey,
          stage?.stage_number,
        ),
      ),
      raceName: editionById.get(result.race_edition_id)?.name ?? "Épreuve junior",
      stageName: stage?.name ?? null,
    };
  });

  return {
    ...rider,
    teamId: riderResult.data.team_id,
    currentDevelopmentTeam:
      teamRows.find((team) => team.season_id === context.seasonId)
        ? toDevelopmentTeamIdentity(
            teamRows.find((team) => team.season_id === context.seasonId)!,
          )
        : null,
    climateProfile: getRiderClimateProfile({
      riderId: rider.id,
      countryCode: rider.countryCode,
    }),
    history: teamRows
      .map((team) => {
        const season = seasonById.get(team.season_id);
        const seasonEditionIds = new Set(
          (editionsResult.data ?? [])
            .filter((edition) => edition.season_id === team.season_id)
            .map((edition) => edition.id),
        );
        const seasonResults = resultDtos.filter(
          (result) =>
            result.scope === "general" && seasonEditionIds.has(result.raceEditionId),
        );
        return {
          seasonId: team.season_id,
          seasonName: season?.name ?? `Saison ${season?.game_year ?? "—"}`,
          gameYear: season?.game_year ?? 0,
          teamName: team.display_name,
          raceCount: seasonResults.length,
          wins: seasonResults.filter((result) => result.rank === 1).length,
          podiums: seasonResults.filter((result) => result.rank <= 3).length,
        };
      })
      .sort((left, right) => right.gameYear - left.gameYear),
    results: resultDtos,
  };
}


export async function getPublicDevelopmentTeam(
  teamIdentifier: string,
): Promise<PublicDevelopmentTeam | null> {
  const teamId = teamIdentifier.trim().toLowerCase();
  if (!isUuid(teamId)) return null;

  const admin = createSupabaseAdminClient();
  const seasonResult = await admin
    .from("seasons")
    .select("id, name, game_year")
    .eq("status", "active")
    .maybeSingle<{ id: string; name: string; game_year: number }>();
  assertQuery(seasonResult.error, "la saison active de la Development Team");
  if (!seasonResult.data) return null;
  const season = seasonResult.data;

  const teamResult = await admin
    .from("development_teams")
    .select("*")
    .eq("team_id", teamId)
    .eq("season_id", season.id)
    .maybeSingle<DevelopmentTeamRow>();
  assertQuery(teamResult.error, "la Development Team publique");
  if (!teamResult.data) return null;

  const rosterResult = await admin
    .from("development_team_roster")
    .select("development_team_id, academy_rider_id, race_number")
    .eq("development_team_id", teamResult.data.id)
    .order("race_number")
    .returns<RosterRow[]>();
  assertQuery(rosterResult.error, "l’effectif public de la Development Team");
  const rosterRows = rosterResult.data ?? [];
  if (!rosterRows.length) {
    return {
      seasonName: season.name,
      gameYear: season.game_year,
      team: toDevelopmentTeamIdentity(teamResult.data),
      roster: [],
    };
  }

  const academyResult = await admin
    .from("youth_academy_riders")
    .select("*")
    .in("id", rosterRows.map((row) => row.academy_rider_id))
    .in("status", ["active", "recruited"])
    .returns<AcademyRow[]>();
  assertQuery(academyResult.error, "les juniors publics de la Development Team");
  const academyRows = academyResult.data ?? [];
  const countryIds = unique(academyRows.map((rider) => rider.country_id));
  const [countriesResult, titlesResult, callupsResult] = await Promise.all([
    countryIds.length
      ? admin
          .from("countries")
          .select("id, name, iso_alpha2")
          .in("id", countryIds)
          .returns<CountryRow[]>()
      : Promise.resolve({ data: [] as CountryRow[], error: null }),
    season.game_year >= 3
      ? admin
          .from("junior_championship_titles")
          .select(
            "academy_rider_id, title_level, championship_type, country_code, won_at",
          )
          .eq("season_id", season.id)
          .in("academy_rider_id", rosterRows.map((row) => row.academy_rider_id))
          .order("won_at", { ascending: false })
          .returns<JuniorChampionshipTitleRow[]>()
      : Promise.resolve({ data: [] as JuniorChampionshipTitleRow[], error: null }),
    season.game_year >= 3
      ? admin
          .from("academy_competition_rider_links")
          .select("academy_rider_id")
          .eq("season_id", season.id)
          .in("academy_rider_id", rosterRows.map((row) => row.academy_rider_id))
          .returns<AcademyCompetitionLinkRow[]>()
      : Promise.resolve({ data: [] as AcademyCompetitionLinkRow[], error: null }),
  ]);
  assertQuery(countriesResult.error, "les nationalités de la Development Team");
  assertQuery(titlesResult.error, "les titres publics de la Development Team");
  assertQuery(callupsResult.error, "les renforts publics des CN professionnels");

  const academyById = new Map(academyRows.map((rider) => [rider.id, rider]));
  const countryById = new Map(
    (countriesResult.data ?? []).map((country) => [country.id, country]),
  );
  const titleByRiderId = await indexJuniorTitles(titlesResult.data ?? []);
  const proCallupRiderIds = new Set(
    (callupsResult.data ?? []).map((link) => link.academy_rider_id),
  );

  return {
    seasonName: season.name,
    gameYear: season.game_year,
    team: toDevelopmentTeamIdentity(teamResult.data),
    roster: rosterRows.flatMap((roster) => {
      const rider = academyById.get(roster.academy_rider_id);
      return rider
        ? [
            toDevelopmentRider(
              rider,
              countryById.get(rider.country_id),
              season.game_year,
              roster.race_number,
              titleByRiderId.get(rider.id) ?? null,
              proCallupRiderIds.has(rider.id),
            ),
          ]
        : [];
    }),
  };
}
function toDevelopmentRider(
  rider: AcademyRow,
  country: CountryRow | undefined,
  gameYear: number,
  raceNumber: number | null,
  championshipTitle: JuniorChampionshipTitle | null = null,
  proNationalCallup = false,
): DevelopmentRider {
  const ratings = scaleYouthRatings(rider);
  return {
    id: rider.id,
    firstName: rider.first_name,
    lastName: rider.last_name,
    age: gameYear - rider.birth_game_year,
    countryName: country?.name ?? "Pays inconnu",
    countryCode: country?.iso_alpha2 ?? "--",
    profileKey: rider.avatar_profile_key,
    avatarSeed: String(rider.avatar_seed),
    potentialSteps: rider.potential_steps,
    sportingProfile: getRiderSportingProfile(ratings),
    nativeSpecialAbility: getSpecialAbilityDefinition(
      rider.native_special_ability_code,
    ),
    personalityKey: parseRiderPersonalityKey(rider.personality_key),
    ratings,
    trainingPriority: rider.training_priority,
    status: rider.status,
    promotionGameYear: rider.promotion_game_year,
    careerRaceDays: Math.max(0, Number(rider.career_race_days) || 0),
    raceNumber,
    championshipTitle,
    proNationalCallup,
  };
}

function scaleYouthRatings(row: AcademyRow): RiderRatings {
  return {
    mountain: scaleRating(row.mountain),
    hills: scaleRating(row.hills),
    flat: scaleRating(row.flat),
    timeTrial: scaleRating(row.time_trial),
    cobbles: scaleRating(row.cobbles),
    sprint: scaleRating(row.sprint),
    acceleration: scaleRating(row.acceleration),
    downhill: scaleRating(row.downhill),
    endurance: scaleRating(row.endurance),
    resistance: scaleRating(row.resistance),
    recovery: scaleRating(row.recovery),
    breakaway: scaleRating(row.breakaway),
    prologue: scaleRating(row.prologue),
  };
}

function scaleRating(value: number | string) {
  return Math.min(100, Math.max(0, Math.round(34 + Number(value) * 8)));
}

function developmentTeamJersey(row: Pick<
  DevelopmentTeamRow, "jersey_pattern" | "jersey_primary_color" | "jersey_secondary_color" | "jersey_accent_color"
>): AmateurJerseyConfig {
  return {
    pattern: row.jersey_pattern,
    primaryColor: row.jersey_primary_color,
    secondaryColor: row.jersey_secondary_color,
    accentColor: row.jersey_accent_color,
  };
}

function toDevelopmentTeamIdentity(
  row: DevelopmentTeamRow,
): DevelopmentTeamIdentity {
  return {
    id: row.id,
    displayName: row.display_name,
    status: row.status,
    rosterLockedAt: row.roster_locked_at,
    jersey: developmentTeamJersey(row),
  };
}

function toDevelopmentStage(row: StageRow): DevelopmentRaceStage {
  return {
    id: row.id,
    number: row.stage_number,
    dayNumber: row.day_number,
    name: row.name,
    stageType: row.stage_type,
    profileType: row.profile_type,
    distanceKm: Number(row.distance_km),
  };
}

function toDevelopmentResult(
  row: ResultRow,
  podiumProgression: DevelopmentPodiumProgression | null = null,
): DevelopmentRaceResult {
  return {
    id: row.id,
    raceEditionId: row.race_edition_id,
    stageId: row.stage_id,
    scope: row.result_scope,
    academyRiderId: row.academy_rider_id,
    developmentTeamId: row.development_team_id,
    riderName: row.rider_name,
    teamName: row.team_name,
    countryCode: row.country_code,
    rank: row.rank,
    elapsedTimeSeconds: row.elapsed_time_seconds,
    gapToWinnerSeconds: row.gap_to_winner_seconds,
    points: Number(row.points),
    podiumProgression,
  };
}

async function indexJuniorTitles(rows: JuniorChampionshipTitleRow[]) {
  const nationalDesigns = await loadNationalFederationJerseyDesignsByCountryCode([
    ...new Set(rows.filter((row) => row.title_level === "national").map((row) => row.country_code)),
  ], "national_champion");
  const priority = (row: JuniorChampionshipTitleRow) =>
    row.title_level === "world"
      ? row.championship_type === "road"
        ? 4
        : 3
      : row.championship_type === "road"
        ? 2
        : 1;
  const indexed = new Map<string, JuniorChampionshipTitle>();
  const selectedPriority = new Map<string, number>();
  for (const row of rows) {
    const rowPriority = priority(row);
    if (rowPriority <= (selectedPriority.get(row.academy_rider_id) ?? 0)) continue;
    selectedPriority.set(row.academy_rider_id, rowPriority);
    indexed.set(row.academy_rider_id, {
      level: row.title_level,
      discipline: row.championship_type,
      countryCode: row.country_code,
      nationalDesign: row.title_level === "national" ? nationalDesigns.get(row.country_code.toUpperCase()) : undefined,
    });
  }
  return indexed;
}

function toDevelopmentPodiumProgression(
  row: PodiumProgressionRow,
): DevelopmentPodiumProgression | null {
  const primaryRatingKey = RIDER_RATING_AXES.find(
    (axis) => axis.key === row.primary_rating_key,
  )?.key;
  if (!primaryRatingKey) return null;

  const ratingChanges = Object.fromEntries(
    RIDER_RATING_AXES.flatMap((axis) => {
      const value = Number(row.projected_rating_changes?.[axis.key]);
      return Number.isFinite(value) && value > 0 ? [[axis.key, value]] : [];
    }),
  ) as Partial<Record<RiderRatingKey, number>>;

  return {
    rank: Number(row.final_rank),
    profileType: row.profile_type,
    stageNumber: row.stage_number,
    primaryRatingKey,
    ratingChanges,
  };
}

function indexDevelopmentPodiumProgressions(rows: PodiumProgressionRow[]) {
  return new Map(
    rows.flatMap((row) => {
      const progression = toDevelopmentPodiumProgression(row);
      return progression
        ? [[
            developmentProgressionKey(
              row.race_edition_id,
              row.academy_rider_id,
              row.stage_number,
            ),
            progression,
          ] as const]
        : [];
    }),
  );
}

function getResultPodiumProgression(
  result: ResultRow,
  progressionByResultKey: ReadonlyMap<string, DevelopmentPodiumProgression>,
  stageNumber: number | undefined,
) {
  if (
    !result.academy_rider_id ||
    (result.result_scope === "stage" &&
      (result.rank < 1 || result.rank > 3 || stageNumber === undefined))
  ) {
    return null;
  }
  return progressionByResultKey.get(
    developmentProgressionKey(
      result.race_edition_id,
      result.academy_rider_id,
      result.result_scope === "stage" ? stageNumber : null,
    ),
  ) ?? null;
}

function developmentProgressionKey(
  raceEditionId: string,
  academyRiderId: string,
  stageNumber: number | null | undefined,
) {
  return `${raceEditionId}:${academyRiderId}:${stageNumber ?? "general"}`;
}

async function loadContext(
  admin: AdminClient,
  authUserId: string,
): Promise<DevelopmentContext | null> {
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

  const [teamSeasonResult, teamResult] = await Promise.all([
    admin
      .from("team_seasons")
      .select("display_name")
      .eq("team_id", assignmentResult.data.team_id)
      .eq("season_id", seasonResult.data.id)
      .maybeSingle<{ display_name: string }>(),
    admin
      .from("teams")
      .select(
        "amateur_jersey_pattern, amateur_jersey_primary_color, amateur_jersey_secondary_color, amateur_jersey_accent_color",
      )
      .eq("id", assignmentResult.data.team_id)
      .maybeSingle<{
        amateur_jersey_pattern: AmateurJerseyConfig["pattern"] | null;
        amateur_jersey_primary_color: string | null;
        amateur_jersey_secondary_color: string | null;
        amateur_jersey_accent_color: string | null;
      }>(),
  ]);
  assertQuery(teamSeasonResult.error, "l’identité de l’équipe");
  assertQuery(teamResult.error, "le maillot de l’équipe");
  if (!teamSeasonResult.data) return null;

  return {
    directorId: directorResult.data.id,
    teamId: assignmentResult.data.team_id,
    seasonId: seasonResult.data.id,
    seasonName: seasonResult.data.name,
    gameYear: seasonResult.data.game_year,
    currentDayNumber: seasonResult.data.current_day_number ?? 1,
    teamName: teamSeasonResult.data.display_name,
    teamJerseyPattern: teamResult.data?.amateur_jersey_pattern ?? "classic",
    teamPrimaryColor: teamResult.data?.amateur_jersey_primary_color ?? "#176951",
    teamSecondaryColor:
      teamResult.data?.amateur_jersey_secondary_color ?? "#FFFDF4",
    teamAccentColor: teamResult.data?.amateur_jersey_accent_color ?? "#F2C94C",
  };
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

function unique(values: string[]) {
  return [...new Set(values)];
}

export function getRemainingDevelopmentStagesByRider({
  currentDayNumber,
  editions,
  stagesByEditionId,
  registrations,
  selections,
  federationRegistrations,
  publishedStageIds,
}: {
  currentDayNumber: number;
  editions: Array<Pick<EditionRow, "id" | "status">>;
  stagesByEditionId: ReadonlyMap<string, ReadonlyArray<Pick<StageRow, "id" | "day_number">>>;
  registrations: Array<Pick<RegistrationRow, "id" | "race_edition_id" | "status">>;
  selections: SelectionRow[];
  federationRegistrations: FederationRegistrationRow[];
  publishedStageIds: ReadonlySet<string>;
}) {
  const remainingStageIdsByEdition = new Map<string, string[]>();
  for (const edition of editions) {
    if (edition.status !== "planned") continue;
    // A junior tour remains planned until its last stage settles.
    const remaining = (stagesByEditionId.get(edition.id) ?? [])
      .filter((stage) => stage.day_number >= currentDayNumber && !publishedStageIds.has(stage.id))
      .map((stage) => stage.id);
    if (remaining.length) remainingStageIdsByEdition.set(edition.id, remaining);
  }

  const remainingStageIdsByRider = new Map<string, Set<string>>();
  function addStages(riderId: string, editionId: string) {
    const stages = remainingStageIdsByEdition.get(editionId);
    if (!stages) return;
    const riderStages = remainingStageIdsByRider.get(riderId) ?? new Set<string>();
    for (const stageId of stages) riderStages.add(stageId);
    remainingStageIdsByRider.set(riderId, riderStages);
  }

  const registeredEditionById = new Map(
    registrations.filter((registration) => registration.status === "registered")
      .map((registration) => [registration.id, registration.race_edition_id]),
  );
  for (const selection of selections) {
    const editionId = registeredEditionById.get(selection.registration_id);
    if (editionId) addStages(selection.academy_rider_id, editionId);
  }
  for (const registration of federationRegistrations) {
    for (const rider of registration.national_federation_junior_race_registration_riders) {
      addStages(rider.academy_rider_id, registration.race_edition_id);
    }
  }
  return remainingStageIdsByRider;
}

function groupBy<T>(rows: T[], key: (row: T) => string) {
  const grouped = new Map<string, T[]>();
  for (const row of rows) {
    grouped.set(key(row), [...(grouped.get(key(row)) ?? []), row]);
  }
  return grouped;
}

function assertQuery(error: { message: string } | null, label: string) {
  if (error) throw new Error(`Impossible de charger ${label} : ${error.message}`);
}
