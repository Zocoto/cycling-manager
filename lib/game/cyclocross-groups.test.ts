import { describe, expect, it } from "vitest";
import { createCxState, stepCx, cxMaxEffort } from "./cyclocross-engine";
import { cxGroups, cxSameGroup, CX_SPLIT } from "./cyclocross-groups";
import { practiceField } from "./cyclocross-practice";
import type { CxAction, CxCommand, CxOrders, CxState } from "./cyclocross-types";

const field = practiceField().map(({ teamId }, i) => ({
  ...practiceField()[0], teamId, name: "R" + i, id: String(i),
}));
const order = (action: CxAction, effort = 70, targetId?: string): CxCommand => ({ action, effort, targetId });
const steady = Object.fromEntries(field.map(r => [r.id, order("manage")]));
const start = () => createCxState("prairie", field.slice(0, 8));
const legacy = () => createCxState("prairie", field.slice(0, 8), 2);
const ride = (s: CxState, overrides: CxOrders) => stepCx(s, { ...steady, ...overrides });
const find = (s: CxState, id: number) => s.standings.find(r => r.id === String(id))!;
const place = (s: CxState, id: number) => s.standings.indexOf(find(s, id));

describe("CX packs and tactics", () => {
  it("uses the wheel chosen by the DS and never swaps to another attacker", () => {
    const s = ride(legacy(), {
      0: order("attack", 90), 2: order("follow", 90, "0"), 5: order("follow", 90, "0"),
      4: order("follow", 90, "3"), 6: order("respond", 90),
    });
    expect(cxGroups(s.standings)).toHaveLength(2);
    expect(cxGroups(s.standings)[1].gap).toBeGreaterThan(1.5);
    for (const id of [2, 5, 6]) {
      expect(find(s, id).followingId).toBe("0");
      expect(find(s, id).group).toBe(0);
    }
    expect(find(s, 4).followingId).toBe("3");
    expect(find(s, 4).group).toBe(1);
    expect(s.news).toContain("sort du groupe");
    const next = ride(s, { 4: order("follow", 100, "0"), 7: order("respond", 90) });
    expect(find(next, 4).action).toBe("manage");
    expect(find(next, 7).action).toBe("manage");
  });

  it("exposes a changing gap and a junction when the chase catches a lone attacker", () => {
    const s = ride(legacy(), { 0: order("attack", 90) });
    expect(cxGroups(s.standings)[0].members).toHaveLength(1);
    const chase = { 4: order("pull", 90) };
    let next = ride(s, chase);
    expect(cxGroups(next.standings)[1].members[0].gapDelta).toBeLessThan(0);
    expect(cxGroups(next.standings)[1].gap).toBeLessThan(cxGroups(ride(s, {} ).standings)[1].gap);
    for (let n = 0; n < 6 && !next.news.includes("Jonction"); n++) next = ride(next, chase);
    expect(next.news).toContain("Jonction");
    expect(cxSameGroup(find(next, 4), find(next, 0))).toBe(true);
  });

  it("shields the selected teammate in a group of four, including at the back", () => {
    const s = start();
    const plain = ride(s, {});
    const next = ride(s, { 7: order("protect", 80, "6") });
    expect(place(next, 7) + 1).toBe(place(next, 6));
    expect(place(next, 6)).toBeLessThan(4);
    expect(find(next, 6).protectedBy).toBe("7");
    expect(find(next, 6).energy).toBeGreaterThan(find(plain, 6).energy);
    expect(find(next, 4).energy).toBe(find(plain, 4).energy);
    expect(find(ride(s, { 7: order("protect", 80, "2") }), 2).protectedBy).toBeUndefined();
    const attack = ride(legacy(), { 7: order("protect", 80, "6"), 6: order("attack", 90) });
    expect(find(attack, 6).protectedBy).toBeUndefined();
    const split = ride(attack, { 7: order("protect", 80, "6") });
    expect(find(split, 7).action).toBe("manage");
  });

  it("keeps an active shield stronger than a wheel and charges more for pulling", () => {
    const s = start();
    const plain = ride(s, {});
    const shield = ride(s, { 7: order("protect", 70, "6") });
    const wheel = ride(s, { 6: order("follow", 70, "7") });
    const pull = ride(s, { 7: order("pull", 70) });
    expect(find(shield, 6).energy).toBeGreaterThan(find(wheel, 6).energy);
    expect(find(wheel, 6).energy).toBeGreaterThan(find(plain, 6).energy);
    expect(find(shield, 7).energy).toBeLessThan(find(plain, 7).energy);
    expect(find(pull, 7).energy).toBeLessThan(find(shield, 7).energy);
    const slow = ride(s, { 6: order("follow", 70, "7"), 7: order("manage", 50) });
    expect(find(slow, 6).time).toBeGreaterThan(find(wheel, 6).time);
  });

  it("moves a strong hold forward while a weak hold loses contact at high pace", () => {
    let s = start();
    for (let i = 0; i < 12; i++) {
      s = ride(s, { 7: order("manage", 85), 6: order("manage", 40), 4: order("pull", 90) });
    }
    expect(place(s, 4)).toBeLessThan(place(s, 7));
    expect(place(s, 7)).toBeLessThan(place(s, 5));
    expect(find(s, 7).energy).toBeLessThan(find(s, 5).energy);
    expect(cxSameGroup(find(s, 6), find(s, 7))).toBe(false);
  });

  it("uses extra hold effort for position without replacing the rider setting the pace", () => {
    let cruising = start(), chasing = start();
    for (let i = 0; i < 8; i++) {
      cruising = ride(cruising, { 7: order("manage", 100) });
      chasing = ride(chasing, { 4: order("pull", 75), 7: order("manage", 100) });
      expect(place(chasing, 4)).toBeLessThan(place(chasing, 7));
      expect(cxSameGroup(find(chasing, 4), find(chasing, 7))).toBe(true);
    }
    expect(cxGroups(cruising.standings)[0].members.length).toBeGreaterThan(1);
    expect(find(chasing, 4).time).toBeLessThan(find(cruising, 7).time);
    const tandem = ride(start(), { 4: order("pull", 77), 7: order("protect", 95, "6") });
    expect(place(tandem, 4)).toBeLessThan(place(tandem, 7));
    expect(place(tandem, 7) + 1).toBe(place(tandem, 6));
  });

  it("depletes and recovers a separate reserve without exceeding remaining energy", () => {
    const s = ride(legacy(), { 0: order("attack", 100), 1: order("respond", 95), 4: order("sprint", 95) });
    for (const id of [0, 1, 4]) {
      const row = find(s, id);
      expect(row.kick).toBeLessThan(row.energy);
      expect(find(ride(s, {}), id).kick).toBeGreaterThan(row.kick!);
      expect(cxMaxEffort("sprint", row.energy, field[id], { ...row, kick: 5 })).toBe(0);
    }
    const quiet = ride(start(), { 0: order("respond", 90) });
    expect(find(quiet, 0).kick).toBe(find(quiet, 0).energy);
    const last = ride({ ...start(), tick: 95 }, { 0: order("sprint", 95) });
    expect(find(last, 0).time).toBeLessThan(find(s, 4).time);
  });

  it.each(["forest","hills","prairie"] as const)("keeps the same 20 riders in coherent groups through %s", course => {
    let state = createCxState(course, practiceField());
    for (let t = 0; t < 96; t++) {
      state = stepCx(state, {});
      expect(new Set(state.standings.map(s => s.id)).size).toBe(20);
      for (const g of cxGroups(state.standings)) {
        expect(g.members.every(s => s.group === g.index && s.time - g.members[0].time <= CX_SPLIT + 1e-6)).toBe(true);
        for (const [k, s] of g.members.entries()) {
          if (s.protectedBy) expect(g.members[k - 1]?.id).toBe(s.protectedBy);
          if (s.followingId) expect(g.members.some(r => r.id === s.followingId)).toBe(true);
          expect(s.kick! >= 0 && s.kick! <= s.energy).toBe(true);
        }
      }
    }
  });
});
