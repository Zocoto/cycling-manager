import { describe, expect, it } from "vitest";
import { createCxState, cxAffinity, cxMaxEffort, cxPoints, stepCx } from "./cyclocross-engine";
import {
  CX_DURATION_MS, CX_TICKS, cxRatings,
  type CxAction, type CxCourse, type CxOrders, type CxRider, type CxState,
} from "./cyclocross-types";

const field: CxRider[] = Array.from({ length: 10 }, (_, i) => ({
  id: String(i), name: `Coureur ${i}`, teamId: `team-${Math.floor(i / 2)}`, teamName: "CX", color: "#125",
  ter: 75, rel: 75, flat: 75, hills: 75, mountain: 75, sprint: 75, acceleration: 75, resistance: 75, endurance: 75,
}));

function command(action: CxAction, effort = 70) { return { action, effort }; }
const steady: CxOrders = Object.fromEntries(field.map(({ id }) => [id, command("manage")]));
function rank(state: CxState, id = "0") { return state.standings.find((s) => s.id === id)!; }
function finish(start: CxState, orders: CxOrders = {}) {
  let state = start;
  for (let t = start.tick; t < CX_TICKS; t++) state = stepCx(state, orders);
  return state;
}

describe("private CX simulation", () => {
  it("uses independent road-derived ratings and course affinities", () => {
    expect(cxRatings({ cobbles: 81, downhill: 70, resistance: 80, hills: 88, acceleration: 77, prologue: 60 }))
      .toEqual({ ter: 80, rel: 75 });
    const r0 = { cobbles: 70, downhill: 70, resistance: 70, hills: 70, acceleration: 70, prologue: 70 };
    expect(cxRatings({ ...r0, cobbles: 80 }).ter - cxRatings(r0).ter).toBe(7);
    const r = field[0];
    expect(cxAffinity("prairie", { ...r, rel: 85 })).toBeCloseTo(79);
    expect(cxAffinity("forest", { ...r, ter: 85 })).toBeCloseTo(80);
    expect(cxAffinity("hills", { ...r, hills: 85 })).toBeCloseTo(78);
  });

  it.each(["prairie", "forest", "hills"] as const)("finishes %s in 96 independent, replayable AI ticks", (course) => {
    const original = JSON.stringify(field);
    const start = createCxState(course, field);
    const snapshot = JSON.stringify(start);
    let state = start;
    for (let t = 0; t < 45; t++) state = stepCx(state, {});
    const resumed = finish(JSON.parse(JSON.stringify(state)));
    expect(resumed).toEqual(finish(start));
    expect(resumed.standings).toEqual(finish(createCxState(course, [...field].reverse())).standings);
    expect(resumed.tick).toBe(96);
    expect(CX_DURATION_MS).toBe(8 * 60 * 1000);
    expect(stepCx(resumed, steady)).toBe(resumed);
    expect(JSON.stringify(start)).toBe(snapshot);
    expect(JSON.stringify(field)).toBe(original);
    expect(resumed.standings.map(({ time }) => time)).toEqual(resumed.standings.map(({ time }) => time).sort((a, b) => a - b));
    expect(resumed.standings.every((s) => s.energy >= 0 && s.energy < 100 && s.effort >= 0 && s.effort <= 100)).toBe(true);
    expect(resumed.news).toContain(resumed.riders.find((r) => r.id === resumed.standings[0].id)!.name);
  });

  it("races with one team, allows handing over only one rider, and preserves finished standings", () => {
    const start = createCxState("forest", field.slice(0, 2));
    const mixed = stepCx(start, { "0": command("manage", 60) });
    expect(rank(mixed).effort).toBe(60);
    expect(rank(mixed, "1").effort).toBeGreaterThan(0);
    expect(finish(mixed).standings).toHaveLength(2);
    expect([0, 1, 2, 3, 10, 11].map(cxPoints)).toEqual([0, 25, 18, 15, 1, 0]);
  });

  it("resolves attacks simultaneously, with no advantage from order insertion sequence", () => {
    const start = createCxState("prairie", field);
    const plans = { ...steady, "0": command("attack", 90), "1": command("follow"), "2": { ...command("follow"), targetId: "0" } };
    const next = stepCx(start, plans);
    expect(next).toEqual(stepCx(start, Object.fromEntries(Object.entries(plans).reverse())));
    expect(rank(next).action).toBe("attack");
    expect(rank(next, "1").action).toBe("manage"); // no target selected
    expect(rank(next, "2").action).toBe("follow");
    expect(rank(next, "2").time).toBeLessThan(rank(next, "1").time);
    rank(start, "2").time = 3.01;
    expect(rank(stepCx(start, plans), "2").action).toBe("manage");
  });

  it("limits each rider to one attack per sector and resets at the next sector", () => {
    const plans = { ...steady, "0": command("attack", 90) };
    let state = createCxState("prairie", field);
    const actions = [];
    for (let t = 0; t < 5; t++) {
      state = stepCx(state, plans);
      actions.push(rank(state).action);
    }
    expect(actions).toEqual(["attack", "manage", "manage", "manage", "attack"]);
  });

  it("limits counterattacks by the rival's effort and the follower's own traffic", () => {
    function response(attack: number, placed: boolean) {
      const state = { ...createCxState("forest", field), tick: 4 };
      rank(state, "9").placed = placed;
      return rank(stepCx(state, { ...steady, "0": command("attack", attack), "9": { ...command("follow", 80), targetId: "0" } }), "9");
    }
    expect(response(80, true).time).toBeLessThan(response(80, false).time);
    expect(response(80, true).time).toBeLessThan(response(40, true).time);
  });

  it("prepares entry into the next narrow sector and clears placement afterwards", () => {
    const start = { ...createCxState("forest", field), tick: 3 };
    rank(start, "9").time = 1; // still behind the group when it reaches the bottleneck
    const state = stepCx(start, { ...steady, "9": command("place", 75) });
    expect(rank(state, "9")).toMatchObject({ placed: true, prepared: false });
    const without = structuredClone(state);
    rank(without, "9").placed = false;
    const after = stepCx(state, steady);
    expect(rank(after, "9").time).toBeLessThan(rank(stepCx(without, steady), "9").time);
    expect(rank(stepCx({ ...after, tick: 7 }, steady), "9").placed).toBe(false);
  });

  it("lets another team take a wheel, with a larger draft effect in the open", () => {
    const bonus = (tick: number) => {
      const start = { ...createCxState("prairie", field), tick };
      return rank(stepCx(start, steady), "2").time
        - rank(stepCx(start, { ...steady, "0": command("pull", 80) }), "2").time;
    };
    expect(bonus(0)).toBeGreaterThan(bonus(4));
    expect(bonus(4)).toBeGreaterThan(0);
  });

  it("limits launch and protection to a nearby teammate and prevents reciprocal protection", () => {
    const start = createCxState("prairie", field);
    const alone = stepCx(start, steady);
    const protectedState = stepCx(start, { ...steady, "1": command("protect", 80) });
    expect(rank(protectedState).energy).toBeGreaterThan(rank(alone).energy);
    expect(rank(protectedState, "1").energy).toBeLessThan(rank(alone, "1").energy);
    expect(rank(protectedState, "2").energy).toEqual(rank(alone, "2").energy);
    const mutual = stepCx(start, { ...steady, "0": command("protect"), "1": command("protect") });
    expect(mutual).toEqual(alone);
    expect(rank(stepCx(start, { ...steady, "1": command("launch") })).time).toBeLessThan(rank(alone).time);
    rank(start, "1").time = 4;
    expect(rank(stepCx(start, { ...steady, "1": command("protect") }), "1").action).toBe("manage");
    expect(rank(stepCx(start, { ...steady, "1": command("launch") }), "1").action).toBe("manage");
    rank(start, "1").time = 5.01;
    expect(rank(stepCx(start, { ...steady, "1": command("launch") }), "1").action).toBe("manage");
  });

  it("links speed and cost to effort, bounds both ends, and respects the affordable limit", () => {
    const start = createCxState("prairie", field);
    const run = (effort: number) => rank(stepCx(start, { ...steady, "0": command("pull", effort) }));
    expect(run(-12)).toMatchObject({ energy: 100, effort: 0 });
    expect(run(111)).toEqual(run(100));
    expect(run(85).time).toBeLessThan(run(60).time);
    expect(run(85).energy).toBeLessThan(run(60).energy);
    rank(start).energy = 0.3;
    const max = cxMaxEffort("pull", 0.3, field[0], rank(start), start.tick);
    expect(max).toBeGreaterThan(0);
    expect(max).toBeLessThan(70);
    expect(run(100).effort).toBe(max);
    expect(run(100).energy).toBeGreaterThanOrEqual(0);
    rank(start).energy = 0;
    expect(run(100).effort).toBe(0);
  });

  it("punishes all-out attacks without making AI omniscient", () => {
    const start = createCxState("hills", field);
    const automatic = finish(start);
    const exhausted = finish(start, { "0": command("attack", 100) });
    expect(rank(exhausted).time).toBeGreaterThan(rank(automatic).time);
    const baseline = rank(stepCx(start, {}), "1");
    const changed = rank(stepCx(start, { "9": command("manage", 60) }), "1");
    // The bunch's pace is shared. Only the decision must be independent.
    expect(changed).toMatchObject({action: baseline.action, effort: baseline.effort, energy: baseline.energy});
  });
});

describe("individual attributes with TER and REL held fixed", () => {
  function observe(patch: Partial<CxRider>, tick: number, action: CxAction = "manage", previous: CxAction = "manage",
    energy = 100, course: CxCourse = "prairie") {
    const start = createCxState(course, [{ ...field[0], ...patch }, field[1]]);
    start.tick = tick;
    Object.assign(rank(start), { action: previous, effort: 70, energy });
    return rank(stepCx(start, { ...steady, "0": command(action, 70) }));
  }

  it("uses acceleration directly on bursts and accelerations out of corners", () => {
    const high = { acceleration: 90 };
    expect(observe(high, 0).time).toBe(observe({}, 0).time);
    const gap = observe({}, 0, "attack").time - observe({ acceleration: 85 }, 0, "attack").time;
    expect(gap).toBeGreaterThan(0.2);
    expect(gap).toBeLessThan(0.4);
    expect(observe(high, 12).time).toBeLessThan(observe({}, 12).time);
  });

  it("keeps full-effort finishes distinct even between two elite sprinters", () => {
    const finishTime = (sprint: number) => {
      const start = createCxState("prairie", [{ ...field[0], sprint }]);
      start.tick = 95;
      return rank(stepCx(start, { "0": command("sprint", 100) })).time;
    };
    expect(finishTime(95)).toBeGreaterThan(1);
    expect(finishTime(95)).toBeLessThan(finishTime(85));
  });

  it("rewards resistance when recovering between attacks but never refills while pulling", () => {
    const reserve = (resistance: number, action: CxAction) => {
      const start = createCxState("forest", [{ ...field[0], resistance }]);
      rank(start).kick = 30;
      return rank(stepCx(start, { "0": command(action) })).kick!;
    };
    expect(reserve(85, "manage")).toBeGreaterThan(reserve(75, "manage"));
    expect(reserve(85, "pull")).toBeLessThan(30);
    expect(reserve(85, "attack")).toBe(reserve(75, "attack"));
  });

  it("charges for holding a stronger rider in mud only while the riders are together", () => {
    const hold = (ter: number, separated = false) => {
      let state = createCxState("forest", [{ ...field[0], ter }, field[1]]);
      state.tick = 4;
      if (separated) Object.assign(rank(state, "1"), { group: 1, time: 4 });
      for (let t = 0; t < 4; t++) {
        state = stepCx(state, { "0": command("manage", 85), "1": command("manage", 85) });
      }
      return rank(state, "1");
    };
    const even = hold(75), tough = hold(82);
    expect(tough.group).toBe(0);
    expect(tough.time).toBeLessThan(even.time);
    expect(tough.energy).toBeLessThan(even.energy);
    expect(tough.kick).toBeLessThanOrEqual(tough.energy);
    expect(hold(82, true).energy).toBe(even.energy);
  });

  it("gives sprint a larger effect in the last ten seconds", () => {
    const gain = (tick: number) => observe({}, tick).time - observe({ sprint: 90 }, tick).time;
    expect(gain(94)).toBeGreaterThan(gain(93));
    expect(gain(95)).toBeGreaterThan(gain(93));
  });

  it("rewards VAL and MON on slopes, PLA on grass and TER in the mud", () => {
    for (const [stat, tick] of [["hills", 8], ["mountain", 8], ["flat", 0], ["ter", 4], ["rel", 12]] as const) {
      const gain = (t: number) => observe({}, t).time - observe({ [stat]: 90 }, t).time;
      expect(gain(tick)).toBeGreaterThan(gain((tick + 4) % 16));
    }
  });

  it("uses endurance to save energy on ordinary riding, particularly late in a race", () => {
    const saved = (tick: number) => observe({ endurance: 90 }, tick).energy - observe({}, tick).energy;
    expect(saved(0)).toBeGreaterThan(0);
    expect(saved(95)).toBeGreaterThan(saved(0));
  });

  it("uses resistance on repeated intense efforts and on the time penalty from fatigue", () => {
    const high = { resistance: 90 };
    const saved = (previous: CxAction) => observe(high, 0, "attack", previous).energy - observe({}, 0, "attack", previous).energy;
    expect(observe(high, 0).energy).toBe(observe({}, 0).energy);
    expect(saved("manage")).toBeGreaterThan(0);
    expect(saved("attack")).toBeGreaterThan(saved("manage"));
    expect(observe(high, 0, "manage", "manage", 5).time).toBeLessThan(observe({}, 0, "manage", "manage", 5).time);
  });
});
