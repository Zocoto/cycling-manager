import { describe, expect, it } from "vitest";
import { christmasToInventoryItems } from "./christmas-inventory";
import type { DailyRewardEffectKind } from "./daily-rewards";
import { halloweenToInventoryItems } from "./halloween-inventory";
import { dailyRewardsToInventoryItems, groupTeamInventoryItems, type TeamInventoryItem } from "./inventory";
import { groupOtherInventoryItems } from "./inventory-other";

function gift(key: string, effectKind: DailyRewardEffectKind, payload = {}, name = key) {
  return dailyRewardsToInventoryItems([{
    id: key, key, name, effectKind, payload, importance: 3, quantity: 2,
    description: "", effectSummary: "", iconKey: effectKind,
    acquiredAt: "2026-12-01T10:00:00Z", expiresAfterGameYear: 7,
  }])[0];
}

function ordinary(key: string, effectKind: string, payload = {}): TeamInventoryItem {
  return {
    id: `item:${key}`, sourceId: key, catalogKey: key, name: key, source: "item", category: "other",
    effectPayload: { effectKind, ...payload }, description: "", effectSummary: "", iconKey: effectKind,
    isConsumable: true, rarity: "common", resalePrice: null, quantity: 1, availableQuantity: 1,
    equippedQuantity: 0, pendingQuantity: 0, equippedRiderIds: [], pendingRiderIds: [],
    imagePath: null, supplierName: null, equipmentSlot: null, acquiredAt: null,
  };
}

describe("rangement de la rubrique Divers", () => {
  it("réunit les objets de même usage quelle que soit leur origine et conserve chaque pile", () => {
    const stock = Object.freeze(groupTeamInventoryItems([
      ordinary("future", "future_effect"),
      ...christmasToInventoryItems({
        "bois-renne": 1, "hotte-doublons": 3, "carnet-eclaireur": 2, "grelot-repechage": 1,
      }),
      ...halloweenToInventoryItems({
        "vampire-kiss": 3, "spectres-tea": 2, "pumpkin-juice": 2, "midnight-chocolate": 1,
        "immortality-pact": 1, "youth-fountain": 1, "giants-syrup": 1,
        "scouts-candy": 1, "headless-frame-claim": 1, "mummy-bandage": 1, "witches-star": 1,
      }),
      ordinary("staff-expertise-badge", "staff_level_boost"),
      ordinary("custom-staff-mandate", "custom_staff_recruitment"),
      ordinary("free-contract-release", "contract_release", { level: 5 }),
      ordinary("personality-reroll", "personality_reroll"),
      gift("automatic-naturalization", "naturalization"),
      ordinary("construction-square", "construction_time_reduction", { days: 2, level: 4 }),
      gift("construction-square", "construction_time_reduction", { days: 2 }),
      gift("golden-ticket", "wildcard"),
      gift("energy-ration", "form_boost", { amount: 5 }, "Ration énergétique"),
      gift("talent-revealed", "special_ability"),
    ]));
    const groups = groupOtherInventoryItems(stock);
    expect(groups.map(group => group.id)).toEqual([
      "fitness", "training", "career", "races", "scouting", "staff", "workshop", "events", "other",
    ]);
    expect(groups.every(group => group.label.trim().length > 0)).toBe(true);
    const keys = (id: string) => groups.find(group => group.id === id)?.items.map(item => item.catalogKey);
    expect(keys("fitness")).toEqual(["pumpkin-juice", "energy-ration"]);
    expect(keys("training")).toEqual(["midnight-chocolate"]);
    expect(keys("career")).toEqual([
      "personality-reroll", "spectres-tea", "giants-syrup", "youth-fountain",
      "immortality-pact", "automatic-naturalization", "free-contract-release",
    ]);
    expect(keys("races")).toEqual(["golden-ticket", "carnet-eclaireur"]);
    expect(keys("scouting")).toEqual(["scouts-candy"]);
    expect(keys("staff")).toEqual(["custom-staff-mandate", "staff-expertise-badge"]);
    expect(keys("workshop")).toEqual(["construction-square", "headless-frame-claim"]);
    expect(keys("events")).toEqual(["grelot-repechage", "hotte-doublons", "vampire-kiss"]);
    expect(groups.flatMap(group => group.items.map(item => item.catalogKey))).not.toContain("bois-renne");
    expect(keys("other")).toEqual(["future"]);
    const result = groups.flatMap(group => group.items);
    const original = stock.filter(item => item.category === "other");
    expect(result).toHaveLength(original.length);
    for (const item of original) expect(result).toContain(item);
    expect(result.find(item => item.catalogKey === "construction-square")?.quantity).toBe(3);
  });

  it("ordonne par effet puis par puissance, même lorsque les noms et la provenance changent", () => {
    const stock = [
      gift("morale_boost_10", "morale_boost", { amount: 10 }, "Discours de motivation"),
      gift("morale_boost_5", "morale_boost", { amount: 5 }, "Mot d’encouragement"),
      gift("large-energy-ration", "form_boost", { amount: 10 }, "Grande ration énergétique"),
      gift("energy-ration", "form_boost", { amount: 5 }, "Ration énergétique"),
      gift("collective-training-200", "training_multiplier", { multiplier: 2 }, "Bloc haute intensité"),
      gift("collective-training-150", "training_multiplier", { multiplier: 1.5 }, "Séance stimulée"),
      ordinary("instant-youth-contract", "instant_youth_promotion"),
      gift("scouting-week-20", "scouting_boost", { percentage: 20 }, "Boussole de l’étoile polaire"),
      gift("scouting-week-10", "scouting_boost", { percentage: 10 }, "Œil affûté"),
      ordinary("rnd-innovation-protocol", "equipment_rnd_time_reduction", { days: 7, level: 7 }),
      gift("rnd-test-notebook", "equipment_rnd_time_reduction", { days: 2 }),
      ordinary("precision-architect-tee", "construction_time_reduction", { days: 7, level: 7 }),
      ...halloweenToInventoryItems({
        "full-moon-elixir": 1, "midnight-chocolate": 2, "scouts-candy": 2,
        "cursed-builders-seal": 1, "gravediggers-hourglass": 1, "headless-frame-claim": 1,
      }),
    ];
    expect(groupOtherInventoryItems(stock).map(group => group.items.map(item => item.catalogKey))).toEqual([
      ["energy-ration", "large-energy-ration", "full-moon-elixir", "morale_boost_5", "morale_boost_10"],
      ["collective-training-150", "collective-training-200", "midnight-chocolate"],
      ["scouting-week-10", "scouting-week-20", "scouts-candy", "instant-youth-contract"],
      ["gravediggers-hourglass", "precision-architect-tee", "cursed-builders-seal", "rnd-test-notebook", "rnd-innovation-protocol", "headless-frame-claim"],
    ]);
  });

  it("départage les variantes disponibles par nom puis identifiant de façon stable", () => {
    const item = gift("ration", "form_boost", { amount: 10 }, "Énergie");
    const stock = [
      { ...gift("small", "form_boost", { amount: 5 }), availableQuantity: 0 },
      { ...item, id: "c", name: "Ration" }, { ...item, id: "b" }, { ...item, id: "a" },
    ];
    for (const order of [stock, [...stock].reverse()]) {
      expect(groupOtherInventoryItems(order)[0].items.map(entry => entry.id)).toEqual(["a", "b", "c", "daily-reward:small"]);
    }
  });

  it("ne crée pas de section vide ou étrangère à Divers", () => {
    expect(groupOtherInventoryItems([])).toEqual([]);
    expect(groupOtherInventoryItems(halloweenToInventoryItems({ "mummy-bandage": 1, "witches-star": 1 }))).toEqual([]);
  });
});
