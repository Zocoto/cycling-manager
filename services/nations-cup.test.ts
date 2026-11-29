import { beforeEach, describe, expect, it, vi } from "vitest";
import { PROFESSIONAL_NATIONS_CUP_EVENTS } from "@/lib/game/nations-cup-heats";

const mocks = vi.hoisted(() => ({ createAdmin: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: mocks.createAdmin }));
import { getNationsCupOverview } from "./nations-cup";

type Row = Record<string, unknown>;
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
      tables.race_rosters.push({ id: rosterId, rider_id: riderId });
      tables.riders.push({ id: riderId, country_id: countryId(country), first_name: `Rider ${country}`, last_name: `Event ${eventIndex}` });
      tables.rider_contracts.push({ id: id(400_000 + sequence), rider_id: riderId, team_id: teamId(country), status: "active" });
    }
  }
  const requests: Request[] = [];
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
      returns: async () => {
        active++;
        maximumActive = Math.max(maximumActive, active);
        await Promise.resolve();
        active--;
        const [start, end] = request.range ?? [0, 999];
        return {
          data: rows.slice(start, Math.min(end + 1, start + 1000)),
          error: table === failureTable ? { message: "Bad Request" } : null,
        };
      },
    };
    return query;
  });
  mocks.createAdmin.mockReturnValue({
    from,
    rpc: async () => ({ data: standings, error: null }),
  });
  return { requests, standings, tables, maximumActive: () => maximumActive };
}

beforeEach(() => vi.clearAllMocks());

describe("Nations Cup complete result loading", () => {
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
    fixture();
    const first = await getNationsCupOverview({ teamId: teamId(0) });
    const second = await getNationsCupOverview({ teamId: teamId(250) });
    expect(first?.viewerFederation?.countryId).toBe(countryId(0));
    expect(second?.viewerFederation?.countryId).toBe(countryId(250));
    expect(first?.standings).toEqual(second?.standings);
  });

  it("reports the failing query context instead of returning a partial Nations Cup", async () => {
    fixture("riders");
    await expect(getNationsCupOverview()).rejects.toThrow("Impossible de charger l’identité des coureurs Nations Cup : Bad Request");
  });
});
