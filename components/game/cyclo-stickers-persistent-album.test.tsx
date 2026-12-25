import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { createCycloStickersFinalSnapshot } from "@/lib/game/cyclo-stickers-final-snapshot";
import { createFinalCycloStickersSourceFixture } from "@/lib/game/cyclo-stickers-final-snapshot.fixture";
import { createCycloStickersPersistentStateFixture } from "@/lib/game/cyclo-stickers-persistence.fixture";
import { CycloStickersPersistentAlbum } from "./cyclo-stickers-persistent-album";
import { CycloStickersTrades } from "./cyclo-stickers-trades";
import { LocaleProvider } from "@/components/i18n/locale-provider";

vi.mock("next/navigation", async (importOriginal) => ({
  ...await importOriginal<typeof import("next/navigation")>(),
  useRouter: () => ({ push: vi.fn() }),
}));

it("renders the authenticated owner and empty server stock without demonstration grants", () => {
  const html = renderToStaticMarkup(<CycloStickersPersistentAlbum authUserId="test-owner" snapshot={createCycloStickersFinalSnapshot(createFinalCycloStickersSourceFixture())} initialState={createCycloStickersPersistentStateFixture()} initialTab="boosters" />);
  expect(html).toContain("Collectionneur réel de recette");
  expect(html).toContain("Aucun sachet fermé");
  expect(html).not.toContain("Abbaye du Lion");
  expect(html).not.toContain("Réinitialiser uniquement cet essai");
  expect(html).not.toContain("Deux cartes et deux sachets d’essai");
  expect(html).not.toContain("collectionneurs sont fictifs");
});

it("adds the converter to the real album using already loaded stock and the selected edition", () => {
  const snapshot = createCycloStickersFinalSnapshot(createFinalCycloStickersSourceFixture());
  const state = createCycloStickersPersistentStateFixture();
  const html = renderToStaticMarkup(<CycloStickersPersistentAlbum authUserId="test-owner" snapshot={snapshot} initialState={state} initialTab="converter" />);
  expect(html).toContain('data-album-converter-tab="true"');
  expect(html).toContain('data-album-converter="true"');
  expect(html).toContain("Une nouvelle chance pour tes cartes.");
  expect(html).toContain("Sans grelots");
  expect(html).toContain("10 Bronze");
  expect(html).not.toContain("Collectionneur démo");
});

it("shows published incoming trades and eligible doubles before opening the trade desk", () => {
  const snapshot = createCycloStickersFinalSnapshot(createFinalCycloStickersSourceFixture());
  const state = createCycloStickersPersistentStateFixture();
  state.owned = [
    { cardNumber: 1, quantity: 3, pasted: false, reserved: 1 },
    { cardNumber: 2, quantity: 2, pasted: true, reserved: 1 },
  ];
  const album = renderToStaticMarkup(<CycloStickersPersistentAlbum authUserId="test-owner" snapshot={snapshot}
    initialState={state} initialPendingIncomingCount={2} />);
  expect(album).toContain('aria-label="Échanges reçus (2)"');
  expect(album).toContain('aria-label="Doubles échangeables (1)"');
  const trades = renderToStaticMarkup(<CycloStickersPersistentAlbum authUserId="test-owner" snapshot={snapshot}
    initialState={state} initialPendingIncomingCount={2} initialTab="trades" />);
  expect(trades).toContain('data-trade-inbox-count="true">2</span>');
  expect(trades).not.toContain("Aucune proposition en cours.");
});

it("shows the connection cycle and the earned booster in the Boosters tab", () => {
  const snapshot = createCycloStickersFinalSnapshot(createFinalCycloStickersSourceFixture());
  const initialState = createCycloStickersPersistentStateFixture();
  const loginBoosterProgress = { consecutiveDays: 6, totalBoostersAwarded: 2, boosterAwardedToday: true };
  const boosters = renderToStaticMarkup(<CycloStickersPersistentAlbum authUserId="test-owner" snapshot={snapshot} initialState={initialState} initialTab="boosters" loginBoosterProgress={loginBoosterProgress} />);
  expect(boosters).toContain("3 jours d’affilée, 1 booster");
  expect(boosters).toContain("Boosters gagnés : 2");
  expect(boosters).toContain("Votre booster du jour a été ajouté");
  expect(boosters).toContain('aria-valuenow="3"');
  expect(boosters).toContain("Un jour manqué remet la série à zéro");

  const album = renderToStaticMarkup(<CycloStickersPersistentAlbum authUserId="test-owner" snapshot={snapshot} initialState={initialState} loginBoosterProgress={loginBoosterProgress} />);
  expect(album).not.toContain("3 jours d’affilée, 1 booster");
});

it("renders only real collectors and protects already pasted special cards", () => {
  const state = createCycloStickersPersistentStateFixture();
  state.owned = [{ cardNumber: 68, quantity: 1, pasted: true, reserved: 0 }];
  const html = renderToStaticMarkup(<CycloStickersPersistentAlbum authUserId="test-owner" snapshot={createCycloStickersFinalSnapshot(createFinalCycloStickersSourceFixture())} initialState={state} initialTab="trades" />);
  expect(html).toContain("Mes propositions");
  expect(html).toContain("Lancer un échange");
  expect(html).toContain("Chargement de tes collections…");
  expect(html).not.toContain("Tu n’as pas encore de double disponible pour un échange.");
  expect(html).not.toContain("Collection proposée");
  expect(html).not.toContain("Collection recherchée");
  expect(html).not.toContain("Trouver un échange");
  expect(html).not.toContain("Collectionneur démo");
  expect(html).not.toContain("Simuler l’acceptation");
  expect(html).not.toContain("Décoller pour le test");
});

it("starts from available duplicate copies and keeps the book's requested sticker", () => {
  const snapshot = createCycloStickersFinalSnapshot(createFinalCycloStickersSourceFixture());
  const state = createCycloStickersPersistentStateFixture();
  state.owned = [
    { cardNumber: 1, quantity: 4, pasted: true, reserved: 1 },
    { cardNumber: 2, quantity: 1, pasted: false, reserved: 0 },
    { cardNumber: 6, quantity: 2, pasted: false, reserved: 1 },
  ];
  const html = renderToStaticMarkup(<CycloStickersTrades snapshot={snapshot} state={state} busy={false} mutate={async () => null} initialTarget={3} wanted={[4, 5]} />);
  const first = snapshot.cards.find(card => card.number === 1)!;
  const second = snapshot.cards.find(card => card.number === 2)!;
  expect(html).toContain("Tes doubles disponibles");
  expect(html).toContain(`aria-label="Ajouter S4 · #01 · ${first.name} · Or"`);
  expect(html).toContain("×2");
  expect(html).not.toContain(`aria-label="Ajouter S4 · #02 · ${second.name}`);
  expect(html).not.toContain(`aria-label="Ajouter S4 · #06 · ${snapshot.cards.find(card => card.number === 6)?.name}`);
  expect(html).toContain('value="selected" selected=""');
  expect(html).toContain(`#03 · ${snapshot.cards.find(card => card.number === 3)?.name}`);
  expect(html).toContain("Ma liste de recherche (2)");
  expect(html).toMatch(new RegExp(`<button[^>]*aria-label="Ajouter S4 · #01 · ${first.name} · Or"[^>]*>.*?Trouver un échange`));
});

it("preselects an available duplicate opened from the doubles inventory", () => {
  const snapshot = createCycloStickersFinalSnapshot(createFinalCycloStickersSourceFixture());
  const state = createCycloStickersPersistentStateFixture();
  state.owned = [{ cardNumber: 1, quantity: 2, pasted: false, reserved: 0 }];
  const html = renderToStaticMarkup(<CycloStickersTrades snapshot={snapshot} state={state} busy={false} mutate={async () => null} initialTarget={null} initialOffer={1} wanted={[]} />);
  expect(html).toContain('data-selected="true"');
  expect(html).toContain('Chargement de tes collections…');
  expect(html).toContain("Chercher un DS par son nom");
});

it("keeps trade and reader targets in the selected edition of the common workspace", () => {
  const snapshot = createCycloStickersFinalSnapshot(createFinalCycloStickersSourceFixture());
  const state = createCycloStickersPersistentStateFixture();
  const [duplicate, wanted] = snapshot.cards.filter(card => !card.kind);
  state.owned = [{ cardNumber: duplicate.number, quantity: 2, pasted: false, reserved: 0 }];
  const workspace = { otherBoosterCount: 0 };
  const trades = renderToStaticMarkup(<CycloStickersPersistentAlbum authUserId="test-owner" snapshot={snapshot}
    initialState={state} initialTab="trades" workspace={{ ...workspace, initialTarget: wanted.number }} />);
  expect(trades).toContain('value="selected" selected=""');
  expect(trades).toContain(`#${String(wanted.number).padStart(2, "0")} · ${wanted.name}`);

  const reader = renderToStaticMarkup(<CycloStickersPersistentAlbum authUserId="test-owner" snapshot={snapshot}
    initialState={state} workspace={{ ...workspace, initialCard: wanted.number }} />);
  expect(reader).toContain(`data-profile="${wanted.profileKey}"`);
  expect(reader).toContain(`data-album-slot="${wanted.number}"`);
  expect(reader).not.toContain('data-album-cover');
  expect(reader).not.toContain("Rubriques de la collection");
});

it("renders each requested copy on a multi-sticker incoming offer in English", () => {
  const snapshot = createCycloStickersFinalSnapshot(createFinalCycloStickersSourceFixture());
  const state = createCycloStickersPersistentStateFixture();
  state.incomingOffers = [{
    id: "trade-1", fromDirectorId: "collector-1", fromName: "Collector One",
    toDirectorId: state.directorId, toName: state.owner.displayName,
    give: [1], receive: 2, receiveCards: [2, 2, 3], status: "pending", createdAt: "2026-11-14", expiresAt: "2026-11-16",
  }];
  const html = renderToStaticMarkup(<LocaleProvider initialLocale="en"><CycloStickersPersistentAlbum authUserId="test-owner" snapshot={snapshot} initialState={state} initialTab="trades" initialTradeView="inbox" /></LocaleProvider>);
  expect(html).toContain("Sticker trades");
  expect(html).toContain("Start a trade");
  expect(html).toContain("Collector One");
  const given = html.split("You give")[1].split("You receive")[0];
  expect(given).toContain(`2 × S4 · #02 · ${snapshot.cards.find(card => card.number === 2)?.name}`);
  expect(given).toContain(`S4 · #03 · ${snapshot.cards.find(card => card.number === 3)?.name}`);
  expect(given.match(/data-rarity="gold"[^>]*>Gold</g)).toHaveLength(2);
  expect(html).toContain("Accept this trade");
  expect(html).not.toContain("Your available spares");
});

it("distinguishes a single rare Christmas sticker from the two-card boosters", () => {
  const snapshot = createCycloStickersFinalSnapshot(createFinalCycloStickersSourceFixture());
  const state = createCycloStickersPersistentStateFixture();
  const pack = { inventorySource: "login" as const, acquiredAt: "2026-12-25", openedAt: null,
    collectionSeasonId: state.edition.collectionSeasonId, sourceSeasonId: state.edition.sourceSeasonId };
  state.boosters = [
    { ...pack, id: "ordinary", acquisitionSource: "christmas-2026" },
    { ...pack, id: "rare", acquisitionSource: "christmas-rare" },
  ];
  state.boosterCount = 2;
  const render = () => renderToStaticMarkup(<CycloStickersPersistentAlbum authUserId="test-owner" snapshot={snapshot} initialState={state} initialTab="boosters" />);
  const closed = render();
  expect(closed).toContain("1 VIGNETTE RARE");
  expect(closed).toContain("70 % Argent · 20 % Or · 10 % Hors Série");
  expect(closed).toContain("Booster du réveillon");
  expect(closed).toContain("2 VIGNETTES");
  state.boosters.pop();
  state.boosterCount = 1;
  state.openedPacks = [{ id: "rare", inventorySource: "login", cards: [1] }];
  state.owned = [{ cardNumber: 1, quantity: 1, pasted: false, reserved: 0 }];
  const opened = render();
  expect(opened).toContain("Ta vignette rare de Noël");
  expect(opened).toContain("Coller dans mon album");
  expect(opened).not.toContain("Les deux vignettes de ton dernier sachet");
});

it("offers a direct paste after opening and counts a second copy as a duplicate", () => {
  const snapshot = createCycloStickersFinalSnapshot(createFinalCycloStickersSourceFixture());
  const state = createCycloStickersPersistentStateFixture();
  state.openedPacks = [{ id: "new-pack", inventorySource: "edition", cards: [1, 1] }];
  state.owned = [{ cardNumber: 1, quantity: 2, pasted: false, reserved: 0 }];
  const opened = renderToStaticMarkup(<CycloStickersPersistentAlbum authUserId="test-owner" snapshot={snapshot} initialState={state} initialTab="boosters" />);
  expect(opened.match(/>Coller dans mon album<\/button>/g)).toHaveLength(1);
  expect(opened).toContain("Double dans ce sachet");

  state.owned[0].pasted = true;
  const pasted = renderToStaticMarkup(<CycloStickersPersistentAlbum authUserId="test-owner" snapshot={snapshot} initialState={state} initialTab="boosters" />);
  expect(pasted).toContain("Collée dans l’album");
  expect(pasted).not.toContain(">Coller dans mon album<");
});

it("shows available and reserved duplicate copies while excluding single stickers", () => {
  const snapshot = createCycloStickersFinalSnapshot(createFinalCycloStickersSourceFixture());
  const state = createCycloStickersPersistentStateFixture();
  state.owned = [
    { cardNumber: 1, quantity: 4, pasted: true, reserved: 1 },
    { cardNumber: 2, quantity: 1, pasted: false, reserved: 0 },
  ];
  const html = renderToStaticMarkup(<CycloStickersPersistentAlbum authUserId="test-owner" snapshot={snapshot} initialState={state} initialTab="duplicates" />);
  expect(html).toContain("Inventaire des doubles");
  expect(html).toContain("N° 01");
  expect(html).not.toContain("N° 02");
  expect(html).toContain("<b>2</b> en stock");
  expect(html).toContain("<b>1</b> en réservation");
  expect(html).toContain("Échanger ce double");
});

it("links a completed album to general achievements", () => {
  const snapshot = createCycloStickersFinalSnapshot(createFinalCycloStickersSourceFixture());
  const state = createCycloStickersPersistentStateFixture();
  state.owned = snapshot.cards.map(card => ({ cardNumber: card.number, quantity: 1, pasted: true, reserved: 0 }));
  const html = renderToStaticMarkup(
    <CycloStickersPersistentAlbum authUserId="test-owner" snapshot={snapshot} initialState={state}
      workspace={{ otherBoosterCount: 0, initialCard: 1 }} />,
  );

  expect(html).toMatch(/href="\/jeu\/objectifs\?onglet=objectifs&amp;groupe=cyclo_stickers#objectives-list"[^>]*>Voir mes succès/);
  expect(html).not.toContain("Récupérer la récompense");
});
