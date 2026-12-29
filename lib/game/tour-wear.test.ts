import { describe, expect, it } from "vitest";

import { applyOfficialTourWear } from "./official-race-simulation";
import type { RaceCalendarStage } from "./race-calendar";
import { createDemoSimulationInput } from "./race-simulation-demo";
import { simulateRaceStage } from "./race-simulation";
import {
  getInitialTourWear,
  getTourWearAttackMultiplier,
  getTourWearEnergyMultiplier,
  getTourWearIncrement,
  getTourWearPerformancePenalty,
  recoverTourWear,
} from "./tour-wear";

const demo = createDemoSimulationInput("collines-ardennes", "tour-wear");
const opening: RaceCalendarStage = {
  id: demo.id,
  name: demo.name,
  stageNumber: 1,
  dayNumber: 5,
  daySlot: "early",
  stageType: "road",
  profileType: "hilly",
  status: "planned",
  distanceKm: demo.segments.reduce((total, segment) => total + segment.distanceKm, 0),
  segments: demo.segments,
  departureAt: "2026-12-17T13:00:00Z",
};
const second: RaceCalendarStage = {
  ...opening,
  id: "second-stage",
  stageNumber: 2,
  daySlot: "late",
  departureAt: "2026-12-17T17:00:00Z",
};
const edition = { raceFormat: "stage_race", stages: [opening, second] } as const;

describe("tour wear", () => {
  it("charges sustained effort and rewards saving energy, independently of tick size", () => {
    const ride = (km: number, cost: number) => getTourWearIncrement({
      distanceKm: km, energySpent: cost, terrain: "flat",
    });
    const steady = getTourWearIncrement({ distanceKm: 160 });
    expect(ride(160, 25)).toBeLessThan(steady);
    expect(ride(160, 72)).toBeGreaterThan(steady);
    expect(ride(160, 72)).toBeCloseTo(ride(4, 1.8) * 40, 8);
    expect(ride(160, 1000)).toBeLessThan(steady * 1.35);
    expect(ride(0, 4)).toBe(0);
  });

  it("reduces initiative and pace before the old threshold without penalizing fresh riders", () => {
    expect(getTourWearPerformancePenalty(25)).toBe(0);
    expect(getTourWearAttackMultiplier(25, 95)).toBe(1);
    for (const wear of [40, 60, 75, 90]) {
      expect(getTourWearAttackMultiplier(wear, 95)).toBeLessThan(getTourWearAttackMultiplier(wear, 95, 1));
      expect(getTourWearEnergyMultiplier(wear)).toBeGreaterThan(getTourWearEnergyMultiplier(wear, 1));
      expect(getTourWearPerformancePenalty(wear)).toBeGreaterThan(getTourWearPerformancePenalty(wear - 10));
    }
    expect(getTourWearAttackMultiplier(94, 100)).toBe(0);
    expect(getTourWearPerformancePenalty(110)).toBeLessThan(5);
  });

  it("rewards shelter and BAR while keeping exposed riders under greater load", () => {
    const distanceKm = 100;
    const sheltered = getTourWearIncrement({ distanceKm, shelter: 0.21 });
    const bunch = getTourWearIncrement({ distanceKm });
    const skilledEscape = getTourWearIncrement({ distanceKm, inBreakaway: true, breakawayRating: 90 });
    const regularEscape = getTourWearIncrement({ distanceKm, inBreakaway: true, breakawayRating: 50 });
    expect(sheltered).toBeLessThan(bunch);
    expect(bunch).toBeLessThan(skilledEscape);
    expect(skilledEscape).toBeLessThan(regularEscape);
  });

  it("uses REC overnight and grants only a higher limit for Dépassement", () => {
    const ordinary = { value: 80, limit: 100 } as const;
    expect(getInitialTourWear({ specialAbility: "tour_resilience" })).toEqual({ value: 0, limit: 110 });
    expect(recoverTourWear(ordinary, 90, 0)).toEqual(ordinary);
    expect(recoverTourWear(ordinary, 90, 1).value).toBeLessThan(recoverTourWear(ordinary, 50, 1).value);
    expect(recoverTourWear(ordinary, 90, 2).value).toBeLessThan(recoverTourWear(ordinary, 90, 1).value);
    expect(getTourWearEnergyMultiplier(25)).toBe(1);
    expect(getTourWearEnergyMultiplier(90)).toBeGreaterThan(1.35);
    expect(getTourWearAttackMultiplier(90, 90)).toBeLessThan(0.2);
    expect(getTourWearAttackMultiplier(0, 25)).toBe(0);
  });

  it("carries the exact official finish wear to the next start of the same day", () => {
    const race = { ...edition, stages: [...edition.stages] };
    const input = applyOfficialTourWear({ edition: race, stage: opening, input: demo });
    expect(input.tourWearVersion).toBe(2);
    const simulation = simulateRaceStage(input);
    const rider = input.riders[0];
    const finishWear = simulation.results.find(({ riderId }) => riderId === rider.id)?.tourWear;
    expect(finishWear?.value).toBeGreaterThan(0);

    const next = applyOfficialTourWear({
      edition: race,
      stage: second,
      input: demo,
      previous: { stage: opening, input, simulation },
    });
    expect(next.riders.find(({ id }) => id === rider.id)?.tourWear).toEqual(finishWear);
    expect(next.tourWearVersion).toBe(2);
  });

  it("preserves the original scale for a tour locked before effort tracking", () => {
    const race = { ...edition, stages: [...edition.stages] };
    const input = { ...demo, tourWearEnabled: true as const };
    const simulation = simulateRaceStage({ ...input, tourWearVersion: 1 });
    const next = applyOfficialTourWear({
      edition: race, stage: second, input: demo, previous: { stage: opening, input, simulation },
    });
    expect(next.tourWearVersion).toBe(1);
    expect(next.riders[0].tourWear).toEqual(simulation.results.find(row => row.riderId === demo.riders[0].id)?.tourWear);
    expect(applyOfficialTourWear({
      edition: race, stage: second, input: demo, previous: { stage: opening, input: next, simulation },
    }).tourWearVersion).toBe(1);
  });

  it("leaves classics and tours without wear on their first lock unchanged", () => {
    const race = { ...edition, stages: [...edition.stages] };
    const classic = { ...demo, isStageRace: false };
    expect(applyOfficialTourWear({ edition: race, stage: opening, input: classic })).toBe(classic);
    const previous = { stage: opening, input: demo, simulation: simulateRaceStage(demo) };
    expect(applyOfficialTourWear({ edition: race, stage: second, input: demo, previous })).toBe(demo);
    const pastOpening = { ...opening, departureAt: "2026-12-16T13:00:00Z" };
    expect(applyOfficialTourWear({
      edition: { ...race, stages: [pastOpening, second] },
      stage: pastOpening,
      input: demo,
    })).toBe(demo);
  });
});
