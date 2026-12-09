import "server-only";

import {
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
  type SeasonRaceCalendar,
} from "@/lib/game/race-calendar";
import { canTeamAccessRaceCategory } from "@/lib/game/regional-races";
import { isSecondaryProfessionalNationsCupHeatSlug } from "@/lib/game/nations-cup-heats";
import type { createSupabaseServerClient } from "@/lib/supabase/server";

type SupabaseServerClient = Awaited<
  ReturnType<typeof createSupabaseServerClient>
>;

type EditionRow = {
  id: string;
  race_id: string;
  host_country_id: string | null;
  race_category_id: string;
  display_name: string;
  status: RaceCalendarEdition["status"];
  registration_closes_at: string | null;
  wildcard_closes_at: string | null;
  withdrawal_closes_at: string | null;
  minimum_reputation: number | null;
  registration_policy: RegistrationPolicy;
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

type CategoryRow = {
  id: string;
  code: string;
  name: string;
  prestige_rank: number;
  minimum_roster_size: number | null;
  maximum_roster_size: number | null;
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
  day_slot: string;
  departure_at: string | null;
};

type DayRow = {
  id: string;
  day_number: number;
  calendar_date: string;
  label: string | null;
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

type DashboardRaceCalendarCatalog = {
  editions: EditionRow[];
  races: RaceRow[];
  categories: CategoryRow[];
  stages: StageRow[];
  days: DayRow[];
  countries: CountryRow[];
};

type RegistrationRow = {
  race_edition_id: string;
  registration_status: NonNullable<
    RaceCalendarEdition["currentTeamRegistration"]
  >["status"];
  roster_count: number;
};

type SponsorObjectiveRaceRow = {
  race_edition_id: string;
  sponsor_role: "principal" | "secondary";
};

export async function getDashboardRaceCalendar(
  supabase: SupabaseServerClient,
  {
    seasonId,
    seasonName,
    currentDayNumber,
  }: {
    seasonId: string;
    seasonName: string;
    currentDayNumber: number;
  },
): Promise<SeasonRaceCalendar> {
  // One deadline for the complete read, not a fresh timeout for each round trip.
  const signal = AbortSignal.timeout(4000);
  const [catalogResult, regionalRaceContextResult, registrationsResult, sponsorObjectivesResult] =
    await Promise.all([
      supabase.rpc("get_current_dashboard_race_calendar_catalog", { p_season_id: seasonId })
        .abortSignal(signal),
      supabase.rpc("get_current_team_race_access_context").abortSignal(signal),
      supabase.rpc("get_current_team_calendar_registrations").abortSignal(signal),
      supabase.rpc("get_current_team_calendar_sponsor_objective_races").abortSignal(signal),
    ]);

  assertQuery(catalogResult.error, "les courses du bureau");
  assertQuery(regionalRaceContextResult.error, "l’éligibilité aux courses réservées");
  assertQuery(registrationsResult.error, "les inscriptions de l'équipe");
  assertQuery(sponsorObjectivesResult.error, "les objectifs sponsor");
  // The SQL function declares a scalar jsonb catalog.
  const catalog = catalogResult.data as unknown as DashboardRaceCalendarCatalog | null;
  if (!catalog) throw new Error("Le calendrier du bureau est indisponible.");
  const { editions, races, categories, stages, days, countries } = catalog;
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
  const regionalRaceContext =
    ((regionalRaceContextResult.data as RegionalRaceContextRow[] | null) ??
      [])[0] ?? null;
  const dayById = new Map(days.map((day) => [day.id, day]));
  const raceById = new Map(races.map((race) => [race.id, race]));
  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const countryById = new Map(countries.map((country) => [country.id, country]));
  const registrationByEditionId = new Map(
    ((registrationsResult.data as RegistrationRow[] | null) ?? []).map(
      (registration) => [registration.race_edition_id, registration],
    ),
  );
  const stagesByEditionId = new Map<string, RaceCalendarStage[]>();

  for (const stage of stages) {
    const day = dayById.get(stage.season_day_id);
    if (!day || !isRaceDaySlot(stage.day_slot)) continue;

    const normalizedStage: RaceCalendarStage = {
      id: stage.id,
      dayNumber: day.day_number,
      stageNumber: stage.stage_number,
      name: stage.name,
      stageType: stage.stage_type,
      status: stage.status,
      profileType: stage.profile_type,
      profileVariant: stage.profile_variant ?? null,
      distanceKm: Number(stage.distance_km),
      daySlot: stage.day_slot,
      departureAt: stage.departure_at,
      segments: [],
    };
    const current = stagesByEditionId.get(stage.race_edition_id) ?? [];
    current.push(normalizedStage);
    stagesByEditionId.set(stage.race_edition_id, current);
  }

  const calendarEditions = editions.flatMap((edition): RaceCalendarEdition[] => {
    const race = raceById.get(edition.race_id);
    const category = categoryById.get(edition.race_category_id);
    const country = race
      ? countryById.get(edition.host_country_id ?? race.country_id)
      : null;
    const stages = stagesByEditionId.get(edition.id) ?? [];

    if (!race || !category || !country || !isRaceCategoryCode(category.code)) {
      return [];
    }
    if (
      race.competition_type === "nations_cup" &&
      isSecondaryProfessionalNationsCupHeatSlug(race.slug)
    ) {
      return [];
    }
    if (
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
      return [];
    }
    if (!stages.length) return [];

    const registration = registrationByEditionId.get(edition.id);

    return [
      {
        id: edition.id,
        status: edition.status,
        raceId: race.id,
        slug: race.slug,
        name: edition.display_name,
        shortName: race.short_name,
        countryName: country.name,
        countryCode: country.iso_alpha2,
        continentCode: country.continent_code,
        categoryCode: category.code,
        categoryName: category.name,
        prestigeRank: category.prestige_rank,
        raceFormat: race.race_format,
        competitionType: race.competition_type,
        isGrandTour: race.is_grand_tour,
        isMonument: race.is_monument,
        isSponsorObjective: sponsorObjectiveEditionIds.has(edition.id),
        isSecondarySponsorObjective: secondarySponsorObjectiveEditionIds.has(edition.id) || undefined,
        registrationClosesAt: edition.registration_closes_at,
        wildcardClosesAt: edition.wildcard_closes_at,
        withdrawalClosesAt: edition.withdrawal_closes_at,
        registrationPolicy: edition.registration_policy,
        minimumReputation: edition.minimum_reputation,
        fieldLimit: null,
        minimumRosterSize:
          race.competition_type === "standard"
            ? (category.minimum_roster_size ?? 1)
            : 1,
        maximumRosterSize:
          race.competition_type === "standard"
            ? (category.maximum_roster_size ?? 1)
            : 200,
        engagedRiderCount: 0,
        engagedRiders: [],
        currentTeamRegistration: registration
          ? {
              status: registration.registration_status,
              rosterCount: registration.roster_count,
            }
          : null,
        stages,
      },
    ];
  });

  return {
    seasonId,
    seasonName,
    gameYear: new Date().getUTCFullYear(),
    startsOn: days[0]?.calendar_date ?? "",
    endsOn: days.at(-1)?.calendar_date ?? "",
    currentDayNumber,
    days: days.map((day) => ({
      id: day.id,
      dayNumber: day.day_number,
      calendarDate: day.calendar_date,
      label: day.label,
    })),
    events: [],
    editions: calendarEditions,
  };
}

function assertQuery(
  error: { message: string } | null,
  resource: string,
): asserts error is null {
  if (error) {
    throw new Error(`Impossible de charger ${resource} : ${error.message}`);
  }
}
