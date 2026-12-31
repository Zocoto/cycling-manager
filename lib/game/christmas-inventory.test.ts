import { expect, it } from "vitest";
import { christmasAvatarWardrobe } from "./christmas-avatar";
import { CHRISTMAS_ITEMS } from "./christmas-catalog";
import { christmasToInventoryItems } from "./christmas-inventory";
import { groupTeamInventoryItems, summarizeInventory } from "./inventory";

it("includes the remaining Christmas gifts once, excluding native stock and opened gifts", () => {
  const stock = christmasToInventoryItems({
    gameOpen: false,
    "carnet-eclaireur": 2,
    "hotte-doublons": 1,
    "bois-renne": 1,
    "vignette-renne": 3,
    "booster-noel": 1,
    "personality-reroll": 1,
    "boussole-polaire": 1,
    "grelot-repechage": 0,
    "lunette-sniper-cadeaux": -1,
  });
  const grouped = groupTeamInventoryItems(stock);
  expect(grouped.map(item => item.sourceId).sort()).toEqual(["carnet-eclaireur", "hotte-doublons"]);
  expect(summarizeInventory(grouped)).toMatchObject({ totalUnits: 3, references: 2 });
  expect(grouped.every(item => item.isConsumable)).toBe(true);
});

it("keeps every cosmetic in the wardrobe, including equipped items, without inflating inventory totals", () => {
  const ids = CHRISTMAS_ITEMS.filter(item => item.delivery.kind === "cosmetic").map(item => item.id);
  const stock = Object.freeze(Object.fromEntries(ids.map(id => [id, 2])));
  expect(christmasToInventoryItems(stock)).toEqual([]);
  const wardrobe = christmasAvatarWardrobe(stock, { chapeau: "bois-renne" });
  expect(wardrobe.owned.sort()).toEqual(ids.sort());
  expect(wardrobe.selected).toEqual(["bois-renne"]);
});

it("still lists every remaining village item exactly once when the village closes", () => {
  const items = CHRISTMAS_ITEMS.filter(item => item.delivery.kind === "wallet_item");
  const stock = Object.fromEntries(items.map(item => [item.id, 2]));
  for (const gameOpen of [true, false]) {
    const listed = groupTeamInventoryItems(christmasToInventoryItems({ ...stock, gameOpen }));
    expect(listed.map(item => item.sourceId).sort()).toEqual(items.map(item => item.id).sort());
    expect(listed.every(item => item.quantity === 2)).toBe(true);
    for (const item of listed) {
      const flightOnly = ["grelot-repechage", "lunette-sniper-cadeaux"].includes(item.sourceId);
      expect(item.availableQuantity).toBe(flightOnly && !gameOpen ? 0 : 2);
    }
  }
});
