import { describe, expect, it } from "vitest";

import {
  getFederationSelectionCallUpLeadDays,
  getFederationSelectionDay,
  getFederationSelectionForecast,
} from "./federation-selection-weather";

describe("federation selection weather", () => {
  it("forecasts S7 championships on the expanded calendar before official courses are prepared", () => {
    expect(getFederationSelectionDay(6, "continental_championship", 15)).toBe(15);
    expect(getFederationSelectionDay(7, "continental_championship_junior", 15)).toBe(20);
    expect(getFederationSelectionDay(7, "nations_cup", 24)).toBe(24);

    const forecast = getFederationSelectionForecast({
      slot: {
        slotKey: "world-pro-road",
        competitionCode: "world_championship",
        riderCategory: "professional",
        profileLabel: "Route",
        hostCountryCode: "CA",
        dayNumber: getFederationSelectionDay(7, "world_championship", 26),
      },
      gameYear: 7,
      currentGameYear: 7,
      currentDayNumber: 29,
    });
    expect(forecast.eventDayNumber).toBe(34);
    expect(forecast.revealDayNumber).toBe(30);
    expect(forecast.weather).toBeNull();
  });

  it("publishes forecasts when each call-up window opens", () => {
    const worldSlot = {
      slotKey: "world-pro-road",
      competitionCode: "world_championship",
      riderCategory: "professional" as const,
      profileLabel: "Route",
      hostCountryCode: "CA",
      dayNumber: 26,
    };

    expect(getFederationSelectionCallUpLeadDays(worldSlot)).toBe(4);
    expect(
      getFederationSelectionForecast({
        slot: worldSlot,
        gameYear: 3,
        currentGameYear: 3,
        currentDayNumber: 21,
      }).weather,
    ).toBeNull();
    expect(
      getFederationSelectionForecast({
        slot: worldSlot,
        gameYear: 3,
        currentGameYear: 3,
        currentDayNumber: 22,
      }).weather,
    ).not.toBeNull();
  });

  it("uses the three-day federation registration window for juniors", () => {
    const juniorForecast = getFederationSelectionForecast({
      slot: {
        slotKey: "nc-junior-road",
        competitionCode: "nations_cup_junior",
        riderCategory: "junior",
        profileLabel: "Route",
        hostCountryCode: "CH",
        dayNumber: 24,
      },
      gameYear: 3,
      currentGameYear: 3,
      currentDayNumber: 21,
    });

    expect(juniorForecast.revealDayNumber).toBe(21);
    expect(juniorForecast.weather).not.toBeNull();
  });

  it("never leaks a future-season forecast into the preview season", () => {
    const forecast = getFederationSelectionForecast({
      slot: {
        slotKey: "cc-pro-road",
        competitionCode: "continental_championship",
        riderCategory: "professional",
        profileLabel: "Route",
        hostCountryCode: "NL",
        dayNumber: 15,
      },
      gameYear: 3,
      currentGameYear: 2,
      currentDayNumber: 28,
    });

    expect(forecast.isVisible).toBe(false);
    expect(forecast.weather).toBeNull();
  });
});
