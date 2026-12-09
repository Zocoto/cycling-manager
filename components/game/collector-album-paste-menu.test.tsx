import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "@/components/i18n/locale-provider";
import { createCycloStickersFinalSnapshot } from "@/lib/game/cyclo-stickers-final-snapshot";
import { createFinalCycloStickersSourceFixture } from "@/lib/game/cyclo-stickers-final-snapshot.fixture";
import { createCycloStickersPersistentStateFixture } from "@/lib/game/cyclo-stickers-persistence.fixture";
import { toCycloStickersAlbumView } from "@/lib/game/cyclo-stickers-persistent-view";
import { CycloStickersPersistentAlbum } from "./cyclo-stickers-persistent-album";
import { CollectorAlbumPasteMenu } from "./collector-album-paste-menu";
import { CollectorAlbum, type CollectorAlbumTab } from "./collector-album";

vi.mock("next/navigation", async (importOriginal) => ({
  ...await importOriginal<typeof import("next/navigation")>(),
  useRouter: () => ({ push: vi.fn() }),
}));

const snapshot = createCycloStickersFinalSnapshot(createFinalCycloStickersSourceFixture());

describe("paste menu", () => {
  it.each<CollectorAlbumTab>(["album", "boosters", "trades", "achievements", "duplicates", "leaderboard"])("highlights only two ready slots from %s", initialTab => {
    const state = createCycloStickersPersistentStateFixture();
    state.owned = [
      { cardNumber: 1, quantity: 3, pasted: false, reserved: 1 },
      { cardNumber: 2, quantity: 2, pasted: true, reserved: 0 },
      { cardNumber: 3, quantity: 1, pasted: false, reserved: 1 },
      { cardNumber: 68, quantity: 1, pasted: false, reserved: 0 },
    ];
    const html = renderToStaticMarkup(<CycloStickersPersistentAlbum authUserId="test-owner" snapshot={snapshot} initialState={state} initialTab={initialTab} />);
    expect(html).toContain('data-album-paste-menu="true"');
    expect(html).toContain('aria-label="Cartes à coller (2)"');
    expect(html).toMatch(/class="[^"]*available[^"]*"[^>]*aria-expanded="false"/);
  });

  it("keeps the empty control visible without a zero badge or an empty panel", () => {
    const html = renderToStaticMarkup(<CollectorAlbumPasteMenu cards={[]} ready onPaste={() => {}} onView={() => {}} />);
    expect(html).toContain('aria-label="Cartes à coller (0)"');
    expect(html).not.toContain("available");
    expect(html).not.toContain('class="count"');
    expect(html).toContain("disabled");
  });

  it("opens the tray directly from a library action", () => {
    const state = createCycloStickersPersistentStateFixture();
    state.owned = [{ cardNumber: 1, quantity: 1, pasted: false, reserved: 0 }];
    const html = renderToStaticMarkup(<CycloStickersPersistentAlbum authUserId="test-owner" snapshot={snapshot}
      initialState={state} initialPasteOpen />);
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain(`aria-label="Coller ${snapshot.cards.find(card => card.number === 1)?.name}"`);
    expect(html).toContain("Voir la page");
  });

  it("lists only available stickers in the common paste view", () => {
    const state = createCycloStickersPersistentStateFixture();
    state.owned = [
      { cardNumber: 1, quantity: 3, pasted: false, reserved: 1 },
      { cardNumber: 2, quantity: 2, pasted: true, reserved: 0 },
      { cardNumber: 3, quantity: 1, pasted: false, reserved: 1 },
      { cardNumber: 68, quantity: 1, pasted: false, reserved: 0 },
    ];
    const render = () => renderToStaticMarkup(<CycloStickersPersistentAlbum authUserId="test-owner" snapshot={snapshot}
      initialState={state} initialTab="paste" workspace={{ otherBoosterCount: 0 }} />);

    const html = render();
    expect(html).toContain('data-album-paste-panel="true"');
    expect(html).not.toContain('data-album-paste-menu');
    expect(html).not.toContain('data-album-trades-tab');
    expect(html).not.toContain("Album de Cyclo-Stickers");
    expect([...html.matchAll(/aria-label="Coller ([^"]+)"/g)].map(match => match[1])).toEqual(
      [1, 68].map(number => snapshot.cards.find(card => card.number === number)?.name),
    );

    state.owned = [];
    expect(render()).toContain("Aucune vignette prête à coller dans cette édition.");
  });

  it("keeps the book's paste shelf consistent with the menu while retaining trade access", () => {
    const state = createCycloStickersPersistentStateFixture();
    state.owned = [
      { cardNumber: 1, quantity: 3, pasted: false, reserved: 1 },
      { cardNumber: 2, quantity: 2, pasted: true, reserved: 0 },
      { cardNumber: 3, quantity: 1, pasted: false, reserved: 1 },
      { cardNumber: 68, quantity: 1, pasted: false, reserved: 0 },
    ];
    const html = renderToStaticMarkup(<CollectorAlbum snapshot={snapshot} storageOwnerId={state.directorId} initialProfile="tours" runtime={{
      state: toCycloStickersAlbumView(state), ready: true, ownerName: "Collectionneur", boosterCount: 0, pendingIncomingCount: 0,
      notice: "", onAction: () => {}, boosters: null, achievements: null, trades: () => null, duplicates: () => null,
    }} />);
    expect(html).toContain('aria-label="Cartes à coller (2)"');
    expect([...html.matchAll(/data-album-paste-card="(\d+)"/g)].map(match => Number(match[1]))).toEqual([1, 68]);
    expect(html).toContain("Les cartes à coller <span>2</span>");
    expect(html).toContain("Ouvrir mon carnet d’échanges");
    expect(html).toContain("Mes doubles");
  });

  it("makes the count accessible in English and disables interactions during a mutation", () => {
    const html = renderToStaticMarkup(<LocaleProvider initialLocale="en"><CollectorAlbumPasteMenu cards={snapshot.cards.slice(0, 2)} ready={false} onPaste={() => {}} onView={() => {}} /></LocaleProvider>);
    expect(html).toContain('aria-label="Stickers to paste (2)"');
    expect(html).toContain("disabled");
  });
});
