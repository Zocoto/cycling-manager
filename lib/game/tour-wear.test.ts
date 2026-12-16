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
