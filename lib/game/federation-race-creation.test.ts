import { describe, expect, it } from "vitest";

import {
  FEDERATION_RACE_CATEGORY_OPTIONS,
  createFederationRaceStage,
  inferFederationRaceProfile,
  getFederationRaceAdjustments,
  getFederationRaceStartOptions,
  getFederationRaceCost,
  getFederationRaceScheduledSlot,
  getFederationRaceStageDistance,
  getFederationRaceTimeTrialError,
  meetsFederationRaceCreationTier,
} from "@/lib/game/federation-race-creation";

describe("federation race creation", () => {
  it("uses current renown and office levels for eligibility, retaining only the original discount", () => {
    const terms = { existingRaceCount: 1, capacity: 3, officeLevel: 2, renown: 609, denseCalendar: false };
    const eligible = (officeLevel: number, liveRenown: number) => FEDERATION_RACE_CATEGORY_OPTIONS
      .filter(({ code }) => meetsFederationRaceCreationTier(code, { ...terms, officeLevel, liveRenown }))
      .map(({ code }) => code);
    expect(eligible(0, 1000)).toEqual([]);
    expect(eligible(1, 0)).toEqual(["regional"]);
    expect(eligible(2, 399)).toEqual(["regional"]);
    expect(eligible(1, 400)).toEqual(["national", "regional"]);
    expect(eligible(1, 1000)).toEqual(["national", "regional"]);
    expect(eligible(2, 549)).toEqual(["national", "regional"]);
    expect(eligible(2, 550)).toEqual(["continental", "national", "regional"]);
    expect(eligible(5, 1000)).toEqual(["continental", "national", "regional"]);
    expect(meetsFederationRaceCreationTier("regional")).toBe(false);
    expect(getFederationRaceAdjustments({ ...terms, liveRenown: 399 }).renownDiscount).toBe(6);
  });

  it("prices calendar density independently of sporting objectives", () => {
    const terms = { existingRaceCount: 1, capacity: 2, officeLevel: 1, renown: 609, denseCalendar: false };
    const quote = (existingRaceCount: number) => getFederationRaceCost({
      categoryCode: "regional", stageCount: 1, terms: { ...terms, existingRaceCount },
    }).creationMoney;
    expect(quote(0)).toBe(138_000);
    expect(quote(1)).toBe(146_000);
    expect(quote(2)).toBe(153_000);
    expect(quote(5)).toBe(quote(8));
  });

  it("schedules tours through the two daily waves without exceeding J28", () => {
    expect(getFederationRaceScheduledSlot({
      startDay: 12,
      startSlot: "late",
      stageIndex: 0,
    })).toEqual({ dayNumber: 12, daySlot: "late" });
    expect(getFederationRaceScheduledSlot({
      startDay: 12,
      startSlot: "late",
      stageIndex: 3,
    })).toEqual({ dayNumber: 14, daySlot: "early" });
  });

  it("derives the official stage distance from its segments", () => {
    expect(getFederationRaceStageDistance({
      name: "Étape 1",
      stageType: "road",
      profileType: "hilly",
      segments: [
        { distanceKm: 75, terrainType: "flat", surfaceType: "asphalt", averageGradientPct: 0 },
        { distanceKm: 42.5, terrainType: "climb", surfaceType: "cobbles", averageGradientPct: 5.5 },
      ],
    })).toBe(117.5);
  });
});

describe("team time trials in federation tours", () => {
  const team = { stageType: "team_time_trial", profileType: "time_trial" } as const;
  const flat = { stageType: "road", profileType: "flat" } as const;
  const sprint = { stageType: "road", profileType: "sprint" } as const;
  const individual = { stageType: "individual_time_trial", profileType: "time_trial" } as const;

  it("rejects a team time trial without a selective road stage from the S7 target season", () => {
    for (const stages of [[flat, team], [team, sprint], [team, individual], [individual, team, flat, sprint]]) {
      expect(getFederationRaceTimeTrialError(7, "stage_race", stages)).toBe(
        "Un tour sans étape en ligne sélective doit utiliser un contre-la-montre individuel plutôt que par équipes.",
      );
    }
    expect(getFederationRaceTimeTrialError(6, "stage_race", [flat, team])).toBeNull();
    expect(getFederationRaceTimeTrialError(8, "one_day", [team])).toBeNull();
    expect(getFederationRaceTimeTrialError(8, "stage_race", [flat, individual])).toBeNull();
  });

  it.each(["hilly", "mountain", "cobbles", "mixed"] as const)("allows a team time trial with a %s road stage", profileType => {
    expect(getFederationRaceTimeTrialError(8, "stage_race", [flat, team, { stageType: "road", profileType }])).toBeNull();
  });
});

describe("federation race costs", () => {
  const terms = { officeLevel: 1, existingRaceCount: 1, capacity: 2, denseCalendar: false, renown: 609 };

  it("adds the adjustments before rounding once and charges no personal reputation", () => {
    expect(getFederationRaceCost({ categoryCode: "regional", stageCount: 1, terms }))
      .toEqual({ creationMoney: 146_000, creationReputation: 0, annualMaintenance: 20_000 });
    expect(getFederationRaceCost({ categoryCode: "national", stageCount: 5 }))
      .toEqual({ creationMoney: 1_050_000, creationReputation: 0, annualMaintenance: 200_000 });
    expect(getFederationRaceCost({ categoryCode: "continental", stageCount: 8 }))
      .toEqual({ creationMoney: 4_000_000, creationReputation: 0, annualMaintenance: 640_000 });
  });

  it("applies the calendar specialization and caps the surcharge at 25%", () => {
    expect(getFederationRaceAdjustments({ ...terms, existingRaceCount: 12 }).calendarIncrease).toBe(25);
    for (const officeLevel of [3, 4, 5]) {
      const quote = getFederationRaceAdjustments({ ...terms, denseCalendar: true, officeLevel });
      expect(quote.calendarIncrease).toBe(7 - officeLevel);
      expect(quote.officeDiscount).toBe(2 * officeLevel);
    }
  });
});

describe("federation race previews", () => {
  it.each(["flat", "hilly", "mountain", "mixed", "cobbles", "time_trial"] as const)("keeps %s consistent with its segments", type => {
    const stage = createFederationRaceStage(type, "Étape 1");
    expect(inferFederationRaceProfile(stage)).toBe(type);
    expect(stage.segments.length).toBeLessThanOrEqual(12);
    expect(getFederationRaceStageDistance(stage)).toBeLessThanOrEqual(350);
    const copy = createFederationRaceStage(type, "Étape 2");
    expect(copy.segments[0]).not.toBe(stage.segments[0]);
  });

  it("checks all stages, including protected days, territory, reservations and the last day", () => {
    const open = { existingRaceCount: 4, unavailable: false };
    const calendar = [
      { dayNumber: 17, forbiddenLabel: null, early: open, late: open },
      { dayNumber: 18, forbiddenLabel: "Pause", early: open, late: open },
      { dayNumber: 19, forbiddenLabel: null, early: { ...open, countryConflict: "Giro", permitsCobbledClassic: true }, late: { ...open, unavailable: true } },
      { dayNumber: 20, forbiddenLabel: null, early: open, late: open },
    ];
    const flat = createFederationRaceStage("flat", "Plaine");
    const pav = createFederationRaceStage("cobbles", "Pavés");
    expect(getFederationRaceStartOptions(calendar, [flat])[1].reason).toBe("");
    expect(getFederationRaceStartOptions(calendar, [flat, flat])[1].reason).toContain("Pause");
    expect(getFederationRaceStartOptions(calendar, [flat])[4].reason).toContain("Giro");
    expect(getFederationRaceStartOptions(calendar, [pav])[4].reason).toBe("");
    expect(getFederationRaceStartOptions(calendar, [pav, flat])[4].reason).toContain("Giro");
    expect(getFederationRaceStartOptions(calendar, [flat])[5].reason).toContain("réservé");
    expect(getFederationRaceStartOptions(calendar, [flat, flat])[7].reason).toContain("Fin de saison");
  });
});
