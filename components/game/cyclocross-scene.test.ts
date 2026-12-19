import { describe, expect, it } from "vitest";
import type { CxStanding } from "@/lib/game/cyclocross-types";
import { practiceField } from "@/lib/game/cyclocross-practice";
import { cxFieldPositions, cxTags } from "./cyclocross-scene";

function peloton(): CxStanding[] {
  return Array.from({ length: 10 }, (_, i) => ({
    id: String(i), group: 0, time: i * 0.06, energy: 100,
    action: "manage", effort: 70, prepared: false, placed: false, burst: false,
  }));
}

describe.each([[302, 175], [950, 260]])("CX formations on a %d × %d track", (width, height) => {
  const layout = (field: CxStanding[], sector = 0) => {
    const positions = cxFieldPositions(field, width, height, sector);
    return field.map(r => positions.get(r.id)!);
  };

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
