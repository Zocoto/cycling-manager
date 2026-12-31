import { CHRISTMAS_ITEMS } from "./christmas-catalog";
import type { TeamInventoryItem } from "./inventory";

// Permanent cosmetics stay in the avatar wardrobe. Native gifts and stickers
// already have their own stock and must never be counted a second time.
export function christmasToInventoryItems(stock: Record<string, unknown> = {}): TeamInventoryItem[] {
  return CHRISTMAS_ITEMS.flatMap((item) => {
    const quantity = stock[item.id];
    if (typeof quantity !== "number" || !Number.isSafeInteger(quantity) || quantity <= 0) return [];
    if (item.delivery.kind !== "wallet_item") return [];
    if (item.id === "vignette-renne") return [];
    const flightOnly = item.useKind === "sniper" || item.useKind === "retry";
    return [{
      id: `christmas:${item.id}`, sourceId: item.id, catalogKey: item.id, source: "christmas",
      category: "other", name: item.name, description: item.description, effectSummary: item.effect,
      rarity: "uncommon",
      quantity, availableQuantity: flightOnly && stock.gameOpen !== true ? 0 : quantity, equippedQuantity: 0, pendingQuantity: 0,
      equippedRiderIds: [], pendingRiderIds: [], iconKey: item.art, imagePath: null,
      supplierName: "Noël", equipmentSlot: null, isConsumable: true,
      acquiredAt: null, resalePrice: null,
    } satisfies TeamInventoryItem];
  });
}
