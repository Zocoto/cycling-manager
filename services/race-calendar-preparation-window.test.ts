import { beforeEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  rows: {} as Record<string, Record<string, unknown>[]>,
  calls: [] as Array<{ source: string; args?: Record<string, unknown> }>,
  filters: [] as Array<{ source: string; operator: string; key: string; value: unknown }>,
  compactUnavailable: false,
  projectionError: null as { message: string; code?: string } | null,
  client: null as unknown,
}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => fixture.client }));
import { getActiveSeasonRaceCalendar, getCurrentTeamRaceRosterOptions } from "./race-calendar";

type Client = Parameters<typeof getActiveSeasonRaceCalendar>[0];
const RIDER = "rider";
const MIN_DAY = 4 * 28;
const MAX_DAY = MIN_DAY + 27;

function preparation(start: number, end: number, bonus = 2, status = "completed") {
  return { rider_id: RIDER, preparation_type: "indoor_track", bonus_start_game_day: start,
    bonus_end_game_day: end, rating_bonus: bonus, status };
}

function createClient(): Client {
  function query(source: string, args?: Record<string, unknown>) {
    let rows = [...(fixture.rows[source] ?? [])];
    let from = 0, to = Infinity;
    let error: { message: string; code?: string } | null = null;
    if (source === "get_race_calendar_rider_context") {
      if (fixture.compactUnavailable) error = { message: "bounded RPC not deployed yet" };
      rows = (fixture.rows.riders ?? []).map((rider) => ({
        ...rider, special_ability_codes: [], championship_titles: rider.championship_titles ?? [],
        performance_preparations: (fixture.rows.rider_performance_preparations ?? [])
          .filter((row) => row.rider_id === rider.id && row.status !== "cancelled"
            && Number(row.bonus_start_game_day) <= Number(args?.p_max_game_day)
            && Number(row.bonus_end_game_day) >= Number(args?.p_min_game_day)),
      }));
    }
    if (source === "get_registration_season_race_days_v3") {
      error = fixture.projectionError;
    }
    const result = () => {
      fixture.calls.push({ source, args });
      return { data: error ? null : rows.slice(from, to + 1), error };
    };
    const filter = (operator: string, key: string, value: unknown) => {
      fixture.filters.push({ source, operator, key, value });
      if (key.includes(".")) return builder;
      rows = rows.filter((row) => operator === "eq" || operator === "is" ? row[key] === value
        : operator === "neq" ? row[key] !== value
          : operator === "in" ? (value as unknown[]).includes(row[key])
            : operator === "lte" ? Number(row[key]) <= Number(value)
              : Number(row[key]) >= Number(value));
      return builder;
    };
    const builder = {
      select: () => builder, order: () => builder, abortSignal: () => builder,
      eq: (key: string, value: unknown) => filter("eq", key, value),
      is: (key: string, value: unknown) => filter("is", key, value),
      neq: (key: string, value: unknown) => filter("neq", key, value),
      not: (key: string, _operator: string, value: unknown) => filter("neq", key, value),
      in: (key: string, value: unknown[]) => filter("in", key, value),
      lte: (key: string, value: unknown) => filter("lte", key, value),
      gte: (key: string, value: unknown) => filter("gte", key, value),
      range: (start: number, end: number) => { from = start; to = end; return builder; },
      returns: async () => result(),
      maybeSingle: async () => { const response = result(); return { ...response, data: response.data?.[0] ?? null }; },
      then: (resolve: (value: ReturnType<typeof result>) => unknown) => Promise.resolve(result()).then(resolve),
    };
    return builder;
  }
  return { from: query, rpc: query } as unknown as Client;
}

async function load() {
  return getActiveSeasonRaceCalendar(fixture.client as Client, new Date("2026-11-05T08:00:00Z"), {
    includeEngagedRiders: true, includeSimulationEnhancements: false,
    includeIneligibleRegionalRaces: true,
  });
}

function riderPreparations(calendar: Awaited<ReturnType<typeof load>>) {
  return calendar!.editions[0].engagedRiders[0].performancePreparations!;
}

describe("race preparation context season window", () => {
  beforeEach(() => {
    fixture.calls = []; fixture.filters = []; fixture.compactUnavailable = false;
    fixture.projectionError = null;
    fixture.rows = {
      seasons: [{ id: "season", status: "active", game_year: 4, name: "S4", starts_on: "2026-10-09", ends_on: "2026-11-05", current_day_number: 28 }],
      season_days: [1, 28].map((day) => ({ id: `day-${day}`, season_id: "season", day_number: day, calendar_date: day === 1 ? "2026-10-09" : "2026-11-05", label: `J${day}` })),
      race_editions: [{ id: "edition", season_id: "season", race_id: "race", race_category_id: "continental", host_country_id: null, display_name: "Tour", status: "planned", registration_policy: "open" }],
      races: [{ id: "race", country_id: "fr", name: "Tour", short_name: "Tour", slug: "tour", race_format: "stage_race", competition_type: "standard", is_grand_tour: false, is_monument: false }],
      race_categories: [{ id: "continental", code: "continental", name: "Continental", prestige_rank: 3, minimum_roster_size: 1, maximum_roster_size: 8 }],
      countries: [{ id: "fr", name: "France", iso_alpha2: "FR", continent_code: "EU" }],
      stages: [1, 28].map((day, index) => ({ id: `stage-${day}`, race_edition_id: "edition", stage_number: index + 1, stage_type: "road", profile_type: "flat", distance_km: 100, season_day_id: `day-${day}`, day_slot: "early", departure_at: day === 1 ? "2026-10-09T12:00:00Z" : "2026-11-05T12:00:00Z", status: "planned", name: `Étape ${index + 1}` })),
      get_calendar_engaged_riders: [{ race_edition_id: "edition", rider_id: RIDER, team_id: "team", rider_first_name: "Test", rider_last_name: "Rider", team_name: "Team", team_primary_color: "#176951", team_secondary_color: "#ffffff", age: 25, form: 80, race_role: "leader", mountain: 75, hills: 75, flat: 75, time_trial: 75, cobbles: 75, sprint: 75, acceleration: 75, downhill: 75, endurance: 75, resistance: 75, recovery: 75, breakaway: 75, prologue: 75, equipment_effects: [] }],
      riders: [{ id: RIDER, country_id: "fr", avatar_profile_key: "classic", avatar_seed: 12, career_race_days: 56, height_cm: 182, weight_kg: 72, baseline_weight_kg: 72, physiology_version: 1, personality_key: "franc_tireur" }],
      rider_performance_preparations: [
        preparation(MIN_DAY - 6, MIN_DAY - 1, 1),
        preparation(MIN_DAY - 5, MIN_DAY, 1.5),
        preparation(MIN_DAY, MIN_DAY + 5, 2),
        preparation(MIN_DAY + 8, MIN_DAY + 13, 2.5),
        preparation(MAX_DAY, MAX_DAY + 5, 3),
        preparation(MAX_DAY + 1, MAX_DAY + 6, 2),
        preparation(MIN_DAY, MIN_DAY + 5, 3.3, "cancelled"),
      ],
    };
    fixture.client = createClient();
  });

  it("reuses team registrations and rider countries for federal effects outside the race country", async () => {
    fixture.rows.team_seasons = [{ team_id: "team", season_id: "season", registration_country_id: "be" }];
    fixture.rows.countries.push({ id: "be", iso_alpha2: "BE", name: "Belgique", continent_code: "EU" });
    fixture.rows.national_federation_infrastructures = [
      { country_id: "be", infrastructure_code: "national_technical_laboratory", level: 4 },
      { country_id: "be", infrastructure_code: "federal_medical_network", level: 4 },
    ];
    fixture.rows.national_federation_infrastructure_specializations = [
      { country_id: "be", infrastructure_code: "national_technical_laboratory", active_specialization_code: "equipment_standards" },
      { country_id: "be", infrastructure_code: "federal_medical_network", active_specialization_code: "prevention_network" },
    ];
    const calendar = await getActiveSeasonRaceCalendar(fixture.client as Client, new Date("2026-11-05T08:00:00Z"), {
      includeEngagedRiders: true, includeSimulationEnhancements: true, includeIneligibleRegionalRaces: true,
    });
    const rider = calendar!.editions[0].engagedRiders[0];
    expect(rider.teamRegistrationCountryCode).toBe("BE");
    expect(rider.federalMedicalNetworkEffects?.injuryRiskReductionPercentage).toBeGreaterThan(0);
    expect(rider.nationalTechnicalLaboratorySpecialization).toEqual({ code: "equipment_standards", infrastructureLevel: 4 });
    for (const table of ["team_seasons", "national_federation_infrastructures", "national_federation_infrastructure_specializations"]) {
      expect(fixture.calls.filter(({ source }) => source === table)).toHaveLength(1);
    }
    expect(fixture.calls.some(({ source }) => source === "riders")).toBe(false);
  });

  it("sends full-season bounds in the existing RPC body with no extra database read", async () => {
    const calendar = await load();
    expect(fixture.calls.filter((call) => call.source === "get_race_calendar_rider_context")).toEqual([
      { source: "get_race_calendar_rider_context", args: { p_rider_ids: [RIDER], p_min_game_day: MIN_DAY, p_max_game_day: MAX_DAY, p_include_personality: true } },
    ]);
    expect(fixture.calls.some((call) => call.source === "rider_performance_preparations")).toBe(false);
    expect(fixture.calls.filter((call) => call.source === "seasons")).toHaveLength(1);
    expect(riderPreparations(calendar).map((row) => row.ratingBonus)).toEqual([1.5, 2, 2.5, 3]);
    const rider = calendar!.editions[0].engagedRiders[0];
    expect(rider.careerRaceDays).toBe(56);
    expect(rider.personalityKey).toBe("franc_tireur");
    expect(rider.physiology).toEqual({ heightCm: 182, weightKg: 72, baselineWeightKg: 72, physiologyVersion: 1 });
  });

  it("decodes both Games disciplines from the existing compact response without another read", async () => {
    fixture.rows.riders[0].championship_titles = [
      { championship_type: "quadrennial_road" }, { championship_type: "quadrennial_time_trial" },
      { championship_type: "world_road" },
    ];
    const calendar = await load();
    const rider = calendar!.editions[0].engagedRiders[0];
    expect(rider.quadrennialChampionships).toMatchObject({ road: { championshipType: "road" }, time_trial: { championshipType: "time_trial" } });
    expect(rider.worldChampionships).toMatchObject({ road: { championshipType: "road" } });
    expect(fixture.calls.some(call => call.source === "rider_national_championship_titles")).toBe(false);
  });

  it("keeps the Games jersey available through the bounded legacy fallback", async () => {
    fixture.compactUnavailable = true;
    fixture.rows.rider_national_championship_titles = [
      { rider_id: RIDER, championship_type: "quadrennial_time_trial", relinquished_at: null },
      { rider_id: RIDER, championship_type: "quadrennial_road", relinquished_at: "2026-10-21" },
    ];
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const calendar = await load();
      expect(calendar!.editions[0].engagedRiders[0].quadrennialChampionships).toEqual({
        time_trial: { riderId: RIDER, championshipType: "time_trial" },
      });
    } finally { warning.mockRestore(); }
  });

  it("removes stale compact RPC jerseys using the already loaded current country", async () => {
    fixture.rows.riders[0].country_id = "co";
    fixture.rows.countries.push({ id: "co", name: "Colombie", iso_alpha2: "CO", continent_code: "america" });
    fixture.rows.riders[0].championship_titles = [
      { championship_type: "road", country_code: "AM", country_name: "Arménie" },
      { championship_type: "time_trial", country_code: "CO", country_name: "Colombie" },
      { championship_type: "continental_asia_road" },
      { championship_type: "continental_asia_time_trial" },
      { championship_type: "world_road" },
      { championship_type: "quadrennial_time_trial" },
    ];

    const calendar = await load();
    const rider = calendar!.editions[0].engagedRiders[0];

    expect(rider.nationalChampionships).toEqual({
      time_trial: { riderId: RIDER, countryCode: "CO", countryName: "Colombie", championshipType: "time_trial", nationalDesign: undefined },
    });
    expect(rider.continentalChampionships).toBeUndefined();
    expect(rider.worldChampionships).toMatchObject({ road: { championshipType: "road" } });
    expect(rider.quadrennialChampionships).toMatchObject({ time_trial: { championshipType: "time_trial" } });
    expect(fixture.calls.filter(call => call.source === "countries")).toHaveLength(1);
    expect(fixture.calls.filter(call => call.source === "get_race_calendar_rider_context")).toHaveLength(1);
    expect(fixture.calls.some(call => call.source === "rider_national_championship_titles" || call.source === "riders")).toBe(false);
  });

  it("retains both inclusive edges, previous-season carry-over and earlier replays even on J28", async () => {
    const calendar = await load();
    const preparations = riderPreparations(calendar);
    expect(preparations[0]).toMatchObject({ bonusStartGameDay: MIN_DAY - 5, bonusEndGameDay: MIN_DAY });
    expect(preparations.at(-1)).toMatchObject({ bonusStartGameDay: MAX_DAY, bonusEndGameDay: MAX_DAY + 5 });
    expect(calendar!.editions[0].stages.map((stage) => stage.gameDayIndex)).toEqual([MIN_DAY, MAX_DAY]);
    expect(preparations.some((row) => row.bonusStartGameDay === MIN_DAY)).toBe(true);
    expect(preparations.some((row) => row.bonusStartGameDay > MAX_DAY || row.bonusEndGameDay < MIN_DAY)).toBe(false);
  });

  it("uses the same overlap filters before pagination when the new RPC is unavailable", async () => {
    const compact = await load();
    fixture.calls = []; fixture.filters = []; fixture.compactUnavailable = true;
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const fallback = await load();
      expect(riderPreparations(fallback)).toEqual(riderPreparations(compact));
      expect(fixture.filters.filter((filter) => filter.source === "rider_performance_preparations")).toEqual([
        { source: "rider_performance_preparations", operator: "in", key: "rider_id", value: [RIDER] },
        { source: "rider_performance_preparations", operator: "neq", key: "status", value: "cancelled" },
        { source: "rider_performance_preparations", operator: "lte", key: "bonus_start_game_day", value: MAX_DAY },
        { source: "rider_performance_preparations", operator: "gte", key: "bonus_end_game_day", value: MIN_DAY },
      ]);
      expect(fixture.calls.filter((call) => call.source === "rider_performance_preparations")).toHaveLength(1);
    } finally { warning.mockRestore(); }
  });

  it("does not paginate thousands of obsolete preparations in the fallback", async () => {
    fixture.rows.rider_performance_preparations.unshift(...Array.from({ length: 1500 }, (_, index) => preparation(index - 2000, index - 1995)));
    fixture.compactUnavailable = true;
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      expect(riderPreparations(await load())).toHaveLength(4);
      expect(fixture.calls.filter((call) => call.source === "rider_performance_preparations")).toHaveLength(1);
    } finally { warning.mockRestore(); }
  });

  it.each([[2, 56, 83], [3, 84, 111], [5, 140, 167], [7, 196, 230], [10, 301, 335]])("derives year %s bounds from the loaded season, never the wall clock", async (year, minimumDay, maximumDay) => {
    fixture.rows.seasons[0].game_year = year;
    await load();
    expect(fixture.calls.find((call) => call.source === "get_race_calendar_rider_context")?.args).toEqual({
      p_rider_ids: [RIDER], p_min_game_day: minimumDay, p_max_game_day: maximumDay, p_include_personality: true,
    });
  });

  it("loads actual and projected race days and personalities in one batch for the selectable roster", async () => {
    fixture.rows.get_current_team_race_roster_options = [
      { rider_id: RIDER, country_iso_alpha2: "FR", current_form: 80 },
      { rider_id: "debutant", country_iso_alpha2: "BE", current_form: 75 },
    ];
    fixture.rows.get_registration_season_race_days_v3 = [
      { rider_id: RIDER, season_race_days: 29, projected_season_race_days: 34, has_etapovore: true, personality_key: "metronome" },
      { rider_id: "debutant", season_race_days: 0, projected_season_race_days: 2, has_etapovore: false },
    ];
    fixture.rows.rider_condition_states = [{ rider_id: RIDER, season_day_id: "day-28", morale: 71 }];

    const riders = await getCurrentTeamRaceRosterOptions(fixture.client as Client, "edition");

    expect(riders.map(({ riderId, morale, seasonRaceDays, projectedSeasonRaceDays, hasEtapovore, personalityKey }) =>
      ({ riderId, morale, seasonRaceDays, projectedSeasonRaceDays, hasEtapovore, personalityKey }))).toEqual([
      { riderId: RIDER, morale: 71, seasonRaceDays: 29, projectedSeasonRaceDays: 34, hasEtapovore: true, personalityKey: "metronome" },
      { riderId: "debutant", morale: 60, seasonRaceDays: 0, projectedSeasonRaceDays: 2, hasEtapovore: false, personalityKey: null },
    ]);
    expect(fixture.calls.filter(({ source }) => source === "get_registration_season_race_days_v3")).toEqual([
      { source: "get_registration_season_race_days_v3", args: { p_season_id: "season", p_rider_ids: [RIDER, "debutant"] } },
    ]);
    expect(fixture.calls.some(({ source }) => source === "rider_season_ratings")).toBe(false);
  });

  it("keeps the season projection before the new RPC is visible", async () => {
    fixture.projectionError = { message: "RPC not visible", code: "PGRST202" };
    fixture.rows.get_current_team_race_roster_options = [
      { rider_id: RIDER, country_iso_alpha2: "FR", current_form: 80 },
    ];
    fixture.rows.get_registration_season_race_days_v2 = [
      { rider_id: RIDER, season_race_days: 29, projected_season_race_days: 34, has_etapovore: true },
    ];

    const [rider] = await getCurrentTeamRaceRosterOptions(fixture.client as Client, "edition");

    expect(rider).toMatchObject({ seasonRaceDays: 29, projectedSeasonRaceDays: 34, hasEtapovore: true, personalityKey: null });
    expect(fixture.calls.filter(({ source }) => source.startsWith("get_registration_season_race_days"))).toEqual([
      { source: "get_registration_season_race_days_v3", args: { p_season_id: "season", p_rider_ids: [RIDER] } },
      { source: "get_registration_season_race_days_v2", args: { p_season_id: "season", p_rider_ids: [RIDER] } },
    ]);
    expect(fixture.calls.some(({ source }) => source === "rider_season_ratings")).toBe(false);
  });

  it("keeps actual race days and personalities available when the projection fails", async () => {
    fixture.projectionError = { message: "race-days projection not available" };
    fixture.rows.seasons[0].game_year = 5;
    fixture.rows.get_current_team_race_roster_options = [
      { rider_id: RIDER, country_iso_alpha2: "FR", current_form: 80 },
      { rider_id: "debutant", country_iso_alpha2: "BE", current_form: 75 },
    ];
    fixture.rows.rider_season_ratings = [
      { rider_id: RIDER, season_id: "previous-season", season_race_days: 45 },
      { rider_id: RIDER, season_id: "season", season_race_days: 29, riders: { personality_key: "metronome", rider_special_abilities: [{ ability_code: "etapovore" }] } },
      { rider_id: "debutant", season_id: "season", season_race_days: 0 },
      { rider_id: "other-team", season_id: "season", season_race_days: 18 },
    ];
    fixture.rows.rider_condition_states = [{ rider_id: RIDER, season_day_id: "day-28", morale: 71 }];

    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    const riders = await getCurrentTeamRaceRosterOptions(fixture.client as Client, "edition")
      .finally(() => warning.mockRestore());

    expect(riders.map(({ riderId, morale, seasonRaceDays }) => ({ riderId, morale, seasonRaceDays }))).toEqual([
      { riderId: RIDER, morale: 71, seasonRaceDays: 29 },
      { riderId: "debutant", morale: 60, seasonRaceDays: 0 },
    ]);
    expect(riders.every((rider) => rider.projectedSeasonRaceDays === undefined)).toBe(true);
    expect(riders[0].hasEtapovore).toBe(true);
    expect(riders[0].personalityKey).toBe("metronome");
    expect(fixture.calls.filter(({ source }) => source === "rider_season_ratings")).toHaveLength(1);
    expect(fixture.filters.filter(({ source }) => source === "rider_season_ratings")).toEqual([
      { source: "rider_season_ratings", operator: "eq", key: "season_id", value: "season" },
      { source: "rider_season_ratings", operator: "in", key: "rider_id", value: [RIDER, "debutant"] },
      { source: "rider_season_ratings", operator: "eq", key: "riders.rider_special_abilities.ability_code", value: "etapovore" },
    ]);
  });
});
