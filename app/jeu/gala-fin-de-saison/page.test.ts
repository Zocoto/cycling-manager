import { existsSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ redirect: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
import SeasonFinaleGalaRedirect from "./page";
import GalaRegistrationRedirect from "../inscriptions-gala/page";

describe("former Gala routes", () => {
  afterEach(() => {
    vi.useRealTimers();
    mocks.redirect.mockClear();
  });
  it("keeps the previous edition until the next public launch", () => {
    vi.useFakeTimers().setSystemTime(new Date("2026-12-19T22:59:59.999Z"));
    SeasonFinaleGalaRedirect();
    expect(mocks.redirect).toHaveBeenCalledWith("/jeu/gala-saison-5");
  });
  it("opens the current gala and the registration section from their respective links", () => {
    vi.useFakeTimers().setSystemTime(new Date("2026-12-19T23:00:00Z"));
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
