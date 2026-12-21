import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LocaleProvider } from "@/components/i18n/locale-provider";
import { createCycloStickersFinalSnapshot } from "@/lib/game/cyclo-stickers-final-snapshot";
import { createFinalCycloStickersSourceFixture } from "@/lib/game/cyclo-stickers-final-snapshot.fixture";
import { createCycloStickersPersistentStateFixture } from "@/lib/game/cyclo-stickers-persistence.fixture";
import type { CycloStickersPersistentState, CycloStickersTrade } from "@/lib/game/cyclo-stickers-persistence";
import { CycloStickersTrades, getNewlyPasteableTradeItems } from "./cyclo-stickers-trades";

const snapshot = createCycloStickersFinalSnapshot(createFinalCycloStickersSourceFixture());
const offer: CycloStickersTrade = {
  id: "proposal-1", fromDirectorId: "collector-1", fromName: "Collectionneur A",
  toDirectorId: "collector-2", toName: "Collectionneur B", give: [1, 2], receive: 3,
  status: "pending", createdAt: "2026-11-24", expiresAt: "2026-11-26",
};

function render(state: CycloStickersPersistentState, locale: "fr" | "en" = "fr", album = snapshot, initialPendingIncomingCount?: number) {
  return renderToStaticMarkup(<LocaleProvider initialLocale={locale}><CycloStickersTrades
    snapshot={album} state={state} busy={false} mutate={async () => null}
    initialTarget={null} wanted={[]} initialView="inbox" initialPendingIncomingCount={initialPendingIncomingCount}
  /></LocaleProvider>);
}

describe("Cyclo-Stickers trade ownership notices", () => {
  it.each(["fr", "en"] as const)("labels every card on both sides by its official rarity in %s", locale => {
    const state = createCycloStickersPersistentStateFixture();
    const album = {
      ...snapshot,
      cards: snapshot.cards.map(card => ({
        ...card,
        rank: 20 + card.number,
        rarityOverride: card.number === 1 ? "holographic" as const : card.number === 7 ? "gold" as const : undefined,
      })),
    };
    state.incomingOffers = [{ ...offer, give: [7], receiveCards: [2, 3, 4, 5, 6] }];
    state.outgoingOffers = [{ ...offer, id: "outgoing", give: [1], receiveCards: [7] }];
    const html = render(state, locale, album);
    const [incoming, outgoing] = html.split(locale === "fr" ? "Propositions envoyées" : "Sent offers");
    expect(incoming.match(/data-rarity="bronze"[^>]*>Bronze</g)).toHaveLength(5);
    expect(incoming).toContain(locale === "fr" ? ">Or<" : ">Gold<");
    expect(outgoing).toContain(locale === "fr" ? ">Édition spéciale<" : ">Special edition<");
    expect(outgoing).toContain(locale === "fr" ? ">Or<" : ">Gold<");
  });
  it("finds newly pasteable received stickers by exact edition and card number", () => {
    const old = { editionId: "collection-s4", sourceSeason: 4, cardNumber: 1 };
    const otherEdition = { editionId: "collection-s5", sourceSeason: 5, cardNumber: 1 };
    const reserved = { ...otherEdition, cardNumber: 2 };
    const pasted = { ...otherEdition, cardNumber: 3 };
    const unrelated = { ...otherEdition, cardNumber: 4 };
    const previous = [{ ...old, quantity: 1, reserved: 0, pasted: false }];
    const next = [
      { ...old, quantity: 2, reserved: 0, pasted: false },
      { ...otherEdition, quantity: 1, reserved: 0, pasted: false },
      { ...reserved, quantity: 1, reserved: 1, pasted: false },
      { ...pasted, quantity: 2, reserved: 0, pasted: true },
      { ...unrelated, quantity: 1, reserved: 0, pasted: false },
    ];
    expect(getNewlyPasteableTradeItems([old, otherEdition, reserved, pasted], previous, next)).toEqual([otherEdition]);
  });

  it("shows cross-album received offers on the first paint while the inbox is still loading", () => {
    const html = render(createCycloStickersPersistentStateFixture(), "fr", snapshot, 2);
    expect(html).toContain('aria-label="Mes propositions · Propositions reçues (2)"');
    expect(html).toContain('data-trade-inbox-count="true">2</span>');
    expect(html).toContain('aria-busy="true"');
    expect(html).not.toContain("Aucune proposition en cours.");
    expect(html).not.toContain("Propositions envoyées");
  });

  it("keeps outgoing exchanges separate from the decision badge", () => {
    const state = createCycloStickersPersistentStateFixture();
    state.outgoingOffers = [offer];
    const html = render(state);
    expect(html).toContain("Propositions envoyées");
    expect(html).not.toContain("data-trade-inbox-count");
    expect(html).not.toContain(">0</span>");
  });

  it("warns before accepting an incoming sticker that is already pasted without blocking the trade", () => {
    const state = createCycloStickersPersistentStateFixture();
    state.owned = [{ cardNumber: 1, quantity: 1, pasted: true, reserved: 0 }];
    state.incomingOffers = [offer];
    const html = render(state);
    expect(html).toContain("Déjà dans ta collection");
    expect(html).toContain("Nouvelle pour toi");
    expect(html).toContain("Tu recevras 1 exemplaire en double.");
    expect(html).toContain("Les doubles ne remplissent pas de nouvelle case");
    expect(html.indexOf("Tu recevras")).toBeLessThan(html.indexOf("Accepter cet échange"));
    expect(html).toMatch(/<button[^>]*aria-describedby="[^"]*proposal-1-duplicates"[^>]*>Accepter cet échange<\/button>/);
    // Hydration authenticates the global inventory before actions are enabled.
    // The DOM interaction suite confirms doubles themselves do not block consent.
    expect(html).toContain("Chargement de tes collections…");
  });

  it("counts unpasted inventory cards and repeated received copies as spares", () => {
    const state = createCycloStickersPersistentStateFixture();
    state.owned = [{ cardNumber: 1, quantity: 2, pasted: false, reserved: 1 }];
    state.incomingOffers = [{ ...offer, give: [1, 2, 2] }];
    const html = render(state);
    expect(html).toContain("Tu recevras 2 exemplaires en double.");
    expect(html).toContain("Nouvelle pour toi · 1 double");
    expect(html).toContain(`2 × S4 · #02 · ${snapshot.cards.find(card => card.number === 2)?.name}`);
  });

  it("distinguishes two trade stickers with the same rider name and tracks each separately", () => {
    const album = {
      ...snapshot,
      cards: snapshot.cards.map(card => {
        if (card.number === 47) return { ...card, name: "Zaven Davtyan" };
        if (card.number === 59) return { ...card, name: "Zaven Davtyan", stickerTitle: "Champion continental · Amérique · CLM" };
        return card;
      }),
    };
    const state = createCycloStickersPersistentStateFixture();
    state.owned = [{ cardNumber: 47, quantity: 1, pasted: true, reserved: 0 }];
    state.incomingOffers = [{ ...offer, give: [47, 59] }];
    const html = render(state, "fr", album);
    expect(html).toMatch(/#47 · Zaven Davtyan<\/span><small[^>]*data-owned="true">Déjà dans ta collection/);
    expect(html).toMatch(/#59 · Zaven Davtyan · Champion continental · Amérique · CLM<\/span><small[^>]*data-owned="false">Nouvelle pour toi/);
  });

  it("shows no duplicate warning when all received cards are new", () => {
    const state = createCycloStickersPersistentStateFixture();
    state.incomingOffers = [offer];
    const html = render(state);
    expect(html.match(/Nouvelle pour toi/g)).toHaveLength(2);
    expect(html).not.toContain("Tu recevras");
    expect(html).not.toContain("Déjà dans ta collection");
    expect(html).toContain("Accepter cet échange");
  });

  it.each([
    ["fr", "Tu recevras 2 exemplaires en double.", "Nouvelle pour toi · 2 doubles"],
    ["en", "You will receive 2 spare copies.", "New to your collection · 2 spares"],
  ] as const)("explains repeated new copies in %s", (locale, warning, badge) => {
    const state = createCycloStickersPersistentStateFixture();
    state.incomingOffers = [{ ...offer, give: [2, 2, 2] }];
    const html = render(state, locale);
    expect(html).toContain(warning);
    expect(html).toContain(badge);
  });

  it("checks requested cards on outgoing offers rather than the cards being given away", () => {
    const state = createCycloStickersPersistentStateFixture();
    state.owned = [
      { cardNumber: 1, quantity: 3, pasted: true, reserved: 1 },
      { cardNumber: 3, quantity: 1, pasted: false, reserved: 0 },
    ];
    state.outgoingOffers = [{ ...offer, give: [1], receiveCards: [3, 4] }];
    const html = render(state, "en");
    expect(html).toContain("You will receive 1 spare copy.");
    expect(html).toContain("Already in your collection");
    expect(html).toContain("New to your collection");
    expect(html).toContain("Spare copies do not fill a new space");
    expect(html).toContain("Cancel my offer");
    expect(html).not.toContain("Accept this trade");
  });
});
