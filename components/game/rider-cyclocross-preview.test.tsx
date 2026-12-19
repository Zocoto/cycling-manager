import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getGameNavigationGroups, getActiveGameNavigationGroupId } from "@/lib/game/game-navigation";
import { getMobileMoreNavigationGroups } from "@/lib/game/mobile-navigation";
import { cxRatings } from "@/lib/game/cyclocross-types";
import { RiderCyclocrossPreview } from "./rider-cyclocross-preview";

vi.mock("@/lib/game/cyclocross-access", () => ({ canAccessCyclocross: (id: string) => id === "pilot" }));
vi.mock("@/lib/game/cyclocross-types", { spy: true });
vi.mock("@/lib/i18n/server", () => ({ getRequestLocale: async () => "fr" }));
vi.mock("@/components/ui/app-link", () => ({ default: "a" }));

const ratings = {
  mountain: 75, hills: 70, recovery: 77, endurance: 69, resistance: 80, breakaway: 68,
  downhill: 60, acceleration: 90, sprint: 71, flat: 76, cobbles: 90, prologue: 80, timeTrial: 73,
};

describe("private CX ratings", () => {
  beforeEach(() => vi.clearAllMocks());

  it("skips rendering and calculation for everyone outside the pilot", async () => {
    const card = await RiderCyclocrossPreview({ viewerAuthUserId: "other", ratings });
    expect(card).toBeNull();
    expect(cxRatings).not.toHaveBeenCalled();
  });

  it("does not bypass scouting for pilot members", async () => {
    const card = await RiderCyclocrossPreview({ viewerAuthUserId: "pilot", ratings: null });
    expect(card).toBeNull();
    expect(cxRatings).not.toHaveBeenCalled();
  });

  it("renders a separate experimental panel with the two derived scores", async () => {
    const html = renderToStaticMarkup(await RiderCyclocrossPreview({ viewerAuthUserId: "pilot", ratings }));
    expect(html).toContain("Test privé");
    expect(html).toContain('href="/jeu/cyclocross"');
    expect(html).toMatch(/>TER<.*>84<.*>REL<.*>82</);
    expect(html).toContain("70 % PAV");
  });

  it.each(["fr", "en"] as const)("limits desktop and mobile links to the current session (%s)", locale => {
    const privateRaceLink = { href: "/jeu/cyclocross", fr: "Test privé", en: "Private test" };
    const groups = getGameNavigationGroups({ locale, privateRaceLink });
    for (const inventory of [groups, getMobileMoreNavigationGroups(groups)]) {
      expect(getActiveGameNavigationGroupId(inventory, privateRaceLink.href)).toBe("races");
      expect(inventory.flatMap(group => group.links)).toContainEqual([privateRaceLink[locale], privateRaceLink.href]);
    }
    expect(getActiveGameNavigationGroupId(getGameNavigationGroups({ locale }), privateRaceLink.href)).toBeNull();
  });
});
