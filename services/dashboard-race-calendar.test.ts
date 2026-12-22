import { describe, expect, it, vi } from "vitest";
import { getDashboardRaceCalendar } from "./dashboard-race-calendar";
import { gameSeasonDayCount } from "@/lib/game/season-clock";
import { getRaceProfileLabel } from "@/lib/game/race-calendar";
import type { createSupabaseServerClient } from "@/lib/supabase/server";

const calendarOptions = {
  seasonId: "season",
  seasonName: "S6",
  currentDayNumber: 7,
  reputationPoints: 23.75,
};

function calendarClient(failed = false, gameYear = 6) {
  const editions = Array.from({ length: 241 }, (_, i) => ({ id: `edition-${i}`, race_id: `race-${i}`,
    race_category_id: "category", display_name: `Race ${i}`, status: "planned", registration_policy: "open" }));
  const catalog = {
    gameYear,
    editions,
    races: editions.map(e => ({ id: e.race_id, country_id: "country", name: e.display_name,
      race_format: "classic", slug: e.id, competition_type: "standard", short_name: "OLD" })),
    days: [{ id: "day", day_number: 8, calendar_date: "2026-10-15", label: null }],
    categories: [{ id: "category", code: "world", name: "World", prestige_rank: 1 }],
    countries: [{ id: "country", name: "France", iso_alpha2: "FR", continent_code: "EU" }],
    stages: editions.map((e,i) => ({ id: `stage-${e.id}`, race_edition_id: e.id, season_day_id: "day",
      stage_number: 1, day_slot: "early", stage_type: "road", status: "planned", profile_type: i===0?"cobbles":"flat",
      profile_variant:i===0?"sprint_cobbles":i===1?"hilly_cobbles":i===2?"selective_cobbles":null,
      ...(i===1||i===2?{profile_type:"hilly"}:{}),distance_km: 120 })),
    registrations: [{ race_edition_id: "edition-0", registration_status: "accepted", roster_count: 4 }],
    regionalRaceContext: [],
    sponsorObjectives: [
      { race_edition_id: "edition-0", sponsor_role: "principal" },
      { race_edition_id: "edition-1", sponsor_role: "secondary" },
      { race_edition_id: "edition-2", sponsor_role: "principal" },
      { race_edition_id: "edition-2", sponsor_role: "secondary" },
    ],
  };
  const signals: AbortSignal[] = [];
  function query() {
    const q = {
      abortSignal: (signal: AbortSignal) => { signals.push(signal); return q; },
      then: (resolve: (result: unknown) => unknown) => Promise.resolve({
        data: failed ? null : catalog,
        error: failed ? { message: "network failure" } : null,
      }).then(resolve),
    };
    return q;
  }
  const supabase = {
    from: vi.fn(), rpc: vi.fn(query),
  } as unknown as Awaited<ReturnType<typeof createSupabaseServerClient>>;
  return { supabase, signals, catalog };
}

describe("dashboard calendar bounded reads", () => {
  it.each([[5, 28], [6, 28], [7, 35], [8, 35]])("uses the game year for the S%i day counter (%i days)", async (gameYear, expectedDays) => {
    const mock = calendarClient(false, gameYear);
    const calendar = await getDashboardRaceCalendar(mock.supabase, {
      ...calendarOptions, seasonName: "Saison en cours",
    });
    expect(calendar.gameYear).toBe(gameYear);
    expect(gameSeasonDayCount(calendar.gameYear)).toBe(expectedDays);
    expect(mock.supabase.rpc).toHaveBeenCalledTimes(1);
    expect(mock.supabase.from).not.toHaveBeenCalled();
  });
  it.each([
    ["S6", 6, "OLD"],
    ["Saison 7", 7, null],
    ["S8", 8, null],
  ] as const)("uses the game year for renamed %s races without another query", async (seasonName, gameYear, shortName) => {
    const mock = calendarClient(false, gameYear);
    mock.catalog.editions[0].display_name = "Sakura Meguri";
    const calendar = await getDashboardRaceCalendar(mock.supabase, { ...calendarOptions, seasonName });
    expect(calendar.gameYear).toBe(gameYear);
    expect(calendar.editions[0]).toMatchObject({ name: "Sakura Meguri", shortName });
    expect(calendar.editions[1].shortName).toBe("OLD");
    expect(mock.supabase.rpc).toHaveBeenCalledOnce();
    expect(mock.supabase.from).not.toHaveBeenCalled();
  });

  it("shows the cobbled variant without loading segments or changing the sporting profile", async () => {
    const mock=calendarClient();
    const calendar = await getDashboardRaceCalendar(mock.supabase, calendarOptions);
    const stage=calendar.editions.flatMap(e=>e.stages).find(s=>s.id==="stage-edition-0")!;
    expect(stage.profileType).toBe("cobbles");
    expect(getRaceProfileLabel(stage)).toBe("Sprint / Pavé");
    const hybrid=calendar.editions.flatMap(e=>e.stages).find(s=>s.id==="stage-edition-1")!;
    expect(hybrid.profileType).toBe("hilly");
    expect(getRaceProfileLabel(hybrid)).toBe("Pavé / Vallonné");
    const dominant=calendar.editions.flatMap(e=>e.stages).find(s=>s.id==="stage-edition-2")!;
    expect(dominant.profileType).toBe("hilly");
    expect(getRaceProfileLabel(dominant)).toBe("Pavés");
    expect(mock.supabase.from).not.toHaveBeenCalledWith("stage_segments");
  });
  it("reads the scoped catalog, registrations and eligibility using one request and deadline", async () => {
    const mock = calendarClient();
    const calendar = await getDashboardRaceCalendar(mock.supabase, calendarOptions);
    expect(calendar.editions).toHaveLength(241);
    expect(calendar.editions.every(e => e.stages.length === 1)).toBe(true);
    expect(mock.supabase.from).not.toHaveBeenCalled();
    expect(calendar.editions[0]?.currentTeamRegistration).toEqual({ status: "accepted", rosterCount: 4 });
    expect(mock.supabase.rpc).toHaveBeenCalledTimes(1);
    expect(mock.supabase.rpc).toHaveBeenCalledWith(
      "get_current_dashboard_race_calendar_window",
      { p_season_id: "season", p_current_day_number: 7, p_horizon_days: 4, p_reputation_points: 23 },
    );
    expect(new Set(mock.signals).size).toBe(1);
  });
  it("reads both sponsor roles with a single call and preserves double objectives", async () => {
    const mock = calendarClient();
    const calendar = await getDashboardRaceCalendar(mock.supabase, calendarOptions);
    expect(calendar.editions.slice(0, 4).map((edition) => [
      edition.id,
      edition.isSponsorObjective,
      Boolean(edition.isSecondarySponsorObjective),
    ])).toEqual([
      ["edition-0", true, false],
      ["edition-1", false, true],
      ["edition-2", true, true],
      ["edition-3", false, false],
    ]);
    expect(mock.supabase.rpc).toHaveBeenCalledTimes(1);
  });
  it("does not present an incomplete calendar as valid after a failed catalog request", async () => {
    await expect(getDashboardRaceCalendar(calendarClient(true).supabase, calendarOptions)).rejects.toThrow("network failure");
  });
});
