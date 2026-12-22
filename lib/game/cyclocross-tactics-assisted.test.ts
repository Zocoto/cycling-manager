import { describe, expect, it } from "vitest";
import { createCxState, stepCx } from "./cyclocross-engine";
import { practiceField } from "./cyclocross-practice";
import { CX_OPENING_TICKS, CX_SECTOR_TICKS, CX_TICK_MS, CX_TICKS, type CxOrders, type CxState } from "./cyclocross-types";

const field = practiceField();
const position = (state: CxState, id = "demo-0") => state.standings.find(s => s.id === id)!;
function run(state: CxState, until: number, orders: CxOrders = {}) {
  while (state.tick < until) state = stepCx(state, orders);
  return state;
}

describe("CX assisted race (V4)", () => {
  it.each(["forest", "prairie", "hills"] as const)("gives the field a minute to settle on %s and keeps a kick", course => {
    expect(CX_OPENING_TICKS * CX_TICK_MS).toBe(60_000);
    let s = createCxState(course, field, 4);
    for (let t = 0; t < CX_OPENING_TICKS; t++) {
      s = stepCx(s, {});
      expect(s.standings.every(r => !r.group && !r.attacking && !r.dropping)).toBe(true);
      expect(s.standings.filter(r => r.protectedBy)).toHaveLength(5);
      expect(s.standings.every(r => r.action === "manage" || r.action === "protect")).toBe(true);
    }
    const checkpoint = run(s, 43);
    const end = run(checkpoint, CX_TICKS);
    expect(run(JSON.parse(JSON.stringify(checkpoint)), CX_TICKS)).toEqual(end);
    expect(end.standings.filter(r => r.action === "sprint").length).toBeGreaterThanOrEqual(18);
    expect(end.standings.every(r => r.energy >= 0 && (r.kick ?? 0) <= r.energy)).toBe(true);
  });

  it("uses fresh helpers around a stable finisher instead of chasing its own leader", () => {
    const first = run(createCxState("forest", field, 4), CX_SECTOR_TICKS);
    const next = stepCx(first, {});
    expect(position(first).protectedBy).toBeTruthy();
    expect(position(next).protectedBy).toBeTruthy();
    expect(position(next).protectedBy).not.toBe(position(first).protectedBy);
    expect(position(next).energy).toBeGreaterThan(position(next, position(first).protectedBy).energy);
  });

  it("accepts a manual opening attack and only covers it once visible", () => {
    const start = createCxState("forest", field, 4);
    const base = { action: "manage", effort: 81 } as const;
    const attack: CxOrders = { "demo-0": { action: "attack", effort: 94, base } };
    const waiting = run(start, CX_SECTOR_TICKS - 1, attack);
    expect(waiting).toEqual(run(start, CX_SECTOR_TICKS - 1, { "demo-0": base }));
    const prepared = stepCx(waiting, attack);
    expect(position(prepared)).toMatchObject({ ...base, attacking: true });
    const split = run(prepared, CX_OPENING_TICKS);
    expect(position(split)).toMatchObject({ action: "attack", effort: 94 });
    expect(split.standings.some(r => r.action === "respond")).toBe(true);
    expect(split.standings.some(r => r.group)).toBe(true);
  });

  it("rescues a struggling protected rider when the DS hands back control, even on the last tick", () => {
    const slow: CxOrders = { "demo-0": { action: "manage", effort: 5 } };
    const before = run(createCxState("forest", field, 4), CX_OPENING_TICKS - 1, slow);
    expect(position(before)).toMatchObject({ dropping: true, effort: 5 });
    const saved = stepCx(before, { "demo-2": { action: "protect", targetId: "demo-0", effort: 90 } });
    expect(position(saved)).toMatchObject({ action: "manage", effort: 90, protectedBy: "demo-2", group: 0 });
    expect(position(saved).dropping).toBeUndefined();
    expect(position(stepCx(before, slow)).effort).toBe(5);
  });

  it("stops a costly job before emptying the tank and budgets the last two accelerations", () => {
    const s = createCxState("forest", field, 4);
    s.tick = 73;
    s.tactics = { "demo-0": { ai: { action: "protect", effort: 74, targetId: "demo-1" } } };
    Object.assign(position(s), { energy: 30, kick: 30 });
    expect(position(stepCx(s, {})).action).toBe("manage");
    s.tick = CX_TICKS - 2;
    const last = stepCx(s, {});
    expect(position(last).action).toBe("manage");
    expect(position(last, "demo-1")).toMatchObject({ action: "sprint", effort: 70 });
    expect(position(stepCx(last, {})).action).toBe("sprint");
  });

  it.each([[2, "demo-0", 439.3], [3, "demo-4", 437.241]] as const)(
    "replays the archived V%i practice finish unchanged", (rules, id, time) => {
      const end = run(createCxState("forest", field, rules), CX_TICKS);
      expect(end.standings[0]).toMatchObject({ id, time });
    });
});
