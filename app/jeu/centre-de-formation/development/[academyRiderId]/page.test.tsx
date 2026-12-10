import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  client: {},
  authenticatedUser: vi.fn(),
  developmentProfile: vi.fn(),
  publishedProfile: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("NOT_FOUND"); },
  redirect: (href: string) => { throw new Error(`REDIRECT:${href}`); },
}));
vi.mock("@/components/game/game-header", () => ({ GameHeader: () => null }));
vi.mock("@/lib/supabase/authenticated-user", () => ({ getAuthenticatedUser: mocks.authenticatedUser }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: async () => mocks.client }));
vi.mock("@/services/development-team", () => ({ getDevelopmentRiderProfile: mocks.developmentProfile }));
vi.mock("@/services/game-header-data", () => ({ getGameHeaderData: async () => ({ displayName: "DS" }) }));
vi.mock("@/services/published-junior-rider-profile", () => ({ getPublishedJuniorRiderProfile: mocks.publishedProfile }));

import Page from "./page";

const academyRiderId = "00000000-0000-4000-8000-000000000001";
const page = (id = academyRiderId) => Page({ params: Promise.resolve({ academyRiderId: id }) });

describe("junior rider profile navigation", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.authenticatedUser.mockResolvedValue({ data: { user: { id: "viewer" } }, error: null });
    mocks.developmentProfile.mockResolvedValue(null);
    mocks.publishedProfile.mockResolvedValue(null);
  });

  it("renders a published profile for a classified junior without a DevTeam", async () => {
    mocks.publishedProfile.mockResolvedValue({
      riderName: "Jean Cadet",
      teamName: "France",
      countryCode: "FR",
      results: [{
        id: "result-1",
        raceName: "Championnat junior France — Route",
        seasonName: "Saison 5",
        rank: 2,
        scope: "general",
      }],
    });
    const html = renderToStaticMarkup(await page());
    expect(html).toContain("Jean Cadet");
    expect(html).toContain("Championnat junior France — Route");
    expect(html).toContain("Classement final");
    expect(html).not.toContain("Caractéristiques actuelles");
    expect(mocks.publishedProfile).toHaveBeenCalledExactlyOnceWith(mocks.client, academyRiderId);
  });

  it("uses the existing full profile when a DevTeam history exists", async () => {
    mocks.developmentProfile.mockResolvedValue({
      firstName: "Jean", lastName: "Cadet", countryCode: "FR", careerRaceDays: 0,
      currentDevelopmentTeam: null, results: [], history: [],
    });
    await expect(page()).resolves.toBeTruthy();
    expect(mocks.publishedProfile).not.toHaveBeenCalled();
  });

  it("keeps unpublished juniors unavailable and rejects malformed IDs before loading data", async () => {
    await expect(page()).rejects.toThrow("NOT_FOUND");
    await expect(page("invalid")).rejects.toThrow("NOT_FOUND");
    expect(mocks.developmentProfile).toHaveBeenCalledTimes(1);
    expect(mocks.publishedProfile).toHaveBeenCalledTimes(1);
  });

  it("requires login before opening a rider from the results", async () => {
    mocks.authenticatedUser.mockResolvedValue({ data: { user: null }, error: null });
    await expect(page()).rejects.toThrow("REDIRECT:/connexion");
    expect(mocks.developmentProfile).not.toHaveBeenCalled();
    expect(mocks.publishedProfile).not.toHaveBeenCalled();
  });
});
