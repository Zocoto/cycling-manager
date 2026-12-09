import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SeasonDraftRider, SeasonDraftView } from "@/lib/game/season-draft";
import type { createSupabaseServerClient } from "@/lib/supabase/server";
import { createNationalChampionRiderJersey } from "@/lib/rider-jersey";
import { RIDER_RATING_AXES } from "@/lib/game/rider-profile";

const mocks = vi.hoisted(() => ({ jerseys: vi.fn() }));
vi.mock("@/services/rider-preview-championship-jersey", () => ({ getRiderChampionshipJerseyOverrides: mocks.jerseys }));
import { getSeasonDraftView } from "./season-draft";

type Client = Awaited<ReturnType<typeof createSupabaseServerClient>>;
const firstRiderId = "11111111-1111-4111-8111-111111111111";
const secondRiderId = "22222222-2222-4222-8222-222222222222";
const national = createNationalChampionRiderJersey({ countryCode: "NO", championshipType: "road" });
function rider(id = firstRiderId): SeasonDraftRider {
  return {
    id, firstName: "Jean", lastName: "Martin", countryCode: "NO", countryName: "Norvège", age: 24,
    potentialSteps: 8, avatarProfileKey: "europe_north", avatarSeed: "42",
    ratings: Object.fromEntries(RIDER_RATING_AXES.map((axis) => [axis.key, 70])) as SeasonDraftRider["ratings"],
    abilities: [], injuryUntil: null, poolRank: 1, score: 100, salaryPerSeason: 50000, selectedTeamId: null,
  };
}
function fixture(riders: SeasonDraftView["riders"] = [rider(), rider(secondRiderId)]) {
  const view: SeasonDraftView = {
    enabled: true, serverNow: "2026-12-09T12:00:00Z", firstGameYear: 6, edition: null,
    riders, participants: [], finance: null, mine: null,
  };
  const result = { data: view as unknown, error: null as { message: string } | null };
  const abortSignal = vi.fn(async () => result);
  const rpc = vi.fn(() => ({ abortSignal }));
  return { view, result, rpc, abortSignal, client: { rpc } as unknown as Client };
}
beforeEach(() => { vi.clearAllMocks(); mocks.jerseys.mockResolvedValue({ [firstRiderId]: national }); });

describe("draft championship portraits", () => {
  it("keeps the lightweight status poll free of all championship lookups even if a response includes riders", async () => {
    const f = fixture();
    expect(await getSeasonDraftView(f.client, false)).toBe(f.view);
    expect(f.rpc).toHaveBeenCalledExactlyOnceWith("get_season_draft_view", { p_full: false });
    expect(f.abortSignal).toHaveBeenCalledOnce();
    expect(mocks.jerseys).not.toHaveBeenCalled();
  });

  it("loads the full pool's title overrides in one batch without changing gameplay or selection data", async () => {
    const f = fixture([rider(), rider(), rider(secondRiderId)]);
    const snapshot = structuredClone(f.view);
    const result = await getSeasonDraftView(f.client);
    expect(f.rpc).toHaveBeenCalledExactlyOnceWith("get_season_draft_view", { p_full: true });
    expect(mocks.jerseys).toHaveBeenCalledOnce();
    expect(new Set(mocks.jerseys.mock.calls[0][0])).toEqual(new Set([firstRiderId, secondRiderId]));
    expect(result.riders).toHaveLength(3);
    expect(result.riders?.[0].championshipJersey).toEqual(national);
    expect(result.riders?.[1].championshipJersey).toEqual(national);
    expect(result.riders?.[2].championshipJersey).toBeNull();
    expect(result.riders?.[0].ratings).toEqual(snapshot.riders?.[0].ratings);
    expect(result.riders?.[0].salaryPerSeason).toBe(snapshot.riders?.[0].salaryPerSeason);
    expect(result.participants).toBe(f.view.participants);
    expect(result.serverNow).toBe(f.view.serverNow);
    expect(f.view).toEqual(snapshot);
  });

  it.each([
    { label: "empty", riders: [] },
    { label: "null", riders: null },
    { label: "omitted", riders: undefined },
  ])("skips cosmetic loading when the full draft has no rider portraits ($label)", async ({ riders }) => {
    const f = fixture(riders);
    // Omitted riders must remain omitted, rather than receiving fixture defaults.
    if (riders === undefined) delete f.view.riders;
    expect(await getSeasonDraftView(f.client, true)).toBe(f.view);
    expect(mocks.jerseys).not.toHaveBeenCalled();
  });

  it("keeps the full draft usable when the optional jersey lookup fails", async () => {
    const f = fixture();
    mocks.jerseys.mockRejectedValue(new Error("unavailable"));
    expect(await getSeasonDraftView(f.client, true)).toBe(f.view);
  });

  it("preserves authoritative RPC failures without attempting title loading", async () => {
    const f = fixture();
    f.result.error = { message: "unavailable" };
    f.result.data = null;
    await expect(getSeasonDraftView(f.client, true)).rejects.toThrow("Impossible de charger la draft : unavailable");
    expect(mocks.jerseys).not.toHaveBeenCalled();
  });
});
