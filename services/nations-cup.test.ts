import { beforeEach, describe, expect, it, vi } from "vitest";
import { PROFESSIONAL_NATIONS_CUP_EVENTS } from "@/lib/game/nations-cup-heats";

const mocks = vi.hoisted(() => ({ createAdmin: vi.fn(), publicCache: new Map<string, Promise<unknown>>(), standingsRpc: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: mocks.createAdmin }));
vi.mock("@/lib/performance/compact-data-cache", () => ({ compactDataCache: (load: (...args: unknown[]) => Promise<unknown>) => (...args: unknown[]) => {
  const key = JSON.stringify(args);
  if (!mocks.publicCache.has(key)) mocks.publicCache.set(key, load(...args));
  return mocks.publicCache.get(key);
} }));
import { getNationsCupOverview } from "./nations-cup";

type Row = Record<string, unknown>;
type QueryResponse = { data: Row[]; error: { message: string } | null };
type Request = { table: string; ids: string[]; range: [number, number] | null };
const id = (value: number) => `00000000-0000-4000-8000-${String(value).padStart(12, "0")}`;
const COUNTRY_COUNT = 251;
const seasonId = id(1);
const countryId = (index: number) => id(10_000 + index);
const teamId = (index: number) => id(500_000 + index);

function fixture(failureTable?: string) {
  const standings = Array.from({ length: COUNTRY_COUNT }, (_, index) => ({
    country_id: countryId(index), country_code: "BE", country_name: `Nation ${index}`,
    uci_rank: index + 1, division: 1, group_code: null, points: 250 - index,
    wins: index === 0 ? 5 : 0, podiums: index < 3 ? 5 : 0, events_count: 5,
    overall_rank: index + 1, division_rank: index + 1, group_rank: index + 1,
    projected_division: 1, movement_zone: "safe",
  }));
  const tables: Record<string, Row[]> = {
    seasons: [{ id: seasonId, name: "Saison 5", game_year: 5, current_day_number: 24, status: "active" }],
    national_federation_nations_cup_heats: [], races: [], race_editions: [], stages: [],
    race_results: [], race_rosters: [], riders: [], rider_contracts: [],
    team_seasons: Array.from({ length: COUNTRY_COUNT }, (_, index) => ({
      id: id(600_000 + index), team_id: teamId(index), season_id: seasonId,
      registration_country_id: countryId(index), display_name: `Club ${index}`,
    })),
    national_federation_nations_cup_assignments: standings.map(standing => ({
      season_id: seasonId, country_id: standing.country_id, division: 1, group_code: null,
    })),
  };
  for (const [eventIndex, event] of PROFESSIONAL_NATIONS_CUP_EVENTS.entries()) {
    const raceId = id(1_000 + eventIndex), editionId = id(2_000 + eventIndex);
    tables.national_federation_nations_cup_heats.push({
      season_id: seasonId, slot_key: event.slotKey, pool_key: "d1", division: 1,
      group_code: null, race_id: raceId, race_edition_id: editionId,
    });
    tables.races.push({ id: raceId, slug: event.slug });
    tables.race_editions.push({ id: editionId, race_id: raceId, status: "completed" });
    tables.stages.push({ id: id(3_000 + eventIndex), race_edition_id: editionId, profile_type: event.profileType });
    for (let country = 0; country < COUNTRY_COUNT; country++) {
      const sequence = eventIndex * COUNTRY_COUNT + country;
      const rosterId = id(100_000 + sequence), riderId = id(200_000 + sequence);
      tables.race_results.push({
        id: id(300_000 + sequence), race_edition_id: editionId,
        race_roster_id: rosterId, final_rank: country + 1, status: "classified",
      });
      tables.race_rosters.push({ id: rosterId, rider_id: riderId, country_id: countryId(country) });
      tables.riders.push({ id: riderId, country_id: countryId(country), first_name: `Rider ${country}`, last_name: `Event ${eventIndex}` });
      tables.rider_contracts.push({ id: id(400_000 + sequence), rider_id: riderId, team_id: teamId(country), status: "active" });
    }
  }
  const requests: Request[] = [];
  const completedReads: string[] = [];
  let active = 0, maximumActive = 0;
  const from = vi.fn((table: string) => {
    let rows = [...(tables[table] ?? [])];
    const request: Request = { table, ids: [], range: null };
    requests.push(request);
    const query = {
      select: () => query,
      eq: (key: string, value: unknown) => { rows = rows.filter(row => row[key] === value); return query; },
      in: (key: string, values: string[]) => {
        request.ids = values;
        if (values.length > 100) throw new Error("PostgREST URL exceeds the safe ID limit");
        rows = rows.filter(row => values.includes(String(row[key])));
        return query;
      },
      order: (key: string) => { rows.sort((a, b) => String(a[key]).localeCompare(String(b[key]))); return query; },
      range: (start: number, end: number) => { request.range = [start, end]; return query; },
      maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
      returns: async (): Promise<QueryResponse> => {
        active++;
        maximumActive = Math.max(maximumActive, active);
        await Promise.resolve();
        active--;
        completedReads.push(table);
        const [start, end] = request.range ?? [0, 999];
        return {
          data: rows.slice(start, Math.min(end + 1, start + 1000)),
          error: table === failureTable ? { message: "Bad Request" } : null,
        };
      },
      then: (resolve: (value: QueryResponse) => unknown, reject?: (reason: unknown) => unknown) => query.returns().then(resolve, reject),
    };
    return query;
  });
  mocks.createAdmin.mockReturnValue({
    from,
    rpc: mocks.standingsRpc.mockImplementation((name: string, args: { p_roster_ids?: string[] }) => {
      if (name === "get_nations_cup_roster_identities") return from("race_rosters").in("id", args.p_roster_ids ?? []);
      completedReads.push("standings");
      return Promise.resolve({ data: standings, error: null });
    }),
  });
  return { requests, completedReads, standings, tables, maximumActive: () => maximumActive };
}

beforeEach(() => { vi.clearAllMocks(); mocks.publicCache.clear(); });

describe("Nations Cup complete result loading", () => {
  it("reads final results after completed statuses and final standings after all result details", async () => {
    const f = fixture();
    await getNationsCupOverview();
    expect(f.completedReads.indexOf("race_results")).toBeGreaterThan(f.completedReads.lastIndexOf("race_editions"));
    expect(f.completedReads.at(-1)).toBe("standings");
  });

  it("loads more than 1000 results with bounded UUID filters and preserves every nation's results", async () => {
    const f = fixture();
    const overview = await getNationsCupOverview({ teamId: teamId(COUNTRY_COUNT - 1) });
    expect(overview?.standings).toHaveLength(COUNTRY_COUNT);
    expect(overview?.events).toHaveLength(PROFESSIONAL_NATIONS_CUP_EVENTS.length);
    expect(overview?.viewerFederation).toEqual({ countryId: countryId(250), division: 1, groupCode: null });
    expect(overview?.standings.map(standing => standing.overallRank)).toEqual(f.standings.map(standing => standing.overall_rank));
    const last = overview!.standings.at(-1)!;
    expect(last.countryId).toBe(countryId(250));
    for (const [eventIndex, event] of PROFESSIONAL_NATIONS_CUP_EVENTS.entries()) {
      expect(last.eventRanks[event.slug]).toBe(251);
      expect(last.eventResults[event.slug]).toEqual({
        rank: 251, riderId: id(200_000 + eventIndex * COUNTRY_COUNT + 250),
        firstName: "Rider 250", lastName: `Event ${eventIndex}`, teamName: "Club 250",
      });
    }
    expect(f.requests.every(request => request.ids.length <= 100)).toBe(true);
    expect(f.requests.filter(request => request.table === "race_results").map(request => request.range)).toEqual([[0, 999], [1000, 1999]]);
    for (const table of ["race_rosters", "riders", "rider_contracts", "team_seasons"]) {
      expect(f.requests.filter(request => request.table === table && request.ids.length).length).toBeGreaterThan(1);
    }
    expect(f.maximumActive()).toBeLessThanOrEqual(4);
  });

  it("keeps viewer federation selection isolated between two teams", async () => {
    const f = fixture();
    f.tables.national_federation_nations_cup_assignments[250].division = 2;
    f.tables.national_federation_nations_cup_assignments[250].group_code = "A";
    for (const [index, event] of PROFESSIONAL_NATIONS_CUP_EVENTS.entries()) {
      const race = id(9_000 + index), edition = id(9_100 + index);
      f.tables.races.push({ id: race, slug: `${event.slug}-d2-a` });
      f.tables.race_editions.push({ id: edition, race_id: race, status: "completed" });
      f.tables.national_federation_nations_cup_heats.push({ season_id: seasonId, slot_key: event.slotKey, pool_key: "d2-a", division: 2, group_code: "A", race_id: race, race_edition_id: edition });
    }
    const first = await getNationsCupOverview({ teamId: teamId(0) });
    const second = await getNationsCupOverview({ teamId: teamId(250) });
    expect(first?.viewerFederation?.countryId).toBe(countryId(0));
    expect(second?.viewerFederation?.countryId).toBe(countryId(250));
    expect(first?.standings).toEqual(second?.standings);
    expect(first?.events.every(event => !event.hrefSlug.endsWith("-d2-a"))).toBe(true);
    expect(second?.events.every(event => event.hrefSlug.endsWith("-d2-a"))).toBe(true);
    expect(mocks.standingsRpc).toHaveBeenCalledTimes(1);
  });

  it("exposes actual departures without adding queries and resolves cancelled heats", async () => {
    const f = fixture();
    f.tables.stages[0].departure_at = "2026-12-27T13:00:00Z";
    f.tables.stages[0].distance_km = 50;
    f.tables.race_editions.push({ id: id(9_001), race_id: id(9_002), status: "cancelled" });
    f.tables.races.push({ id: id(9_002), slug: "cancelled-heat" });
    f.tables.national_federation_nations_cup_heats.push({ ...f.tables.national_federation_nations_cup_heats[0], race_id: id(9_002), race_edition_id: id(9_001) });
    f.tables.race_editions[1].status = "cancelled";
    const overview = await getNationsCupOverview();
    expect(overview?.events[0]).toMatchObject({ departureAt: "2026-12-27T13:00:00Z", distanceKm: 50, status: "completed" });
    expect(overview?.events[1].status).toBe("cancelled");
    expect(f.requests.filter(request => request.table === "stages")).toHaveLength(1);
  });

  it("reports the failing query context instead of returning a partial Nations Cup", async () => {
    fixture("riders");
    await expect(getNationsCupOverview()).rejects.toThrow("Impossible de charger l’identité des coureurs Nations Cup : Bad Request");
  });

  it("keeps S6 results with the represented country after a rider is naturalised", async () => {
    const f = fixture();
    f.tables.seasons[0].game_year = 6;
    f.tables.riders[0].country_id = countryId(250);
    const overview = await getNationsCupOverview();
    expect(overview?.standings[0].eventResults[PROFESSIONAL_NATIONS_CUP_EVENTS[0].slug]?.riderId).toBe(id(200_000));
    expect(overview?.standings[250].eventResults[PROFESSIONAL_NATIONS_CUP_EVENTS[0].slug]?.riderId).toBe(id(200_250));
    expect(mocks.standingsRpc).toHaveBeenCalledWith("get_nations_cup_roster_identities", { p_roster_ids: expect.any(Array) });
    expect(f.requests.every(request => request.ids.length <= 100)).toBe(true);
  });
});
