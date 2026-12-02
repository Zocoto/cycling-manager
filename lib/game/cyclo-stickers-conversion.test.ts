import { describe, expect, it, vi } from "vitest";
import { createCycloStickersFinalSnapshot } from "./cyclo-stickers-final-snapshot";
import { createFinalCycloStickersSourceFixture } from "./cyclo-stickers-final-snapshot.fixture";
import { getCollectorCardRarity } from "./collector-album";
import {
  CYCLO_STICKERS_CONVERSION_RECIPES, getConversionLastCopies,
  getCycloStickersConversionAttempt, getCycloStickersConversionStock,
  isCycloStickersConversionSelectionValid, parseCycloStickersConversionReceipt,
  selectCycloStickersConversionSpares,
} from "./cyclo-stickers-conversion";

const snapshot = createCycloStickersFinalSnapshot(createFinalCycloStickersSourceFixture());
const bronze = snapshot.cards.filter(card => getCollectorCardRarity(card) === "bronze");
const silver = snapshot.cards.find(card => getCollectorCardRarity(card) === "silver")!;
const requestId = "00000000-0000-4000-8000-000000000001";
const receiptId = "00000000-0000-4000-8000-000000000002";

describe("Cyclo-Stickers conversion selection", () => {
  it("offers the three requested rarity steps and protects pasted and reserved copies", () => {
    expect(CYCLO_STICKERS_CONVERSION_RECIPES).toEqual([
      { source: "bronze", target: "silver", cost: 10 },
      { source: "silver", target: "gold", cost: 5 },
      { source: "gold", target: "holographic", cost: 3 },
    ]);
    const stock = getCycloStickersConversionStock(snapshot.cards, [
      { cardNumber: bronze[0].number, quantity: 5, pasted: true, reserved: 2 },
      { cardNumber: bronze[1].number, quantity: 1, pasted: true, reserved: 0 },
      { cardNumber: bronze[2].number, quantity: 2, pasted: false, reserved: 1 },
      { cardNumber: silver.number, quantity: 40, pasted: false, reserved: 0 },
    ], "bronze");
    expect(stock.map(row => ({ number: row.card.number, available: row.available, spare: row.spare })))
      .toEqual([
        { number: bronze[0].number, available: 2, spare: 2 },
        { number: bronze[1].number, available: 0, spare: 0 },
        { number: bronze[2].number, available: 1, spare: 0 },
      ]);
  });

  it("automatically selects only spare copies and never takes a unique loose card", () => {
    const stock = getCycloStickersConversionStock(snapshot.cards, [
      { cardNumber: bronze[0].number, quantity: 15, pasted: false, reserved: 2 },
      { cardNumber: bronze[1].number, quantity: 1, pasted: false, reserved: 0 },
    ], "bronze");
    expect(selectCycloStickersConversionSpares(stock, 10)).toEqual(Array(10).fill(bronze[0].number));
    expect(selectCycloStickersConversionSpares(stock, 20)).toHaveLength(12);
    expect(getConversionLastCopies(selectCycloStickersConversionSpares(stock, 20), stock)).toEqual([]);
  });

  it("requires exact counts and rejects stale stock or cards from another rarity", () => {
    const stock = getCycloStickersConversionStock(snapshot.cards, [
      { cardNumber: bronze[0].number, quantity: 11, pasted: true, reserved: 1 },
    ], "bronze");
    expect(isCycloStickersConversionSelectionValid(Array(10).fill(bronze[0].number), stock, 10)).toBe(false);
    expect(isCycloStickersConversionSelectionValid(Array(9).fill(bronze[0].number), stock, 10)).toBe(false);
    expect(isCycloStickersConversionSelectionValid(Array(10).fill(silver.number), stock, 10)).toBe(false);
    expect(isCycloStickersConversionSelectionValid(Array(9).fill(bronze[0].number), stock, 9)).toBe(true);
  });

  it("warns when consuming the last available unpasted copy, including a card with other copies reserved", () => {
    const stock = getCycloStickersConversionStock(snapshot.cards, [
      { cardNumber: bronze[0].number, quantity: 1, pasted: false, reserved: 0 },
      { cardNumber: bronze[1].number, quantity: 2, pasted: false, reserved: 1 },
      { cardNumber: bronze[2].number, quantity: 2, pasted: true, reserved: 0 },
    ], "bronze");
    expect(getConversionLastCopies([bronze[0].number, bronze[1].number, bronze[2].number], stock).map(row => row.card.number))
      .toEqual([bronze[0].number, bronze[1].number]);
    expect(getConversionLastCopies([], stock)).toEqual([]);
  });

  it("keeps the same request after ambiguous failure or selection reordering, and separates owners, editions and recipes", () => {
    const makeId = vi.fn().mockReturnValueOnce(requestId).mockReturnValue(receiptId);
    const input = { editionId: snapshot.edition, directorId: "owner", source: "bronze" as const, cards: [23, 21, 21] };
    const attempt = getCycloStickersConversionAttempt(null, input, makeId);
    expect(getCycloStickersConversionAttempt(attempt, { ...input, cards: [21, 23, 21] }, makeId)).toBe(attempt);
    expect(makeId).toHaveBeenCalledOnce();
    for (const change of [{ directorId: "another" }, { editionId: "another-edition" }, { source: "silver" as const }, { cards: [21, 22, 21] }]) {
      expect(getCycloStickersConversionAttempt(attempt, { ...input, ...change }, makeId).requestId).toBe(receiptId);
    }
  });
});

describe("conversion result binding", () => {
  const spent = Array(10).fill(bronze[0].number);
  const args = { p_edition: snapshot.edition, p_source_rarity: "bronze", p_card_numbers: spent, p_request_id: requestId };
  const receipt = { id: receiptId, editionId: snapshot.edition, requestId, sourceRarity: "bronze", targetRarity: "silver",
    spentCards: spent, cardNumber: silver.number, createdAt: "2026-12-02T10:00:00+00:00", alreadyConverted: false };
  it("accepts a matching receipt, including idempotent repeats", () => {
    expect(parseCycloStickersConversionReceipt(receipt, args, snapshot.cards)).toEqual(receipt);
    expect(parseCycloStickersConversionReceipt({ ...receipt, alreadyConverted: true }, args, snapshot.cards).alreadyConverted).toBe(true);
  });
  it.each([
    null, {}, { ...receipt, editionId: "another-edition" }, { ...receipt, requestId: receiptId },
    { ...receipt, targetRarity: "gold" }, { ...receipt, spentCards: spent.slice(1) },
    { ...receipt, spentCards: Array(10).fill(bronze[1].number) }, { ...receipt, cardNumber: bronze[0].number },
    { ...receipt, cardNumber: 999 }, { ...receipt, sourceRarity: "gold" },
  ])("rejects a mismatched or malformed result (%j)", value => {
    expect(() => parseCycloStickersConversionReceipt(value, args, snapshot.cards)).toThrow("conversion");
  });
});
