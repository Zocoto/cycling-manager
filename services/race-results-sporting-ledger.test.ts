import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { buildStageSportingUnavailabilityRows } from "@/lib/game/stage-sporting-unavailabilities";

// Execute the real private persister with isolated storage, rather than adding
// a production export solely for a failure-ordering test.
const source = ts.createSourceFile("race-results.ts", readFileSync(join(process.cwd(), "services/race-results.ts"), "utf8"), ts.ScriptTarget.Latest, true);
const persister = source.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === "persistStageResult");
if (!persister) throw new Error("Official stage persister is missing");
const javascript = ts.transpileModule(`${persister.getText(source)}\npersistStageResult;`, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;

function fixture(failure: "ledger" | "first-classification") {
  const calls: string[] = [];
  const ledger = new Map<string, unknown>();
  const classifications: Array<Record<string, unknown>> = [];
  const persist = runInNewContext(javascript, {
    buildStageSportingUnavailabilityRows,
    calculateStageRaceTimeBonuses: () => ({}),
    requireRoster: (roster: Map<string, unknown>, id: string) => roster.get(id),
    assertQuery: (error: { message: string } | null) => { if (error) throw new Error(error.message); },
  }) as (args: Record<string, unknown>) => Promise<void>;
  const admin = {
    from: (table: string) => {
      if (table === "stage_rider_unavailabilities") return {
        upsert: async (rows: Array<Record<string, unknown>>, options: Record<string, unknown>) => {
          calls.push("ledger");
          expect(options).toEqual({ onConflict: "stage_id,rider_id", ignoreDuplicates: true });
          if (failure === "ledger") return { error: { message: "ledger unavailable" } };
          for (const row of rows) ledger.set(`${row.stage_id}:${row.rider_id}`, row);
          return { error: null };
        },
      };
      if (table === "stages") return { update: () => ({ eq: async () => {
        calls.push("completed"); return { error: null };
      } }) };
      throw new Error(`Unexpected storage call: ${table}`);
    },
    rpc: async (name: string, args: Record<string, unknown>) => {
      expect(name).toBe("replace_official_stage_results");
      calls.push("classification"); classifications.push(args);
      return { error: classifications.length === 1 ? { message: "classification unavailable" } : null };
    },
  };
  const args = {
    admin, edition: { id: "giro", raceFormat: "stage_race" },
    stage: { id: "stage-2", name: "Second stage", stageType: "road" },
    simulation: {
      results: [{ riderId: "starter", status: "finished", rank: 1, elapsedTimeSeconds: 100,
        injury: null, abandonment: null }],
      resolvedRiders: [], mountainPoints: {}, sprintPoints: {},
    },
    unavailableRiderIds: ["healed-after-stage-2", "another-edition"],
    editionRosterRiderIds: new Set(["starter", "healed-after-stage-2"]),
    rosterByRiderId: new Map([["starter", { rosterId: "roster-1" }]]),
    resultsOnly: true,
  };
  return { calls, ledger, classifications, run: () => persist(args) };
}

describe("official stage sporting ledger failure ordering", () => {
  it("does not homologate results if the sporting DNS cannot be recorded", async () => {
    const storage = fixture("ledger");
    await expect(storage.run()).rejects.toThrow("ledger unavailable");
    expect(storage.calls).toEqual(["ledger"]);
    expect(storage.classifications).toEqual([]);
  });

  it("preserves the DNS and retries idempotently if the later classification fails", async () => {
    const storage = fixture("first-classification");
    await expect(storage.run()).rejects.toThrow("classification unavailable");
    expect(storage.ledger.size).toBe(1);
    await storage.run();
    expect(storage.calls).toEqual(["ledger", "classification", "ledger", "classification", "completed"]);
    expect([...storage.ledger.values()]).toEqual([{
      stage_id: "stage-2", race_edition_id: "giro", rider_id: "healed-after-stage-2",
      reason: "did_not_start", result_status: "did_not_start", injury_id: null,
    }]);
    const rows = storage.classifications[1].p_rows as Array<{ race_roster_id: string }>;
    expect(rows.map((row) => row.race_roster_id)).toEqual(["roster-1"]);
  });
});
