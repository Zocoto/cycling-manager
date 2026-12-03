import { parseRiderPersonalityKey, RIDER_PERSONALITIES, type RiderPersonalityKey } from "./rider-personalities";

export const ITEM_TARGET_RATING_KEYS = [
  "mountain",
  "hills",
  "flat",
  "time_trial",
  "cobbles",
  "sprint",
  "acceleration",
  "downhill",
  "endurance",
  "resistance",
  "recovery",
  "breakaway",
  "prologue",
] as const;

export type ItemTargetRatingKey =
  (typeof ITEM_TARGET_RATING_KEYS)[number];

const SINGLE_POINT_ITEM_RATING_MAXIMUM = 90;
const TWO_POINT_ITEM_RATING_MAXIMUM = 80;

export function getItemRatingBoostMaximum(amount: number, explicitMaximum: number | null = null) {
  const maximum = amount === 2 ? TWO_POINT_ITEM_RATING_MAXIMUM : SINGLE_POINT_ITEM_RATING_MAXIMUM;
  return Math.min(maximum, explicitMaximum ?? maximum);
}

export function getItemRatingBoostQuantityLimit(
  rating: number,
  amount: number,
  explicitMaximum: number | null = null,
) {
  if (!Number.isFinite(rating) || !Number.isSafeInteger(amount) || amount < 1) return 0;
  const maximum = getItemRatingBoostMaximum(amount, explicitMaximum);
  const remaining = Math.max(0, maximum - rating);
  return amount === 2 || explicitMaximum !== null
    ? Math.floor(remaining / amount)
    : Math.ceil(remaining / amount);
}

export function formatItemRatingBoostLimit(maximum: number) {
  return maximum === SINGLE_POINT_ITEM_RATING_MAXIMUM
    ? "Les bonus d’objet peuvent porter une note jusqu’à 90."
    : `Applicable uniquement si le bonus complet ne porte pas la statistique au-delà de ${maximum}.`;
}

export type ItemTargetRider = {
  id: string;
  firstName: string;
  lastName: string;
  name: string;
  countryName: string | null;
  canNaturalizeWithPassport?: boolean;
  form: number;
  morale?: number;
  personalityKey?: RiderPersonalityKey | null;
  experienceDays: number;
  potentialSteps: number;
  ratings: Record<ItemTargetRatingKey, number>;
  abilityCodes: string[];
  weightKg?: number | null;
  heightCm?: number | null;
  age?: number | null;
  protectionExpiresAt?: string | null;
  injury?: {
    id: string;
    diagnosisCode: string;
    label: string;
    remainingHours: number;
    expectedRecoveryAt: string;
    canShorten: boolean;
  } | null;
};

export type ItemTargetValueContext =
  | { kind: "form" }
  | { kind: "morale" }
  | { kind: "personality" }
  | { kind: "experience" }
  | { kind: "potential" }
  | { kind: "nationality" }
  | { kind: "injury" }
  | { kind: "rating"; ratingKey: ItemTargetRatingKey | null }
  | { kind: "ability"; abilityCode: string | null };

const RATING_SHORT_LABELS: Record<ItemTargetRatingKey, string> = {
  mountain: "MON",
  hills: "VAL",
  flat: "PLA",
  time_trial: "CLM",
  cobbles: "PAV",
  sprint: "SPR",
  acceleration: "ACC",
  downhill: "DES",
  endurance: "END",
  resistance: "RES",
  recovery: "REC",
  breakaway: "ECH",
  prologue: "PRO",
};

export function formatItemTargetValue(
  rider: ItemTargetRider,
  context: ItemTargetValueContext
) {
  if (context.kind === "form") return `Forme ${rider.form}/100`;
  if (context.kind === "morale") {
    return rider.morale === undefined ? "Moral indisponible" : `Moral ${rider.morale}/100`;
  }
  if (context.kind === "personality") {
    const key = parseRiderPersonalityKey(rider.personalityKey);
    return key ? `Caractère ${RIDER_PERSONALITIES[key].label}` : "Caractère indisponible";
  }
  if (context.kind === "experience") {
    return `Expérience ${rider.experienceDays.toLocaleString("fr-FR")} j`;
  }
  if (context.kind === "potential") {
    return `Potentiel ${formatPotential(rider.potentialSteps)}/4 ★`;
  }
  if (context.kind === "nationality") {
    return rider.countryName
      ? `Nationalité ${rider.countryName}`
      : "Nationalité inconnue";
  }
  if (context.kind === "injury") {
    if (!rider.injury) return "Aucune blessure active";
    if (!rider.injury.canShorten) {
      return `${rider.injury.label} · durée fixe`;
    }
    return `${rider.injury.label} · ${formatRemainingHours(
      rider.injury.remainingHours,
    )} restantes`;
  }
  if (context.kind === "ability") {
    if (!context.abilityCode) return "Choisir une capacité";
    return rider.abilityCodes.includes(context.abilityCode)
      ? "Déjà acquise"
      : "Non acquise";
  }
  if (!context.ratingKey) return "Choisir une statistique";
  return `${RATING_SHORT_LABELS[context.ratingKey]} ${
    rider.ratings[context.ratingKey]
  }/100`;
}

export function canReceiveInjuryCareItem(rider: ItemTargetRider) {
  return Boolean(rider.injury?.canShorten && rider.injury.remainingHours > 0);
}

export function canUseNaturalizationPassport(rider: ItemTargetRider) {
  // Passport eligibility is computed server-side from country IDs.
  // Missing metadata must not offer an unverified target.
  return rider.canNaturalizeWithPassport === true;
}

export function readItemTargetRatingKey(
  value: unknown
): ItemTargetRatingKey | null {
  return typeof value === "string" &&
    (ITEM_TARGET_RATING_KEYS as readonly string[]).includes(value)
    ? (value as ItemTargetRatingKey)
    : null;
}

export function readItemAbilityCode(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function formatPotential(potentialSteps: number) {
  return (Math.max(0, Math.min(8, potentialSteps)) / 2).toLocaleString(
    "fr-FR",
    { maximumFractionDigits: 1 }
  );
}

function formatRemainingHours(value: number) {
  const hours = Math.max(1, Math.round(value));
  const days = Math.floor(hours / 24);
  const remainingHours = hours % 24;

  if (days === 0) return `${hours} h`;
  if (remainingHours === 0) return `${days} j`;
  return `${days} j ${remainingHours} h`;
}
