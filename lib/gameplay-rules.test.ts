import { describe, expect, it } from "vitest";

import {
  GAMEPLAY_RULES,
  getSponsoringUnlockProgress,
  isFutureSponsoringWindowOpen,
  isSponsoringUnlocked,
} from "./gameplay-rules";

describe("sponsoring unlock rules", () => {
  it("applique une pénalité forte de 25 points à une rupture sponsor", () => {
    expect(GAMEPLAY_RULES.sponsorEarlyTerminationReputationPenalty).toBe(25);
  });

  it("keeps sponsoring locked below the global threshold", () => {
    expect(
      isSponsoringUnlocked(
        GAMEPLAY_RULES.sponsoringUnlockReputation - 1
      )
    ).toBe(false);
  });

  it("unlocks sponsoring at the global threshold", () => {
    expect(
      isSponsoringUnlocked(
        GAMEPLAY_RULES.sponsoringUnlockReputation
      )
    ).toBe(true);
  });

  it.each([[6, 21], [7, 28], [8, 28]])(
    "opens next season's negotiations on the correct day of S%i",
    (activeYear, openingDay) => {
      expect(isFutureSponsoringWindowOpen(openingDay - 1, activeYear)).toBe(false);
      expect(isFutureSponsoringWindowOpen(openingDay, activeYear)).toBe(true);
      expect(isFutureSponsoringWindowOpen(openingDay + 7, activeYear)).toBe(true);
    },
  );

  it("bounds progress between zero and one hundred", () => {
    expect(getSponsoringUnlockProgress(-10)).toBe(0);
    expect(getSponsoringUnlockProgress(15)).toBe(50);
    expect(getSponsoringUnlockProgress(1000)).toBe(100);
  });
});
