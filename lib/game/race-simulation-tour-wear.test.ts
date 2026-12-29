import { describe, expect, it } from "vitest";

import { createDemoSimulationInput } from "./race-simulation-demo";
import { simulateRaceStage, type StageSimulationInput } from "./race-simulation";
import { DEFAULT_RACE_TEAM_STRATEGY } from "./race-strategy";
import type { TimeTrialEffortMode } from "./time-trial-preparation";

describe("usure pendant un tour", () => {
  it("accentue l’écart d’usure entre le protecteur et son leader sur la même étape", () => {
    const demo = createDemoSimulationInput("collines-ardennes", 1);
    const run = (tourWearVersion: 1 | 2) => simulateRaceStage({
      ...demo, isStageRace: true, tourWearEnabled: true, tourWearVersion,
      riders: demo.riders.map(rider => ({ ...rider, form: 90 })),
    });
    const before = run(1);
    const after = run(2);
    const protection = after.teamWork!.find(period =>
      period.kind === "protection" && period.riderId === "lumen-5" && period.endKm - period.startKm >= 100,
    )!;
    expect(before.teamWork).toContainEqual(protection);
    const difference = (id: string) => {
      const wear = (simulation: typeof after) => simulation.results.find(row => row.riderId === id)!.tourWear!.value;
      return wear(after) - wear(before);
    };
    expect(difference(protection.riderId)).toBeGreaterThan(0);
    expect(difference(protection.targetRiderIds[0])).toBeLessThan(0);
  });

  it.each(["individual_time_trial", "team_time_trial"] as const)(
    "répercute le rythme et l’usure au chrono même avec de la réserve (%s)",
    (stageType) => {
      const demo = createDemoSimulationInput("chrono-algarve", 1);
      const run = (value: number, effortMode: TimeTrialEffortMode) => {
        const riders = demo.riders.filter(rider => rider.teamId === demo.riders[0].teamId)
          .map(rider => ({ ...rider, form: 90, tourWear: { value, limit: 100 as const } }));
        const simulation = simulateRaceStage({
          ...demo, stageType, riders, isStageRace: true, tourWearEnabled: true,
          timeTrialPlans: Object.fromEntries(riders.map(({ id }) => [id, { effortMode, relaySharePct: null }])),
        });
        return simulation.results.find(row => row.riderId === riders[0].id)!;
      };
      const fresh = run(0, "normal");
      const worn = run(60, "normal");
      expect(worn.energyAfter).toBeGreaterThan(28);
      expect(worn.energyAfter).toBeLessThan(fresh.energyAfter);
      expect(worn.elapsedTimeSeconds).toBeGreaterThan(fresh.elapsedTimeSeconds);
      expect(run(0, "conserve").tourWear!.value).toBeLessThan(fresh.tourWear!.value);
      expect(run(0, "all_in").tourWear!.value).toBeGreaterThan(fresh.tourWear!.value);
      expect(worn.tourWear!.value - 60).toBeCloseTo(fresh.tourWear!.value, 1);
      expect(Object.keys(worn.tourWear!).sort()).toEqual(["limit", "value"]);
    },
  );

  it("réduit les offensives préparées à consigne et forme identiques", () => {
    const attacks = (value: number, tourWearVersion: 1 | 2) => {
      let launched = 0;
      for (let seed = 1; seed <= 12; seed++) {
        const demo = createDemoSimulationInput("collines-ardennes", seed);
        const riderId = "lumen-4";
        const simulation = simulateRaceStage({
          ...demo, isStageRace: true, tourWearEnabled: true, tourWearVersion,
          riders: demo.riders.map(rider => ({
            ...rider, form: 90, tourWear: { value: rider.id === riderId ? value : 0, limit: 100 },
          })),
          teamStrategies: [{
            ...DEFAULT_RACE_TEAM_STRATEGY, teamId: "lumen", breakawayPolicy: "avoid",
            attackOrders: [{ riderId, segmentNumber: 4, intensity: "strong", condition: "always" }],
          }],
        });
        if (simulation.timeline.some(t => t.commentary.some(line => line.includes("attaque préparée")))) launched++;
      }
      return launched;
    };
    const fresh = attacks(0, 2);
    expect(fresh).toBeGreaterThan(0);
    expect(attacks(75, 1)).toBe(fresh);
    expect(attacks(75, 2)).toBeLessThan(fresh);
  });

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
