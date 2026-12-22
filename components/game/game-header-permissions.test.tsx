import type { AnchorHTMLAttributes } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GREEK_SPONSORS } from "@/data/sponsors/greece";
import type { GameStaffRole } from "@/lib/game/game-product-news";
import type { PrivateRaceLink } from "@/lib/game/game-navigation";

const indicators = vi.hoisted(() => ({ role: null as GameStaffRole, collectorAlbumAvailable: false, privateRaceLink: null as PrivateRaceLink | null }));
vi.mock("@/components/game/game-header-indicators-provider", () => ({
  useGameHeaderIndicators: () => ({ gameStaffRole: indicators.role, collectorAlbumAvailable: indicators.collectorAlbumAvailable, privateRaceLink: indicators.privateRaceLink }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }), usePathname:()=>"/jeu" }));
vi.mock("@/app/jeu/actions", () => ({ logoutAccount: vi.fn() }));
vi.mock("@/components/game/game-user-menu", () => ({
  GameUserMenu: ({ collectorAlbumAvailable }: { collectorAlbumAvailable: boolean }) => (
    <span data-header-user-menu="true" data-album-opt-in={collectorAlbumAvailable} />
  ),
}));
vi.mock("@/components/game/mobile-game-navigation", () => ({ MobileGameNavigation: () => <nav data-mobile-game-navigation="true" /> }));
vi.mock("@/components/layout/site-presence", () => ({ SitePresenceIndicator: () => null }));
vi.mock("@/components/game/director-mailbox-shortcut", () => ({ DirectorMailboxShortcut: () => <a href="/jeu/messagerie">Messagerie</a> }));
vi.mock("@/components/game/global-chat-shortcut", () => ({ GlobalChatShortcut: () => <a href="/jeu/chat">Chat</a> }));
vi.mock("@/components/game/cyclogazette-shortcut", () => ({ CyclogazetteShortcut: () => <a href="/jeu/gazette">Gazette</a> }));
vi.mock("@/components/ui/app-link", () => ({
  default: ({ prefetch, prefetchOnIntent, showPendingIndicator, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { prefetch?: boolean; prefetchOnIntent?: boolean; showPendingIndicator?: boolean }) => {
    void showPendingIndicator;
    return <a {...props} data-no-prefetch={prefetch === false && !prefetchOnIntent ? "true" : undefined} />;
  },
}));

import { GameHeader } from "./game-header";

beforeEach(() => { indicators.role = null; indicators.collectorAlbumAvailable = false; indicators.privateRaceLink = null; });

describe("header sponsor colors", () => {
  it("applies the Kriti Gea olive accent to the controls, stripe and game logo", () => {
    const sponsor = GREEK_SPONSORS.find(({ id }) => id === "kriti-gea");
    const html = renderToStaticMarkup(<GameHeader displayName="Joueur" sponsor={sponsor} />);

    expect(html).toContain("--game-header-accent:#96AA68");
    expect(html.match(/linear-gradient\(90deg, #557A32, #96AA68, #C65D3B\)/g)).toHaveLength(2);
    expect(html).not.toContain("#1F5AA6");
  });

  it("keeps the regular accent for another Greek sponsor", () => {
    const sponsor = GREEK_SPONSORS.find(({ id }) => id === "kyklos-ferries");
    const html = renderToStaticMarkup(<GameHeader displayName="Joueur" sponsor={sponsor} />);

    expect(html).toContain("--game-header-accent:#E76F51");
  });
});

describe("header game staff shortcuts", () => {
  it("uses the server pilot link independently of display names and staff roles", () => {
    indicators.role = "game_staff";
    expect(renderToStaticMarkup(<GameHeader displayName="Gouille" />)).not.toContain("/jeu/cyclocross");
    indicators.role = null;
    indicators.privateRaceLink = { href: "/jeu/cyclocross", fr: "Cyclo-cross", en: "Cyclocross" };
    const html = renderToStaticMarkup(<GameHeader displayName="Joueur" />);
    expect(html.match(/href="\/jeu\/cyclocross"/g)).toHaveLength(1);
    expect(html).toContain("Cyclo-cross");
    expect(html).toContain("Calendrier &amp; résultats");
    expect(html.match(/<a\b[^>]*href="\/jeu\/cyclocross"[^>]*>/)?.[0]).toContain('data-no-prefetch="true"');
  });
  it("moves the standalone album shortcut out of the main header", () => {
    indicators.collectorAlbumAvailable = true;
    const html = renderToStaticMarkup(<GameHeader displayName="Zocoto" />);
    expect(html).not.toContain('data-cyclo-stickers-shortcut="true"');
    expect(html).toContain('href="/jeu/gazette"');
  });
  it("passes standalone album availability to the account menu", () => {
    const preview = renderToStaticMarkup(<GameHeader displayName="Zocoto" collectorAlbumAvailable />);
    expect(preview).toContain('data-album-opt-in="true"');
  });
  it.each(["owner", "game_staff"] as const)("masque le laboratoire retiré pour %s", (role) => {
    indicators.role = role;
    const html = renderToStaticMarkup(<GameHeader displayName="Staff" simulatorEmail="delivery@example.test" />);
    expect(html).not.toContain('href="/jeu/simulateur-course"');
    expect(html).toContain('data-header-user-menu="true"');
    expect(html).toContain('data-mobile-game-navigation="true"');
  });

  it("ne révèle pas le laboratoire au joueur ordinaire et garde les communications", () => {
    const html = renderToStaticMarkup(<GameHeader displayName="Joueur" simulatorEmail="player@example.test" />);
    expect(html).not.toContain('href="/jeu/simulateur-course"');
    expect(html).toContain('href="/jeu/messagerie"');
    expect(html).toContain('href="/jeu/chat"');
    expect(html).toContain('href="/jeu/gazette"');
    expect(html).toContain('role="search"');
    expect(html).toContain('aria-label="Se déconnecter"');
    expect(html).toContain("focus-visible:ring-2");
    expect(html).not.toContain('target="_blank"');
  });
});
