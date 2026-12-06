import { describe, expect, it } from "vitest";

import {
  gameDateFromDayIndex,
  gameDayIndex,
  gameSeasonDayCount,
  getSeasonFinalWeekStart,
  getSeasonInstallmentDays,
  getSeasonNegotiationStartDay,
} from "./season-clock";

describe("game season clock", () => {
  it("keeps existing timers and traverses both rollovers without skipping a day", () => {
    expect(gameDayIndex(6, 28)).toBe(195);
    expect(gameDayIndex(7, 1)).toBe(196);
    expect(gameDayIndex(7, 35)).toBe(230);
    expect(gameDayIndex(8, 1)).toBe(231);
    for (const [gameYear, dayNumber] of [[6, 28], [7, 1], [7, 29], [7, 35], [8, 1], [9, 35]]) {
      expect(gameDateFromDayIndex(gameDayIndex(gameYear, dayNumber))).toEqual({ gameYear, dayNumber });
    }
  });

  it("keeps final-week and weekly installment dates relative to each season", () => {
    expect(getSeasonFinalWeekStart(6)).toBe(22);
    expect(getSeasonNegotiationStartDay(6)).toBe(21);
    expect(getSeasonInstallmentDays(gameSeasonDayCount(6))).toEqual([7, 14, 21, 28]);
    expect(getSeasonFinalWeekStart(7)).toBe(29);
    expect(getSeasonNegotiationStartDay(7)).toBe(28);
    expect(getSeasonInstallmentDays(gameSeasonDayCount(7))).toEqual([7, 14, 21, 28, 35]);
  });
});
