import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  getDashboardSummary: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: mocks.createAdminClient,
}));

vi.mock("@/services/dashboard-fast-summary", () => ({
  getCurrentDashboardFastSummary: mocks.getDashboardSummary,
}));

import { getFanClubLiveData } from "./fan-club-data";

type QueryFilter = {
  column: string;
  kind: "eq" | "in";
  value: unknown;
};

class FakeAdminClient {
  readonly inFilters: Array<{ column: string; values: unknown[] }> = [];

  constructor(
    private readonly raceRosters = [
      {
        id: "00000000-0000-4000-8000-000000000005",
        rider_id: "00000000-0000-4000-8000-000000000006",
        race_registration_id: "00000000-0000-4000-8000-000000000007",
      },
    ],
  ) {}

  from(table: string) {
    return new FakeQuery(this, table);
  }

  readonly calls: string[] = [];
  rpc(name: string) {
    this.calls.push(name);
    if (name === "get_fan_club_daily_facts") {
      const id="00000000-0000-4000-8000-000000000006";
      return Promise.resolve({ data: {
        season:2, day:8, legacy:1000, headquarters:1, community:0, mediaFans:0, mediaFervor:0,
        riders:[{id, startYear:2, careerYears:[2], national:false, media:0}],
        events:this.raceRosters.map((row) => [id,2,6,"race_result",2,3,false,false,"Course",null,row.id]),
      }, error:null });
    }
    return Promise.resolve({ data:null, error:null });
  }

  resolve(table: string, filters: QueryFilter[]): unknown {
    if (table === "fan_club_profiles") {
      return { audience_day:8, audience_season:2, audience_breakdown:{foundation:250, riders:500, reputation:1000, recentResults:0, headquartersBonus:0}, supporter_count:1750, fervor:55, car_capacity_bonus:0 };
    }
    if (table === "race_registrations") {
      const currentTeamQuery = filters.some(
        (filter) =>
          filter.kind === "eq" && filter.column === "team_season_id",
      );
      return currentTeamQuery
        ? []
        : [
            {
              id: "00000000-0000-4000-8000-000000000007",
              race_edition_id: "00000000-0000-4000-8000-000000000008",
              team_season_id: null,
            },
          ];
    }

    return [];
  }
}

class FakeQuery {
  private readonly filters: QueryFilter[] = [];

  constructor(
    private readonly admin: FakeAdminClient,
    private readonly table: string,
  ) {}

  select() {
    return this;
  }

  eq(column: string, value: unknown) {
    this.filters.push({ column, kind: "eq", value });
    return this;
  }

  in(column: string, values: unknown[]) {
    this.admin.inFilters.push({ column, values });
    if (values.some((value) => value === null)) {
      throw new Error(`Filtre UUID invalide pour ${column}`);
    }
    this.filters.push({ column, kind: "in", value: values });
    return this;
  }

  not() {
    return this;
  }

  lte() {
    return this;
  }

  order() {
    return this;
  }

  range() {
    return this;
  }

  returns<T>() {
    return this as unknown as PromiseLike<{ data: T; error: null }>;
  }

  maybeSingle<T>() {
    return this as unknown as PromiseLike<{ data: T; error: null }>;
  }

  then<TResult1 = { data: unknown; error: null }, TResult2 = never>(
    onfulfilled?:
      | ((value: { data: unknown; error: null }) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    return Promise.resolve({
      data: this.admin.resolve(this.table, this.filters),
      error: null,
    }).then(onfulfilled, onrejected);
  }
}

function createSupabaseClient() {
  return {
    rpc: vi.fn().mockResolvedValue({
      data: [
        {
          rider_id: "00000000-0000-4000-8000-000000000006",
          first_name: "Alice",
          last_name: "Martin",
          country_id: "00000000-0000-4000-8000-000000000009",
          country_name: "France",
          mountain: 70,
          hills: 70,
          flat: 60,
          time_trial: 60,
          cobbles: 50,
          sprint: 65,
          acceleration: 65,
          downhill: 60,
          endurance: 70,
          resistance: 70,
          recovery: 70,
          breakaway: 60,
          prologue: 60,
        },
      ],
      error: null,
    }),
  };
}

describe("données du Fan Club", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getDashboardSummary.mockResolvedValue({
      teamId: "00000000-0000-4000-8000-000000000004",
      teamName: "Équipe actuelle",
      teamSeasonId: "00000000-0000-4000-8000-000000000003",
      seasonId: "00000000-0000-4000-8000-000000000002",
      seasonDayNumber: 8,
    });
  });

  it("sépare les résultats hors club du bilan du jour", async () => {
    const admin = new FakeAdminClient();
    mocks.createAdminClient.mockReturnValue(admin);
    const supabase = createSupabaseClient();

    const result = await getFanClubLiveData({
      supabase: supabase as never,
    });

    expect(result?.teamName).toBe("Équipe actuelle");
    expect(result?.supporterBreakdown.recentResults).toBe(0);
    expect(result?.riders[0].prestige?.points).toBe(5);
    expect(admin.inFilters.every(({ values }) => !values.includes(null))).toBe(
      true,
    );
  });

  it("lit un historique volumineux en un seul appel sans réécrire le bilan du jour", async () => {
    const raceRosters = Array.from({ length: 205 }, (_, index) => ({
      id: `roster-${index}`,
      rider_id: "00000000-0000-4000-8000-000000000006",
      race_registration_id: `registration-${index}`,
    }));
    const admin = new FakeAdminClient(raceRosters);
    mocks.createAdminClient.mockReturnValue(admin);

    const result = await getFanClubLiveData({
      supabase: createSupabaseClient() as never,
    });

    const historyFilters = admin.inFilters.filter(
      ({ column }) => column === "race_roster_id",
    );
    expect(result?.teamName).toBe("Équipe actuelle");
    expect(historyFilters).toHaveLength(0);
    expect(admin.calls.filter(name => name === "get_fan_club_daily_facts")).toHaveLength(1);
    expect(admin.calls).not.toContain("publish_fan_club_audience");
    expect(result?.riders[0].prestige?.points).toBeGreaterThan(200);
    expect(result?.supporterCount).toBe(1750);
    expect(
      historyFilters.every(({ values }) => values.length <= 100),
    ).toBe(true);
  });

  it("garde une course accessible après huit championnats nationaux", async () => {
    const championships = Array.from({ length: 8 }, (_, index) => ({
      id: `championship-${index}`,
      name: `Championnat national ${index + 1}`,
      day: 8,
      status: "scheduled",
    }));
    const editions = [
      { id: "enfer-des-dunes", name: "L’Enfer des Dunes", day: 9, status: "scheduled" },
      ...championships,
      { id: "finished", name: "Course terminée", day: 8, status: "completed" },
      { id: "cancelled", name: "Course annulée", day: 8, status: "cancelled" },
    ];
    const admin = new FakeAdminClient();
    const resolveDefault = admin.resolve.bind(admin);
    vi.spyOn(admin, "resolve").mockImplementation((table, filters) => {
      if (table === "race_registrations" && filters.some(
        ({ column, value }) => column === "status" && value === "accepted",
      )) {
        return editions.map(({ id }) => ({
          id: `registration-${id}`,
          race_edition_id: id,
          team_season_id: "00000000-0000-4000-8000-000000000003",
        }));
      }
      if (table === "race_editions") {
        return editions.map(({ id, name, status }) => ({
          id,
          race_id: id,
          season_id: "00000000-0000-4000-8000-000000000002",
          race_category_id: "category",
          display_name: name,
          status,
          host_country_id: null,
        }));
      }
      if (table === "stages") {
        return editions.map(({ id, name, day }) => ({
          id: `stage-${id}`,
          race_edition_id: id,
          season_day_id: `day-${day}`,
          stage_number: 1,
          name,
          distance_km: 150,
        }));
      }
      if (table === "season_days") {
        return [
          { id: "day-8", day_number: 8 },
          { id: "day-9", day_number: 9 },
        ];
      }
      return resolveDefault(table, filters);
    });
    mocks.createAdminClient.mockReturnValue(admin);

    const result = await getFanClubLiveData({
      supabase: createSupabaseClient() as never,
    });

    expect(result?.races.map(({ id }) => id)).toEqual([
      ...championships.map(({ id }) => id),
      "enfer-des-dunes",
    ]);
    expect(result?.races.at(-1)).toMatchObject({
      name: "L’Enfer des Dunes",
      timing: "J+1",
    });
  });
});
