import { describe, expect, it } from "vitest";

import {
  getRaceJobPackFromSlot,
  RACE_SETTLEMENT_EDITION_BATCH_SIZE,
  RACE_SETTLEMENT_RECOVERY_BATCH_SIZE,
  selectRaceJobPack,
} from "@/lib/game/race-job-packs";

describe("race job packs", () => {
  it("assigns every edition to exactly one deterministic pack", () => {
    const editions = Array.from({ length: 30 }, (_, index) => `edition-${index}`);
    const runs = [0, 1, 2].map((packIndex) =>
      selectRaceJobPack({
        items: editions,
        getId: (edition) => edition,
        packIndex,
        packCount: 3,
        limit: 30,
      }).items,
    );

    expect(new Set(runs.flat())).toEqual(new Set(editions));
    expect(runs[0].filter((edition) => runs[1].includes(edition))).toEqual([]);
    expect(
      selectRaceJobPack({
        items: editions,
        getId: (edition) => edition,
        packIndex: 1,
        packCount: 3,
        limit: 30,
      }).items,
    ).toEqual(runs[1]);
  });

  it.each([[7, 3, 1], [1, 3, 7], [1, 9, 1], [0, 0, 11], [11, 0, 0]])(
    "fills spare precompute slots for a %i/%i/%i distribution without exceeding three editions",
    (...counts) => {
      const ids = Array.from({ length: 100 }, (_, i) => `stage-${i}`);
      const getId = (id: string) => id;
      const buckets = counts.map((count, packIndex) =>
        selectRaceJobPack({ items: ids, getId, packIndex, packCount: 3, limit: 100 }).items.slice(0, count),
      );
      const done = new Set<string>();
      for (let packIndex = 0; packIndex < 3; packIndex++) {
        const remaining = buckets.flat().filter(id => !done.has(id));
        const batch = selectRaceJobPack({
          items: remaining, getId, packIndex, packCount: 3, limit: 3, fillSpareCapacity: true,
        });
        expect(batch.items).toHaveLength(3);
        expect(batch.items.slice(0, Math.min(3, counts[packIndex]))).toEqual(buckets[packIndex].slice(0, 3));
        batch.items.forEach(id => done.add(id));
      }
      expect(done.size).toBe(9);
      const recovery = selectRaceJobPack({
        items: buckets.flat().filter(id => !done.has(id)), getId, packIndex: 0, packCount: 1, limit: 3,
      });
      expect(recovery.items).toHaveLength(2);
      expect(recovery.deferredItems).toBe(0);
    },
  );

  it("keeps a bounded remainder for the next retry", () => {
    const selection = selectRaceJobPack({
      items: ["a", "b", "c", "d", "e"],
      getId: (item) => item,
      packIndex: 0,
      packCount: 1,
      limit: 3,
    });

    expect(selection.items).toEqual(["a", "b", "c"]);
    expect(selection.eligibleItems).toBe(5);
    expect(selection.deferredItems).toBe(2);
  });

  it("reads packed slots while keeping legacy cron URLs bounded", () => {
    expect(getRaceJobPackFromSlot("early-summer-pre-p2")).toEqual({
      packIndex: 1,
      packCount: 3,
    });
    expect(getRaceJobPackFromSlot("early-summer-pre")).toEqual({
      packIndex: 0,
      packCount: 1,
    });
    expect(() => getRaceJobPackFromSlot("early-summer-pre-p4")).toThrow(
      RangeError,
    );
  });

  it("gives recovery runs enough room to clear dense one-day calendars", () => {
    expect(RACE_SETTLEMENT_RECOVERY_BATCH_SIZE).toBeGreaterThan(
      RACE_SETTLEMENT_EDITION_BATCH_SIZE,
    );
  });
});
