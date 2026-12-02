import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { LocaleProvider } from "@/components/i18n/locale-provider";
import { createCycloStickersFinalSnapshot } from "@/lib/game/cyclo-stickers-final-snapshot";
import { createFinalCycloStickersSourceFixture } from "@/lib/game/cyclo-stickers-final-snapshot.fixture";
import { createCycloStickersPersistentStateFixture } from "@/lib/game/cyclo-stickers-persistence.fixture";
import { getCollectorCardRarity } from "@/lib/game/collector-album";
import { CycloStickersConverter } from "./cyclo-stickers-converter";

const snapshot = createCycloStickersFinalSnapshot(createFinalCycloStickersSourceFixture());

it("renders the requested costs and safe selection without spending or loading anything", () => {
  const state = createCycloStickersPersistentStateFixture();
  const bronze = snapshot.cards.filter(card => getCollectorCardRarity(card) === "bronze");
  state.owned = [
    { cardNumber: bronze[0].number, quantity: 12, pasted: true, reserved: 2 },
    { cardNumber: bronze[1].number, quantity: 1, pasted: false, reserved: 0 },
  ];
  let calls = 0;
  const html = renderToStaticMarkup(<CycloStickersConverter snapshot={snapshot} state={state} busy={false} mutate={async () => { calls++; return null; }} onPaste={() => { calls++; }} />);
  expect(calls).toBe(0);
  for (const phrase of ["10 Bronze", "5 Argent", "3 Or", "1 Hors Série", "Sans grelots", "Sélectionner mes doubles", "Dernier exemplaire libre"]) expect(html).toContain(phrase);
  expect(html).toContain("9 libres · 2 réservés");
  expect(html).toMatch(/disabled=""[^>]*>Convertir mes cartes/);
  expect(html).toContain("Les exemplaires collés dans l’album ou réservés pour un échange restent protégés.");
});

it("shows the empty inventory and explicit English copy", () => {
  const state = createCycloStickersPersistentStateFixture();
  state.owned = [];
  const html = renderToStaticMarkup(<LocaleProvider initialLocale="en"><CycloStickersConverter snapshot={snapshot} state={state} busy={false} mutate={async () => null} onPaste={() => undefined} /></LocaleProvider>);
  expect(html).toContain("Choose stickers to convert");
  expect(html).toContain("No bells needed");
  expect(html).toContain("You don’t have any stickers of this rarity yet.");
  expect(html).toContain("The draw may give you a sticker you already own.");
  expect(html).not.toContain("Sélectionner");
});
