import { describe, expect, it } from "vitest";
import { countStickerReferences, getCrossSeasonReceivedCards, groupStickerReferences, isCycloStickersTradeWorkspace,
  sortStickerReferences, stickerReferenceKey } from "./cyclo-stickers-cross-trades";

const s4 = { editionId: "album-s4", sourceSeason: 4, cardNumber: 1 };
const s5 = { editionId: "album-s5", sourceSeason: 5, cardNumber: 1 };
describe("card identity across seasons", () => {
  it("counts repeated copies by edition, without using or modifying inventory quantities", () => {
    const stock = { ...s4, quantity: 12 };
    const grouped = groupStickerReferences([stock, s5, stock, s5, stock, stock, stock]);
    expect([...grouped.values()]).toEqual([{ ...s4, quantity: 5 }, { ...s5, quantity: 2 }]);
    expect(stock.quantity).toBe(12);
  });
  it("validates every reference in both directions for pending and completed lots of any size", () => {
    const large = Array.from({ length: 14 }, (_, index) => ({ ...s5, cardNumber: index + 1 }));
    const offer = { id: "proposal", fromDirectorId: "A", toDirectorId: "B", giveItems: [s4], receiveItems: large };
    const workspace = {
      directorId: "B",
      editions: [s4, s5].map(({ editionId, sourceSeason }) => ({ editionId, sourceSeason, collectionSeason: sourceSeason + 1 })),
      owned: [], incomingOffers: [offer], outgoingOffers: [{ ...offer, fromDirectorId: "B", toDirectorId: "A", giveItems: large, receiveItems: [s4] }],
      history: [{ ...offer, status: "accepted" }],
    };
    expect(isCycloStickersTradeWorkspace(workspace, "B")).toBe(true);
    for (const invalid of [[], [...large, { ...s5, sourceSeason: 4 }], [...large, { ...s5, cardNumber: 0 }]]) {
      expect(isCycloStickersTradeWorkspace({ ...workspace, incomingOffers: [{ ...offer, receiveItems: invalid }] }, "B")).toBe(false);
    }
    expect(isCycloStickersTradeWorkspace(workspace, "A")).toBe(false);
  });
  it("never merges the same card number from two different collections", () => {
    expect(stickerReferenceKey(s4)).not.toBe(stickerReferenceKey(s5));
    expect(countStickerReferences([s4, s5, s5], s4)).toBe(1);
    expect(countStickerReferences([s4, s5, s5], s5)).toBe(2);
    expect(sortStickerReferences([s5, s4])).toEqual([
      { editionId: "album-s4", cardNumber: 1 }, { editionId: "album-s5", cardNumber: 1 },
    ]);
  });
  it("only warns about doubles in the edition that will actually receive the cards", () => {
    const received = getCrossSeasonReceivedCards([s4, s4, s5], [{ ...s5, quantity: 2, pasted: true, reserved: 1 }]);
    expect(received).toEqual([
      { ...s4, quantity: 2, ownedQuantity: 0, newForCollection: true, duplicateQuantity: 1 },
      { ...s5, quantity: 1, ownedQuantity: 2, newForCollection: false, duplicateQuantity: 1 },
    ]);
  });
});
