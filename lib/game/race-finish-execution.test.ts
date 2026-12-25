import { describe, expect, it } from "vitest";

import {
  applyChronologicalRoadFinishEffort,
  applyContestedRoadFinishExecution,
  type RoadFinishMode,
} from "./race-simulation";

const leadingGroup = {
  type: "peloton" as const,
  riderIds: ["favorite", "outsider", "spent"],
  gapToLeaderSeconds: 0,
};

const chasers = {
  riderIds: ["strong-chaser"],
  gapToLeaderSeconds: 18,
};

const profileScores = new Map([["favorite", 82], ["outsider", 77], ["spent", 73]]);

describe("execution in a contested road finish", () => {
  it("keeps the better sprinter favored while allowing a close rival to time the launch better", () => {
    let upsets = 0;
    for (let run = 0; run < 256; run++) {
      const scores = new Map([["favorite", 82], ["outsider", 80], ["spent", 75], ["strong-chaser", 85]]);
      applyContestedRoadFinishExecution({
        scores, leadingGroup, profileScores, finishMode: "mass_sprint", seed: `bunch-${run}`,
      });
      if (scores.get("outsider")! > scores.get("favorite")!) upsets++;
      expect(scores.get("strong-chaser")).toBe(85);
      expect(scores.get("spent")).toBe(75);
    }
    expect(upsets).toBeGreaterThan(12);
    expect(upsets).toBeLessThan(128);
  });

  it("gives a close contender a chance without changing the race clock", () => {
    const wins = new Set<string>();
    for (let index = 0; index < 60; index += 1) {
      const scores = new Map([
        ["favorite", 82], ["outsider", 81], ["spent", 72], ["strong-chaser", 95],
      ]);
      applyContestedRoadFinishExecution({ scores, leadingGroup, profileScores, finishMode: "selective", seed: `${index}` });
      const finish = applyChronologicalRoadFinishEffort({
        results: [...scores].map(([riderId, score]) => ({
          riderId, score, elapsedTimeSeconds: riderId === "strong-chaser" ? 3618 : 3600,
        })),
        groups: [leadingGroup, chasers],
        effortGapSecondsByRiderId: new Map(),
      });
      wins.add(finish[0].riderId);
      expect(finish[3]).toMatchObject({ riderId: "strong-chaser", elapsedTimeSeconds: 3618, score: 95 });
      expect(finish[2]).toMatchObject({ riderId: "spent", elapsedTimeSeconds: 3600, score: 72 });
    }
    expect(wins).toEqual(new Set(["favorite", "outsider"]));
  });

  it("leaves a dominant favorite or a lone escape untouched", () => {
    const baseline = [["favorite", 90], ["outsider", 82], ["spent", 61]] as const;
    for (const group of [leadingGroup, { ...leadingGroup, type: "breakaway" as const, riderIds: ["favorite"] }]) {
      const scores = new Map<string, number>(baseline);
      applyContestedRoadFinishExecution({ scores, leadingGroup: group, profileScores, finishMode: "selective", seed: "dominant" });
      expect([...scores]).toEqual(baseline);
    }
  });

  it.each<RoadFinishMode>(["selective", "reduced_sprint"])(
    "keeps the existing order when a %s suits only one rider",
    (finishMode) => {
      const scores = new Map([["favorite", 82], ["outsider", 81]]);
      applyContestedRoadFinishExecution({
        scores,
        leadingGroup,
        profileScores: new Map([["favorite", 80], ["outsider", 65]]),
        finishMode,
        seed: "only-one-specialist",
      });
      expect([...scores]).toEqual([["favorite", 82], ["outsider", 81]]);
    },
  );

  it("does not promote a rider outside the course's profile window when contenders fluctuate", () => {
    const group = { ...leadingGroup, riderIds: [...leadingGroup.riderIds, "out-of-profile"] };
    const abilities = new Map([...profileScores, ["out-of-profile", 68]]);
    for (let index = 0; index < 60; index += 1) {
      const scores = new Map([["favorite", 82], ["outsider", 81.5], ["out-of-profile", 81.4]]);
      applyContestedRoadFinishExecution({
        scores,
        leadingGroup: group,
        profileScores: abilities,
        finishMode: "reduced_sprint",
        seed: `${index}`,
      });
      expect(scores.get("out-of-profile")).toBe(81.4);
      expect(scores.get("favorite")!).toBeGreaterThan(81.4);
      expect(scores.get("outsider")!).toBeGreaterThan(81.4);
    }
  });

  it.each<RoadFinishMode>(["mass_sprint", "reduced_sprint", "selective"])(
    "is reproducible per rider regardless of traversal order in %s",
    (finishMode) => {
      const first = new Map([["favorite", 81], ["outsider", 80]]);
      const second = new Map([...first].reverse());
      applyContestedRoadFinishExecution({ scores: first, leadingGroup, profileScores, finishMode, seed: "same-race" });
      applyContestedRoadFinishExecution({
        scores: second,
        leadingGroup: { ...leadingGroup, riderIds: [...leadingGroup.riderIds].reverse() },
        profileScores,
        finishMode,
        seed: "same-race",
      });
      expect(first).toEqual(second);
      expect(first.get("favorite")! - 81).toBeLessThanOrEqual(finishMode === "selective" ? 5 : 3.5);
    },
  );
});
