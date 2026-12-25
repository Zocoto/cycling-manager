import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { GALA_CALENDAR, getCurrentGala, type GalaEdition } from "./gala-calendar";

describe("rotation des galas", () => {
  it("utilise des pages existantes et des fenêtres cohérentes", () => {
    for (const [season, gala] of Object.entries(GALA_CALENDAR)) {
      expect(gala.sourceSeason).toBe(Number(season));
      expect(existsSync(resolve("app", gala.route.slice(1), "page.tsx"))).toBe(true);
      if (gala.registrationOpensAt) {
        expect(Date.parse(gala.registrationOpensAt)).toBeLessThan(Date.parse(gala.closesAt));
      }
      expect(Date.parse(gala.closesAt)).toBeLessThanOrEqual(Date.parse(gala.liveAt));
    }
  });

  it("garde le gala précédent pendant une prépublication et bascule à l’ouverture publique", () => {
    const current = GALA_CALENDAR[6];
    const next: GalaEdition = {
      sourceSeason: 7, name: "Gala suivant", englishName: "Next gala", route: "/jeu/gala-saison-7",
      registrationOpensAt: null, closesAt: "2027-01-28T17:00:00Z", liveAt: "2027-01-29T17:00:00Z",
    };
    const opens = Date.parse("2027-01-18T23:00:00Z");
    expect(getCurrentGala(opens, [next])).toBeNull();
    expect(getCurrentGala(opens, [current, next])).toBe(current);
    const published = { ...next, registrationOpensAt: new Date(opens).toISOString() };
    const schedule = [published, GALA_CALENDAR[5], current];
    expect(getCurrentGala(opens - 1, schedule)).toBe(current);
    expect(getCurrentGala(opens, schedule)).toBe(published);
    expect(getCurrentGala(Date.parse("2027-01-30T12:00:00Z"), schedule)).toBe(published);
  });
});
