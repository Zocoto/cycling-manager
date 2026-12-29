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
