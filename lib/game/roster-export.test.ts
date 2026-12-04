import { describe, expect, it } from "vitest";

import { createRosterExport } from "./roster-export";

const rider = {
  id: "coureur-1",
  firstName: "Élodie",
  lastName: "Legrand",
  countryCode: "GB",
  countryName: "Royaume-Uni",
  age: 24,
  potentialStars: 2.5,
  average: 66,
  squadStatus: null,
  protectedLeaderId: "coureur-2",
  ratings: {
    mountain: 60,
    hills: 61,
    flat: 62,
    timeTrial: 63,
    cobbles: 64,
    sprint: 65,
    acceleration: 66,
    downhill: 67,
    endurance: 68,
    resistance: 69,
    recovery: 70,
    breakaway: 71,
    prologue: 72,
  },
};

const input = {
  teamName: "Les Rouleurs",
  gameYear: 6,
  dayNumber: 12,
  riders: [
    rider,
    { ...rider, id: "coureur-2", firstName: "Denise", protectedLeaderId: null },
  ],
  conditions: new Map([
    ["coureur-1", {
      form: 85,
      fatigue: 0,
      morale: 71,
      heightCm: 174,
      weightKg: 64.5,
      baselineWeightKg: 65,
      personalityKey: "sociable" as const,
      abilityCodes: ["etapovore", "panache"],
      seasonRaceDays: 11,
      injury: null,
      formCamp: null,
    }],
  ]),
  equipmentBonuses: new Map([["coureur-1", { mountain: 2, recovery: -1 }]]),
};

describe("createRosterExport", () => {
  it("exports the complete roster with raw rider ratings and separate equipment bonuses", () => {
    const data = createRosterExport({ ...input, locale: "fr" });
    const sheet = data.sheets[0];
    const [first, second] = sheet.rows;
    const firstValue = (column: string) => first[sheet.columns.indexOf(column)];
    const secondValue = (column: string) => second[sheet.columns.indexOf(column)];

    expect(data.title).toBe("Effectif · Les Rouleurs · Saison 6 · J12");
    expect(data.filename).toBe("effectif-s6-j12");
    expect(sheet.repeatColumns).toBe(2);
    expect(first).toHaveLength(sheet.columns.length);
    expect(second).toHaveLength(sheet.columns.length);
    expect(first.slice(0, 6)).toEqual(["Élodie", "Legrand", "Royaume-Uni", "GB", 24, 2.5]);
    expect(firstValue("Leader protégé")).toBe("Denise Legrand");
    expect(firstValue("Note moyenne")).toBe(66);
    expect(first.slice(10, 23)).toEqual([60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72]);
    expect(firstValue("Montagne (MON)")).toBe(60);
    expect(firstValue("Bonus d’équipement")).toBe("MON +2, REC -1");
    expect(firstValue("Fatigue")).toBe(0);
    expect(firstValue("Poids (kg)")).toBe(64.5);
    expect(firstValue("Caractère")).toBe("Sociable");
    expect(firstValue("Capacités spéciales")).toBe("Étapovore, Panache");
    expect(firstValue("Identifiant coureur")).toBe("coureur-1");
    expect(secondValue("Fatigue")).toBeNull();
    expect(secondValue("Poids (kg)")).toBeNull();
    expect(secondValue("Identifiant coureur")).toBe("coureur-2");
  });

  it("localizes the export and preserves missing season information", () => {
    const data = createRosterExport({
      ...input,
      locale: "en",
      gameYear: null,
      dayNumber: null,
    });
    const sheet = data.sheets[0];
    const [row] = sheet.rows;

    expect(data.title).toBe("Squad · Les Rouleurs");
    expect(data.filename).toBe("squad");
    expect(sheet.columns.slice(0, 5)).toEqual(["First name", "Last name", "Nationality", "Country code", "Age"]);
    expect(row[sheet.columns.indexOf("Nationality")]).toBe("United Kingdom");
    expect(row[sheet.columns.indexOf("Mountain (MO)")]).toBe(60);
    expect(row[sheet.columns.indexOf("Season")]).toBeNull();
    expect(row[sheet.columns.indexOf("Day")]).toBeNull();
    expect(row[sheet.columns.indexOf("Rider ID")]).toBe("coureur-1");
  });
});
