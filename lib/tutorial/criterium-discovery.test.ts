import { describe, expect, it } from "vitest";

import {
  CRITERIUM_DISCOVERY_OPPONENT_COUNT,
  CRITERIUM_DISCOVERY_ROSTER_SIZE,
  CRITERIUM_DISCOVERY_SLUG,
  appendCriteriumDiscoveryEdition,
  createCriteriumDiscoveryPreviewEdition,
  createCriteriumDiscoveryRun,
  isValidCriteriumDiscoveryRoster,
  shouldDisplayCriteriumDiscoveryInSeasonCalendar,
} from "@/lib/tutorial/criterium-discovery";
import type { RaceCalendarEdition } from "@/lib/game/race-calendar";
import type { RiderSimulationInput } from "@/lib/game/race-simulation";

describe("Critérium de la découverte", () => {
  it.each([
    [6, 32, 28],
    [7, 29, 29],
    [7, 35, 35],
    [8, 36, 35],
  ])("place la course en S%i au jour demandé %i dans les limites de la saison", (gameYear, dayNumber, expected) => {
    const edition = createCriteriumDiscoveryPreviewEdition({ gameYear, dayNumber });
    expect(edition.stages[0]?.dayNumber).toBe(expected);
  });

  it("reprend une édition de course standard de 120 km", () => {
    const edition = createCriteriumDiscoveryPreviewEdition({
      dayNumber: 4,
    });

    expect(edition.slug).toBe(CRITERIUM_DISCOVERY_SLUG);
    expect(edition.competitionType).toBe("standard");
    expect(edition.raceFormat).toBe("one_day");
    expect(edition.stages).toHaveLength(1);
    expect(
      edition.stages[0]?.segments.reduce(
        (total, segment) => total + segment.distanceKm,
        0,
      ),
    ).toBeCloseTo(120, 5);
  });

  it("exige exactement cinq coureurs différents", () => {
    const roster = Array.from(
      {
        length: CRITERIUM_DISCOVERY_ROSTER_SIZE,
      },
      (_, index) => ({
        riderId: `rider-${index}`,
        role: index === 0 ? ("leader" as const) : ("auto" as const),
      }),
    );

    expect(isValidCriteriumDiscoveryRoster(roster)).toBe(true);

    expect(isValidCriteriumDiscoveryRoster(roster.slice(0, 4))).toBe(false);

    expect(
      isValidCriteriumDiscoveryRoster([...roster.slice(0, 4), roster[0]!]),
    ).toBe(false);
  });

  it("refuse deux leaders ou deux sprinteurs", () => {
    const roster = Array.from({ length: 5 }, (_, index) => ({
      riderId: `rider-${index}`,
      role: index < 2 ? ("leader" as const) : ("auto" as const),
    }));

    expect(isValidCriteriumDiscoveryRoster(roster)).toBe(false);
  });

  it("autorise un leader séparé du leader / sprinteur", () => {
    const roster = Array.from({ length: 5 }, (_, index) => ({
      riderId: `rider-${index}`,
      role:
        index === 0
          ? ("leader_sprinter" as const)
          : index === 1
            ? ("leader" as const)
            : ("auto" as const),
    }));

    expect(isValidCriteriumDiscoveryRoster(roster)).toBe(true);
    expect(
      isValidCriteriumDiscoveryRoster([
        ...roster.slice(0, 2),
        { ...roster[2]!, role: "sprinter" },
        ...roster.slice(3),
      ]),
    ).toBe(false);
  });

  it("offre une première victoire sans modifier les données sportives du joueur", () => {
    const playerRiders = Array.from(
      {
        length: CRITERIUM_DISCOVERY_ROSTER_SIZE,
      },
      (_, index) => createTutorialPlayerRider(index),
    );

    const initialPlayerSnapshot = structuredClone(playerRiders);

    const roster = playerRiders.map((rider, index) => ({
      riderId: rider.id,
      role:
        index === 0
          ? ("leader" as const)
          : index === 1
            ? ("sprinter" as const)
            : ("auto" as const),
    }));

    const run = createCriteriumDiscoveryRun({
      gameYear: 7,
      dayNumber: 33,
      roster,
      playerRiders,
      registeredAt: "2027-02-02T06:00:00.000Z",
    });

    const playerIds = new Set(playerRiders.map((rider) => rider.id));

    const opponents = run.lockedSimulation.input.riders.filter(
      (rider) => !playerIds.has(rider.id),
    );

    const winner = run.lockedSimulation.simulation.results.find(
      (result) => result.rank === 1,
    );

    expect(run.edition.stages[0]?.dayNumber).toBe(33);
    expect(opponents).toHaveLength(CRITERIUM_DISCOVERY_OPPONENT_COUNT);
    expect(
      opponents.every(
        (rider) =>
          rider.form === 20 &&
          Object.values(rider.ratings).every((rating) => rating === 20),
      ),
    ).toBe(true);
    expect(winner && playerIds.has(winner.riderId)).toBe(true);
    expect(playerRiders).toEqual(initialPlayerSnapshot);
  });

  it("remplace une précédente occurrence dans le calendrier", () => {
    const edition = createCriteriumDiscoveryPreviewEdition({
      dayNumber: 7,
    });

    const existing = {
      ...edition,
      id: "existing-criterion",
    };

    const other = {
      ...edition,
      id: "other-race",
      slug: "autre-course",
    };

    const result = appendCriteriumDiscoveryEdition({
      editions: [existing, other] as RaceCalendarEdition[],
      edition,
    });

    expect(result).toHaveLength(2);
    expect(result[0]?.id).toBe(edition.id);
    expect(result[1]?.slug).toBe("autre-course");
  });

  it("reste visible uniquement pendant la réalisation du didacticiel", () => {
    expect(
      shouldDisplayCriteriumDiscoveryInSeasonCalendar({
        progressStatus: "in_progress",
        requested: true,
        hasRun: false,
      }),
    ).toBe(true);
    expect(
      shouldDisplayCriteriumDiscoveryInSeasonCalendar({
        progressStatus: "in_progress",
        requested: false,
        hasRun: true,
      }),
    ).toBe(true);
  });

  it.each(["completed", "not_started"] as const)(
    "ne réinjecte plus la course avec le statut %s, même dans une autre saison ou via une ancienne URL",
    (progressStatus) => {
      expect(
        shouldDisplayCriteriumDiscoveryInSeasonCalendar({
          progressStatus,
          requested: true,
          hasRun: true,
        }),
      ).toBe(false);
    },
  );

  it("autorise encore un parcours ignoré lorsqu’il est relancé explicitement", () => {
    expect(
      shouldDisplayCriteriumDiscoveryInSeasonCalendar({
        progressStatus: "skipped",
        requested: true,
        hasRun: false,
      }),
    ).toBe(true);
    expect(
      shouldDisplayCriteriumDiscoveryInSeasonCalendar({
        progressStatus: "skipped",
        requested: false,
        hasRun: true,
      }),
    ).toBe(false);
  });
});

function createTutorialPlayerRider(index: number): RiderSimulationInput {
  return {
    id: `player-rider-${index}`,
    name: `Coureur ${index + 1}`,
    teamId: "player-team",
    teamName: "Équipe du joueur",
    teamPrimaryColor: "#176951",
    teamSecondaryColor: "#F2C94C",
    countryCode: "FR",
    age: 22 + index,
    form: 45,
    role: "auto",
    specialAbility: null,
    specialAbilities: [],
    ratings: {
      flat: 28,
      mountain: 28,
      hills: 28,
      cobbles: 28,
      downhill: 28,
      sprint: 28,
      acceleration: 28,
      timeTrial: 28,
      prologue: 28,
      endurance: 28,
      resistance: 28,
      recovery: 28,
      breakaway: 28,
    },
  };
}
