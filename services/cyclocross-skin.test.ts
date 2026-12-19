import { beforeEach, describe, expect, it, vi } from "vitest";

import { getRaceCyclistSkinPalette } from "@/components/game/race-cyclist";
import { practiceField } from "@/lib/game/cyclocross-practice";
import type { CxPilotData } from "@/lib/game/cyclocross-types";
import { loadCxSkin } from "./cyclocross-skin";

const mock = vi.hoisted(() => ({ from: vi.fn(), cache: new Map<string, unknown>() }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({ from: mock.from }) }));
vi.mock("next/cache", () => ({
  unstable_cache: (load: (...args: unknown[]) => Promise<unknown>) => async (...args: unknown[]) => {
    const key = JSON.stringify(args);
    if (!mock.cache.has(key)) mock.cache.set(key, await load(...args));
    return mock.cache.get(key);
  },
}));

const id = (n: number) => "10000000-0000-4000-8000-00000000000" + n;
const riders = practiceField().slice(0, 5).map((r, i) => ({ ...r, id: id(i) }));
const season = id(8);
const pilot: CxPilotData = {
  teamId: id(9), now: 0, roster: riders.slice(0, 2),
  races: [{
    id: season + "-forest", course: "forest", name: "Test", start: 100, state: null,
    riders: [...riders.slice(1).reverse(), { ...riders[4], id: "bot-demo-4" }],
  }],
};

function fixture(data: object[]) {
  const query = {
    select: vi.fn().mockReturnThis(), in: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
    returns: vi.fn().mockResolvedValue({ data, error: null }),
  };
  mock.from.mockReturnValue(query);
  return query;
}

beforeEach(() => {
  mock.cache.clear();
  vi.resetAllMocks();
});

describe("Carnation des coureurs CX", () => {
  it("retrouve les palettes route des avatars v1, v2, v3, vétérans et sans profil, sans divulguer les sources", async () => {
    const rows = [
      { id: id(0), avatar_profile_key: "central_africa", avatar_seed: 777, ratings: [{ age: 20 }] },
      { id: id(1), avatar_profile_key: "north_america", avatar_seed: -42, ratings: [{ age: 24 }] },
      { id: id(2), avatar_profile_key: "east_asia", avatar_seed: "-1000000000881", ratings: [{ age: 41 }] },
      { id: id(3), avatar_profile_key: "europe_west", avatar_seed: 422, ratings: [{ age: 90 }] },
      { id: id(4), avatar_profile_key: null, avatar_seed: null, ratings: [] },
    ];
    const query = fixture([...rows, { ...rows[0], id: id(7) }]);
    const colors = await loadCxSkin(pilot);
    expect(mock.from).toHaveBeenCalledWith("riders");
    expect(query.select).toHaveBeenCalledWith("id, avatar_profile_key, avatar_seed, ratings:rider_season_ratings(age)");
    expect(query.in).toHaveBeenCalledWith("id", riders.map(r => r.id));
    expect(query.eq).toHaveBeenCalledWith("ratings.season_id", season);
    expect(colors).toEqual(Object.fromEntries(rows.map(row => [row.id, getRaceCyclistSkinPalette({
      id: row.id, avatarProfileKey: row.avatar_profile_key, avatarSeed: row.avatar_seed, age: row.ratings[0]?.age ?? 25,
    })])));
    expect(colors[id(1)]).toEqual({ skinTone: "#794933", skinShadow: "#60301A" });
    expect(colors[id(3)].skinTone).toBe("#B8D2C9");
    await loadCxSkin({ ...pilot, now: 5000, roster: [...pilot.roster].reverse() });
    expect(mock.from).toHaveBeenCalledTimes(1);
    await loadCxSkin({ ...pilot, races: [{ ...pilot.races[0], id: id(6) + "-forest" }] });
    expect(mock.from).toHaveBeenCalledTimes(2);
  });

  it("charge uniquement les coureurs de l’effectif pour un essai sans course programmée", async () => {
    const query = fixture([{ id: id(1), avatar_profile_key: "north_america", avatar_seed: "-42" }]);
    expect(await loadCxSkin({ ...pilot, races: [] })).toEqual({
      [id(1)]: { skinTone: "#794933", skinShadow: "#60301A" },
    });
    expect(query.in).toHaveBeenCalledWith("id", [id(0), id(1)]);
    expect(query.select).toHaveBeenCalledWith("id, avatar_profile_key, avatar_seed");
    expect(query.eq).not.toHaveBeenCalled();
  });

  it("laisse le direct continuer en cas de panne et ne demande jamais les avatars fictifs", async () => {
    const query = fixture([]);
    await expect(loadCxSkin({ ...pilot, roster: practiceField(), races: [] })).resolves.toEqual({});
    expect(mock.from).not.toHaveBeenCalled();
    query.returns.mockResolvedValueOnce({ data: null, error: { message: "private" } });
    await expect(loadCxSkin(pilot)).resolves.toEqual({});
    await expect(loadCxSkin(pilot)).resolves.toEqual({});
    expect(mock.from).toHaveBeenCalledTimes(2);
  });
});
