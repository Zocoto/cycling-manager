import { beforeEach, describe, expect, it, vi } from "vitest";

import { SPONSORS } from "@/data/sponsors";
import { DEFAULT_AMATEUR_JERSEY } from "@/lib/amateur-team";
import { practiceField } from "@/lib/game/cyclocross-practice";
import type { CxPilotData } from "@/lib/game/cyclocross-types";
import { loadCxKits } from "./cyclocross-kits";

const mock = vi.hoisted(() => ({
  from: vi.fn(), partners: vi.fn(), cache: new Map<string, unknown>(), cacheCall: vi.fn(),
}));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({ from: mock.from }) }));
vi.mock("@/services/public-game-news-secondary-sponsors", () => ({
  loadPublicGameNewsSecondarySponsors: mock.partners,
  publicGameNewsTeamSeasonKey: (id: string, season: string) => id + ":" + season,
}));
vi.mock("next/cache", () => ({
  unstable_cache: (load: (...args: unknown[]) => Promise<unknown>, _keys: string[], options: object) =>
    async (...args: unknown[]) => {
      mock.cacheCall(options, args);
      const key = JSON.stringify(args);
      if (!mock.cache.has(key)) mock.cache.set(key, await load(...args));
      return mock.cache.get(key);
    },
}));

const team = "10000000-0000-4000-8000-000000000002";
const amateur = "10000000-0000-4000-8000-000000000001";
const season = "10000000-0000-4000-8000-000000000010";
const sponsor = SPONSORS.find(s => s.jerseys.some(j => j.style === "modern"))!;
const selected = sponsor.jerseys.find(j => j.style === "modern")!;
const placement = { xPercent: 42, yPercent: 53, rotationDegrees: 15, scale: 0.8, colorMode: "white" };

function pilot(): CxPilotData {
  const riders = practiceField().slice(0, 3).map((r, i) => ({ ...r, teamId: i < 2 ? amateur : "bot-demo-team-1" }));
  return {
    teamId: team, now: 100, roster: [],
    races: [{ id: season + "-forest", course: "forest", start: 200, name: "Test", riders, state: null }],
  };
}

function query(data: object[], error: object | null = null) {
  return {
    select: vi.fn().mockReturnThis(), in: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(), returns: vi.fn().mockResolvedValue({ data, error }),
  };
}

const contract = { team_id: team, sponsor: { catalog_key: sponsor.id }, selected_jersey_id: selected.id };
const principal = {
  primaryColor: sponsor.colors.primary, secondaryColor: sponsor.colors.secondary, accentColor: sponsor.colors.accent,
  pattern: "diagonal", imagePath: selected.imagePath, logoPath: sponsor.logoPath, sponsorName: sponsor.name,
};

beforeEach(() => {
  mock.cache.clear();
  vi.resetAllMocks();
  mock.partners.mockResolvedValue(new Map());
});

describe("private CX team kits", () => {
  it("uses the current contract and season, disclosing only public artwork and placement", async () => {
    const contracts = query([contract, { ...contract, selected_jersey_id: "older" }]);
    const teams = query([{
      id: amateur, amateur_jersey_pattern: "chevron", amateur_jersey_primary_color: "#abcdef",
      amateur_jersey_secondary_color: null, amateur_jersey_accent_color: "invalid",
    }]);
    mock.from.mockReturnValueOnce(contracts).mockReturnValueOnce(teams);
    const partner = { name: "Partner", primaryColor: "#234567", accentColor: "#FFFFFF", logoPath: "/logo.webp" };
    mock.partners.mockResolvedValue(new Map([[team + ":" + season, {
      secondarySponsor: { ...partner, id: "private", prestige: 5 }, secondaryLogoPlacement: placement,
    }]]));
    expect(await loadCxKits(pilot())).toEqual({
      [team]: { ...principal, partner: { ...partner, placement } },
      [amateur]: { ...DEFAULT_AMATEUR_JERSEY, primaryColor: "#ABCDEF", pattern: "chevron" },
    });
    expect(mock.from.mock.calls).toEqual([["team_sponsor_contracts"], ["teams"]]);
    expect(contracts.in).toHaveBeenCalledWith("team_id", [amateur, team]);
    expect(contracts.eq).toHaveBeenCalledWith("role", "principal");
    expect(contracts.eq).toHaveBeenCalledWith("status", "active");
    expect(contracts.order).toHaveBeenCalledWith("created_at", { ascending: false });
    expect(teams.in).toHaveBeenCalledWith("id", [amateur]);
    expect(mock.partners).toHaveBeenCalledWith(expect.anything(), {
      teamSeasons: [amateur, team].map(team_id => ({ team_id, season_id: season })),
    });
  });

  it("shares the cache across DSs and live updates but changes keys on season rollover", async () => {
    mock.from.mockReturnValue(query([contract, { ...contract, team_id: amateur }]));
    const data = pilot();
    await loadCxKits(data);
    data.teamId = amateur;
    data.races[0].riders[0].teamId = team;
    data.now += 5000;
    await loadCxKits(data);
    expect(mock.cacheCall).toHaveBeenCalledWith({ revalidate: 180 }, [season, [amateur, team]]);
    expect(mock.from).toHaveBeenCalledTimes(1);
    expect(mock.partners).toHaveBeenCalledTimes(1);
    data.races[0].id = "20000000-0000-4000-8000-000000000010-forest";
    await loadCxKits(data);
    expect(mock.from).toHaveBeenCalledTimes(2);
  });

  it("can outfit the practice team without a calendar, ignoring demo teams", async () => {
    mock.from.mockReturnValue(query([contract]));
    const data = { ...pilot(), races: [] };
    expect(await loadCxKits(data)).toEqual({ [team]: principal });
    expect(await loadCxKits({ ...data, teamId: "demo-team-0" })).toEqual({});
    expect(mock.from).toHaveBeenCalledTimes(1);
    expect(mock.partners).not.toHaveBeenCalled();
  });

  it("keeps the principal kit when optional images fail and lets the race continue after a DB error", async () => {
    mock.from.mockReturnValueOnce(query([], { message: "private" }))
      .mockReturnValueOnce(query([contract])).mockReturnValueOnce(query([], { message: "private" }));
    mock.partners.mockRejectedValue(new Error("partner unavailable"));
    expect(await loadCxKits(pilot())).toEqual({});
    expect(await loadCxKits(pilot())).toEqual({ [team]: principal });
  });
});
