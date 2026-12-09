import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CyclogazetteEdition } from "@/lib/game/cyclogazette";
import type { PublicGameNewsItem } from "@/lib/game/public-game-news";
import { DEFAULT_AMATEUR_JERSEY } from "@/lib/amateur-team";
import { resolvePublicGameNewsTeamJersey } from "@/lib/game/public-game-news";

const mocks = vi.hoisted(() => ({ load: vi.fn(), admin: {} }));
vi.mock("@/lib/performance/compact-data-cache", () => ({ compactDataCache: (fn: unknown) => fn }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => mocks.admin }));
vi.mock("@/services/public-game-news-secondary-sponsors", () => ({
  loadPublicGameNewsSecondarySponsors: mocks.load,
  publicGameNewsTeamSeasonKey: (teamId: string, seasonId: string) => `${teamId}:${seasonId}`,
}));
vi.mock("@/services/public-game-news", () => ({ getCyclogazetteNewsItems: async () => [] }));
import { hydrateCyclogazetteSecondarySponsors } from "./cyclogazette-secondary-sponsors";
import { getCyclogazetteEditionById, getLatestCyclogazetteEdition } from "./cyclogazette";

const TEAM_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_TEAM_ID = "22222222-2222-4222-8222-222222222222";
const secondary = {
  secondarySponsor: { id: "partner", name: "Partner", countryCode: "BE", countryName: "Belgique", prestige: 3 as const, primaryColor: "#123456", accentColor: "#ABCDEF", logoVariant: "wordmark" as const },
  secondaryLogoPlacement: { xPercent: 45, yPercent: 50, scale: 0.8, rotationDegrees: 5, colorMode: "white" as const },
};
function story(id = "victory", teamId = TEAM_ID): PublicGameNewsItem {
  return {
    id, kind: "victory", title: "Une victoire", detail: "Le récit est archivé.", happenedAt: "2026-12-08T17:00:00Z",
    profileLinks: [{ kind: "team", label: "Équipe archivée", href: `/jeu/equipes/${teamId}` }],
    visual: {
      person: { kind: "rider", profileKey: null, seed: "rider", age: 24, label: "Portrait" },
      team: {
        name: "Équipe archivée", logoPath: null, sponsorName: "Principal archivé",
        jerseyArtwork: { kind: "sponsor", imagePath: "/sponsors/old-season/jersey.png" },
        jersey: resolvePublicGameNewsTeamJersey({ amateurJersey: DEFAULT_AMATEUR_JERSEY }),
        colors: { primary: "#123456", secondary: "#ABCDEF", accent: "#000000", background: "#ffffff", text: "#000000" },
      },
    },
  };
}
function edition(): CyclogazetteEdition {
  return {
    id: "issue", issueNumber: 8, seasonName: "Saison archivée", dayNumber: 8, issueDate: "2026-12-08", title: "Gazette", subtitle: "À la Une", publishedAt: "2026-12-08T19:00:00Z",
    content: { lead: story(), raceStories: [story("recap")], raceHighlights: [story("highlight")], mercatoStories: [story("transfer", OTHER_TEAM_ID)], reactions: [], tourSummaries: [] },
  };
}
beforeEach(() => { vi.clearAllMocks(); mocks.load.mockResolvedValue(new Map([[`${TEAM_ID}:season`, secondary]])); });

describe("restauration du sponsor secondaire des anciennes gazettes", () => {
  it("enrichit toutes les rubriques en un lot daté et conserve le maillot principal archivé", async () => {
    const original = edition();
    const saved = structuredClone(original);
    const result = await hydrateCyclogazetteSecondarySponsors(original, "season");
    expect(mocks.load).toHaveBeenCalledExactlyOnceWith(mocks.admin, {
      teamSeasons: [{ team_id: TEAM_ID, season_id: "season" }, { team_id: OTHER_TEAM_ID, season_id: "season" }], at: original.publishedAt,
    });
    for (const item of [result.content.lead, ...result.content.raceStories, ...result.content.raceHighlights]) {
      expect(item?.visual?.team).toMatchObject({ ...secondary, jerseyArtwork: saved.content.lead?.visual?.team?.jerseyArtwork, name: "Équipe archivée", sponsorName: "Principal archivé" });
    }
    expect(result.content.mercatoStories[0].visual?.team?.secondarySponsor).toBeNull();
    expect(result.title).toBe(saved.title);
    expect(result.content.lead?.detail).toBe(saved.content.lead?.detail);
    expect(original).toEqual(saved);
  });

  it("ne recharge ni ne remplace un snapshot complet ou une absence explicite", async () => {
    const original = edition();
    const stories = [original.content.lead!, ...original.content.raceStories, ...original.content.raceHighlights, ...original.content.mercatoStories];
    stories.forEach((item, index) => {
      Object.assign(item.visual!.team!, index === 0 ? secondary : { secondarySponsor: null, secondaryLogoPlacement: null });
    });
    expect(await hydrateCyclogazetteSecondarySponsors(original, "season")).toBe(original);
    expect(mocks.load).not.toHaveBeenCalled();
  });

  it("ne devine pas une identité sans lien d’équipe fiable et ignore les maillots amateurs", async () => {
    const original = edition();
    original.content.lead!.profileLinks = [
      { kind: "team", label: "Autre", href: `/jeu/equipes/${TEAM_ID}` },
      { kind: "team", label: "Encore une autre", href: `/jeu/equipes/${OTHER_TEAM_ID}` },
    ];
    original.content.raceStories[0].profileLinks = [];
    original.content.raceHighlights[0].profileLinks = [{ kind: "team", label: "Équipe archivée", href: "https://example.com/team" }];
    original.content.mercatoStories[0].visual!.team!.jerseyArtwork = { kind: "amateur", jersey: DEFAULT_AMATEUR_JERSEY };
    expect(await hydrateCyclogazetteSecondarySponsors(original, "season")).toBe(original);
    expect(mocks.load).not.toHaveBeenCalled();
  });

  it("associe le lien de l’équipe représentée quand un article cite deux équipes", async () => {
    const original = edition();
    original.content.lead!.profileLinks!.push({ kind: "team", label: "Vendeur", href: `/jeu/equipes/${OTHER_TEAM_ID}` });
    const result = await hydrateCyclogazetteSecondarySponsors(original, "season");
    expect(result.content.lead?.visual?.team?.secondarySponsor).toEqual(secondary.secondarySponsor);
  });

  it("conserve une gazette consultable si la restauration cosmétique est indisponible", async () => {
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.load.mockRejectedValue(new Error("unavailable"));
    const original = edition();
    expect(await hydrateCyclogazetteSecondarySponsors(original, "season")).toBe(original);
    expect(errorLog).toHaveBeenCalledOnce();
    errorLog.mockRestore();
  });

  it("applique la restauration à la dernière édition comme à la lecture par archive, sans écriture", async () => {
    const saved = edition();
    const from = vi.fn((table: string) => {
      const chain = {
        select: () => chain, eq: () => chain, order: () => chain, limit: () => chain,
        maybeSingle: async () => ({ data: table === "seasons" ? { name: saved.seasonName } : {
          id: "33333333-3333-4333-8333-333333333333", season_id: "season", issue_number: saved.issueNumber,
          title: saved.title, subtitle: saved.subtitle, issue_date: saved.issueDate, published_at: saved.publishedAt,
          content: saved.content, season_days: { day_number: saved.dayNumber },
        }, error: null }),
      };
      return chain;
    });
    Object.assign(mocks.admin, { from });
    const latest = await getLatestCyclogazetteEdition(new Date("2026-12-09T12:00:00Z"));
    const archive = await getCyclogazetteEditionById("33333333-3333-4333-8333-333333333333");
    expect(latest?.content.lead?.visual?.team?.secondarySponsor).toEqual(secondary.secondarySponsor);
    expect(archive?.content.lead?.visual?.team?.secondaryLogoPlacement).toEqual(secondary.secondaryLogoPlacement);
    expect(from.mock.calls.map(([table]) => table)).toEqual(["cyclogazette_editions", "seasons", "cyclogazette_editions", "seasons"]);
  });
});
