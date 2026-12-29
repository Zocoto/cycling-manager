import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HalloweenEvent } from "./halloween-event";
import { HALLOWEEN_START, HALLOWEEN_END, HALLOWEEN_SHOP_END, type HalloweenState } from "@/lib/game/halloween-event";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
const language = vi.hoisted(() => ({ locale: "fr" as "fr" | "en" }));
vi.mock("@/components/i18n/locale-provider", () => ({ useLocale: () => language }));
const state: HalloweenState = {
  state: "open", startsAt: HALLOWEEN_START, endsAt: HALLOWEEN_END, shopEndsAt: HALLOWEEN_SHOP_END,
  joined: true, coins: 100000, tickets: 0, inventory: {}, obtained: {}, purchases: {}, cosmetics: {},
  curse: null, pendingGift: null, bandages: 0, attempts: 0, drawn: false, activeRun: null,
  ranking: [], dailyRanking: [], riders: [], targets: [], projects: [],
};
const card = (initial: HalloweenState, id: string) => {
  const html = renderToStaticMarkup(createElement(HalloweenEvent, { initial, initialTab: "boutique" }));
  return html.split(`id="halloween-item-${id}"`)[1].split("</article>")[0];
};

describe("boutique Halloween réutilisable", () => {
  beforeEach(() => { language.locale = "fr"; });
  it("shows the configured final open day in Paris instead of an obsolete hardcoded date", () => {
    const html = renderToStaticMarkup(createElement(HalloweenEvent, { initial: { ...state, state: "shop" }, initialTab: "boutique" }));
    expect(html).toContain("jusqu’au 5 novembre inclus, heure de Paris");
    expect(html).not.toContain("9 novembre");
    const updated = renderToStaticMarkup(createElement(HalloweenEvent, { initial: { ...state, state: "shop", shopEndsAt: "2026-11-07T23:00:00Z" }, initialTab: "boutique" }));
    expect(updated).toContain("jusqu’au 7 novembre inclus");
  });
  it("uses the English date and notice for English-speaking directors", () => {
    language.locale = "en";
    const html = renderToStaticMarkup(createElement(HalloweenEvent, { initial: { ...state, state: "shop" }, initialTab: "boutique" }));
    expect(html).toContain("until 5 November inclusive, Paris time");
    expect(html).toContain("Items you have acquired can still be used afterwards");
  });
  it("closes purchases after the shop deadline but keeps inventory access for owned items", () => {
    const initial = { ...state, state: "archived" as const, inventory: { "pumpkin-juice": 1 } };
    expect(card(initial, "pumpkin-juice")).toContain('disabled=""');
    const collection = renderToStaticMarkup(createElement(HalloweenEvent, { initial, initialTab: "collection" }));
    expect(collection).toContain('/jeu/inventaire#inventory-halloween-pumpkin-juice');
  });
  it("keeps portrait previews and purchases in the shop, with the editor as the only place to wear them", () => {
    const shop = card(state, "lord-vlad");
    expect(shop).toContain("Essayer sur mon portrait");
    expect(shop).toContain("Acquérir");
    expect(shop).not.toContain('disabled=""');
    const initial = { ...state, inventory: { "lord-vlad": 1, "headless-skin": 1 } };
    const html = renderToStaticMarkup(createElement(HalloweenEvent, { initial, initialTab: "collection" }));
    expect(html).toContain('href="/jeu/directeur-sportif?editer=avatar"');
    expect(html).toContain("Modifier mon avatar");
    expect(html).toContain("Votre collection est encore vide");
    expect(html).not.toMatch(/halloween-item-|>Portrait<|>Porter<|Retirer les accessoires/);
  });
  it("keeps the bicycle frame claim visible even when the only other reward is its namesake skin", () => {
    const initial = { ...state, state: "archived" as const, inventory: { "headless-skin": 1, "headless-frame-claim": 1 } };
    const html = renderToStaticMarkup(createElement(HalloweenEvent, { initial, initialTab: "collection" }));
    expect(html).toContain("/jeu/inventaire#inventory-halloween-headless-frame-claim");
    expect(html).not.toContain("halloween-item-headless-skin");
    expect(html).not.toContain("Votre collection est encore vide");
  });
  it("lists consumables and playable spells alongside the shortcut without mixing in skins", () => {
    const initial = { ...state, inventory: { "lord-vlad": 1, "pumpkin-juice": 2, "vampire-kiss": 1 } };
    const html = renderToStaticMarkup(createElement(HalloweenEvent, { initial, initialTab: "collection" }));
    expect(html).toContain("/jeu/inventaire#inventory-halloween-pumpkin-juice");
    expect(html).toContain("Envoyer le sort");
    expect(html).not.toContain("halloween-item-lord-vlad");
    expect(html).not.toContain("Votre collection est encore vide");
  });
  it("keeps the juice purchase enabled above the old quota, but still requires enough coins", () => {
    const initial = { ...state, purchases: { "pumpkin-juice": 30 }, obtained: { "pumpkin-juice": 35 } };
    const html = card(initial,"pumpkin-juice");
    expect(html).not.toContain('disabled=""');
    expect(html).toContain("Sans limite d’achat");
    expect(html).not.toContain("Infinity");
    expect(card({ ...initial, coins: 11 },"pumpkin-juice")).toContain('disabled=""');
  });
  it("permits another relic purchase after obtaining or using the first dose", () => {
    for (const id of ["witches-star", "immortality-pact", "youth-fountain"]) {
      const html = card({ ...state, purchases: { [id]: 1 }, obtained: { [id]: 1 } }, id);
      expect(html).toContain("5 ");
      expect(html).not.toContain('disabled=""');
      expect(html).not.toMatch(/1 utilisation|une.*carrière/i);
    }
  });
  it("disables the fifth-obtained star and fifth-purchased relic without restricting ordinary potions", () => {
    expect(card({ ...state, obtained: { "witches-star": 5 } }, "witches-star")).toContain('disabled=""');
    expect(card({ ...state, purchases: { "immortality-pact": 5 } }, "immortality-pact")).toContain('disabled=""');
    const tea = card({ ...state, obtained: { "spectres-tea": 2 }, purchases: { "spectres-tea": 2 } }, "spectres-tea");
    expect(tea).toContain("100 roues");
    expect(tea).toContain("Plusieurs doses possibles");
    expect(tea).not.toContain('disabled=""');
  });
});
