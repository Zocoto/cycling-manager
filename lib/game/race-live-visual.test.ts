import { describe, expect, it } from "vitest";

import type {
  RacePrimeResult,
  RaceTimelineSnapshot,
  StageSimulationResult,
} from "@/lib/game/race-simulation";
import {
  applyRaceVisualFrame,
  getLiveRoadPosition,
  getRaceVisualFrameAtProgress,
  getRaceVisualFrameForSegment,
  getRaceVisualTimeline,
  getVisiblePrimeClassification,
} from "@/lib/game/race-live-visual";

const officialTimeline: RaceTimelineSnapshot[] = [
  {
    segmentNumber: 1,
    completedDistanceKm: 10,
    groups: [],
    incidents: [],
    abandonments: [],
    commentary: ["Départ"],
  },
  {
    segmentNumber: 2,
    completedDistanceKm: 20,
    groups: [],
    incidents: [],
    abandonments: [],
    commentary: ["Arrivée"],
  },
];

function buildSimulation(
  overrides: Partial<StageSimulationResult> = {},
): StageSimulationResult {
  return {
    stageId: "stage-1",
    seed: "seed",
    resolvedRiders: [],
    timeline: officialTimeline,
    results: [],
    primes: [],
    mountainPoints: {},
    sprintPoints: {},
    ...overrides,
  };
}

describe("intermediate classifications", () => {
  const mountain: RacePrimeResult = {
    segmentNumber: 1, prime: { type: "mountain", category: "2", pointsScale: [5] }, classification: [],
  };
  const sprint: RacePrimeResult = {
    segmentNumber: 2, prime: { type: "intermediate_sprint", category: null, pointsScale: [10] }, classification: [],
  };

  function at(seconds: number, firstSectorKm = 10) {
    // A 120 km live stage lasts 20 minutes, or 10 seconds per kilometre.
    const timeline = [firstSectorKm, firstSectorKm + 10, 120].map(completedDistanceKm => ({ completedDistanceKm }));
    const progress = seconds / 1_200;
    const position = getLiveRoadPosition(timeline, progress)!;
    const segmentIndex = position.sourceTimelineIndex;
    const primes = [mountain, sprint];
    return getVisiblePrimeClassification(
      primes[segmentIndex] ?? null, primes[segmentIndex - 1] ?? null, position.progress,
      { timeline, segmentIndex, progress, durationMinutes: 20 },
    );
  }

  it("shows each GPM and sprint for eight seconds, with no second appearance in the next sector", () => {
    for (const [result, start] of [[mountain, 64], [sprint, 164]] as const) {
      expect(at(start - 0.25)).toBeNull();
      expect(at(start + 0.25)).toBe(result);
      expect(at(start + 7.75)).toBe(result);
      expect(at(start + 8)).toBeNull();
      expect(at(start + 36)).toBeNull();
    }
  });

  it("carries only the remaining time into the next sector on a short climb", () => {
    expect(at(10, 1)).toBe(mountain);
    expect(at(14.25, 1)).toBe(mountain);
    expect(at(14.4, 1)).toBeNull();
  });

  it("preserves the original replay window", () => {
    expect(getVisiblePrimeClassification(sprint, mountain, 0.46, null)).toBe(mountain);
    expect(getVisiblePrimeClassification(sprint, mountain, 0.5, null)).toBeNull();
    expect(getVisiblePrimeClassification(sprint, mountain, 0.64, null)).toBe(sprint);
  });
});

describe("race live visual timeline", () => {
  it("uses the full 4 km sprint in a 144 km live stage, independently of the frame count", () => {
    const timeline = Array.from({ length: 15 }, (_, index) => ({
      completedDistanceKm: Math.min(144, (index + 1) * 10),
    }));
    const frames = Array.from({ length: 72 }, (_, index) => ({
      completedDistanceKm: (index + 1) * 2, groups: [],
      sourceTimelineIndex: Math.floor(index / 5), segmentNumber: Math.floor(index / 5) + 1,
    }));
    for (const [seconds, segment, km, fraction] of [
      [0, 1, 0, 0], [500, 6, 50, 0], [590, 6, 59, 0.9], [600, 7, 60, 0],
      [1399, 14, 139.9, 0.99], [1400, 15, 140, 0], [1410, 15, 141, 0.25],
      [1439, 15, 143.9, 0.975], [1440, 15, 144, 1],
    ]) {
      const position = getLiveRoadPosition(timeline, seconds / 1440)!;
      expect(position.sourceTimelineIndex).toBe(segment - 1);
      expect(position.progress).toBeCloseTo(fraction, 8);
      const frame = getRaceVisualFrameForSegment({ timeline: frames, ...position })!;
      expect(frame.segmentNumber).toBe(segment);
      expect(frame.completedDistanceKm).toBeCloseTo(km, 8);
    }
  });

  it("bounds single-sector stages and falls back for missing distances", () => {
    expect(getLiveRoadPosition([], 0)).toBeNull();
    expect(getLiveRoadPosition([{ completedDistanceKm: 0 }], 1)).toBeNull();
    const timeline = [{ completedDistanceKm: 12 }];
    expect(getLiveRoadPosition(timeline, -1)?.progress).toBe(0);
    expect(getLiveRoadPosition(timeline, 0.25)?.progress).toBe(0.25);
    expect(getLiveRoadPosition(timeline, 1.1)?.progress).toBe(1);
  });

  it("starts a real-time replay at the sector entrance instead of jumping to its first recorded tick", () => {
    const frames = officialTimeline.map((snapshot, sourceTimelineIndex) => ({...snapshot,sourceTimelineIndex}));
    expect(getRaceVisualFrameForSegment({timeline:frames,sourceTimelineIndex:0,progress:0,segmentStartDistanceKm:0})?.completedDistanceKm).toBe(0);
    expect(getRaceVisualFrameForSegment({timeline:frames,sourceTimelineIndex:0,progress:0.5,segmentStartDistanceKm:0})?.completedDistanceKm).toBe(5);
    expect(getRaceVisualFrameForSegment({timeline:frames,sourceTimelineIndex:1,progress:0,segmentStartDistanceKm:10})?.completedDistanceKm).toBe(10);
    expect(getRaceVisualFrameForSegment({timeline:frames,sourceTimelineIndex:1,progress:0.5,segmentStartDistanceKm:10})?.completedDistanceKm).toBe(15);
    expect(getRaceVisualFrameForSegment({timeline:frames,sourceTimelineIndex:1,progress:1,segmentStartDistanceKm:10})?.completedDistanceKm).toBe(20);
    expect(frames.map(frame=>frame.completedDistanceKm)).toEqual([10,20]);
  });
  it("falls back to official snapshots for simulations saved before visual frames", () => {
    const frames = getRaceVisualTimeline(buildSimulation());

    expect(frames).toHaveLength(2);
    expect(frames.map((frame) => frame.sourceTimelineIndex)).toEqual([0, 1]);
    expect(frames.map((frame) => frame.completedDistanceKm)).toEqual([10, 20]);
  });

  it("normalise aussi les anciens replays selon leur position autour du peloton", () => {
    const snapshot: RaceTimelineSnapshot = {
      segmentNumber: 8,
      completedDistanceKm: 80,
      groups: [
        {
          id: "old-dropped-ahead",
          label: "Groupe attardé",
          type: "dropped",
          riderIds: ["front-1"],
          gapToLeaderSeconds: 0,
          averageEnergy: 50,
        },
        {
          id: "old-chase-ahead",
          label: "Groupe de chasse",
          type: "chase",
          riderIds: ["front-2"],
          gapToLeaderSeconds: 15,
          averageEnergy: 55,
        },
        {
          id: "peloton",
          label: "Peloton",
          type: "peloton",
          riderIds: ["main-1", "main-2"],
          gapToLeaderSeconds: 30,
          averageEnergy: 60,
        },
        {
          id: "old-crash-behind",
          label: "Piégés par une chute",
          type: "chase",
          riderIds: ["rear-1"],
          gapToLeaderSeconds: 50,
          averageEnergy: 35,
        },
      ],
      incidents: [],
      abandonments: [],
      commentary: [],
    };

    const [frame] = getRaceVisualTimeline(
      buildSimulation({ timeline: [snapshot] }),
    );

    expect(frame.groups.map((group) => [group.label, group.type])).toEqual([
      ["Échappée E1", "breakaway"],
      ["Échappée E2", "breakaway"],
      ["Peloton", "peloton"],
      ["Attardés A1", "dropped"],
    ]);
  });

  it("ne fusionne jamais deux groupes réellement séparés dans la vue live", () => {
    const snapshot: RaceTimelineSnapshot = {
      segmentNumber: 20,
      completedDistanceKm: 200,
      groups: [
        {
          id: "peloton",
          label: "Peloton",
          type: "peloton",
          riderIds: ["leader"],
          gapToLeaderSeconds: 0,
          elapsedTimeSeconds: 10_000,
          averageEnergy: 45,
        },
        {
          id: "dropped-paiva-solofo",
          label: "Groupe attardé",
          type: "dropped",
          riderIds: ["paiva", "solofo"],
          gapToLeaderSeconds: 42,
          elapsedTimeSeconds: 10_042,
          averageEnergy: 18,
        },
        {
          id: "dropped-pursuers",
          label: "Groupe attardé 2",
          type: "dropped",
          riderIds: ["poursuivant-a", "poursuivant-b"],
          gapToLeaderSeconds: 47,
          elapsedTimeSeconds: 10_047,
          averageEnergy: 16,
        },
      ],
      incidents: [],
      abandonments: [],
      commentary: [],
    };

    const [frame] = getRaceVisualTimeline(
      buildSimulation({ timeline: [snapshot] }),
    );

    expect(frame.groups).toHaveLength(3);
    expect(frame.groups.map((group) => group.gapToLeaderSeconds)).toEqual([
      0, 42, 47,
    ]);
  });

  it("interpolates high-frequency frames globally and inside an authored segment", () => {
    const frames = [
      { ...officialTimeline[0], sourceTimelineIndex: 0, completedDistanceKm: 2 },
      { ...officialTimeline[0], sourceTimelineIndex: 0, completedDistanceKm: 4 },
      { ...officialTimeline[1], sourceTimelineIndex: 1, completedDistanceKm: 12 },
      { ...officialTimeline[1], sourceTimelineIndex: 1, completedDistanceKm: 14 },
    ];

    expect(getRaceVisualFrameAtProgress(frames, 0.3)?.completedDistanceKm).toBeCloseTo(3.8);
    expect(
      getRaceVisualFrameForSegment({
        timeline: frames,
        sourceTimelineIndex: 1,
        progress: 0.75,
      })?.completedDistanceKm,
    ).toBeCloseTo(13.5);
  });

  it("stabilise le croisement d'un coureur isolé avec un groupe retardé", () => {
    const leader = {
      id: "peloton",
      label: "Peloton",
      type: "peloton" as const,
      riderIds: ["leader"],
      gapToLeaderSeconds: 0,
      averageEnergy: 70,
    };
    const murrayAt120 = {
      id: "dropped-murray",
      label: "Groupe attardé",
      type: "dropped" as const,
      riderIds: ["murray"],
      gapToLeaderSeconds: 211,
      averageEnergy: 60,
    };
    const delayedAt120 = {
      id: "dropped-delayed-pack",
      label: "Groupe retardé",
      type: "dropped" as const,
      riderIds: ["rider-1", "rider-2"],
      gapToLeaderSeconds: 280,
      averageEnergy: 55,
    };
    const timeline: RaceTimelineSnapshot[] = [
      {
        segmentNumber: 12,
        completedDistanceKm: 120,
        groups: [leader, murrayAt120, delayedAt120],
        incidents: [],
        abandonments: [],
        commentary: [],
      },
      {
        segmentNumber: 13,
        completedDistanceKm: 130,
        groups: [
          leader,
          { ...delayedAt120, gapToLeaderSeconds: 199 },
          { ...murrayAt120, gapToLeaderSeconds: 214 },
        ],
        incidents: [],
        abandonments: [],
        commentary: [],
      },
    ];
    const rawVisualFrame = {
      segmentNumber: 13,
      completedDistanceKm: 122,
      sourceTimelineIndex: 1,
      groups: [
        leader,
        { ...delayedAt120, gapToLeaderSeconds: 267 },
        { ...murrayAt120, gapToLeaderSeconds: 272 },
      ],
    };
    const nearCatchVisualFrame = {
      ...rawVisualFrame,
      completedDistanceKm: 128,
      groups: [
        leader,
        { ...delayedAt120, gapToLeaderSeconds: 223 },
        { ...murrayAt120, gapToLeaderSeconds: 229 },
      ],
    };
    const simulation = buildSimulation({
      timeline,
      visualTimeline: [rawVisualFrame, nearCatchVisualFrame],
    });

    const [stabilized, caught] = getRaceVisualTimeline(simulation);

    expect(
      stabilized.groups.find((group) => group.riderIds.includes("murray"))
        ?.gapToLeaderSeconds,
    ).toBeCloseTo(211.6);
    expect(
      stabilized.groups.find((group) => group.riderIds.includes("rider-1"))
        ?.gapToLeaderSeconds,
    ).toBeCloseTo(263.8);
    expect(stabilized.groups.map((group) => group.id)).toEqual([
      "peloton",
      "dropped-murray",
      "dropped-delayed-pack",
    ]);
    expect(caught.groups).toHaveLength(2);
    expect(caught.groups[1]?.riderIds).toEqual(
      expect.arrayContaining(["murray", "rider-1", "rider-2"]),
    );
    expect(rawVisualFrame.groups[2]?.gapToLeaderSeconds).toBe(272);
  });

  it("interpole un recollage vers un groupe final renommé sans téléportation ni doublon", () => {
    const leaderGroup = {
      id: "peloton",
      label: "Peloton",
      type: "peloton" as const,
      riderIds: ["leader", "stable-front"],
      gapToLeaderSeconds: 0,
      averageEnergy: 70,
    };
    const delayedGroup = {
      id: "dropped-papandreou",
      label: "Groupe retardé",
      type: "dropped" as const,
      riderIds: ["papandreou", "stable-delayed"],
      gapToLeaderSeconds: 19,
      averageEnergy: 52,
    };
    const finalLeaderGroup = {
      id: "finish-group-1",
      label: "Groupe de tête",
      type: "peloton" as const,
      riderIds: ["leader", "stable-front", "papandreou"],
      gapToLeaderSeconds: 0,
      averageEnergy: 57,
    };
    const finalDelayedGroup = {
      id: "finish-group-2",
      label: "Groupe retardé",
      type: "dropped" as const,
      riderIds: ["stable-delayed"],
      gapToLeaderSeconds: 19,
      averageEnergy: 48,
    };
    const timeline: RaceTimelineSnapshot[] = [
      {
        segmentNumber: 14,
        completedDistanceKm: 155,
        groups: [leaderGroup, delayedGroup],
        incidents: [],
        abandonments: [],
        commentary: [],
      },
      {
        segmentNumber: 15,
        completedDistanceKm: 170,
        groups: [finalLeaderGroup, finalDelayedGroup],
        incidents: [],
        abandonments: [],
        commentary: [],
      },
    ];
    const earlyFrame = {
      segmentNumber: 15,
      completedDistanceKm: 158,
      sourceTimelineIndex: 1,
      groups: [leaderGroup, delayedGroup],
    };
    const lateFrame = {
      segmentNumber: 15,
      completedDistanceKm: 167,
      sourceTimelineIndex: 1,
      groups: [leaderGroup, delayedGroup],
    };
    const staleFinishFrame = {
      segmentNumber: 15,
      completedDistanceKm: 170,
      sourceTimelineIndex: 1,
      groups: [leaderGroup, delayedGroup],
    };

    const frames = getRaceVisualTimeline(
      buildSimulation({
        timeline,
        visualTimeline: [earlyFrame, lateFrame, staleFinishFrame],
      }),
    );

    const papandreouEarly = frames[0]?.groups.find((group) =>
      group.riderIds.includes("papandreou"),
    );
    const papandreouLate = frames[1]?.groups.find((group) =>
      group.riderIds.includes("papandreou"),
    );
    expect(papandreouEarly?.type).toBe("dropped");
    expect(papandreouEarly?.label).toMatch(/^Attardés A\d+$/);
    expect(papandreouEarly?.gapToLeaderSeconds).toBeCloseTo(15.2);
    expect(papandreouLate?.gapToLeaderSeconds).toBeCloseTo(3.8);

    expect(
      frames[0]?.groups.find((group) =>
        group.riderIds.includes("stable-front"),
      )?.gapToLeaderSeconds,
    ).toBe(0);
    expect(
      frames[1]?.groups.find((group) =>
        group.riderIds.includes("stable-delayed"),
      )?.gapToLeaderSeconds,
    ).toBe(19);

    for (const frame of frames) {
      const riderIds = frame.groups.flatMap((group) => group.riderIds);
      expect(new Set(riderIds).size).toBe(riderIds.length);
    }
    expect(frames[2]?.groups.map((group) => group.label)).toEqual([
      "Peloton",
      "Attardés A1",
    ]);

    // The normalizer must never rewrite the authored replay or official data.
    expect(earlyFrame.groups[1]?.riderIds).toEqual([
      "papandreou",
      "stable-delayed",
    ]);
    expect(earlyFrame.groups[1]?.gapToLeaderSeconds).toBe(19);
    expect(timeline[1]?.groups[0]?.id).toBe("finish-group-1");
    expect(timeline[1]?.groups[0]?.label).toBe("Groupe de tête");
  });

  it("conserve un peloton visuel quand tout le groupe change d'identifiant", () => {
    const escaped = {
      id: "escaped",
      label: "Échappée",
      type: "breakaway" as const,
      riderIds: ["escaped-1", "escaped-2"],
      gapToLeaderSeconds: 0,
      averageEnergy: 70,
    };
    const mainRiderIds = ["main-1", "main-2", "main-3", "main-4"];
    const originalPeloton = {
      id: "peloton-original",
      label: "Peloton",
      type: "peloton" as const,
      riderIds: mainRiderIds,
      gapToLeaderSeconds: 42,
      averageEnergy: 58,
    };
    const renamedPeloton = {
      ...originalPeloton,
      id: "peloton-next-segment",
      gapToLeaderSeconds: 48,
    };
    const rear = {
      id: "rear",
      label: "Groupe attardé",
      type: "dropped" as const,
      riderIds: ["rear-1"],
      gapToLeaderSeconds: 75,
      averageEnergy: 35,
    };
    const timeline: RaceTimelineSnapshot[] = [
      {
        segmentNumber: 10,
        completedDistanceKm: 100,
        groups: [escaped, originalPeloton, rear],
        incidents: [],
        abandonments: [],
        commentary: [],
      },
      {
        segmentNumber: 11,
        completedDistanceKm: 110,
        groups: [escaped, renamedPeloton, rear],
        incidents: [],
        abandonments: [],
        commentary: [],
      },
    ];
    const [frame] = getRaceVisualTimeline(
      buildSimulation({
        timeline,
        visualTimeline: [
          {
            segmentNumber: 11,
            completedDistanceKm: 104,
            sourceTimelineIndex: 1,
            groups: [escaped, originalPeloton, rear],
          },
        ],
      }),
    );

    expect(frame.groups.map((group) => [group.label, group.type])).toEqual([
      ["Échappée E1", "breakaway"],
      ["Peloton", "peloton"],
      ["Attardés A1", "dropped"],
    ]);
    expect(
      frame.groups.find((group) => group.type === "peloton")?.riderIds,
    ).toEqual(mainRiderIds);
  });

  it("interpolates group gaps and tactical pressure without blending rider identities", () => {
    const frames = [
      {
        segmentNumber: 1,
        completedDistanceKm: 2,
        sourceTimelineIndex: 0,
        groups: [
          {
            id: "breakaway",
            label: "Échappée",
            type: "breakaway" as const,
            riderIds: ["rider-1"],
            gapToLeaderSeconds: 40,
            averageEnergy: 80,
          },
        ],
        frontDynamics: {
          breakawayCooperation: 0.4,
          activeRelayRiderIds: ["rider-1"],
          chasePressure: 0.2,
        },
      },
      {
        segmentNumber: 1,
        completedDistanceKm: 4,
        sourceTimelineIndex: 0,
        groups: [
          {
            id: "breakaway",
            label: "Échappée",
            type: "breakaway" as const,
            riderIds: ["rider-2"],
            gapToLeaderSeconds: 20,
            averageEnergy: 70,
          },
        ],
        frontDynamics: {
          breakawayCooperation: 0.8,
          activeRelayRiderIds: ["rider-2"],
          chasePressure: 0.6,
        },
      },
    ];

    const frame = getRaceVisualFrameAtProgress(frames, 0.25);

    expect(frame?.completedDistanceKm).toBeCloseTo(2.5);
    expect(frame?.groups[0]?.gapToLeaderSeconds).toBeCloseTo(35);
    expect(frame?.groups[0]?.averageEnergy).toBeCloseTo(77.5);
    expect(frame?.groups[0]?.riderIds).toEqual(["rider-1"]);
    expect(frame?.frontDynamics?.chasePressure).toBeCloseTo(0.3);
  });

  it("updates only visual fields and preserves official commentary and incidents", () => {
    const incident = {
      id: "incident-1",
      type: "puncture" as const,
      riderIds: ["rider-1"],
      abandonedRiderIds: [],
      label: "Crevaison",
    };
    const snapshot = { ...officialTimeline[0], incidents: [incident] };
    const visual = applyRaceVisualFrame(snapshot, {
      segmentNumber: 1,
      completedDistanceKm: 6,
      groups: [
        {
          id: "peloton",
          label: "Peloton",
          type: "peloton",
          riderIds: ["rider-1"],
          gapToLeaderSeconds: 0,
          averageEnergy: 70,
        },
      ],
      sourceTimelineIndex: 0,
    });

    expect(visual.completedDistanceKm).toBe(6);
    expect(visual.groups[0]?.riderIds).toEqual(["rider-1"]);
    expect(visual.commentary).toEqual(["Départ"]);
    expect(visual.incidents).toEqual([incident]);
  });
});
