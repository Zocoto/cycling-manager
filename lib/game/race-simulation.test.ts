import { describe, expect, it } from "vitest";

import { createDemoSimulationInput } from "./race-simulation-demo";
import { DEFAULT_RACE_TEAM_STRATEGY } from "./race-strategy";
import {
  DETACHED_ROAD_GROUP_MAX_SPAN_SECONDS,
  accumulateRaceGroupGapsFromLeader,
  applyStageTimeLimit,
  areFinishersInSameTimeGroup,
  assignAutomaticRaceRoles,
  buildFlatGroupFinishTimes,
  buildPreservedRoadGroupFinishTimes,
  buildStageRaceStandings,
  getStageAttackParticipants,
  getBreakawayGeneralClassificationThreat,
  getGeneralClassificationProtectedRiderIds,
  getGrupettoLossMultiplier,
  getTeamGeneralClassificationLeaderRiderIds,
  getFinalBattleRiderIds,
  getFinalBattleScenario,
  findDroppedRiderIdsCaughtByDelayedGroup,
  getDelayedRiderPursuitOutcome,
  getDetachedRiderTerrainLoss,
  getDetachedRiderLatchOutcome,
  getDetachedRiderPursuitOutcome,
  getDroppedGroupPursuitOutcome,
  getElapsedGroupGapSeconds,
  getHillyClimbSelectionRating,
  getLongSummitFinishFactor,
  getControlledRaceDayExecutionSwing,
  getRaceInjuryInRaceImpact,
  decideLargeBreakawayStandoff,
  getLargeBreakawayDynamics,
  getLeadingFinishGroupRiderIds,
  canLeaderFollowRecoveryPace,
  canLaunchPlannedAttackFromRoadGroup,
  canRiderStayInGrupetto,
  getLeaderRecoveryHelperLimit,
  getLeaderRecoveryTargetPriority,
  getLeaderRecoverySuccessChance,
  getStageGeneralClassificationInterest,
  getAutomaticLeaderAttackInterest,
  getStageTimeLimitAllowanceSeconds,
  getNextHillyClimbLoad,
  getNonMassFinishEffortGapSeconds,
  getRoadCrashRiskProfile,
  getRoadFinishMode,
  getCobblesFinishArchetype,
  getCobblesFinishBaseScore,
  getCobblesFinishRoleBonus,
  getRiderCobblesSectorExecutionBonus,
  getRaceObjectiveControllingTeamIds,
  getReducedSprintFinishBaseScore,
  isFlatRunInGroupSprint,
  isLikelyMassSprint,
  isMassGroupFinish,
  normalizeFinishEffortGapsWithinRoadGroups,
  normalizeRoadFinishGroupTimes,
  normalizeRoadSnapshotGroups,
  reduceMechanicalIncidentTimeLoss,
  resolveCaughtBreakawayElapsedTime,
  selectStageAttackPlan,
  shouldPreserveFinalRoadGroupTimes,
  simulateRaceStage,
  simulateRaceStageResultsOnly,
  splitElapsedRiderGroups,
  spreadRoadGroupTransitionsAcrossFrames,
  type RiderSimulationInput,
} from "./race-simulation";
import { buildRaceSegments, type RaceStageSegment } from "./race-profiles";

describe("areFinishersInSameTimeGroup", () => {
  it("conserve la règle des trois secondes uniquement quand elle est demandée", () => {
    expect(areFinishersInSameTimeGroup(100, 101)).toBe(true);
    expect(areFinishersInSameTimeGroup(100, 102)).toBe(true);
    expect(areFinishersInSameTimeGroup(100, 103)).toBe(true);
    expect(areFinishersInSameTimeGroup(100, 104)).toBe(false);
    expect(areFinishersInSameTimeGroup(100, 100, 0)).toBe(true);
    expect(areFinishersInSameTimeGroup(100, 101, 0)).toBe(false);
  });
});

describe("cohésion des groupes routiers", () => {
  it("dissocie le temps officiel de la cohésion physique d'un groupe attardé", () => {
    expect(DETACHED_ROAD_GROUP_MAX_SPAN_SECONDS).toBeGreaterThan(3);

    const groups = splitElapsedRiderGroups(
      [
        { riderId: "a", elapsedTimeSeconds: 100 },
        { riderId: "b", elapsedTimeSeconds: 108 },
        { riderId: "c", elapsedTimeSeconds: 116 },
        { riderId: "d", elapsedTimeSeconds: 126 },
        { riderId: "e", elapsedTimeSeconds: 134 },
      ],
      DETACHED_ROAD_GROUP_MAX_SPAN_SECONDS,
    );

    expect(groups.map((group) => group.map((rider) => rider.riderId))).toEqual([
      ["a", "b", "c"],
      ["d", "e"],
    ]);
  });

  it("ne chaîne toujours pas de petits écarts jusqu'à créer un faux grand groupe", () => {
    const groups = splitElapsedRiderGroups(
      [0, 13, 26, 39].map((elapsedTimeSeconds, index) => ({
        riderId: `rider-${index}`,
        elapsedTimeSeconds,
      })),
      DETACHED_ROAD_GROUP_MAX_SPAN_SECONDS,
    );

    expect(groups.map((group) => group.map((rider) => rider.riderId))).toEqual([
      ["rider-0", "rider-1"],
      ["rider-2", "rider-3"],
    ]);
  });
});

describe("initiative automatique des leaders", () => {
  it("conserve une forte envie d'attaquer sur une étape décisive du général", () => {
    expect(
      getAutomaticLeaderAttackInterest({
        isStageRace: true,
        hasEstablishedGeneralClassification: true,
        generalClassificationThreat: 0,
        generalClassificationStageInterest: 1,
      }),
    ).toBeCloseTo(0.72, 5);
  });

  it("reste prudente lorsque l'étape compte peu pour le général", () => {
    expect(
      getAutomaticLeaderAttackInterest({
        isStageRace: true,
        hasEstablishedGeneralClassification: true,
        generalClassificationThreat: 0,
        generalClassificationStageInterest: 0.15,
      }),
    ).toBeLessThan(0.2);
  });
});

describe("effort final hors sprint massif", () => {
  const profile = {
    scoreTolerance: 0.5,
    secondsPerScorePoint: 1.5,
    freshnessTolerance: 3,
    secondsPerFreshnessPoint: 0.25,
    maximumGapSeconds: 60,
  };

  it("convertit les déficits de niveau et de fraîcheur en secondes", () => {
    expect(
      getNonMassFinishEffortGapSeconds({
        score: 70,
        bestScore: 80,
        energy: 42,
        referenceEnergy: 60,
        profile,
      }),
    ).toBeCloseTo(18, 5);
  });

  it("laisse au même temps deux coureurs réellement au contact", () => {
    expect(
      getNonMassFinishEffortGapSeconds({
        score: 79.7,
        bestScore: 80,
        energy: 58,
        referenceEnergy: 60,
        profile,
      }),
    ).toBe(0);
  });

  it("conserve de petits groupes à l'arrivée sans chaîner des écarts successifs", () => {
    const normalized = normalizeFinishEffortGapsWithinRoadGroups({
      gapSecondsByRiderId: new Map([
        ["a", 0],
        ["b", 5],
        ["c", 10],
        ["d", 15],
        ["isolated", 32],
      ]),
      groups: [{ riderIds: ["a", "b", "c", "d", "isolated"] }],
      maximumGroupSpanSeconds: 8,
    });

    expect([...normalized.entries()]).toEqual([
      ["a", 0],
      ["b", 0],
      ["c", 10],
      ["d", 10],
      ["isolated", 32],
    ]);
  });
});

describe("isFlatRunInGroupSprint", () => {
  const rutaStageOneSegments = createShortPunchyRutaSegments();

  it("reconnaît un grand groupe encore compact avant le dernier plat", () => {
    expect(isFlatRunInGroupSprint(rutaStageOneSegments, 30)).toBe(true);
    expect(isFlatRunInGroupSprint(rutaStageOneSegments, 9)).toBe(false);
  });

  it("ne neutralise pas les écarts d'une arrivée sélective ou pavée", () => {
    expect(
      isFlatRunInGroupSprint(
        rutaStageOneSegments.map((segment, index) =>
          index === rutaStageOneSegments.length - 1
            ? { ...segment, terrain: "climb" as const }
            : segment,
        ),
        30,
      ),
    ).toBe(false);
    expect(
      isFlatRunInGroupSprint(
        rutaStageOneSegments.map((segment, index) =>
          index === rutaStageOneSegments.length - 1
            ? { ...segment, surface: "cobbles" as const }
            : segment,
        ),
        30,
      ),
    ).toBe(false);
  });
});

describe("qualification sportive du final", () => {
  it("classe le final exact de l'étape 8 en sprint réduit malgré ses deux tronçons plats", () => {
    const segments = createCorsaStageEightSegments();

    expect(isLikelyMassSprint(segments)).toBe(false);
    expect(getRoadFinishMode(segments, 20)).toBe("reduced_sprint");
  });

  it("conserve le sprint massif pour un parcours réellement plat et compact", () => {
    const segments: RaceStageSegment[] = [1, 2, 3].map((segmentNumber) => ({
      segmentNumber,
      distanceKm: 20,
      terrain: "flat",
      averageGradientPct: 0,
      surface: "asphalt",
      prime: null,
    }));

    expect(isLikelyMassSprint(segments)).toBe(true);
    expect(getRoadFinishMode(segments, 30)).toBe("mass_sprint");
    expect(getRoadFinishMode(segments, 9)).toBe("mass_sprint");
  });

  it("tolère une courte rampe non sélective avant le sprint massif", () => {
    const segments: RaceStageSegment[] = [
      {
        segmentNumber: 1,
        distanceKm: 20,
        terrain: "flat",
        averageGradientPct: 0,
        surface: "asphalt",
        prime: null,
      },
      {
        segmentNumber: 2,
        distanceKm: 2,
        terrain: "climb",
        averageGradientPct: 4,
        surface: "asphalt",
        prime: null,
      },
      {
        segmentNumber: 3,
        distanceKm: 18,
        terrain: "flat",
        averageGradientPct: 0,
        surface: "asphalt",
        prime: null,
      },
    ];

    expect(isLikelyMassSprint(segments)).toBe(true);
  });

  it("départage le sprint réduit par sprint et fraîcheur sans recompter les difficultés précédentes", () => {
    const segments = createCorsaStageEightSegments();
    const papandreouLike = createSelectionTestRider("late-sprinter", {
      flat: 63,
      mountain: 40,
      hills: 46,
      sprint: 69,
      acceleration: 68,
      endurance: 54,
      resistance: 54,
    });
    const hillyFinisher = createSelectionTestRider("hilly-finisher", {
      flat: 65,
      mountain: 75,
      hills: 78,
      sprint: 60,
      acceleration: 74,
      endurance: 75,
      resistance: 75,
    });

    const lateSprinterScore = getReducedSprintFinishBaseScore({
      rider: papandreouLike,
      segments,
      energy: 52,
    });
    const hillyFinisherScore = getReducedSprintFinishBaseScore({
      rider: hillyFinisher,
      segments,
      energy: 65,
    });

    expect(lateSprinterScore).toBeCloseTo(69 * 0.7 + 52 * 0.3);
    expect(hillyFinisherScore).toBeCloseTo(60 * 0.7 + 65 * 0.3);
    expect(lateSprinterScore).toBeGreaterThan(hillyFinisherScore);
  });

  it("distingue les finales pavées roulantes, d'usure et vallonnées", () => {
    const segment = (
      segmentNumber: number,
      distanceKm: number,
      terrain: RaceStageSegment["terrain"],
      averageGradientPct: number,
      surface: RaceStageSegment["surface"],
    ): RaceStageSegment => ({
      segmentNumber,
      distanceKm,
      terrain,
      averageGradientPct,
      surface,
      prime: null,
    });

    expect(
      getCobblesFinishArchetype([
        segment(1, 30, "flat", 0, "asphalt"),
        segment(2, 10, "flat", 0, "cobbles"),
        segment(3, 25, "flat", 0, "asphalt"),
      ]),
    ).toBe("rolling");
    expect(
      getCobblesFinishArchetype([
        segment(1, 25, "flat", 0, "asphalt"),
        segment(2, 20, "flat", 0, "cobbles"),
        segment(3, 20, "flat", 0, "cobbles"),
        segment(4, 5, "flat", 0, "asphalt"),
      ]),
    ).toBe("attritional");
    expect(
      getCobblesFinishArchetype([
        segment(1, 25, "flat", 0, "cobbles"),
        segment(2, 8, "climb", 4, "cobbles"),
        segment(3, 12, "flat", 0, "asphalt"),
      ]),
    ).toBe("hilly");
  });

  it("attribue une aisance pavée du jour bornée, stable et visible dans le direct", () => {
    const input = createDemoSimulationInput("paves-zelande", 17);
    const bonuses = input.riders.map((rider) =>
      getRiderCobblesSectorExecutionBonus(input, rider),
    );

    expect(Math.min(...bonuses)).toBeGreaterThanOrEqual(-3);
    expect(Math.max(...bonuses)).toBeLessThanOrEqual(3);
    expect(new Set(bonuses).size).toBeGreaterThan(1);
    expect(
      getRiderCobblesSectorExecutionBonus(input, input.riders[0]!),
    ).toBe(bonuses[0]);
    expect(
      getRiderCobblesSectorExecutionBonus(
        { ...input, profileType: "flat" },
        input.riders[0]!,
      ),
    ).toBe(0);

    const simulation = simulateRaceStage(input);
    expect(
      simulation.timeline.some((snapshot) =>
        snapshot.commentary.some(
          (line) =>
            line.includes("bonnes trajectoires") ||
            line.includes("trouver son rythme"),
        ),
      ),
    ).toBe(true);
  });

  it("fait varier l'avantage des spécialistes selon le final pavé sélectif", () => {
    const segments: RaceStageSegment[] = [
      {
        segmentNumber: 1,
        distanceKm: 20,
        terrain: "flat",
        averageGradientPct: 0,
        surface: "cobbles",
        prime: null,
      },
      {
        segmentNumber: 2,
        distanceKm: 10,
        terrain: "climb",
        averageGradientPct: 4,
        surface: "cobbles",
        prime: null,
      },
      {
        segmentNumber: 3,
        distanceKm: 15,
        terrain: "flat",
        averageGradientPct: 0,
        surface: "asphalt",
        prime: null,
      },
    ];
    const rollingSprinter = createSelectionTestRider("rolling-sprinter", {
      flat: 84,
      hills: 64,
      sprint: 88,
      cobbles: 78,
      acceleration: 86,
      endurance: 70,
      resistance: 75,
    });
    const enduranceSpecialist = createSelectionTestRider(
      "endurance-specialist",
      {
        flat: 76,
        hills: 72,
        sprint: 62,
        cobbles: 90,
        acceleration: 72,
        endurance: 88,
        resistance: 88,
      },
    );
    const hillySpecialist = createSelectionTestRider("hilly-specialist", {
      flat: 74,
      hills: 90,
      sprint: 68,
      cobbles: 82,
      acceleration: 88,
      endurance: 78,
      resistance: 80,
    });
    const score = (
      rider: RiderSimulationInput,
      archetype: "rolling" | "attritional" | "hilly",
    ) =>
      getCobblesFinishBaseScore({
        rider,
        segments,
        energy: 90,
        finishMode: "selective",
        archetype,
      });

    expect(
      score(enduranceSpecialist, "attritional") - score(rollingSprinter, "attritional"),
    ).toBeGreaterThan(
      score(enduranceSpecialist, "rolling") - score(rollingSprinter, "rolling"),
    );
    expect(
      score(hillySpecialist, "hilly") - score(rollingSprinter, "hilly"),
    ).toBeGreaterThan(
      score(hillySpecialist, "rolling") - score(rollingSprinter, "rolling"),
    );
  });

  it("ne donne plus au leader-sprinteur le bonus du leader pur dans un final pavé sélectif", () => {
    expect(
      getCobblesFinishRoleBonus({
        role: "leader_sprinter",
        archetype: "attritional",
        finishMode: "selective",
      }),
    ).toBe(0);
    expect(
      getCobblesFinishRoleBonus({
        role: "leader",
        archetype: "attritional",
        finishMode: "selective",
      }),
    ).toBe(3.5);
    expect(
      getCobblesFinishRoleBonus({
        role: "leader_sprinter",
        archetype: "rolling",
        finishMode: "reduced_sprint",
      }),
    ).toBe(
      getCobblesFinishRoleBonus({
        role: "sprinter",
        archetype: "rolling",
        finishMode: "reduced_sprint",
      }),
    );
  });

  it("ne chaîne pas des écarts de trois secondes jusqu’à effacer un retard réel", () => {
    const results = [100, 103, 106].map((elapsedTimeSeconds, index) => ({
      riderId: `rider-${index}`,
      rank: index + 1,
      status: "finished" as const,
      elapsedTimeSeconds,
      gapToWinnerSeconds: elapsedTimeSeconds - 100,
      energyAfter: 50,
      injury: null,
      abandonment: null,
    }));

    normalizeRoadFinishGroupTimes({ results });

    expect(results.map((row) => row.elapsedTimeSeconds)).toEqual([
      100, 100, 106,
    ]);
    expect(results.map((row) => row.gapToWinnerSeconds)).toEqual([0, 0, 6]);

    const selectiveResults = results.map((row, index) => ({
      ...row,
      elapsedTimeSeconds: 100 + index,
      gapToWinnerSeconds: index,
    }));
    normalizeRoadFinishGroupTimes({
      results: selectiveResults,
      sameTimeMaximumGapSeconds: 0,
    });
    expect(
      selectiveResults.map((row) => row.elapsedTimeSeconds),
    ).toEqual([100, 101, 102]);
    expect(
      selectiveResults.map((row) => row.gapToWinnerSeconds),
    ).toEqual([0, 1, 2]);
  });
});

describe("arrivée au sommet et continuité chronologique", () => {
  it("reconnaît l'ascension finale de l'étape 7 même en un seul tronçon", () => {
    expect(
      getLongSummitFinishFactor([
        {
          segmentNumber: 13,
          distanceKm: 14,
          terrain: "flat",
          averageGradientPct: 0,
          surface: "asphalt",
          prime: null,
        },
        {
          segmentNumber: 14,
          distanceKm: 11,
          terrain: "climb",
          averageGradientPct: 8,
          surface: "asphalt",
          prime: null,
        },
      ]),
    ).toBeGreaterThan(0);
  });

  it("ne transforme pas une courte bosse finale en longue arrivée au sommet", () => {
    expect(
      getLongSummitFinishFactor([
        {
          segmentNumber: 1,
          distanceKm: 3,
          terrain: "climb",
          averageGradientPct: 6,
          surface: "asphalt",
          prime: null,
        },
      ]),
    ).toBe(0);
  });

  it("convertit l'effort final en écart sur une arrivée au sommet", () => {
    const stronger = {
      ...createSelectionTestRider("stronger", { mountain: 85, endurance: 70 }),
      role: "leader" as const,
    };
    const weaker = {
      ...createSelectionTestRider("weaker", { mountain: 65, endurance: 75 }),
      role: "leader" as const,
    };
    const simulation = simulateRaceStage({
      id: "summit-time-regression",
      name: "Arrivée groupée au sommet",
      stageType: "road",
      profileType: "mountain",
      isStageRace: false,
      seed: 22,
      riders: [stronger, weaker],
      segments: [
        {
          segmentNumber: 1,
          distanceKm: 18,
          terrain: "climb",
          averageGradientPct: 9,
          surface: "asphalt",
          prime: null,
        },
      ],
    });
    const strongerResult = simulation.results.find(
      (row) => row.riderId === stronger.id,
    )!;
    const weakerResult = simulation.results.find(
      (row) => row.riderId === weaker.id,
    )!;

    expect(strongerResult.rank).toBeLessThan(weakerResult.rank!);
    expect(weakerResult.elapsedTimeSeconds).toBeGreaterThan(
      strongerResult.elapsedTimeSeconds,
    );
    expect(weakerResult.gapToWinnerSeconds).toBeGreaterThanOrEqual(1);
  });

  it("distingue un col continu de montées séparées par des descentes", () => {
    const stamina = { endurance: 75, resistance: 72, recovery: 68 };
    const riders = [
      ...Array.from({ length: 4 }, (_, index) =>
        createSelectionTestRider(`climber-${index}`, {
          ...stamina,
          mountain: 90,
          hills: 45,
        }),
      ),
      ...Array.from({ length: 4 }, (_, index) =>
        createSelectionTestRider(`puncher-${index}`, {
          ...stamina,
          mountain: 74,
          hills: 96,
        }),
      ),
    ];
    const segment = (
      segmentNumber: number,
      distanceKm: number,
      terrain: RaceStageSegment["terrain"],
      averageGradientPct: number,
    ): RaceStageSegment => ({
      segmentNumber,
      distanceKm,
      terrain,
      averageGradientPct,
      surface: "asphalt",
      prime: null,
    });
    const approach = [segment(1, 45, "flat", 0), segment(2, 30, "flat", 0)];
    const base = {
      id: "continuous-climb-selection",
      name: "Montée de référence",
      stageType: "road" as const,
      profileType: "mountain" as const,
      isStageRace: true,
      seed: 11,
      riders,
    };
    const continuous = simulateRaceStage({
      ...base,
      segments: [
        ...approach,
        segment(3, 10, "climb", 6.5),
        segment(4, 10, "climb", 6.7),
        segment(5, 10, "climb", 6),
        segment(6, 5, "descent", -5),
        segment(7, 5, "descent", -5),
        segment(8, 15, "flat", 0),
      ],
    });
    const interrupted = simulateRaceStage({
      ...base,
      segments: [
        ...approach,
        segment(3, 10, "climb", 6.5),
        segment(4, 5, "descent", -5),
        segment(5, 10, "climb", 6.7),
        segment(6, 5, "descent", -5),
        segment(7, 10, "climb", 6),
        segment(8, 15, "flat", 0),
      ],
    });
    const firstGroupRiderIds = (simulation: ReturnType<typeof simulateRaceStage>) =>
      simulation.timeline.find((snapshot) => snapshot.segmentNumber === 3)!
        .groups[0].riderIds;

    expect(firstGroupRiderIds(continuous)).toContain("climber-0");
    expect(firstGroupRiderIds(interrupted)).not.toContain("climber-0");
    expect(firstGroupRiderIds(interrupted)).toContain("puncher-0");

    // The results-only engine has no incidents or tactics per segment, so an
    // equal-gradient climb can be compared without changing those mechanics.
    const singleClimb = simulateRaceStageResultsOnly({
      ...base,
      segments: [...approach, segment(3, 30, "climb", 6.5)],
    });
    const splitClimb = simulateRaceStageResultsOnly({
      ...base,
      segments: [
        ...approach,
        segment(3, 10, "climb", 6.5),
        segment(4, 10, "climb", 6.5),
        segment(5, 10, "climb", 6.5),
      ],
    });

    expect(splitClimb.results).toEqual(singleClimb.results);
  });

  it("additionne les tronçons d'une longue ascension et écarte les non-grimpeurs", () => {
    const eliteClimbers = [
      createSelectionTestRider("elite-climber", {
        mountain: 87,
        hills: 83,
        endurance: 71,
        resistance: 70,
      }),
      createSelectionTestRider("close-climber", {
        mountain: 84,
        hills: 82,
        endurance: 70,
        resistance: 68,
      }),
    ];
    const ordinaryRiders = Array.from({ length: 18 }, (_, index) =>
      createSelectionTestRider(`ordinary-${index}`, {
        mountain: 60,
        hills: 60,
        endurance: 68,
        resistance: 68,
      }),
    );
    const segment = (
      segmentNumber: number,
      distanceKm: number,
      terrain: RaceStageSegment["terrain"],
      averageGradientPct: number,
    ): RaceStageSegment => ({
      segmentNumber,
      distanceKm,
      terrain,
      averageGradientPct,
      surface: "asphalt",
      prime: null,
    });
    const simulation = simulateRaceStage({
      id: "sustained-mountain-selection",
      name: "Longue arrivée au sommet",
      stageType: "road",
      profileType: "mountain",
      isStageRace: true,
      seed: 20260920,
      riders: [...eliteClimbers, ...ordinaryRiders],
      segments: [
        segment(1, 55, "flat", 0),
        segment(2, 30, "flat", 0),
        segment(3, 5.5, "climb", 6.5),
        segment(4, 10, "climb", 6.4),
        segment(5, 10, "climb", 6.3),
        segment(6, 4, "climb", 6.2),
      ],
    });
    const resultByRiderId = new Map(
      simulation.results.map((result) => [result.riderId, result]),
    );
    const eliteResults = eliteClimbers.map((rider) =>
      resultByRiderId.get(rider.id)!,
    );
    const ordinaryResults = ordinaryRiders.map((rider) =>
      resultByRiderId.get(rider.id)!,
    );

    expect(Math.max(...eliteResults.map((result) => result.gapToWinnerSeconds)))
      .toBeLessThanOrEqual(15);
    expect(
      Math.min(...ordinaryResults.map((result) => result.gapToWinnerSeconds)),
    ).toBeGreaterThan(30);
    expect(getLeadingFinishGroupRiderIds(simulation).length).toBeLessThanOrEqual(
      4,
    );
  });
});

describe("accumulateRaceGroupGapsFromLeader", () => {
  it("exprime chaque écart successif depuis le groupe de tête", () => {
    const groups = [0, 8, 10, 8].map((gapToLeaderSeconds, index) => ({
      id: `group-${index}`,
      label: `Groupe ${index}`,
      type: index === 0 ? ("peloton" as const) : ("dropped" as const),
      riderIds: [`rider-${index}`],
      gapToLeaderSeconds,
      averageEnergy: 50,
    }));

    expect(
      accumulateRaceGroupGapsFromLeader(groups).map(
        (group) => group.gapToLeaderSeconds,
      ),
    ).toEqual([0, 8, 10, 10]);
  });
});

describe("findDroppedRiderIdsCaughtByDelayedGroup", () => {
  it("fait intégrer le groupe à un coureur isolé lorsque celui-ci est rattrapé", () => {
    expect(
      findDroppedRiderIdsCaughtByDelayedGroup({
        delayedGroupSize: 21,
        delayedGroupStartElapsedTimeSeconds: 280,
        delayedGroupEndElapsedTimeSeconds: 199,
        droppedRiders: [
          {
            riderId: "murray",
            startElapsedTimeSeconds: 211,
            endElapsedTimeSeconds: 214,
          },
        ],
      }),
    ).toEqual(["murray"]);
  });

  it("ne fusionne pas deux trajectoires qui ne se sont pas croisées", () => {
    expect(
      findDroppedRiderIdsCaughtByDelayedGroup({
        delayedGroupSize: 21,
        delayedGroupStartElapsedTimeSeconds: 280,
        delayedGroupEndElapsedTimeSeconds: 230,
        droppedRiders: [
          {
            riderId: "murray",
            startElapsedTimeSeconds: 211,
            endElapsedTimeSeconds: 214,
          },
        ],
      }),
    ).toEqual([]);
  });

  it("fusionne les groupes dès qu’ils se rejoignent dans la fenêtre de trois secondes", () => {
    expect(
      findDroppedRiderIdsCaughtByDelayedGroup({
        delayedGroupSize: 4,
        delayedGroupStartElapsedTimeSeconds: 280,
        delayedGroupEndElapsedTimeSeconds: 216,
        droppedRiders: [
          {
            riderId: "chandler",
            startElapsedTimeSeconds: 211,
            endElapsedTimeSeconds: 214,
          },
        ],
      }),
    ).toEqual(["chandler"]);
  });

  it("ne transforme pas plusieurs groupes retardés distincts en un peloton moyen fictif", () => {
    const delayedGroups = splitElapsedRiderGroups(
      [
        { riderId: "front-a", elapsedTimeSeconds: 100 },
        { riderId: "back-a", elapsedTimeSeconds: 198 },
        { riderId: "front-b", elapsedTimeSeconds: 102 },
        { riderId: "back-b", elapsedTimeSeconds: 200 },
      ],
      3,
    );

    expect(
      delayedGroups.map((group) => group.map((rider) => rider.riderId)),
    ).toEqual([
      ["front-a", "front-b"],
      ["back-a", "back-b"],
    ]);

    const endTimes = [111, 159];
    const caught = delayedGroups.flatMap((group, index) =>
      findDroppedRiderIdsCaughtByDelayedGroup({
        delayedGroupSize: group.length,
        delayedGroupStartElapsedTimeSeconds:
          group.reduce(
            (total, rider) => total + rider.elapsedTimeSeconds,
            0,
          ) / group.length,
        delayedGroupEndElapsedTimeSeconds: endTimes[index],
        droppedRiders: [
          {
            riderId: "isolated-leader",
            startElapsedTimeSeconds: 140,
            endElapsedTimeSeconds: 145,
          },
        ],
      }),
    );

    expect(caught).toEqual([]);
  });

  it("détecte le sous-groupe qui rattrape un autre groupe après une scission", () => {
    const endGroups = splitElapsedRiderGroups(
      [
        { riderId: "pursuer-fast-a", elapsedTimeSeconds: 199 },
        { riderId: "pursuer-fast-b", elapsedTimeSeconds: 201 },
        { riderId: "pursuer-slow-a", elapsedTimeSeconds: 350 },
        { riderId: "pursuer-slow-b", elapsedTimeSeconds: 352 },
      ],
      3,
    );
    const caught = endGroups.flatMap((group) =>
      findDroppedRiderIdsCaughtByDelayedGroup({
        delayedGroupSize: group.length,
        delayedGroupStartElapsedTimeSeconds: 280,
        delayedGroupEndElapsedTimeSeconds:
          group.reduce(
            (total, rider) => total + rider.elapsedTimeSeconds,
            0,
          ) / group.length,
        droppedRiders: [
          {
            riderId: "leader-ahead",
            startElapsedTimeSeconds: 211,
            endElapsedTimeSeconds: 214,
          },
        ],
      }),
    );

    expect(caught).toEqual(["leader-ahead"]);
  });

  it("conserve les écarts réels de plusieurs groupes au lieu de les moyenner", () => {
    const groups = splitElapsedRiderGroups(
      [
        { riderId: "paiva", elapsedTimeSeconds: 1_042 },
        { riderId: "solofo", elapsedTimeSeconds: 1_044 },
        { riderId: "poursuivant-a", elapsedTimeSeconds: 1_101 },
        { riderId: "poursuivant-b", elapsedTimeSeconds: 1_103 },
      ],
      3,
    );

    expect(
      groups.map((group) => getElapsedGroupGapSeconds(group, 1_000)),
    ).toEqual([43, 102]);
  });
});

describe("getDetachedRiderLatchOutcome", () => {
  it("fait dépenser de l’énergie à un leader frais capable de prendre les roues", () => {
    const outcome = getDetachedRiderLatchOutcome({
      riderTerrainRating: 82,
      targetPaceRating: 87,
      resistanceRating: 66,
      enduranceRating: 66,
      energy: 55,
      form: 98,
      gapSeconds: 7,
      targetGroupSize: 6,
      selectionDifficulty: 1.15,
      terrain: "climb",
      surface: "asphalt",
      isPriorityRider: true,
    });

    expect(outcome.canLatch).toBe(true);
    expect(outcome.energyCost).toBeGreaterThan(0);
  });

  it("ne permet pas à un sprinteur trop faible de suivre un groupe de grimpeurs", () => {
    expect(
      getDetachedRiderLatchOutcome({
        riderTerrainRating: 44,
        targetPaceRating: 78,
        resistanceRating: 72,
        enduranceRating: 72,
        energy: 70,
        form: 100,
        gapSeconds: 2,
        targetGroupSize: 8,
        selectionDifficulty: 1.05,
        terrain: "climb",
        surface: "asphalt",
        isPriorityRider: true,
      }).canLatch,
    ).toBe(false);
  });

  it("refuse un saut trop grand même à un leader encore frais", () => {
    expect(
      getDetachedRiderLatchOutcome({
        riderTerrainRating: 84,
        targetPaceRating: 86,
        resistanceRating: 75,
        enduranceRating: 78,
        energy: 62,
        form: 100,
        gapSeconds: 14,
        targetGroupSize: 5,
        selectionDifficulty: 1,
        terrain: "climb",
        surface: "asphalt",
        isPriorityRider: true,
      }).canLatch,
    ).toBe(false);
  });

  it("permet à un groupe frais de reprendre les roues sur le plat sans gommer le même écart en montée", () => {
    const common = {
      riderTerrainRating: 76,
      targetPaceRating: 79,
      resistanceRating: 74,
      enduranceRating: 76,
      energy: 62,
      form: 92,
      gapSeconds: 14,
      targetGroupSize: 10,
      selectionDifficulty: 0.8,
      surface: "asphalt" as const,
      isPriorityRider: true,
    };

    expect(
      getDetachedRiderLatchOutcome({ ...common, terrain: "flat" }).canLatch,
    ).toBe(true);
    expect(
      getDetachedRiderLatchOutcome({ ...common, terrain: "climb" }).canLatch,
    ).toBe(false);
  });
});

describe("getDetachedRiderPursuitOutcome", () => {
  it("ne dépense pas une réserve pour atténuer une perte de terrain inexistante", () => {
    const terrainLossSeconds = getDetachedRiderTerrainLoss({
      riderTerrainRating: 84,
      fieldTerrainRating: 84,
      selectionDifficulty: 1.1,
      terrain: "climb",
      surface: "asphalt",
      recoveryRoll: 0.5,
    });
    const outcome = getDetachedRiderPursuitOutcome({
      terrainLossSeconds,
      riderTerrainRating: 84,
      fieldTerrainRating: 84,
      resistanceRating: 75,
      enduranceRating: 75,
      energy: 60,
      form: 98,
      segmentDistanceKm: 17,
      selectionDifficulty: 1.1,
      terrain: "climb",
      surface: "asphalt",
      isPriorityRider: true,
    });
    expect(terrainLossSeconds).toBe(0);
    expect(outcome).toEqual({ canPursue: false, lossMultiplier: 1, energyCost: 0 });
  });

  it("fait utiliser sa réserve à un bon grimpeur isolé pour limiter les dégâts", () => {
    const outcome = getDetachedRiderPursuitOutcome({
      riderTerrainRating: 82,
      fieldTerrainRating: 88,
      resistanceRating: 66,
      enduranceRating: 66,
      energy: 50,
      form: 98,
      segmentDistanceKm: 11,
      selectionDifficulty: 1.2,
      terrain: "climb",
      surface: "asphalt",
      isPriorityRider: true,
    });

    expect(outcome.canPursue).toBe(true);
    expect(outcome.lossMultiplier).toBeLessThan(0.8);
    expect(outcome.energyCost).toBeGreaterThan(2);
  });

  it("ne transforme pas la réserve d’un mauvais grimpeur en capacité de poursuite", () => {
    expect(
      getDetachedRiderPursuitOutcome({
        riderTerrainRating: 44,
        fieldTerrainRating: 78,
        resistanceRating: 72,
        enduranceRating: 72,
        energy: 65,
        form: 100,
        segmentDistanceKm: 15,
        selectionDifficulty: 1.1,
        terrain: "climb",
        surface: "asphalt",
        isPriorityRider: true,
      }),
    ).toEqual({ canPursue: false, lossMultiplier: 1, energyCost: 0 });
  });
});

describe("spreadRoadGroupTransitionsAcrossFrames", () => {
  it("matérialise une cassure avant la ligne au lieu de créer tout l’écart sur la dernière image", () => {
    const frames = Array.from({ length: 5 }, (_, index) => ({
      segmentNumber: 14,
      completedDistanceKm: 180 + index,
      sourceTimelineIndex: 13,
      groups: [
        {
          id: "peloton-leader-yash",
          label: "Peloton",
          type: "peloton" as const,
          riderIds: ["leader", "yash"],
          gapToLeaderSeconds: 0,
          averageEnergy: 58,
        },
      ],
    }));
    const smoothed = spreadRoadGroupTransitionsAcrossFrames({
      frames,
      finalSnapshot: {
        segmentNumber: 14,
        completedDistanceKm: 184,
        groups: [
          {
            id: "peloton-leader",
            label: "Groupe de tête",
            type: "peloton",
            riderIds: ["leader"],
            gapToLeaderSeconds: 0,
            averageEnergy: 50,
          },
          {
            id: "dropped-yash",
            label: "Groupe 2",
            type: "dropped",
            riderIds: ["yash"],
            gapToLeaderSeconds: 30,
            averageEnergy: 52,
          },
        ],
        incidents: [],
        abandonments: [],
        commentary: [],
      },
    });
    const penultimateYashGroup = smoothed.at(-2)!.groups.find((group) =>
      group.riderIds.includes("yash"),
    )!;

    expect(smoothed[0].groups).toEqual(frames[0].groups);
    expect(penultimateYashGroup.riderIds).toEqual(["yash"]);
    expect(penultimateYashGroup.gapToLeaderSeconds).toBeGreaterThan(0);
    expect(penultimateYashGroup.gapToLeaderSeconds).toBeLessThan(30);
  });
});

describe("getDelayedRiderPursuitOutcome", () => {
  it("fait décrocher un groupe épuisé dans une ascension exigeante", () => {
    const outcome = getDelayedRiderPursuitOutcome({
      riderTerrainRating: 86,
      fieldTerrainRating: 80,
      energy: 2,
      selectionDifficulty: 1.1,
      terrain: "climb",
      surface: "asphalt",
      catchUpScore: 72,
      gapSeconds: 45,
      recoveryRoll: 0.8,
    });

    expect(outcome.shouldDrop).toBe(true);
    expect(outcome.recoveredSeconds).toBe(0);
    expect(outcome.additionalLossSeconds).toBeGreaterThan(0);
  });

  it("réserve les vrais retours en montagne aux poursuivants qui ont encore des réserves", () => {
    const exhausted = getDelayedRiderPursuitOutcome({
      riderTerrainRating: 86,
      fieldTerrainRating: 80,
      energy: 12,
      selectionDifficulty: 1.1,
      terrain: "climb",
      surface: "asphalt",
      catchUpScore: 72,
      gapSeconds: 45,
      recoveryRoll: 0.8,
    });
    const fresh = getDelayedRiderPursuitOutcome({
      riderTerrainRating: 86,
      fieldTerrainRating: 80,
      energy: 55,
      selectionDifficulty: 1.1,
      terrain: "climb",
      surface: "asphalt",
      catchUpScore: 72,
      gapSeconds: 45,
      recoveryRoll: 0.8,
    });

    expect(exhausted.shouldDrop).toBe(false);
    expect(exhausted.recoveredSeconds).toBeLessThan(1.5);
    expect(fresh.recoveredSeconds).toBeGreaterThan(
      exhausted.recoveredSeconds * 5,
    );
  });

  it.each([
    { terrain: "climb" as const, surface: "asphalt" as const },
    { terrain: "flat" as const, surface: "cobbles" as const },
  ])("ne récupère pas sur $terrain/$surface sans avantage réel de terrain", ({ terrain, surface }) => {
    const base = {
      energy: 65,
      selectionDifficulty: 1.1,
      terrain,
      surface,
      catchUpScore: 90,
      gapSeconds: 45,
      recoveryRoll: 1,
      fieldTerrainRating: 84,
    };
    const weaker = getDelayedRiderPursuitOutcome({ ...base, riderTerrainRating: 62 });
    const matching = getDelayedRiderPursuitOutcome({ ...base, riderTerrainRating: 84 });
    const stronger = getDelayedRiderPursuitOutcome({ ...base, riderTerrainRating: 92 });

    expect(weaker.recoveredSeconds).toBe(0);
    expect(matching.recoveredSeconds).toBe(0);
    expect(stronger.recoveredSeconds).toBeGreaterThan(0);
    expect(stronger.energyCost).toBeGreaterThan(0);
    expect(stronger.recoveredSeconds).toBeLessThanOrEqual(base.gapSeconds);
  });

  it("conserve les retours mesurés après incident sur le plat et en descente", () => {
    for (const terrain of ["flat", "descent"] as const) {
      const outcome = getDelayedRiderPursuitOutcome({
        energy: 45,
        selectionDifficulty: 0,
        terrain,
        surface: "asphalt",
        catchUpScore: 75,
        gapSeconds: 6,
        recoveryRoll: 0.8,
        riderTerrainRating: 71,
        fieldTerrainRating: 75,
      });
      expect(outcome.shouldDrop).toBe(false);
      expect(outcome.recoveredSeconds).toBe(6);
      expect(outcome.energyCost).toBe(0);
    }
  });
});

describe("allure physique des attardés", () => {
  it("applique le déficit de terrain même avec une énergie et un score de poursuite élevés", () => {
    const loss = getDetachedRiderTerrainLoss({
      riderTerrainRating: 62,
      fieldTerrainRating: 88,
      selectionDifficulty: 1.1,
      terrain: "climb",
      surface: "asphalt",
      recoveryRoll: 0.5,
    });
    const pursuit = getDelayedRiderPursuitOutcome({
      riderTerrainRating: 62,
      fieldTerrainRating: 88,
      selectionDifficulty: 1.1,
      terrain: "climb",
      surface: "asphalt",
      energy: 65,
      catchUpScore: 90,
      gapSeconds: 30,
      recoveryRoll: 1,
    });
    expect(loss - pursuit.recoveredSeconds).toBeGreaterThan(100);
  });

  it.each([
    { terrain: "climb" as const, surface: "asphalt" as const },
    { terrain: "flat" as const, surface: "cobbles" as const },
  ])("n'invente pas de perte de capacité pour une victime d'incident forte sur $terrain/$surface", ({ terrain, surface }) => {
    const base = {
      fieldTerrainRating: 80,
      selectionDifficulty: 1,
      terrain,
      surface,
      recoveryRoll: 0.5,
    };
    expect(getDetachedRiderTerrainLoss({ ...base, riderTerrainRating: 86 })).toBe(0);
    expect(getDetachedRiderTerrainLoss({ ...base, riderTerrainRating: 80 })).toBe(0);
    expect(getDetachedRiderTerrainLoss({ ...base, riderTerrainRating: 79.9 })).toBeGreaterThan(0);
    expect(getDetachedRiderTerrainLoss({ ...base, riderTerrainRating: 74 })).toBeGreaterThan(
      getDetachedRiderTerrainLoss({ ...base, riderTerrainRating: 79 }),
    );
  });

  it("conserve les pertes limitées du plat et de la descente", () => {
    const base = {
      riderTerrainRating: 70,
      fieldTerrainRating: 80,
      selectionDifficulty: 0,
      surface: "asphalt" as const,
      recoveryRoll: 0.5,
    };
    expect(getDetachedRiderTerrainLoss({ ...base, terrain: "flat" })).toBe(4.5);
    expect(getDetachedRiderTerrainLoss({ ...base, terrain: "descent" })).toBe(5.25);
  });
});

describe("getDroppedGroupPursuitOutcome", () => {
  it("autorise un retour collectif mesuré sur le plat", () => {
    const outcome = getDroppedGroupPursuitOutcome({
      groupSize: 5,
      groupTerrainRating: 72,
      pelotonTerrainRating: 70,
      averageEnergy: 45,
      gapSeconds: 52,
      segmentDistanceKm: 10,
      terrain: "flat",
      surface: "asphalt",
      recoveryRoll: 0.5,
    });

    expect(outcome.recoveredSeconds).toBeGreaterThan(5);
    expect(outcome.recoveredSeconds).toBeLessThanOrEqual(12);
    expect(outcome.energyCost).toBeGreaterThan(0);
  });

  it("interdit les retours artificiels dans un col ou sur les pavés", () => {
    const base = {
      groupSize: 5,
      groupTerrainRating: 80,
      pelotonTerrainRating: 65,
      averageEnergy: 55,
      gapSeconds: 60,
      segmentDistanceKm: 10,
      recoveryRoll: 1,
    };

    expect(
      getDroppedGroupPursuitOutcome({
        ...base,
        terrain: "climb",
        surface: "asphalt",
      }).recoveredSeconds,
    ).toBe(0);
    expect(
      getDroppedGroupPursuitOutcome({
        ...base,
        terrain: "flat",
        surface: "cobbles",
      }).recoveredSeconds,
    ).toBe(0);
  });

  it("ne fait pas revenir un groupe épuisé", () => {
    expect(
      getDroppedGroupPursuitOutcome({
        groupSize: 8,
        groupTerrainRating: 80,
        pelotonTerrainRating: 65,
        averageEnergy: 3,
        gapSeconds: 60,
        segmentDistanceKm: 10,
        terrain: "flat",
        surface: "asphalt",
        recoveryRoll: 1,
      }),
    ).toEqual({ recoveredSeconds: 0, energyCost: 0 });
  });
});

describe("buildFlatGroupFinishTimes", () => {
  it("interdit à un groupe attardé de dépasser le groupe de tête dans le dernier plat", () => {
    const finishTimes = buildFlatGroupFinishTimes({
      groups: [
        { riderIds: ["leader-a", "leader-b"], gapToLeaderSeconds: 0 },
        { riderIds: ["chaser"], gapToLeaderSeconds: 90 },
        { riderIds: ["gruppetto"], gapToLeaderSeconds: 210 },
      ],
      elapsedTimeByRiderId: new Map([
        ["leader-a", 25_720],
        ["leader-b", 25_724],
        // Ces horloges personnelles sont volontairement inversées : c'est le
        // cas qui a corrompu le classement de la Ruta de las Sierras.
        ["chaser", 25_566],
        ["gruppetto", 25_580],
      ]),
    });

    expect(finishTimes.get("leader-a")).toBe(25_722);
    expect(finishTimes.get("leader-b")).toBe(25_722);
    expect(finishTimes.get("chaser")).toBe(25_812);
    expect(finishTimes.get("gruppetto")).toBe(25_932);
  });
});

describe("normalizeRoadSnapshotGroups", () => {
  it("nomme tous les groupes uniquement selon leur position autour du peloton", () => {
    const normalized = normalizeRoadSnapshotGroups([
      {
        id: "old-chase",
        label: "Chasse-patate",
        type: "chase",
        riderIds: ["e1"],
        gapToLeaderSeconds: 0,
        averageEnergy: 70,
      },
      {
        id: "old-dropped-from-breakaway",
        label: "Lâchés de l'échappée",
        type: "dropped",
        riderIds: ["e2"],
        gapToLeaderSeconds: 20,
        averageEnergy: 55,
      },
      {
        id: "peloton",
        label: "Groupe principal",
        type: "peloton",
        riderIds: ["p1", "p2"],
        gapToLeaderSeconds: 45,
        averageEnergy: 60,
      },
      {
        id: "old-crash-group",
        label: "Piégés par une chute",
        type: "chase",
        riderIds: ["a1"],
        gapToLeaderSeconds: 70,
        averageEnergy: 35,
      },
      {
        id: "old-grupetto",
        label: "Grupetto",
        type: "dropped",
        riderIds: ["a2"],
        gapToLeaderSeconds: 120,
        averageEnergy: 25,
      },
    ]);

    expect(normalized.map((group) => [group.label, group.type])).toEqual([
      ["Échappée E1", "breakaway"],
      ["Échappée E2", "breakaway"],
      ["Peloton", "peloton"],
      ["Attardés A1", "dropped"],
      ["Attardés A2", "dropped"],
    ]);
  });

  it("absorbe immédiatement dans le peloton tout groupe arrivé à sa position", () => {
    const normalized = normalizeRoadSnapshotGroups([
      {
        id: "breakaway",
        label: "Échappée",
        type: "breakaway",
        riderIds: ["e1"],
        gapToLeaderSeconds: 0,
        averageEnergy: 70,
      },
      {
        id: "secondary",
        label: "Lâchés de l'échappée",
        type: "breakaway",
        riderIds: ["caught"],
        gapToLeaderSeconds: 18,
        averageEnergy: 40,
      },
      {
        id: "peloton",
        label: "Peloton",
        type: "peloton",
        riderIds: ["p1", "p2"],
        gapToLeaderSeconds: 18,
        averageEnergy: 60,
      },
    ]);

    expect(normalized).toHaveLength(2);
    expect(normalized[0]).toMatchObject({
      label: "Échappée E1",
      type: "breakaway",
      riderIds: ["e1"],
      gapToLeaderSeconds: 0,
    });
    expect(normalized[1]).toMatchObject({
      label: "Peloton",
      type: "peloton",
      riderIds: ["caught", "p1", "p2"],
      gapToLeaderSeconds: 18,
    });
  });

  it("retrouve le groupe principal d'un ancien replay privé de son type peloton", () => {
    const normalized = normalizeRoadSnapshotGroups([
      {
        id: "front",
        label: "Groupe en poursuite",
        type: "chase",
        riderIds: ["front-1", "front-2"],
        gapToLeaderSeconds: 0,
        averageEnergy: 65,
      },
      {
        id: "main-transition",
        label: "Groupe distancé",
        type: "dropped",
        riderIds: ["main-1", "main-2", "main-3", "main-4"],
        gapToLeaderSeconds: 48,
        averageEnergy: 55,
      },
      {
        id: "rear",
        label: "Groupe distancé",
        type: "dropped",
        riderIds: ["rear-1"],
        gapToLeaderSeconds: 75,
        averageEnergy: 35,
      },
    ]);

    expect(normalized.map((group) => group.label)).toEqual([
      "Échappée E1",
      "Peloton",
      "Attardés A1",
    ]);
  });
});

describe("getRaceObjectiveControllingTeamIds", () => {
  it("fait toujours participer une équipe ayant choisi de contrôler la course", () => {
    const controllingTeamIds = getRaceObjectiveControllingTeamIds({
      baseControllingTeamIds: new Set<string>(),
      likelyMassSprint: false,
      teamStrategies: [
        {
          teamId: "control-team",
          objective: "mountain_points",
          collectivePosture: "balanced",
          breakawayPolicy: "avoid",
          chasePolicy: "always",
          lieutenantRiderId: null,
          dangerPacerRiderId: null,
          protectorRiderId: null,
          breakawayRiderId: null,
          attackOrders: [],
        },
      ],
    });

    expect(controllingTeamIds).toEqual(new Set(["control-team"]));
  });
});

describe("buildPreservedRoadGroupFinishTimes", () => {
  const groups = [
    {
      type: "peloton" as const,
      riderIds: ["leader-a", "leader-b"],
      gapToLeaderSeconds: 0,
    },
    {
      type: "dropped" as const,
      riderIds: ["grupetto-a", "grupetto-b", "grupetto-c"],
      gapToLeaderSeconds: 120,
    },
  ];
  const elapsedTimeByRiderId = new Map([
    ["leader-a", 10_000],
    ["leader-b", 10_002],
    ["grupetto-a", 10_119],
    ["grupetto-b", 10_121],
    ["grupetto-c", 10_122],
  ]);

  it("préserve les chronos individuels avant de regrouper les lâchés à trois secondes", () => {
    const finishTimes = buildPreservedRoadGroupFinishTimes({
      groups,
      elapsedTimeByRiderId,
      preserveAllGroups: false,
    });

    expect(finishTimes.has("leader-a")).toBe(false);
    expect(finishTimes.has("leader-b")).toBe(false);
    expect(finishTimes.get("grupetto-a")).toBe(10_119);
    expect(finishTimes.get("grupetto-b")).toBe(10_121);
    expect(finishTimes.get("grupetto-c")).toBe(10_122);
  });

  it("neutralise le sprint du peloton sans effacer la dispersion des attardés", () => {
    const finishTimes = buildPreservedRoadGroupFinishTimes({
      groups,
      elapsedTimeByRiderId,
      preserveAllGroups: true,
    });

    expect(finishTimes.get("leader-a")).toBe(10_001);
    expect(finishTimes.get("leader-b")).toBe(10_001);
    expect(finishTimes.get("grupetto-c")! - finishTimes.get("grupetto-a")!).toBe(3);
    expect(finishTimes.get("grupetto-b")! - finishTimes.get("grupetto-a")!).toBe(2);
  });

  it("conserve l'écart entre deux lâchés sans les promouvoir devant le peloton sur le plat", () => {
    const times = buildPreservedRoadGroupFinishTimes({
      groups: [
        { type: "breakaway", riderIds: ["escape"], gapToLeaderSeconds: 0 },
        { type: "peloton", riderIds: ["field"], gapToLeaderSeconds: 12 },
        { type: "dropped", riderIds: ["a", "b"], gapToLeaderSeconds: 40 },
      ],
      // Stale individual clocks must not let a dropped rider win a bunch sprint.
      elapsedTimeByRiderId: new Map([["escape", 100], ["field", 112], ["a", 78], ["b", 102]]),
      preserveAllGroups: true,
    });
    expect([...times.values()]).toEqual([100, 112, 128, 152]);
  });

  it("ne recompte pas l'écart d'une échappée dispersée dans le temps d'un groupe attardé", () => {
    const finishTimes = buildPreservedRoadGroupFinishTimes({
      groups: [
        {
          type: "breakaway" as const,
          riderIds: ["escape-winner", "escape-tail"],
          gapToLeaderSeconds: 0,
        },
        {
          type: "peloton" as const,
          riderIds: ["favorite"],
          gapToLeaderSeconds: 220,
        },
        {
          type: "dropped" as const,
          riderIds: ["detached-leader", "helper"],
          gapToLeaderSeconds: 350,
        },
      ],
      elapsedTimeByRiderId: new Map([
        ["escape-winner", 10_000],
        ["escape-tail", 10_300],
        ["favorite", 10_220],
        ["detached-leader", 10_348],
        ["helper", 10_352],
      ]),
      preserveAllGroups: false,
    });

    expect(finishTimes.get("detached-leader")).toBe(10_348);
    expect(finishTimes.get("helper")).toBe(10_352);
    expect(finishTimes.has("favorite")).toBe(false);
  });
});

describe("attaques préparées depuis un groupe attardé", () => {
  it("réserve l’attaque au peloton encore en course", () => {
    expect(canLaunchPlannedAttackFromRoadGroup("peloton")).toBe(true);
    expect(canLaunchPlannedAttackFromRoadGroup("delayed")).toBe(false);
    expect(canLaunchPlannedAttackFromRoadGroup("dropped")).toBe(false);
    expect(canLaunchPlannedAttackFromRoadGroup("chase")).toBe(false);
    expect(canLaunchPlannedAttackFromRoadGroup("breakaway")).toBe(false);
  });
});

describe("reduceMechanicalIncidentTimeLoss", () => {
  it("réduit uniquement le temps d’avarie dans la limite de 80 %", () => {
    expect(reduceMechanicalIncidentTimeLoss(20, 35)).toBe(13);
    expect(reduceMechanicalIncidentTimeLoss(20, 120)).toBeCloseTo(4);
    expect(reduceMechanicalIncidentTimeLoss(20, -10)).toBe(20);
  });
});

describe("in-race physical condition", () => {
  it("keeps a non-abandoning injury penalty inside the current race state", () => {
    expect(
      getRaceInjuryInRaceImpact({ energy: 50, severity: "moderate" }),
    ).toEqual({
      performancePenalty: 6,
      energyAfter: 45.5,
    });
    expect(
      getRaceInjuryInRaceImpact({
        energy: 45.5,
        currentPenalty: 6,
        severity: "minor",
      }),
    ).toEqual({
      performancePenalty: 6,
      energyAfter: 43.625,
    });
  });

  it("lets experience soften a bad day without erasing the performance range", () => {
    const noviceBadDay = getControlledRaceDayExecutionSwing({
      firstRoll: 0,
      secondRoll: 0,
      experienceRaceBonus: 0,
    });
    const veteranBadDay = getControlledRaceDayExecutionSwing({
      firstRoll: 0,
      secondRoll: 0,
      experienceRaceBonus: 1.5,
    });
    const excellentDay = getControlledRaceDayExecutionSwing({
      firstRoll: 1,
      secondRoll: 1,
      experienceRaceBonus: 0,
    });
    const metronomeBadDay = getControlledRaceDayExecutionSwing({
      firstRoll: 0,
      secondRoll: 0,
      experienceRaceBonus: 0,
      hasMetronome: true,
    });

    expect(noviceBadDay).toBe(-5);
    expect(veteranBadDay).toBe(-3.8);
    expect(excellentDay).toBe(5);
    expect(metronomeBadDay).toBe(-2.5);
  });
});

describe("getLargeBreakawayDynamics", () => {
  it("active le cout double uniquement au-dela de dix echappes", () => {
    expect(getLargeBreakawayDynamics(10)).toEqual({
      effortMultiplier: 1,
      pacePenalty: 0,
    });
    expect(getLargeBreakawayDynamics(11)).toEqual({
      effortMultiplier: 2,
      pacePenalty: 0.004,
    });
    expect(getLargeBreakawayDynamics(100)).toEqual({
      effortMultiplier: 2,
      pacePenalty: 0.035,
    });
  });
});
describe("decideLargeBreakawayStandoff", () => {
  const balancedSituation = {
    breakawaySize: 11,
    pelotonSize: 30,
    completedDistanceKm: 100,
    raceProgress: 0.6,
    gapSeconds: 120,
    breakawayAverageEnergy: 60,
    pelotonAverageEnergy: 60,
    chasePressure: 0.5,
    likelyMassSprint: false,
    roll: 0.5,
  };

  it("ne prend aucune decision avant le seuil de distance ou avec dix echappes", () => {
    expect(
      decideLargeBreakawayStandoff({
        ...balancedSituation,
        breakawaySize: 10,
      }),
    ).toBeNull();
    expect(
      decideLargeBreakawayStandoff({
        ...balancedSituation,
        completedDistanceKm: 59,
      }),
    ).toBeNull();
  });

  it("fait renoncer une echappee epuisee sous forte pression", () => {
    expect(
      decideLargeBreakawayStandoff({
        ...balancedSituation,
        gapSeconds: 80,
        breakawayAverageEnergy: 20,
        pelotonAverageEnergy: 65,
        chasePressure: 0.9,
        roll: 0.1,
      }),
    ).toBe("breakaway_gives_up");
  });

  it("fait renoncer un peloton epuise face a une echappee hors de portee", () => {
    expect(
      decideLargeBreakawayStandoff({
        ...balancedSituation,
        breakawaySize: 14,
        gapSeconds: 300,
        breakawayAverageEnergy: 70,
        pelotonAverageEnergy: 20,
        chasePressure: 0.2,
        roll: 0.9,
      }),
    ).toBe("peloton_gives_up");
  });

  it("maintient le bras de fer lorsque la situation reste equilibree", () => {
    expect(decideLargeBreakawayStandoff(balancedSituation)).toBeNull();
  });
});
describe("stage time limit", () => {
  it("keeps time limits generous and profile-dependent", () => {
    expect(
      getStageTimeLimitAllowanceSeconds({
        winnerElapsedTimeSeconds: 10_000,
        profileType: "flat",
        stageType: "road",
      }),
    ).toBe(1_200);
    expect(
      getStageTimeLimitAllowanceSeconds({
        winnerElapsedTimeSeconds: 10_000,
        profileType: "mountain",
        stageType: "road",
      }),
    ).toBe(2_200);
  });

  it("marks an over-limit rider HT and removes them from tour standings", () => {
    const input = createDemoSimulationInput("sprint-littoral", 91);
    const simulation = simulateRaceStage(input);
    const winner = simulation.results.find(
      (result) => result.status === "finished" && result.rank === 1,
    )!;
    const slowRider = simulation.results
      .filter((result) => result.status === "finished")
      .at(-1)!;
    const allowanceSeconds = getStageTimeLimitAllowanceSeconds({
      winnerElapsedTimeSeconds: winner.elapsedTimeSeconds,
      profileType: input.profileType,
      stageType: input.stageType,
    });
    const forcedSimulation = {
      ...simulation,
      results: simulation.results.map((result) =>
        result.riderId === slowRider.riderId
          ? {
              ...result,
              status: "finished" as const,
              elapsedTimeSeconds:
                winner.elapsedTimeSeconds + allowanceSeconds + 1,
              gapToWinnerSeconds: allowanceSeconds + 1,
            }
          : result,
      ),
    };

    const limited = applyStageTimeLimit(forcedSimulation, input);
    const limitedRider = limited.results.find(
      (result) => result.riderId === slowRider.riderId,
    )!;

    expect(limitedRider).toMatchObject({
      status: "outside_time_limit",
      rank: null,
    });
    expect(
      limited.timeline
        .at(-1)
        ?.groups.some(
          (group) =>
            group.label === "Hors délais" &&
            group.riderIds.includes(slowRider.riderId),
        ),
    ).toBe(true);
    expect(
      buildStageRaceStandings([limited]).general.some(
        (row) => row.riderId === slowRider.riderId,
      ),
    ).toBe(false);
    expect(limited.sprintPoints[slowRider.riderId] ?? 0).toBe(0);
  });
});

describe("grupetto dynamics", () => {
  it("permet à un sprinteur frais de tenir le grupetto sans lui donner le rythme des meilleurs", () => {
    expect(
      canRiderStayInGrupetto({
        riderTerrainRating: 46,
        grupettoPaceRating: 54,
        resistanceRating: 70,
        enduranceRating: 72,
        energy: 48,
        form: 100,
        selectionDifficulty: 1.1,
      }),
    ).toBe(true);
    expect(
      canRiderStayInGrupetto({
        riderTerrainRating: 46,
        grupettoPaceRating: 54,
        resistanceRating: 70,
        enduranceRating: 72,
        energy: 1.5,
        form: 100,
        selectionDifficulty: 1.1,
      }),
    ).toBe(false);
  });

  it("réduit les pertes d’un vrai groupe sans transformer quatre isolés en peloton", () => {
    expect(
      getGrupettoLossMultiplier({
        groupSize: 3,
        terrain: "climb",
        surface: "asphalt",
        pacePressure: 1,
      }),
    ).toBe(1);
    expect(
      getGrupettoLossMultiplier({
        groupSize: 12,
        terrain: "climb",
        surface: "asphalt",
        pacePressure: 0.7,
      }),
    ).toBeLessThan(0.9);
  });

  it("fait apparaître un grupetto sur une étape de haute montagne", () => {
    const simulation = simulateRaceStage(
      createDemoSimulationInput("haute-montagne", 1),
    );

    expect(
      simulation.timeline.some((snapshot) =>
        snapshot.groups.some(
          (group) => group.type === "dropped" && group.riderIds.length >= 5,
        ),
      ),
    ).toBe(true);
    expect(
      simulation.timeline.some((snapshot) =>
        snapshot.groups.some((group) => group.label.startsWith("Attardés A")),
      ),
    ).toBe(true);
  });
});

describe("simulateRaceStage", () => {
  it("rejoue exactement la même course avec la même graine", () => {
    const input = createDemoSimulationInput("sprint-littoral", 12);

    expect(simulateRaceStage(input)).toEqual(simulateRaceStage(input));
  });

  it.each(["road", "individual_time_trial", "prologue", "team_time_trial"] as const)(
    "enregistre les énergies individuelles à chaque pointage (%s)",
    (stageType) => {
      const input = createDemoSimulationInput("sprint-littoral", 12);
      const simulation = simulateRaceStage({ ...input, stageType });
      const riderIndexes = new Map(
        simulation.resolvedRiders.map((rider, index) => [rider.id, index]),
      );

      for (const snapshot of simulation.timeline) {
        const energies = snapshot.riderEnergies ?? [];
        expect(energies).toHaveLength(riderIndexes.size);
        expect(energies.every(
          (energy) => Number.isInteger(energy) && energy >= 0 && energy <= 100,
        )).toBe(true);
        for (const group of snapshot.groups) {
          const groupTotal = group.riderIds.reduce(
            (total, riderId) => total + energies[riderIndexes.get(riderId)!],
            0,
          );
          expect(Math.abs(
            groupTotal / group.riderIds.length - group.averageEnergy,
          )).toBeLessThanOrEqual(0.55);
        }
      }

      const finalEnergies = simulation.timeline.at(-1)?.riderEnergies ?? [];
      for (const result of simulation.results) {
        const energy = finalEnergies[riderIndexes.get(result.riderId)!];
        expect(Math.abs(energy - result.energyAfter)).toBeLessThanOrEqual(0.55);
      }
      expect(simulation.visualTimeline?.some(
        (frame) => "riderEnergies" in frame,
      )).not.toBe(true);
    },
  );

  it("garde chaque groupe attardé derrière le peloton sur la Classic du Pacifique", () => {
    const base = createDemoSimulationInput("sprint-littoral", 1);
    const simulation = simulateRaceStage({
      ...base,
      id: "classic-du-pacifique-group-order",
      name: "Classic du Pacifique",
      profileType: "flat",
      segments: buildRaceSegments({
        distanceKm: 194,
        profileType: "flat",
        seed: "classic-du-pacifique:profile",
        includeTourPrimes: false,
      }),
    });

    for (const snapshot of simulation.timeline) {
      const peloton = snapshot.groups.find((group) => group.type === "peloton");
      if (!peloton) continue;

      for (const dropped of snapshot.groups.filter(
        (group) => group.type === "dropped",
      )) {
        expect(dropped.gapToLeaderSeconds).toBeGreaterThan(
          peloton.gapToLeaderSeconds,
        );
      }
    }
  });

  it("maintient l'ordre et la nomenclature autour du peloton sur tous les profils", () => {
    const scenarios = [
      "sprint-littoral",
      "collines-ardennes",
      "haute-montagne",
      "paves-zelande",
    ] as const;

    for (const scenario of scenarios) {
      for (let seed = 1; seed <= 25; seed += 1) {
        const simulation = simulateRaceStage(
          createDemoSimulationInput(scenario, seed),
        );

        const snapshots = [
          ...simulation.timeline,
          ...(simulation.visualTimeline ?? []),
        ];
        for (const snapshot of snapshots) {
          const pelotonIndex = snapshot.groups.findIndex(
            (group) => group.type === "peloton",
          );
          if (pelotonIndex < 0) continue;
          const peloton = snapshot.groups[pelotonIndex];

          snapshot.groups.slice(0, pelotonIndex).forEach((group, index) => {
            expect(group.type).toBe("breakaway");
            expect(group.label).toBe(`Échappée E${index + 1}`);
            expect(group.gapToLeaderSeconds).toBeLessThan(
              peloton.gapToLeaderSeconds,
            );
          });
          snapshot.groups.slice(pelotonIndex + 1).forEach((group, index) => {
            expect(group.type).toBe("dropped");
            expect(group.label).toBe(`Attardés A${index + 1}`);
            expect(group.gapToLeaderSeconds).toBeGreaterThan(
              peloton.gapToLeaderSeconds,
            );
          });
        }
      }
    }
  });

  it("limite presque toujours l’échappée matinale à un coureur par équipe", () => {
    const segments: RaceStageSegment[] = Array.from(
      { length: 8 },
      (_, index) => ({
        segmentNumber: index + 1,
        distanceKm: 20,
        terrain: "flat" as const,
        averageGradientPct: 0,
        surface: "asphalt" as const,
        prime: null,
      }),
    );
    const riders = Array.from({ length: 6 }, (_, teamIndex) => {
      const teamId = "attack-team-" + teamIndex;
      const common = {
        teamId,
        teamName: "Attack team " + teamIndex,
      };
      return [
        {
          ...createSelectionTestRider(teamId + "-leader", {
            flat: 82,
            sprint: 84,
            acceleration: 82,
            endurance: 78,
          }),
          ...common,
          role: "sprinter" as const,
        },
        {
          ...createSelectionTestRider(teamId + "-attacker-a", {
            flat: 68,
            acceleration: 80,
            endurance: 82,
            breakaway: 88,
          }),
          ...common,
          role: "free_agent" as const,
        },
        {
          ...createSelectionTestRider(teamId + "-attacker-b", {
            flat: 66,
            acceleration: 78,
            endurance: 80,
            breakaway: 86,
          }),
          ...common,
          role: "free_agent" as const,
        },
      ];
    }).flat();
    const plan = selectStageAttackPlan(riders, segments, () => 0.5);
    const riderById = new Map(riders.map((rider) => [rider.id, rider]));
    const morningTeamCounts = new Map<string, number>();

    for (const riderId of plan.initialAttackIds) {
      const teamId = riderById.get(riderId)!.teamId;
      morningTeamCounts.set(teamId, (morningTeamCounts.get(teamId) ?? 0) + 1);
    }

    expect(plan.initialAttackIds.size).toBeGreaterThan(0);
    expect(Math.max(...morningTeamCounts.values())).toBe(1);
  });
  it("préserve les ressources d’une équipe qui possède un favori majeur", () => {
    const segments: RaceStageSegment[] = Array.from(
      { length: 8 },
      (_, index) => ({
        segmentNumber: index + 1,
        distanceKm: 20,
        terrain: "flat" as const,
        averageGradientPct: 0,
        surface: "asphalt" as const,
        prime: null,
      }),
    );
    const favoriteTeamId = "favorite-team";
    const favoriteSprinter = {
      ...createSelectionTestRider("favorite-sprinter", {
        flat: 90,
        sprint: 96,
        acceleration: 93,
        resistance: 86,
      }),
      teamId: favoriteTeamId,
      teamName: "Favorite team",
      role: "sprinter" as const,
    };
    const favoriteAttacker = {
      ...createSelectionTestRider("favorite-attacker", {
        flat: 68,
        acceleration: 86,
        endurance: 84,
        breakaway: 92,
      }),
      teamId: favoriteTeamId,
      teamName: "Favorite team",
      role: "free_agent" as const,
    };
    const opportunists = Array.from({ length: 10 }, (_, index) => ({
      ...createSelectionTestRider("opportunist-" + index, {
        flat: 62,
        sprint: 48,
        acceleration: 76 + (index % 4),
        endurance: 78,
        breakaway: 82 + (index % 5),
      }),
      role: "free_agent" as const,
    }));
    const plan = selectStageAttackPlan(
      [favoriteSprinter, favoriteAttacker, ...opportunists],
      segments,
      () => 0.5,
    );

    expect(plan.initialAttackIds.has(favoriteAttacker.id)).toBe(false);
    expect(plan.initialAttackIds.size).toBeGreaterThan(0);
  });

  it("juge un échappé proche au général plus dangereux qu’un coureur déjà loin", () => {
    const generalClassification = [
      { riderId: "leader", elapsedTimeSeconds: 10_000 },
      { riderId: "close", elapsedTimeSeconds: 10_060 },
      { riderId: "far", elapsedTimeSeconds: 10_700 },
    ];

    expect(
      getBreakawayGeneralClassificationThreat(["close"], generalClassification),
    ).toBeGreaterThan(0.9);
    expect(
      getBreakawayGeneralClassificationThreat(["far"], generalClassification),
    ).toBe(0);
    expect(
      getBreakawayGeneralClassificationThreat(
        ["far"],
        generalClassification,
        300,
      ),
    ).toBeGreaterThan(0.2);
  });

  it("priorise au général les leaders désignés prestigieux ou encore proches au temps", () => {
    const podium = [
      { riderId: "leader", elapsedTimeSeconds: 10_000 },
      { riderId: "second-at-seven-minutes", elapsedTimeSeconds: 10_420 },
      ...Array.from({ length: 10 }, (_, index) => ({
        riderId: `far-${index}`,
        elapsedTimeSeconds: 11_000 + index,
      })),
    ];
    const closePack = [
      { riderId: "leader", elapsedTimeSeconds: 10_000 },
      ...Array.from({ length: 19 }, (_, index) => ({
        riderId: `close-${index + 2}`,
        elapsedTimeSeconds: 10_001 + Math.floor(index / 3),
      })),
    ];
    const protectedPodium = getGeneralClassificationProtectedRiderIds(podium, podium.map(entry => ({id:entry.riderId,role:"leader" as const})));
    const protectedClosePack = getGeneralClassificationProtectedRiderIds(closePack, closePack.map(entry => ({id:entry.riderId,role:"leader" as const})));

    expect(protectedPodium.has("second-at-seven-minutes")).toBe(true);
    expect(protectedClosePack.has("close-14")).toBe(true);
  });

  it("ne confond pas tous les équipiers proches au général avec des leaders à secourir", () => {
    const riders = [
      { ...createSelectionTestRider("team-a-leader", {}), teamId: "team-a" },
      { ...createSelectionTestRider("team-a-second", {}), teamId: "team-a", role: "domestique" as const },
      { ...createSelectionTestRider("team-a-third", {}), teamId: "team-a", role: "domestique" as const },
      { ...createSelectionTestRider("team-b-leader", {}), teamId: "team-b" },
      { ...createSelectionTestRider("team-b-second", {}), teamId: "team-b", role: "domestique" as const },
    ];
    const generalClassification = [
      { riderId: "team-a-second", elapsedTimeSeconds: 10_010 },
      { riderId: "team-b-second", elapsedTimeSeconds: 10_012 },
      { riderId: "team-a-leader", elapsedTimeSeconds: 10_000 },
      { riderId: "team-a-third", elapsedTimeSeconds: 10_014 },
      { riderId: "team-b-leader", elapsedTimeSeconds: 10_005 },
    ];

    expect(getGeneralClassificationProtectedRiderIds(generalClassification, riders).size).toBe(2);
    expect(
      [...getTeamGeneralClassificationLeaderRiderIds(riders, generalClassification)].sort(),
    ).toEqual(["team-a-leader", "team-b-leader"]);
  });

  it("respecte la mission de baroudeur d’un équipier même deuxième du général", () => {
    const segments: RaceStageSegment[] = Array.from(
      { length: 10 },
      (_, index) => ({
        segmentNumber: index + 1,
        distanceKm: 19,
        terrain: "flat" as const,
        averageGradientPct: 0,
        surface: "asphalt" as const,
        prime: null,
      }),
    );
    const contender = {
      ...createSelectionTestRider("gc-second", {
        flat: 72,
        acceleration: 94,
        endurance: 96,
        breakaway: 100,
      }),
      role: "leadout" as const,
      raceDuty: "breakaway_candidate" as const,
    };
    const opportunists = Array.from({ length: 10 }, (_, index) => ({
      ...createSelectionTestRider(`opportunist-${index}`, {
        flat: 66,
        acceleration: 80,
        endurance: 82,
        breakaway: 88,
      }),
      role: "free_agent" as const,
    }));
    const plan = selectStageAttackPlan(
      [contender, ...opportunists],
      segments,
      () => 0.5,
      [
        { riderId: "gc-leader", elapsedTimeSeconds: 10_000 },
        { riderId: contender.id, elapsedTimeSeconds: 10_420 },
        ...opportunists.map((rider, index) => ({
          riderId: rider.id,
          elapsedTimeSeconds: 11_000 + index,
        })),
      ],
    );

    expect(plan.initialAttackIds.has(contender.id)).toBe(true);
    expect(plan.initialAttackIds.size).toBeGreaterThan(0);
  });

  it("ne rajoute pas une seconde fois le retard cumulé quand l’échappée est reprise", () => {
    expect(resolveCaughtBreakawayElapsedTime(10_060, 10_000)).toBe(10_060);
    expect(resolveCaughtBreakawayElapsedTime(9_995, 10_000)).toBe(10_008);
  });

  it("distingue une étape de transition d’une arrivée décisive au sommet", () => {
    const transition = createDemoSimulationInput("collines-ardennes", 1);
    const summit = createDemoSimulationInput("haute-montagne", 1);

    expect(
      getStageGeneralClassificationInterest(
        transition.profileType,
        transition.segments,
      ),
    ).toBeLessThan(
      getStageGeneralClassificationInterest(
        summit.profileType,
        summit.segments,
      ),
    );
  });
  it("simule un contre-la-montre avec un seul engagé (championnat national)", () => {
    const base = createDemoSimulationInput("sprint-littoral", 7);
    const result = simulateRaceStage({
      ...base,
      stageType: "individual_time_trial",
      riders: base.riders.slice(0, 1),
    });

    expect(result.results).toHaveLength(1);
    expect(result.results[0].rank).toBe(1);
    expect(result.results[0].status).toBe("finished");
  });

  it("simule une course en ligne avec un seul engagé", () => {
    const base = createDemoSimulationInput("collines-ardennes", 3);
    const result = simulateRaceStage({
      ...base,
      riders: base.riders.slice(0, 1),
    });

    expect(result.results).toHaveLength(1);
    expect(result.timeline.length).toBeGreaterThan(0);
  });

  it("refuse une simulation sans aucun coureur", () => {
    const base = createDemoSimulationInput("sprint-littoral", 7);

    expect(() => simulateRaceStage({ ...base, riders: [] })).toThrowError(
      "Une simulation requiert au moins un coureur.",
    );
  });

  it("produit un classement complet avec des rangs uniques", () => {
    const input = createDemoSimulationInput("collines-ardennes", 3);
    const result = simulateRaceStage(input);

    expect(result.results).toHaveLength(input.riders.length);
    const finishers = result.results.filter(
      (item) => item.status === "finished",
    );
    expect(finishers.map((item) => item.rank)).toEqual(
      Array.from({ length: finishers.length }, (_, index) => index + 1),
    );
    expect(
      result.results
        .filter((item) => item.status === "did_not_finish")
        .every((item) => item.rank === null),
    ).toBe(true);
    expect(result.results[0].gapToWinnerSeconds).toBe(0);
    expect(result.timeline).toHaveLength(input.segments.length);
    expect(result.visualTimeline).toBeDefined();
    expect(result.visualTimeline!.length).toBeGreaterThan(
      result.timeline.length,
    );
    expect(result.visualTimeline!.at(-1)?.completedDistanceKm).toBe(
      result.timeline.at(-1)?.completedDistanceKm,
    );
    expect(
      result.visualTimeline!.every(
        (frame, index, frames) =>
          index === 0 ||
          (frame.completedDistanceKm > frames[index - 1].completedDistanceKm &&
            frame.completedDistanceKm - frames[index - 1].completedDistanceKm <=
              2),
      ),
    ).toBe(true);
    expect(
      result.visualTimeline!.every(
        (frame) =>
          frame.sourceTimelineIndex >= 0 &&
          frame.sourceTimelineIndex < result.timeline.length,
      ),
    ).toBe(true);
  });

  it("conserve chaque futur finisher dans toutes les images du direct", () => {
    for (const seed of Array.from({ length: 20 }, (_, index) => index + 1)) {
      const result = simulateRaceStage(
        createDemoSimulationInput("collines-ardennes", seed),
      );
      const finisherIds = result.results
        .filter((item) => item.status === "finished")
        .map((item) => item.riderId);

      for (const frame of result.visualTimeline ?? []) {
        const visibleRiderIds = frame.groups.flatMap((group) => group.riderIds);
        const visibleRiderIdSet = new Set(visibleRiderIds);

        expect(visibleRiderIdSet.size).toBe(visibleRiderIds.length);
        expect(
          finisherIds.every((riderId) => visibleRiderIdSet.has(riderId)),
        ).toBe(true);
      }
    }
  });

  it("conserve des écarts monotones et réserve la neutralisation de trois secondes au sprint massif", () => {
    for (const profile of [
      "sprint-littoral",
      "collines-ardennes",
      "haute-montagne",
    ] as const) {
      for (let seed = 1; seed <= 20; seed += 1) {
        const simulation = simulateRaceStage(
          createDemoSimulationInput(profile, seed),
        );
        const finishers = simulation.results.filter(
          (result) => result.status === "finished",
        );
        const winnerTime = finishers[0].elapsedTimeSeconds;

        finishers.forEach((result, index) => {
          const previous = finishers[index - 1];
          expect(result.gapToWinnerSeconds).toBe(
            result.elapsedTimeSeconds - winnerTime,
          );
          expect(result.gapToWinnerSeconds).toBeGreaterThanOrEqual(
            previous?.gapToWinnerSeconds ?? 0,
          );
          if (profile === "sprint-littoral") {
            expect(
              result.gapToWinnerSeconds === 0 || result.gapToWinnerSeconds > 3,
            ).toBe(true);
          }
        });
      }
    }
  });

  it("conserve le même temps aux coureurs groupés après une descente finale", () => {
    const input = createBalancedMountainFavoritesInput(17);
    input.id = "mountain-stage-ending-with-a-descent";
    input.segments = input.segments.map((segment, index, segments) =>
      index === segments.length - 1
        ? {
            ...segment,
            terrain: "descent",
            averageGradientPct: -7,
          }
        : segment,
    );

    expect(shouldPreserveFinalRoadGroupTimes(input.segments)).toBe(true);

    const simulation = simulateRaceStage(input);
    const summitLeadingGroup = simulation.timeline
      .at(-2)
      ?.groups.find((group) => group.gapToLeaderSeconds === 0);
    expect(summitLeadingGroup?.riderIds.length).toBeGreaterThan(2);

    const resultByRiderId = new Map(
      simulation.results.map((result) => [result.riderId, result]),
    );
    const finishTimes = summitLeadingGroup!.riderIds.map(
      (riderId) => resultByRiderId.get(riderId)?.elapsedTimeSeconds,
    );
    expect(new Set(finishTimes).size).toBe(1);
  });

  it("commence avec un peloton groupé avant de laisser partir l’échappée", () => {
    const result = simulateRaceStage(
      createDemoSimulationInput("collines-ardennes", 7),
    );

    expect(result.timeline[0].groups.map((group) => group.type)).toEqual([
      "peloton",
    ]);
    expect(
      result.timeline[1].groups.some((group) => group.type === "breakaway"),
    ).toBe(true);
    expect(result.timeline[1].commentary.join(" ")).toContain("attaque");
  });

  it("restitue une seule fois chaque attaquant avec son premier tronçon", () => {
    const result = simulateRaceStage(
      createDemoSimulationInput("collines-ardennes", 7),
    );
    const participants = getStageAttackParticipants(result);
    const participantIds = participants.map(
      (participant) => participant.riderId,
    );

    expect(participants.length).toBeGreaterThan(0);
    expect(new Set(participantIds).size).toBe(participantIds.length);
    for (const participant of participants) {
      const firstSnapshot = result.timeline.find((snapshot) =>
        snapshot.groups.some(
          (group) =>
            (group.type === "breakaway" || group.type === "chase") &&
            group.riderIds.includes(participant.riderId),
        ),
      );
      expect(participant.firstSegmentNumber).toBe(firstSnapshot?.segmentNumber);
    }
  });

  it("détermine le format du final avec la taille du groupe qui joue la victoire", () => {
    const massFinish = simulateRaceStage(
      createDemoSimulationInput("sprint-littoral", 3),
    );
    const selectiveFinish = simulateRaceStage(
      createDemoSimulationInput("haute-montagne", 1),
    );

    expect(getFinalBattleRiderIds(massFinish).length).toBeGreaterThan(10);
    expect(getFinalBattleRiderIds(selectiveFinish).length).toBeLessThanOrEqual(
      15,
    );
    expect(isMassGroupFinish(massFinish)).toBe(true);
    expect(isMassGroupFinish(selectiveFinish)).toBe(false);
  });

  it("conserve la vue latérale si une attaque mène encore à l'entrée du dernier tronçon", () => {
    const simulation = simulateRaceStage(
      createDemoSimulationInput("sprint-littoral", 3),
    );
    const entrySnapshot = simulation.timeline.at(-2)!;
    const leadingGap = Math.min(
      ...entrySnapshot.groups.map((group) => group.gapToLeaderSeconds),
    );
    for (const group of entrySnapshot.groups) {
      if (group.gapToLeaderSeconds === leadingGap) {
        group.type = "breakaway";
      }
    }

    expect(isMassGroupFinish(simulation)).toBe(false);
  });

  it("conserve la vue latérale lorsque seuls cinq coureurs jouent encore la victoire", () => {
    const simulation = simulateRaceStage(
      createDemoSimulationInput("sprint-littoral", 3),
    );
    const finalSnapshot = simulation.timeline.at(-1)!;
    const leadingRiderIds = getLeadingFinishGroupRiderIds(simulation);
    const leadingGroup = finalSnapshot.groups.find(
      (group) => group.gapToLeaderSeconds === 0,
    )!;

    finalSnapshot.groups = [
      {
        ...leadingGroup,
        riderIds: leadingRiderIds.slice(0, 5),
      },
      ...finalSnapshot.groups.filter((group) => group.gapToLeaderSeconds > 0),
    ];

    expect(getLeadingFinishGroupRiderIds(simulation)).toHaveLength(5);
    expect(isMassGroupFinish(simulation)).toBe(false);
  });

  it("explique l’origine de chaque coureur présent dans un final sélectif", () => {
    const simulation = simulateRaceStage(
      createDemoSimulationInput("haute-montagne", 1),
    );
    const scenario = getFinalBattleScenario(simulation);
    const explainedRiderIds = new Set(
      scenario.entryGroups.flatMap((group) => group.riderIds),
    );

    expect(explainedRiderIds).toEqual(new Set(scenario.contenderIds));
    expect(
      scenario.lateJoiners.every(
        (lateJoiner) => lateJoiner.fromGroupLabel.length > 0,
      ),
    ).toBe(true);
  });

  it("conserve le groupe de neuf et révèle le futur vainqueur s'il revient de la chasse", () => {
    const simulation = simulateRaceStage(
      createDemoSimulationInput("haute-montagne", 1),
    );
    const rankedFinisherIds = simulation.results
      .filter((result) => result.status === "finished" && result.rank !== null)
      .sort((first, second) => first.rank! - second.rank!)
      .map((result) => result.riderId);
    const officialWinnerId = rankedFinisherIds[0];
    const entryLeaderIds = rankedFinisherIds.slice(1, 10);
    const entrySnapshot = simulation.timeline.at(-2)!;
    entrySnapshot.groups = [
      {
        id: "final-group-of-nine",
        label: "Groupe de 9",
        type: "breakaway",
        riderIds: entryLeaderIds,
        gapToLeaderSeconds: 0,
        averageEnergy: 54,
      },
      {
        id: "winner-chasing",
        label: "Chasse",
        type: "chase",
        riderIds: [officialWinnerId],
        gapToLeaderSeconds: 8,
        averageEnergy: 58,
      },
    ];

    const scenario = getFinalBattleScenario(simulation);

    expect(scenario.entryLeaderIds).toEqual(entryLeaderIds);
    expect(scenario.entryGroups).toEqual([
      {
        id: "final-group-of-nine",
        label: "Groupe de 9",
        gapToLeaderSeconds: 0,
        riderIds: entryLeaderIds,
      },
      {
        id: "winner-chasing",
        label: "Chasse",
        gapToLeaderSeconds: 8,
        riderIds: [officialWinnerId],
      },
    ]);
    expect(scenario.contenderIds).toContain(officialWinnerId);
    expect(scenario.decisiveContenderIds).toContain(officialWinnerId);
    expect(scenario.lateJoiners).toContainEqual({
      riderId: officialWinnerId,
      fromGroupLabel: "Chasse",
      gapToLeaderSeconds: 8,
    });
  });

  it("montre aussi un poursuivant du top 5 sans lui attribuer un retour en tête", () => {
    const simulation = simulateRaceStage(createDemoSimulationInput("haute-montagne", 1));
    const ranked = simulation.results.filter(row => row.status === "finished").sort((a, b) => a.rank! - b.rank!);
    const fifth = ranked[4];
    fifth.gapToWinnerSeconds = 39;
    const leaders = ranked.slice(0, 16).filter(row => row !== fifth).map(row => row.riderId);
    simulation.timeline.at(-2)!.groups = [
      { id: "front", type: "peloton", riderIds: leaders, label: "Peloton", gapToLeaderSeconds: 0, averageEnergy: 50 },
      { id: "rear", type: "dropped", riderIds: [fifth.riderId], label: "Attardés A1", gapToLeaderSeconds: 37, averageEnergy: 40 },
    ];
    const scenario = getFinalBattleScenario(simulation);
    expect(scenario.contenderIds).toEqual(ranked.slice(0, 15).map(row => row.riderId));
    expect(scenario.entryGroups[1]).toMatchObject({ riderIds: [fifth.riderId], gapToLeaderSeconds: 37 });
    expect(scenario.entryLeaderIds).not.toContain(fifth.riderId);
    expect(scenario.lateJoiners.map(row => row.riderId)).not.toContain(fifth.riderId);
  });

  it("conserve l'écart réel d'un vainqueur revenu d'un groupe retardé", () => {
    const simulation = simulateRaceStage(
      createDemoSimulationInput("haute-montagne", 1),
    );
    const rankedFinisherIds = simulation.results
      .filter((result) => result.status === "finished" && result.rank !== null)
      .sort((first, second) => first.rank! - second.rank!)
      .map((result) => result.riderId);
    const officialWinnerId = rankedFinisherIds[0];
    const entrySnapshot = simulation.timeline.at(-2)!;
    entrySnapshot.groups = [
      {
        id: "leading-group",
        label: "Groupe de tête",
        type: "peloton",
        riderIds: rankedFinisherIds.slice(1, 15),
        gapToLeaderSeconds: 0,
        averageEnergy: 60,
      },
      {
        id: "late-winner-group",
        label: "Groupe retardé",
        type: "dropped",
        riderIds: [officialWinnerId],
        gapToLeaderSeconds: 19,
        averageEnergy: 52,
      },
    ];

    const scenario = getFinalBattleScenario(simulation);

    expect(scenario.lateJoiners).toContainEqual({
      riderId: officialWinnerId,
      fromGroupLabel: "Groupe retardé",
      gapToLeaderSeconds: 19,
    });
  });

  it("suit le sixième revenu dans le temps du cinquième sans dévoiler tout le grupetto", () => {
    const simulation = simulateRaceStage(createDemoSimulationInput("haute-montagne", 1));
    const finishers = simulation.results.filter(row => row.status === "finished").sort((a, b) => a.rank! - b.rank!);
    finishers.forEach((row, i) => { row.gapToWinnerSeconds = [0, 0, 13, 33, 41, 41][i] ?? 91; });
    const front = finishers.slice(0, 5).map(row => row.riderId);
    const chase = finishers.slice(5, 7).map(row => row.riderId);
    simulation.timeline.at(-2)!.groups = [
      { id: "front", type: "peloton", riderIds: front, label: "Peloton", gapToLeaderSeconds: 0, averageEnergy: 50 },
      { id: "rear", type: "dropped", riderIds: chase, label: "Attardés A1", gapToLeaderSeconds: 37, averageEnergy: 40 },
    ];
    const scenario = getFinalBattleScenario(simulation);
    expect(scenario.contenderIds).toEqual([...front, chase[0]]);
    expect(scenario.entryGroups[1]).toMatchObject({ riderIds: [chase[0]], gapToLeaderSeconds: 37 });
    expect(scenario.lateJoiners).toEqual([]);
  });

  it("fait payer davantage d’énergie à une petite échappée", () => {
    const input = createDemoSimulationInput("collines-ardennes", 7);
    const attacker = input.riders.find((rider) => rider.role === "free_agent")!;
    // Compare effort from equal starting freshness, with one explicitly sent
    // attacker and a resting peloton, rather than relying on a random lineup.
    const result = simulateRaceStage({
      ...input,
      riders: input.riders.map((rider) => ({ ...rider, form: 90 })),
      teamStrategies: [...new Set(input.riders.map((rider) => rider.teamId))].map((teamId) => ({
        ...DEFAULT_RACE_TEAM_STRATEGY,
        teamId,
        breakawayPolicy: "avoid",
        chasePolicy: "never",
        breakawayRiderId: teamId === attacker.teamId ? attacker.id : null,
      })),
    });
    const comparableSnapshot = result.timeline
      .slice(Math.floor(result.timeline.length * 0.3))
      .find(
        (snapshot) =>
          snapshot.groups.some((group) => group.type === "breakaway") &&
          snapshot.groups.some((group) => group.type === "peloton"),
      );

    expect(comparableSnapshot).toBeDefined();
    const breakaway = comparableSnapshot!.groups.find(
      (group) => group.type === "breakaway",
    )!;
    const peloton = comparableSnapshot!.groups.find(
      (group) => group.type === "peloton",
    )!;
    expect(breakaway.averageEnergy).toBeLessThan(peloton.averageEnergy);
  });

  it("preserve most of the peloton on early climbs while dropping clear non-climbers", () => {
    const baseInput = createDemoSimulationInput("haute-montagne", 41);
    const strongRiders = Array.from({ length: 16 }, (_, index) => ({
      ...createSelectionTestRider(`early-strong-${index}`, {
        hills: 68,
        mountain: 68,
        endurance: 67,
        resistance: 67,
      }),
      form: 78,
    }));
    const weakRiders = Array.from({ length: 4 }, (_, index) => ({
      ...createSelectionTestRider(`early-weak-${index}`, {
        hills: 25,
        mountain: 25,
        endurance: 42,
        resistance: 40,
      }),
      form: 62,
    }));
    const segments: RaceStageSegment[] = [
      {
        segmentNumber: 1,
        distanceKm: 12,
        terrain: "climb",
        averageGradientPct: 8,
        surface: "asphalt",
        prime: null,
      },
      {
        segmentNumber: 2,
        distanceKm: 12,
        terrain: "climb",
        averageGradientPct: 8,
        surface: "asphalt",
        prime: null,
      },
      ...Array.from({ length: 4 }, (_, index) => ({
        segmentNumber: index + 3,
        distanceKm: 20,
        terrain: "flat" as const,
        averageGradientPct: 0,
        surface: "asphalt" as const,
        prime: null,
      })),
    ];
    const result = simulateRaceStage({
      ...baseInput,
      id: "early-peloton-cohesion-test",
      profileType: "mountain",
      segments,
      riders: [...strongRiders, ...weakRiders],
    });
    const earlySnapshot = result.timeline[1];
    const pelotonIds =
      earlySnapshot.groups.find((group) => group.type === "peloton")
        ?.riderIds ?? [];
    const droppedIds = new Set(
      earlySnapshot.groups
        .filter((group) => group.type === "dropped")
        .flatMap((group) => group.riderIds),
    );

    expect(pelotonIds.length).toBeGreaterThanOrEqual(15);
    expect(weakRiders.some((rider) => droppedIds.has(rider.id))).toBe(true);
  });

  it("place les attaques tardives à environ 40 km sur le plat", () => {
    const riders = Array.from({ length: 24 }, (_, index) => ({
      ...createSelectionTestRider("long-stage-" + index, {
        flat: 64 + (index % 5),
        acceleration: 66 + (index % 4),
        endurance: 72 + (index % 6),
        resistance: 68 + (index % 5),
        breakaway: 70 + (index % 7),
      }),
      role: "free_agent" as const,
      form: 76,
    }));
    const segments: RaceStageSegment[] = Array.from(
      { length: 10 },
      (_, index) => ({
        segmentNumber: index + 1,
        distanceKm: 22,
        terrain: "flat" as const,
        averageGradientPct: 0,
        surface: "asphalt" as const,
        prime: null,
      }),
    );
    const plan = selectStageAttackPlan(riders, segments, () => 0.5);
    const remainingDistanceKm = 220 - plan.delayedAttackAtKm;

    expect(plan.delayedAttackIds.size).toBeGreaterThan(0);
    expect(plan.delayedAttackRequiresGroupedPeloton).toBe(true);
    expect(remainingDistanceKm).toBeGreaterThanOrEqual(36);
    expect(remainingDistanceKm).toBeLessThanOrEqual(44);
  });

  it("place les attaques tardives entre 10 et 20 km en vallons ou montagne", () => {
    const riders = Array.from({ length: 24 }, (_, index) => ({
      ...createSelectionTestRider("hilly-late-" + index, {
        mountain: 62 + (index % 5),
        hills: 68 + (index % 6),
        acceleration: 67 + (index % 5),
        endurance: 72 + (index % 5),
        breakaway: 70 + (index % 7),
      }),
      role: "free_agent" as const,
      form: 77,
    }));
    const segments: RaceStageSegment[] = Array.from(
      { length: 10 },
      (_, index) => ({
        segmentNumber: index + 1,
        distanceKm: 16,
        terrain: index % 3 === 0 ? ("climb" as const) : ("flat" as const),
        averageGradientPct: index % 3 === 0 ? 6 : 0,
        surface: "asphalt" as const,
        prime: null,
      }),
    );
    const plan = selectStageAttackPlan(riders, segments, () => 0.5);
    const remainingDistanceKm = 160 - plan.delayedAttackAtKm;

    expect(plan.delayedAttackIds.size).toBeGreaterThan(0);
    expect(plan.delayedAttackRequiresGroupedPeloton).toBe(false);
    expect(remainingDistanceKm).toBeGreaterThanOrEqual(10);
    expect(remainingDistanceKm).toBeLessThanOrEqual(20);
  });
  it("restores a limited amount of race energy on a descent", () => {
    const baseInput = createDemoSimulationInput("haute-montagne", 19);
    const riders = Array.from({ length: 12 }, (_, index) =>
      createSelectionTestRider(`descent-recovery-${index}`, {
        mountain: 65,
        downhill: 68,
        endurance: 65,
        resistance: 65,
        recovery: 66,
      }),
    );
    const segments: RaceStageSegment[] = [
      {
        segmentNumber: 1,
        distanceKm: 20,
        terrain: "climb",
        averageGradientPct: 6,
        surface: "asphalt",
        prime: null,
      },
      {
        segmentNumber: 2,
        distanceKm: 20,
        terrain: "descent",
        averageGradientPct: -6,
        surface: "asphalt",
        prime: null,
      },
    ];
    const result = simulateRaceStage({
      ...baseInput,
      id: "descent-energy-recovery-test",
      profileType: "mountain",
      segments,
      riders,
    });
    const riderId = riders[0].id;
    const energyAfterClimb = result.timeline[0].groups.find((group) =>
      group.riderIds.includes(riderId),
    )!.averageEnergy;
    const energyAfterDescent = result.timeline[1].groups.find((group) =>
      group.riderIds.includes(riderId),
    )!.averageEnergy;

    expect(energyAfterDescent).toBeGreaterThan(energyAfterClimb);
    expect(energyAfterDescent).toBeLessThanOrEqual(riders[0].form);
  });

  it("conserve l’énergie de chaque coureur sans faire ralentir le groupe par un équipier épuisé", () => {
    const baseInput = createDemoSimulationInput("sprint-littoral", 1);
    const riders = baseInput.riders.slice(0, 6).map((rider, index) => ({
      ...rider,
      id: `reserve-${index}`,
      teamId: `reserve-team-${index}`,
      teamName: `Reserve team ${index}`,
      role: "leader" as const,
      form: index === 0 ? 10 : 90,
      ratings: {
        ...rider.ratings,
        flat: index === 0 ? 40 : 70,
        endurance: index === 0 ? 45 : 70,
      },
    }));
    const segment = {
      ...baseInput.segments[0],
      terrain: "flat" as const,
      surface: "asphalt" as const,
      averageGradientPct: 0,
    };
    const tiredRiderSimulation = simulateRaceStage({
      ...baseInput,
      id: "individual-energy-test",
      segments: [segment],
      riders,
    });
    const freshRiderSimulation = simulateRaceStage({
      ...baseInput,
      id: "individual-energy-test",
      segments: [segment],
      riders: riders.map((rider, index) => ({
        ...rider,
        form: index === 0 ? 90 : rider.form,
      })),
    });
    const tiredRiderResult = tiredRiderSimulation.results.find(
      (result) => result.riderId === "reserve-0",
    )!;
    const freshRiderResult = freshRiderSimulation.results.find(
      (result) => result.riderId === "reserve-0",
    )!;
    const protectedTeammateResult = tiredRiderSimulation.results.find(
      (result) => result.riderId === "reserve-1",
    )!;

    expect(tiredRiderResult.energyAfter).toBeLessThan(
      protectedTeammateResult.energyAfter,
    );
    expect(tiredRiderResult.energyAfter).toBeLessThan(
      freshRiderResult.energyAfter,
    );
    expect(tiredRiderSimulation.results[0].elapsedTimeSeconds).toBe(
      freshRiderSimulation.results[0].elapsedTimeSeconds,
    );
  });

  it("préserve le poisson-pilote tant qu’un équipier peut assurer le travail collectif", () => {
    const teamId = "protected-leadout-team";
    const sprinter = {
      ...createSelectionTestRider("protected-leadout-sprinter", {
        flat: 82,
        sprint: 90,
        acceleration: 88,
        endurance: 72,
        resistance: 74,
      }),
      teamId,
      form: 92,
      role: "leader_sprinter" as const,
    };
    const leadout = {
      ...createSelectionTestRider("protected-leadout", {
        flat: 76,
        sprint: 78,
        acceleration: 82,
        endurance: 70,
        resistance: 72,
      }),
      teamId,
      form: 90,
      role: "leadout" as const,
    };
    const domestique = {
      ...createSelectionTestRider("protected-leadout-domestique", {
        flat: 72,
        sprint: 55,
        acceleration: 58,
        endurance: 72,
        resistance: 70,
      }),
      teamId,
      form: 90,
      role: "domestique" as const,
    };
    const rivals = Array.from({ length: 9 }, (_, index) => ({
      ...createSelectionTestRider(`protected-leadout-rival-${index}`, {
        flat: 68 + (index % 3),
        sprint: 70 + (index % 4),
        acceleration: 68 + (index % 3),
        endurance: 68,
        resistance: 68,
      }),
      teamId: `protected-leadout-rival-team-${Math.floor(index / 3)}`,
      role:
        index % 3 === 0
          ? ("sprinter" as const)
          : index % 3 === 1
            ? ("leadout" as const)
            : ("domestique" as const),
      form: 88,
    }));
    const segments: RaceStageSegment[] = Array.from(
      { length: 10 },
      (_, index) => ({
        segmentNumber: index + 1,
        distanceKm: 18,
        terrain: "flat" as const,
        averageGradientPct: 0,
        surface: "asphalt" as const,
        prime: null,
      }),
    );
    const simulation = simulateRaceStage({
      id: "protected-leadout-energy",
      name: "Poisson-pilote préservé",
      stageType: "road",
      profileType: "sprint",
      isStageRace: false,
      seed: 20260927,
      riders: [sprinter, leadout, domestique, ...rivals],
      segments,
    });
    const resultByRiderId = new Map(
      simulation.results.map((result) => [result.riderId, result]),
    );

    expect(resultByRiderId.get(leadout.id)!.energyAfter).toBeGreaterThan(
      resultByRiderId.get(domestique.id)!.energyAfter + 8,
    );
  });

  it("fait prendre une roue adverse au sprinteur dont le poisson-pilote est épuisé", () => {
    const teamASprinter = {
      ...createSelectionTestRider("wheel-borrower", {
        flat: 84,
        sprint: 92,
        acceleration: 90,
        endurance: 72,
        resistance: 74,
      }),
      teamId: "wheel-borrower-team",
      form: 92,
      role: "leader_sprinter" as const,
    };
    const exhaustedLeadout = {
      ...createSelectionTestRider("exhausted-leadout", {
        flat: 72,
        sprint: 76,
        acceleration: 78,
        endurance: 62,
        resistance: 64,
      }),
      teamId: teamASprinter.teamId,
      form: 35,
      role: "leadout" as const,
    };
    const rivalSprinter = {
      ...createSelectionTestRider("rival-train-sprinter", {
        flat: 80,
        sprint: 84,
        acceleration: 84,
        endurance: 70,
        resistance: 72,
      }),
      teamId: "rival-train-team",
      form: 90,
      role: "leader_sprinter" as const,
    };
    const rivalLeadout = {
      ...createSelectionTestRider("rival-train-leadout", {
        flat: 78,
        sprint: 80,
        acceleration: 82,
        endurance: 72,
        resistance: 72,
      }),
      teamId: rivalSprinter.teamId,
      form: 90,
      role: "leadout" as const,
    };
    const segments: RaceStageSegment[] = Array.from(
      { length: 3 },
      (_, index) => ({
        segmentNumber: index + 1,
        distanceKm: 20,
        terrain: "flat" as const,
        averageGradientPct: 0,
        surface: "asphalt" as const,
        prime: null,
      }),
    );
    const simulation = simulateRaceStage({
      id: "exhausted-leadout-borrowed-wheel",
      name: "Roue adverse",
      stageType: "road",
      profileType: "sprint",
      isStageRace: false,
      seed: 27,
      riders: [
        teamASprinter,
        exhaustedLeadout,
        rivalSprinter,
        rivalLeadout,
      ],
      segments,
      teamStrategies: [teamASprinter.teamId, rivalSprinter.teamId].map(
        (teamId) => ({
          teamId,
          objective: "sprint" as const,
          collectivePosture: "balanced" as const,
          breakawayPolicy: "avoid" as const,
          chasePolicy: "dangerous_breakaway" as const,
          lieutenantRiderId: null,
          dangerPacerRiderId: null,
          protectorRiderId: null,
          breakawayRiderId: null,
          attackOrders: [],
        }),
      ),
    });
    const exhaustedResult = simulation.results.find(
      (result) => result.riderId === exhaustedLeadout.id,
    )!;

    expect(exhaustedResult.energyAfter).toBeLessThan(18);
    expect(simulation.timeline.at(-1)?.commentary.join(" ")).toContain(
      `${teamASprinter.name} n’a pas de train encore opérationnel et choisit la roue de ${rivalSprinter.name}`,
    );
  });

  it("protège aussi le leader / sprinteur pendant l’étape", () => {
    const baseInput = createDemoSimulationInput("sprint-littoral", 13);
    const leaderRatings = {
      flat: 64,
      hills: 58,
      mountain: 62,
      endurance: 66,
      resistance: 66,
    };
    const protectedLeader = {
      ...createSelectionTestRider("protected-leader", leaderRatings),
      teamId: "protected-team",
      role: "leader_sprinter" as const,
    };
    const isolatedLeader = {
      ...createSelectionTestRider("isolated-leader", leaderRatings),
      teamId: "isolated-team",
      role: "sprinter" as const,
    };
    const helpers = Array.from({ length: 2 }, (_, index) => ({
      ...createSelectionTestRider(`helper-${index}`, leaderRatings),
      teamId: "protected-team",
      role: "domestique" as const,
    }));
    const fillers = Array.from({ length: 2 }, (_, index) => ({
      ...createSelectionTestRider(`filler-${index}`, leaderRatings),
      teamId: `filler-team-${index}`,
    }));
    const segments: RaceStageSegment[] = [
      {
        segmentNumber: 1,
        distanceKm: 18,
        terrain: "climb",
        averageGradientPct: 3.5,
        surface: "asphalt",
        prime: null,
      },
      {
        segmentNumber: 2,
        distanceKm: 12,
        terrain: "flat",
        averageGradientPct: 0,
        surface: "asphalt",
        prime: null,
      },
    ];
    const result = simulateRaceStage({
      ...baseInput,
      id: "leader-protection-test",
      profileType: "hilly",
      segments,
      riders: [protectedLeader, isolatedLeader, ...helpers, ...fillers],
    });
    const resultByRiderId = new Map(
      result.results.map((row) => [row.riderId, row]),
    );

    expect(
      resultByRiderId.get(protectedLeader.id)!.energyAfter,
    ).toBeGreaterThan(resultByRiderId.get(isolatedLeader.id)!.energyAfter);
    expect(
      Math.min(
        ...helpers.map((helper) => resultByRiderId.get(helper.id)!.energyAfter),
      ),
    ).toBeLessThan(resultByRiderId.get(protectedLeader.id)!.energyAfter);
  });

  it("préserve un coureur protégé pendant que ses équipiers imposent le rythme", () => {
    const baseInput = createDemoSimulationInput("collines-ardennes", 37);
    const protectedTeamId = "protected-card-team";
    const protectedCard = {
      ...createSelectionTestRider("protected-card", {
        hills: 72,
        mountain: 69,
        endurance: 72,
        resistance: 72,
      }),
      teamId: protectedTeamId,
      role: "protected_rider" as const,
    };
    const leader = {
      ...createSelectionTestRider("protected-card-leader", {
        hills: 73,
        mountain: 70,
        endurance: 73,
        resistance: 73,
      }),
      teamId: protectedTeamId,
      role: "leader" as const,
    };
    const helpers = Array.from({ length: 4 }, (_, index) => ({
      ...createSelectionTestRider(`protected-card-helper-${index}`, {
        hills: 71,
        mountain: 68,
        endurance: 72,
        resistance: 72,
      }),
      teamId: protectedTeamId,
      role: "domestique" as const,
    }));
    const rivals = Array.from({ length: 18 }, (_, index) => ({
      ...createSelectionTestRider(`protected-card-rival-${index}`, {
        hills: 68 + (index % 3),
        mountain: 67 + (index % 3),
        endurance: 70,
        resistance: 70,
      }),
      role: "leader" as const,
    }));
    const segments: RaceStageSegment[] = Array.from(
      { length: 8 },
      (_, index) => ({
        segmentNumber: index + 1,
        distanceKm: 18,
        terrain: index % 2 === 0 ? ("flat" as const) : ("climb" as const),
        averageGradientPct: index % 2 === 0 ? 0 : 6.5,
        surface: "asphalt" as const,
        prime: null,
      }),
    );
    const result = simulateRaceStage({
      ...baseInput,
      id: "protected-card-energy-test",
      profileType: "hilly",
      segments,
      riders: [leader, protectedCard, ...helpers, ...rivals],
      teamStrategies: [
        {
          teamId: protectedTeamId,
          objective: "general_classification",
          collectivePosture: "aggressive",
          breakawayPolicy: "avoid",
          chasePolicy: "protect_lead",
          lieutenantRiderId: helpers[0].id,
          dangerPacerRiderId: helpers[1].id,
          protectorRiderId: helpers[2].id,
          breakawayRiderId: null,
          attackOrders: [],
        },
      ],
    });
    const resultByRiderId = new Map(
      result.results.map((row) => [row.riderId, row]),
    );

    expect(
      result.resolvedRiders.find((rider) => rider.id === protectedCard.id),
    ).toMatchObject({ role: "protected_rider" });
    expect(resultByRiderId.get(protectedCard.id)!.energyAfter).toBeGreaterThan(
      Math.min(
        ...helpers.map((helper) => resultByRiderId.get(helper.id)!.energyAfter),
      ),
    );
  });

  it("réserve les missions tactiques aux équipiers non protégés", () => {
    const baseInput = createDemoSimulationInput("collines-ardennes", 38);
    const teamId = "protected-mission-team";
    const protectedCard = {
      ...createSelectionTestRider("protected-mission-card", {}),
      teamId,
      role: "protected_rider" as const,
    };
    const leader = {
      ...createSelectionTestRider("protected-mission-leader", {}),
      teamId,
      role: "leader" as const,
    };

    expect(() =>
      simulateRaceStage({
        ...baseInput,
        id: "protected-mission-validation-test",
        riders: [leader, protectedCard],
        teamStrategies: [
          {
            teamId,
            objective: "stage_win",
            collectivePosture: "balanced",
            breakawayPolicy: "avoid",
            chasePolicy: "dangerous_breakaway",
            lieutenantRiderId: protectedCard.id,
            dangerPacerRiderId: null,
            protectorRiderId: null,
            breakawayRiderId: null,
            attackOrders: [],
          },
        ],
      }),
    ).toThrow("missions tactiques doivent être confiées à des équipiers");
  });

  it("évite les triplés artificiels sans brider une supériorité individuelle exceptionnelle", () => {
    const getOpeningTeamStreak = (
      simulation: ReturnType<typeof simulateRaceStage>,
    ) => {
      const teamIdByRiderId = new Map(
        simulation.resolvedRiders.map((rider) => [rider.id, rider.teamId]),
      );
      const ranked = simulation.results
        .filter((result) => result.rank !== null)
        .sort((first, second) => first.rank! - second.rank!);
      const leadingTeamId = teamIdByRiderId.get(ranked[0]!.riderId);
      return ranked.findIndex(
        (result) => teamIdByRiderId.get(result.riderId) !== leadingTeamId,
      );
    };

    const balancedStreaks = Array.from({ length: 24 }, (_, index) =>
      getOpeningTeamStreak(
        simulateRaceStage(createCollectiveFinishInput(index + 1, false)),
      ),
    );
    const exceptionalStreaks = Array.from({ length: 24 }, (_, index) =>
      getOpeningTeamStreak(
        simulateRaceStage(createCollectiveFinishInput(index + 101, true)),
      ),
    );

    expect(Math.max(...balancedStreaks)).toBeLessThanOrEqual(2);
    expect(exceptionalStreaks.some((streak) => streak >= 3)).toBe(true);
  });

  it("fait attendre les protecteurs lorsqu’un leader est distancé", () => {
    const baseInput = createDemoSimulationInput("collines-ardennes", 1);
    const teamId = "leader-recovery-team";
    const leader = {
      ...createSelectionTestRider("leader-to-rescue", {
        flat: 75,
        mountain: 72,
        hills: 70,
        endurance: 68,
        resistance: 68,
      }),
      teamId,
      teamName: "Leader recovery team",
      form: 72,
      role: "leader_sprinter" as const,
    };
    const helpers = [
      {
        ...createSelectionTestRider("leader-protector", {
          flat: 82,
          mountain: 82,
          hills: 80,
          endurance: 84,
          resistance: 84,
        }),
        teamId,
        teamName: "Leader recovery team",
        form: 78,
        role: "domestique" as const,
        raceDuty: "protector" as const,
      },
      {
        ...createSelectionTestRider("leader-lieutenant", {
          flat: 80,
          mountain: 80,
          hills: 80,
          endurance: 82,
          resistance: 82,
        }),
        teamId,
        teamName: "Leader recovery team",
        form: 78,
        role: "domestique" as const,
        raceDuty: "lieutenant" as const,
      },
    ];
    const fillers = Array.from({ length: 8 }, (_, index) => ({
      ...createSelectionTestRider("leader-recovery-filler-" + index, {
        flat: 75,
        mountain: 75,
        hills: 75,
        endurance: 76,
        resistance: 76,
      }),
      form: 78,
      role: "leader" as const,
    }));
    const segments: RaceStageSegment[] = [
      {
        segmentNumber: 1,
        distanceKm: 10,
        terrain: "flat",
        averageGradientPct: 0,
        surface: "asphalt",
        prime: null,
      },
      {
        segmentNumber: 2,
        distanceKm: 10,
        terrain: "climb",
        averageGradientPct: 8,
        surface: "asphalt",
        prime: null,
      },
      ...Array.from({ length: 7 }, (_, index) => ({
        segmentNumber: index + 3,
        distanceKm: 18,
        terrain: "flat" as const,
        averageGradientPct: 0,
        surface: "asphalt" as const,
        prime: null,
      })),
    ];
    const simulate = (seed: number) =>
      simulateRaceStage({
        ...baseInput,
        id: "leader-recovery-" + seed,
        seed,
        profileType: "mountain",
        segments,
        riders: [leader, ...helpers, ...fillers],
        weather: {
          ...baseInput.weather!,
          condition: "clear",
          windSpeedKph: 5,
          windIntensity: "calm",
          rainIntensity: "none",
          isWet: false,
        },
        teamStrategies: [
          {
            teamId,
            objective: "general_classification",
            collectivePosture: "balanced",
            breakawayPolicy: "avoid",
            chasePolicy: "protect_lead",
            lieutenantRiderId: helpers[1].id,
            dangerPacerRiderId: null,
            protectorRiderId: helpers[0].id,
            breakawayRiderId: null,
            attackOrders: [],
          },
        ],
      });
    const simulations = Array.from({ length: 40 }, (_, index) =>
      simulate(index + 1),
    );
    const waitingSnapshot = simulations
      .flatMap((simulation) => simulation.timeline)
      .find((snapshot) =>
        snapshot.commentary.some((line) =>
          line.includes("organiser son retour dans le peloton"),
        ),
      );

    expect(waitingSnapshot).toBeDefined();
    expect(
      waitingSnapshot!.groups.some(
        (group) =>
          group.riderIds.includes(leader.id) &&
          helpers.every((helper) => group.riderIds.includes(helper.id)),
      ),
    ).toBe(true);

    const successfulRecovery = simulations.find((simulation) => {
      const waitingIndex = simulation.timeline.findIndex((snapshot) =>
        snapshot.commentary.some((line) =>
          line.includes("organiser son retour dans le peloton"),
        ),
      );
      if (waitingIndex < 0) return false;
      return simulation.timeline
        .slice(waitingIndex + 1)
        .some((snapshot) =>
          snapshot.groups.some(
            (group) =>
              group.type === "peloton" &&
              group.riderIds.includes(leader.id) &&
              helpers.every((helper) => group.riderIds.includes(helper.id)),
          ),
        );
    });
    expect(successfulRecovery).toBeDefined();
    expect(
      successfulRecovery!.timeline.some((snapshot) =>
        snapshot.commentary.some((line) =>
          line.includes("recollent au peloton grâce au travail des équipiers"),
        ),
      ),
    ).toBe(true);
  });

  it("priorise le leader du général devant un coureur protégé lors d’une recomposition", () => {
    const teamGcLeaderPriority = getLeaderRecoveryTargetPriority({
      role: "leader",
      isTeamGeneralClassificationLeader: true,
      generalClassificationProtected: true,
    });
    const protectedRiderPriority = getLeaderRecoveryTargetPriority({
      role: "protected_rider",
    });

    expect(teamGcLeaderPriority).toBeGreaterThan(protectedRiderPriority);
    expect(
      getLeaderRecoveryTargetPriority({
        role: "leader_sprinter",
        isOverallGeneralClassificationLeader: true,
      }),
    ).toBeGreaterThan(teamGcLeaderPriority);
  });

  it("répartit l’escorte entre deux coureurs protégés sans priver le leader", () => {
    expect(
      getLeaderRecoveryHelperLimit({
        targetPriority: 1,
        teammateTargetPriorities: [4],
        availableHelperCount: 4,
      }),
    ).toBe(1);
    expect(
      getLeaderRecoveryHelperLimit({
        targetPriority: 1,
        teammateTargetPriorities: [1],
        availableHelperCount: 4,
      }),
    ).toBe(1);
    expect(
      getLeaderRecoveryHelperLimit({
        targetPriority: 4,
        teammateTargetPriorities: [1],
        availableHelperCount: 3,
      }),
    ).toBe(3);
  });

  it("ne permet pas à une escorte de porter un sprinteur trop faible ou sans forme dans une longue montée", () => {
    const common = {
      fieldTerrainRating: 85.8,
      helperCount: 3,
      selectionDifficulty: 1.4,
      terrain: "climb" as const,
      surface: "asphalt" as const,
    };

    expect(
      canLeaderFollowRecoveryPace({
        ...common,
        leaderTerrainRating: 44.5,
        leaderEnergy: 53,
        leaderForm: 100,
      }),
    ).toBe(false);
    expect(
      canLeaderFollowRecoveryPace({
        ...common,
        leaderTerrainRating: 77.1,
        leaderEnergy: 56,
        leaderForm: 35,
      }),
    ).toBe(false);
    expect(
      canLeaderFollowRecoveryPace({
        ...common,
        leaderTerrainRating: 77.1,
        leaderEnergy: 56,
        leaderForm: 98,
      }),
    ).toBe(true);
  });

  it("laisse les équipiers auprès du leader quand le coureur protégé ne peut pas suivre en montagne", () => {
    const baseInput = createDemoSimulationInput("collines-ardennes", 1);
    const teamId = "mountain-rescue-priority-team";
    const leader = {
      ...createSelectionTestRider("mountain-priority-leader", {
        mountain: 82,
        hills: 62,
        endurance: 68,
        resistance: 68,
      }),
      teamId,
      teamName: "Mountain rescue priority",
      role: "leader" as const,
      form: 98,
    };
    const protectedSprinter = {
      ...createSelectionTestRider("mountain-priority-sprinter", {
        mountain: 44,
        hills: 46,
        sprint: 78,
        acceleration: 80,
        endurance: 57,
        resistance: 53,
      }),
      teamId,
      teamName: "Mountain rescue priority",
      role: "protected_rider" as const,
      form: 100,
    };
    // Keep this support-priority fixture below the elite curve: only the
    // protected sprinter should be detached when the rescue is evaluated.
    const helpers = Array.from({ length: 3 }, (_, index) => ({
      ...createSelectionTestRider(`mountain-priority-helper-${index}`, {
        mountain: 85 - index,
        hills: 83 - index,
        endurance: 78,
        resistance: 76,
      }),
      teamId,
      teamName: "Mountain rescue priority",
      role: "domestique" as const,
      form: 92,
    }));
    const rivals = Array.from({ length: 12 }, (_, index) => ({
      ...createSelectionTestRider(`mountain-priority-rival-${index}`, {
        mountain: 84 - (index % 3),
        hills: 76,
        endurance: 74,
        resistance: 72,
      }),
      teamId: `mountain-priority-rival-team-${index}`,
      teamName: `Mountain priority rival ${index}`,
      role: "leader" as const,
      form: 94,
    }));
    const riders = [leader, protectedSprinter, ...helpers, ...rivals];
    const simulation = simulateRaceStage({
      ...baseInput,
      id: "mountain-protected-sprinter-regression",
      seed: 91,
      stageType: "road",
      profileType: "mountain",
      isStageRace: true,
      stageNumber: 3,
      stageCount: 5,
      segments: [
        { segmentNumber: 1, distanceKm: 12, terrain: "flat", averageGradientPct: 0, surface: "asphalt", prime: null },
        { segmentNumber: 2, distanceKm: 20, terrain: "climb", averageGradientPct: 7.5, surface: "asphalt", prime: null },
        { segmentNumber: 3, distanceKm: 15, terrain: "climb", averageGradientPct: 6.5, surface: "asphalt", prime: null },
      ],
      riders,
      generalClassification: [
        { riderId: leader.id, elapsedTimeSeconds: 10_000 },
      ],
      teamStrategies: [],
    });
    const refusal = simulation.timeline.find((snapshot) =>
      snapshot.commentary.some((line) =>
        line.includes("n’a pas les jambes pour soutenir un retour"),
      ),
    );

    expect(refusal).toBeDefined();
    const protectedGroup = refusal!.groups.find((group) =>
      group.riderIds.includes(protectedSprinter.id),
    );
    const leaderGroup = refusal!.groups.find((group) =>
      group.riderIds.includes(leader.id),
    );
    const helperIds = new Set(helpers.map((helper) => helper.id));
    expect(
      protectedGroup?.riderIds.filter((riderId) => helperIds.has(riderId)),
    ).toHaveLength(1);
    expect(
      leaderGroup?.riderIds.filter((riderId) => helperIds.has(riderId)),
    ).toHaveLength(2);
  });

  it("laisse les équipiers forts dans le peloton quand un domestique bien classé lâche sur les pavés", () => {
    const baseInput = createDemoSimulationInput("collines-ardennes", 1);
    const teamId = "bohemia-regression-team";
    const team = Array.from({ length: 6 }, (_, index) => ({
      ...createSelectionTestRider(`bohemia-rider-${index}`, {
        cobbles: index === 1 ? 25 : 90,
        flat: index === 1 ? 45 : 82,
        endurance: 82,
        resistance: 82,
      }),
      teamId,
      teamName: "Bohemia regression team",
      role: (index === 0 ? "leader" : "domestique") as "leader" | "domestique",
      form: 95,
    }));
    const rivals = Array.from({ length: 10 }, (_, index) => ({
      ...createSelectionTestRider(`bohemia-rival-${index}`, {
        cobbles: 78,
        flat: 78,
        endurance: 78,
        resistance: 78,
      }),
      teamId: `bohemia-rival-team-${index}`,
      teamName: `Bohemia rival ${index}`,
      role: "leader" as const,
      form: 95,
    }));
    const riders = [...team, ...rivals];
    const segments: RaceStageSegment[] = [
      { segmentNumber: 1, distanceKm: 25, terrain: "flat", averageGradientPct: 0, surface: "asphalt", prime: null },
      { segmentNumber: 2, distanceKm: 20, terrain: "flat", averageGradientPct: 0, surface: "cobbles", prime: null },
      { segmentNumber: 3, distanceKm: 25, terrain: "flat", averageGradientPct: 0, surface: "asphalt", prime: null },
    ];
    const simulation = simulateRaceStage({
      ...baseInput,
      id: "bohemia-protected-domestique-regression",
      seed: 7,
      stageType: "road",
      profileType: "cobbles",
      isStageRace: true,
      stageNumber: 4,
      stageCount: 4,
      segments,
      riders,
      generalClassification: riders.map((rider, index) => ({
        riderId: rider.id,
        elapsedTimeSeconds: 10_000 + index,
      })),
      teamStrategies: [],
    });
    const secondSegment = simulation.timeline.find((snapshot) => snapshot.segmentNumber === 2)!;
    const peloton = secondSegment.groups.find((group) => group.type === "peloton")!;

    expect(peloton.riderIds).not.toContain(team[1].id);
    expect(team.filter((rider, index) => index !== 1 && peloton.riderIds.includes(rider.id))).toHaveLength(5);
  });

  it("favorise le retour collectif sans le rendre certain", () => {
    const favorableChance = getLeaderRecoverySuccessChance({
      helperCount: 2,
      helperStrength: 72,
      leaderEnergy: 55,
      gapSeconds: 24,
      raceProgress: 0.55,
      wasDropped: false,
    });
    const difficultChance = getLeaderRecoverySuccessChance({
      helperCount: 1,
      helperStrength: 50,
      leaderEnergy: 12,
      gapSeconds: 120,
      raceProgress: 0.96,
      wasDropped: true,
    });

    expect(favorableChance).toBeGreaterThan(0.8);
    expect(favorableChance).toBeLessThan(1);
    expect(difficultChance).toBe(0.58);
    expect(favorableChance).toBeGreaterThan(difficultChance);
  });

  it("ne lâche pas un coureur épuisé sur une portion plate", () => {
    const baseInput = createDemoSimulationInput("sprint-littoral", 1);
    const riders = baseInput.riders.slice(0, 8).map((rider, index) => ({
      ...rider,
      id: `pace-${index}`,
      teamId: `pace-team-${index}`,
      teamName: `Pace team ${index}`,
      role: "leader" as const,
      form: index === 0 ? 10 : 90,
      ratings: {
        ...rider.ratings,
        flat: index === 0 ? 42 : 72,
        endurance: index === 0 ? 45 : 72,
        resistance: index === 0 ? 45 : 72,
      },
    }));
    const flatSegments = baseInput.segments.slice(0, 3).map((segment) => ({
      ...segment,
      terrain: "flat" as const,
      surface: "asphalt" as const,
      averageGradientPct: 0,
    }));
    const result = simulateRaceStage({
      ...baseInput,
      id: "individual-drop-test",
      segments: flatSegments,
      riders,
    });
    const finalSnapshot = result.timeline.at(-1)!;
    const tiredRiderGroup = finalSnapshot.groups.find((group) =>
      group.riderIds.includes("pace-0"),
    );
    const freshRiderGroup = finalSnapshot.groups.find((group) =>
      group.riderIds.includes("pace-1"),
    );

    expect(tiredRiderGroup?.type).toBe("peloton");
    expect(freshRiderGroup?.type).toBe("peloton");
  });

  it("conserve le peloton sur une étape vallonnée jusqu’au final sélectif", () => {
    const input = createDemoSimulationInput("collines-ardennes", 32);
    const result = simulateRaceStage(input);
    const firstSnapshotWithoutPeloton = result.timeline.findIndex(
      (snapshot, index) =>
        index < result.timeline.length - 1 &&
        !snapshot.groups.some((group) => group.type === "peloton") &&
        snapshot.groups.some((group) => group.type === "breakaway"),
    );
    const finishers = result.results.filter(
      (resultRow) => resultRow.status === "finished",
    );
    const winnerTime = finishers[0].elapsedTimeSeconds;
    const maximumGap = Math.max(
      ...finishers.map((resultRow) => resultRow.gapToWinnerSeconds),
    );
    const maximumTimelineGap = Math.max(
      ...result.timeline.flatMap((snapshot) =>
        snapshot.groups.map((group) => group.gapToLeaderSeconds),
      ),
    );

    expect(
      firstSnapshotWithoutPeloton === -1 ||
        firstSnapshotWithoutPeloton >= Math.floor(result.timeline.length * 0.7),
    ).toBe(true);
    expect(winnerTime).toBeGreaterThan(0);
    expect(maximumGap).toBeLessThan(winnerTime);
    expect(maximumTimelineGap).toBeLessThan(3_600);
  });

  it("réduit l'avantage de l'aspiration lorsque la pente devient forte", () => {
    const baseInput = createDemoSimulationInput("sprint-littoral", 1);
    const getAverageEnergyAfter = (
      terrain: "flat" | "climb",
      riderCount: number,
    ) => {
      const riders = Array.from({ length: riderCount }, (_, index) =>
        createSelectionTestRider(`${terrain}-${riderCount}-${index}`, {}),
      );
      const result = simulateRaceStage({
        ...baseInput,
        profileType: terrain === "climb" ? "mountain" : "flat",
        segments: [
          {
            segmentNumber: 1,
            distanceKm: 30,
            terrain,
            averageGradientPct: terrain === "climb" ? 8 : 0,
            surface: "asphalt",
            prime: null,
          },
        ],
        riders,
      });

      return (
        result.results.reduce(
          (total, resultRow) => total + resultRow.energyAfter,
          0,
        ) / result.results.length
      );
    };
    const flatDraftingBenefit =
      getAverageEnergyAfter("flat", 12) - getAverageEnergyAfter("flat", 2);
    const uphillDraftingBenefit =
      getAverageEnergyAfter("climb", 12) - getAverageEnergyAfter("climb", 2);

    expect(flatDraftingBenefit).toBeGreaterThan(uphillDraftingBenefit);
  });

  it("attribue les points des GPM et sprints intermédiaires", () => {
    const result = simulateRaceStage(
      createDemoSimulationInput("haute-montagne", 2),
    );

    expect(result.primes.some((prime) => prime.prime.type === "mountain")).toBe(
      true,
    );
    expect(
      Object.values(result.mountainPoints).some((points) => points > 0),
    ).toBe(true);
    expect(
      Object.values(result.sprintPoints).some((points) => points > 0),
    ).toBe(true);
  });

  it("favorise un spécialiste du chrono sur un contre-la-montre", () => {
    const input = createDemoSimulationInput("chrono-algarve", 9);
    const result = simulateRaceStage(input);
    const winner = result.resolvedRiders.find(
      (rider) => rider.id === result.results[0].riderId,
    )!;

    expect(winner.ratings.timeTrial).toBeGreaterThanOrEqual(78);
    expect(result.timeline.at(-1)?.groups[0].riderIds).toContain(winner.id);
  });

  it("attribue le même temps aux coureurs d'un sprint massif restés dans le peloton", () => {
    const result = simulateRaceStage(
      createDemoSimulationInput("sprint-littoral", 12),
    );
    const finalPelotonIds = new Set(
      result.timeline.at(-1)?.groups.find((group) => group.type === "peloton")
        ?.riderIds ?? [],
    );
    const pelotonResults = result.results.filter((resultRow) =>
      finalPelotonIds.has(resultRow.riderId),
    );

    expect(pelotonResults.length).toBeGreaterThan(1);
    expect(
      new Set(pelotonResults.map((resultRow) => resultRow.elapsedTimeSeconds))
        .size,
    ).toBe(1);
  });

  it("conserve un temps commun dans le sprint réduit de la première étape de la Ruta", () => {
    const baseInput = createDemoSimulationInput("collines-ardennes", 41);
    const riders = Array.from({ length: 40 }, (_, index) => ({
      ...createSelectionTestRider(
        index === 0 ? "puncheur-sprinteur" : `puncheur-${index}`,
        {
          flat: 76,
          mountain: 80,
          hills: 88,
          downhill: 82,
          sprint: index === 0 ? 94 : 58,
          acceleration: index === 0 ? 84 : 68,
          endurance: 86,
          resistance: 86,
          recovery: 82,
          breakaway: 35,
        },
      ),
      teamId: `ruta-team-${index}`,
      teamName: `Ruta team ${index}`,
      role: "leader" as const,
      form: 80,
    }));
    const result = simulateRaceStage({
      ...baseInput,
      id: "ruta-de-las-sierras-stage-1-flat-run-in",
      seed: 41,
      profileType: "hilly",
      segments: createShortPunchyRutaSegments(),
      riders,
    });
    const entrySnapshot = result.timeline.at(-2)!;
    const leadingGap = Math.min(
      ...entrySnapshot.groups.map((group) => group.gapToLeaderSeconds),
    );
    const compactLeadingGroupIds = entrySnapshot.groups
      .filter(
        (group) =>
          group.type === "peloton" && group.gapToLeaderSeconds === leadingGap,
      )
      .flatMap((group) => group.riderIds);
    const resultByRiderId = new Map(
      result.results.map((resultRow) => [resultRow.riderId, resultRow]),
    );
    const compactGroupResults = compactLeadingGroupIds.map((riderId) =>
      resultByRiderId.get(riderId)!,
    );

    expect(compactLeadingGroupIds.length).toBeGreaterThanOrEqual(30);
    expect(
      new Set(
        compactGroupResults.map((resultRow) => resultRow.elapsedTimeSeconds),
      ).size,
    ).toBe(1);
    expect(
      Math.max(
        ...compactGroupResults.map((resultRow) => resultRow.gapToWinnerSeconds),
      ),
    ).toBeLessThanOrEqual(15);
    expect(result.results[0].riderId).toBe("puncheur-sprinteur");
  });

  it("conserve le temps commun d'un groupe sur une étape classée montagne", () => {
    const mountainInput = createDemoSimulationInput("haute-montagne", 1);
    const result = simulateRaceStage({
      ...mountainInput,
      segments: mountainInput.segments.map((segment) => ({
        ...segment,
        terrain: "flat" as const,
        averageGradientPct: 0,
        prime: null,
      })),
    });
    const resultByRiderId = new Map(
      result.results.map((resultRow) => [resultRow.riderId, resultRow]),
    );
    const groupedArrivals = (result.timeline.at(-1)?.groups ?? [])
      .map((group) =>
        group.riderIds.flatMap((riderId) => {
          const resultRow = resultByRiderId.get(riderId);
          return resultRow?.status === "finished" ? [resultRow] : [];
        }),
      )
      .filter((group) => group.length > 1);

    expect(groupedArrivals.length).toBeGreaterThan(0);
    expect(
      groupedArrivals.every(
        (group) =>
          new Set(group.map((resultRow) => resultRow.elapsedTimeSeconds))
            .size === 1,
      ),
    ).toBe(true);
  });

  it("donne la priorité aux grimpeurs sur une longue ascension finale", () => {
    const baseInput = createDemoSimulationInput("haute-montagne", 1);
    const longSummitSegments = baseInput.segments.map((segment, index) =>
      index >= baseInput.segments.length - 3
        ? {
            ...segment,
            terrain: "climb" as const,
            averageGradientPct: 8,
            surface: "asphalt" as const,
          }
        : segment,
    );
    const climbers = Array.from({ length: 3 }, (_, index) =>
      createSelectionTestRider(`grimpeur-${index}`, {
        mountain: 80,
        hills: 65,
        acceleration: 55,
        endurance: 58,
        resistance: 58,
        breakaway: 45,
      }),
    );
    const secondarySpecialists = Array.from({ length: 6 }, (_, index) =>
      createSelectionTestRider(`secondaire-${index}`, {
        mountain: 50,
        hills: 55,
        acceleration: 90,
        endurance: 90,
        resistance: 90,
        breakaway: 85,
      }),
    );

    const simulations = Array.from({ length: 30 }, (_, index) =>
      simulateRaceStage({
        ...baseInput,
        seed: index + 1,
        segments: longSummitSegments,
        riders: [...climbers, ...secondarySpecialists],
      }),
    );

    const secondaryRidersAheadOfAFinishingClimber = simulations.flatMap(
      (simulation) => {
        const bestFinishingClimberRank = Math.min(
          ...simulation.results
            .filter(
              (resultRow) =>
                resultRow.status === "finished" &&
                resultRow.riderId.startsWith("grimpeur-"),
            )
            .map((resultRow) => resultRow.rank ?? Number.POSITIVE_INFINITY),
        );

        return simulation.results.filter(
          (resultRow) =>
            resultRow.status === "finished" &&
            resultRow.riderId.startsWith("secondaire-") &&
            (resultRow.rank ?? Number.POSITIVE_INFINITY) <
              bestFinishingClimberRank,
        );
      },
    ).length;
    const completeClimberFinishes = simulations.filter(
      (simulation) =>
        simulation.results.filter(
          (resultRow) =>
            resultRow.status === "finished" &&
            resultRow.riderId.startsWith("grimpeur-"),
        ).length === climbers.length,
    );

    expect(secondaryRidersAheadOfAFinishingClimber).toBe(0);
    expect(
      completeClimberFinishes.every((simulation) =>
        simulation.results
          .filter((resultRow) => resultRow.status === "finished")
          .slice(0, climbers.length)
          .every((resultRow) => resultRow.riderId.startsWith("grimpeur-")),
      ),
    ).toBe(true);
  });

  it.each([
    { seed: 9, winner: "climber", soloAttack: false },
    { seed: 147, winner: "attacker", soloAttack: true },
  ])("checks whether a weaker climber can sustain a late attack at the summit ($seed)", ({
    seed, winner, soloAttack,
  }) => {
    const input = createDemoSimulationInput("haute-montagne", 1);
    const segments = input.segments.map((segment, index, all): RaceStageSegment => {
      const isClimb = index >= all.length - 4;
      return {
        ...segment,
        terrain: isClimb ? "climb" : "flat",
        averageGradientPct: isClimb ? 8 : 0,
        surface: "asphalt",
        prime: index === all.length - 1
          ? { type: "mountain", category: "HC", pointsScale: [20, 15, 12, 10, 8, 6, 4, 2] }
          : null,
      };
    });
    const rider = (id: string, mountain: number, acceleration: number): RiderSimulationInput => ({
      ...input.riders[0],
      id,
      name: id,
      teamId: "team-" + id,
      teamName: id,
      age: 25,
      form: 78,
      role: "leader",
      specialAbilities: [],
      ratings: {
        flat: 62, mountain, hills: 70, cobbles: 60, downhill: 64, sprint: 60,
        acceleration, timeTrial: 66, prologue: 65, endurance: 72, resistance: 74,
        recovery: 68, breakaway: 56,
      },
    });
    const simulation = simulateRaceStage({
      ...input,
      seed,
      segments,
      riders: [
        rider("attacker", 71, 90),
        rider("climber", 80, 65),
        rider("rival1", 69, 64),
        rider("rival2", 68, 65),
        rider("rival3", 65, 64),
      ],
    });

    expect(simulation.timeline.some(snapshot => snapshot.commentary.some(text =>
      text.startsWith("attacker, favori"),
    ))).toBe(true);
    expect(simulation.primes.at(-1)?.classification[0]?.riderId).toBe(winner);
    expect(simulation.results[0]?.riderId).toBe(winner);
    expect(simulation.timeline.at(-1)?.commentary.some(text =>
      text.startsWith("attacker prolonge"),
    )).toBe(soloAttack);
    if (soloAttack) {
      expect(simulation.results[1]?.gapToWinnerSeconds).toBeGreaterThan(0);
    }
  });

  it("laisse certaines échappées aller au bout sans rendre ce résultat systématique", () => {
    const outcomes = Array.from({ length: 100 }, (_, index) =>
      simulateRaceStage(
        createDemoSimulationInput("collines-ardennes", index + 1),
      ),
    ).map(
      (result) =>
        result.timeline
          .at(-1)
          ?.commentary.some((message) => message.includes("ligne avec")) ??
        false,
    );

    expect(outcomes).toContain(true);
    expect(outcomes).toContain(false);
  });

  it("ouvre réellement les étapes vallonnées de transition aux baroudeurs", () => {
    const morningBreakawayWins = Array.from({ length: 80 }, (_, index) => {
      const baseInput = createDemoSimulationInput(
        "collines-ardennes",
        index + 1,
      );
      const simulation = simulateRaceStage({
        ...baseInput,
        isStageRace: true,
        stageNumber: 14,
        stageCount: 21,
        generalClassification: baseInput.riders.map((rider, riderIndex) => ({
          riderId: rider.id,
          elapsedTimeSeconds:
            10_000 +
            (rider.role === "leader"
              ? (riderIndex % 5) * 35
              : 1_050 + riderIndex * 11),
        })),
      });
      const winnerId = simulation.results.find(
        (result) => result.status === "finished" && result.rank === 1,
      )?.riderId;
      const winnerAttack = getStageAttackParticipants(simulation).find(
        (participant) => participant.riderId === winnerId,
      );

      return (
        winnerAttack?.participationType === "breakaway" &&
        winnerAttack.firstSegmentNumber <=
          Math.max(2, Math.ceil(baseInput.segments.length * 0.25))
      );
    }).filter(Boolean).length;

    expect(morningBreakawayWins).toBeGreaterThanOrEqual(20);
    expect(morningBreakawayWins).toBeLessThanOrEqual(60);
  });

  it("favorise nettement les puncheurs face aux baroudeurs sur une étape vallonnée", () => {
    const baseInput = createDemoSimulationInput("collines-ardennes", 1);
    const riders = [
      ...Array.from({ length: 4 }, (_, index) =>
        createHillyTestRider("puncheur", index),
      ),
      ...Array.from({ length: 4 }, (_, index) =>
        createHillyTestRider("baroudeur", index),
      ),
    ];
    const winners = Array.from(
      { length: 120 },
      (_, index) =>
        simulateRaceStage({
          ...baseInput,
          seed: index + 1,
          riders,
        }).results[0].riderId,
    );
    const puncherWins = winners.filter((riderId) =>
      riderId.startsWith("puncheur-"),
    ).length;

    expect(puncherWins).toBeGreaterThanOrEqual(84);
  });

  it("protège d'abord le grimpeur dans les côtes courtes puis use cet avantage par répétition", () => {
    const climber = createSelectionTestRider("grimpeur-vallons", {
      mountain: 70,
      hills: 45,
      endurance: 75,
      resistance: 75,
    });
    const puncher = createSelectionTestRider("puncheur-vallons", {
      mountain: 58,
      hills: 65,
      endurance: 62,
      resistance: 62,
    });
    const shallowClimb: RaceStageSegment = {
      segmentNumber: 2,
      distanceKm: 10,
      terrain: "climb",
      averageGradientPct: 4,
      surface: "asphalt",
      prime: null,
    };
    const freshClimberRating = getHillyClimbSelectionRating(
      climber,
      shallowClimb,
      0,
    );
    const tiredClimberRating = getHillyClimbSelectionRating(
      climber,
      shallowClimb,
      42,
    );
    const freshPuncherRating = getHillyClimbSelectionRating(
      puncher,
      shallowClimb,
      0,
    );
    const tiredPuncherRating = getHillyClimbSelectionRating(
      puncher,
      shallowClimb,
      42,
    );

    expect(freshClimberRating).toBeGreaterThan(tiredClimberRating + 10);
    expect(freshClimberRating).toBeCloseTo(freshPuncherRating, 0);
    expect(tiredPuncherRating).toBeCloseTo(freshPuncherRating, 5);
  });

  it("ne fabrique pas un retard pour un grimpeur resté au contact sur les bosses", () => {
    // Keep this finish-selection fixture free from mechanicals and crashes:
    // changing a legitimate pursuit must not turn it into an incident test.
    const baseInput = createDemoSimulationInput("collines-ardennes", 1);
    const flat = (
      segmentNumber: number,
      distanceKm = 10,
    ): RaceStageSegment => ({
      segmentNumber,
      distanceKm,
      terrain: "flat",
      averageGradientPct: 0,
      surface: "asphalt",
      prime: null,
    });
    const climb = (segmentNumber: number): RaceStageSegment => ({
      segmentNumber,
      distanceKm: 10,
      terrain: "climb",
      averageGradientPct: 4,
      surface: "asphalt",
      prime: null,
    });
    const descent = (segmentNumber: number): RaceStageSegment => ({
      segmentNumber,
      distanceKm: 5,
      terrain: "descent",
      averageGradientPct: -4,
      surface: "asphalt",
      prime: null,
    });
    const segments = [
      flat(1),
      climb(2),
      descent(3),
      climb(4),
      descent(5),
      climb(6),
      descent(7),
      climb(8),
      descent(9),
      climb(10),
      flat(11),
    ];
    const climber = createSelectionTestRider("grimpeur-resistant", {
      mountain: 70,
      hills: 45,
      endurance: 75,
      resistance: 75,
      acceleration: 55,
    });
    const punchers = Array.from({ length: 6 }, (_, index) => ({
      ...createSelectionTestRider(`puncheur-reference-${index}`, {
        mountain: 58,
        hills: 65,
        endurance: 62,
        resistance: 62,
        acceleration: 68,
      }),
      teamId: `puncheur-team-${index}`,
    }));
    const result = simulateRaceStage({
      ...baseInput,
      seed: 1,
      segments,
      riders: [climber, ...punchers],
    });
    const firstDropIndex = result.timeline.slice(0, -1).findIndex((snapshot) =>
      snapshot.groups.some(
        (group) =>
          group.type === "dropped" && group.riderIds.includes(climber.id),
      ),
    );
    const climberResult = result.results.find(
      (row) => row.riderId === climber.id,
    )!;

    expect(result.timeline.flatMap((snapshot) => snapshot.incidents)).toHaveLength(0);
    expect(firstDropIndex).toBe(-1);
    expect(climberResult.rank).not.toBe(1);
    expect(climberResult.gapToWinnerSeconds).toBeLessThanOrEqual(12);

    const loadAfterOneClimb = getNextHillyClimbLoad(0, climb(2), "hilly");
    expect(
      getNextHillyClimbLoad(loadAfterOneClimb, descent(3), "hilly"),
    ).toBeGreaterThan(0);
  });

  it("écarte durablement les coureurs très inférieurs dans la statistique clé", () => {
    const baseInput = createDemoSimulationInput("collines-ardennes", 1);
    const strongRiders = Array.from({ length: 2 }, (_, index) =>
      createSelectionTestRider(`fort-${index}`, {
        hills: 70,
        mountain: 62,
        acceleration: 68,
      }),
    );
    const weakRiders = Array.from({ length: 4 }, (_, index) =>
      createSelectionTestRider(`faible-${index}`, {
        hills: 45,
        mountain: 47,
        acceleration: 52,
      }),
    );
    const result = simulateRaceStage({
      ...baseInput,
      riders: [...strongRiders, ...weakRiders],
    });
    const weakIds = new Set(weakRiders.map((rider) => rider.id));
    const firstDropIndex = result.timeline.findIndex((snapshot) =>
      snapshot.groups.some(
        (group) =>
          group.type === "dropped" &&
          group.riderIds.some((riderId) => weakIds.has(riderId)),
      ),
    );

    expect(firstDropIndex).toBeGreaterThan(0);
    const permanentlyDroppedWeakIds = result.timeline
      .at(-2)!
      .groups.filter((group) => group.type === "dropped")
      .flatMap((group) => group.riderIds)
      .filter((riderId) => weakIds.has(riderId));
    expect(permanentlyDroppedWeakIds.length).toBeGreaterThan(0);
    expect(
      Math.min(
        ...result.results
          .filter((row) => permanentlyDroppedWeakIds.includes(row.riderId))
          .map((row) => row.gapToWinnerSeconds),
      ),
    ).toBeGreaterThan(120);
  });

  it("fait de la note sprint le facteur décisif d'un final plat", () => {
    const baseInput = createDemoSimulationInput("sprint-littoral", 1);
    const pureSprinter = createSelectionTestRider("pur-sprinteur", {
      sprint: 84,
      acceleration: 74,
      flat: 70,
    });
    const explosiveRider = createSelectionTestRider("explosif", {
      sprint: 66,
      acceleration: 94,
      flat: 80,
    });
    const simulations = Array.from({ length: 80 }, (_, index) =>
      simulateRaceStage({
        ...baseInput,
        seed: index + 1,
        riders: [pureSprinter, explosiveRider],
      }),
    );
    const groupedFinishes = simulations.filter((result) => {
      const pureResult = result.results.find(
        (row) => row.riderId === pureSprinter.id,
      );
      const explosiveResult = result.results.find(
        (row) => row.riderId === explosiveRider.id,
      );

      return (
        pureResult?.status === "finished" &&
        explosiveResult?.status === "finished" &&
        pureResult.gapToWinnerSeconds === 0 &&
        explosiveResult.gapToWinnerSeconds === 0
      );
    });

    expect(groupedFinishes.length).toBeGreaterThanOrEqual(20);
    const pureSprinterWinRate =
      groupedFinishes.filter(
        (result) => result.results[0].riderId === pureSprinter.id,
      ).length / groupedFinishes.length;
    expect(pureSprinterWinRate).toBeGreaterThanOrEqual(0.9);
  });

  it("rend concrètement Vitesse pure décisive entre deux sprinteurs égaux", () => {
    const baseInput = createDemoSimulationInput("sprint-littoral", 1);
    const specialist = {
      ...createSelectionTestRider("specialiste-vitesse", {
        sprint: 82,
        acceleration: 80,
        flat: 76,
        resistance: 76,
      }),
      role: "sprinter" as const,
      indoorTrackSpecialization: {
        code: "pure_speed" as const,
        infrastructureLevel: 5,
      },
    };
    const rival = {
      ...createSelectionTestRider("rival-sans-piste", {
        sprint: 82,
        acceleration: 80,
        flat: 76,
        resistance: 76,
      }),
      role: "sprinter" as const,
    };
    let winsWithSpecialization = 0;
    let winsWithoutSpecialization = 0;
    let additionalWins = 0;
    for (let seed = 1; seed <= 80; seed += 1) {
      const input = {
        ...baseInput,
        seed,
        riders: [specialist, rival],
      };
      const withSpecialization = simulateRaceStage(input);
      const withoutSpecialization = simulateRaceStage({
        ...input,
        riders: [{ ...specialist, indoorTrackSpecialization: null }, rival],
      });
      const wonWith = withSpecialization.results[0]?.riderId === specialist.id;
      const wonWithout = withoutSpecialization.results[0]?.riderId === specialist.id;
      if (wonWith) winsWithSpecialization += 1;
      if (wonWithout) winsWithoutSpecialization += 1;
      if (wonWith && !wonWithout) additionalWins += 1;

      // The same seed and riders isolate the infrastructure's contribution.
      // A positive sprint bonus must never cost an otherwise-won race.
      if (wonWithout) expect(wonWith, `seed ${seed}`).toBe(true);
    }

    expect(additionalWins).toBeGreaterThan(0);
    expect(winsWithSpecialization).toBeGreaterThan(winsWithoutSpecialization);
  });

  it("permet au vécu de course de départager deux coureurs très proches sans remplacer les notes", () => {
    const youngerRider = {
      ...createSelectionTestRider("jeune-plus-fort", { flat: 65 }),
      age: 22,
      careerRaceDays: 0,
    };
    const experiencedRider = {
      ...createSelectionTestRider("veteran-experimente", { flat: 64 }),
      age: 32,
      careerRaceDays: 360,
    };
    const flatSegment: RaceStageSegment = {
      segmentNumber: 1,
      distanceKm: 20,
      terrain: "flat",
      averageGradientPct: 0,
      surface: "asphalt",
      prime: null,
    };

    expect(experiencedRider.ratings.flat).toBeLessThan(
      youngerRider.ratings.flat,
    );
    expect(
      getHillyClimbSelectionRating(experiencedRider, flatSegment, 0),
    ).toBeGreaterThan(
      getHillyClimbSelectionRating(youngerRider, flatSegment, 0),
    );
    expect(experiencedRider.ratings.flat).toBe(64);
  });

  it("applique le bonus local de +2 sans modifier les notes permanentes", () => {
    const baseInput = createDemoSimulationInput("collines-ardennes", 1);
    const local = {
      ...createSelectionTestRider("local", { hills: 64 }),
      countryCode: "BE",
    };
    const visitor = {
      ...createSelectionTestRider("visiteur", { hills: 64 }),
      countryCode: "FR",
    };
    const result = simulateRaceStage({
      ...baseInput,
      raceCountryCode: "BE",
      riders: [local, visitor],
    });
    const resolvedLocal = result.resolvedRiders.find(
      (rider) => rider.id === local.id,
    )!;
    const resolvedVisitor = result.resolvedRiders.find(
      (rider) => rider.id === visitor.id,
    )!;

    expect(resolvedLocal.localRaceBonus).toBe(2);
    expect(resolvedVisitor.localRaceBonus).toBe(0);
    expect(resolvedLocal.ratings).toEqual(local.ratings);
  });

  it("applique +2 aux notes de course préférée sans changer les notes permanentes", () => {
    const baseInput = createDemoSimulationInput("collines-ardennes", 1);
    const rider = createSelectionTestRider("course-preferee", {
      hills: 75,
    });
    const witness = createSelectionTestRider("sans-affinite", { hills: 75 });
    const input = {
      ...baseInput,
      riders: [rider, witness],
    };
    const standard = simulateRaceStage(input);
    const favorite = simulateRaceStage({
      ...input,
      riders: [{ ...rider, favoriteRaceBonus: 2 }, witness],
    });
    const standardRider = standard.resolvedRiders.find(
      (candidate) => candidate.id === rider.id,
    )!;
    const favoriteRider = favorite.resolvedRiders.find(
      (candidate) => candidate.id === rider.id,
    )!;
    const standardWitness = standard.resolvedRiders.find(
      (candidate) => candidate.id === witness.id,
    )!;
    const favoriteWitness = favorite.resolvedRiders.find(
      (candidate) => candidate.id === witness.id,
    )!;

    for (const key of Object.keys(rider.ratings) as Array<keyof typeof rider.ratings>) {
      expect(favoriteRider.ratings[key]).toBe(
        Math.min(100, standardRider.ratings[key] + 2),
      );
    }
    expect(favoriteWitness.ratings).toEqual(standardWitness.ratings);
    expect(rider.ratings.hills).toBe(75);
  });

  it("accorde aussi le bonus local aux pays adjacents débloqués par le Centre d’accueil", () => {
    const baseInput = createDemoSimulationInput("collines-ardennes", 1);
    const rider = {
      ...createSelectionTestRider("voisin", { hills: 64 }),
      countryCode: "FR",
      localRaceCountryCodes: ["BE"],
    };
    const result = simulateRaceStage({
      ...baseInput,
      raceCountryCode: "BE",
      federationHomeAdvantageBonus: 1,
      federationHomeAdvantageSpecialization: {
        code: "terrain_library",
        infrastructureLevel: 5,
      },
      riders: [rider, createSelectionTestRider("temoin", { hills: 64 })],
    });
    expect(
      result.resolvedRiders.find((candidate) => candidate.id === rider.id)
        ?.localRaceBonus,
    ).toBe(2);
  });

  it("réserve les points fédéraux et la Bibliothèque aux coureurs nationaux", () => {
    const baseInput = createDemoSimulationInput("collines-ardennes", 1);
    const national = {
      ...createSelectionTestRider("national", { hills: 64 }),
      countryCode: "BE",
    };
    const assimilatedLocal = {
      ...createSelectionTestRider("local-par-accueil", { hills: 64 }),
      countryCode: "FR",
      localRaceCountryCodes: ["BE"],
    };
    const result = simulateRaceStage({
      ...baseInput,
      profileType: "hilly",
      raceCountryCode: "BE",
      federationHomeAdvantageBonus: 1,
      federationHomeAdvantageSpecialization: {
        code: "terrain_library",
        infrastructureLevel: 5,
      },
      riders: [national, assimilatedLocal],
    });

    expect(
      result.resolvedRiders.find((rider) => rider.id === national.id)
        ?.localRaceBonus,
    ).toBe(3.6);
    expect(
      result.resolvedRiders.find((rider) => rider.id === assimilatedLocal.id)
        ?.localRaceBonus,
    ).toBe(2);
  });

  it("augmente l’efficacité d’une reconnaissance nationale à domicile", () => {
    const baseInput = createDemoSimulationInput("collines-ardennes", 1);
    const climateProfile = { strength: "rain", weakness: "snow" } as const;
    const prepared = {
      ...createSelectionTestRider("reconnaissance-nationale", { hills: 64 }),
      countryCode: "BE",
      climateProfile,
      reconnaissanceBonus: 2,
    };
    const witness = {
      ...createSelectionTestRider("sans-reconnaissance", { hills: 64 }),
      countryCode: "BE",
      climateProfile,
    };
    const result = simulateRaceStage({
      ...baseInput,
      profileType: "hilly",
      raceCountryCode: "BE",
      weather: {
        condition: "cloudy",
        rainIntensity: "none",
        temperatureC: 18,
        windSpeedKph: 8,
        windDirection: "headwind",
        windIntensity: "calm",
        isWet: false,
      },
      federationHomeAdvantageSpecialization: {
        code: "terrain_library",
        infrastructureLevel: 5,
      },
      riders: [prepared, witness],
    });
    const preparedResult = result.resolvedRiders.find(
      (rider) => rider.id === prepared.id,
    )!;
    const witnessResult = result.resolvedRiders.find(
      (rider) => rider.id === witness.id,
    )!;

    expect(
      preparedResult.ratings.hills - witnessResult.ratings.hills,
    ).toBeCloseTo(2.2);
  });

  it("câble le climat local sur l’exécution et la dépense énergétique", () => {
    const baseInput = createDemoSimulationInput("collines-ardennes", 1);
    const national = {
      ...createSelectionTestRider("climat-national", { hills: 64 }),
      countryCode: "FR",
      climateProfile: { strength: "sun", weakness: "snow" } as const,
    };
    const result = simulateRaceStage({
      ...baseInput,
      raceCountryCode: "FR",
      federationHomeAdvantageBonus: 1,
      weather: {
        condition: "rain",
        rainIntensity: "steady",
        temperatureC: 14,
        windSpeedKph: 12,
        windDirection: "headwind",
        windIntensity: "breeze",
        isWet: true,
      },
      federationHomeAdvantageSpecialization: {
        code: "climate_lab",
        infrastructureLevel: 5,
      },
      riders: [
        national,
        createSelectionTestRider("temoin-climat", { hills: 64 }),
      ],
    });
    const nationalResult = result.resolvedRiders.find(
      (rider) => rider.id === national.id,
    )!;

    expect(nationalResult.localRaceBonus).toBe(3.6);
    expect(nationalResult.infrastructureEnergyCostReductionPercentage).toBe(4);
  });

  it("renforce le bonus des supporters mobilisés pour le coureur national", () => {
    const baseInput = createDemoSimulationInput("collines-ardennes", 1);
    const climateProfile = { strength: "rain", weakness: "snow" } as const;
    const supported = {
      ...createSelectionTestRider("support-populaire", { hills: 64 }),
      countryCode: "BE",
      climateProfile,
      fanClubSupport: {
        mobilizedSupporters: 100,
        fervor: 100,
        ratingBoost: 1,
      },
    };
    const witness = {
      ...createSelectionTestRider("sans-support", { hills: 64 }),
      countryCode: "BE",
      climateProfile,
    };
    const result = simulateRaceStage({
      ...baseInput,
      profileType: "hilly",
      raceCountryCode: "BE",
      weather: {
        condition: "cloudy",
        rainIntensity: "none",
        temperatureC: 18,
        windSpeedKph: 8,
        windDirection: "headwind",
        windIntensity: "calm",
        isWet: false,
      },
      federationHomeAdvantageSpecialization: {
        code: "supporter_roads",
        infrastructureLevel: 5,
      },
      riders: [supported, witness],
    });
    const supportedResult = result.resolvedRiders.find(
      (rider) => rider.id === supported.id,
    )!;
    const witnessResult = result.resolvedRiders.find(
      (rider) => rider.id === witness.id,
    )!;

    expect(
      supportedResult.ratings.hills - witnessResult.ratings.hills,
    ).toBeCloseTo(1.2);
    expect(
      supportedResult.ratings.acceleration - witnessResult.ratings.acceleration,
    ).toBeCloseTo(0.6);
  });

  it("applique les bonus indoor et soufflerie uniquement dans leur fenêtre de jours", () => {
    const baseInput = createDemoSimulationInput("collines-ardennes", 1);
    const baseRatings = createSelectionTestRider("base-preparation", {
      sprint: 64,
    }).ratings;
    const prepared = {
      ...createSelectionTestRider("prepare", { sprint: 64 }),
      climateProfile: { strength: "rain", weakness: "snow" } as const,
      ratings: { ...baseRatings },
      performancePreparations: [
        {
          type: "indoor_track" as const,
          bonusStartGameDay: 40,
          bonusEndGameDay: 42,
          ratingBonus: 2,
        },
        {
          type: "wind_tunnel" as const,
          bonusStartGameDay: 40,
          bonusEndGameDay: 42,
          ratingBonus: 1,
        },
      ],
    };
    const witness = {
      ...createSelectionTestRider("temoin-preparation", { sprint: 64 }),
      climateProfile: { strength: "rain", weakness: "snow" } as const,
      ratings: { ...baseRatings },
    };
    const active = simulateRaceStage({
      ...baseInput,
      gameDayIndex: 41,
      riders: [prepared, witness],
    });
    const preparedActive = active.resolvedRiders.find(
      (rider) => rider.id === prepared.id,
    )!;
    const witnessActive = active.resolvedRiders.find(
      (rider) => rider.id === witness.id,
    )!;
    expect(
      preparedActive.ratings.sprint - witnessActive.ratings.sprint,
    ).toBeCloseTo(2);
    expect(
      preparedActive.ratings.acceleration - witnessActive.ratings.acceleration,
    ).toBeCloseTo(2);
    expect(
      preparedActive.ratings.timeTrial - witnessActive.ratings.timeTrial,
    ).toBeCloseTo(1);
    expect(
      preparedActive.ratings.prologue - witnessActive.ratings.prologue,
    ).toBeCloseTo(1);
    expect(
      preparedActive.ratings.endurance - witnessActive.ratings.endurance,
    ).toBeCloseTo(1);

    const expired = simulateRaceStage({
      ...baseInput,
      gameDayIndex: 43,
      riders: [prepared, witness],
    });
    const preparedExpired = expired.resolvedRiders.find(
      (rider) => rider.id === prepared.id,
    )!;
    const witnessExpired = expired.resolvedRiders.find(
      (rider) => rider.id === witness.id,
    )!;
    expect(preparedExpired.ratings).toEqual(witnessExpired.ratings);
  });

  it("conserve les plafonds contextuels et sépare le matériel du supplément natif", () => {
    const baseInput = createDemoSimulationInput("collines-ardennes", 1);
    const rider = {
      ...createSelectionTestRider("materiel-hors-plafond", {
        mountain: 100,
        sprint: 100,
      }),
      reconnaissanceBonus: 2,
      performancePreparations: [
        {
          type: "indoor_track" as const,
          bonusStartGameDay: 40,
          bonusEndGameDay: 42,
          ratingBonus: 3,
        },
      ],
      equipmentEffects: {
        ratingBonuses: { mountain: 9 },
        timeTrialRatingBonuses: {},
        injuryRiskReductionPct: 0,
        breakawayReputationBonus: 0,
        victoryReputationBonus: 0,
      },
    };
    const result = simulateRaceStage({
      ...baseInput,
      gameDayIndex: 41,
      weather: {
        ...baseInput.weather!,
        condition: "clear" as const,
        rainIntensity: "none" as const,
        isWet: false,
      },
      riders: [
        rider,
        createSelectionTestRider("temoin-materiel-hors-plafond", {
          mountain: 100,
          sprint: 100,
        }),
      ],
    });
    const resolved = result.resolvedRiders.find(
      (candidate) => candidate.id === rider.id,
    )!;

    const nativePremium = 7.5; // Native 100 has the same intrinsic value on each axis.
    expect(resolved.ratings.mountain - nativePremium).toBe(109);
    expect(resolved.ratings.sprint - nativePremium).toBe(100);
    expect(resolved.ratings.mountain - resolved.ratings.sprint).toBe(9);
    expect(rider.ratings.mountain).toBe(100);
    expect(rider.ratings.sprint).toBe(100);
  });

  it("applique le bonus de reconnaissance aux treize notes pour la seule étape ciblée", () => {
    const baseInput = createDemoSimulationInput("collines-ardennes", 1);
    const rider = {
      ...createSelectionTestRider("reconnaissance", { hills: 64 }),
      reconnaissanceBonus: 2.3,
    };
    const result = simulateRaceStage({
      ...baseInput,
      riders: [
        rider,
        createSelectionTestRider("sans-reconnaissance", { hills: 64 }),
      ],
    });
    const resolved = result.resolvedRiders.find(
      (candidate) => candidate.id === rider.id,
    )!;

    expect(resolved.ratings.hills).toBeCloseTo(66.3);
    expect(resolved.ratings.mountain).toBeCloseTo(rider.ratings.mountain + 2.3);
    expect(resolved.ratings.breakaway).toBeCloseTo(
      rider.ratings.breakaway + 2.3,
    );
    expect(rider.ratings.hills).toBe(64);
  });

  it("interdit les chutes en montée sur toutes les chaussées et par tous les temps", () => {
    const input = createDemoSimulationInput("haute-montagne", 1);
    for (const condition of ["clear", "rain", "storm", "snow"] as const) {
      for (const surface of ["asphalt", "cobbles"] as const) {
        for (const finalMassSprint of [false, true]) {
          expect(getRoadCrashRiskProfile({
            segment: { terrain: "climb", surface },
            weather: { ...input.weather!, condition, rainIntensity: "heavy", isWet: condition !== "clear" },
            finalMassSprint,
            pelotonSize: 180,
          })).toEqual({ individualCrashProbability: 0, massCrashProbability: 0 });
        }
      }
    }
  });

  it("augmente modestement le risque sur route sèche hors montée", () => {
    const input = createDemoSimulationInput("sprint-littoral", 1);
    const weather = {
      ...input.weather!,
      condition: "clear" as const,
      rainIntensity: "none" as const,
      isWet: false,
    };
    const flatRisk = getRoadCrashRiskProfile({
      segment: { terrain: "flat", surface: "asphalt" },
      weather,
    });
    const flatTotal =
      flatRisk.individualCrashProbability + flatRisk.massCrashProbability;

    expect(flatTotal).toBeCloseTo(0.0155);
    expect(flatTotal / 0.0135).toBeGreaterThan(1.1);
    expect(flatTotal / 0.0135).toBeLessThan(1.2);
  });

  it("ne produit aucune chute sur les segments en montée des simulations pluvieuses", () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      const input = createDemoSimulationInput("haute-montagne", seed);
      const simulation = simulateRaceStage({
        ...input,
        weather: { ...input.weather!, condition: "storm", rainIntensity: "heavy", isWet: true },
      });
      const climbingSnapshots = simulation.timeline.filter(
        (snapshot) => input.segments[snapshot.segmentNumber - 1]?.terrain === "climb",
      );
      expect(climbingSnapshots.length).toBeGreaterThan(0);
      expect(climbingSnapshots.flatMap((snapshot) => snapshot.incidents).filter(
        (incident) => incident.type === "crash_individual" || incident.type === "crash_mass",
      )).toHaveLength(0);
    }
  });

  it("réserve un risque collectif spécifique aux véritables sprints massifs", () => {
    const input = createDemoSimulationInput("sprint-littoral", 1);
    const weather = {
      ...input.weather!,
      condition: "clear" as const,
      rainIntensity: "none" as const,
      isWet: false,
    };
    const smallGroup = getRoadCrashRiskProfile({
      segment: { terrain: "flat", surface: "asphalt" },
      weather,
      finalMassSprint: true,
      pelotonSize: 15,
    });
    const massSprint = getRoadCrashRiskProfile({
      segment: { terrain: "flat", surface: "asphalt" },
      weather,
      finalMassSprint: true,
      pelotonSize: 80,
    });

    expect(smallGroup.massCrashProbability).toBe(0);
    expect(massSprint.individualCrashProbability).toBe(0);
    expect(massSprint.massCrashProbability).toBeCloseTo(0.08);
  });

  it("borne le risque de sprint dense et mouillé, sans l'appliquer aux autres arrivées", () => {
    const input = createDemoSimulationInput("sprint-littoral", 1);
    const dry = { ...input.weather!, condition: "clear" as const, rainIntensity: "none" as const, isWet: false };
    const wet = { ...dry, condition: "storm" as const, rainIntensity: "heavy" as const, isWet: true };
    const risk = (pelotonSize: number, weather: NonNullable<typeof input.weather> = dry) => getRoadCrashRiskProfile({
      segment: { terrain: "flat", surface: "asphalt" }, weather,
      finalMassSprint: true, pelotonSize,
    }).massCrashProbability;

    expect(risk(16)).toBeCloseTo(0.055);
    expect(risk(40)).toBeGreaterThan(risk(16));
    expect(risk(80)).toBeCloseTo(0.08);
    expect(risk(1_000)).toBeCloseTo(risk(80));
    expect(risk(80, wet)).toBeGreaterThan(risk(80));
    expect(risk(1_000, wet)).toBeLessThanOrEqual(0.11);

    for (const segment of [
      { terrain: "descent", surface: "asphalt" },
      { terrain: "flat", surface: "cobbles" },
    ] as const) {
      expect(getRoadCrashRiskProfile({ segment, weather: wet, finalMassSprint: true, pelotonSize: 180 })
        .massCrashProbability).toBe(0);
    }
  });

  it("matérialise une chute dans l'emballage final sans infliger de temps au général", () => {
    const crashCase = Array.from({ length: 240 }, (_, index) =>
      simulateRaceStage(
        createDemoSimulationInput("sprint-littoral", index + 1),
      ),
    ).find((simulation) =>
      simulation.timeline
        .at(-1)
        ?.incidents.some((incident) => incident.type === "crash_mass"),
    );

    expect(crashCase).toBeDefined();
    const finalSnapshot = crashCase!.timeline.at(-1)!;
    const crash = finalSnapshot.incidents.find(
      (incident) => incident.type === "crash_mass",
    )!;
    const continuingResults = crash.riderIds.flatMap((riderId) => {
      const result = crashCase!.results.find(
        (candidate) => candidate.riderId === riderId,
      );
      return result?.status === "finished" ? [result] : [];
    });

    expect(finalSnapshot.commentary.join(" ")).toContain("emballage final");
    expect(continuingResults.length).toBeGreaterThan(0);
    expect(
      continuingResults.every(
        (result) => result.gapToWinnerSeconds === 0 && (result.rank ?? 0) > 1,
      ),
    ).toBe(true);
  });

  it("génère de manière déterministe crevaisons, bordures et chutes", () => {
    const snapshots = Array.from({ length: 120 }, (_, index) =>
      simulateRaceStage(
        createDemoSimulationInput(
          index % 2 === 0 ? "collines-ardennes" : "sprint-littoral",
          index + 1,
        ),
      ),
    ).flatMap((simulation) => simulation.timeline);
    const incidentTypes = new Set(
      snapshots.flatMap((snapshot) =>
        snapshot.incidents.map((incident) => incident.type),
      ),
    );

    expect(incidentTypes.has("puncture")).toBe(true);
    expect(incidentTypes.has("crash_individual")).toBe(true);
    expect(incidentTypes.has("crash_mass")).toBe(true);

    for (const snapshot of snapshots) {
      for (const incident of snapshot.incidents.filter(
        (candidate) => candidate.type === "crash_mass",
      )) {
        const continuingRiderIds = incident.riderIds.filter(
          (riderId) => !incident.abandonedRiderIds.includes(riderId),
        );
        expect(
          snapshot.groups.some((group) =>
            continuingRiderIds.every((riderId) =>
              group.riderIds.includes(riderId),
            ),
          ),
        ).toBe(true);
      }
    }
  });

  it("place les coureurs piégés par une bordure derrière le peloton", () => {
    const crosswindCase = Array.from({ length: 80 }, (_, index) => {
      const input = createDemoSimulationInput("sprint-littoral", index + 1);
      return simulateRaceStage({
        ...input,
        weather: {
          ...input.weather!,
          condition: "wind" as const,
          windDirection: "crosswind" as const,
          windSpeedKph: 38,
          windIntensity: "gale" as const,
          rainIntensity: "none" as const,
          isWet: false,
        },
      });
    })
      .flatMap((result) => result.timeline)
      .map((snapshot) => ({
        snapshot,
        incident: snapshot.incidents.find(
          (incident) => incident.type === "crosswind",
        ),
      }))
      .find(({ snapshot, incident }) => {
        const peloton = snapshot.groups.find(
          (group) => group.type === "peloton",
        );
        const affectedGroup = incident
          ? snapshot.groups.find((group) =>
              incident.riderIds.every((riderId) =>
                group.riderIds.includes(riderId),
              ),
            )
          : null;
        return Boolean(incident && peloton && affectedGroup);
      });

    expect(crosswindCase).toBeDefined();
    const { snapshot, incident } = crosswindCase!;
    const pelotonIndex = snapshot.groups.findIndex(
      (group) => group.type === "peloton",
    );
    const affectedGroupIndex = snapshot.groups.findIndex((group) =>
      incident!.riderIds.every((riderId) => group.riderIds.includes(riderId)),
    );
    const peloton = snapshot.groups[pelotonIndex];
    const affectedGroup = snapshot.groups[affectedGroupIndex];

    expect(affectedGroupIndex).toBeGreaterThan(pelotonIndex);
    expect(affectedGroup.type).toBe("dropped");
    expect(affectedGroup.gapToLeaderSeconds).toBeGreaterThan(
      peloton.gapToLeaderSeconds,
    );
    expect(affectedGroup.label).toMatch(/^Attardés A\d+$/);
  });

  it("exécute les ordres d’attaque préparés sur le tronçon demandé", () => {
    const baseInput = createDemoSimulationInput("sprint-littoral", 1);
    const targetRider = baseInput.riders[0]!;
    const targetSegment = baseInput.segments[0]!;
    const riders = baseInput.riders.map((rider) =>
      rider.id === targetRider.id
        ? {
            ...rider,
            form: 100,
            raceDuty: null,
            ratings: {
              ...rider.ratings,
              acceleration: 100,
            },
          }
        : rider,
    );

    const simulations = Array.from({ length: 20 }, (_, index) =>
      simulateRaceStage({
        ...baseInput,
        id: "planned-attack-" + index,
        seed: "planned-attack-" + index,
        riders,
        teamStrategies: [
          {
            teamId: targetRider.teamId,
            objective: "stage_win",
            collectivePosture: "aggressive",
            breakawayPolicy: "avoid",
            chasePolicy: "dangerous_breakaway",
            lieutenantRiderId: null,
            dangerPacerRiderId: null,
            protectorRiderId: null,
            breakawayRiderId: null,
            attackOrders: [
              {
                riderId: targetRider.id,
                segmentNumber: targetSegment.segmentNumber,
                intensity: "measured",
                condition: "always",
              },
            ],
          },
        ],
      }),
    );

    expect(
      simulations.some((simulation) =>
        simulation.timeline.some((snapshot) =>
          snapshot.commentary.some((line) => line.includes("attaque préparée")),
        ),
      ),
    ).toBe(true);
  });

  it("peut scinder une échappée en plusieurs groupes", () => {
    const result = simulateRaceStage(
      createDemoSimulationInput("haute-montagne", 1),
    );

    expect(
      result.timeline.some(
        (snapshot) =>
          snapshot.groups.filter((group) => group.type === "breakaway").length >
          1,
      ),
    ).toBe(true);
  });
  it("place un abandon sur chute en fin de classement et exclut le coureur de l'étape suivante", () => {
    const firstStage = Array.from({ length: 80 }, (_, index) =>
      simulateRaceStage(
        createDemoSimulationInput("collines-ardennes", index + 1),
      ),
    ).find((result) =>
      result.results.some((row) => row.status === "did_not_finish"),
    );

    expect(firstStage).toBeDefined();
    const abandoned = firstStage!.results.at(-1)!;
    expect(abandoned.status).toBe("did_not_finish");
    expect(abandoned.rank).toBeNull();
    expect(abandoned.abandonment?.injury?.recoveryDays).toBeGreaterThan(0);

    const nextInput = createDemoSimulationInput("collines-ardennes", 999);
    const nextStage = simulateRaceStage({
      ...nextInput,
      unavailableRiderIds: [abandoned.riderId],
    });
    expect(
      nextStage.resolvedRiders.some((rider) => rider.id === abandoned.riderId),
    ).toBe(false);
  });

  it("ignore les consignes tactiques d'un non-partant à l'étape suivante", () => {
    const input = createDemoSimulationInput("collines-ardennes", 999);
    const unavailableRider = input.riders[0];
    const targetSegment = input.segments[0];

    expect(() =>
      simulateRaceStage({
        ...input,
        unavailableRiderIds: [unavailableRider.id],
        teamStrategies: [
          {
            teamId: unavailableRider.teamId,
            objective: "stage_win",
            collectivePosture: "aggressive",
            breakawayPolicy: "target",
            chasePolicy: "dangerous_breakaway",
            lieutenantRiderId: unavailableRider.id,
            dangerPacerRiderId: null,
            protectorRiderId: null,
            breakawayRiderId: null,
            attackOrders: [
              {
                riderId: unavailableRider.id,
                segmentNumber: targetSegment.segmentNumber,
                intensity: "strong",
                condition: "always",
              },
            ],
          },
        ],
      }),
    ).not.toThrow();

    const nextStage = simulateRaceStage({
      ...input,
      unavailableRiderIds: [unavailableRider.id],
      teamStrategies: [
        {
          teamId: unavailableRider.teamId,
          objective: "stage_win",
          collectivePosture: "aggressive",
          breakawayPolicy: "target",
          chasePolicy: "dangerous_breakaway",
          lieutenantRiderId: unavailableRider.id,
          dangerPacerRiderId: null,
          protectorRiderId: null,
          breakawayRiderId: null,
          attackOrders: [
            {
              riderId: unavailableRider.id,
              segmentNumber: targetSegment.segmentNumber,
              intensity: "strong",
              condition: "always",
            },
          ],
        },
      ],
    });

    expect(
      nextStage.resolvedRiders.some(
        (rider) => rider.id === unavailableRider.id,
      ),
    ).toBe(false);
  });

  it("peut diagnostiquer une blessure sans retirer le coureur du classement de l’étape", () => {
    const stage = Array.from({ length: 160 }, (_, index) =>
      simulateRaceStage(
        createDemoSimulationInput("collines-ardennes", index + 1),
      ),
    ).find((result) =>
      result.results.some(
        (row) => row.status === "finished" && row.injury !== null,
      ),
    );

    expect(stage).toBeDefined();
    const injuredFinisher = stage!.results.find(
      (row) => row.status === "finished" && row.injury !== null,
    )!;
    expect(injuredFinisher.rank).not.toBeNull();
    expect(injuredFinisher.abandonment).toBeNull();
    expect(injuredFinisher.injury?.recoveryHours).toBeGreaterThanOrEqual(24);
    expect(injuredFinisher.injury?.recoveryHours).toBeLessThanOrEqual(240);
    expect(
      stage!.timeline.some((snapshot) =>
        snapshot.commentary.some((line) => line.includes("blessure")),
      ),
    ).toBe(true);
  });

  it("cumule les classements montagne, points, jeunes et équipes d'un tour", () => {
    const stages = [
      simulateRaceStage(createDemoSimulationInput("sprint-littoral", 12)),
      simulateRaceStage(createDemoSimulationInput("haute-montagne", 2)),
    ];
    const standings = buildStageRaceStandings(stages);

    expect(standings.general.length).toBeGreaterThan(1);
    expect(standings.general[0].elapsedTimeSeconds).toBeLessThanOrEqual(
      standings.general[1].elapsedTimeSeconds,
    );
    expect(standings.mountain[0]?.points).toBeGreaterThan(0);
    expect(standings.sprint[0]?.points).toBeGreaterThan(0);
    expect(
      stages
        .flatMap((stage) => stage.resolvedRiders)
        .find((rider) => rider.id === standings.youth[0]?.riderId)?.age,
    ).toBeLessThan(25);
    expect(standings.teams.length).toBeGreaterThan(1);
    expect(standings.teams[0].elapsedTimeSeconds).toBeLessThanOrEqual(
      standings.teams[1].elapsedTimeSeconds,
    );
  });

  it("pondère le classement par équipes selon le nombre de coureurs engagés", () => {
    const stage = simulateRaceStage(
      createDemoSimulationInput("sprint-littoral", 12),
    );
    const ridersByTeam = Map.groupBy(
      stage.resolvedRiders,
      (rider) => rider.teamId,
    );
    const [smallTeam, largeTeam] = [...ridersByTeam.entries()].filter(
      ([, riders]) => riders.length >= 4,
    );

    expect(smallTeam).toBeDefined();
    expect(largeTeam).toBeDefined();

    const smallTeamRiders = smallTeam[1].slice(0, 2);
    const largeTeamRiders = largeTeam[1].slice(0, 4);
    const selectedRiders = [...smallTeamRiders, ...largeTeamRiders];
    const resultByRiderId = new Map(
      stage.results.map((result) => [result.riderId, result]),
    );
    const selectedResults = selectedRiders.map((rider, index) => {
      const original = resultByRiderId.get(rider.id)!;
      const isSmallTeam = rider.teamId === smallTeam[0];
      const teamIndex = isSmallTeam ? index : index - smallTeamRiders.length;
      const elapsedTimeSeconds = (isSmallTeam ? 2_000 : 1_000) + teamIndex * 10;
      return {
        ...original,
        status: "finished" as const,
        rank: index + 1,
        elapsedTimeSeconds,
        gapToWinnerSeconds: Math.max(0, elapsedTimeSeconds - 1_000),
        abandonment: null,
      };
    });
    const standings = buildStageRaceStandings([
      {
        ...stage,
        resolvedRiders: selectedRiders,
        results: selectedResults,
      },
    ]);

    expect(standings.teams[0]).toMatchObject({
      teamId: largeTeam[0],
      elapsedTimeSeconds: 1_015,
    });
    expect(standings.teams[1]).toMatchObject({
      teamId: smallTeam[0],
      elapsedTimeSeconds: 2_005,
    });
  });

  it("retire du classement par équipes une formation sans coureur encore classé", () => {
    const stage = simulateRaceStage(
      createDemoSimulationInput("sprint-littoral", 12),
    );
    const eliminatedTeamId = stage.resolvedRiders[0]!.teamId;
    const eliminatedRiderIds = new Set(
      stage.resolvedRiders
        .filter((rider) => rider.teamId === eliminatedTeamId)
        .map((rider) => rider.id),
    );

    const standings = buildStageRaceStandings([
      {
        ...stage,
        results: stage.results.map((result) =>
          eliminatedRiderIds.has(result.riderId)
            ? {
                ...result,
                rank: null,
                status: "did_not_finish" as const,
              }
            : result,
        ),
      },
    ]);

    expect(standings.general).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ riderId: [...eliminatedRiderIds][0] }),
      ]),
    );
    expect(standings.teams).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ teamId: eliminatedTeamId }),
      ]),
    );
  });

  it("keeps five closely matched mountain favorites in contention without flattening the hierarchy", () => {
    const winnerCounts = new Map<string, number>();
    let racesWithDecisiveFavoriteAttack = 0;
    let racesWithSuccessfulAttackGap = 0;

    for (let seed = 1; seed <= 120; seed += 1) {
      const simulation = simulateRaceStage(
        createBalancedMountainFavoritesInput(seed),
      );
      const winnerId = simulation.results.find(
        (result) => result.rank === 1,
      )!.riderId;
      winnerCounts.set(winnerId, (winnerCounts.get(winnerId) ?? 0) + 1);
      const hasDecisiveAttack = simulation.timeline.some((snapshot) =>
        snapshot.commentary.some((line) =>
          line.includes("refuse d’attendre"),
        ),
      );
      if (hasDecisiveAttack) {
        racesWithDecisiveFavoriteAttack += 1;
      }
      if (
        hasDecisiveAttack &&
        simulation.results.some(
          (result) => result.rank === 2 && result.gapToWinnerSeconds > 0,
        )
      ) {
        racesWithSuccessfulAttackGap += 1;
      }
    }

    expect([...winnerCounts.keys()].sort()).toEqual([
      "fav-1",
      "fav-2",
      "fav-3",
      "fav-4",
      "fav-5",
    ]);
    const leadingFavoriteWins =
      (winnerCounts.get("fav-1") ?? 0) +
      (winnerCounts.get("fav-2") ?? 0) +
      (winnerCounts.get("fav-3") ?? 0);
    const lowerFavoriteWins =
      (winnerCounts.get("fav-4") ?? 0) + (winnerCounts.get("fav-5") ?? 0);
    expect(leadingFavoriteWins).toBeGreaterThan(lowerFavoriteWins);
    expect(racesWithDecisiveFavoriteAttack).toBeGreaterThan(40);
    expect(racesWithDecisiveFavoriteAttack).toBeLessThan(115);
    expect(racesWithSuccessfulAttackGap).toBeGreaterThan(12);
    expect(racesWithSuccessfulAttackGap).toBeLessThan(100);
  });

  it(
    "maintient plusieurs vainqueurs crédibles sur un grand échantillon pavé",
    () => {
      const winnerCounts = new Map<string, number>();
      let comparedGroupFinishes = 0;

      for (let seed = 1; seed <= 120; seed += 1) {
        const input = createDemoSimulationInput("paves-zelande", seed);
        const simulation = simulateRaceStage(input);
        const winner = simulation.results.find(
          (result) => result.status === "finished" && result.rank === 1,
        );
        if (!winner) throw new Error(`No synthetic race winner for seed ${seed}.`);
        winnerCounts.set(winner.riderId, (winnerCounts.get(winner.riderId) ?? 0) + 1);

        // The returned official same-time group can also contain a chasing
        // peloton that arrived just after an escape. Compare only the winner's
        // last available physical group before the photo-finish, never riders
        // who were still behind that group on the road.
        const roadGroup = simulation.visualTimeline?.at(-2)?.groups.find(
          (group) => group.riderIds.includes(winner.riderId),
        );
        if (!roadGroup) throw new Error(`No physical winner group for seed ${seed}.`);
        const ridersById = new Map(
          simulation.resolvedRiders.map((rider) => [rider.id, rider]),
        );
        const sprintAndFreshnessScore = (result: (typeof simulation.results)[number]) =>
          getReducedSprintFinishBaseScore({
            rider: ridersById.get(result.riderId)!,
            segments: input.segments,
            energy: result.energyAfter,
          });
        const peers = simulation.results.filter(
          (result) => result.status === "finished" && result.injury === null &&
            roadGroup.riderIds.includes(result.riderId),
        );
        if (peers.length > 1) {
          comparedGroupFinishes += 1;
          // Placement, day execution and team duties can still decide a close
          // contest. They must not erase a large sprint/freshness disadvantage.
          expect(
            Math.max(...peers.map(sprintAndFreshnessScore)) - sprintAndFreshnessScore(winner),
            `sprint/freshness plausibility in seed ${seed}`,
          ).toBeLessThanOrEqual(8);
        }
      }

      expect(comparedGroupFinishes).toBeGreaterThanOrEqual(60);
      expect(winnerCounts.size).toBeGreaterThanOrEqual(6);
      // Better sprinters may now win more often. Still require at least one
      // quarter of this sample to be won by other credible contenders.
      expect(Math.max(...winnerCounts.values())).toBeLessThanOrEqual(120 * 0.75);
    },
    // This is a 120-race statistical regression, not a single unit operation.
    // Keep its sample and assertions intact on slower development machines.
    60_000,
  );

  it("matérialise aussi des écarts après une attaque sur une arrivée vallonnée en montée", () => {
    let decisiveAttacks = 0;
    let attacksCreatingAGap = 0;

    for (let seed = 1; seed <= 80; seed += 1) {
      const simulation = simulateRaceStage(
        createBalancedHillySummitInput(seed),
      );
      const hasAttack = simulation.timeline.some((snapshot) =>
        snapshot.commentary.some((line) =>
          line.includes("refuse d’attendre"),
        ),
      );
      if (hasAttack) decisiveAttacks += 1;
      if (
        hasAttack &&
        simulation.results.some(
          (result) => result.rank === 2 && result.gapToWinnerSeconds > 0,
        )
      ) {
        attacksCreatingAGap += 1;
      }
    }

    expect(decisiveAttacks).toBeGreaterThan(20);
    expect(attacksCreatingAGap).toBeGreaterThan(6);
    expect(attacksCreatingAGap).toBeLessThanOrEqual(65);
  });
});

function createHillyTestRider(
  archetype: "puncheur" | "baroudeur",
  index: number,
): RiderSimulationInput {
  const isPuncher = archetype === "puncheur";
  return {
    id: `${archetype}-${index}`,
    name: `${archetype} ${index}`,
    teamId: `hilly-team-${index}`,
    teamName: `hilly team ${index}`,
    teamPrimaryColor: "#176951",
    teamSecondaryColor: "#FFFDF4",
    age: 26,
    form: 75,
    role: "auto",
    ratings: {
      flat: isPuncher ? 49 : 55,
      mountain: isPuncher ? 56 : 52,
      hills: isPuncher ? 64 : 57,
      cobbles: isPuncher ? 43 : 50,
      downhill: isPuncher ? 54 : 56,
      sprint: isPuncher ? 54 : 50,
      acceleration: isPuncher ? 62 : 54,
      timeTrial: isPuncher ? 46 : 52,
      prologue: isPuncher ? 48 : 50,
      endurance: isPuncher ? 56 : 61,
      resistance: isPuncher ? 55 : 59,
      recovery: isPuncher ? 55 : 56,
      breakaway: isPuncher ? 60 : 65,
    },
  };
}

function createSelectionTestRider(
  id: string,
  overrides: Partial<RiderSimulationInput["ratings"]>,
): RiderSimulationInput {
  return {
    id,
    name: id,
    teamId: `team-${id}`,
    teamName: `team ${id}`,
    teamPrimaryColor: "#176951",
    teamSecondaryColor: "#FFFDF4",
    age: 26,
    form: 75,
    role: "leader",
    ratings: {
      flat: 60,
      mountain: 60,
      hills: 60,
      cobbles: 60,
      downhill: 60,
      sprint: 60,
      acceleration: 60,
      timeTrial: 60,
      prologue: 60,
      endurance: 60,
      resistance: 60,
      recovery: 60,
      breakaway: 55,
      ...overrides,
    },
  };
}

function createShortPunchyRutaSegments(): RaceStageSegment[] {
  const definitions: Array<
    [distanceKm: number, terrain: RaceStageSegment["terrain"], gradient: number]
  > = [
    [10, "flat", 0],
    [4, "climb", 6.5],
    [3, "descent", -5.8],
    [8, "flat", 0],
    [3, "climb", 9.5],
    [3, "descent", -7.2],
    [10, "flat", 0],
    [4, "climb", 7.8],
    [4, "descent", -6.8],
    [12, "flat", 0],
    [3, "climb", 11],
    [4, "descent", -8.5],
    [10, "flat", 0],
  ];

  return definitions.map(
    ([distanceKm, terrain, averageGradientPct], index) => ({
      segmentNumber: index + 1,
      distanceKm,
      terrain,
      averageGradientPct,
      surface: "asphalt",
      prime: null,
    }),
  );
}

function createCorsaStageEightSegments(): RaceStageSegment[] {
  const definitions: Array<
    [distanceKm: number, terrain: RaceStageSegment["terrain"], gradient: number]
  > = [
    [25, "flat", 0],
    [10, "climb", 4.5],
    [8, "descent", -4.4],
    [20, "flat", 0],
    [8, "climb", 6],
    [7, "descent", -5.8],
    [15, "flat", 0],
    [6, "climb", 8.5],
    [6, "descent", -8],
    [12, "flat", 0],
    [10, "climb", 5.5],
    [8, "descent", -5.3],
    [15, "flat", 0],
    [5, "climb", 10],
    [15, "flat", 0],
  ];

  return definitions.map(
    ([distanceKm, terrain, averageGradientPct], index) => ({
      segmentNumber: index + 1,
      distanceKm,
      terrain,
      averageGradientPct,
      surface: "asphalt",
      prime: null,
    }),
  );
}

function createBalancedMountainFavoritesInput(
  seed: number,
): Parameters<typeof simulateRaceStage>[0] {
  const mountainRatings = [84, 82.5, 81, 79.5, 78];
  const countryCodes = ["FR", "CO", "IT", "ES", "NO"];
  const riders = mountainRatings.map((mountain, index) => ({
    ...createSelectionTestRider(`fav-${index + 1}`, {
      flat: 65,
      mountain,
      hills: 78,
      cobbles: 55,
      downhill: 76,
      sprint: 55,
      acceleration: 78,
      timeTrial: 70,
      prologue: 68,
      endurance: 80,
      resistance: 79,
      recovery: 78,
      breakaway: 62,
    }),
    careerRaceDays: 250,
    countryCode: countryCodes[index],
  }));
  const segment = (
    segmentNumber: number,
    distanceKm: number,
    terrain: RaceStageSegment["terrain"],
    averageGradientPct: number,
  ): RaceStageSegment => ({
    segmentNumber,
    distanceKm,
    terrain,
    averageGradientPct,
    surface: "asphalt",
    prime: null,
  });

  return {
    id: `balance-${seed}`,
    name: "Étape de montagne équilibrée",
    stageType: "road",
    profileType: "mountain",
    raceCountryCode: "IT",
    isStageRace: true,
    seed,
    riders,
    segments: [
      segment(1, 30, "flat", 0),
      segment(2, 30, "flat", 0),
      segment(3, 20, "climb", 5),
      segment(4, 20, "descent", -5),
      segment(5, 25, "flat", 0),
      segment(6, 8, "climb", 7),
      segment(7, 8, "climb", 8),
      segment(8, 7, "climb", 9),
    ],
  };
}

function createBalancedHillySummitInput(
  seed: number,
): Parameters<typeof simulateRaceStage>[0] {
  const riders = Array.from({ length: 14 }, (_, index) => ({
    ...createSelectionTestRider(`hilly-summit-${index + 1}`, {
      flat: 67,
      mountain: 66 + (index % 3),
      hills: 84 - index * 0.65,
      downhill: 70,
      sprint: 62,
      acceleration: 82 - (index % 4),
      timeTrial: 64,
      prologue: 64,
      endurance: 76,
      resistance: 76,
      recovery: 72,
      breakaway: 58,
    }),
    form: 82,
    role: "leader" as const,
    careerRaceDays: 180,
  }));
  const segment = (
    segmentNumber: number,
    distanceKm: number,
    terrain: RaceStageSegment["terrain"],
    averageGradientPct: number,
  ): RaceStageSegment => ({
    segmentNumber,
    distanceKm,
    terrain,
    averageGradientPct,
    surface: "asphalt",
    prime: null,
  });

  return {
    id: `hilly-summit-balance-${seed}`,
    name: "Final vallonné en montée",
    stageType: "road",
    profileType: "hilly",
    isStageRace: false,
    seed,
    riders,
    segments: [
      segment(1, 35, "flat", 0),
      segment(2, 18, "climb", 4.5),
      segment(3, 15, "descent", -4.5),
      segment(4, 30, "flat", 0),
      segment(5, 10, "climb", 5.5),
      segment(6, 8, "descent", -5.5),
      segment(7, 5, "climb", 8.5),
    ],
  };
}

function createCollectiveFinishInput(
  seed: number,
  exceptionalTeam: boolean,
): Parameters<typeof simulateRaceStage>[0] {
  const teamCount = 5;
  const ridersPerTeam = 6;
  const riders = Array.from({ length: teamCount }, (_, teamIndex) =>
    Array.from({ length: ridersPerTeam }, (_, riderIndex) => {
      const isTargetTeam = teamIndex === 0;
      const baseRating = isTargetTeam
        ? exceptionalTeam
          ? 98
          : 72
        : exceptionalTeam
          ? 68
          : 71;
      const role =
        riderIndex === 0
          ? ("leader_sprinter" as const)
          : riderIndex === 1
            ? ("protected_rider" as const)
            : ("domestique" as const);

      return {
        ...createSelectionTestRider(`collective-${teamIndex}-${riderIndex}`, {
          flat: baseRating,
          hills: baseRating - 4,
          sprint: baseRating + (riderIndex === 0 ? 5 : 0),
          acceleration: baseRating + (riderIndex <= 1 ? 3 : 0),
          endurance: baseRating,
          resistance: baseRating,
          breakaway: 45,
        }),
        teamId: `collective-team-${teamIndex}`,
        teamName: `Collective team ${teamIndex}`,
        form: 78,
        role,
      };
    }),
  ).flat();
  const segments: RaceStageSegment[] = Array.from(
    { length: 8 },
    (_, index) => ({
      segmentNumber: index + 1,
      distanceKm: 20,
      terrain: "flat" as const,
      averageGradientPct: 0,
      surface: "asphalt" as const,
      prime: null,
    }),
  );

  return {
    id: `collective-finish-${seed}-${
      exceptionalTeam ? "exceptional" : "balanced"
    }`,
    name: "Arrivée collective contrôlée",
    stageType: "road",
    profileType: "flat",
    raceCountryCode: "BE",
    isStageRace: false,
    seed,
    riders,
    segments,
    teamStrategies: Array.from({ length: teamCount }, (_, teamIndex) => ({
      teamId: `collective-team-${teamIndex}`,
      objective: "stage_win" as const,
      collectivePosture: "balanced" as const,
      breakawayPolicy: "avoid" as const,
      chasePolicy: "dangerous_breakaway" as const,
      lieutenantRiderId: null,
      dangerPacerRiderId: null,
      protectorRiderId: null,
      breakawayRiderId: null,
      attackOrders: [],
    })),
  };
}

describe("assignAutomaticRaceRoles", () => {
  it("désigne le meilleur sprinteur comme leader / sprinteur sur le plat", () => {
    const input = createDemoSimulationInput("sprint-littoral", 1);
    const oneTeam = input.riders
      .filter((rider) => rider.teamId === input.riders[0].teamId)
      .map((rider) => ({ ...rider, role: "auto" as const }));
    const expectedSprinter = [...oneTeam].sort(
      (first, second) =>
        second.ratings.sprint * 0.62 +
        second.ratings.acceleration * 0.25 +
        second.ratings.flat * 0.13 -
        (first.ratings.sprint * 0.62 +
          first.ratings.acceleration * 0.25 +
          first.ratings.flat * 0.13),
    )[0];
    const resolved = assignAutomaticRaceRoles(oneTeam, input.segments);

    expect(resolved.filter((rider) => rider.role === "leader")).toHaveLength(1);
    expect(
      resolved.filter((rider) => rider.role === "leader_sprinter"),
    ).toHaveLength(1);
    expect(resolved.find((rider) => rider.role === "leader_sprinter")?.id).toBe(
      expectedSprinter?.id,
    );
  });

  it("ne réserve pas de protection au général à un coureur laissé en rôle automatique", () => {
    const input = createDemoSimulationInput("sprint-littoral", 1);
    const oneTeam = input.riders
      .filter((rider) => rider.teamId === input.riders[0].teamId)
      .map((rider, index) => ({
        ...rider,
        role: "auto" as const,
        ratings: {
          ...rider.ratings,
          breakaway: index === 0 ? 100 : 25,
          acceleration: index === 0 ? 55 : rider.ratings.acceleration,
          endurance: index === 0 ? 90 : rider.ratings.endurance,
          flat: index === 0 ? 42 : rider.ratings.flat,
          hills: index === 0 ? 42 : rider.ratings.hills,
          mountain: index === 0 ? 42 : rider.ratings.mountain,
          sprint: index === 0 ? 42 : rider.ratings.sprint,
        },
      }));
    const protectedRider = oneTeam[0];
    const resolved = assignAutomaticRaceRoles(
      oneTeam,
      input.segments,
      input.profileType,
      [
        { riderId: "other-team-leader", elapsedTimeSeconds: 10_000 },
        { riderId: protectedRider.id, elapsedTimeSeconds: 10_420 },
        ...oneTeam.slice(1).map((rider, index) => ({
          riderId: rider.id,
          elapsedTimeSeconds: 11_000 + index,
        })),
      ],
    );
    const resolvedProtectedRider = resolved.find(
      (rider) => rider.id === protectedRider.id,
    );

    expect(resolvedProtectedRider).toMatchObject({
      role: "free_agent",
      generalClassificationProtected: false,
    });
  });

  it("refuse deux leaders dans la même équipe", () => {
    const input = createDemoSimulationInput("sprint-littoral", 1);
    const riders = input.riders
      .slice(0, 2)
      .map((rider) => ({ ...rider, role: "leader" }) as RiderSimulationInput);

    expect(() => assignAutomaticRaceRoles(riders, input.segments)).toThrow(
      "un seul leader",
    );
  });

  it("autorise un leader séparé mais refuse deux objectifs de sprint", () => {
    const input = createDemoSimulationInput("sprint-littoral", 1);
    const teamRiders = input.riders.slice(0, 3).map((rider) => ({
      ...rider,
      teamId: "combined-role-team",
    }));
    const validRiders: RiderSimulationInput[] = [
      { ...teamRiders[0]!, role: "leader_sprinter" },
      { ...teamRiders[1]!, role: "leader" },
      { ...teamRiders[2]!, role: "domestique" },
    ];

    expect(() =>
      assignAutomaticRaceRoles(validRiders, input.segments),
    ).not.toThrow();
    expect(() =>
      assignAutomaticRaceRoles(
        [
          validRiders[0]!,
          { ...validRiders[1]!, role: "sprinter" },
          validRiders[2]!,
        ],
        input.segments,
      ),
    ).toThrow("un seul sprinteur");
  });

  it("refuse deux coureurs protégés dans la même équipe", () => {
    const input = createDemoSimulationInput("collines-ardennes", 1);
    const teamRiders = input.riders.slice(0, 2).map((rider) => ({
      ...rider,
      teamId: "protected-role-team",
      role: "protected_rider" as const,
    }));

    expect(() => assignAutomaticRaceRoles(teamRiders, input.segments)).toThrow(
      "un seul coureur protégé",
    );
  });
});
