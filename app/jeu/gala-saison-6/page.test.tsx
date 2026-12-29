import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SEASON_SIX_GALA as gala } from "@/lib/game/season-six-gala";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(), client: { rpc: vi.fn() }, context: vi.fn(), publicLists: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: async () => mocks.client }));
vi.mock("@/lib/supabase/authenticated-user", () => ({ getAuthenticatedUser: mocks.auth }));
vi.mock("@/services/season-six-gala-registration", () => ({ getCurrentSeasonSixGalaContext: mocks.context }));
vi.mock("@/services/season-six-gala-public-startlists", () => ({ getSeasonSixGalaPublicStartlists: mocks.publicLists }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => { throw new Error(url); },
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("@/components/game/use-management-draft", () => ({ useUnsavedManagementChanges: vi.fn() }));
import Page from "./page";

const base = {
  isOpen: true, closesAt: gala.closesAt, team: { id: "club", name: "Club S6" },
  selections: {}, program: null, riders: [],
  courseCounts: { "pt-strade": 17, "pt-sanremo": 18, "pt-angliru": 17, "ct-e3": 21, "ct-sestriere": 21, "ct-champs": 22 },
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.mockResolvedValue({ data: { user: { id: "manager" } }, error: null });
  mocks.context.mockResolvedValue(base);
  mocks.publicLists.mockResolvedValue({ courses: [] });
});

describe("Ouverture du gala S6", () => {
  it("redirige les visiteurs vers la connexion avant toute lecture de compositions", async () => {
    mocks.auth.mockResolvedValue({ data: { user: null } });
    await expect(Page()).rejects.toThrow("/connexion?returnTo=%2Fjeu%2Fgala-saison-6");
    expect(mocks.context).not.toHaveBeenCalled();
    expect(mocks.publicLists).not.toHaveBeenCalled();
  });

  it("montre le programme et propose de s’inscrire à un DS connecté", async () => {
    const html = renderToStaticMarkup(await Page());
    expect(html).toContain('href="#inscriptions-gala-s6"');
    expect(html).toContain('id="inscriptions-gala-s6"');
    expect(html).toContain("Composer mon équipe");
    expect(html).toContain("6e à 10e");
    expect(html).toContain('id="startlists-gala-s6"');
    expect(mocks.context).toHaveBeenCalledExactlyOnceWith(mocks.client);
    expect(mocks.publicLists).toHaveBeenCalledExactlyOnceWith(mocks.client);
  });

  it("conserve les inscriptions si les listes publiques sont indisponibles", async () => {
    mocks.publicLists.mockRejectedValue(new Error("offline"));
    const html = renderToStaticMarkup(await Page());
    expect(html).toContain("Réessayer");
    expect(html).toContain("Composer mon équipe");
  });

  it("ferme le formulaire si le contexte personnel est indisponible", async () => {
    mocks.context.mockRejectedValue(new Error("offline"));
    const html = renderToStaticMarkup(await Page());
    expect(html).toContain("Les inscriptions sont temporairement indisponibles");
    expect(html).not.toContain("Composer mon équipe");
    expect(html).not.toContain("Inscrire mon équipe");
    expect(html).toContain("Les engagés du gala");
  });

  it("ferme à l’heure de Paris tout en maintenant le programme et les listes consultables", async () => {
    mocks.context.mockResolvedValue({ ...base, isOpen: false });
    const html = renderToStaticMarkup(await Page());
    expect(html).toContain("Inscriptions closes");
    expect(html).not.toContain("Composer mon équipe");
    expect(html).toContain("Les engagés du gala");
  });
});
