import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  table: vi.fn(),
  from: vi.fn(),
  filter: vi.fn(),
  context: vi.fn(),
  sessions: vi.fn(),
  conditions: vi.fn(),
}));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({ from: mocks.from }) }));
vi.mock("@/services/team-training", () => ({ loadTeamTrainingContext: mocks.context }));
vi.mock("@/services/team-training-history", () => ({ loadTeamTrainingHistory: mocks.sessions }));
vi.mock("@/services/rider-condition-history", () => ({ loadRiderConditionHistory: mocks.conditions }));

import { getTeamTrainingExport } from "./team-training-export";

const days = [
  { id: "day-1", day_number: 1, calendar_date: "2026-12-04" },
  { id: "day-2", day_number: 2, calendar_date: "2026-12-05" },
];
const rider = { rider_id: "rider-1", rider: { first_name: "Lou", last_name: "Martin" } };
const session = {
  rider_id: rider.rider_id,
  season_day_id: "day-1",
  status: "completed",
  intensity: 30,
  domain: "rouleur",
  minimum_form: 65,
  trainer_level: 3,
  trainer_specialty: "time_trial",
  trainer_country_match: true,
  physiotherapist_level: 1,
  form_before: 82,
  form_delta: -1,
  form_after: 81,
  progress_milli: { time_trial: 250 },
  decline_milli: { sprint: 100 },
  rating_changes: { time_trial: 1, sprint: -1 },
  processed_at: "2026-12-04T06:00:00Z",
  personality_bonus_percentage: "2.5",
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.context.mockResolvedValue({
    teamSeason: { team_id: "team-1", display_name: "Mon équipe" },
    season: { id: "season-6", name: "Saison 6", current_day_number: 2 },
  });
  mocks.from.mockImplementation((tableName: string) => {
    const filter = (...args: unknown[]) => {
      mocks.filter(tableName, ...args);
      return query;
    };
    const query = {
      select: () => query,
      eq: filter,
      gte: filter,
      lte: filter,
      order: () => query,
      range: () => query,
      returns: async () => ({ data: mocks.table(tableName), error: null }),
    };
    return query;
  });
  mocks.table.mockImplementation((name: string) => name === "season_days" ? days : [rider]);
  mocks.sessions.mockResolvedValue({ data: [], error: null });
  mocks.conditions.mockResolvedValue({ data: [], error: null });
});

describe("team training export data", () => {
  it("only requests elapsed season days and sessions for its team's current riders", async () => {
    const data = await getTeamTrainingExport("auth-user", "en");

    expect(mocks.context).toHaveBeenCalledWith(expect.anything(), "auth-user");
    expect(mocks.filter).toHaveBeenCalledWith("season_days", "day_number", 2);
    expect(mocks.filter).toHaveBeenCalledWith("rider_contracts", "team_id", "team-1");
    expect(mocks.filter).toHaveBeenCalledWith("rider_contracts", "status", "active");
    expect(mocks.sessions).toHaveBeenCalledWith(expect.anything(), "season-6", ["rider-1"], "team-1");
    expect(data?.sheets[0].rows).toEqual([]);
  });

  it("carries numeric results for every attribute and leaves missing condition values blank", async () => {
    mocks.sessions.mockResolvedValue({
      data: [
        { ...session, season_day_id: "day-2", status: "skipped_low_form" },
        { ...session, season_day_id: "future-day" },
        { ...session, rider_id: "other-rider" },
        session,
      ],
      error: null,
    });
    mocks.conditions.mockResolvedValue({
      data: [{ rider_id: "rider-1", season_day_id: "day-1", form: 81, fatigue: 0, morale: "72.4" }],
      error: null,
    });

    const data = await getTeamTrainingExport("auth-user", "fr");
    expect(data?.sheets).toHaveLength(1);
    const sheet = data!.sheets[0];
    expect(sheet.rows).toHaveLength(2);
    expect(sheet.rows[0]).toHaveLength(sheet.columns.length);
    expect(sheet.columns.filter((column) => column.startsWith("Variation "))).toHaveLength(13);
    expect(sheet.columns.filter((column) => column.startsWith("Progression "))).toHaveLength(13);
    expect(sheet.columns.filter((column) => column.startsWith("Déclin "))).toHaveLength(13);
    const row = Object.fromEntries(sheet.columns.map((column, index) => [column, sheet.rows[0][index]]));
    expect(row).toMatchObject({
      Coureur: "Lou Martin",
      Jour: 1,
      Date: "2026-12-04",
      "Variation CLM": 1,
      "Variation SPR": -1,
      "Progression CLM": 0.25,
      "Déclin SPR": 0.1,
      "Déclin MON": 0,
      "Forme après séance": 81,
      "Fatigue relevée": 0,
      "Moral relevé": 72.4,
      "Identifiant coureur": "rider-1",
    });
    expect(sheet.rows[1][sheet.columns.indexOf("Moral relevé")]).toBeNull();
    expect(data?.printSheets?.[0].rows[0]).toContain("SPR -1, CLM +1");
    expect(data?.printSheets?.[0].rows[0]).toContain("CLM +0,25");
    expect(data?.printSheets?.[0].rows[0]).toContain("SPR -0,1");
    expect(data?.printSheets?.[0].rows[1]).toContain("Repos · forme basse");
  });
});
