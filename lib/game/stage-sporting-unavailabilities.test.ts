import { describe, expect, it } from "vitest";
import { buildStageSportingUnavailabilityRows } from "./stage-sporting-unavailabilities";
import type { StageSimulationResult } from "./race-simulation";

type Result = Pick<StageSimulationResult["results"][number], "riderId" | "status" | "injury">;
const injury = {
  riderId: "injured", segmentNumber: 1, type: "contusion", diagnosisCode: "hip_contusion",
  label: "Contusion", severity: "minor", recoveryHours: 48, recoveryDays: 2,
} as const;
const build = (results: Result[], unavailableRiderIds: string[], rosterIds: string[]) =>
  buildStageSportingUnavailabilityRows({
    stageId: "stage-2", raceEditionId: "giro", results, unavailableRiderIds,
    editionRosterRiderIds: new Set(rosterIds), injuryIdByRiderId: new Map([["injured", "injury-id"]]),
  });

describe("sporting unavailability persistence", () => {
  it("keeps a DNS from the locked input without creating a stage result", () => {
    expect(build([], ["healed-after-stage-2"], ["healed-after-stage-2"]))
      .toEqual([{
        stage_id: "stage-2", race_edition_id: "giro", rider_id: "healed-after-stage-2",
        reason: "did_not_start", result_status: "did_not_start", injury_id: null,
      }]);
  });

  it("never turns a classified finisher into a DNS, even if an old input contradicts the result", () => {
    expect(build([{ riderId: "injured", status: "finished", injury }], ["injured"], ["injured"]))
      .toEqual([]);
  });

  it("preserves real abandonments and time-limit eliminations in the same batch", () => {
    expect(build([
      { riderId: "injured", status: "did_not_finish", injury },
      { riderId: "dnf", status: "did_not_finish", injury: null },
      { riderId: "late", status: "outside_time_limit", injury: null },
    ], ["injured", "absent"], ["injured", "dnf", "late", "absent"]))
      .toEqual([
        { stage_id: "stage-2", race_edition_id: "giro", rider_id: "injured", reason: "injury", result_status: "did_not_finish", injury_id: "injury-id" },
        { stage_id: "stage-2", race_edition_id: "giro", rider_id: "dnf", reason: "did_not_finish", result_status: "did_not_finish", injury_id: null },
        { stage_id: "stage-2", race_edition_id: "giro", rider_id: "late", reason: "outside_time_limit", result_status: "outside_time_limit", injury_id: null },
        { stage_id: "stage-2", race_edition_id: "giro", rider_id: "absent", reason: "did_not_start", result_status: "did_not_start", injury_id: null },
      ]);
  });

  it("does not borrow a missing rider or result from another edition", () => {
    expect(build([{ riderId: "other-result", status: "did_not_finish", injury: null }],
      ["other-tour", "own-rider", "own-rider"], ["own-rider"]))
      .toEqual([{
        stage_id: "stage-2", race_edition_id: "giro", rider_id: "own-rider",
        reason: "did_not_start", result_status: "did_not_start", injury_id: null,
      }]);
  });

  it("does not mutate the source result, locked input or medical mapping", () => {
    const results: Result[] = [{ riderId: "injured", status: "finished", injury }];
    const unavailable = ["injured", "absent"];
    const before = structuredClone({ results, unavailable });
    build(results, unavailable, ["injured", "absent"]);
    expect({ results, unavailable }).toEqual(before);
  });
});
