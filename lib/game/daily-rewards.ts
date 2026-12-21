import {
  RIDER_PRIMARY_RATING_KEYS,
  RIDER_RATING_AXES,
  RIDER_SECONDARY_RATING_KEYS,
  type RiderRatingKey,
} from "@/lib/game/rider-profile";
import {
  getItemRatingBoostMaximum,
  getItemRatingBoostQuantityLimit,
  type ItemTargetRatingKey,
  type ItemTargetRider,
} from "@/lib/game/item-target-values";
import type { ScoutingSupervisionStatus } from "@/lib/game/scouting-supervision";
import type { WeeklyLoginBoosterProgress } from "@/lib/game/weekly-login-boosters";
import { findConsumableEquivalence } from "./consumable-equivalences";

export const DAILY_REWARD_SEASON_LENGTH = 28;
export const DAILY_REWARD_CYCLE_LENGTH = 40;

export type DailyRewardEffectKind =
  | "form_boost"
  | "morale_boost"
  | "personality_reroll"
  | "contract_release"
  | "rider_experience"
  | "rating_boost"
  | "training_multiplier"
  | "scouting_boost"
  | "equipment"
  | "special_ability"
  | "naturalization"
  | "wildcard"
  | "instant_youth_promotion"
  | "custom_staff_recruitment"
  | "construction_time_reduction"
  | "equipment_rnd_time_reduction"
  | "staff_level_boost"
  | "injury_care"
  | "scouting_visibility";

export type DailyRewardOffer = {
  key: string;
  name: string;
  description: string;
  effectSummary: string;
  importance: number;
  effectKind: DailyRewardEffectKind;
  iconKey: string;
  payload: Record<string, unknown>;
};

export type DailyRewardInventoryItem = DailyRewardOffer & {
  id: string;
  quantity: number;
  christmasQuantity?: number;
  acquiredAt: string;
  expiresAfterGameYear: number;
};

export type DailyRewardRider = ItemTargetRider;

export type DailyRewardRace = {
  id: string;
  name: string;
  firstDayNumber: number;
};

export type DailyRewardAbility = {
  code: string;
  name: string;
  effectSummary: string;
};

export type DailyRewardAcademyRider = {
  id: string;
  name: string;
  age: number;
  promotionGameYear: number | null;
};

export type DailyRewardCountry = {
  id: string;
  name: string;
  code: string;
};

export type DailyRewardConstructionProject = {
  id: string;
  name: string;
  targetLevel: number;
  remainingDays: number;
};

export type DailyRewardStaffMember = {
  contractId: string;
  name: string;
  roleLabel: string;
  level: number;
};

export type DailyRewardOverview = {
  seasonId: string;
  seasonName: string;
  gameYear: number;
  currentDayNumber: number;
  seasonLength: number;
  claimedToday: boolean;
  availableToday: boolean;
  consecutiveDays: number;
  prospectiveStreakDay: number;
  importance: number;
  claimedSeasonDays: number[];
  offers: DailyRewardOffer[];
  inventory: DailyRewardInventoryItem[];
  riders: DailyRewardRider[];
  eligibleRaces: DailyRewardRace[];
  abilities: DailyRewardAbility[];
  academyRiders: DailyRewardAcademyRider[];
  countries: DailyRewardCountry[];
  staffAcademyBuilt: boolean;
  constructionProjects: DailyRewardConstructionProject[];
  staffMembers: DailyRewardStaffMember[];
  scoutingSupervision: ScoutingSupervisionStatus;
  scoutingRevealActiveUntil: string | null;
  weeklyLogin?: WeeklyLoginBoosterProgress | null;
};

export const DAILY_REWARD_RATING_OPTIONS = RIDER_RATING_AXES.map((axis) => ({
  key: axis.key,
  databaseKey: toDatabaseRatingKey(axis.key),
  label: axis.label,
  shortLabel: axis.shortLabel,
  importance: axis.importance,
}));

export function getDailyRewardImportance(streakDay: number): number {
  const cycleDay =
    ((Math.max(1, streakDay) - 1) % DAILY_REWARD_CYCLE_LENGTH) + 1;

  if (cycleDay === 40) return 10;
  if (cycleDay === 36) return 9;
  if (cycleDay === 32) return 8;
  if (cycleDay === 28) return 7;
  if ([21, 27, 31, 35, 39].includes(cycleDay)) return 6;
  if ([25, 30, 34, 38].includes(cycleDay)) return 5;
  if ([14, 18, 22, 23, 24, 26, 29, 33, 37].includes(cycleDay)) return 4;
  if ([7, 11, 15, 16, 17, 19, 20].includes(cycleDay)) return 3;
  if ([4, 8, 9, 10, 12, 13].includes(cycleDay)) return 2;
  return 1;
}

export function getNextDailyRewardCycleDay(currentCycleDay: number): number {
  if (currentCycleDay >= DAILY_REWARD_CYCLE_LENGTH) return 1;
  if (currentCycleDay < 1) return 1;
  return currentCycleDay + 1;
}

export function getRatingOptionsForOffer(offer: DailyRewardOffer) {
  const scope = readString(offer.payload.statScope);

  if (scope === "primary") {
    return DAILY_REWARD_RATING_OPTIONS.filter((option) =>
      (RIDER_PRIMARY_RATING_KEYS as readonly RiderRatingKey[]).includes(
        option.key,
      ),
    );
  }

  if (scope === "secondary") {
    return DAILY_REWARD_RATING_OPTIONS.filter((option) =>
      (RIDER_SECONDARY_RATING_KEYS as readonly RiderRatingKey[]).includes(
        option.key,
      ),
    );
  }

  return DAILY_REWARD_RATING_OPTIONS;
}

export function getDailyRewardRatingMaximum(
  offer: Pick<DailyRewardOffer, "effectKind" | "payload">,
) {
  if (offer.effectKind !== "rating_boost") return null;
  return getItemRatingBoostMaximum(getDailyRewardRatingAmount(offer), getExplicitDailyRewardRatingMaximum(offer));
}

function getDailyRewardRatingAmount(offer: Pick<DailyRewardOffer, "payload">) {
  const amount = Number(offer.payload.amount);
  return Number.isFinite(amount) ? Math.max(1, Math.min(2, Math.floor(amount))) : 1;
}

function getExplicitDailyRewardRatingMaximum(
  offer: Pick<DailyRewardOffer, "effectKind" | "payload">,
) {
  if (offer.payload.maximumRating == null || offer.payload.maximumRating === "") return null;
  const maximum = Number(offer.payload.maximumRating);
  if (!Number.isFinite(maximum)) return null;
  return Math.max(1, Math.min(100, Math.floor(maximum)));
}

export function getDailyRewardRatingBoostQuantityLimit(
  offer: Pick<DailyRewardOffer, "effectKind" | "payload">,
  rider: DailyRewardRider,
  ratingKey: ItemTargetRatingKey,
) {
  if (offer.effectKind !== "rating_boost") return 0;
  return getItemRatingBoostQuantityLimit(
    rider.ratings[ratingKey],
    getDailyRewardRatingAmount(offer),
    getExplicitDailyRewardRatingMaximum(offer),
  );
}

export function canReceiveDailyRewardRatingBoost({
  offer,
  rider,
  ratingKey,
  quantity = 1,
}: {
  offer: Pick<DailyRewardOffer, "effectKind" | "payload">;
  rider: DailyRewardRider;
  ratingKey: ItemTargetRatingKey;
  quantity?: number;
}) {
  if (offer.effectKind !== "rating_boost") return true;
  return Math.max(1, Math.floor(quantity)) <= getDailyRewardRatingBoostQuantityLimit(offer, rider, ratingKey);
}

export function hasDailyRewardRatingTarget(
  offer: DailyRewardOffer,
  riders: readonly DailyRewardRider[],
) {
  return getRatingOptionsForOffer(offer).some((option) =>
    riders.some((rider) =>
      canReceiveDailyRewardRatingBoost({
        offer,
        rider,
        ratingKey: option.databaseKey,
      }),
    ),
  );
}

export function requiresRiderTarget(kind: DailyRewardEffectKind) {
  return [
    "form_boost",
    "morale_boost",
    "personality_reroll",
    "rider_experience",
    "rating_boost",
    "special_ability",
    "naturalization",
    "injury_care",
  ].includes(kind);
}

export function isStackableDailyReward(kind: DailyRewardEffectKind) {
  return [
    "form_boost",
    "morale_boost",
    "rider_experience",
    "rating_boost",
    "scouting_boost",
    "construction_time_reduction",
    "equipment_rnd_time_reduction",
    "staff_level_boost",
    "injury_care",
  ].includes(kind);
}

export function isStackableDailyRewardOffer(offer: Pick<DailyRewardOffer, "effectKind" | "payload">) {
  // Rating caps constrain the quantity for the selected rider and stat.
  return isStackableDailyReward(offer.effectKind);
}

export function groupDailyRewardInventoryItems(
  items: readonly DailyRewardInventoryItem[],
): DailyRewardInventoryItem[] {
  const grouped = new Map<string, DailyRewardInventoryItem>();

  for (const item of items) {
    const definition = findConsumableEquivalence({
      source: "daily_reward", key: item.key, kind: item.effectKind, payload: item.payload,
    });
    const normalized = definition ? {
      ...item, key: definition.key, name: definition.name,
      description: definition.description, effectSummary: definition.effectSummary,
      iconKey: definition.iconKey, importance: definition.importance ?? item.importance,
    } : item;
    const groupKey = definition ? `ordinary:${definition.key}` : `reward:${item.key}`;
    const existing = grouped.get(groupKey);
    if (!existing) {
      grouped.set(groupKey, {
        ...normalized,
        quantity: Math.max(1, item.quantity),
      });
      continue;
    }

    const itemExpiresFirst =
      item.expiresAfterGameYear < existing.expiresAfterGameYear ||
      (item.expiresAfterGameYear === existing.expiresAfterGameYear &&
        item.acquiredAt.localeCompare(existing.acquiredAt) < 0);
    const christmasQuantity = (existing.christmasQuantity ?? 0) + (item.christmasQuantity ?? 0);

    grouped.set(groupKey, {
      ...existing,
      ...(christmasQuantity ? { christmasQuantity } : {}),
      id: itemExpiresFirst ? item.id : existing.id,
      acquiredAt: itemExpiresFirst ? item.acquiredAt : existing.acquiredAt,
      expiresAfterGameYear: Math.min(
        existing.expiresAfterGameYear,
        item.expiresAfterGameYear,
      ),
      quantity: existing.quantity + Math.max(1, item.quantity),
    });
  }

  return [...grouped.values()].sort(
    (left, right) =>
      right.importance - left.importance ||
      left.name.localeCompare(right.name, "fr"),
  );
}

export function toDatabaseRatingKey(key: RiderRatingKey): ItemTargetRatingKey {
  return key === "timeTrial" ? "time_trial" : key;
}

function readString(value: unknown) {
  return typeof value === "string" ? value : "";
}
