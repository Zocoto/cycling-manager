import { describe, expect, it } from "vitest";

import { mapFanClubWholesaleMarket } from "./fan-club-management";

const today = {
  product_code: "team-jersey", day_number: 8, unit_cost: "33.72",
  unit_cost_before_director: "36.10", director_discount_pct: "6.60", is_forecast: false,
};
const tomorrow = { ...today, day_number: 9, unit_cost: "34.01", is_forecast: true };

describe("team wholesale quotes", () => {
  it("uses the net unit cost once, keeping the forecast out of today's order and collector history", () => {
    const collector = "collector-jersey-france";
    const market = mapFanClubWholesaleMarket([
      { ...today, day_number: 7 }, today, tomorrow,
      { ...tomorrow, product_code: "bottle", unit_cost: 4.61 },
    ], [collector]);
    expect(market.financialDirectorWholesaleDiscountPercentage).toBe(6.6);
    for (const id of ["team-jersey", collector]) {
      const history = market.wholesaleMarket.filter(row => row.productId === id);
      expect(history.map(row => row.dayNumber)).toEqual([7, 8]);
      expect(history.at(-1)).toMatchObject({ unitCost: 33.72, unitCostBeforeDirector: 36.1 });
      expect(market.wholesaleForecast.filter(row => row.productId === id))
        .toMatchObject([{ dayNumber: 9, unitCost: 34.01 }]);
    }
    expect(market.wholesaleForecast).toHaveLength(3);
  });

  it("retains the shop discount without giving the director's forecast to an ineligible team", () => {
    const market = mapFanClubWholesaleMarket([
      { ...today, director_discount_pct: "0", unit_cost: 36.1 },
      { ...tomorrow, director_discount_pct: "0" },
    ], []);
    expect(market.financialDirectorWholesaleDiscountPercentage).toBe(0);
    expect(market.wholesaleForecast).toEqual([]);
    expect(market.wholesaleMarket).toEqual([{ productId: "team-jersey", dayNumber: 8, unitCost: 36.1 }]);
  });
});
