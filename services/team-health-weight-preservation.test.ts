import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(), rpc: vi.fn(), quotes: {} as unknown, rows: {} as Record<string, unknown>,
  conditionRanges: [] as Array<[number, number]>, weightRanges: [] as Array<[number, number]>,
  weightOrders: [] as Array<Array<{ key: string; ascending: boolean }>>,
  riderAbilityFilters: [] as string[],
}));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({ from: mocks.from, rpc: mocks.rpc }) }));

import { getCurrentTeamHealthOverview } from "./team-health";

function prepareRiders(riderIds: string[]) {
  Object.assign(mocks.rows, {
    rider_contracts: riderIds.map(rider_id => ({ rider_id })),
    riders: riderIds.map(id => ({ id, country_id: "country", first_name: "Test", last_name: id,
      height_cm: 180, weight_kg: "75.0", baseline_weight_kg: "75.0", physiology_version: 1 })),
    rider_season_ratings: [],
    season_days: [{ id: "day", day_number: 22, calendar_date: "2026-11-30" }],
    rider_injuries: [], rider_form_camps: [], countries: [],
    rider_condition_states: [], rider_nutrition_interventions: [], rider_morale_events: [],
    rider_weight_events: [], halloween_rider_effects: [],
  });
}

describe("medical weight-program preservation preview", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.conditionRanges = [];
    mocks.weightRanges = [];
    mocks.weightOrders = [];
    mocks.riderAbilityFilters = [];
    mocks.quotes = { nutritionists: [], protocols: [], weightProgramFormPreservationPercentage: 27.5 };
    mocks.rpc.mockImplementation(async (rpc: string) => ({ data: rpc === "get_recent_supplement_use_counts" ? [] : mocks.quotes, error: null }));
    const rows: Record<string, unknown> = mocks.rows = {
      sporting_directors: { id: "director" }, team_manager_assignments: { team_id: "team" },
      seasons: { id: "season", name: "Saison 4", game_year: 4, starts_on: "2026-11-09", current_day_number: 22 },
      team_seasons: { id: "team-season", team_id: "team", display_name: "Club", cash_balance: 10_000, currency: "EUR" },
      rider_contracts: [], medical_protocol_catalog: [], staff_contracts: [],
    };
    mocks.from.mockImplementation((table: string) => {
      if (!(table in rows)) throw new Error(`Unexpected medical query: ${table}`);
      const filters: Array<(row: Record<string, string>) => boolean> = [];
      const orders: Array<{ key: string; ascending: boolean }> = [];
      const paginated = table === "rider_condition_states" || table === "rider_weight_events";
      if (table === "rider_weight_events") mocks.weightOrders.push(orders);
      let requestedRange: [number, number] | null = null;
      let page = (rows[table] as Record<string, string>[] | undefined) ?? [];
      const query = {
        select() { return query; },
        eq(key: string, value: string) {
          if (table === "halloween_rider_effects") filters.push(row => row[key] === value);
          if (table === "riders" && key === "rider_special_abilities.ability_code") {
            mocks.riderAbilityFilters.push(value);
          }
          return query;
        },
        in(key: string, values: string[]) {
          if (table === "halloween_rider_effects" || paginated) filters.push(row => values.includes(row[key]));
          if (table === "riders" && key === "rider_special_abilities.ability_code") {
            mocks.riderAbilityFilters.push(...values);
          }
          return query;
        },
        gte(key: string, value: string) {
          if (table === "halloween_rider_effects") {
            expect(value).toBe("2026-11-09 00:00:00 Europe/Paris");
            filters.push(row => row[key] >= "2026-11-08T23:00:00.000Z");
          }
          return query;
        },
        lte() { return query; },
        gt() { return query; },
        limit() { return query; },
        range(from: number, to: number) {
          if (paginated) {
            requestedRange = [from, to];
            (table === "rider_condition_states" ? mocks.conditionRanges : mocks.weightRanges).push(requestedRange);
            return query;
          }
          page = page.filter(row => filters.every(filter => filter(row))).slice(from, to + 1);
          return query;
        },
        maybeSingle: async () => ({ data: rows[table], error: null }),
        returns: async () => {
          if (!paginated) return { data: page, error: null };
          const ordered = page.filter(row => filters.every(filter => filter(row))).sort((a, b) => {
            for (const { key, ascending } of orders) {
              const compared = String(a[key]).localeCompare(String(b[key]));
              if (compared) return ascending ? compared : -compared;
            }
            return 0;
          });
          const [from, to] = requestedRange ?? [0, 999];
          return { data: ordered.slice(from, Math.min(to + 1, from + 1000)), error: null };
        },
        order(key: string, options?: { ascending?: boolean }) {
          if (paginated) orders.push({ key, ascending: options?.ascending !== false });
          return query;
        },
      };
      return query;
    });
  });

  it("uses the server's effective percentage in the existing medical request", async () => {
    expect(await getCurrentTeamHealthOverview("auth-user")).toMatchObject({ weightProgramFormPreservationPercentage: 27.5 });
    expect(mocks.rpc.mock.calls).toEqual([["get_team_medical_staff_effective_quotes", { p_team_id: "team", p_team_season_id: "team-season" }]]);
    expect(mocks.from.mock.calls.map(([table]) => table)).toEqual([
      "sporting_directors", "team_manager_assignments", "seasons", "team_seasons",
      "rider_contracts", "medical_protocol_catalog", "staff_contracts",
    ]);
  });

  it("only requests all special ability codes for the roster export", async () => {
    prepareRiders(["rider"]);
    Object.assign((mocks.rows.riders as object[])[0], {
      rider_special_abilities: [{ ability_code: "etapovore" }, { ability_code: "panache" }],
    });

    const defaultOverview = await getCurrentTeamHealthOverview("auth-user");
    const rosterOverview = await getCurrentTeamHealthOverview("auth-user", { includeAllAbilities: true });

    expect(mocks.riderAbilityFilters).toEqual(["etapovore"]);
    expect(defaultOverview?.riders[0]).toMatchObject({ hasEtapovore: true });
    expect(defaultOverview?.riders[0]?.abilityCodes).toBeUndefined();
    expect(rosterOverview?.riders[0]).toMatchObject({
      hasEtapovore: true,
      abilityCodes: ["etapovore", "panache"],
    });
  });

  it("includes weight talents in the existing rider query for Nutrition", async () => {
    prepareRiders(["rider"]);
    Object.assign((mocks.rows.riders as object[])[0], {
      rider_special_abilities: [
        { ability_code: "etapovore" }, { ability_code: "force_du_gabarit" },
        { ability_code: "plume_du_peloton" },
      ],
    });

    const overview = await getCurrentTeamHealthOverview("auth-user", { includeWeightTalents: true });

    expect(mocks.riderAbilityFilters).toEqual(["etapovore", "force_du_gabarit", "plume_du_peloton"]);
    expect(overview?.riders[0]).toMatchObject({
      hasEtapovore: true,
      abilityCodes: ["etapovore", "force_du_gabarit", "plume_du_peloton"],
    });
    expect(mocks.from).not.toHaveBeenCalledWith("rider_special_abilities");
  });

  it("includes each successful tea dose in the seasonal total only for Nutrition", async () => {
    const riderId = "rider-with-tea";
    const dose = { rider_id: riderId, item_id: "spectres-tea", used_at: "2026-11-08T23:00:00.000Z" };
    Object.assign(mocks.rows, {
      rider_contracts: [{ rider_id: riderId }],
      riders: [{ id: riderId, country_id: "country", first_name: "Test", last_name: "Rider",
        height_cm: 180.2, weight_kg: "76.0", baseline_weight_kg: "78.0", physiology_version: 1 }],
      rider_season_ratings: [],
      season_days: [{ id: "day", day_number: 22, calendar_date: "2026-11-30" }],
      rider_injuries: [], rider_form_camps: [], countries: [],
      rider_condition_states: [], rider_nutrition_interventions: [], rider_morale_events: [],
      rider_weight_events: [
        { id: "current-cut", rider_id: riderId, season_id: "season", source: "weight_cut", weight_delta_kg: "-0.6", weight_before_kg: "78.0", weight_after_kg: "77.4",
          applied_at: "2026-11-10T08:00:00Z", game_day_index: 100 },
        { id: "past-supplement", rider_id: riderId, season_id: "past", source: "supplement", weight_delta_kg: "0.8", weight_before_kg: "77.2", weight_after_kg: "78.0", applied_at: "2026-11-05T08:00:00Z" },
      ],
      halloween_rider_effects: [
        dose, { ...dose, used_at: "2026-11-10T12:00:00Z" },
        { ...dose, used_at: "2026-11-08T22:59:59Z" },
        { ...dose, rider_id: "another-rider" },
        { ...dose, item_id: "giants-syrup" },
      ],
    });

    const effectif = await getCurrentTeamHealthOverview("auth-user");
    expect(effectif?.riders[0]).toMatchObject({ seasonWeightDeltaKg: -0.6, seasonTeaWeightLossKg: 0 });
    expect(mocks.from).not.toHaveBeenCalledWith("halloween_rider_effects");

    const nutrition = await getCurrentTeamHealthOverview("auth-user", { includeConsumableWeight: true });
    expect(nutrition?.riders[0]).toMatchObject({
      weightKg: 76, seasonWeightDeltaKg: -2.6, seasonTeaWeightLossKg: 2,
      weightProgramCooldownDays: 0, nextWeightCutGameDayIndex: 105,
    });
    expect(mocks.weightRanges).toEqual([[0, 999], [0, 999]]);
    expect(mocks.from.mock.calls.filter(([table]) => table === "rider_weight_events")).toHaveLength(2);
  });

  it("counts only actual supplement gains at the 120 kg cap", async () => {
    const riderId = "rider-at-cap";
    prepareRiders([riderId]);
    mocks.rows.rider_weight_events = [
      { id: "capped", rider_id: riderId, season_id: "season", source: "supplement", game_day_index: 133,
        weight_before_kg: "119.9", weight_delta_kg: "0.3", weight_after_kg: "120.0", applied_at: "2026-11-30T10:00:00Z" },
      { id: "already-at-cap", rider_id: riderId, season_id: "season", source: "supplement", game_day_index: 132,
        weight_before_kg: "120.0", weight_delta_kg: "0.3", weight_after_kg: "120.0", applied_at: "2026-11-29T10:00:00Z" },
      { id: "past", rider_id: riderId, season_id: "past", source: "supplement", game_day_index: 100,
        weight_before_kg: "118.9", weight_delta_kg: "1.0", weight_after_kg: "119.9", applied_at: "2026-11-05T10:00:00Z" },
    ];

    const overview = await getCurrentTeamHealthOverview("auth-user", { includeConsumableWeight: true });
    expect(overview?.riders[0]).toMatchObject({ seasonWeightDeltaKg: 0.1, seasonTeaWeightLossKg: 0 });
    expect(mocks.weightRanges).toEqual([[0, 999]]);
    expect(mocks.from.mock.calls.filter(([table]) => table === "rider_weight_events")).toHaveLength(1);
  });

  it("keeps previous-season weight-program cooldowns without adding them to the new season balance", async () => {
    const riderId = "rider-across-seasons";
    prepareRiders([riderId]);
    Object.assign(mocks.rows, {
      seasons: { id: "season", name: "Saison 6", game_year: 6, starts_on: "2026-12-04", current_day_number: 1 },
      season_days: [{ id: "day", day_number: 1, calendar_date: "2026-12-04" }],
      rider_weight_events: [
        { id: "new-season", rider_id: riderId, season_id: "season", source: "supplement", game_day_index: 168,
          weight_before_kg: "74.6", weight_delta_kg: "0.2", weight_after_kg: "74.8", applied_at: "2026-12-04T10:00:00Z" },
        { id: "previous-team-season", rider_id: riderId, season_id: "past", source: "weight_gain", game_day_index: 166,
          weight_before_kg: "74.2", weight_delta_kg: "0.4", weight_after_kg: "74.6", applied_at: "2026-12-02T10:00:00Z",
          season_days: { calendar_date: "2026-12-02" } },
      ],
    });

    const overview = await getCurrentTeamHealthOverview("auth-user");
    expect(overview?.riders[0]).toMatchObject({
      seasonWeightDeltaKg: 0.2, weightProgramCooldownDays: 3, nextWeightCutGameDayIndex: 171,
    });
    expect(mocks.weightRanges).toEqual([[0, 999]]);
  });

  it("includes every seasonal weight event after 1000 rows and keeps a stable order for tied timestamps", async () => {
    const riderIds = Array.from({ length: 40 }, (_, index) => `rider-${String(index).padStart(2, "0")}`);
    prepareRiders(riderIds);
    const events = Array.from({ length: 26 }, (_, day) => riderIds.map((rider_id, index) => ({
      id: `event-${String(day).padStart(2, "0")}-${String(index).padStart(2, "0")}`,
      rider_id, season_id: "season", source: "supplement", game_day_index: 112 + day,
      weight_before_kg: (70 + day / 10).toFixed(1), weight_delta_kg: "0.1", weight_after_kg: (70 + (day + 1) / 10).toFixed(1),
      applied_at: `2026-11-${String(day + 3).padStart(2, "0")}T10:00:00Z`,
    }))).flat();
    mocks.rows.rider_weight_events = [
      ...events.reverse(),
      { id: "past-program", rider_id: riderIds[0], season_id: "past", source: "weight_gain", game_day_index: 100,
        weight_before_kg: "69.6", weight_delta_kg: "0.4", weight_after_kg: "70.0", applied_at: "2026-11-05T10:00:00Z" },
      { ...events[0], id: "foreign-rider", rider_id: "not-in-this-roster", weight_delta_kg: "5.0", weight_after_kg: "99.0" },
    ];

    const overview = await getCurrentTeamHealthOverview("auth-user");
    expect(overview?.riders).toHaveLength(40);
    expect(overview?.riders.every(rider => rider.seasonWeightDeltaKg === 2.6)).toBe(true);
    expect(overview?.riders.find(rider => rider.id === riderIds[0])).toMatchObject({
      weightProgramCooldownDays: 0, nextWeightCutGameDayIndex: 105,
    });
    expect(mocks.weightRanges).toEqual([[0, 999], [1000, 1999]]);
    expect(mocks.weightOrders).toEqual([
      [{ key: "applied_at", ascending: false }, { key: "id", ascending: false }],
      [{ key: "applied_at", ascending: false }, { key: "id", ascending: false }],
    ]);
    expect(mocks.from.mock.calls.filter(([table]) => table === "rider_weight_events")).toHaveLength(2);
  });

  it("keeps today's form and morale after more than 1000 historical condition rows", async () => {
    const riderIds = Array.from({ length: 40 }, (_, index) => `rider-${String(index).padStart(2, "0")}`);
    const days = Array.from({ length: 26 }, (_, index) => ({
      id: `day-${index + 1}`, day_number: index + 1, calendar_date: "2026-12-01",
    }));
    Object.assign(mocks.rows, {
      seasons: { id: "season", name: "Saison 5", game_year: 5, starts_on: "2026-11-06", current_day_number: 26 },
      rider_contracts: riderIds.map(rider_id => ({ rider_id })),
      riders: riderIds.map(id => ({ id, country_id: "country", first_name: "Test", last_name: id,
        height_cm: 180, weight_kg: 75, baseline_weight_kg: 75, physiology_version: 0 })),
      rider_season_ratings: [], season_days: [...days].reverse(),
      rider_injuries: [], rider_form_camps: [], countries: [],
      rider_condition_states: days.flatMap(day => riderIds.map(rider_id => ({
        rider_id, season_day_id: day.id, form: day.day_number === 26 ? 96 : 97.69,
        fatigue: 0, morale: day.day_number === 26 ? 66 : 72,
        updated_at: "2026-12-01T07:00:00Z",
      }))),
      rider_nutrition_interventions: [], rider_morale_events: [], rider_weight_events: [],
    });

    const overview = await getCurrentTeamHealthOverview("auth-user");
    expect(overview?.riders).toHaveLength(40);
    expect(overview?.riders.find(rider => rider.id === riderIds[0])).toMatchObject({ form: 96, morale: 66 });
    expect(overview?.riders.every(rider => rider.form === 96 && rider.morale === 66)).toBe(true);
    expect(mocks.conditionRanges).toEqual([[0, 999], [1000, 1999]]);
  });

  it.each([
    [null, 0], [{}, 0], [{ weightProgramFormPreservationPercentage: "15" }, 15],
    [{ weightProgramFormPreservationPercentage: -2 }, 0], [{ weightProgramFormPreservationPercentage: 999 }, 35],
    [{ weightProgramFormPreservationPercentage: "invalid" }, 0], [{ weightProgramFormPreservationPercentage: Infinity }, 0],
  ])("defaults or bounds an old/malformed payload (%j)", async (payload, expected) => {
    mocks.quotes = payload;
    expect((await getCurrentTeamHealthOverview("auth-user"))?.weightProgramFormPreservationPercentage).toBe(expected);
    expect(mocks.rpc).toHaveBeenCalledOnce();
  });
});
