import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { getEligibleChampionshipJerseyRows } from "./eligible-championship-jerseys";

function readSource(path: string) {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

describe("championship title query resilience", () => {
  it("splits a season-wide rider lookup into bounded PostgREST requests", async () => {
    const riderIds = Array.from({ length: 205 }, (_, index) =>
      `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    );
    const requestedChunks: string[][] = [];

    const client = {
      rpc: (name: string, args: { p_rider_ids: string[]; p_championship_types: string[] }) => {
        expect(name).toBe("get_active_rider_championship_jerseys");
        expect(args.p_championship_types).toEqual(["road"]);
        requestedChunks.push(args.p_rider_ids);
        return { range: async (from: number, to: number) => {
          expect([from, to]).toEqual([0, 999]);
          return { data: args.p_rider_ids.map((riderId) => ({
            rider_id: riderId, country_id: "fr", championship_type: "road",
          })), error: null };
        } };
      },
    } as unknown as Parameters<typeof getEligibleChampionshipJerseyRows>[0];
    const result = await getEligibleChampionshipJerseyRows(client, [...riderIds, riderIds[0], ""], ["road"]);

    expect(requestedChunks.map((chunk) => chunk.length)).toEqual([
      100,
      100,
      5,
    ]);
    expect(result.error).toBeNull();
    expect(result.data).toHaveLength(205);
  });

  it("skips the database when there are no riders", async () => {
    const client = {} as Parameters<typeof getEligibleChampionshipJerseyRows>[0];
    await expect(getEligibleChampionshipJerseyRows(client, [], ["road"]))
      .resolves.toEqual({ data: [], error: null });
  });

  it("keeps cosmetic jersey failures isolated from calendar registration", () => {
    const raceCalendarSource = readSource("services/race-calendar.ts");

    expect(raceCalendarSource).toContain(
      "Impossible de charger les maillots de champions nationaux du calendrier",
    );
    expect(raceCalendarSource).toContain(
      "Impossible de charger les maillots de champions du monde du calendrier",
    );
    expect(raceCalendarSource).toContain(
      "Impossible de charger les maillots de champions continentaux du calendrier",
    );
    expect(raceCalendarSource.match(/\.catch\(\(error: unknown\) =>/g)?.length).toBeGreaterThanOrEqual(3);
  });
});
