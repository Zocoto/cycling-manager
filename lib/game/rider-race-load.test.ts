import { describe, expect, it } from "vitest";
import { getRiderSeasonRaceLoad, getRaceLoadMoralePenalty, getRaceLoadRuleDescription } from "./rider-race-load";

describe("seasonal race load", () => {
  it("keeps S5 flat and applies the approved five-day brackets from S6", () => {
    const days = [0, 30, 31, 35, 36, 40, 41, 45, 46, 50, 51, 80];
    expect(days.map((day) => getRaceLoadMoralePenalty(5, day)))
      .toEqual([0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
    for (const year of [6, 7, 8]) {
      expect(days.map((day) => getRaceLoadMoralePenalty(year, day)))
        .toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
    }
    for (const [days, total] of [[35, 5], [36, 7], [40, 15], [45, 30], [50, 50], [51, 55]]) {
      expect(Array.from({ length: days }, (_, i) => getRaceLoadMoralePenalty(6, i + 1))
        .reduce((sum, loss) => sum + loss, 0)).toBe(total);
    }
    expect(getRaceLoadRuleDescription(5)).not.toContain("51+");
    expect(getRaceLoadRuleDescription(6)).toContain("−5 (51+)");
  });
  it("starts in S5 and stays active in subsequent seasons", () => {
    expect(getRiderSeasonRaceLoad(4, 45, 5)).toBeNull();
    expect(getRiderSeasonRaceLoad(5, 0, 0)?.warning).toBeNull();
    expect(getRiderSeasonRaceLoad(6, 31, 0)?.warning).toBe("overloaded");
  });
  it("warns before and after the 30-start threshold", () => {
    expect(getRiderSeasonRaceLoad(5, 24, 0)?.warning).toBeNull();
    expect(getRiderSeasonRaceLoad(5, 25, 0)?.warning).toBe("approaching");
    expect(getRiderSeasonRaceLoad(5, 30, 0)?.warning).toBe("approaching");
    expect(getRiderSeasonRaceLoad(5, 31, 0)?.warning).toBe("overloaded");
    expect(getRiderSeasonRaceLoad(5, 20, 11)).toEqual({ raceDays: 20, projectedRaceDays: 31, warning: "projected" });
  });
  it("does not treat invalid values as raced days", () => {
    expect(getRiderSeasonRaceLoad(NaN, 50, 0)).toBeNull();
    expect(getRiderSeasonRaceLoad(5, NaN, -4)).toEqual({ raceDays: 0, projectedRaceDays: 0, warning: null });
  });
});
