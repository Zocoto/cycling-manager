import { describe, expect, it } from "vitest";
import type { CxStanding } from "@/lib/game/cyclocross-types";
import { practiceField } from "@/lib/game/cyclocross-practice";
import { cxApproach, cxFinishScenery } from "./cyclocross-finish-scenery";
import { cxFieldPositions, cxSceneTags, cxTags, cxTalusProfile } from "./cyclocross-scene";

describe("CX tactical signals", () => {
  const field = practiceField().map(({ id, name }, index) => ({
    id, name, n: index < 4 ? index : -1, focused: index === 1,
    hx: 8 + index * 2, hy: 105,
    signal: index === 1 || index > 6 ? "drop" as const : index === 6 ? "attack" as const : undefined,
  }));
  const measure = (text: string) => text.length * 6;

  it.each([264, 302, 370, 960])("keeps all four bibs and separates warnings in dense groups at %i px", width => {
    for (const x of [0, width / 2, width - 18]) {
      const points = field.map(p => ({ ...p, hx: p.hx + x }));
      const tags = cxSceneTags(points, width, measure, field.at(-1)!.id);
      expect(tags.filter(t => t.n >= 0).map(t => t.color)).toEqual(cxTags);
      expect(tags.map(t => t.id)).toContain(field.at(-1)!.id);
      expect(tags.map(t => t.id)).not.toContain(field[4].id);
      expect(tags.some(t => t.signal === "attack")).toBe(true);
      for (const [i, tag] of tags.entries()) {
        expect(tag.tx - tag.w / 2).toBeGreaterThanOrEqual(2.99);
        expect(tag.tx + tag.w / 2).toBeLessThanOrEqual(width - 2.99);
        if (i) expect(tag.tx - tags[i - 1].tx).toBeGreaterThan((tag.w + tags[i - 1].w) / 2 + 4);
      }
    }
  });

  it("uses a rival's surname and preserves the DS's bib with the status", () => {
    const tags = cxSceneTags(field.slice(0, 7), 640, measure);
    expect(tags).toHaveLength(5);
    expect(tags[1]).toMatchObject({ label: "2 Axel", signal: "drop", focused: true });
    expect(tags[4]).toMatchObject({ label: "Claes", signal: "attack" });
    expect(cxSceneTags([], 320, measure)).toEqual([]);
  });
});

describe("CX finish approach", () => {
  it("uses the synchronized clock and preserves progress across a practice pause", () => {
    const first = cxApproach(undefined, 93, 5000, 2500);
    expect(first.fraction).toEqual(0.5);
    const paused = cxApproach(first, 93, 0, 20000);
    expect(paused.fraction).toEqual(first.fraction);
    const resumed = cxApproach(paused, 93, 25000, 22500);
    expect(resumed.fraction).toEqual(0.75);
    expect(cxApproach(resumed, 93, 25000, 30000).fraction).toEqual(1);
    expect(cxApproach(resumed, 94, 30000, 25000).fraction).toEqual(0);
  });

  it.each([320, 960])("passes the pennant, levels the sprint and locks the camera before results at %d px", width => {
    const view = (phase: number) => cxFinishScenery(phase, width, false);
    expect(view(92).flag).toBeGreaterThan(width);
    expect(view(93).flag).toBeGreaterThan(0);
    expect(view(93).flag).toBeLessThan(width);
    expect(view(94).flag).toBeLessThan(0);
    expect(view(94).barriers).toBeLessThanOrEqual(0);
    expect(view(94).relief).toEqual(0);
    expect(view(95).fixed).toBe(false);
    expect(view(95.9).fixed).toBe(true);
    expect(view(95.9).leadIn).toBeCloseTo(0.13 * width);
    expect(view(96).leadIn).toEqual(0);
    expect(cxFinishScenery(95, width, true)).toMatchObject({ fixed: true, leadIn: 0 });
  });
});

describe("CX bank terrain", () => {
  it("keeps the original climb for previews and reflects the signed slope", () => {
    const change = (grade?: number) => {
      const bank = cxTalusProfile(grade);
      return bank(0) - bank(1);
    };
    expect(change()).toBeCloseTo(change(8));
    expect(change(8)).toBeGreaterThan(change(4));
    expect(change(1)).toBeGreaterThan(0);
    expect(change(0)).toEqual(0);
    expect(change(-1)).toBeLessThan(0);
    expect(change(-6)).toBeLessThan(change(-4));
    expect(change(-8)).toBeCloseTo(-change(8));
  });

  it("bounds steep gradients to the visible track", () => {
    for (const grade of [-24, -6, 8, 24]) {
      const bank = cxTalusProfile(grade);
      for (let n = 0; n <= 100; n++) {
        expect(bank(n / 100)).toBeGreaterThan(0.34);
        expect(bank(n / 100)).toBeLessThan(0.66);
      }
    }
  });
});

function peloton(): CxStanding[] {
  return Array.from({ length: 10 }, (_, i) => ({
    id: String(i), group: 0, time: i * 0.06, energy: 100,
    action: "manage", effort: 70, prepared: false, placed: false, burst: false,
  }));
}

describe.each([[302, 175], [950, 260]])("CX formations on a %d × %d track", (width, height) => {
  const layout = (field: CxStanding[], sector = 0, focusedId?: string) => {
    const positions = cxFieldPositions(field, width, height, sector, focusedId);
    return field.map(r => positions.get(r.id)!);
  };

  it.each([0, 2])("lines up active relays in front and riders losing contact behind on sector %i", sector => {
    const field = peloton();
    field[0].dropping = true;
    field[2].action = "pull";
    field[2].dropping = true;
    field[4].action = "pull";
    field[4].appliedEffort = 0;
    for (const i of [5, 7, 9]) field[i].action = "pull";
    const before = structuredClone(field);
    const placed = layout(field, sector);
    expect(field).toEqual(before);
    const line = (indices: number[]) => {
      const points = indices.map(i => placed[i]).sort((a, b) => b.x - a.x);
      for (let i = 1; i < points.length; i++) {
        expect(points[i].lane).toBe(points[0].lane);
        expect(points[i - 1].x - points[i].x).toBeGreaterThanOrEqual(48 * points[i].scale - 1e-6);
      }
      return points;
    };
    const front = line([5, 7, 9]);
    const back = line([0, 2]);
    for (const i of [1, 3, 4, 6, 8]) {
      expect(placed[i].x).toBeLessThan(front.at(-1)!.x);
      expect(placed[i].x).toBeGreaterThan(back[0].x);
    }
  });

  it("keeps formations separate and frames the visual ends of a dense chase after reordering", () => {
    const field = Array.from({ length: 3 }, (_, group) =>
      peloton().map((r, i) => ({
        ...r, id: group + "-" + i, group, time: group * 4 + r.time,
        dropping: i < 2, action: i >= 7 ? "pull" as const : r.action,
      }))).flat();
    const before = structuredClone(field);
    const all = layout(field, 1);
    for (const [i, point] of all.entries()) {
      expect(point.x - 24 * point.scale).toBeGreaterThan(0);
      expect(point.x + 24 * point.scale).toBeLessThan(width);
      if (i >= 10) {
        const prev = (field[i].group - 1) * 10;
        expect(point.x).toBeLessThan(Math.min(...all.slice(prev, prev + 10).map(p => p.x)));
      }
    }
    const chase = field.slice(10, 20);
    for (const { id } of [chase[0], chase[4], chase[9]]) {
      for (const groupFocus of [false, true]) {
        const view = cxFieldPositions(field, width, height, 1, id, groupFocus);
        const xs = chase.map(r => view.get(r.id)!.x);
        const left = Math.min(...xs), right = Math.max(...xs);
        const { scale, x } = view.get(id)!;
        expect(left - 24 * scale).toBeGreaterThan(0);
        expect(right + 24 * scale).toBeLessThan(width);
        if (groupFocus) expect((left + right) / 2).toBeCloseTo(width / 2);
        else expect(Math.abs(x - width / 2)).toBeLessThan(Math.abs(x - (left + right) / 2));
      }
    }
    expect(field).toEqual(before);
  });

  it("uses compact staggered lanes, then opens and closes a gap independently of rank", () => {
    const field = peloton();
    const bunch = layout(field);
    expect(bunch[0].x - bunch[9].x).toBeLessThan(width * 0.55);
    expect(new Set(bunch.map(p => p.lane)).size).toBe(3);
    const attack = field.map((r, i) => i ? { ...r, group: 1, time: r.time + 2 } : r);
    const split = layout(attack);
    expect(split[0].x - split[1].x).toBeGreaterThan(3 * (split[1].x - split[2].x));
    const bigger = layout(attack.map((r, i) => i ? { ...r, time: r.time + 4 } : r));
    expect(bigger[0].x - bigger[1].x).toBeGreaterThan(split[0].x - split[1].x);
    expect(layout(field)).toEqual(bunch);
  });

  it.each(["protectedBy", "followingId"] as const)("keeps %s partners one bike apart in the same lane", key => {
    const field = peloton();
    field[4][key] = field[3].id;
    const points = layout(field, 1);
    expect(points[3].lane).toBe(points[4].lane);
    expect((points[3].x - points[4].x) / points[3].scale).toBeCloseTo(49);
    expect(points[5].lane).not.toBe(points[4].lane);
  });

  it("keeps all cyclists in view with ten separate groups and allows empty previews", () => {
    const groups = peloton().map((r, i) => ({ ...r, group: i, time: i * 2 }));
    const slots = layout(groups, 2);
    expect(layout([])).toEqual([]);
    slots.forEach(({ x, scale }, i) => {
      expect(x - 24 * scale).toBeGreaterThan(0);
      expect(x + 24 * scale).toBeLessThan(width);
      if (i) expect(slots[i - 1].x - x).toBeGreaterThan(48 * scale);
    });
  });

  it("tracks the selected rider through an attack, a catch and a change of rank", () => {
    const field = peloton();
    const selected = field[7];
    const attack = [{ ...selected, time: 0 }, ...field.filter(r => r !== selected)
      .map(r => ({ ...r, group: 1, time: 4 + r.time }))];
    const escaped = layout(attack, 1, selected.id);
    expect(escaped[0].x).toBeCloseTo(width / 2);
    expect(escaped[0].scale).toBeGreaterThan(layout(attack, 1)[0].scale);

    const caught = layout(field, 3, selected.id);
    expect(Math.abs(caught[7].x - width / 2)).toBeLessThan(Math.abs(caught[0].x - width / 2));
    for (const p of caught) {
      expect(p.x - 24 * p.scale).toBeGreaterThan(0);
      expect(p.x + 24 * p.scale).toBeLessThan(width);
    }
    expect(layout(field, 3, "missing")).toEqual(layout(field, 3));
    expect(layout([], 0, selected.id)).toEqual([]);
  });

  it("frames the current chase group without losing a protected wheel or a rider at either end", () => {
    const field = practiceField().map(({ id }, index) => ({
      ...peloton()[0], id, time: index < 3 ? 0 : index < 15 ? 8 : 13,
    }));
    field[14].protectedBy = field[13].id;
    for (const id of [field[3].id, field[14].id]) {
      const positions = layout(field, 2, id);
      expect(positions[3].x + 24 * positions[3].scale).toBeLessThan(width);
      expect(positions[14].x - 24 * positions[14].scale).toBeGreaterThan(0);
      expect(positions[13].lane).toBe(positions[14].lane);
      expect((positions[13].x - positions[14].x) / positions[14].scale).toBeCloseTo(49);
    }
    expect(layout(field, 2, field[3].id)[3].x).toBeLessThan(layout(field, 2, field[14].id)[3].x);
  });

  it("fits four riders per team and leaves space for a late attack from the 20-rider field", () => {
    const riders = practiceField();
    expect(riders).toHaveLength(20);
    expect(new Set(riders.map(r => r.teamId)).size).toBe(5);
    expect(new Set(cxTags).size).toBe(4);
    for (const rider of riders) expect(riders.filter(r => r.teamId === rider.teamId)).toHaveLength(4);
    const field = riders.map(({ id }, index) => ({ ...peloton()[0], id, time: index * 0.045 }));
    const together = layout(field);
    const attack = layout(field.map((r, i) => i ? { ...r, group: 1, time: r.time + 3 } : r));
    expect(attack).toHaveLength(20);
    expect(attack[0].x - attack[1].x).toBeGreaterThan(3 * (together[0].x - together[1].x));
    expect(attack[0].x + 24 * attack[0].scale).toBeLessThan(width);
    expect(attack[19].x - 24 * attack[19].scale).toBeGreaterThan(0);
  });
});
