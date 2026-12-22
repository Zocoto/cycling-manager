import { describe, expect, it } from "vitest";

import { SPONSORS } from "./index";
import { RARE_COLORS_NEW_SECTORS_BATCH_26_SPONSORS } from "./rare-colors-new-sectors-batch-26";

const EXPECTED_COUNTRIES = ["AE", "BB", "BH", "BY", "CA", "CZ", "EG", "FI", "LT", "NG"] as const;

describe("rare colors and new sectors sponsor batch 26", () => {
  it("adds ten unique sponsors to ten least-covered countries", () => {
    expect(RARE_COLORS_NEW_SECTORS_BATCH_26_SPONSORS).toHaveLength(10);
    expect(new Set(RARE_COLORS_NEW_SECTORS_BATCH_26_SPONSORS.map((sponsor) => sponsor.id)).size).toBe(10);
    expect(RARE_COLORS_NEW_SECTORS_BATCH_26_SPONSORS.map((sponsor) => sponsor.countryCode).sort()).toEqual([...EXPECTED_COUNTRIES].sort());
  });

  it("uses ten distinct previously uncovered business activities", () => {
    const sectors = RARE_COLORS_NEW_SECTORS_BATCH_26_SPONSORS.map((sponsor) => sponsor.sector.toLowerCase()).join(" ");
    for (const keyword of ["pyrotechnie", "cordages", "orgues", "doublage", "adhésifs", "glace alimentaire", "ventilation", "auditifs", "fiduciaire", "serrures"]) {
      expect(sectors).toContain(keyword);
    }
    expect(new Set(RARE_COLORS_NEW_SECTORS_BATCH_26_SPONSORS.map((sponsor) => sponsor.sector)).size).toBe(10);
  });

  it("uses fifty fresh color values", () => {
    const currentBatchColors = RARE_COLORS_NEW_SECTORS_BATCH_26_SPONSORS.flatMap((sponsor) => Object.values(sponsor.colors));
    const previousColors = SPONSORS
      .filter((sponsor) => !RARE_COLORS_NEW_SECTORS_BATCH_26_SPONSORS.some((candidate) => candidate.id === sponsor.id))
      .flatMap((sponsor) => Object.values(sponsor.colors));
    expect(new Set(currentBatchColors).size).toBe(50);
    expect(currentBatchColors.some((color) => previousColors.includes(color))).toBe(false);
  });

  it("provides three canonical and distinct jersey variants per sponsor", () => {
    for (const sponsor of RARE_COLORS_NEW_SECTORS_BATCH_26_SPONSORS) {
      expect(sponsor.jerseys.map((jersey) => jersey.style)).toEqual(["classic", "modern", "bold"]);
      expect(new Set(sponsor.jerseys.map((jersey) => jersey.imagePath)).size).toBe(3);
      expect(sponsor.jerseys.every((jersey) => jersey.imagePath.endsWith(".webp"))).toBe(true);
    }
  });

  it("keeps all ten entries available in the growing catalog", () => {
    expect(SPONSORS.length).toBeGreaterThanOrEqual(640);
    for (const { id } of RARE_COLORS_NEW_SECTORS_BATCH_26_SPONSORS) {
      expect(SPONSORS.filter((sponsor) => sponsor.id === id)).toHaveLength(1);
    }
    for (const countryCode of EXPECTED_COUNTRIES) {
      expect(SPONSORS.filter((sponsor) => sponsor.countryCode === countryCode).length).toBeGreaterThanOrEqual(4);
    }
  });
});
