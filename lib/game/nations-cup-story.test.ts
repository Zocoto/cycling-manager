import { describe, expect, it } from "vitest";
import {
  buildNationsCupStorySnapshot, getLatestNationsCupStoryIndex, getNationsCupEventAction,
  getNationsCupEventPhase, getNationsCupStoryPool, type NationsCupStoryNation,
} from "./nations-cup-story";

const events = Array.from({ length: 5 }, (_, i) => ({
  slug: `event-${i}`, hrefSlug: `event-${i}-d2-a`, name: `Épreuve ${i + 1}`,
  status: "completed", departureAt: `2026-12-27T${13 + i}:00:00Z`, distanceKm: 50,
}));
const now = "2026-12-27T19:00:00Z";
function nation(id: string, ranks: (number | null)[], overrides: Partial<NationsCupStoryNation> = {}): NationsCupStoryNation {
  return { countryId: id, countryCode: id.toUpperCase(), countryName: id, division: 2, groupCode: "A", uciRank: 10,
    eventRanks: Object.fromEntries(events.map((event, i) => [event.slug, ranks[i] ?? null])), ...overrides };
}

describe("Nations Cup checkpoints", () => {
  it("changes the lead after each event without reading later results or mutating source data", () => {
    const countries = [nation("be", [1, 4, 1]), nation("fr", [2, 1, 2])];
    const before = structuredClone(countries);
    expect(buildNationsCupStorySnapshot(countries, events, 0, now).map(row => [row.countryId, row.points])).toEqual([["be", 50], ["fr", 40]]);
    expect(buildNationsCupStorySnapshot(countries, events, 1, now).map(row => [row.countryId, row.points])).toEqual([["fr", 90], ["be", 76]]);
    expect(countries).toEqual(before);
  });
  it("does not leak future or cancelled results, even when an upstream payload contains ranks", () => {
    const countries = [nation("be", [16, 1, 1]), nation("fr", [1, 16, 1])];
    const current = events.map((event, i) => ({ ...event, status: i === 0 ? "completed" : i === 2 ? "cancelled" : "planned" }));
    const snapshot = buildNationsCupStorySnapshot(countries, current, 4, "2026-12-27T13:10:00Z");
    expect(snapshot.map(row => [row.countryId, row.points, row.eventsCount])).toEqual([["fr", 50, 1], ["be", 1, 1]]);
    expect(getLatestNationsCupStoryIndex(current, "2026-12-27T13:10:00Z")).toBe(0);
  });
  it("uses podiums, summed ranks, UCI seed and country ID to break tied scores", () => {
    const rows = buildNationsCupStorySnapshot([
      nation("fr", [17, 18], { uciRank: 1 }), nation("be", [17, 17], { uciRank: 50 }),
      nation("de", [null, null], { uciRank: 1 }), nation("au", [17, 17], { uciRank: 50 }),
    ], events, 1, now);
    expect(rows.map(row => row.countryId)).toEqual(["au", "be", "fr", "de"]);
    expect(rows.at(-1)?.rankSum).toBe(9999);
    const victoryTie = buildNationsCupStorySnapshot([nation("be", [1, 17]), nation("fr", [2, 9])], events, 1, now);
    expect(victoryTie.map(row => row.countryId)).toEqual(["be", "fr"]);
    const podiumTie = buildNationsCupStorySnapshot([nation("be", [3, 10]), nation("fr", [5, 6])], events, 1, now);
    expect(podiumTie.map(row => row.countryId)).toEqual(["be", "fr"]);
    const uciTie = buildNationsCupStorySnapshot([nation("aa", [17], { uciRank: 99 }), nation("zz", [17], { uciRank: 1 })], events, 0, now);
    expect(uciTie.map(row => row.countryId)).toEqual(["zz", "aa"]);
  });
  it("keeps group ranks independent from other divisions and groups", () => {
    const rows = buildNationsCupStorySnapshot([
      nation("be", [3]), nation("fr", [1]), nation("de", [1], { groupCode: "B" }),
      nation("ch", [1], { division: 1, groupCode: null }),
    ], events, 0, now);
    expect(getNationsCupStoryPool(rows, 2, "A").map(row => [row.countryId, row.groupRank])).toEqual([["fr", 1], ["be", 2]]);
    expect(getNationsCupStoryPool(rows, 1, null)[0].divisionRank).toBe(1);
  });
  it("preserves official final standings as the authority once every heat is complete", () => {
    const rows = buildNationsCupStorySnapshot([
      nation("be", [1], { points: 12, overallRank: 2, divisionRank: 2, groupRank: 2 }),
      nation("fr", [2], { points: 90, overallRank: 1, divisionRank: 1, groupRank: 1 }),
    ], events, 4, now);
    expect(rows.map(row => [row.countryId, row.points, row.groupRank])).toEqual([["fr", 90, 1], ["be", 12, 2]]);
  });
  it("also uses the official final snapshot when the last event was cancelled", () => {
    const programme = events.map((event, i) => ({ ...event, status: i === 4 ? "cancelled" : "completed" }));
    const rows = buildNationsCupStorySnapshot([nation("be", [1], { points: 60, overallRank: 1, divisionRank: 1, groupRank: 1 })], programme, 3, now);
    expect(rows[0].points).toBe(60);
    expect(getLatestNationsCupStoryIndex(programme, now)).toBe(3);
  });
});

describe("Nations Cup live navigation", () => {
  it("links to the exact division/group race in live and replay", () => {
    const event = { ...events[0], status: "planned" };
    expect(getNationsCupEventAction(event, "2026-12-27T12:59:00Z")).toEqual({ href: "/jeu/courses/event-0-d2-a", label: "Voir la fiche" });
    expect(getNationsCupEventAction(event, "2026-12-27T13:02:00Z").href).toBe("/jeu/resultats/event-0-d2-a/1");
    expect(getNationsCupEventPhase(event, "2026-12-27T13:20:00Z")).toBe("processing");
    expect(getNationsCupEventAction(events[0], now).href).toBe("/jeu/resultats/event-0-d2-a/1?replay=1");
  });
  it("does not describe a future precomputed race as live or finished", () => {
    expect(getNationsCupEventPhase(events[0], "2026-12-27T12:00:00Z")).toBe("upcoming");
  });
});
