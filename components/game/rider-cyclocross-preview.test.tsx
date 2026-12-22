import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getGameNavigationGroups, getActiveGameNavigationGroupId } from "@/lib/game/game-navigation";
import { getMobileMoreNavigationGroups } from "@/lib/game/mobile-navigation";
import { cxRatings } from "@/lib/game/cyclocross-types";
import { getRequestLocale } from "@/lib/i18n/server";
import { RiderProfileSportingCard } from "./rider-profile-sporting-card";
import { RiderCyclocrossPreview } from "./rider-cyclocross-preview";

vi.mock("@/lib/game/cyclocross-access", () => ({ canAccessCyclocross: (id: string) => id === "pilot" }));
vi.mock("@/lib/game/cyclocross-types", { spy: true });
vi.mock("@/lib/i18n/server", () => ({ getRequestLocale: vi.fn(async () => "fr") }));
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

  it.each(["fr", "en"] as const)("shows two CX cells inside the road ratings without a calendar link (%s)", async locale => {
    vi.mocked(getRequestLocale).mockResolvedValueOnce(locale);
    const html = renderToStaticMarkup(
      <RiderProfileSportingCard
        ratings={ratings}
        scoutingReport={null}
        condition={{ form: 90, morale: 80, dayNumber: 1, events: [], moraleEvents: [] }}
        additionalRatings={await RiderCyclocrossPreview({ viewerAuthUserId: "pilot", ratings })}
      />,
    );
    expect(html.match(/data-rating-importance="primary"/g)).toHaveLength(6);
    expect(html.match(/data-rating-importance="secondary"/g)).toHaveLength(7);
    expect(html.match(/data-rating-importance="cyclocross"/g)).toHaveLength(2);
    expect(html).toMatch(/>TER<.*>84<.*>REL<.*>82</);
    expect(html).toContain(locale === "fr" ? "70 % PAV" : "70% cobbles");
    expect(html).toContain(locale === "fr" ? "Relance" : "Kick");
    expect(html).not.toContain("/jeu/cyclocross");
    expect(html).not.toContain("Test privé");
  });

  it.each(["fr", "en"] as const)("limits desktop and mobile links to the current session (%s)", locale => {
    const privateRaceLink = { href: "/jeu/cyclocross", fr: "Cyclo-cross", en: "Cyclocross" };
    const groups = getGameNavigationGroups({ locale, privateRaceLink });
    expect(getActiveGameNavigationGroupId(groups, privateRaceLink.href)).toBe("races");
    expect(groups.flatMap(group => group.links)).toContainEqual([privateRaceLink[locale], privateRaceLink.href]);
    expect(getMobileMoreNavigationGroups(groups, privateRaceLink.href).flatMap(group => group.links))
      .not.toContainEqual([privateRaceLink[locale], privateRaceLink.href]);
    expect(getActiveGameNavigationGroupId(getGameNavigationGroups({ locale }), privateRaceLink.href)).toBeNull();
  });
});
