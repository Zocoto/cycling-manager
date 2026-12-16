import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getAuthenticatedUser } from "@/lib/supabase/authenticated-user";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { GET } from "./route";

vi.mock("@/lib/supabase/authenticated-user", () => ({ getAuthenticatedUser: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: vi.fn() }));

const stageId = "00000000-0000-4000-8000-000000000001";
let testTime = Date.UTC(2026, 11, 9);
const finished = {
  status: "completed",
  departure_at: null,
  distance_km: 150,
  results: [{ id: "result-id" }],
  simulation: { engine_version: "2026.12-v68" },
};

function query(data: unknown) {
  return {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    neq: vi.fn().mockReturnThis(),
    not: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    abortSignal: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data, error: null }),
  };
}

function mockReads(stage = query(finished), director = query({ id: "director-id" })) {
  const from = vi.fn((table: string) => table === "stages" ? stage : director);
  vi.mocked(createSupabaseServerClient).mockResolvedValue({ from } as unknown as Awaited<ReturnType<typeof createSupabaseServerClient>>);
  return { from, stage };
}

function read(id = stageId) {
  return GET(new Request(`https://game.test/api/races/stages/${id}/availability`), {
    params: Promise.resolve({ stageId: id }),
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(testTime += 60_000);
  vi.clearAllMocks();
  vi.mocked(getAuthenticatedUser).mockResolvedValue({ data: { user: { id: "user-id", email: undefined } }, error: null });
});
afterEach(() => vi.useRealTimers());

describe("race stage availability route", () => {
  it("returns a bounded availability projection for a non-national stage of the active season", async () => {
    const { from, stage } = mockReads();
    const result = await read();

    expect(result.status).toBe(200);
    expect(result.headers.get("Cache-Control")).toBe("private, no-store");
    await expect(result.json()).resolves.toEqual({ cancelled: false, resultsAvailable: true, simulationAvailable: true });
    expect(from.mock.calls).toEqual([["sporting_directors"], ["stages"]]);
    expect(stage.eq).toHaveBeenCalledWith("id", stageId);
    expect(stage.eq).toHaveBeenCalledWith("edition.season.status", "active");
    expect(stage.neq).toHaveBeenCalledWith("edition.status", "cancelled");
    expect(stage.not).toHaveBeenCalledWith("edition.race.competition_type", "in", "(national_road,national_time_trial)");
    expect(stage.limit).toHaveBeenCalledExactlyOnceWith(1, { referencedTable: "results" });
    expect(stage.select.mock.calls[0][0]).not.toMatch(/input_data|simulation_data/);
  });

  it("requires authentication before querying the stage", async () => {
    const { from } = mockReads();
    vi.mocked(getAuthenticatedUser).mockResolvedValueOnce({ data: { user: null }, error: null });

    expect((await read()).status).toBe(401);
    expect(from).not.toHaveBeenCalled();
  });

  it.each([
    ["completed", "2026.12-v68+tour-wear-v1", true],
    ["in_progress", "2026.12-v68+tour-wear-v1", false],
    ["completed", "2026.12-v68", false],
  ])("stops polling for an empty wear stage after settlement (%s, %s)", async (status, engine_version, resultsAvailable) => {
    mockReads(query({
      ...finished,
      status,
      departure_at: new Date(testTime - 3_600_000).toISOString(),
      results: [],
      simulation: { engine_version },
    }));

    await expect((await read()).json()).resolves.toEqual({
      cancelled: false,
      resultsAvailable,
      simulationAvailable: true,
    });
  });

  it("shares concurrent stage reads while checking each spectator", async () => {
    const director = query({ id: "director-id" });
    const { stage } = mockReads(query(finished), director);
    const responses = await Promise.all([read(), read(), read()]);

    expect(responses.map(result => result.status)).toEqual([200, 200, 200]);
    expect(getAuthenticatedUser).toHaveBeenCalledTimes(3);
    expect(director.maybeSingle).toHaveBeenCalledTimes(3);
    expect(stage.maybeSingle).toHaveBeenCalledTimes(1);

    vi.setSystemTime(testTime + 2_000);
    expect((await read()).status).toBe(200);
    expect(stage.maybeSingle).toHaveBeenCalledTimes(2);
  });

  it("still protects a stage stored in the shared cache", async () => {
    mockReads();
    expect((await read()).status).toBe(200);

    const { from } = mockReads(query(finished), query(null));
    expect((await read()).status).toBe(403);
    expect(from.mock.calls).toEqual([["sporting_directors"]]);
  });

  it("checks the release clock per request while using the same stage facts", async () => {
    const { stage } = mockReads(query({ ...finished, status: "planned", departure_at: new Date(testTime + 500).toISOString() }));
    const first = await read();
    expect((await first.json()).simulationAvailable).toBe(false);

    vi.setSystemTime(testTime + 500);
    const second = await read();
    expect((await second.json()).simulationAvailable).toBe(true);
    expect(stage.maybeSingle).toHaveBeenCalledTimes(1);
  });

  it("retries failed or missing stage reads immediately", async () => {
    const stage = query(finished);
    stage.maybeSingle.mockResolvedValueOnce({ data: null, error: new Error("Unavailable") });
    stage.maybeSingle.mockResolvedValueOnce({ data: null, error: null });
    mockReads(stage);

    expect((await read()).status).toBe(503);
    expect((await read()).status).toBe(404);
    expect((await read()).status).toBe(200);
    expect(stage.maybeSingle).toHaveBeenCalledTimes(3);
  });

  it("keeps scheduled simulations and results hidden before the start", async () => {
    mockReads(query({ ...finished, status: "planned", departure_at: "2100-01-01T14:00:00.000Z" }));
    const result = await read();
    await expect(result.json()).resolves.toEqual({ cancelled: false, resultsAvailable: false, simulationAvailable: false });
  });

  it("returns no readiness when there is no director or matching stage", async () => {
    mockReads(query(finished), query(null));
    expect((await read()).status).toBe(403);
    mockReads(query(null));
    expect((await read()).status).toBe(404);
  });

  it("rejects malformed stage IDs before reading authentication or data", async () => {
    expect((await read("unknown")).status).toBe(404);
    expect(createSupabaseServerClient).not.toHaveBeenCalled();
  });
});
