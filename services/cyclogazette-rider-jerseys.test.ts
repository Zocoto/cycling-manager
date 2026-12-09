import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CyclogazetteEdition } from "@/lib/game/cyclogazette";
import type { PublicGameNewsItem } from "@/lib/game/public-game-news";
import { FREE_AGENT_RIDER_JERSEY, createNationalChampionRiderJersey } from "@/lib/rider-jersey";

const mocks = vi.hoisted(() => ({ jerseys: vi.fn(), admin: {} as unknown }));
vi.mock("@/services/rider-preview-championship-jersey", () => ({ getRiderChampionshipJerseyOverrides: mocks.jerseys }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => mocks.admin }));
vi.mock("@/services/public-game-news", () => ({ getCyclogazetteNewsItems: async () => [] }));
vi.mock("@/services/cyclogazette-secondary-sponsors", () => ({ hydrateCyclogazetteSecondarySponsors: async (edition: unknown) => edition }));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
import { hydrateCyclogazetteRiderJerseys } from "./cyclogazette-rider-jerseys";
import { getCyclogazetteEditionById, getLatestCyclogazetteEdition } from "./cyclogazette";

const firstRiderId = "11111111-1111-4111-8111-111111111111";
const secondRiderId = "22222222-2222-4222-8222-222222222222";
const issueId = "33333333-3333-4333-8333-333333333333";
const national = createNationalChampionRiderJersey({ countryCode: "GE", championshipType: "road" });

function story(id = "victory", riderId = firstRiderId): PublicGameNewsItem {
  return {
    id, kind: "victory", title: "Une victoire archivée", detail: "Le récit original et son classement sont conservés.", happenedAt: "2026-11-02T17:00:00Z",
    profileLinks: [{ kind: "rider", label: "Jean Martin", href: `/jeu/coureurs/${riderId}` }],
    visual: {
      person: { kind: "rider", profileKey: "europe_west", seed: "42", age: 24, label: "Portrait de Jean Martin" },
      team: {
        name: "Club archivé", sponsorName: "Sponsor archivé", logoPath: null,
        jersey: { ...FREE_AGENT_RIDER_JERSEY, status: "sponsored", imagePath: "/sponsors/archive/jersey.webp" },
        jerseyArtwork: { kind: "sponsor", imagePath: "/sponsors/archive/jersey.webp" },
        colors: { primary: "#123456", secondary: "#abcdef", accent: "#eeeeee", background: "#ffffff", text: "#000000" },
      },
    },
  };
}
function edition(): CyclogazetteEdition {
  return {
    id: issueId, issueNumber: 110, seasonName: "Saison archivée", dayNumber: 10, issueDate: "2026-11-02", title: "La Cyclogazette", subtitle: "La Une archivée", publishedAt: "2026-11-02T19:00:00Z",
    content: { lead: story(), raceStories: [story("recap")], raceHighlights: [story("highlight")], mercatoStories: [story("transfer", secondRiderId)], reactions: [], tourSummaries: [] },
  };
}
beforeEach(() => { vi.clearAllMocks(); mocks.jerseys.mockResolvedValue({ [firstRiderId]: national }); });

describe("Gazette current championship portraits", () => {
  it("loads all portrait riders in one deduplicated batch while preserving archived stories and club kits", async () => {
    const original = edition();
    const snapshot = structuredClone(original);
    const result = await hydrateCyclogazetteRiderJerseys(original);
    expect(mocks.jerseys).toHaveBeenCalledExactlyOnceWith([firstRiderId, secondRiderId]);
    expect(result.content.lead?.visual?.person).toMatchObject({ kind: "rider", jersey: national });
    expect(result.content.raceStories[0].visual?.person).toMatchObject({ kind: "rider", jersey: national });
    expect(result.content.raceHighlights[0].visual?.person).toMatchObject({ kind: "rider", jersey: national });
    expect(result.content.mercatoStories[0].visual?.person).toMatchObject({ kind: "rider", jersey: null });
    expect(result.content.lead?.visual?.team).toBe(original.content.lead?.visual?.team);
    expect(result.content.lead?.detail).toBe(snapshot.content.lead?.detail);
    expect(result.content.raceStories[0].title).toBe(snapshot.content.raceStories[0].title);
    expect(result.issueDate).toBe(snapshot.issueDate);
    expect(result.publishedAt).toBe(snapshot.publishedAt);
    expect(original).toEqual(snapshot);
  });

  it("does not guess a rider from ambiguous, external, missing or non-rider profile links", async () => {
    const original = edition();
    original.content.lead!.profileLinks = [
      { kind: "rider", label: "Un autre", href: `/jeu/coureurs/${firstRiderId}` },
      { kind: "rider", label: "Encore un autre", href: `/jeu/coureurs/${secondRiderId}` },
    ];
    original.content.raceStories[0].profileLinks = [];
    original.content.raceHighlights[0].profileLinks = [{ kind: "rider", label: "Jean Martin", href: `https://example.com/jeu/coureurs/${firstRiderId}` }];
    original.content.mercatoStories[0].visual!.person = { kind: "director", avatarKey: null, avatarFrameKey: null, label: "Jean Martin" };
    expect(await hydrateCyclogazetteRiderJerseys(original)).toBe(original);
    expect(mocks.jerseys).not.toHaveBeenCalled();
  });

  it("selects the portrait's named rider when an article mentions multiple riders", async () => {
    const original = edition();
    original.content.lead!.profileLinks!.push({ kind: "rider", label: "Axel Dupont", href: `/jeu/coureurs/${secondRiderId}` });
    const result = await hydrateCyclogazetteRiderJerseys(original);
    expect(result.content.lead?.visual?.person).toMatchObject({ kind: "rider", jersey: national });
    expect(mocks.jerseys).toHaveBeenCalledOnce();
  });

  it("keeps the original newspaper available if cosmetic metadata cannot be loaded", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.jerseys.mockRejectedValue(new Error("unavailable"));
    const original = edition();
    expect(await hydrateCyclogazetteRiderJerseys(original)).toBe(original);
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });

  it("enriches both the latest edition and archive reads without writing the archived edition", async () => {
    const original = edition();
    const from = vi.fn((table: string) => {
      const query = {
        select: () => query, eq: () => query, order: () => query, limit: () => query,
        maybeSingle: async () => ({ data: table === "seasons" ? { name: original.seasonName } : {
          id: original.id, season_id: "old-season", issue_number: original.issueNumber, issue_date: original.issueDate,
          title: original.title, subtitle: original.subtitle, published_at: original.publishedAt,
          content: original.content, season_days: { day_number: original.dayNumber },
        }, error: null }),
      };
      return query;
    });
    mocks.admin = { from };
    const latest = await getLatestCyclogazetteEdition(new Date("2026-12-09T12:00:00Z"));
    const archive = await getCyclogazetteEditionById(issueId);
    expect(latest?.content.lead?.visual?.person).toMatchObject({ kind: "rider", jersey: national });
    expect(archive?.content.lead?.visual?.person).toMatchObject({ kind: "rider", jersey: national });
    expect(archive?.content.lead?.visual?.team).toEqual(original.content.lead?.visual?.team);
    expect(from.mock.calls.map(([table]) => table)).toEqual(["cyclogazette_editions", "seasons", "cyclogazette_editions", "seasons"]);
    expect(mocks.jerseys).toHaveBeenCalledTimes(2);
  });
});
