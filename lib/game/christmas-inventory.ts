import { CHRISTMAS_ITEMS } from "./christmas-catalog";
import type { TeamInventoryItem } from "./inventory";

// Only account-bound gifts live here. Equipment, consumables and boosters
// already have their own stock and must never be counted a second time.
export function christmasToInventoryItems(stock: Record<string, unknown> = {}): TeamInventoryItem[] {
  return CHRISTMAS_ITEMS.flatMap((item) => {
    const quantity = stock[item.id];
    if (typeof quantity !== "number" || !Number.isSafeInteger(quantity) || quantity <= 0) return [];
    if (item.delivery.kind !== "cosmetic" && item.delivery.kind !== "wallet_item") return [];
    if (item.id === "vignette-renne") return [];
    return [{
      id: `christmas:${item.id}`, sourceId: item.id, catalogKey: item.id, source: "christmas",
      category: "other", name: item.name, description: item.description, effectSummary: item.effect,
      rarity: item.delivery.kind === "cosmetic" ? "rare" : "uncommon",
      quantity, availableQuantity: quantity, equippedQuantity: 0, pendingQuantity: 0,
      equippedRiderIds: [], pendingRiderIds: [], iconKey: item.art, imagePath: null,
      supplierName: "Noël", equipmentSlot: null, isConsumable: item.delivery.kind === "wallet_item",
      acquiredAt: null, resalePrice: null,
    } satisfies TeamInventoryItem];
  });
}
