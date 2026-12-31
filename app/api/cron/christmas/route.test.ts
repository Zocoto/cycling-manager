import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { CHRISTMAS_ENDS_AT } from "@/lib/game/christmas-event";
import { GET } from "./route";
import { GET as retry } from "./retry/route";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({ rpc }) }));

const secret = "local-christmas-test";
const request = () => new Request("https://example.org/api/cron/christmas", {
  headers: { authorization: `Bearer ${secret}` },
});
const reply = (data: object) => rpc.mockResolvedValueOnce({ data, error: null });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-31T23:06:00Z"));
  vi.stubEnv("CRON_SECRET", secret);
  vi.stubEnv("VERCEL_ENV", "production");
  rpc.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("Paris Christmas closing", () => {
  it("runs just after the five-minute grace period in December UTC, with January recovery", () => {
    const { crons } = JSON.parse(readFileSync("vercel.json", "utf8")) as {
      crons: { path: string; schedule: string }[];
    };
    const schedules = new Map(crons.map(({ path, schedule }) => [path, schedule]));
    const first = new Date(Date.parse(CHRISTMAS_ENDS_AT) + 6 * 60_000);
    const [minutes, ...rest] = schedules.get("/api/cron/christmas")!.split(" ");
    expect(Number(minutes.split(",")[0])).toBe(first.getUTCMinutes());
    expect(rest).toEqual([String(first.getUTCHours()), String(first.getUTCDate()), String(first.getUTCMonth() + 1), "*"]);
    expect(schedules.get("/api/cron/christmas/retry")).toBe("11 0,1,6,18 * 1 *");
  });

  it("protects both routes and refuses early or preview settlement", async () => {
    for (const handler of [GET, retry]) {
      expect((await handler(new Request(request().url))).status).toBe(401);
    }
    vi.setSystemTime(new Date("2026-12-31T23:04:59.999Z"));
    expect(await (await GET(request())).json()).toEqual({ skipped: true });
    vi.setSystemTime(new Date("2026-12-31T23:05:00Z"));
    vi.stubEnv("VERCEL_ENV", "preview");
    expect(await (await retry(request())).json()).toEqual({ skipped: true });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("freezes then pays 51 contributors in two separate batches on the first run", async () => {
    reply({ snapshotFrozen: true, processed: 0 });
    reply({ processed: 50, failed: 0, finalSettled: false });
    reply({ processed: 1, failed: 0, finalSettled: true });
    expect(await (await GET(request())).json()).toMatchObject({
      snapshotFrozen: true, processed: 51, failed: 0, finalSettled: true,
    });
    expect(rpc.mock.calls).toEqual(Array(3).fill(["settle_christmas_event"]));
    reply({ processed: 0, finalSettled: true });
    expect(await (await retry(request())).json()).toMatchObject({ processed: 0, finalSettled: true });
    expect(rpc).toHaveBeenCalledTimes(4);
  });

  it("stops on a lock or cooling-down rows, retaining failure counts across batches", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    reply({ busy: true });
    expect(await (await GET(request())).json()).toMatchObject({ busy: true });
    expect(rpc).toHaveBeenCalledTimes(1);
    reply({ processed: 49, failed: 1, retryAfterSeconds: 3600, finalSettled: false });
    reply({ processed: 0, failed: 0, retryAfterSeconds: null, finalSettled: false });
    expect(await (await retry(request())).json()).toMatchObject({
      processed: 49, failed: 1, retryAfterSeconds: 3600, finalSettled: false,
    });
    expect(rpc).toHaveBeenCalledTimes(3);
  });

  it("bounds calls and lets a later run continue after a database error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockResolvedValue({ data: { processed: 50, finalSettled: false }, error: null });
    await GET(request());
    expect(rpc).toHaveBeenCalledTimes(4);
    rpc.mockResolvedValueOnce({ data: null, error: { message: "private diagnostic" } });
    const error = await retry(request());
    expect(error.status).toBe(500);
    expect(await error.text()).not.toContain("private diagnostic");
    expect(rpc).toHaveBeenCalledTimes(5);
  });
});
