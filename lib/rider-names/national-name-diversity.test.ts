import { describe, expect, it } from "vitest";
import africa from "@/data/rider-names/national/africa.json";
import { generateRiderIdentities, hasRiderNameLibrary } from "./generate-rider-identities";
import { isUsableGeneratedName } from "./name-quality.mjs";

const folded = (s: string) => s.normalize("NFKD").toLowerCase().replace(/[\p{M}\s'’.-]/gu, "");

describe("country-specific names", () => {
  it("uses a separate validated pool for each of the 40 African countries sharing a base profile", () => {
    expect(Object.keys(africa)).toHaveLength(40);
    for (const [countryCode, pool] of Object.entries(africa)) {
      expect(hasRiderNameLibrary(pool.profileCode)).toBe(true);
      for (const list of [pool.firstNames, pool.lastNames]) {
        expect(list.length, countryCode).toBeGreaterThanOrEqual(100);
        expect(list.every(isUsableGeneratedName), countryCode).toBe(true);
        expect(new Set(list.map(folded)).size, countryCode).toBe(list.length);
      }
      const recent = Array.from({ length: 36 }, (_, i) => ({
        first_name: folded(pool.firstNames[i]), last_name: folded(pool.lastNames[i]),
      }));
      const draws = generateRiderIdentities(pool.profileCode, 12, { countryCode, recent });
      for (const person of draws) {
        expect(pool.firstNames.slice(36), countryCode).toContain(person.first_name);
        expect(pool.lastNames.slice(36), countryCode).toContain(person.last_name);
        expect(folded(person.first_name)).not.toBe(folded(person.last_name));
      }
    }
  });

  it("uses each country's context in a shared market batch", () => {
    const countries = ["BW", "AO", "LS", "ZM", "SZ", "ZW"] as const;
    const batch = generateRiderIdentities("southern_africa", countries.length,
      countries.map(countryCode => ({ countryCode, recent: [] })));
    batch.forEach((person, i) => {
      expect(africa[countries[i]].firstNames).toContain(person.first_name);
      expect(africa[countries[i]].lastNames).toContain(person.last_name);
    });
    expect(new Set(batch.map(row => row.first_name)).size).toBe(countries.length);
    expect(new Set(batch.map(row => row.last_name)).size).toBe(countries.length);
  });

  it("still supplies a full batch if the entire local pool was used", () => {
    const recent = Array.from({ length: Math.max(africa.SZ.firstNames.length, africa.SZ.lastNames.length) }, (_, index) => ({
      first_name: africa.SZ.firstNames[index] ?? "", last_name: africa.SZ.lastNames[index] ?? "",
    }));
    const batch = generateRiderIdentities("southern_africa", 7, { countryCode: "SZ", recent });
    expect(batch).toHaveLength(7);
    expect(batch.every(row => !africa.SZ.lastNames.includes(row.last_name))).toBe(true);
  });
});
