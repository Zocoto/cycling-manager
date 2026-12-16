import { describe, expect, it } from "vitest";

import { createDemoSimulationInput } from "./race-simulation-demo";
import { simulateRaceStage, type StageSimulationInput } from "./race-simulation";

describe("usure pendant un tour", () => {
  it.each(["road", "individual_time_trial", "team_time_trial"] as const)(
    "élimine à la limite d’usure sans blessure ni classement (%s)",
    (stageType) => {
      const demo = createDemoSimulationInput(
        stageType === "road" ? "haute-montagne" : "chrono-algarve",
        1,
      );
      const input: StageSimulationInput = {
        ...demo,
        stageType,
        isStageRace: true,
        tourWearEnabled: true,
        riders: demo.riders.map((rider) => ({
          ...rider,
          tourWear: { value: 99.99, limit: 100 },
        })),
      };

      const result = simulateRaceStage(input);

      expect(result.results).toHaveLength(input.riders.length);
      expect(result.timeline).toHaveLength(1);
      expect(result.timeline[0].groups).toEqual([]);
      expect(result.timeline[0].riderTourWear).toEqual(input.riders.map(() => 100));
      for (const rider of result.results) {
        expect(rider).toMatchObject({
          status: "did_not_finish",
          rank: null,
          injury: null,
          abandonment: { reason: "tour_wear" },
          tourWear: { value: 100, limit: 100 },
        });
      }
      expect(input.riders.every((rider) => rider.tourWear?.value === 99.99)).toBe(true);
    },
  );

  it("autorise un coureur doté de Dépassement à terminer au-delà de 100", () => {
    const demo = createDemoSimulationInput("chrono-algarve", 1);
    const rider = demo.riders[0];
    const result = simulateRaceStage({
      ...demo,
      isStageRace: true,
      tourWearEnabled: true,
      riders: [{
        ...rider,
        specialAbilities: ["tour_resilience"],
        tourWear: { value: 100, limit: 110 },
      }],
    });

    expect(result.results[0]).toMatchObject({
      status: "finished",
      rank: 1,
      tourWear: { value: expect.any(Number), limit: 110 },
    });
    expect(result.results[0].tourWear?.value).toBeGreaterThan(100);
    expect(result.results[0].tourWear?.value).toBeLessThan(110);
  });

  it("verrouille une étape vide quand le tour a perdu tous ses partants", () => {
    const input = createDemoSimulationInput("collines-ardennes", 1);
    const unavailableRiderIds = input.riders.map((rider) => rider.id);
    const result = simulateRaceStage({
      ...input,
      tourWearEnabled: true,
      unavailableRiderIds,
    });

    expect(result.results).toEqual([]);
    expect(result.resolvedRiders).toEqual([]);
    expect(result.timeline).toMatchObject([{ completedDistanceKm: 0, groups: [] }]);
  });

  it("conserve le même scénario hors tour ou en l’absence du marqueur", () => {
    const demo = createDemoSimulationInput("sprint-littoral", 1);
    expect(simulateRaceStage({ ...demo, tourWearEnabled: true })).toEqual(
      simulateRaceStage(demo),
    );

    const legacy = createDemoSimulationInput("collines-ardennes", 1);
    const result = simulateRaceStage(legacy);
    expect(result.results.every((rider) => rider.tourWear === undefined)).toBe(true);
    expect(result.timeline.every((checkpoint) => checkpoint.riderTourWear === undefined)).toBe(true);
  });
});
