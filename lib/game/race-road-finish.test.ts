import { describe, expect, it } from "vitest";

import {
  buildRoadFinishPlan,
  getFinalReplayFrame,
  getRoadFinishFrame,
  ROAD_FINISH_LINE_PCT,
} from "./race-finish-visual";

const rider = (rank: number, gapToWinnerSeconds = 0) => ({
  rank, gapToWinnerSeconds, status: "finished", riderId: `r-${rank}`,
});

describe("caméra fixe des arrivées sur route", () => {
  it("conserve l’ordre officiel, même quand les ex æquo empiètent sur la seconde suivante", () => {
    const results = [...Array.from({ length: 10 }, (_, i) => rider(i + 1)), rider(12, 1),
      { ...rider(13), status: "did_not_finish" }, { ...rider(14), rank: null }].reverse();
    const before = JSON.stringify(results);
    const plan = buildRoadFinishPlan(results);
    expect(plan.riders.map(r => r.rank)).toEqual([1,2,3,4,5,6,7,8,9,10,12]);
    expect(plan.crossings.get("r-12")).toBe(1600);
    expect(JSON.stringify(results)).toBe(before);
  });

  it("synchronise le passage du pneu, le rang et la sortie sans arrêt sur la ligne", () => {
    const plan = buildRoadFinishPlan([rider(1),rider(2),rider(3, 10),rider(4, 137)]);
    for (const crossing of plan.crossings.values()) {
      const frame = (ms: number) => getRoadFinishFrame(80, 0, ms, crossing);
      expect(getRoadFinishFrame(100, 1, 0, crossing).x).toBeLessThan(ROAD_FINISH_LINE_PCT);
      if (crossing > 0) {
        expect(frame(crossing - 1).x).toBeLessThan(ROAD_FINISH_LINE_PCT);
        expect(frame(crossing - 1).crossed).toBe(false);
      }
      expect(frame(crossing)).toMatchObject({ x: ROAD_FINISH_LINE_PCT, crossed: true, exited: false });
      const xs = [500, 300, 150, 100, 25, 0].map(m => getRoadFinishFrame(80, m, 0, crossing).x);
      expect(xs).toEqual([...xs].sort((a,b) => a-b));
      expect(frame(crossing + 1).x).toBeGreaterThan(ROAD_FINISH_LINE_PCT);
      expect(frame(crossing + 1200).x).toBeGreaterThan(100);
      expect(frame(plan.durationMs).exited).toBe(true);
    }
    for (let ms = 0; ms <= plan.durationMs; ms += 33) {
      const positions = [...plan.crossings.values()].map(t => getRoadFinishFrame(80, 0, ms, t).x);
      expect(positions).toEqual([...positions].sort((a,b) => b - a));
    }
  });

  it("borne les attentes entre groupes et laisse le dernier vélo sortir", () => {
    const plan = buildRoadFinishPlan(Array.from({ length: 32 }, (_, i) => rider(i + 1, i * 90)));
    expect(plan.durationMs).toBeLessThanOrEqual(11_000);
    expect(plan.durationMs - plan.crossings.get("r-32")!).toBe(2000);
    expect(buildRoadFinishPlan([rider(1)]).durationMs).toBe(2000);
  });

  it("préserve le plan fixe même en accéléré et après pause", () => {
    const base = { startedWithMeters: 100, finalSegmentMeters: 4000, playbackSpeed: 128,
      approachDurationMs: 270_000, lastKilometerDurationMs: 90_000,
      roadCamera: true, finishPassageDurationMs: 3600 };
    expect(getFinalReplayFrame({ ...base, elapsedMs: 700 }).metersRemaining).toBeCloseTo(50);
    expect(getFinalReplayFrame({ ...base, elapsedMs: 1400 }).metersRemaining).toBe(0);
    const halfway = getFinalReplayFrame({ ...base, elapsedMs: 3200 });
    expect(halfway.finishPassageProgress).toBeCloseTo(.5);
    expect(getFinalReplayFrame({ ...base, startedWithMeters: 0, playbackSpeed: 4,
      startedWithPassageProgress: halfway.finishPassageProgress, elapsedMs: 1800 }).complete).toBe(true);
  });
});
