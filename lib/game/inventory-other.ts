import type { TeamInventoryItem } from "./inventory";

// The order of the sections and the order of effects inside each section
// are independent of the display names, including seasonal aliases.
const sections = [
  { id: "fitness", label: "Forme et moral", effects: ["form_boost", "morale_boost"] },
  { id: "training", label: "Entraînement et expérience", effects: ["training_multiplier", "rider_experience"] },
  { id: "career", label: "Profil et carrière", effects: [
    "personality_reroll", "weight", "height", "age", "age_protection", "naturalization", "contract_release",
  ] },
  { id: "races", label: "Courses", effects: ["wildcard", "reconnaissance"] },
  { id: "scouting", label: "Détection et juniors", effects: [
    "scouting_boost", "scouting_visibility", "instant_youth_promotion",
  ] },
  { id: "staff", label: "Staff", effects: ["custom_staff_recruitment", "staff_level_boost"] },
  { id: "workshop", label: "Construction et matériel", effects: [
    "construction_time_reduction", "equipment_rnd_time_reduction", "equipment",
  ] },
  { id: "events", label: "Événements et collection", effects: ["christmas_game", "collection", "costume"] },
  { id: "accessories", label: "Accessoires du DS", effects: ["accessory"] },
  { id: "other", label: "Autres effets", effects: [] },
] as const;

type Effect = typeof sections[number]["effects"][number];
const byName = new Intl.Collator("fr", { numeric: true });
const order = new Map<string, { id: string; rank: number }>(sections.flatMap(({ id, effects }) =>
  effects.map((kind, rank) => [kind, { id, rank }] as const),
));

// Event stocks have item IDs instead of the ordinary catalogue's effectKind.
// These values are only for presentation. Each item retains its own redemption rules.
const eventEffects = new Map<string, [Effect, number?]>([
  ["pumpkin-juice", ["form_boost", 5]],
  ["full-moon-elixir", ["form_boost", 100]],
  ["midnight-chocolate", ["rider_experience", 1]],
  ["spectres-tea", ["weight"]],
  ["giants-syrup", ["height"]],
  ["youth-fountain", ["age"]],
  ["immortality-pact", ["age_protection"]],
  ["scouts-candy", ["scouting_visibility", 24]],
  ["gravediggers-hourglass", ["construction_time_reduction", 2]],
  ["cursed-builders-seal", ["construction_time_reduction", Infinity]],
  ["headless-frame-claim", ["equipment"]],
  ["vampire-kiss", ["costume"]],
  ["mummy-curse", ["costume"]],
  ["anti-curse-salt", ["costume"]],
  ["carnet-eclaireur", ["reconnaissance"]],
  ["hotte-doublons", ["collection"]],
  ["grelot-repechage", ["christmas_game"]],
  ["lunette-sniper-cadeaux", ["christmas_game"]],
]);

function effectOf(item: TeamInventoryItem): [string, number?] {
  if (item.source === "christmas" && !item.isConsumable) return ["accessory"];
  if (item.source === "christmas" || item.source === "halloween") {
    return eventEffects.get(item.catalogKey ?? item.sourceId) ?? ["unknown"];
  }
  const payload = item.dailyReward?.payload ?? item.effectPayload;
  const kind = item.dailyReward?.effectKind ?? payload?.effectKind;
  const value = Number(payload?.amount ?? payload?.multiplier ?? payload?.percentage ??
    payload?.durationHours ?? payload?.days ?? payload?.level);
  return [typeof kind === "string" ? kind : "unknown", Number.isFinite(value) ? value : 0];
}

type Entry = { item: TeamInventoryItem; rank: number; strength: number };

export function groupOtherInventoryItems(items: readonly TeamInventoryItem[]) {
  const groups = new Map<string, Entry[]>();
  for (const item of items) {
    if (item.category !== "other") continue;
    const [kind, strength = 0] = effectOf(item);
    const { id, rank } = order.get(kind) ?? { id: "other", rank: 0 };
    const entries = groups.get(id) ?? [];
    entries.push({ item, rank, strength });
    groups.set(id, entries);
  }

  return sections.flatMap(({ id, label }) => {
    const entries = groups.get(id);
    if (!entries) return [];
    entries.sort((a, b) =>
      a.rank - b.rank ||
      Number(b.item.availableQuantity > 0) - Number(a.item.availableQuantity > 0) ||
      a.strength - b.strength ||
      byName.compare(a.item.name, b.item.name) ||
      a.item.id.localeCompare(b.item.id),
    );
    return [{ id, label, items: entries.map(({ item }) => item) }];
  });
}
