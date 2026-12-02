import { z } from "zod";
import { getCollectorCardRarity, type CollectorCard } from "./collector-album";
import type { CycloStickersPersistentState } from "./cyclo-stickers-persistence";

export const CYCLO_STICKERS_CONVERSION_RECIPES = [
  { source: "bronze", target: "silver", cost: 10 },
  { source: "silver", target: "gold", cost: 5 },
  { source: "gold", target: "holographic", cost: 3 },
] as const;
export type CycloStickersConversionSource = typeof CYCLO_STICKERS_CONVERSION_RECIPES[number]["source"];
export type CycloStickersConversionRecipe = typeof CYCLO_STICKERS_CONVERSION_RECIPES[number];
export type CycloStickersConversionStock = { card: CollectorCard; quantity: number; pasted: boolean; reserved: number; available: number; spare: number };

export function getCycloStickersConversionStock(cards: CollectorCard[], owned: CycloStickersPersistentState["owned"], source: CycloStickersConversionSource): CycloStickersConversionStock[] {
  const inventory = new Map(owned.map(row => [row.cardNumber, row]));
  return cards.filter(card => getCollectorCardRarity(card) === source).flatMap(card => {
    const row = inventory.get(card.number);
    if (!row || row.quantity <= 0) return [];
    return [{ card, quantity: row.quantity, pasted: row.pasted, reserved: row.reserved,
      available: Math.max(0, row.quantity - row.reserved - Number(row.pasted)),
      spare: Math.max(0, row.quantity - row.reserved - 1) }];
  }).sort((a, b) => Number(b.spare > 0) - Number(a.spare > 0) || a.card.number - b.card.number);
}

export function selectCycloStickersConversionSpares(stock: CycloStickersConversionStock[], cost: number): number[] {
  const result: number[] = [];
  for (const row of stock) {
    for (let count = 0; count < row.spare && result.length < cost; count++) result.push(row.card.number);
  }
  return result;
}

export function isCycloStickersConversionSelectionValid(selection: number[], stock: CycloStickersConversionStock[], cost: number) {
  if (selection.length !== cost) return false;
  const counts = countConversionCards(selection);
  return [...counts].every(([number, count]) => count <= (stock.find(row => row.card.number === number)?.available ?? 0));
}

export function countConversionCards(cards: number[]): Map<number, number> {
  const counts = new Map<number, number>();
  for (const number of cards) counts.set(number, (counts.get(number) ?? 0) + 1);
  return counts;
}

export function getConversionLastCopies(selection: number[], stock: CycloStickersConversionStock[]) {
  const counts = countConversionCards(selection);
  return stock.filter(row => !row.pasted && (counts.get(row.card.number) ?? 0) > 0
    && row.available - (counts.get(row.card.number) ?? 0) === 0);
}

export type CycloStickersConversionAttempt = { key: string; requestId: string };
export type CycloStickersConversionIntent = { editionId: string; directorId: string; source: CycloStickersConversionSource; cards: number[] };
export function getCycloStickersConversionAttempt(previous: CycloStickersConversionAttempt | null, {
  editionId, directorId, source, cards,
}: CycloStickersConversionIntent, makeId: () => string = () => crypto.randomUUID()): CycloStickersConversionAttempt {
  const key = JSON.stringify([editionId, directorId, source, [...cards].sort((a, b) => a - b)]);
  return previous?.key === key ? previous : { key, requestId: makeId() };
}

const conversionSchema = z.object({
  id: z.uuid(), editionId: z.string(), requestId: z.uuid(),
  sourceRarity: z.enum(["bronze", "silver", "gold"]), targetRarity: z.enum(["silver", "gold", "holographic"]),
  spentCards: z.array(z.number().int().positive()).max(10), cardNumber: z.number().int().positive(),
  createdAt: z.iso.datetime({ offset: true }), alreadyConverted: z.boolean(),
});
export type CycloStickersConversionReceipt = z.infer<typeof conversionSchema>;

/** A reveal is trusted only when it matches the authenticated request and catalogue. */
export function parseCycloStickersConversionReceipt(value: unknown, args: Record<string, unknown>, cards: CollectorCard[]): CycloStickersConversionReceipt {
  const parsed = conversionSchema.safeParse(value);
  const receipt = parsed.success ? parsed.data : null;
  const recipe = CYCLO_STICKERS_CONVERSION_RECIPES.find(row => row.source === args.p_source_rarity);
  const requested = Array.isArray(args.p_card_numbers) ? [...args.p_card_numbers].sort((a, b) => Number(a) - Number(b)) : null;
  const card = receipt && cards.find(row => row.number === receipt.cardNumber);
  if (!receipt || !recipe || receipt.editionId !== args.p_edition || receipt.requestId !== args.p_request_id
    || receipt.sourceRarity !== recipe.source || receipt.targetRarity !== recipe.target
    || receipt.spentCards.length !== recipe.cost || !requested
    || JSON.stringify([...receipt.spentCards].sort((a, b) => a - b)) !== JSON.stringify(requested)
    || !card || getCollectorCardRarity(card) !== recipe.target) {
    throw new Error("La conversion n’a pas pu être confirmée. Réessaie sans modifier ta sélection.");
  }
  return receipt;
}
