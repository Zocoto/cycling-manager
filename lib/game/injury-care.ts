export type InjuryCareItem = {
  inventoryId: string;
  catalogKey: string;
  name: string;
  recoveryHours: number;
  quantity: number;
  halloweenItem?: "mummy-bandage" | "mummy-resurrection";
  fullRecovery?: boolean;
};

export function getMaxInjuryCareQuantity(
  item: Pick<InjuryCareItem, "quantity" | "recoveryHours" | "halloweenItem"> | undefined,
  remainingHours: number,
) {
  if (!item || !Number.isSafeInteger(item.quantity) || item.quantity < 1 ||
    !Number.isFinite(remainingHours) || remainingHours <= 0) return 0;
  if (item.halloweenItem === "mummy-resurrection") return 1;
  if (!Number.isInteger(item.recoveryHours) || item.recoveryHours < 1 || item.recoveryHours > 48) return 0;
  return Math.min(30, item.quantity, Math.ceil(remainingHours / item.recoveryHours));
}

export function groupInjuryCareItems(items: readonly InjuryCareItem[]) {
  const grouped = new Map<string, InjuryCareItem>();
  for (const item of items) {
    const fullRecovery = item.fullRecovery && item.halloweenItem === "mummy-resurrection";
    if ((!fullRecovery && (!Number.isInteger(item.recoveryHours) || item.recoveryHours < 1 || item.recoveryHours > 48)) ||
      !Number.isSafeInteger(item.quantity) || item.quantity < 1) continue;
    const groupKey = `${item.catalogKey}:${item.recoveryHours}`;
    const existing = grouped.get(groupKey);
    if (existing) existing.quantity += item.quantity;
    else grouped.set(groupKey, { ...item });
  }
  return [...grouped.values()].sort((a, b) => Number(Boolean(a.fullRecovery)) - Number(Boolean(b.fullRecovery)) || a.recoveryHours - b.recoveryHours || a.name.localeCompare(b.name, "fr"));
}
