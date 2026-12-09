import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RiderJerseyAppearance } from "@/lib/rider-jersey";

const mocks = vi.hoisted(() => ({ admin: {} as unknown, titles: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => mocks.admin }));
vi.mock("@/services/rider-preview-championship-jersey", () => ({ getRiderChampionshipJerseyOverrides: mocks.titles }));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
import { getPublicTeamRiders } from "./public-rider-profile";

type Row = Record<string, unknown>;
const teamId = "11111111-1111-4111-8111-111111111111";
const firstRiderId = "22222222-2222-4222-8222-222222222222";
const secondRiderId = "33333333-3333-4333-8333-333333333333";
const championJersey: RiderJerseyAppearance = { status: "national-champion", countryCode: "FR", championshipType: "road", primaryColor: "#123456", secondaryColor: "#ffffff", accentColor: "#abcdef", pattern: "solid" };

function fixture() {
  const rows: Record<string, Row[]> = {
    seasons: [{ id: "season", status: "active" }],
    rider_contracts: [firstRiderId, firstRiderId, secondRiderId].map((rider_id) => ({ rider_id, team_id: teamId, status: "active" })),
    riders: [firstRiderId, secondRiderId].map((id, index) => ({ id, country_id: "country", first_name: index ? "Axel" : "Jean", last_name: index ? "Martin" : "Dupont", status: "professional", avatar_profile_key: "western_europe", avatar_seed: index + 10 })),
    countries: [{ id: "country", name: "France", iso_alpha2: "FR" }],
    rider_season_ratings: [firstRiderId, secondRiderId].map((rider_id) => ({ rider_id, season_id: "season", age: 24, mountain: 75, hills: 70, flat: 68, time_trial: 60, cobbles: 58, sprint: 51 })),
  };
  const from = vi.fn((table: string) => {
    const filters: Array<(row: Row) => boolean> = [];
    const result = () => ({ data: (rows[table] ?? []).filter((row) => filters.every((filter) => filter(row))), error: null });
    const query = {
      select: () => query,
      eq: (key: string, value: unknown) => { filters.push((row) => row[key] === value); return query; },
      in: (key: string, values: readonly unknown[]) => { filters.push((row) => values.includes(row[key])); return query; },
      returns: async () => result(),
      maybeSingle: async () => ({ data: result().data[0] ?? null, error: null }),
    };
    return query;
  });
  mocks.admin = { from };
  return { rows, from };
}

beforeEach(() => { vi.clearAllMocks(); mocks.titles.mockResolvedValue({}); });

describe("public team roster championship jerseys", () => {
  it("loads validated title metadata in one deduplicated batch and keeps natural ratings unchanged", async () => {
    fixture();
    mocks.titles.mockResolvedValue({ [firstRiderId]: championJersey });
    const riders = await getPublicTeamRiders(teamId);
    expect(mocks.titles).toHaveBeenCalledExactlyOnceWith([firstRiderId, secondRiderId]);
    expect(riders.find((rider) => rider.id === firstRiderId)?.championshipJersey).toMatchObject({ status: "national-champion", countryCode: "FR", championshipType: "road" });
    expect(riders.find((rider) => rider.id === secondRiderId)?.championshipJersey).toBeNull();
    expect(riders[0].primaryRatings).toEqual({ mountain: 75, hills: 70, flat: 68, timeTrial: 60, cobbles: 58, sprint: 51 });
  });

  it("preserves the jersey selected by the shared title priority resolver", async () => {
    fixture();
    mocks.titles.mockResolvedValue({ [firstRiderId]: { ...championJersey, status: "world-champion" } });
    const riders = await getPublicTeamRiders(teamId);
    expect(riders.find((rider) => rider.id === firstRiderId)?.championshipJersey?.status).toBe("world-champion");
  });

  it("keeps public riders visible with the club fallback if optional titles are unavailable", async () => {
    fixture();
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.titles.mockRejectedValue(new Error("unavailable"));
    const riders = await getPublicTeamRiders(teamId);
    expect(riders).toHaveLength(2);
    expect(riders.every((rider) => rider.championshipJersey === null)).toBe(true);
    errorLog.mockRestore();
  });

  it("skips title loading for invalid or empty public rosters", async () => {
    const f = fixture();
    expect(await getPublicTeamRiders("invalid")).toEqual([]);
    expect(f.from).not.toHaveBeenCalled();
    f.rows.rider_contracts = [];
    expect(await getPublicTeamRiders(teamId)).toEqual([]);
    expect(mocks.titles).not.toHaveBeenCalled();
  });
});
