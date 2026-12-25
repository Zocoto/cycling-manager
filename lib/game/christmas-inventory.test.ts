import { expect, it } from "vitest";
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
  expect(grouped.map(item => item.sourceId).sort()).toEqual(["bois-renne", "carnet-eclaireur", "hotte-doublons"]);
  expect(summarizeInventory(grouped)).toMatchObject({ totalUnits: 4, references: 3 });
  expect(grouped.find(item => item.sourceId === "bois-renne")?.isConsumable).toBe(false);
});
