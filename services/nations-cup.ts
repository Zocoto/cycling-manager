import "server-only";
import { isFederationSelectionSlotAvailable, isOlympicSeason } from "@/lib/game/federation-olympic-programme";

import {
  getNationsCupPoolKey,
  PROFESSIONAL_NATIONS_CUP_EVENTS,
} from "@/lib/game/nations-cup-heats";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { collectChunkedPaginatedRows } from "@/lib/supabase/pagination";
import { getOlympicOverview, type OlympicOverview } from "@/services/olympic-games";

export type NationsCupEvent = {
  id: string;
  slug: string;
  hrefSlug: string;
  name: string;
  profileType: string;
  status: string;
};

export type NationsCupStanding = {
  countryId: string;
  countryCode: string;
  countryName: string;
  uciRank: number;
  division: number;
  groupCode: string | null;
  points: number;
  wins: number;
  podiums: number;
  eventsCount: number;
  overallRank: number;
  divisionRank: number;
  groupRank: number;
  projectedDivision: number;
  movementZone: "promotion" | "relegation" | "safe";
  eventRanks: Record<string, number | null>;
  eventResults: Record<string, NationsCupRiderResult | null>;
};

export type NationsCupRiderResult = {
  rank: number;
  riderId: string;
  firstName: string;
  lastName: string;
  teamName: string | null;
};

export type NationsCupOverview = {
  olympics?: OlympicOverview;
  seasonName: string;
  gameYear: number;
  currentDayNumber: number;
  viewerFederation: {
    countryId: string;
    division: number;
    groupCode: string | null;
  } | null;
  events: NationsCupEvent[];
  standings: NationsCupStanding[];
};

type SeasonRow = {
  id: string;
  name: string;
  game_year: number;
  current_day_number: number | null;
};
type StandingRow = {
  country_id: string;
  country_code: string;
  country_name: string;
  uci_rank: number;
  division: number;
  group_code: string | null;
  points: number;
  wins: number;
  podiums: number;
  events_count: number;
  overall_rank: number;
  division_rank: number;
  group_rank: number;
  projected_division: number;
  movement_zone: "promotion" | "relegation" | "safe";
};
type HeatRow = {
  slot_key: string;
  pool_key: string;
  division: number;
  group_code: string | null;
  race_id: string;
  race_edition_id: string;
};
type RaceRow = { id: string; slug: string };
type EditionRow = { id: string; race_id: string; status: string };
type StageRow = { race_edition_id: string; profile_type: string };
type ResultRow = {
  race_edition_id: string;
  race_roster_id: string;
  final_rank: number;
};
type RosterRow = { id: string; rider_id: string };
type RiderRow = {
  id: string;
  country_id: string;
  first_name: string;
  last_name: string;
};
type ContractRow = { rider_id: string; team_id: string };
type RiderTeamSeasonRow = { team_id: string; display_name: string };
type TeamSeasonRow = { registration_country_id: string | null };
type AssignmentRow = { division: number; group_code: string | null };
type QueryError = { message: string };

export async function getNationsCupOverview(
  { teamId = null }: { teamId?: string | null } = {},
): Promise<NationsCupOverview | null> {
  const admin = createSupabaseAdminClient();
  const seasonResult = await admin
    .from("seasons")
    .select("id, name, game_year, current_day_number")
    .eq("status", "active")
    .maybeSingle<SeasonRow>();
  assertQuery(seasonResult.error, "la saison active");
  const season = seasonResult.data;
  if (!season) return null;

  if (isOlympicSeason(season.game_year)) {
    const olympic = await getOlympicOverview(season.id);
    return { seasonName: season.name, gameYear: season.game_year, currentDayNumber: season.current_day_number ?? 1,
      viewerFederation: null, standings: [], ...olympic };
  }

  const [standingsResult, heatsResult, teamSeasonResult] = await Promise.all([
    admin.rpc("get_national_federation_nations_cup_movement_projection", {
      p_season_id: season.id,
    }),
    admin
      .from("national_federation_nations_cup_heats")
      .select(
        "slot_key, pool_key, division, group_code, race_id, race_edition_id",
      )
      .eq("season_id", season.id)
      .returns<HeatRow[]>(),
    teamId
      ? admin
          .from("team_seasons")
          .select("registration_country_id")
          .eq("season_id", season.id)
          .eq("team_id", teamId)
          .maybeSingle<TeamSeasonRow>()
      : Promise.resolve({ data: null, error: null }),
  ]);
  assertQuery(standingsResult.error, "le classement Nations Cup");
  assertQuery(heatsResult.error, "les poules Nations Cup");
  assertQuery(teamSeasonResult.error, "la fédération de votre équipe");

  const viewerCountryId = teamSeasonResult.data?.registration_country_id ?? null;
  const viewerAssignmentResult = viewerCountryId
    ? await admin
        .from("national_federation_nations_cup_assignments")
        .select("division, group_code")
        .eq("season_id", season.id)
        .eq("country_id", viewerCountryId)
        .maybeSingle<AssignmentRow>()
    : { data: null, error: null };
  assertQuery(viewerAssignmentResult.error, "votre poule Nations Cup");
  const viewerPoolKey = viewerAssignmentResult.data
    ? getNationsCupPoolKey(
        viewerAssignmentResult.data.division,
        viewerAssignmentResult.data.group_code,
      )
    : "d1";

  const heats = (heatsResult.data ?? []).filter((heat) => isFederationSelectionSlotAvailable(heat.slot_key, season.game_year));
  const raceIds = [...new Set(heats.map((heat) => heat.race_id))];
  const editionIds = [
    ...new Set(heats.map((heat) => heat.race_edition_id)),
  ];
  const [racesResult, editionsResult, stagesResult, resultsResult] =
    editionIds.length
      ? await Promise.all([
          collectChunkedPaginatedRows<RaceRow, QueryError, string>({
            values: raceIds, maxConcurrency: 4,
            fetchPage: async (ids, from, to) => await admin.from("races")
              .select("id, slug").in("id", ids).order("id")
              .range(from, to).returns<RaceRow[]>(),
          }),
          collectChunkedPaginatedRows<EditionRow, QueryError, string>({
            values: editionIds, maxConcurrency: 4,
            fetchPage: async (ids, from, to) => await admin.from("race_editions")
              .select("id, race_id, status").in("id", ids).order("id")
              .range(from, to).returns<EditionRow[]>(),
          }),
          collectChunkedPaginatedRows<StageRow, QueryError, string>({
            values: editionIds, maxConcurrency: 4,
            fetchPage: async (ids, from, to) => await admin.from("stages")
              .select("race_edition_id, profile_type").in("race_edition_id", ids).order("id")
              .range(from, to).returns<StageRow[]>(),
          }),
          collectChunkedPaginatedRows<ResultRow, QueryError, string>({
            values: editionIds, maxConcurrency: 4,
            fetchPage: async (ids, from, to) => await admin.from("race_results")
              .select("race_edition_id, race_roster_id, final_rank")
              .in("race_edition_id", ids).eq("status", "classified").order("id")
              .range(from, to).returns<ResultRow[]>(),
          }),
        ])
      : [
          { data: [] as RaceRow[], error: null },
          { data: [] as EditionRow[], error: null },
          { data: [] as StageRow[], error: null },
          { data: [] as ResultRow[], error: null },
        ];
  assertQuery(racesResult.error, "les courses Nations Cup");
  assertQuery(editionsResult.error, "les éditions Nations Cup");
  assertQuery(stagesResult.error, "les parcours Nations Cup");
  assertQuery(resultsResult.error, "les résultats Nations Cup");

  const results = resultsResult.data ?? [];
  const rosterIds = [...new Set(results.map((result) => result.race_roster_id))];
  const rostersResult = await collectChunkedPaginatedRows<RosterRow, QueryError, string>({
    values: rosterIds, maxConcurrency: 4,
    fetchPage: async (ids, from, to) => await admin.from("race_rosters")
      .select("id, rider_id").in("id", ids).order("id")
      .range(from, to).returns<RosterRow[]>(),
  });
  assertQuery(rostersResult.error, "les participants Nations Cup");
  const riderIds = [
    ...new Set((rostersResult.data ?? []).map((roster) => roster.rider_id)),
  ];
  const ridersResult = await collectChunkedPaginatedRows<RiderRow, QueryError, string>({
    values: riderIds, maxConcurrency: 4,
    fetchPage: async (ids, from, to) => await admin.from("riders")
      .select("id, country_id, first_name, last_name").in("id", ids).order("id")
      .range(from, to).returns<RiderRow[]>(),
  });
  assertQuery(ridersResult.error, "l’identité des coureurs Nations Cup");
  const contractsResult = await collectChunkedPaginatedRows<ContractRow, QueryError, string>({
    values: riderIds, maxConcurrency: 4,
    fetchPage: async (ids, from, to) => await admin.from("rider_contracts")
      .select("rider_id, team_id").eq("status", "active").in("rider_id", ids).order("id")
      .range(from, to).returns<ContractRow[]>(),
  });
  assertQuery(contractsResult.error, "les équipes des coureurs Nations Cup");
  const teamIdByRiderId = new Map(
    (contractsResult.data ?? []).map((contract) => [
      contract.rider_id,
      contract.team_id,
    ]),
  );
  const riderTeamIds = [...new Set(teamIdByRiderId.values())];
  const riderTeamSeasonsResult = await collectChunkedPaginatedRows<RiderTeamSeasonRow, QueryError, string>({
    values: riderTeamIds, maxConcurrency: 4,
    fetchPage: async (ids, from, to) => await admin.from("team_seasons")
      .select("team_id, display_name").eq("season_id", season.id).in("team_id", ids).order("id")
      .range(from, to).returns<RiderTeamSeasonRow[]>(),
  });
  assertQuery(riderTeamSeasonsResult.error, "les noms des équipes Nations Cup");

  const raceById = new Map(
    (racesResult.data ?? []).map((race) => [race.id, race]),
  );
  const editionById = new Map(
    (editionsResult.data ?? []).map((edition) => [edition.id, edition]),
  );
  const stageByEditionId = new Map(
    (stagesResult.data ?? []).map((stage) => [stage.race_edition_id, stage]),
  );
  const heatByEditionId = new Map(
    heats.map((heat) => [heat.race_edition_id, heat]),
  );
  const riderById = new Map(
    (ridersResult.data ?? []).map((rider) => [rider.id, rider]),
  );
  const teamNameById = new Map(
    (riderTeamSeasonsResult.data ?? []).map((team) => [
      team.team_id,
      team.display_name,
    ]),
  );
  const riderIdByRosterId = new Map(
    (rostersResult.data ?? []).map((roster) => [roster.id, roster.rider_id]),
  );
  const countryByRosterId = new Map<string, string>();
  for (const roster of rostersResult.data ?? []) {
    const countryId = riderById.get(roster.rider_id)?.country_id;
    if (countryId) countryByRosterId.set(roster.id, countryId);
  }

  const eventBySlotKey = new Map<
    string,
    (typeof PROFESSIONAL_NATIONS_CUP_EVENTS)[number]
  >(
    PROFESSIONAL_NATIONS_CUP_EVENTS.map((event) => [event.slotKey, event]),
  );
  const eventRankByCountry = new Map<string, Record<string, number | null>>();
  const eventResultByCountry = new Map<
    string,
    Record<string, NationsCupRiderResult | null>
  >();
  for (const result of results) {
    const countryId = countryByRosterId.get(result.race_roster_id);
    const riderId = riderIdByRosterId.get(result.race_roster_id);
    const rider = riderId ? riderById.get(riderId) : null;
    const heat = heatByEditionId.get(result.race_edition_id);
    const event = heat ? eventBySlotKey.get(heat.slot_key) : null;
    if (!countryId || !event || !rider) continue;
    const ranks = eventRankByCountry.get(countryId) ?? {};
    ranks[event.slug] = result.final_rank;
    eventRankByCountry.set(countryId, ranks);
    const eventResults = eventResultByCountry.get(countryId) ?? {};
    const teamId = teamIdByRiderId.get(rider.id);
    eventResults[event.slug] = {
      rank: result.final_rank,
      riderId: rider.id,
      firstName: rider.first_name,
      lastName: rider.last_name,
      teamName: teamId ? (teamNameById.get(teamId) ?? null) : null,
    };
    eventResultByCountry.set(countryId, eventResults);
  }

  const events = PROFESSIONAL_NATIONS_CUP_EVENTS.flatMap(
    (definition): NationsCupEvent[] => {
      const eventHeats = heats.filter(
        (heat) => heat.slot_key === definition.slotKey,
      );
      if (eventHeats.length === 0) return [];
      const selectedHeat =
        eventHeats.find((heat) => heat.pool_key === viewerPoolKey) ??
        eventHeats.find((heat) => heat.pool_key === "d1") ??
        eventHeats[0];
      const selectedEdition = editionById.get(selectedHeat.race_edition_id);
      const selectedRace = raceById.get(selectedHeat.race_id);
      const statuses = eventHeats.flatMap((heat) => {
        const status = editionById.get(heat.race_edition_id)?.status;
        return status ? [status] : [];
      });
      if (!selectedEdition || !selectedRace) return [];
      return [
        {
          id: definition.slotKey,
          slug: definition.slug,
          hrefSlug: selectedRace.slug,
          name: isOlympicSeason(season.game_year) ? "Course en ligne" : definition.name,
          profileType:
            stageByEditionId.get(selectedEdition.id)?.profile_type ??
            definition.profileType,
          status: summarizeHeatStatuses(statuses),
        },
      ];
    },
  );
  const standings = ((standingsResult.data ?? []) as StandingRow[]).map(
    (standing): NationsCupStanding => ({
      countryId: standing.country_id,
      countryCode: standing.country_code,
      countryName: standing.country_name,
      uciRank: standing.uci_rank,
      division: standing.division,
      groupCode: standing.group_code,
      points: standing.points,
      wins: standing.wins,
      podiums: standing.podiums,
      eventsCount: standing.events_count,
      overallRank: standing.overall_rank,
      divisionRank: standing.division_rank,
      groupRank: standing.group_rank,
      projectedDivision: standing.projected_division,
      movementZone: standing.movement_zone,
      eventRanks: eventRankByCountry.get(standing.country_id) ?? {},
      eventResults: eventResultByCountry.get(standing.country_id) ?? {},
    }),
  );
  const viewerStanding = viewerCountryId
    ? standings.find((standing) => standing.countryId === viewerCountryId)
    : null;
  const viewerFederation = viewerCountryId
    ? {
        countryId: viewerCountryId,
        division:
          viewerAssignmentResult.data?.division
          ?? viewerStanding?.division
          ?? 1,
        groupCode:
          viewerAssignmentResult.data?.group_code
          ?? viewerStanding?.groupCode
          ?? null,
      }
    : null;

  return {
    seasonName: season.name,
    gameYear: season.game_year,
    currentDayNumber: season.current_day_number ?? 1,
    viewerFederation,
    events,
    standings,
  };
}

function summarizeHeatStatuses(statuses: string[]) {
  if (statuses.length > 0 && statuses.every((status) => status === "completed")) {
    return "completed";
  }
  if (statuses.some((status) => status === "in_progress")) return "in_progress";
  if (statuses.some((status) => status === "registration_open")) {
    return "registration_open";
  }
  if (statuses.some((status) => status === "registration_closed")) {
    return "registration_closed";
  }
  return statuses[0] ?? "planned";
}

function assertQuery(error: QueryError | null, context: string) {
  if (error) throw new Error(`Impossible de charger ${context} : ${error.message}`);
}
