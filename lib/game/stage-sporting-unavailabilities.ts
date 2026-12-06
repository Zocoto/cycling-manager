import type { StageSimulationResult } from "./race-simulation";

export type StageSportingUnavailabilityRow = {
  stage_id: string;
  race_edition_id: string;
  rider_id: string;
  reason: "injury" | "did_not_start" | "did_not_finish" | "outside_time_limit";
  result_status: "did_not_start" | "did_not_finish" | "outside_time_limit";
  injury_id: string | null;
};

/** Sporting exits only: a diagnosis on a classified finisher is medical data. */
export function buildStageSportingUnavailabilityRows({
  stageId,
  raceEditionId,
  results,
  unavailableRiderIds,
  editionRosterRiderIds,
  injuryIdByRiderId,
}: {
  stageId: string;
  raceEditionId: string;
  results: ReadonlyArray<Pick<StageSimulationResult["results"][number], "riderId" | "status" | "injury">>;
  unavailableRiderIds: readonly string[];
  editionRosterRiderIds: ReadonlySet<string>;
  injuryIdByRiderId: ReadonlyMap<string, string>;
}): StageSportingUnavailabilityRow[] {
  const resultRiderIds = new Set(results.map((result) => result.riderId));
  const finishedRiderIds = new Set(results.filter((result) => result.status === "finished")
    .map((result) => result.riderId));
  const rows = new Map<string, StageSportingUnavailabilityRow>();

  for (const result of results) {
    if (result.status === "finished" || finishedRiderIds.has(result.riderId) ||
      !editionRosterRiderIds.has(result.riderId)) continue;
    rows.set(result.riderId, {
      stage_id: stageId, race_edition_id: raceEditionId, rider_id: result.riderId,
      reason: result.injury ? "injury" : result.status,
      result_status: result.status,
      injury_id: injuryIdByRiderId.get(result.riderId) ?? null,
    });
  }

  // An official missed start need not have a stage_result row. Keep its
  // sporting consequence after care, without manufacturing a race result.
  for (const riderId of unavailableRiderIds) {
    if (!editionRosterRiderIds.has(riderId) || resultRiderIds.has(riderId)) continue;
    rows.set(riderId, {
      stage_id: stageId, race_edition_id: raceEditionId, rider_id: riderId,
      reason: "did_not_start", result_status: "did_not_start", injury_id: null,
    });
  }

  return [...rows.values()];
}
