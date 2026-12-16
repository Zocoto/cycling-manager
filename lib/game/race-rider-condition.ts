import type { StageSimulationResult } from "./race-simulation";
import type { TourWear } from "./tour-wear";

type RiderConditionSimulation = Pick<StageSimulationResult, "resolvedRiders" | "timeline" | "results">;

export function getRiderEnergyAtDistance(
  simulation: RiderConditionSimulation,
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

export function getRiderTourWearAtDistance(
  simulation: RiderConditionSimulation,
  riderId: string,
  distanceKm: number,
): number | undefined {
  const riderIndex = simulation.resolvedRiders.findIndex((rider) => rider.id === riderId);
  if (riderIndex < 0 || !simulation.resolvedRiders[riderIndex].tourWear) return undefined;

  const checkpoint = simulation.timeline.findLast(
    (snapshot) => snapshot.completedDistanceKm <= distanceKm + 0.0001,
  );
  if (!checkpoint) return undefined;
  if (checkpoint === simulation.timeline.at(-1)) {
    const result = simulation.results.find((row) => row.riderId === riderId);
    if (result?.tourWear) return result.tourWear.value;
  }

  return checkpoint.riderTourWear?.[riderIndex];
}

export function formatTourWear({ value, limit }: TourWear) {
  const displayedValue = (Math.floor(value * 10) / 10).toLocaleString("fr-FR");
  return limit === 100 ? `${displayedValue} %` : `${displayedValue} % / ${limit} %`;
}
