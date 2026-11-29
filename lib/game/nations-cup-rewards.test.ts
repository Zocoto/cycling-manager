import { describe, expect, it } from "vitest";
import { calculateNationalChampionshipReward } from "./economy";
import { calculateNationsCupClubReward, calculateNationsCupFederationPrize, NATIONS_CUP_FEDERATION_PRIZE_CAPS } from "./nations-cup-rewards";

describe("Nations Cup rewards", () => {
  it("preserves every historic scale and keeps Olympic years separate", () => {
    for (const gameYear of [undefined, 2, 3, 4, 5, 8, 12]) for (let rank = 1; rank <= 25; rank++) {
      expect(calculateNationsCupClubReward(rank, gameYear)).toEqual(calculateNationalChampionshipReward({ finalRank: rank, gameYear }));
    }
  });
  it.each([
    [1, 30_000, 225, 1], [2, 20_000, 150, 0], [3, 12_000, 105, 0],
    [4, 6_000, 68, 0], [5, 6_000, 68, 0], [6, 3_000, 38, 0], [10, 3_000, 38, 0],
    [11, 1_000, 18, 0], [15, 1_000, 18, 0], [16, 1_000, 9, 0], [20, 1_000, 9, 0], [21, 500, 5, 0],
  ])("pays S6 rank %i its club cash and director prestige", (rank, cashPrize, experience, reputation) => {
    for (const year of [6, 7, 9]) expect(calculateNationsCupClubReward(rank, year)).toEqual({ cashPrize, experience, reputation, uciPoints: 0 });
  });
  it.each([null, 0, -1, 1.5, NaN, Infinity])("does not reward an invalid classified rank %s", rank => {
    expect(calculateNationsCupClubReward(rank, 6)).toEqual({ cashPrize: 0, experience: 0, reputation: 0, uciPoints: 0 });
  });
  it("links the federation prize to pool rank and all five effective results", () => {
    for (const division of [1, 2, 3, 4] as const) {
      expect(calculateNationsCupFederationPrize({ division, rank: 1, completedEvents: 5 })).toBe(NATIONS_CUP_FEDERATION_PRIZE_CAPS[division]);
      expect(calculateNationsCupFederationPrize({ division, rank: 1, completedEvents: 1 })).toBe(NATIONS_CUP_FEDERATION_PRIZE_CAPS[division] / 5);
      expect(calculateNationsCupFederationPrize({ division, rank: 1, completedEvents: 0 })).toBe(0);
      for (let rank = 2; rank <= 30; rank++) expect(calculateNationsCupFederationPrize({ division, rank, completedEvents: 5 }))
        .toBeLessThanOrEqual(calculateNationsCupFederationPrize({ division, rank: rank - 1, completedEvents: 5 }));
    }
    expect(calculateNationsCupFederationPrize({ division: 1, rank: 3, completedEvents: 4 })).toBe(624_000);
    expect(calculateNationsCupFederationPrize({ division: 4, rank: 13, completedEvents: 5 })).toBe(30_000);
    expect(calculateNationsCupFederationPrize({ division: 1, rank: 1, completedEvents: 99 })).toBe(1_200_000);
  });
  it("does not invent a prize for invalid inputs", () => {
    for (const override of [{ division: 0 }, { division: 5 }, { rank: 0 }, { rank: 1.5 }, { completedEvents: NaN }]) {
      expect(calculateNationsCupFederationPrize({ division: 1, rank: 1, completedEvents: 5, ...override })).toBe(0);
    }
  });
});
