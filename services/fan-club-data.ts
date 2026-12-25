import "server-only";

import { getRiderSportingProfile } from "@/lib/game/rider-profile";
import {
  addRiderDepartureImpact,
  calculateFanClubRiderPopularity,
  type FanClubSportingEvent,
} from "@/lib/game/fan-club-popularity";
import type {
  FanClubLiveData,
  FanClubPilotRace,
} from "@/lib/game/fan-club-pilot";
import { prepareFanClubDay, publishClubDay, readClubFacts } from "@/services/fan-club-day";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { collectChunkedPaginatedRows } from "@/lib/supabase/pagination";
import type { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentDashboardFastSummary } from "@/services/dashboard-fast-summary";

type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

type RosterRow = {
  rider_id: string;
  first_name: string;
  last_name: string;
  country_id: string;
  country_name: string;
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

type TeamSeasonRow = {
  id: string;
  team_id: string;
  season_id: string;
  registration_country_id: string | null;
};

type SeasonRow = {
  id: string;
  game_year: number;
  status: string;
  current_day_number: number | null;
};

type RaceRosterRow = {
  id: string;
  rider_id: string;
  race_registration_id: string;
};

type RegistrationRow = {
  id: string;
  race_edition_id: string;
  team_season_id: string | null;
};

type RaceResultRow = {
  id: string;
  race_edition_id: string;
  race_roster_id: string;
  final_rank: number | null;
};

type StageResultRow = {
  id: string;
  stage_id: string;
  race_roster_id: string;
  rank: number | null;
};

type AttackRow = {
  stage_id: string;
  race_roster_id: string;
  participation_type: string;
};

type StageRow = {
  id: string;
  race_edition_id: string;
  season_day_id: string;
  stage_number: number;
  name: string;
  distance_km: number | string;
};

type EditionRow = {
  id: string;
  race_id: string;
  season_id: string;
  race_category_id: string;
  display_name: string;
  status: string;
  host_country_id: string | null;
  is_neutral_host: boolean;
};

type CategoryRow = {
  id: string;
  prestige_rank: number;
};

type RaceRow = {
  id: string;
  race_format: string;
  country_id: string;
};

type SeasonDayRow = {
  id: string;
  day_number: number;
};

type ProfileRow = {
  supporter_count: number;
  fervor: number;
  audience_day: number;
  audience_season: number;
  audience_breakdown: FanClubLiveData["supporterBreakdown"] | null;
  car_capacity_bonus: number;
};

export async function getFanClubLiveData({
  supabase,
}: {
  supabase: ServerClient;
}): Promise<FanClubLiveData | null> {
  const summary = await getCurrentDashboardFastSummary(supabase);
  if (!summary) return null;
  const admin = createSupabaseAdminClient();
  const specialization = await admin.rpc("settle_due_infrastructure_specializations");
  assertQuery(specialization.error, "l’activation des orientations d’infrastructure");
  const readProfile = async () => {
    const result = await admin.from("fan_club_profiles")
      .select("supporter_count,fervor,audience_season,audience_day,audience_breakdown,car_capacity_bonus")
      .eq("team_id", summary.teamId).maybeSingle<ProfileRow>();
    assertQuery(result.error, "le bilan du Fan Club");
    return result.data;
  };
  const [rosterResult, facts, stored, upcoming] = await Promise.all([
    supabase.rpc("get_current_team_roster_with_potential"),
    readClubFacts(admin, summary.teamId, true),
    readProfile(),
    loadUpcomingRaces(admin, summary.teamSeasonId, summary.seasonDayNumber ?? 1),
  ]);
  assertQuery(rosterResult.error, "l’effectif du Fan Club");
  const day = prepareFanClubDay(facts);
  let profile = stored;
  // Normally the scheduled run has already published the day. A brand new
  // headquarters or a missed run can initialize it once, never overwrite it.
  if (!profile?.audience_breakdown || profile.audience_season !== facts.season || profile.audience_day !== facts.day) {
    await publishClubDay(admin, summary.teamId, facts, day);
    profile = await readProfile();
  }
  if (!profile?.audience_breakdown) throw new Error("Bilan du Fan Club indisponible.");
  const byId = new Map(day.riders.map(rider => [rider.id, rider]));
  const riders = ((rosterResult.data ?? []) as RosterRow[]).flatMap(rider => {
    const input = byId.get(rider.rider_id);
    if (!input) return [];
    const detail = calculateFanClubRiderPopularity({
      ...input,
      name: `${rider.first_name} ${rider.last_name}`,
      initials: getInitials(rider.first_name, rider.last_name),
      role: getRiderSportingProfile({
        mountain: rider.mountain, hills: rider.hills, flat: rider.flat,
        timeTrial: rider.time_trial, cobbles: rider.cobbles, sprint: rider.sprint,
        acceleration: rider.acceleration, downhill: rider.downhill, endurance: rider.endurance,
        resistance: rider.resistance, recovery: rider.recovery, breakaway: rider.breakaway, prologue: rider.prologue,
      }),
      country: rider.country_name,
    });
    return [addRiderDepartureImpact(detail, facts.headquarters, day.effects.supporterGrowthBonusPercentage)];
  }).sort((a,b) => b.popularity - a.popularity || (b.prestige?.points ?? 0) - (a.prestige?.points ?? 0)
    || a.name.localeCompare(b.name, "fr"));

  return {
    teamName: summary.teamName, gameYear: facts.season,
    supporterCount: profile.supporter_count, fervor: profile.fervor, riders, races: upcoming,
    supporterBreakdown: { ...profile.audience_breakdown, mediaInterventionBonus: facts.mediaFans },
    carCapacityBonusPercentage: Number(profile.car_capacity_bonus),
    carPurchaseDiscountPercentage: day.effects.carPurchaseDiscountPercentage,
  };
}

async function loadUpcomingRaces(
  admin: ReturnType<typeof createSupabaseAdminClient>, teamSeasonId: string, activeDay: number,
) {
  const registrations = await admin.from("race_registrations").select("race_edition_id")
    .eq("team_season_id", teamSeasonId).eq("status", "accepted").returns<{race_edition_id:string}[]>();
  assertQuery(registrations.error, "les courses de l’équipe");
  const ids = [...new Set((registrations.data ?? []).map(row => row.race_edition_id))];
  if (!ids.length) return [];
  const [editions, stages] = await Promise.all([
    collectChunkedPaginatedRows<EditionRow,{message:string},string>({
      values:ids, fetchPage: async(chunk,from,to) => admin.from("race_editions")
        .select("id,display_name,status").in("id",chunk)
        .order("id").range(from,to).returns<EditionRow[]>(),
    }),
    collectChunkedPaginatedRows<StageRow,{message:string},string>({
      values:ids, fetchPage: async(chunk,from,to) => admin.from("stages")
        .select("id,race_edition_id,season_day_id,distance_km").in("race_edition_id",chunk)
        .order("id").range(from,to).returns<StageRow[]>(),
    }),
  ]);
  assertQuery(editions.error,"les éditions à venir");
  assertQuery(stages.error,"les étapes à venir");
  if (!stages.data?.length) return [];
  const days = await admin.from("season_days").select("id,day_number")
    .in("id",[...new Set((stages.data ?? []).map(row=>row.season_day_id))]).returns<SeasonDayRow[]>();
  assertQuery(days.error, "les jours de course");
  return buildUpcomingRaces({
    editionIds:new Set(ids), editions:editions.data ?? [], stages:stages.data ?? [],
    seasonDays:days.data ?? [], activeDay,
  });
}

export function buildSportingEvents({
  currentTeamId,
  currentTeamIdByRider,
  raceRosters,
  registrations,
  teamSeasons,
  raceResults,
  stageResults,
  attacks,
  editions,
  stages,
  categories,
  races,
  seasons,
  seasonDays,
}: {
  currentTeamId: string;
  currentTeamIdByRider?: ReadonlyMap<string, string>;
  raceRosters: RaceRosterRow[];
  registrations: RegistrationRow[];
  teamSeasons: TeamSeasonRow[];
  raceResults: RaceResultRow[];
  stageResults: StageResultRow[];
  attacks: AttackRow[];
  editions: EditionRow[];
  stages: StageRow[];
  categories: CategoryRow[];
  races: RaceRow[];
  seasons: SeasonRow[];
  seasonDays: SeasonDayRow[];
}): Array<{ riderId: string; event: FanClubSportingEvent }> {
  const rosterById = new Map(raceRosters.map((row) => [row.id, row]));
  const registrationById = new Map(registrations.map((row) => [row.id, row]));
  const teamSeasonById = new Map(teamSeasons.map((row) => [row.id, row]));
  const editionById = new Map(editions.map((row) => [row.id, row]));
  const stageById = new Map(stages.map((row) => [row.id, row]));
  const categoryById = new Map(categories.map((row) => [row.id, row]));
  const raceById = new Map(races.map((row) => [row.id, row]));
  const seasonById = new Map(seasons.map((row) => [row.id, row]));
  const dayById = new Map(seasonDays.map((row) => [row.id, row.day_number]));
  const stagesByEdition = groupStagesByEdition(stages);
  const resolveContext = (rosterId: string, editionId: string) => {
    const roster = rosterById.get(rosterId);
    const registration = roster
      ? registrationById.get(roster.race_registration_id)
      : null;
    const teamSeason = registration?.team_season_id
      ? teamSeasonById.get(registration.team_season_id)
      : null;
    const edition = editionById.get(editionId);
    const season = edition ? seasonById.get(edition.season_id) : null;
    const category = edition
      ? categoryById.get(edition.race_category_id)
      : null;
    const race = edition ? raceById.get(edition.race_id) : null;
    return {
      roster,
      edition,
      season,
      prestigeRank: category?.prestige_rank ?? 4,
      forCurrentTeam: teamSeason?.team_id === (currentTeamIdByRider?.get(roster?.rider_id ?? "") ?? currentTeamId),
      homeRace:
        !edition?.is_neutral_host &&
        Boolean(teamSeason?.registration_country_id) &&
        (edition?.host_country_id ?? race?.country_id) ===
          teamSeason?.registration_country_id,
    };
  };

  const entries: Array<{ riderId: string; event: FanClubSportingEvent }> = [];

  for (const result of raceResults) {
    const context = resolveContext(result.race_roster_id, result.race_edition_id);
    if (!context.roster || !context.edition || !context.season) continue;
    const finalDay = Math.max(
      1,
      ...(stagesByEdition.get(context.edition.id) ?? []).map(
        (stage) => dayById.get(stage.season_day_id) ?? 1,
      ),
    );
    entries.push({
      riderId: context.roster.rider_id,
      event: {
        id: `race:${result.id}`,
        kind: "race_result",
        season: context.season.game_year,
        day: finalDay,
        reason: `${context.edition.display_name} — ${formatPlacement(result.final_rank, false)}`,
        rank: result.final_rank,
        prestigeRank: context.prestigeRank,
        forCurrentTeam: context.forCurrentTeam,
        homeRace: context.homeRace,
      },
    });
  }

  for (const result of stageResults) {
    const stage = stageById.get(result.stage_id);
    if (!stage) continue;
    const context = resolveContext(result.race_roster_id, stage.race_edition_id);
    if (
      !context.roster ||
      !context.edition ||
      !context.season ||
      raceById.get(context.edition.race_id)?.race_format !== "stage_race"
    ) {
      continue;
    }
    entries.push({
      riderId: context.roster.rider_id,
      event: {
        id: `stage:${result.id}`,
        kind: "stage_result",
        season: context.season.game_year,
        day: dayById.get(stage.season_day_id) ?? 1,
        reason: `${context.edition.display_name} — Étape ${stage.stage_number} : ${formatPlacement(result.rank, true)}`,
        rank: result.rank,
        prestigeRank: context.prestigeRank,
        forCurrentTeam: context.forCurrentTeam,
        homeRace: context.homeRace,
      },
    });
  }

  for (const attack of attacks) {
    const stage = stageById.get(attack.stage_id);
    if (!stage) continue;
    const context = resolveContext(attack.race_roster_id, stage.race_edition_id);
    if (!context.roster || !context.edition || !context.season) continue;
    entries.push({
      riderId: context.roster.rider_id,
      event: {
        id: `breakaway:${stage.id}:${context.roster.id}`,
        kind: "breakaway",
        season: context.season.game_year,
        day: dayById.get(stage.season_day_id) ?? 1,
        reason: `${context.edition.display_name} — Échappée sur l’étape ${stage.stage_number}`,
        rank: null,
        prestigeRank: context.prestigeRank,
        forCurrentTeam: context.forCurrentTeam,
        homeRace: context.homeRace,
      },
    });
  }

  return entries;
}

function buildUpcomingRaces({
  editionIds,
  editions,
  stages,
  seasonDays,
  activeDay,
}: {
  editionIds: Set<string>;
  editions: EditionRow[];
  stages: StageRow[];
  seasonDays: SeasonDayRow[];
  activeDay: number;
}): FanClubPilotRace[] {
  const dayById = new Map(seasonDays.map((row) => [row.id, row.day_number]));
  const stagesByEdition = groupStagesByEdition(stages);

  return editions
    .filter(
      (edition) =>
        editionIds.has(edition.id) &&
        !["completed", "cancelled"].includes(edition.status),
    )
    .map((edition) => {
      const editionStages = stagesByEdition.get(edition.id) ?? [];
      const futureDays = editionStages
        .map((stage) => dayById.get(stage.season_day_id) ?? 0)
        .filter((day) => day >= activeDay);
      if (futureDays.length === 0) return null;
      const day = Math.min(...futureDays);
      return {
        id: edition.id,
        name: edition.display_name,
        timing: day === activeDay ? "Aujourd’hui" : `J+${day - activeDay}`,
        distanceKm: Math.max(
          1,
          Number(editionStages.reduce((total, stage) => total + Number(stage.distance_km), 0).toFixed(3)),
        ),
        day,
      };
    })
    .filter(
      (
        race,
      ): race is FanClubPilotRace & {
        day: number;
      } => race !== null,
    )
    .sort((left, right) => left.day - right.day)
    .map((race) => ({
      id: race.id,
      name: race.name,
      timing: race.timing,
      distanceKm: race.distanceKm,
    }));
}

function groupStagesByEdition(
  stages: StageRow[],
): Map<string, StageRow[]> {
  const grouped = new Map<string, StageRow[]>();
  for (const stage of stages) {
    const editionStages = grouped.get(stage.race_edition_id) ?? [];
    editionStages.push(stage);
    grouped.set(stage.race_edition_id, editionStages);
  }
  return grouped;
}

function formatPlacement(rank: number | null, stage: boolean): string {
  if (rank === 1) return stage ? "Victoire d’étape" : "Victoire";
  if (!rank) return "Résultat classé";
  return `${rank}e place`;
}

function getInitials(firstName: string, lastName: string): string {
  return `${firstName.trim().charAt(0)}${lastName.trim().charAt(0)}`.toUpperCase();
}

function assertQuery(
  error: { message: string } | null,
  label: string,
): asserts error is null {
  if (error) {
    throw new Error(`Impossible de charger ${label} : ${error.message}`);
  }
}

