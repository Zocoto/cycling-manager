import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SEASON_FIVE_GALA } from "@/lib/game/season-five-gala";
import { GALA_S5_REPLAY_URL, getSeasonFiveGalaReplayEmbedUrl } from "@/lib/game/season-five-gala-replay";
import nextConfig from "@/next.config";

const mocks = vi.hoisted(() => ({
  client: vi.fn(),
  auth: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  admin: vi.fn(),
  header: vi.fn(),
  fetch: vi.fn(),
  preview: vi.fn(),
  redirect: vi.fn(),
  notFound: vi.fn(),
  context: vi.fn(),
  startlists: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: mocks.client }));
vi.mock("@/lib/supabase/authenticated-user", () => ({ getAuthenticatedUser: mocks.auth }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: mocks.admin }));
vi.mock("@/services/game-header-data", () => ({ getGameHeaderData: mocks.header }));
vi.mock("@/components/game/season-five-gala-preview", () => ({ SeasonFiveGalaPreview: mocks.preview }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect, notFound: mocks.notFound }));
vi.mock("@/services/season-five-gala-registration", () => ({ getCurrentSeasonFiveGalaContext: mocks.context }));
vi.mock("@/services/season-five-gala-public-startlists", () => ({ getSeasonFiveGalaPublicStartlists: mocks.startlists }));

import SeasonFiveGalaPreviewPage, { dynamic, metadata } from "./page";

const allowedUsers = [
  ["Zocoto", "58140add-54c6-40af-9528-f823d0051d0f"],
  ["Gouille", "ee244935-5722-4626-a28f-dc3cf63aa6f4"],
  ["another DS", "f4a4c24e-b534-4a5f-adbc-8f259189b86c"],
] as const;
const loginPath = "/connexion?returnTo=%2Fjeu%2Fgala-saison-5";
const client = { from: mocks.from, rpc: mocks.rpc };
const archivedProgram = { searchParams: Promise.resolve({ vue: "programme" }) };

function expectNoGameReads() {
  expect(mocks.from).not.toHaveBeenCalled();
  expect(mocks.rpc).not.toHaveBeenCalled();
  expect(mocks.admin).not.toHaveBeenCalled();
  expect(mocks.header).not.toHaveBeenCalled();
  expect(mocks.fetch).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.client.mockResolvedValue(client);
  mocks.auth.mockResolvedValue({ data: { user: null }, error: null });
  mocks.context.mockResolvedValue({ isOpen: true, closesAt: SEASON_FIVE_GALA.registrationClosesAt,
    team: null, program: null, selections: {}, riders: [] });
  mocks.startlists.mockResolvedValue(null);
  mocks.preview.mockImplementation(() => <article data-gala-s5-preview>Gala S5 registrations</article>);
  mocks.redirect.mockImplementation((path: string) => { throw new Error(`REDIRECT:${path}`); });
  mocks.notFound.mockImplementation(() => { throw new Error("NOT_FOUND"); });
  vi.stubGlobal("fetch", mocks.fetch);
  for (const trap of [mocks.from, mocks.rpc, mocks.admin, mocks.header, mocks.fetch]) {
    trap.mockImplementation(() => { throw new Error("Unexpected gameplay read"); });
  }
});

afterEach(() => { vi.unstubAllGlobals(); });

describe("official season-five gala page access", () => {
  it.each(allowedUsers)("renders the gala for the authenticated %s account", async (_name, id) => {
    mocks.auth.mockResolvedValue({ data: { user: { id, email: "unrelated@example.test" } }, error: null });

    const html = renderToStaticMarkup(await SeasonFiveGalaPreviewPage(archivedProgram));

    expect(html).toContain("data-gala-s5-preview");
    expect(mocks.preview).toHaveBeenCalledOnce();
    expect(mocks.client).toHaveBeenCalledOnce();
    expect(mocks.auth).toHaveBeenCalledExactlyOnceWith(client);
    expect(mocks.context).toHaveBeenCalledExactlyOnceWith(client);
    expect(mocks.startlists).toHaveBeenCalledExactlyOnceWith(client);
    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(mocks.notFound).not.toHaveBeenCalled();
    expectNoGameReads();
  });

  it("redirects an anonymous session to the exact safe local return path", async () => {
    await expect(SeasonFiveGalaPreviewPage()).rejects.toThrow(`REDIRECT:${loginPath}`);
    expect(mocks.redirect).toHaveBeenCalledExactlyOnceWith(loginPath);
    const destination = new URL(loginPath, "https://cyclostratege.fr");
    expect(destination.origin).toBe("https://cyclostratege.fr");
    expect(destination.searchParams.get("returnTo")).toBe(SEASON_FIVE_GALA.route);
    expect(mocks.preview).not.toHaveBeenCalled();
    expect(mocks.notFound).not.toHaveBeenCalled();
    expect(mocks.context).not.toHaveBeenCalled();
    expect(mocks.startlists).not.toHaveBeenCalled();
    expectNoGameReads();
  });

  it("does not require an organizer name, email or role for an ordinary DS", async () => {
    mocks.auth.mockResolvedValue({ data: { user: {
      id: "ordinary-ds", email: "player@example.test", user_metadata: { username: "A player" },
    } }, error: null });
    const html = renderToStaticMarkup(await SeasonFiveGalaPreviewPage(archivedProgram));
    expect(html).toContain("data-gala-s5-preview");
    expect(mocks.notFound).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(mocks.context).toHaveBeenCalledExactlyOnceWith(client);
    expectNoGameReads();
  });

  it("fails closed on an authentication error even when an allowed subject was returned", async () => {
    mocks.auth.mockResolvedValue({ data: { user: { id: allowedUsers[0][1] } }, error: new Error("Expired session") });

    await expect(SeasonFiveGalaPreviewPage()).rejects.toThrow(`REDIRECT:${loginPath}`);
    expect(mocks.context).not.toHaveBeenCalled();
    expect(mocks.preview).not.toHaveBeenCalled();
    expectNoGameReads();
  });

  it("redirects an expired session without exposing the preview", async () => {
    mocks.auth.mockResolvedValue({ data: { user: null }, error: new Error("Expired session") });

    await expect(SeasonFiveGalaPreviewPage()).rejects.toThrow(`REDIRECT:${loginPath}`);
    expect(mocks.preview).not.toHaveBeenCalled();
    expectNoGameReads();
  });

  it("fails closed when verification throws", async () => {
    mocks.auth.mockRejectedValue(new Error("Authentication unavailable"));

    await expect(SeasonFiveGalaPreviewPage()).rejects.toThrow(`REDIRECT:${loginPath}`);
    expect(mocks.preview).not.toHaveBeenCalled();
    expectNoGameReads();
  });

  it("fails closed when creating the authenticated client rejects", async () => {
    mocks.client.mockRejectedValue(new Error("Session client unavailable"));

    await expect(SeasonFiveGalaPreviewPage()).rejects.toThrow(`REDIRECT:${loginPath}`);
    expect(mocks.auth).not.toHaveBeenCalled();
    expect(mocks.preview).not.toHaveBeenCalled();
    expectNoGameReads();
  });

  it("keeps authenticated gala responses dynamic and excluded from indexing", () => {
    expect(dynamic).toBe("force-dynamic");
    expect(metadata.robots).toMatchObject({ index: false, follow: false });
  });

  it("keeps the gala visible with an unavailable registration panel when its personal read fails", async () => {
    mocks.auth.mockResolvedValue({ data: { user: { id: allowedUsers[0][1] } }, error: null });
    mocks.context.mockRejectedValue(new Error("Database unavailable"));
    const html = renderToStaticMarkup(await SeasonFiveGalaPreviewPage(archivedProgram));
    expect(html).toContain("data-gala-s5-preview");
    expect(mocks.preview.mock.calls.at(-1)?.[0]).toMatchObject({ registrationContext: { unavailable: true, isOpen: false } });
    expectNoGameReads();
  });

  it("keeps personal editing available when the independent public startlist read fails", async () => {
    mocks.auth.mockResolvedValue({ data: { user: { id: allowedUsers[0][1] } }, error: null });
    mocks.startlists.mockRejectedValue(new Error("Public lineups unavailable"));
    renderToStaticMarkup(await SeasonFiveGalaPreviewPage(archivedProgram));
    expect(mocks.preview.mock.calls.at(-1)?.[0]).toMatchObject({
      registrationContext: { isOpen: true }, startlists: null,
    });
  });

  it("passes the shared saved startlists through without filtering them to the current DS", async () => {
    mocks.auth.mockResolvedValue({ data: { user: { id: allowedUsers[0][1] } }, error: null });
    const publicLineups = { editionId: "s5", sourceSeason: 5, targetGameYear: 6, courses: [] };
    mocks.startlists.mockResolvedValue(publicLineups);
    renderToStaticMarkup(await SeasonFiveGalaPreviewPage(archivedProgram));
    expect(mocks.preview.mock.calls.at(-1)?.[0].startlists).toBe(publicLineups);
    expect(mocks.startlists).toHaveBeenCalledExactlyOnceWith(client);
  });
});

describe("completed Gala des Lumières", () => {
  it("serves all six top 20s and a direct replay link without starting Twitch or reading registrations", async () => {
    mocks.auth.mockResolvedValue({ data: { user: { id: allowedUsers[0][1] } }, error: null });
    const html = renderToStaticMarkup(await SeasonFiveGalaPreviewPage());
    expect(html).toContain("data-gala-s5-results");
    expect(html.match(/data-gala-place="\d+"/g)).toHaveLength(120);
    expect(html.match(/data-gala-place="20"/g)).toHaveLength(6);
    expect(html).toContain(`href="${GALA_S5_REPLAY_URL}" target="_blank" rel="noopener noreferrer"`);
    expect(html).not.toContain("<iframe");
    expect(html).toContain("?vue=programme");
    expect(mocks.context).not.toHaveBeenCalled();
    expect(mocks.startlists).not.toHaveBeenCalled();
    expectNoGameReads();
  });

  it("keeps the new results in the race directory and retires the office tile", () => {
    expect(readFileSync("app/jeu/page.tsx", "utf8")).not.toContain("DashboardSeasonFiveGala");
    expect(readFileSync("app/jeu/resultats/page.tsx", "utf8")).toContain("href={SEASON_FIVE_GALA.route}");
  });

  it("constrains the embed to the exact VOD and supported secure parents", async () => {
    const embed = new URL(getSeasonFiveGalaReplayEmbedUrl("cyclostratege.fr")!);
    expect(embed.origin).toBe("https://player.twitch.tv");
    expect(Object.fromEntries(embed.searchParams)).toEqual({ video: "v2949053042", parent: "cyclostratege.fr", autoplay: "false" });
    expect(getSeasonFiveGalaReplayEmbedUrl("www.cyclostratege.fr")).toContain("parent=www.cyclostratege.fr");
    expect(getSeasonFiveGalaReplayEmbedUrl("cyclostratege.fr.example.com")).toBeNull();
    expect(getSeasonFiveGalaReplayEmbedUrl("localhost")).toBeNull();
    const rules = await nextConfig.headers!();
    const twitchFrameRules = rules.filter(rule => rule.headers.some(header => header.value.includes("frame-src https://player.twitch.tv")));
    expect(twitchFrameRules.map(rule => rule.source)).toEqual([SEASON_FIVE_GALA.route]);
  });
});
