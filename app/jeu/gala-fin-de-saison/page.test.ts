import { existsSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ redirect: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
import SeasonFinaleGalaRedirect from "./page";
import GalaRegistrationRedirect from "../inscriptions-gala/page";

describe("former Gala routes", () => {
  it("opens the current gala and the registration section from their respective links", () => {
    SeasonFinaleGalaRedirect();
    GalaRegistrationRedirect();
    expect(mocks.redirect.mock.calls).toEqual([
      ["/jeu/gala-saison-6"],
      ["/jeu/gala-saison-6#inscriptions-gala-s6"],
    ]);
  });

  it("retains neither the Season 4 pages nor their lineup API", () => {
    for (const route of [
      "../../apercus/gala-saison-4/page.tsx",
      "../gala-saison-4/page.tsx",
      "../../api/game/gala-s4/entries/route.ts",
    ]) {
      expect(existsSync(new URL(route, import.meta.url))).toBe(false);
    }
  });
});
