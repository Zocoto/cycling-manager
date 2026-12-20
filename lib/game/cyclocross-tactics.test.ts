import { describe, expect, it } from "vitest";
import { createCxState, stepCx } from "./cyclocross-engine";
import { cxGroups } from "./cyclocross-groups";
import { practiceField } from "./cyclocross-practice";
import { CX_SECTOR_TICKS, CX_TICKS, type CxCommand, type CxOrders, type CxState } from "./cyclocross-types";

const sample = practiceField();
const field = sample.slice(0, 8).map(({ teamId }, i) => ({ ...sample[0], id: String(i), teamId }));
const cmd = (action: CxCommand["action"], effort = 70, targetId?: string): CxCommand => ({ action, effort, targetId });
const steady = Object.fromEntries(field.map(r => [r.id, cmd("manage")]));
const start = () => createCxState("forest", field);
const rider = (s: CxState, id: number) => s.standings.find(r => r.id === String(id))!;
function advance(s: CxState, orders: CxOrders, ticks = 1) {
  for (let i = 0; i < ticks; i++) s = stepCx(s, { ...steady, ...orders });
  return s;
}

describe("CX sector tactics", () => {
  it("hides preparation, keeps the base order, gives six frames to counter and charges once", () => {
    const plan: CxOrders = { 0: { action: "attack", effort: 88, base: { action: "manage", effort: 82 } } };
    const before = advance(start(), plan, 5);
    expect(rider(before, 0).attacking).toBeUndefined();
    expect(rider(before, 0)).toEqual(rider(advance(start(), { 0: cmd("manage", 82) }, 5), 0));
    expect(rider(advance(before, {}), 0).attacking).toBeUndefined();
    let response = advance(before, plan);
    const counter = { 4: cmd("respond", 88, "0") };
    for (let i = 0; i < CX_SECTOR_TICKS; i++) {
      expect(rider(response, 0)).toMatchObject({ attacking: true, action: "manage" });
      expect(rider(response, 4).action).toBe("manage");
      if (i < CX_SECTOR_TICKS - 1) response = advance(response, counter);
    }
    const result = advance(response, counter);
    expect(rider(result, 0).action).toBe("attack");
    expect(rider(result, 0).attacking).toBeUndefined();
    expect(rider(result, 4).action).toBe("respond");
    const spent = (id: number) => rider(response, id).energy - rider(result, id).energy;
    expect(spent(4)).toBeGreaterThan(0);
    expect(spent(4)).toBeLessThan(spent(0));
    expect(rider(advance(result, counter), 4).action).toBe("manage");
    expect(rider(advance(result, {}), 0).action).toBe("manage");
    expect(rider(advance(response, { 4: cmd("respond", 85, "3") }), 4).action).toBe("manage");
  });

  it("resolves only the selected wheel, even beside a stronger attack", () => {
    const s = advance(start(), { 0: cmd("attack", 95), 1: cmd("attack", 72) }, 6);
    const counter = { 4: cmd("respond", 90, "1") };
    const result = advance(s, counter, 6);
    expect(rider(result, 4)).toMatchObject({ action: "respond", appliedEffort: 72 });
    expect(rider(result, 4).time).toBeGreaterThanOrEqual(rider(result, 1).time);
    const split = structuredClone(s);
    Object.assign(rider(split, 4), { group: 1, time: rider(split, 4).time + 10 });
    split.standings.sort((a, b) => a.time - b.time);
    expect(rider(advance(split, counter, 6), 4).action).toBe("manage");
  });

  it("cannot turn a blocked wheel into a faster counter or invent a missed move", () => {
    const s = advance(advance(start(), { 0: cmd("attack", 90) }, 6), {}, 5);
    const result = advance(s, { 1: cmd("respond", 90, "0") });
    expect(rider(result, 1).time).toBeGreaterThanOrEqual(rider(result, 0).time);
    expect(rider(result, 1).followingId).toBe("0");
    rider(s, 0).kick = 1;
    const tired = advance(s, { 1: cmd("respond", 90, "0") });
    expect(rider(tired, 0).action).toBe("manage");
    expect(rider(tired, 1).action).toBe("manage");
  });

  it("gives a struggling rider the full next sector and allows a late rescue", () => {
    const weak = { 0: cmd("manage", 5) };
    const prepare = advance(start(), weak, 5);
    expect(rider(prepare, 0).dropping).toBeUndefined();
    const warning = advance(prepare, weak);
    expect(warning.standings.at(-1)).toMatchObject({ id: "0", dropping: true, group: 0 });
    const lastChance = advance(warning, weak, 5);
    expect(rider(lastChance, 0)).toMatchObject({ dropping: true, group: 0 });
    const lost = advance(lastChance, weak);
    expect(rider(lost, 0).group).toBeGreaterThan(0);
    expect(rider(lost, 0).dropping).toBeUndefined();
    const safe = advance(lastChance, { 0: cmd("manage", 92) });
    expect(rider(safe, 0).dropping).toBeUndefined();
    expect(rider(safe, 0).group).toBe(0);
    const early = advance(warning, { 0: cmd("manage", 95) }, 6);
    expect(early.standings.at(-1)?.id).not.toBe("0");
    expect(early.standings.indexOf(rider(early, 0))).toBeLessThan(safe.standings.indexOf(rider(safe, 0)));
  });

  it("a token turn cannot slow everyone down or hold the group indefinitely", () => {
    const weak = { 0: cmd("pull", 5), 1: cmd("manage", 5) };
    const warning = advance(start(), weak, 6);
    expect(rider(warning, 0).dropping).toBe(true);
    expect(rider(warning, 1).dropping).toBe(true);
    const lost = advance(warning, weak, 6);
    expect(rider(lost, 0).group).toBeGreaterThan(0);
    expect(rider(lost, 1).group).toBeGreaterThan(0);
  });

  it("uses a positioning effort for a prepared move without a base instruction", () => {
    let s = createCxState("prairie", sample);
    for (let i = 0; i < CX_SECTOR_TICKS; i++) s = stepCx(s, { "demo-1": cmd("attack", 90) });
    expect(s.standings.find(r => r.id === "demo-1")).toMatchObject({ attacking: true, effort: 80, placed: true });
    for (let i = 0; i < CX_SECTOR_TICKS; i++) s = stepCx(s, {});
    expect(s.standings.find(r => r.id === "demo-1")).toMatchObject({ action: "attack", effort: 90 });
  });

  it("does not grant unlimited contact at zero energy or announce an attack while dropping", () => {
    const s = start();
    rider(s, 0).energy = 0;
    expect(rider(advance(s, { 0: cmd("manage", 99) }, 2), 0).group).toBeGreaterThan(0);
    const plan: CxOrders = { 0: { action: "attack", effort: 88, base: { action: "manage", effort: 5 } } };
    const warning = rider(advance(start(), plan, 6), 0);
    expect(warning.dropping).toBe(true);
    expect(warning.attacking).toBeUndefined();
  });

  it("a solo effort leaves the bunch without setting its pace, drafting or sharing work", () => {
    const one = advance(start(), { 0: cmd("solo", 80) }, 6);
    expect(cxGroups(one.standings)[0].members).toHaveLength(1);
    const relay = advance(start(), { 0: cmd("pull", 80) }, 6);
    expect(rider(relay, 1).time).toBeLessThan(rider(one, 1).time);
    expect(rider(relay, 0).energy).toBeGreaterThan(rider(one, 0).energy);
    const mixed = advance(start(), { 0: cmd("solo", 83), 1: cmd("pull", 83) });
    expect(rider(mixed, 0).time).toBe(rider(advance(start(), { 0: cmd("solo", 83) }), 0).time);
    expect(rider(mixed, 1).energy).toBe(rider(advance(start(), { 1: cmd("pull", 83) }), 1).energy);
  });

  it("holds the AI relay through the sector and replays its decisions from a checkpoint", () => {
    let race = createCxState("prairie", sample);
    const next = stepCx(race, {});
    const pulls = next.standings.filter(r => r.action === "pull");
    expect(pulls.length).toBeGreaterThan(0);
    for (let i = 0; i < CX_SECTOR_TICKS; i++) {
      race = stepCx(race, {});
      for (const p of pulls) expect(race.standings.find(r => r.id === p.id)).toMatchObject({ action: "pull", effort: p.effort });
    }
    let copy: CxState = JSON.parse(JSON.stringify(race));
    while (race.tick < CX_TICKS) {
      race = stepCx(race, {});
      copy = stepCx(copy, {});
    }
    expect(copy).toEqual(race);
    expect(race.standings.some(r => r.attacking || r.dropping)).toBe(false);
  });

  it("allows the last planned attack to finish but never schedules one past the line", () => {
    const s = { ...start(), tick: 84 };
    const warning = advance(s, { 0: cmd("attack", 90) }, 6);
    const finish = advance(warning, { 1: cmd("attack", 90), 2: cmd("respond", 88, "0") }, 6);
    expect(rider(finish, 0).action).toBe("attack");
    expect(rider(finish, 1).attacking).toBeUndefined();
    expect(rider(finish, 2).action).toBe("respond");
  });
});
