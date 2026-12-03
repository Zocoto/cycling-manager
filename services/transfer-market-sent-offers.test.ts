import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ admin: vi.fn(), capacity: vi.fn(), scouting: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: mocks.admin }));
vi.mock("@/services/team-roster-capacity", () => ({ loadTeamRosterCapacitySummary: mocks.capacity }));
vi.mock("@/services/scouting-visibility", () => ({ getTeamSeasonScoutingVisibility: mocks.scouting }));

import { getTransferMarketOverview } from "./transfer-market";

type Row = Record<string, unknown>;
type QueryRead = { table: string; fields: string; filters: Array<[string, unknown]> };

function fixture() {
  const offer = (id: string, rider: string, extra: Row = {}): Row => ({
    id, season_id: "s5", rider_id: rider, buyer_team_id: "own", seller_team_id: "seller",
    offered_amount: "1200", salary_per_season: "5000", offered_rider_id: null,
    offered_rider_salary_per_season: null, currency_code: "EUR", status: "pending",
    created_at: "2026-12-01T10:00:00Z", responded_at: null, effective_season_id: null, effective_season: null,
    ...extra,
  });
  const tables: Record<string, Row[]> = {
    sporting_directors: [{ id: "director", auth_user_id: "auth", status: "active" }],
    team_manager_assignments: [{ sporting_director_id: "director", team_id: "own", role: "general_manager", status: "active" }],
    seasons: [{ id: "s5", name: "Saison 5", game_year: 5, current_day_number: 28, status: "active" }],
    team_seasons: [
      { id: "own-s5", team_id: "own", season_id: "s5", display_name: "Own Team", cash_balance: "20000", currency: "EUR" },
      { id: "seller-s5", team_id: "seller", season_id: "s5", display_name: "Seller Team" },
      { id: "other-s5", team_id: "other", season_id: "s5", display_name: "Other Team" },
    ],
    transfer_market_listings: [], rider_contracts: [], team_infrastructures: [],
    team_finance_transactions: [{ team_season_id: "own-s5", status: "pending", amount: "-500" }],
    countries: [{ id: "fr", name: "France", iso_alpha2: "FR", is_active: true }],
    direct_transfer_offers: [
      offer("cash", "r1"),
      offer("trade", "r2", { seller_team_id: "other", offered_rider_id: "r3", offered_rider_salary_per_season: "4200", offered_amount: "300", created_at: "2026-12-03T10:00:00Z", effective_season_id: "s6", effective_season: { game_year: 6 } }),
      offer("deferred-cash", "r4", { offered_amount: "600", created_at: "2026-12-02T10:00:00Z", effective_season_id: "s6", effective_season: { game_year: 6 } }),
      offer("withdrawn", "r1", { status: "cancelled", offered_amount: "9999" }),
      offer("scheduled-arrival", "r5", { status: "accepted", effective_season_id: "s6", effective_season: { game_year: 6 } }),
      offer("accepted-immediate", "r6", { status: "accepted" }),
      offer("received", "r7", { buyer_team_id: "other", seller_team_id: "own" }),
      offer("scheduled-departure", "r8", { buyer_team_id: "other", seller_team_id: "own", status: "accepted", effective_season_id: "s6", effective_season: { game_year: 6 } }),
    ],
    riders: Array.from({ length: 9 }, (_, i) => ({ id: `r${i + 1}`, country_id: "fr", first_name: "Rider", last_name: String(i + 1), status: "active", avatar_profile_key: "europe_west", avatar_seed: i, potential_steps: 3 })),
    rider_season_ratings: Array.from({ length: 9 }, (_, i) => ({ rider_id: `r${i + 1}`, season_id: "s5", age: 25, mountain: 60, hills: 60, flat: 60, time_trial: 60, cobbles: 60, sprint: 60, acceleration: 60, downhill: 60, endurance: 60, resistance: 60, recovery: 60, breakaway: 60, prologue: 60 })),
  };
  const reads: QueryRead[] = [];
  const from = vi.fn((table: string) => {
    if (!(table in tables)) throw new Error(`Unexpected market table: ${table}`);
    const read: QueryRead = { table, fields: "", filters: [] }; reads.push(read);
    const predicates: Array<(row: Row) => boolean> = [];
    const order: Array<[string, boolean]> = [];
    let limit = Infinity;
    const result = () => ({ data: tables[table].filter(row => predicates.every(test => test(row))).sort((a, b) => {
      for (const [field, ascending] of order) {
        const compared = String(a[field]).localeCompare(String(b[field]));
        if (compared) return ascending ? compared : -compared;
      }
      return 0;
    }).slice(0, limit), error: null });
    const query = {
      select: vi.fn((fields: string) => { read.fields = fields; return query; }),
      eq: vi.fn((field: string, value: unknown) => { read.filters.push([field, value]); predicates.push(row => row[field] === value); return query; }),
      in: vi.fn((field: string, values: unknown[]) => { read.filters.push([field, values]); predicates.push(row => values.includes(row[field])); return query; }),
      not: vi.fn((field: string, op: string, value: unknown) => { expect(op).toBe("is"); expect(value).toBe(null); predicates.push(row => row[field] != null); return query; }),
      or: vi.fn().mockReturnThis(),
      order: vi.fn((field: string, options?: { ascending?: boolean }) => { order.push([field, options?.ascending !== false]); return query; }),
      limit: vi.fn((value: number) => { limit = value; return query; }),
      maybeSingle: vi.fn(async () => ({ ...result(), data: result().data[0] ?? null })),
      returns: vi.fn(async () => result()),
    };
    return query;
  });
  const rpc = vi.fn((_name: string, input: { p_rider_ids: string[] }) => ({ returns: vi.fn(async () => ({ data: input.p_rider_ids.map(rider_id => ({ rider_id, salary_per_season: 8000 })), error: null })) }));
  mocks.admin.mockReturnValue({ from, rpc });
  return { tables, reads, from, rpc };
}

const overview = (includeDirectOffers: boolean) => getTransferMarketOverview({} as never, "auth", {}, { includeDirectOffers });

beforeEach(() => {
  vi.clearAllMocks(); vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-03T12:00:00Z"));
  mocks.capacity.mockResolvedValue({ availableGeneralSlots: 5, baseLimit: 35, youthReserveSlots: 0 });
  mocks.scouting.mockResolvedValue({ active: false, activeUntil: null });
});
afterEach(() => vi.useRealTimers());

describe("sent direct transfer offers", () => {
  it("reuses the pending budget read to present cash, rider swaps and next-season offers in recent order", async () => {
    const f = fixture();
    const result = await overview(true);
    expect(result?.sentDirectOffers?.map(offer => offer.id)).toEqual(["trade", "deferred-cash", "cash"]);
    expect(result?.sentDirectOffers?.[0]).toMatchObject({
      amount: 300, buyerTeamId: "own", buyerTeamName: "Own Team", sellerTeamId: "other", sellerTeamName: "Other Team", effectiveSeasonYear: 6,
      rider: { id: "r2", firstName: "Rider", lastName: "2" }, offeredRider: { id: "r3", firstName: "Rider", lastName: "3", salaryPerSeason: 4200 },
    });
    expect(result?.sentDirectOffers?.[1]).toMatchObject({ amount: 600, sellerTeamName: "Seller Team", effectiveSeasonYear: 6, offeredRider: null });
    expect(result?.sentDirectOffers?.[2]).toMatchObject({ amount: 1200, effectiveSeasonYear: null, offeredRider: null });
    const pending = f.reads.filter(read => read.table === "direct_transfer_offers" && read.filters.some(([field, value]) => field === "status" && value === "pending"));
    expect(pending).toHaveLength(1);
    expect(pending[0].fields).toContain("effective_season:seasons!effective_season_id(game_year)");
    expect(f.reads.filter(read => read.table === "direct_transfer_offers")).toHaveLength(3);
  });

  it("keeps accepted deferred arrivals and departures separate from cancellable pending proposals", async () => {
    fixture();
    const result = await overview(true);
    expect(result?.directOffers.map(offer => offer.id).sort()).toEqual(["received", "scheduled-departure"]);
    expect(result?.scheduledTransfers).toHaveLength(2);
    expect(result?.scheduledTransfers).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "scheduled-arrival", direction: "arrival", counterpartTeamName: "Seller Team" }),
      expect.objectContaining({ id: "scheduled-departure", direction: "departure", counterpartTeamName: "Other Team" }),
    ]));
    expect(result?.sentDirectOffers?.every(offer => offer.status === "pending")).toBe(true);
    expect(result?.sentDirectOffers?.map(offer => offer.id)).not.toContain("scheduled-arrival");
  });

  it("does not hydrate outgoing riders or teams outside the offers tab and leaves the reservation calculation unchanged", async () => {
    const f = fixture();
    const hidden = await overview(false);
    expect(hidden?.sentDirectOffers).toEqual([]);
    expect(hidden?.directOffers).toEqual([]);
    expect(hidden?.scheduledTransfers).toEqual([]);
    expect(hidden).toMatchObject({ reservedBudget: 2100, cashBalance: 20000, projectedBudget: 19500, availableBudget: 17900 });
    expect(f.from).not.toHaveBeenCalledWith("riders");
    expect(f.from).not.toHaveBeenCalledWith("rider_season_ratings");
    expect(f.rpc).not.toHaveBeenCalled();
    expect(f.reads.filter(read => read.table === "team_seasons")).toHaveLength(1);
    const pending = f.reads.filter(read => read.table === "direct_transfer_offers");
    expect(pending).toHaveLength(1);
    expect(pending[0].fields).not.toContain("effective_season");

    const visible = await overview(true);
    expect(visible).toMatchObject({ reservedBudget: hidden?.reservedBudget, projectedBudget: hidden?.projectedBudget, availableBudget: hidden?.availableBudget });
    expect(visible?.sentDirectOffers).toHaveLength(3);
  });

  it("loads only listed riders on an auction view and keeps the leading bid in reserved funds", async () => {
    const f = fixture();
    f.tables.transfer_market_listings = [{
      id: "daily", rider_id: "r9", season_id: "s5", listing_type: "daily", status: "open", seller_team_id: null,
      market_date: "2026-12-03", daily_slot: 1, is_national_day_bonus: false, minimum_bid: "500", salary_per_season: "5000",
      currency_code: "EUR", opens_at: "2026-12-03T00:00:00Z", closes_at: "2026-12-03T18:00:00Z", created_at: "2026-12-03T00:00:00Z",
      winning_team_id: null, winning_bid: null, settled_at: null, has_received_bid: true,
    }];
    f.tables.transfer_market_bids = [{ id: "bid", listing_id: "daily", team_id: "own", amount: "800", created_at: "2026-12-03T10:00:00Z" }];
    const result = await overview(false);
    expect(result).toMatchObject({ reservedBudget: 2900, availableBudget: 17100 });
    expect(result?.auctionListings[0]).toMatchObject({ rider: { id: "r9" }, currentBid: 800, isOwnTeamLeading: true });
    expect(f.reads.find(read => read.table === "riders")?.filters).toEqual([["id", ["r9"]]]);
    expect(f.reads.filter(read => read.table === "direct_transfer_offers")).toHaveLength(1);
    expect(result?.sentDirectOffers).toEqual([]);
  });
});
