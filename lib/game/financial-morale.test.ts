import { describe, expect, it } from "vitest";
import { getFinancialMoralePenalty } from "./financial-morale";

describe("financial morale warning", () => {
  it.each([
    [0, 0], [-9_999.99, 0], [-10_000, 1], [-49_999.99, 1],
    [-50_000, 2], [-149_999.99, 2], [-150_000, 3], [-500_000, 3],
  ])("uses the actual cash threshold %s", (balance, expected) => {
    expect(getFinancialMoralePenalty(balance, true)).toBe(expected);
  });

  it("exempts amateurs even with a large deficit", () => {
    expect(getFinancialMoralePenalty(-500_000, false)).toBe(0);
  });

  it.each([null, Number.NaN, Number.NEGATIVE_INFINITY])("ignores unavailable cash %s", (balance) => {
    expect(getFinancialMoralePenalty(balance, true)).toBe(0);
  });
});
