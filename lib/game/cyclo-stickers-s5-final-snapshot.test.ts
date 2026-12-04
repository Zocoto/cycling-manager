import { describe, expect, it } from "vitest";
import {
  assertReviewedCycloStickersFinalSnapshot,
  CYCLO_STICKERS_S5_EDITION,
  createCycloStickersS5FinalSnapshot,
} from "./cyclo-stickers-final-snapshot";
import { createFinalCycloStickersSourceFixture } from "./cyclo-stickers-final-snapshot.fixture";
import { assertPublishedCycloStickersSnapshot } from "./cyclo-stickers-published-snapshot";

function createS5Source() {
  const base = createFinalCycloStickersSourceFixture();
  const championships = base.championships.filter(row => row.type !== "quadrennial_road");
  const used = new Set([...base.ranking, ...base.bonusRanking, ...championships].map(row => row.riderId));
  const cumbre = base.teams[0];
  cumbre.name = "Cumbre de recette";
  return {
    ...base,
    capturedAt: "2026-12-04T00:05:00Z",
    season: { ...base.season, gameYear: 5, startsOn: "2026-11-06", endsOn: "2026-12-03" },
    identityCapture: {
      kind: "s5-frozen-identity-evidence", sourceSeasonId: base.season.id,
      capturedAt: "2026-12-03T17:29:00Z", capturedUntil: "2026-12-03T23:00:00Z", sha256: "1".repeat(64),
    },
    championships,
    riders: base.riders.filter(row => used.has(row.id)).map(row => row.teamId === cumbre.teamId ? { ...row, teamName: cumbre.name } : row),
    grandTours: ["Boucle", "Corsa", "Ruta"].map((raceName, index) => ({
      sourceSeasonId: base.season.id, raceEditionId: `10000000-0000-4000-8000-00000000001${index}`,
      raceName, riderId: base.ranking[0].riderId, riderName: base.riders[0].name, teamId: cumbre.teamId, teamName: cumbre.name,
    })),
  };
}

describe("completed S5 Cyclo-Stickers catalogue", () => {
  it("uses the complete 72-slot plan with actual S5 championships and two distinct editorial memories", () => {
    const snapshot = createCycloStickersS5FinalSnapshot(createS5Source());
    expect(snapshot).toMatchObject({ edition: CYCLO_STICKERS_S5_EDITION, sourceSeason: 5, collectionSeason: 6, gamesEdition: false });
    expect(snapshot.cards.map(row => row.number)).toEqual(Array.from({ length: 72 }, (_, index) => index + 1));
    expect(snapshot.cards.filter(row => row.kind === "team")).toHaveLength(5);
    expect(snapshot.cards.filter(row => row.kind === "continental")).toHaveLength(10);
    expect(snapshot.cards.filter(row => row.kind === "world")).toHaveLength(2);
    expect(snapshot.cards.filter(row => row.kind === "games")).toHaveLength(0);
    expect(snapshot.cards.filter(row => row.rarityOverride === "holographic").map(row => row.id)).toEqual([
      "intro:legend:cyclo-quizz-s5", "intro:legend:cumbre-s5",
    ]);
    expect(snapshot.cards.slice(69).map(row => row.rank)).toEqual([71, 93, 128]);
    expect(() => assertReviewedCycloStickersFinalSnapshot(snapshot, "completed")).not.toThrow();
    expect(() => assertPublishedCycloStickersSnapshot(snapshot)).not.toThrow();
  });

  it("rejects unfinished seasons, missing evidence, mixed jerseys and an unproven grand-tour treble", () => {
    const source = createS5Source();
    for (const candidate of [
      { ...source, season: { ...source.season, status: "active" } },
      { ...source, identityCapture: undefined },
      { ...source, riders: source.riders.map((row, i) => i ? row : { ...row, jerseySeasonId: "10000000-0000-4000-8000-000000000006" }) },
      { ...source, championships: source.championships.slice(1) },
      { ...source, grandTours: source.grandTours.slice(1) },
      { ...source, grandTours: source.grandTours.map((row, i) => i ? row : { ...row, teamId: source.teams[1].teamId }) },
    ]) expect(() => createCycloStickersS5FinalSnapshot(candidate)).toThrow();

    const snapshot = createCycloStickersS5FinalSnapshot(source);
    snapshot.cards[67].name = "Souvenir remplacé";
    expect(() => assertPublishedCycloStickersSnapshot(snapshot)).toThrow();
  });
});
