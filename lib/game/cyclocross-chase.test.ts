import { describe, expect, it } from "vitest";
import { createCxState, stepCx } from "./cyclocross-engine";
import { CX_LAP_TICKS, CX_SECTOR_TICKS, type CxRider, type CxState } from "./cyclocross-types";

// A0 leads alone. In each chasing team the better finisher rides behind
// the helper, so protecting the first rider by position would be wrong.
const riders: CxRider[] = ["A", "B", "C", "D"].flatMap(teamId => [0, 1].map(i => ({
  id: teamId + i, teamId, name: teamId + i, teamName: teamId, color: "#125",
  ter: 75, rel: 75, flat: 75, hills: 75, mountain: 75, sprint: i ? 88 : 70,
  acceleration: 75, resistance: 75, endurance: 75,
})));

function breakaway(gap = 4) {
  const state = createCxState("prairie", riders);
  state.tick = CX_LAP_TICKS;
  for (const row of state.standings.slice(1)) {
    row.group = 1;
    row.time = gap;
  }
  return state;
}

const row = (state: CxState, id: string) => state.standings.find(s => s.id === id)!;
const workers = (state: CxState) => state.standings.filter(s => s.action === "pull").map(s => s.id).sort();

describe("coordinated cyclocross chases", () => {
  it("uses one helper per interested team and leaves the breakaway's teammate off the front", () => {
    const start = breakaway();
    const next = stepCx(start, {});
    expect(workers(next)).toEqual(["B0", "C0", "D0"]);
    for (const id of workers(next)) {
      expect(row(next, id).protectedBy).toBeUndefined();
      expect(row(next, id)).toMatchObject({ relayCount: 3, relayTeams: 3, relaySaving: 40 });
    }
    expect(row(next, "A1").relayCount).toBeUndefined();
    expect(stepCx(JSON.parse(JSON.stringify(start)), {})).toEqual(next);
  });

  it("respects the DS, skips a team already working and avoids spending exhausted riders", () => {
    const start = breakaway();
    row(start, "D0").energy = 15;
    row(start, "D1").dropping = true;
    const next = stepCx(start, {
      B1: { action: "pull", effort: 70 },
      C0: { action: "manage", effort: 72 },
      C1: { action: "attack", effort: 95, base: { action: "manage", effort: 81 } },
    });
    expect(workers(next)).toEqual(["B1"]);
    expect(row(next, "B1").relaySaving).toBeUndefined();
    expect(row(next, "C0")).toMatchObject({ action: "manage", effort: 72 });
    expect(row(next, "C1")).toMatchObject({ action: "manage", effort: 81 });
  });

  it("avoids chasing a lost cause or a small gap that is already closing", () => {
    expect(workers(stepCx(breakaway(90), {}))).toEqual([]);
    const closing = breakaway(1.6);
    for (const s of closing.standings.slice(1)) s.gapDelta = -0.3;
    expect(workers(stepCx(closing, {}))).toEqual([]);
  });

  it("lets a favourite's team initiate the chase and recruits other teams if the gap grows", () => {
    const start = breakaway(1.7);
    start.riders.find(r => r.id === "B1")!.flat = 95;
    expect(workers(stepCx(start, {}))).toEqual(["B0"]);
    for (const s of start.standings.slice(1)) s.gapDelta = 0.5;
    expect(workers(stepCx(start, {}))).toEqual(["B0", "C0", "D0"]);
  });

  it("joins a visible turn midway through a sector without reading a rival's new order", () => {
    const halfway = breakaway();
    halfway.tick += CX_SECTOR_TICKS / 2;
    const manual = { B0: { action: "pull", effort: 75 } } as const;
    expect(workers(stepCx(halfway, manual))).toEqual(["B0"]);
    Object.assign(row(halfway, "B0"), manual.B0);
    const joined = stepCx(halfway, manual);
    expect(workers(joined)).toEqual(["B0", "C0", "D0"]);
    expect(row(joined, "B0")).toMatchObject({ relayCount: 3, relayTeams: 3 });
    const stopped = stepCx(halfway, { B0: { action: "manage", effort: 75 } });
    expect(workers(stopped)).toEqual(["C0", "D0"]);
    expect(row(stopped, "C0").effort).toBe(row(joined, "C0").effort);
  });

  it("holds the job between decisions and stops immediately on contact or a teammate escaping", () => {
    const chasing = stepCx(breakaway(), {});
    expect(workers(stepCx(chasing, {}))).toEqual(["B0", "C0", "D0"]);
    const teammateAhead = structuredClone(chasing);
    const mate = row(teammateAhead, "B1");
    mate.time = teammateAhead.standings[0].time + 0.1;
    mate.group = 0;
    teammateAhead.standings.sort((a, b) => a.time - b.time);
    expect(workers(stepCx(teammateAhead, {}))).toEqual(["C0", "D0"]);
    for (const s of chasing.standings) {
      s.time = 5;
      s.group = 0;
    }
    expect(workers(stepCx(chasing, {}))).toEqual([]);
  });

  it.each([[0, 30], [1, 18], [2, 18], [3, 30]])(
    "shares less of the extra work on technical sectors (sector %i, %i%% saved)", (sector, saving) => {
      const state = createCxState("prairie", riders.slice(0, 4));
      state.tick = CX_LAP_TICKS + sector * CX_SECTOR_TICKS;
      const next = stepCx(state, {
        A0: { action: "pull", effort: 70 }, A1: { action: "pull", effort: 45 },
        B0: { action: "pull", effort: 70 }, B1: { action: "manage", effort: 70 },
      });
      expect(row(next, "A0")).toMatchObject({ relayCount: 2, relayTeams: 2, relaySaving: saving });
      expect(row(next, "A1").relaySaving).toBeUndefined();
      expect(100 - row(next, "B0").energy).toBeCloseTo(sector === 1 || sector === 2 ? 1.11 : 0.95);
    });
});
