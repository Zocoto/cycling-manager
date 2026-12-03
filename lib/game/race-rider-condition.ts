import type { StageSimulationResult } from "./race-simulation";

export function getRiderEnergyAtDistance(
  simulation: Pick<StageSimulationResult, "resolvedRiders" | "timeline" | "results">,
  riderId: string,
  distanceKm: number,
): number | undefined {
  const riderIndex = simulation.resolvedRiders.findIndex((rider) => rider.id === riderId);
  if (riderIndex < 0) return undefined;

  const checkpoint = simulation.timeline.findLast(
    (snapshot) => snapshot.completedDistanceKm <= distanceKm + 0.0001,
  );
  if (!checkpoint) {
    const form = simulation.resolvedRiders[riderIndex].form;
    return Number.isFinite(form) ? Math.min(100, Math.max(5, form)) : undefined;
  }

  if (checkpoint === simulation.timeline.at(-1)) {
    const result = simulation.results.find((row) => row.riderId === riderId);
    if (result && Number.isFinite(result.energyAfter)) return result.energyAfter;
  }

  const energy = checkpoint.riderEnergies?.[riderIndex];
  if (typeof energy === "number" && Number.isFinite(energy)) return energy;

  // A historical group average is individual energy only for a solo rider.
  return checkpoint.groups.find(
    (group) => group.riderIds.length === 1 && group.riderIds[0] === riderId,
  )?.averageEnergy;
}
