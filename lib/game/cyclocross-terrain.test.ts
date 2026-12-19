import { describe, expect, it } from "vitest";
import { createCxState, cxCourseFit, stepCx } from "./cyclocross-engine";
import { cxTerrain, cxTerrainStats } from "./cyclocross-terrain";
import { CX_TICKS, type CxAction, type CxCourse, type CxRider } from "./cyclocross-types";

const rider: CxRider = {
  id: "0", name: "Rider", teamId: "team", teamName: "Team", color: "#125",
  ter: 75, rel: 75, flat: 75, hills: 75, downhill: 75, mountain: 75,
  sprint: 75, acceleration: 75, resistance: 75, endurance: 75,
};

function ride(patch: Partial<CxRider>, tick: number, course: CxCourse = "hills", action: CxAction = "manage") {
  const state = createCxState(course, [{ ...rider, ...patch }]);
  state.tick = tick;
  return stepCx(state, { "0": { action, effort: 75 } }).standings[0];
}

describe("CX terrain", () => {
  it("uses the same skills for the tactical preview, pace and attacks", () => {
    const climber = { ...rider, hills: 85, mountain: 90, downhill: 65 };
    const descender = { ...rider, hills: 75, mountain: 65, downhill: 95 };
    const up = cxTerrain("hills", 8);
    const down = cxTerrain("hills", up.nextTick);
    expect(cxTerrainStats(climber, up)).toBe("VAL 85 · MON 90");
    expect(cxTerrainStats(descender, down)).toBe("DES 95 · VAL 75");
    for (const action of ["manage", "attack"] as const) {
      expect(ride(climber, 8, "hills", action).time).toBeLessThan(ride(descender, 8, "hills", action).time);
      expect(ride(climber, 10, "hills", action).time).toBeGreaterThan(ride(descender, 10, "hills", action).time);
    }
    expect(cxCourseFit("hills", { ...rider, downhill: 85 })).toBeGreaterThan(cxCourseFit("hills", rider));
  });

  it("rewards handling most in mud, and mountain and descending skill on steeper slopes", () => {
    function gain(key: keyof CxRider, tick: number, course: CxCourse) {
      return ride({}, tick, course).time - ride({ [key]: 85 }, tick, course).time;
    }
    expect(gain("ter", 4, "forest")).toBeGreaterThan(2 * gain("ter", 0, "forest"));
    expect(gain("mountain", 8, "hills")).toBeGreaterThan(gain("mountain", 8, "prairie"));
    expect(gain("downhill", 10, "hills")).toBeGreaterThan(gain("downhill", 10, "prairie"));
    expect(gain("hills", 10, "hills")).toBeGreaterThan(0);
    expect(gain("flat", 0, "prairie")).toBeGreaterThan(gain("flat", 4, "prairie"));
  });

  it("makes the choice of where to spend an attack matter even for the same rider", () => {
    function attackGain(profile: Partial<CxRider>, tick: number) {
      const regular = ride(profile, tick);
      const attack = ride(profile, tick, "hills", "attack");
      return regular.time - attack.time;
    }
    const handler = { ter: 90, flat: 65 };
    const climber = { hills: 85, mountain: 90, downhill: 65 };
    const descender = { downhill: 95, mountain: 65 };
    expect(attackGain(handler, 4)).toBeGreaterThan(attackGain(handler, 0) + 0.2);
    expect(attackGain(climber, 8)).toBeGreaterThan(attackGain(climber, 10));
    expect(attackGain(descender, 10)).toBeGreaterThan(attackGain(descender, 8));
    expect(ride(handler, 4, "hills", "attack").energy).toBe(ride(handler, 0, "hills", "attack").energy);
    expect(ride({ ter: 85 }, 0, "forest", "attack").time).toBeLessThan(ride({}, 0, "forest", "attack").time);
  });

  it("keeps the attack limit across the crest and announces the sprint only on the last lap", () => {
    const s = createCxState("forest", [rider]);
    s.tick = 9;
    const order = { "0": { action: "attack", effort: 75 } } as const;
    const crest = stepCx(s, order);
    expect(cxTerrain("forest", crest.tick).grade).toBeLessThan(0);
    expect(stepCx(crest, order).standings[0].action).toBe("manage");
    expect(cxTerrain("forest", 14).nextTick).toBe(16);
    expect(cxTerrain("forest", 93).nextTick).toBe(94);
    expect(cxTerrain("forest", 94)).toMatchObject({ label: "Sprint", nextTick: CX_TICKS });
  });
});

describe("cosmetic mud", () => {
  it("depends on the surface, work and wheel spray, and resets at the next start", () => {
    const normal = ride({}, 4).mud!;
    expect(ride({}, 0).mud!).toBeLessThan(normal);
    expect(ride({}, 4, "forest").mud!).toBeGreaterThan(normal);
    expect(ride({}, 4, "hills", "pull").mud!).toBeGreaterThan(normal);
    const start = createCxState("hills", [rider, { ...rider, id: "1" }]);
    expect(start.standings[0].mud).toBe(0);
    start.tick = 4;
    const next = stepCx(start, {
      "0": { action: "manage", effort: 75 },
      "1": { action: "follow", effort: 75, targetId: "0" },
    });
    expect(next.standings[1].followingId).toBe("0");
    expect(next.standings[1].mud).toBeGreaterThan(normal);
  });

  it("never alters the sporting result and stays bounded across a whole replay", () => {
    let clean = createCxState("forest", [rider]);
    let dirty = structuredClone(clean);
    dirty.standings[0].mud = 99;
    for (let tick = 0; tick < CX_TICKS; tick++) {
      const before = clean.standings[0].mud!;
      clean = stepCx(clean, {});
      dirty = stepCx(dirty, {});
      expect(clean.standings[0].mud).toBeGreaterThanOrEqual(before);
      expect(dirty.standings[0].mud).toBeLessThanOrEqual(100);
      expect({ ...dirty.standings[0], mud: 0 }).toEqual({ ...clean.standings[0], mud: 0 });
    }
    expect(dirty.standings[0].mud).toBe(100);
  });
});
