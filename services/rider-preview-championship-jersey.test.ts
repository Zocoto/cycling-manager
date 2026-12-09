import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ActiveChampionshipTitlesForRiders } from "@/services/rider-championship-titles";
import { normalizeNationalJerseyDraft } from "@/lib/game/national-jersey-preview";

const mocks = vi.hoisted(() => ({ load: vi.fn(), admin: {} }));
vi.mock("@/lib/performance/compact-data-cache", () => ({ compactDataCache: (fn: unknown) => fn }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => mocks.admin }));
vi.mock("@/services/rider-championship-titles", () => ({ getActiveChampionshipTitlesForRiders: mocks.load }));
import { getRiderChampionshipJerseyOverrides } from "./rider-preview-championship-jersey";

function emptyTitles(): ActiveChampionshipTitlesForRiders {
  return { national: new Map(), continental: new Map(), world: new Map(), quadrennial: new Map() };
}
beforeEach(() => { vi.clearAllMocks(); mocks.load.mockResolvedValue(emptyTitles()); });

describe("public championship jerseys for previews", () => {
  it("does not fetch an empty page", async () => {
    expect(await getRiderChampionshipJerseyOverrides([])).toEqual({});
    expect(mocks.load).not.toHaveBeenCalled();
  });

  it("loads a whole visible page once and deduplicates riders", async () => {
    const ids = Array.from({ length: 48 }, (_, index) => `rider-${index}`);
    expect(await getRiderChampionshipJerseyOverrides([...ids, ids[0], ""])).toEqual({});
    expect(mocks.load).toHaveBeenCalledExactlyOnceWith(mocks.admin, [...ids].sort());
  });

  it("transmits the active national design while preserving higher title priority", async () => {
    const titles = emptyTitles();
    const national = { riderId: "national", countryCode: "FR", countryName: "France", championshipType: "road" as const, nationalDesign: normalizeNationalJerseyDraft({ baseColor: "#13579B" }) };
    titles.national.set("national", national);
    titles.national.set("world", { ...national, riderId: "world" });
    titles.national.set("unrequested", { ...national, riderId: "unrequested" });
    titles.world.set("world", { riderId: "world", countryCode: "", countryName: "Monde", championshipType: "road" });
    mocks.load.mockResolvedValue(titles);
    const result = await getRiderChampionshipJerseyOverrides(["national", "world", "ordinary"]);
    expect(result.national).toMatchObject({ status: "national-champion", countryCode: "FR", nationalDesign: national.nationalDesign });
    expect(result.world).toMatchObject({ status: "world-champion" });
    expect(result.world.imagePath).toBeUndefined();
    expect(result.ordinary).toBeUndefined();
    expect(result.unrequested).toBeUndefined();
  });

  it("does not cache a cosmetic lookup failure as proof that no title exists", async () => {
    mocks.load.mockRejectedValueOnce(new Error("unavailable"));
    await expect(getRiderChampionshipJerseyOverrides(["rider"])).rejects.toThrow("unavailable");
    expect(await getRiderChampionshipJerseyOverrides(["rider"])).toEqual({});
    expect(mocks.load).toHaveBeenCalledTimes(2);
  });
});
