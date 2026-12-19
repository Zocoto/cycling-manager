import { describe, expect, it } from "vitest";
import { createCxState } from "@/lib/game/cyclocross-engine";
import { cxFinishFrame, cxFinishPlan } from "./cyclocross-finish";
import { practiceField } from "./cyclocross-model";

const { standings } = createCxState("forest", practiceField());

describe("Cyclocross finish camera", () => {
  it.each([[300, 175], [390, 175], [960, 260], [1500, 260]])(
    "reveals each rider exactly as the front wheel crosses the fixed line at %i px", (w, h) => {
      const field = standings.map((row, i) => ({ ...row, time: i < 3 ? 10 : 10 + Math.pow(i / 2, 2) }));
      const original = structuredClone(field);
      const plan = cxFinishPlan(field);
      const frame = (ms: number) => cxFinishFrame(plan, ms, w, h);
      expect(plan.map(p => p.id)).toEqual(field.map(p => p.id));
      for (const [i, rider] of plan.entries()) {
        const before = frame(rider.crossingMs - 1);
        const onLine = frame(rider.crossingMs);
        const p = onLine.positions.get(rider.id)!;
        expect(before.count).toBe(i);
        expect(onLine.count).toBe(i + 1);
        expect(onLine.complete).toBe(false);
        expect(p.x + 24 * p.scale).toBeCloseTo(w * 0.62, 6);
        expect(before.positions.get(rider.id)!.x).toBeLessThan(p.x);
        expect(frame(rider.crossingMs + 50).positions.get(rider.id)!.x).toBeGreaterThan(p.x);
        if (i >= 3) {
          const ahead = onLine.positions.get(plan[i - 3].id)!;
          expect(ahead.lane).toBe(p.lane);
          expect(ahead.x - p.x).toBeGreaterThan(48 * p.scale);
        }
      }
      const end = frame(15000);
      expect(end.complete).toBe(true);
      expect(end.count).toBe(field.length);
      expect([...end.positions.values()].every(p => p.x - 26 * p.scale > w)).toBe(true);
      expect(field).toEqual(original);
    },
  );

  it("preserves moderate gaps and fast-forwards cleanly for reduced motion", () => {
    const plan = cxFinishPlan(standings.slice(0, 3).map((row, i) => ({ ...row, time: 600 + i * 0.5 })));
    expect(plan.map(r => r.crossingMs)).toEqual([1000, 1500, 2000]);
    const reduced = cxFinishFrame(plan, Infinity, 360, 175);
    expect(reduced).toMatchObject({ count: 3, complete: true });
    expect([...reduced.positions.values()].every(p => Number.isFinite(p.x))).toBe(true);
  });
});
