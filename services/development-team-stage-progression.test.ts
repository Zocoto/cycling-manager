import { beforeEach, describe, expect, it, vi } from "vitest";

const { admin } = vi.hoisted(() => ({ admin: { from: vi.fn() } }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => admin }));

import { getDevelopmentRiderProfile } from "./development-team";

type Row = Record<string, unknown>;
type Filter = { column: string; value: unknown };

function fixture({ ownRider = true, missingStage = false, missingReward = false } = {}) {
  const calls: Array<{ table: string; nullFilters: string[] }> = [];
  const common = {
    academy_rider_id: "junior", development_team_id: "dev", rider_name: "Nils Meyer",
    team_name: "École du Lac", country_code: "FR", elapsed_time_seconds: 7000,
    gap_to_winner_seconds: 1, points: 2,
  };
  const results: Row[] = [
    ...[1, 2, 3, 4].map((rank) => ({
      ...common, id: `stage-result-${rank}`, race_edition_id: "tour", stage_id: `stage-${rank}`,
      result_scope: "stage", rank,
    })),
    { ...common, id: "tour-final", race_edition_id: "tour", stage_id: null, result_scope: "general", rank: 2 },
    { ...common, id: "classic-final", race_edition_id: "classic", stage_id: null, result_scope: "general", rank: 7 },
  ];
  const stageProgressions = [
    { stage_number: 1, final_rank: 1, profile_type: "mountain", primary_rating_key: "mountain", projected_rating_changes: { mountain: 0.248 } },
    { stage_number: 2, final_rank: 2, profile_type: "hilly", primary_rating_key: "hills", projected_rating_changes: { hills: "0.144" } },
    { stage_number: 3, final_rank: 3, profile_type: "sprint", primary_rating_key: "sprint", projected_rating_changes: { sprint: 0.08 } },
    // Even an inconsistent ledger row must not announce an unsupported stage placing.
    { stage_number: 4, final_rank: 4, profile_type: "flat", primary_rating_key: "flat", projected_rating_changes: { flat: 0.016 } },
  ].filter((entry) => !missingReward || entry.stage_number !== 2);
  const progressions: Row[] = [
    ...stageProgressions.map((entry) => ({ ...entry, race_edition_id: "tour", academy_rider_id: "junior" })),
    { race_edition_id: "tour", academy_rider_id: "junior", stage_number: null, final_rank: 2, profile_type: "mixed", primary_rating_key: "endurance", projected_rating_changes: { endurance: 0.592, recovery: 0.108 } },
    { race_edition_id: "classic", academy_rider_id: "junior", stage_number: null, final_rank: 7, profile_type: "flat", primary_rating_key: "flat", projected_rating_changes: { flat: 0.016 } },
  ];
  const tables: Record<string, Row[]> = {
    sporting_directors: [{ id: "director" }],
    team_manager_assignments: [{ team_id: "own-team" }],
    seasons: [{ id: "season", name: "Saison 6", game_year: 6, current_day_number: 20 }],
    team_seasons: [{ display_name: "École du Lac" }],
    teams: [{}],
    development_team_roster: [{ development_team_id: "dev", academy_rider_id: "junior", race_number: 1 }],
    development_teams: [{ id: "dev", team_id: ownRider ? "own-team" : "rival-team", season_id: "season", display_name: "École du Lac", status: "active", roster_locked_at: null, jersey_pattern: "classic", jersey_primary_color: "#176951", jersey_secondary_color: "#FFFDF4", jersey_accent_color: "#F2C94C" }],
    youth_academy_riders: [{
      id: "junior", team_id: ownRider ? "own-team" : "rival-team", joined_season_id: "season",
      joined_day_number: 1, country_id: "fr", first_name: "Nils", last_name: "Meyer", birth_game_year: -11,
      archetype: "climber", potential_steps: 6, avatar_profile_key: "generic", avatar_seed: "123",
      mountain: 5, hills: 5, flat: 5, time_trial: 5, cobbles: 5, sprint: 5, acceleration: 5,
      downhill: 5, endurance: 5, resistance: 5, recovery: 5, breakaway: 5, prologue: 5,
      training_priority: "mountain", native_special_ability_code: null, status: "active",
      promotion_game_year: null, career_race_days: 4,
    }],
    countries: [{ id: "fr", name: "France", iso_alpha2: "FR" }],
    development_race_results: results,
    development_race_editions: [
      { id: "tour", name: "Mini-tour", season_id: "season" },
      { id: "classic", name: "Classique du Lac", season_id: "season" },
    ],
    development_race_stages: [1, 2, 3, 4].filter((number) => !missingStage || number !== 3)
      .map((number) => ({ id: `stage-${number}`, name: `Étape ${number}`, stage_number: number })),
    development_race_podium_progression: progressions,
    junior_championship_titles: [],
    academy_competition_rider_links: [],
  };

  admin.from.mockImplementation((table: string) => {
    const nullFilters: string[] = [];
    const filters: Filter[] = [];
    const query = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn((column: string, value: unknown) => { filters.push({ column, value }); return query; }),
      in: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      is: vi.fn((column: string) => { nullFilters.push(column); return query; }),
      rows: () => {
        calls.push({ table, nullFilters: [...nullFilters] });
        const rows = tables[table];
        if (!rows) throw new Error(`Unexpected table: ${table}`);
        // Context filters use auth/ownership columns omitted from their minimal rows.
        return rows.filter((row) => nullFilters.every((column) => row[column] == null))
          .filter((row) => filters.every(({ column, value }) => !(column in row) || row[column] === value));
      },
      returns: vi.fn(async () => ({ data: query.rows(), error: null })),
      maybeSingle: vi.fn(async () => ({ data: query.rows()[0] ?? null, error: null })),
    };
    return query;
  });
  return { calls };
}

beforeEach(() => { admin.from.mockReset(); });

describe("junior stage podium progression presentation", () => {
  it("joins all three stage podium gains to the correct stage while preserving final rewards", async () => {
    const { calls } = fixture();
    const profile = await getDevelopmentRiderProfile("owner", "junior");
    expect(profile?.results.filter((result) => result.scope === "stage").map((result) => result.podiumProgression)).toEqual([
      { stageNumber: 1, rank: 1, profileType: "mountain", primaryRatingKey: "mountain", ratingChanges: { mountain: 0.248 } },
      { stageNumber: 2, rank: 2, profileType: "hilly", primaryRatingKey: "hills", ratingChanges: { hills: 0.144 } },
      { stageNumber: 3, rank: 3, profileType: "sprint", primaryRatingKey: "sprint", ratingChanges: { sprint: 0.08 } },
      null,
    ]);
    expect(profile?.results.find((result) => result.id === "tour-final")?.podiumProgression).toMatchObject({ stageNumber: null, rank: 2, ratingChanges: { endurance: 0.592, recovery: 0.108 } });
    expect(profile?.results.find((result) => result.id === "classic-final")?.podiumProgression).toMatchObject({ stageNumber: null, rank: 7, ratingChanges: { flat: 0.016 } });
    expect(calls.filter((call) => call.table === "development_race_podium_progression")).toHaveLength(1);
  });

  it("does not invent a gain when the stage or its recorded reward is missing", async () => {
    fixture({ missingStage: true, missingReward: true });
    const profile = await getDevelopmentRiderProfile("owner", "junior");
    expect(profile?.results.find((result) => result.id === "stage-result-1")?.podiumProgression).not.toBeNull();
    expect(profile?.results.find((result) => result.id === "stage-result-2")?.podiumProgression).toBeNull();
    expect(profile?.results.find((result) => result.id === "stage-result-3")?.podiumProgression).toBeNull();
  });

  it("continues to hide rival stage progression while showing their final standings rewards", async () => {
    const { calls } = fixture({ ownRider: false });
    const profile = await getDevelopmentRiderProfile("owner", "junior");
    expect(profile?.results.filter((result) => result.scope === "stage").every((result) => result.podiumProgression === null)).toBe(true);
    expect(profile?.results.filter((result) => result.scope === "general").every((result) => result.podiumProgression !== null)).toBe(true);
    expect(calls.find((call) => call.table === "development_race_podium_progression")?.nullFilters).toEqual(["stage_number"]);
  });
});
