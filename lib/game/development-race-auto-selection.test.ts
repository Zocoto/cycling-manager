import { describe, expect, it } from "vitest";

import type { RiderRatings } from "@/lib/game/rider-profile";
import { selectDevelopmentRaceRoster } from "./development-race-auto-selection";

const averageRatings: RiderRatings = {
  acceleration: 60,
  breakaway: 60,
  cobbles: 60,
  downhill: 60,
  endurance: 60,
  flat: 60,
  hills: 60,
  mountain: 60,
  prologue: 60,
  recovery: 60,
  resistance: 60,
  sprint: 60,
  timeTrial: 60,
};

const rider = (id: string, ratings: Partial<RiderRatings> = {}) => ({
  id,
  ratings: { ...averageRatings, ...ratings },
});

const classic = {
  profileType: "sprint",
  raceFormat: "one_day",
  stages: [],
  selectionMinimum: 1,
  selectionMaximum: 2,
} as const;

const tour = {
  ...classic,
  raceFormat: "stage_race",
  profileType: "mixed",
  stages: [{ profileType: "sprint" }, { profileType: "mountain" }, { profileType: "time_trial" }],
  selectionMaximum: 4,
} as const;

const balanced = rider("leader", {
  mountain: 80,
  sprint: 80,
  timeTrial: 80,
  hills: 80,
  flat: 80,
  endurance: 82,
  resistance: 82,
  recovery: 82,
  acceleration: 80,
  prologue: 80,
  downhill: 80,
});
const climber = rider("climber", { mountain: 95 });
const sprinter = rider("sprinter", { sprint: 94 });
const timeTrialist = rider("time-trialist", { timeTrial: 93 });

describe("selectDevelopmentRaceRoster", () => {
  it("uses the leading rating for a one-day race and simulation support ratings on a tie", () => {
    const riders = [
      rider("support", { sprint: 79, flat: 98, acceleration: 98, resistance: 98, endurance: 98 }),
      rider("equal", { sprint: 85, acceleration: 70 }),
      rider("best", { sprint: 85, acceleration: 90 }),
    ];

    expect(selectDevelopmentRaceRoster(classic, riders)).toEqual(["best", "equal"]);
  });

  it.each([
    ["flat", "flat"],
    ["sprint", "sprint"],
    ["hilly", "hills"],
    ["mountain", "mountain"],
    ["cobbles", "cobbles"],
    ["time_trial", "timeTrial"],
  ] as const)("uses the correct primary rating for %s", (profileType, rating) => {
    expect(selectDevelopmentRaceRoster(
      { ...classic, profileType, selectionMaximum: 1 },
      [balanced, rider("specialist", { [rating]: 95 })],
    )).toEqual(["specialist"]);
  });

  it("uses versatility as the basis for a mixed one-day race", () => {
    expect(selectDevelopmentRaceRoster(
      { ...classic, profileType: "mixed", selectionMaximum: 1 },
      [balanced, climber],
    )).toEqual(["leader"]);
  });

  it("selects an all-round leader and a specialist for each profile present in the tour", () => {
    expect(selectDevelopmentRaceRoster(tour, [timeTrialist, sprinter, balanced, climber, rider("bench")]))
      .toEqual(["leader", "climber", "sprinter", "time-trialist"]);
  });

  it("uses the repeated stage profile first when there is only one place for a specialist", () => {
    expect(selectDevelopmentRaceRoster(
      { ...tour, stages: [...tour.stages, { profileType: "time_trial" }], selectionMaximum: 2 },
      [climber, sprinter, timeTrialist, balanced],
    )).toEqual(["leader", "time-trialist"]);
  });

  it("lets a rider cover more than one profile and fills remaining places by overall tour strength", () => {
    const sprintAndChrono = rider("speed", { sprint: 96, timeTrial: 96 });
    const support = rider("second-leader", { ...balanced.ratings, endurance: 78, timeTrial: 78 });

    expect(selectDevelopmentRaceRoster(tour, [sprintAndChrono, climber, balanced, support, rider("bench")]))
      .toEqual(["leader", "climber", "speed", "second-leader"]);
  });

  it("handles absent stage details, the minimum roster size, and identity ties deterministically", () => {
    const fallbackTour = { ...tour, stages: [], selectionMinimum: 2, selectionMaximum: 2 };
    const first = rider("a");
    const second = rider("b");

    expect(selectDevelopmentRaceRoster(fallbackTour, [first, first])).toEqual([]);
    expect(selectDevelopmentRaceRoster(fallbackTour, [second, first])).toEqual(["a", "b"]);
    expect(selectDevelopmentRaceRoster(fallbackTour, [first, second])).toEqual(["a", "b"]);
  });
});
