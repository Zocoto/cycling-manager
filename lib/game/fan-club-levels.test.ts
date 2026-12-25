import { describe, expect, it } from "vitest";
import { FAN_CLUB_THRESHOLDS, getFanClubLevel, getFanClubTripCost } from "./fan-club-levels";
import { calculateFanClubRaceBoost } from "./fan-club-race-boost";
import { estimateDailyProductSalesForecast } from "./fan-club-management";
import { FAN_CLUB_PRODUCTS } from "./fan-club-pilot";

describe("paliers de supporters", () => {
  it.each([...FAN_CLUB_THRESHOLDS])("débloque le palier dès %i supporters", threshold => {
    const previous = getFanClubLevel(threshold-1);
    const current = getFanClubLevel(threshold);
    expect(previous.nextThreshold).toBe(threshold);
    expect(current.shopBonus - previous.shopBonus).toBe(2);
    expect(current.raceBonus - previous.raceBonus).toBe(2);
    expect(current.tripDiscount - previous.tripDiscount).toBe(3);
  });
  it("calcule le prix au centime et ne dépasse jamais les avantages du dernier palier", () => {
    expect(getFanClubTripCost(2, 167.35, 1.6, 45_000)).toBe(1429.65);
    expect(getFanClubLevel(1_000_000)).toMatchObject({level:7,shopBonus:14,tripDiscount:21,raceBonus:14,nextThreshold:null});
  });
  it("conserve le besoin de cars, compte leur spécialisation et borne le soutien à trois", () => {
    const input={supporterCount:225000,fervor:100};
    expect(calculateFanClubRaceBoost(input).ratingBoost).toBe(0);
    expect(calculateFanClubRaceBoost({...input, allocations:[{modelCode:"grand-tourisme",carCount:2}],capacityBonus:10}))
      .toMatchObject({seatCapacity:122,ratingBoost:1.26});
    expect(calculateFanClubRaceBoost({...input, seatCapacity:1500}).ratingBoost).toBe(3);
  });
  it("applique une seule fois la hausse de demande sur la prévision", () => {
    const product={...FAN_CLUB_PRODUCTS[0],baseDailyPurchaseRate:0.01};
    const input={product, salePrice:product.suggestedSalePrice,fervor:70};
    const baseline=estimateDailyProductSalesForecast({...input,supporterCount:9000});
    const high=estimateDailyProductSalesForecast({...input,supporterCount:225000});
    expect(high.expected/baseline.expected/25).toBeCloseTo(1.14,1);
  });
});
