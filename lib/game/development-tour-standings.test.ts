import { describe, expect, it } from "vitest";

import { buildTourCheckpoints } from "./development-tour-standings";

function tour(count: number) {
  return {
    id: "giro",
    stages: Array.from({ length: count }, (_, i) => ({ id: `s${i + 1}`, number: i + 1 })),
  };
}

function result(key: string, stage: number | null, seconds: number) {
  return {
    id: `${key}-${stage ?? "gc"}`,
    race_edition_id: "giro",
    stage_id: stage === null ? null : `s${stage}`,
    result_scope: stage === null ? "general" as const : "stage" as const,
    competitor_key: key,
    elapsed_time_seconds: seconds,
  };
}

describe("buildTourCheckpoints", () => {
  it("cumule les temps du Piccolo Giro dans l’ordre des étapes, même quand le leader perd le chrono", () => {
    const race = tour(5);
    race.stages.reverse();
    const rows = [
      ...[10698, 11921, 1900, 12415, 11219].map((time, i) => result("a", i + 1, time)),
      ...[10723, 11928, 1879, 12429, 11222].map((time, i) => result("b", i + 1, time)),
    ].reverse();
    const gc = buildTourCheckpoints(race, rows);

    expect(gc.size).toBe(10);
    expect(gc.get("a-1")).toEqual({ rank: 1, seconds: 10698 });
    expect(gc.get("b-2")).toEqual({ rank: 2, seconds: 22651 });
    expect(gc.get("a-3")).toEqual({ rank: 1, seconds: 24519 });
    expect(gc.get("b-3")).toEqual({ rank: 2, seconds: 24530 });
    expect(gc.get("a-5")).toEqual({ rank: 1, seconds: 48153 });
    expect(gc.get("b-5")).toEqual({ rank: 2, seconds: 48181 });
  });

  it("départage les temps égaux par clé du concurrent, indépendamment de l’ordre d’arrivée", () => {
    const gc = buildTourCheckpoints(tour(3), [
      result("virtual:b", 1, 120), result("virtual:a", 1, 100),
      result("virtual:b", 2, 80), result("virtual:a", 2, 100),
    ]);

    expect(gc.get("virtual:a-2")).toEqual({ rank: 1, seconds: 200 });
    expect(gc.get("virtual:b-2")).toEqual({ rank: 2, seconds: 200 });
  });

  it("écarte les parcours incomplets et arrête le cumul à la première étape non publiée", () => {
    const gc = buildTourCheckpoints(tour(5), [
      result("a", 1, 100), result("b", 1, 110),
      result("b", 2, 120), result("c", 2, 90),
      result("b", 3, 110), result("a", 3, 100), result("c", 3, 90),
      { ...result("b", 4, 100), race_edition_id: "autre" },
      result("b", 5, 120),
    ]);

    expect(gc.size).toBe(4);
    expect(gc.get("a-1")).toEqual({ rank: 1, seconds: 100 });
    expect(gc.get("b-2")).toEqual({ rank: 1, seconds: 230 });
    expect(gc.get("b-3")).toEqual({ rank: 1, seconds: 340 });
    expect(gc.has("a-3")).toBe(false);
    expect(gc.has("b-5")).toBe(false);
  });

  it("conserve les généraux intermédiaires et laisse le dernier mot au général officiel du tour concerné", () => {
    const race = tour(2);
    const stages = [result("a", 1, 120), result("a", 2, 110)];
    const otherFinal = { ...result("b", null, 220), race_edition_id: "autre" };
    expect(buildTourCheckpoints(race, [...stages, otherFinal]).get("a-2"))
      .toEqual({ rank: 1, seconds: 230 });

    const gc = buildTourCheckpoints(race, [...stages, result("a", null, 230)]);
    expect(gc.size).toBe(1);
    expect(gc.get("a-1")).toEqual({ rank: 1, seconds: 120 });
  });
});
