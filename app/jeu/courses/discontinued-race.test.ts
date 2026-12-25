import { describe, expect, it, vi } from "vitest";

import { getDiscontinuedRaceYears, redirectToDiscontinuedRaceArchive } from "./discontinued-race";

vi.mock("next/navigation", () => ({
  notFound() { throw new Error("404"); },
  redirect(href: string) { throw new Error("redirect " + href); },
}));

function fixture() {
  const rows = [
    { slug: "old-tour", state: "discontinued", status: "completed", year: 4, stages: 3 },
    { slug: "old-tour", state: "discontinued", status: "completed", year: 6, stages: 2 },
    { slug: "old-tour", state: "discontinued", status: "cancelled", year: 7, stages: 3 },
    { slug: "current", state: "active", status: "completed", year: 6, stages: 2 },
    { slug: "no-result", state: "discontinued", status: "cancelled", year: 6, stages: 2 },
  ];
  const from = vi.fn((name: string) => {
    expect(name).toBe("race_editions");
    let matches = rows;
    let projection = "";
    const query = {
      select(columns: string) {
        expect(columns).toContain("race:races!inner");
        projection = columns;
        return query;
      },
      eq(key: string, value: string | number) {
        if (key === "race.slug") matches = matches.filter(r => r.slug === value);
        if (key === "race.status") matches = matches.filter(r => r.state === value);
        if (key === "status") matches = matches.filter(r => r.status === value);
        if (key === "stages.stage_number") {
          expect(projection).toContain("stages!inner");
          matches = matches.filter(r => r.stages >= Number(value));
        }
        return query;
      },
      async returns() {
        return { data: matches.map(r => ({ season: { game_year: r.year } })), error: null };
      },
    };
    return query;
  });
  return { client: { from } as unknown as Parameters<typeof getDiscontinuedRaceYears>[0], from };
}

describe("retired race links", () => {
  it("uses the last completed edition and keeps every prior classification navigable", async () => {
    const { client, from } = fixture();
    await expect(redirectToDiscontinuedRaceArchive(client, "old-tour")).rejects.toThrow("redirect /jeu/courses/old-tour/historique/6");
    expect(from).toHaveBeenCalledTimes(1);
    expect(await getDiscontinuedRaceYears(client, "old-tour")).toEqual([6, 4]);
    await expect(redirectToDiscontinuedRaceArchive(client, "old-tour", 3)).rejects.toThrow("redirect /jeu/courses/old-tour/historique/4");
    await expect(redirectToDiscontinuedRaceArchive(client, "old-tour", 4)).rejects.toThrow("404");
  });

  it.each(["current", "unknown", "no-result", "../old-tour"])("keeps a missing %s edition a 404", async slug => {
    const { client } = fixture();
    await expect(redirectToDiscontinuedRaceArchive(client, slug)).rejects.toThrow("404");
  });
});
