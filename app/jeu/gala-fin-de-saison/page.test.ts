import { existsSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ redirect: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
import SeasonFinaleGalaRedirect from "./page";
import GalaRegistrationRedirect from "../inscriptions-gala/page";

describe("former Gala routes", () => {
  it("opens the results and archived registration from the respective links", () => {
    SeasonFinaleGalaRedirect();
    GalaRegistrationRedirect();
    expect(mocks.redirect.mock.calls).toEqual([
      ["/jeu/gala-saison-5"],
      ["/jeu/gala-saison-5?vue=programme#inscriptions-gala-s5"],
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
