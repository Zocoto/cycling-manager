import { describe, expect, it } from "vitest";
import { createCxState, cxCourseFit, stepCx } from "./cyclocross-engine";
import {
  CX_SECTORS, cxAbility, cxSectorIndex, cxSectorProfiles, cxSectorScore, cxSectorWeights,
  cxTerrain, cxTerrainStats, cxTerrainWeights,
} from "./cyclocross-terrain";
import { CX_TICKS, CX_TICK_MS, CX_LAP_TICKS, CX_SECTOR_TICKS, CX_SPRINT_TICKS, type CxAction, type CxCourse, type CxRider } from "./cyclocross-types";

const mud = CX_SECTOR_TICKS;
const climb = 2 * CX_SECTOR_TICKS;
const descent = climb + CX_SECTOR_TICKS / 2;
const sprint = CX_TICKS - CX_SPRINT_TICKS;

const rider: CxRider = {
  id: "0", name: "Rider", teamId: "team", teamName: "Team", color: "#125",
  ter: 75, rel: 75, flat: 75, hills: 75, downhill: 75, mountain: 75,
  sprint: 75, acceleration: 75, resistance: 75, endurance: 75,
};

function ride(patch: Partial<CxRider>, tick: number, course: CxCourse = "hills", action: CxAction = "manage") {
  // Isolate the instantaneous physics of the V2 replay at arbitrary ticks.
  const state = createCxState(course, [{ ...rider, ...patch }], 2);
  state.tick = tick;
  return stepCx(state, { "0": { action, effort: 75 } }).standings[0];
}

describe("CX terrain", () => {
  it.each(["forest", "prairie", "hills"] as const)("reconstructs the actual %s rating from each visible stat exactly once", course => {
    const passages = [0, mud, climb, descent, 3 * CX_SECTOR_TICKS, sprint].map(t => cxTerrain(course, t));
    const specialist = { ...rider, ter: 93, flat: 63, resistance: 81, sprint: 71, acceleration: 90, downhill: 85, mountain: 67 };
    expect(passages.map(p => p.label)).toEqual(["Prairie", "Bourbier", "Montée", "Descente", "Relances", "Sprint"]);
    for (const passage of passages) {
      const weights = cxTerrainWeights(specialist, course, passage);
      expect(new Set(weights.map(p => p.key)).size).toBe(weights.length);
      expect(weights.reduce((sum, p) => sum + p.weight, 0)).toBeCloseTo(1, 10);
      expect(weights.reduce((sum, p) => sum + p.weight * p.value, 0)).toBeCloseTo(cxAbility(specialist, course, passage).score, 10);
    }
    if (course === "forest") {
      const [dominant] = cxTerrainWeights(specialist, course, passages[1]);
      expect(dominant.label).toBe("TER");
      expect(dominant.weight).toBeCloseTo(0.7184, 8);
    }
  });

  it.each(["forest", "prairie", "hills"] as const)("uses four stable sector scores and accounts for both halves of the %s bank", course => {
    const sectors = cxSectorProfiles(course);
    const specialist = { ...rider, ter: 93, flat: 63, resistance: 81, sprint: 71, acceleration: 90, downhill: 85, mountain: 67 };
    expect(sectors.map(s => s.label)).toEqual(["Prairie", "Bourbier", "Talus", "Relances"]);
    for (const [index, sector] of sectors.entries()) {
      const start = index * CX_SECTOR_TICKS;
      const average = Array.from({ length: CX_SECTOR_TICKS }, (_, i) =>
        cxAbility(specialist, course, cxTerrain(course, start + i)).score
      ).reduce((sum, score) => sum + score, 0) / CX_SECTOR_TICKS;
      expect(cxSectorScore(specialist, course, sector)).toBeCloseTo(average, 10);
      const weights = cxSectorWeights(specialist, course, sector);
      expect(new Set(weights.map(p => p.key)).size).toBe(weights.length);
      expect(weights.reduce((sum, p) => sum + p.weight, 0)).toBeCloseTo(1, 10);
      expect(weights.reduce((sum, p) => sum + p.weight * p.value, 0)).toBeCloseTo(average, 10);
    }
    expect(sectors[2].parts.map(p => [p.terrain.label, p.share])).toEqual([["Montée", 0.5], ["Descente", 0.5]]);
    expect(sectors[3].finish).toEqual(cxTerrain(course, sprint));
    expect(cxSectorScore(specialist, course, sectors[3])).toBe(cxAbility(specialist, course, cxTerrain(course, sprint - 1)).score);
  });

  it("runs four complete laps of four 30 s sectors, splitting the bank and the last straight evenly", () => {
    expect(CX_SECTOR_TICKS * CX_TICK_MS).toBe(30_000);
    expect(CX_TICKS / CX_LAP_TICKS).toBe(4);
    expect(CX_SPRINT_TICKS * CX_TICK_MS).toBe(15_000);
    for (let lap = 0; lap < 4; lap++) {
      const first = lap * CX_LAP_TICKS;
      const passages: [number, number, string][] = [
        [0, 6, "Prairie"], [6, 12, "Bourbier"], [12, 15, "Montée"], [15, 18, "Descente"],
        [18, lap === 3 ? 21 : 24, "Relances"],
      ];
      if (lap === 3) passages.push([21, 24, "Sprint"]);
      for (const [from, to, label] of passages) {
        for (let i = from; i < to; i++) {
          expect(cxTerrain("forest", first + i)).toMatchObject({ label, nextTick: first + to });
          expect(CX_SECTORS[cxSectorIndex(first + i)]).toBe(i < mud ? "Prairie" :
            i < climb ? "Bourbier" : i < 3 * CX_SECTOR_TICKS ? "Talus" : "Relances");
        }
      }
    }
    expect(cxTerrain("forest", -1)).toEqual(cxTerrain("forest", 0));
    expect(cxTerrain("forest", 96)).toEqual(cxTerrain("forest", 95));
  });

  it("uses the same skills for the tactical preview, pace and attacks", () => {
    const climber = { ...rider, hills: 85, mountain: 90, downhill: 65 };
    const descender = { ...rider, hills: 75, mountain: 65, downhill: 95 };
    const up = cxTerrain("hills", climb);
    const down = cxTerrain("hills", up.nextTick);
    expect(cxTerrainStats(climber, up)).toBe("VAL 85 · MON 90");
    expect(cxTerrainStats(descender, down)).toBe("DES 95 · VAL 75");
    for (const action of ["manage", "attack"] as const) {
      expect(ride(climber, climb, "hills", action).time).toBeLessThan(ride(descender, climb, "hills", action).time);
      expect(ride(climber, descent, "hills", action).time).toBeGreaterThan(ride(descender, descent, "hills", action).time);
    }
    expect(cxCourseFit("hills", { ...rider, downhill: 85 })).toBeGreaterThan(cxCourseFit("hills", rider));
  });

  it("rewards handling most in mud, and mountain and descending skill on steeper slopes", () => {
    function gain(key: keyof CxRider, tick: number, course: CxCourse) {
      return ride({}, tick, course).time - ride({ [key]: 85 }, tick, course).time;
    }
    expect(gain("ter", mud, "forest")).toBeGreaterThan(2 * gain("ter", 0, "forest"));
    expect(gain("mountain", climb, "hills")).toBeGreaterThan(gain("mountain", climb, "prairie"));
    expect(gain("downhill", descent, "hills")).toBeGreaterThan(gain("downhill", descent, "prairie"));
    expect(gain("hills", descent, "hills")).toBeGreaterThan(0);
    expect(gain("flat", 0, "prairie")).toBeGreaterThan(gain("flat", mud, "prairie"));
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
    expect(attackGain(handler, mud)).toBeGreaterThan(attackGain(handler, 0) + 0.2);
    expect(attackGain(climber, climb)).toBeGreaterThan(attackGain(climber, descent));
    expect(attackGain(descender, descent)).toBeGreaterThan(attackGain(descender, climb));
    expect(ride(handler, mud, "hills", "attack").energy).toBe(ride(handler, 0, "hills", "attack").energy);
    expect(ride({ ter: 85 }, 0, "forest", "attack").time).toBeLessThan(ride({}, 0, "forest", "attack").time);
  });

  it("keeps the attack limit across the crest and announces the sprint only on the last lap", () => {
    const s = createCxState("forest", [rider]);
    s.tick = descent - 1;
    const order = { "0": { action: "attack", effort: 75 } } as const;
    const crest = stepCx(s, order);
    expect(cxTerrain("forest", crest.tick).grade).toBeLessThan(0);
    expect(stepCx(crest, order).standings[0].action).toBe("manage");
    expect(cxTerrain("forest", CX_LAP_TICKS - 1).nextTick).toBe(CX_LAP_TICKS);
    expect(cxTerrain("forest", sprint - 1).nextTick).toBe(sprint);
    expect(cxTerrain("forest", sprint)).toMatchObject({ label: "Sprint", nextTick: CX_TICKS });
  });
});

describe("cosmetic mud", () => {
  it("depends on the surface, work and wheel spray, and resets at the next start", () => {
    const normal = ride({}, mud).mud!;
    expect(ride({}, 0).mud!).toBeLessThan(normal);
    expect(ride({}, mud, "forest").mud!).toBeGreaterThan(normal);
    expect(ride({}, mud, "hills", "pull").mud!).toBeGreaterThan(normal);
    const start = createCxState("hills", [rider, { ...rider, id: "1" }]);
    expect(start.standings[0].mud).toBe(0);
    start.tick = mud;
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
