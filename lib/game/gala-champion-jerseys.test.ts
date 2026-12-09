import { statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import gallery from "@/data/gala-champion-jerseys.json";
import { getRiderNationalChampionJerseys } from "./gala-champion-jerseys";

const hamidouBeye = "913a7054-b7d4-4c51-a220-2748a50a2242";
const nigerRoadTitle = {
  seasonId: "7ea43c15-30fd-4878-b18f-ab2a43ad3be8",
  countryCode: "NE",
  type: "road",
  isActive: true,
} as const;

describe("maillots de champions du gala", () => {
  it("associe la tenue du gala au titre réel, y compris après sa fin", () => {
    const formerTitle = { ...nigerRoadTitle, isActive: false };
    const currentTitle = { ...nigerRoadTitle, countryCode: "FR" };

    expect(getRiderNationalChampionJerseys(hamidouBeye, [formerTitle, currentTitle])).toEqual([
      { title: currentTitle, galaJersey: null },
      {
        title: formerTitle,
        galaJersey: expect.objectContaining({
          galaGameYear: 5,
          titleGameYear: 5,
          teamName: "Bajja Bitter",
          imagePath: "/images/gala/champion-jerseys/s5/baj_ner.webp",
        }),
      },
    ]);
  });

  it("utilise le maillot normal pour un autre titre ou un autre coureur", () => {
    const otherTitles = [
      { ...nigerRoadTitle, seasonId: "other-season" },
      { ...nigerRoadTitle, type: "time_trial" as const },
      { ...nigerRoadTitle, countryCode: "FR", isActive: false },
    ];

    expect(getRiderNationalChampionJerseys(hamidouBeye, otherTitles)).toEqual([
      { title: otherTitles[0], galaJersey: null },
      { title: otherTitles[1], galaJersey: null },
    ]);
    expect(getRiderNationalChampionJerseys("other-rider", [nigerRoadTitle])).toEqual([
      { title: nigerRoadTitle, galaJersey: null },
    ]);
  });

  it("distribue chaque miniature du catalogue sous forme d’image statique légère", () => {
    const jerseys = Object.values(gallery).flat();
    expect(jerseys).toHaveLength(52);
    expect(new Set(jerseys.map((jersey) => jersey.imagePath)).size).toBe(jerseys.length);

    for (const jersey of jerseys) {
      const file = statSync(path.join(process.cwd(), "public", jersey.imagePath));
      expect(file.size).toBeGreaterThan(0);
      expect(file.size).toBeLessThan(25_600);
    }
  });
});
