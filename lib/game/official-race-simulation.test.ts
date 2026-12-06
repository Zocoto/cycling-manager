import { describe, expect, it } from "vitest";

import type { RaceCalendarStage } from "./race-calendar";
import {
  buildOfficialStageRaceStandings,
  getPersistedStageResultUnavailableRiderIds,
  getPersistedUnavailableRiderIdsAtStageDeparture,
  getTransientStageInjuryWindows,
  isUnavailableForFollowingStage,
  normalizeOfficialStageResultRanks,
  officialStageSimulationCoversRoster,
  simulationStartsUnavailableRider,
} from "./official-race-simulation";
import type { StageSimulationResult } from "./race-simulation";

function createResult(
  status: StageSimulationResult["results"][number]["status"]
): StageSimulationResult["results"][number] {
  return {
    riderId: "rider-1",
    rank: status === "finished" ? 1 : null,
    status,
    elapsedTimeSeconds: 10_000,
    gapToWinnerSeconds: 0,
    energyAfter: 40,
    injury: null,
    abandonment: null,
  };
}

describe("buildOfficialStageRaceStandings", () => {
  it("utilise les bonifications du général officiel pour le moteur et les jeunes", () => {
    const riders = [
      {
        id: "young",
        name: "Jeune leader",
        teamId: "team-young",
        teamName: "Équipe jeunes",
        age: 22,
      },
      {
        id: "senior",
        name: "Senior",
        teamId: "team-senior",
        teamName: "Équipe seniors",
        age: 30,
      },
    ] as StageSimulationResult["resolvedRiders"];
    const result = (
      riderId: string,
      rank: number,
      elapsedTimeSeconds: number,
    ): StageSimulationResult["results"][number] => ({
      riderId,
      rank,
      status: "finished",
      elapsedTimeSeconds,
      gapToWinnerSeconds: 0,
      energyAfter: 40,
      injury: null,
      abandonment: null,
    });
    const simulation = (
      stageId: string,
      results: StageSimulationResult["results"],
    ): StageSimulationResult => ({
      stageId,
      seed: "fixed",
      resolvedRiders: riders,
      timeline: [],
      results,
      primes: [],
      mountainPoints: {},
      sprintPoints: {},
    });
    const road = { id: "road", stageType: "road" } as RaceCalendarStage;
    const timeTrial = {
      id: "time-trial",
      stageType: "individual_time_trial",
    } as RaceCalendarStage;

    const standings = buildOfficialStageRaceStandings([
      {
        stage: road,
        simulation: simulation("road", [
          result("young", 1, 1_000),
          result("senior", 2, 1_001),
        ]),
      },
      {
        stage: timeTrial,
        simulation: simulation("time-trial", [
          result("senior", 1, 999),
          result("young", 2, 1_000),
        ]),
      },
    ]);

    expect(standings.general).toEqual([
      { riderId: "young", elapsedTimeSeconds: 1_990 },
      { riderId: "senior", elapsedTimeSeconds: 1_994 },
    ]);
    expect(standings.youth).toEqual([
      { riderId: "young", elapsedTimeSeconds: 1_990 },
    ]);
    expect(standings.teams).toHaveLength(2);
  });
});

describe("isUnavailableForFollowingStage", () => {
  it("keeps a classified rider in the stage race", () => {
    expect(
      isUnavailableForFollowingStage(createResult("finished"))
    ).toBe(false);
  });

  it("keeps an injured finisher eligible for a medical check at the next start", () => {
    expect(isUnavailableForFollowingStage({
      ...createResult("finished"),
      injury: {
        riderId: "rider-1", segmentNumber: 1, type: "contusion",
        diagnosisCode: "hip_contusion", label: "Contusion", severity: "minor",
        recoveryHours: 48, recoveryDays: 2,
      },
    })).toBe(false);
  });

  it("keeps a real abandonment permanent even after its injury is healed", () => {
    expect(isUnavailableForFollowingStage(createResult("did_not_finish")))
      .toBe(true);
  });

  it("removes an outside-time-limit rider from following stages", () => {
    expect(
      isUnavailableForFollowingStage(
        createResult("outside_time_limit")
      )
    ).toBe(true);
  });

  it("detects a locked stage that incorrectly restarts a non-starter", () => {
    expect(
      simulationStartsUnavailableRider(
        { results: [createResult("finished")] },
        new Set(["rider-1"]),
      ),
    ).toBe(true);
    expect(
      simulationStartsUnavailableRider(
        { results: [createResult("finished")] },
        new Set(["another-rider"]),
      ),
    ).toBe(false);
  });
});

describe("unpersisted medical windows during stage catch-up", () => {
  const stage = { id: "source-stage", departureAt: "2026-10-18T12:00:00Z", distanceKm: 154 };
  const result = {
    ...createResult("finished"),
    injury: { riderId: "rider-1", segmentNumber: 1, type: "contusion", diagnosisCode: "hip_contusion",
      label: "Contusion", severity: "minor", recoveryHours: 48, recoveryDays: 2 } as const,
  };
  it("keeps a fresh 48-hour diagnosis active four hours later but lets it expire", () => {
    const windows = getTransientStageInjuryWindows({ stage, simulation: { results: [result] } });
    expect(getPersistedUnavailableRiderIdsAtStageDeparture({
      departureAt: "2026-10-18T16:00:00Z", windows,
    })).toEqual(["rider-1"]);
    expect(getPersistedUnavailableRiderIdsAtStageDeparture({
      departureAt: "2026-10-21T12:00:00Z", windows,
    })).toEqual([]);
  });
  it("never replaces an already persisted diagnosis or its care", () => {
    expect(getTransientStageInjuryWindows({
      stage, simulation: { results: [result] },
      persistedSourceInjuryKeys: new Set(["source-stage:rider-1"]),
    })).toEqual([]);
  });
});

describe("normalizeOfficialStageResultRanks", () => {
  it("referme les trous laissés par les coureurs retirés", () => {
    const first = createResult("finished");
    const second = { ...createResult("finished"), riderId: "rider-2", rank: 6 };
    const third = { ...createResult("finished"), riderId: "rider-3", rank: 10 };
    const abandoned = {
      ...createResult("did_not_finish"),
      riderId: "rider-4",
    };

    expect(
      normalizeOfficialStageResultRanks({
        stageId: "stage",
        seed: "seed",
        resolvedRiders: [],
        timeline: [],
        results: [first, second, third, abandoned],
        primes: [],
        mountainPoints: {},
        sprintPoints: {},
      }).results.map((result) => result.rank),
    ).toEqual([1, 2, 3, null]);
  });
});

describe("officialStageSimulationCoversRoster", () => {
  it("ignore les indisponibilités médicales extérieures à la startlist", () => {
    expect(officialStageSimulationCoversRoster({
      resultRiderIds: ["starter-1", "starter-2"],
      unavailableRiderIds: ["rider-in-another-race", "removed-non-starter"],
      rosterRiderIds: ["starter-1", "starter-2"],
    })).toBe(true);
  });

  it("refuse un résultat appartenant à un coureur extérieur à la startlist", () => {
    expect(officialStageSimulationCoversRoster({
      resultRiderIds: ["starter-1", "foreign-result"],
      unavailableRiderIds: ["foreign-result"],
      rosterRiderIds: ["starter-1"],
    })).toBe(false);
  });

  it("compte les non-partants explicitement indisponibles dans la startlist verrouillée", () => {
    expect(
      officialStageSimulationCoversRoster({
        resultRiderIds: ["starter-1", "starter-2"],
        unavailableRiderIds: ["injured-non-starter"],
        rosterRiderIds: ["starter-1", "starter-2", "injured-non-starter"],
      }),
    ).toBe(true);
  });

  it("détecte toujours une startlist réellement tronquée", () => {
    expect(
      officialStageSimulationCoversRoster({
        resultRiderIds: ["starter-1"],
        unavailableRiderIds: ["injured-non-starter"],
        rosterRiderIds: ["starter-1", "starter-2", "injured-non-starter"],
      }),
    ).toBe(false);
  });
});

describe("getPersistedUnavailableRiderIdsAtStageDeparture", () => {
  const departureAt = "2026-08-20T12:00:00.000Z";

  it("exclut une blessure de fatigue active au départ", () => {
    expect(
      getPersistedUnavailableRiderIdsAtStageDeparture({
        departureAt,
        windows: [
          {
            riderId: "fatigue-after-stage-10",
            startedAt: "2026-08-19T17:00:00.000Z",
            expectedRecoveryAt: "2026-08-22T17:00:00.000Z",
            recoveredAt: null,
          },
        ],
      }),
    ).toEqual(["fatigue-after-stage-10"]);
  });

  it("reconstruit l'éligibilité historique sans dépendre de la date courante", () => {
    expect(
      getPersistedUnavailableRiderIdsAtStageDeparture({
        departureAt,
        windows: [
          {
            riderId: "recovered-later",
            startedAt: "2026-08-19T17:00:00.000Z",
            expectedRecoveryAt: "2026-08-22T17:00:00.000Z",
            recoveredAt: "2026-08-22T17:00:00.000Z",
          },
        ],
      }),
    ).toEqual(["recovered-later"]);
  });

  it("n'exclut ni une blessure future, ni un coureur déjà rétabli", () => {
    expect(
      getPersistedUnavailableRiderIdsAtStageDeparture({
        departureAt,
        windows: [
          {
            riderId: "future-injury",
            startedAt: "2026-08-20T13:00:00.000Z",
            expectedRecoveryAt: "2026-08-23T13:00:00.000Z",
            recoveredAt: null,
          },
          {
            riderId: "recovered-before-start",
            startedAt: "2026-08-18T12:00:00.000Z",
            expectedRecoveryAt: "2026-08-21T12:00:00.000Z",
            recoveredAt: "2026-08-20T11:00:00.000Z",
          },
        ],
      }),
    ).toEqual([]);
  });

  it("ignore une étape sans horaire exploitable et déduplique les coureurs", () => {
    const windows = [
      {
        riderId: "same-rider",
        startedAt: "2026-08-19T17:00:00.000Z",
        expectedRecoveryAt: "2026-08-22T17:00:00.000Z",
        recoveredAt: null,
      },
      {
        riderId: "same-rider",
        startedAt: "2026-08-19T18:00:00.000Z",
        expectedRecoveryAt: "2026-08-23T18:00:00.000Z",
        recoveredAt: null,
      },
    ];

    expect(
      getPersistedUnavailableRiderIdsAtStageDeparture({
        departureAt: null,
        windows,
      }),
    ).toEqual([]);
    expect(
      getPersistedUnavailableRiderIdsAtStageDeparture({
        departureAt,
        windows,
      }),
    ).toEqual(["same-rider"]);
  });
});

describe("getPersistedStageResultUnavailableRiderIds", () => {
  it("propage toutes les indisponibilités officielles aux étapes suivantes du même tour", () => {
    const unavailabilities = [
      { raceEditionId: "tour-a", stageNumber: 10, riderId: "nikolic" },
      { raceEditionId: "tour-a", stageNumber: 10, riderId: "ardennes" },
      { raceEditionId: "tour-b", stageNumber: 2, riderId: "other-race" },
      { raceEditionId: "tour-a", stageNumber: 11, riderId: "current-stage" },
    ];

    expect(
      getPersistedStageResultUnavailableRiderIds({
        raceEditionId: "tour-a",
        stageNumber: 11,
        unavailabilities,
      }),
    ).toEqual(["ardennes", "nikolic"]);
  });

  it("ne retire pas le coureur de l'étape où l'incident a eu lieu", () => {
    expect(
      getPersistedStageResultUnavailableRiderIds({
        raceEditionId: "tour-a",
        stageNumber: 10,
        unavailabilities: [
          { raceEditionId: "tour-a", stageNumber: 10, riderId: "injured" },
        ],
      }),
    ).toEqual([]);
  });
});
