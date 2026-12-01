import { describe, expect, it } from "vitest";
import { loadRiderConditionHistory } from "./rider-condition-history";

type Row = {
  rider_id: string;
  season_day_id: string;
  form: number;
  fatigue: number;
  morale: number;
  updated_at: string;
};
type Request = { ids: string[]; days: string[]; from: number; to: number; order: string[]; select: string };

function fixture(rows: Row[], failAt = -1) {
  const requests: Request[] = [];
  let active = 0;
  let peak = 0;
  const client = { from(table: string) {
    expect(table).toBe("rider_condition_states");
    const request: Request = { ids: [], days: [], from: 0, to: 999, order: [], select: "" };
    const builder = {
      select(columns: string) { request.select = columns; return builder; },
      in(key: string, values: string[]) {
        if (key === "rider_id") request.ids = values;
        else if (key === "season_day_id") request.days = values;
        else throw new Error(`Unexpected filter: ${key}`);
        return builder;
      },
      order(key: string) { request.order.push(key); return builder; },
      range(from: number, to: number) { request.from = from; request.to = to; return builder; },
      async returns() {
        const index = requests.length;
        requests.push(request);
        peak = Math.max(peak, ++active);
        await Promise.resolve();
        active--;
        if (index === failAt) return { data: null, error: { message: "read failed" } };
        return { error: null, data: rows
          .filter(row => request.ids.includes(row.rider_id) && request.days.includes(row.season_day_id))
          .sort((a, b) => a.rider_id.localeCompare(b.rider_id) || a.season_day_id.localeCompare(b.season_day_id))
          .slice(request.from, Math.min(request.to + 1, request.from + 1_000)) };
      },
    };
    return builder;
  } } as never;
  return { client, requests, peak: () => peak };
}

function history(riderCount: number, dayCount: number): Row[] {
  return Array.from({ length: riderCount }, (_, rider) => Array.from({ length: dayCount }, (_, day) => ({
    rider_id: `rider-${String(rider).padStart(3, "0")}`,
    season_day_id: `day-${String(day + 1).padStart(2, "0")}`,
    form: day === 25 ? 96 : 97.69,
    fatigue: day === 25 ? 4 : 2,
    morale: day === 25 ? 77 : 75,
    updated_at: day === 25 ? "2026-12-01T07:00:00Z" : "2026-11-30T17:00:00Z",
  }))).flat();
}

describe("bounded rider condition history", () => {
  it("loads current form and morale past the first 1,000-row response without duplicates", async () => {
    const rows = history(40, 26);
    const ids = [...new Set(rows.map(row => row.rider_id))];
    const days = [...new Set(rows.map(row => row.season_day_id))];
    const future = { ...rows[0], season_day_id: "day-27", form: 100, morale: 10 };
    const foreign = { ...rows[0], rider_id: "other-team" };
    const test = fixture([...rows, future, foreign]);
    const result = await loadRiderConditionHistory<Row>(test.client, [...ids, ids[0]], [...days, days[0]]);

    expect(result.error).toBeNull();
    expect(result.data).toHaveLength(1_040);
    expect(new Set(result.data.map(row => `${row.rider_id}:${row.season_day_id}`)).size).toBe(1_040);
    expect(result.data.find(row => row.rider_id === "rider-039" && row.season_day_id === "day-26"))
      .toMatchObject({ form: 96, fatigue: 4, morale: 77 });
    expect(result.data.some(row => row.season_day_id === "day-27" || row.rider_id === "other-team")).toBe(false);
    expect(test.requests.map(request => [request.from, request.to])).toEqual([[0, 999], [1_000, 1_999]]);
    expect(test.peak()).toBe(1);
    for (const request of test.requests) {
      expect(request.order).toEqual(["rider_id", "season_day_id"]);
      expect(request.select).toBe("rider_id, season_day_id, form, fatigue, morale, updated_at");
      expect(request.ids).toHaveLength(40);
      expect(request.days).toHaveLength(26);
    }
  });

  it("bounds large rider ID filters and database concurrency", async () => {
    const rows = history(205, 2);
    const test = fixture(rows);
    const result = await loadRiderConditionHistory<Row>(test.client, [...new Set(rows.map(row => row.rider_id))], ["day-01", "day-02"]);
    expect(result.data).toHaveLength(410);
    expect(result.error).toBeNull();
    expect(test.requests.map(request => request.ids.length)).toEqual([100, 100, 5]);
    expect(test.peak()).toBeLessThanOrEqual(2);
  });

  it("keeps small rosters to one request", async () => {
    const rows = history(12, 26);
    const test = fixture(rows);
    const result = await loadRiderConditionHistory<Row>(test.client, [...new Set(rows.map(row => row.rider_id))], [...new Set(rows.map(row => row.season_day_id))]);
    expect(result.data).toHaveLength(312);
    expect(test.requests).toHaveLength(1);
  });

  it.each([[[], ["day-01"]], [["rider-001"], []], [[], []]])("skips empty rider/day scopes", async (ids, days) => {
    const test = fixture([]);
    expect(await loadRiderConditionHistory<Row>(test.client, ids, days)).toEqual({ data: [], error: null });
    expect(test.requests).toHaveLength(0);
  });

  it("does not expose partial history when a later page fails", async () => {
    const rows = history(40, 26);
    const test = fixture(rows, 1);
    expect(await loadRiderConditionHistory<Row>(test.client,
      [...new Set(rows.map(row => row.rider_id))], [...new Set(rows.map(row => row.season_day_id))]))
      .toEqual({ data: [], error: { message: "read failed" } });
    expect(test.requests).toHaveLength(2);
  });
});
