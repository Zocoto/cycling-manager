import { describe, expect, it } from "vitest";

import {
  canReceiveDailyRewardRatingBoost,
  getDailyRewardImportance,
  getDailyRewardRatingMaximum,
  getNextDailyRewardCycleDay,
  getRatingOptionsForOffer,
  groupDailyRewardInventoryItems,
  hasDailyRewardRatingTarget,
  isStackableDailyReward,
  isStackableDailyRewardOffer,
  type DailyRewardInventoryItem,
  type DailyRewardOffer,
  type DailyRewardRider,
} from "@/lib/game/daily-rewards";

describe("daily rewards", () => {
  it("follows the validated 40-gift importance curve", () => {
    const curve = Array.from({ length: 40 }, (_, index) =>
      getDailyRewardImportance(index + 1),
    );

    expect(curve).toEqual([
      1, 1, 1, 2, 1, 1, 3, 2, 2, 2,
      3, 2, 2, 4, 3, 3, 3, 4, 3, 3,
      6, 4, 4, 4, 5, 4, 6, 7, 4, 5,
      6, 8, 4, 5, 6, 9, 4, 5, 6, 10,
    ]);
  });

  it("restarts at cycle day 1 after the level 10 gift", () => {
    expect(getNextDailyRewardCycleDay(39)).toBe(40);
    expect(getNextDailyRewardCycleDay(40)).toBe(1);
    expect(getDailyRewardImportance(41)).toBe(1);
    expect(getDailyRewardImportance(80)).toBe(10);
  });

  it("limits permanent stat gifts to the announced stat family", () => {
    const secondaryOffer = createRatingOffer("secondary");
    const primaryOffer = createRatingOffer("primary");

    expect(
      getRatingOptionsForOffer(secondaryOffer).map((option) => option.databaseKey),
    ).toEqual([
      "recovery",
      "endurance",
      "resistance",
      "breakaway",
      "downhill",
      "acceleration",
      "prologue",
    ]);
    expect(
      getRatingOptionsForOffer(primaryOffer).map((option) => option.databaseKey),
    ).toEqual([
      "mountain",
      "hills",
      "sprint",
      "flat",
      "cobbles",
      "time_trial",
    ]);
  });

  it("regroupe les cadeaux identiques et conserve l’exemplaire qui expire en premier", () => {
    const grouped = groupDailyRewardInventoryItems([
      createInventoryReward("recent", 3, "2026-08-10T08:00:00Z"),
      createInventoryReward("oldest", 2, "2026-08-01T08:00:00Z"),
    ]);

    expect(grouped).toHaveLength(1);
    expect(grouped[0]).toMatchObject({
      id: "oldest",
      key: "energy-ration",
      quantity: 5,
      expiresAfterGameYear: 2,
    });
  });

  it("identifie les boussoles de Noël dans le stock partagé de scouting", () => {
    const scout = {
      ...createInventoryReward("normal", 1, "2026-12-01T08:00:00Z"),
      key: "scouting-week-20",
      effectKind: "scouting_boost",
      payload: { percentage: 20, durationDays: 7 },
    } satisfies DailyRewardInventoryItem;
    const christmasCompass = {
      ...scout,
      id: "compass",
      christmasQuantity: 1,
      expiresAfterGameYear: 2147483647,
    };

    const grouped = groupDailyRewardInventoryItems([christmasCompass, scout]);

    expect(grouped).toHaveLength(1);
    expect(grouped[0]).toMatchObject({ id: scout.id, quantity: 2, christmasQuantity: 1 });
    expect(groupDailyRewardInventoryItems(grouped)).toEqual(grouped);
  });

  it("réserve le cumul aux cadeaux dont l’effet peut réellement s’additionner", () => {
    expect(isStackableDailyReward("form_boost")).toBe(true);
    expect(isStackableDailyReward("rider_experience")).toBe(true);
    expect(isStackableDailyReward("rating_boost")).toBe(true);
    expect(isStackableDailyReward("scouting_boost")).toBe(true);
    expect(isStackableDailyReward("construction_time_reduction")).toBe(true);
    expect(isStackableDailyReward("equipment_rnd_time_reduction")).toBe(true);
    expect(isStackableDailyReward("staff_level_boost")).toBe(true);
    expect(isStackableDailyReward("injury_care")).toBe(true);
    expect(isStackableDailyReward("training_multiplier")).toBe(false);
    expect(isStackableDailyReward("personality_reroll")).toBe(false);
    expect(isStackableDailyReward("scouting_visibility")).toBe(false);
    expect(isStackableDailyReward("special_ability")).toBe(false);
    expect(isStackableDailyReward("naturalization")).toBe(false);
  });

  it.each([["primary", "mountain"], ["secondary", "acceleration"]] as const)(
    "applique le plafond de 90 et préserve le cumul pour une note %s",
    (scope, ratingKey) => {
      const offer = createRatingOffer(scope);
      const allCapped = Object.fromEntries(getRatingOptionsForOffer(offer).map(({ databaseKey }) => [databaseKey, 90]));
      const riderAt89 = createTargetRider({ ...allCapped, [ratingKey]: 89 });
      const riderAt90 = createTargetRider(allCapped);
      expect(getDailyRewardRatingMaximum(offer)).toBe(90);
      expect(isStackableDailyRewardOffer(offer)).toBe(true);
      expect(hasDailyRewardRatingTarget(offer, [riderAt89])).toBe(true);
      expect(hasDailyRewardRatingTarget(offer, [riderAt90])).toBe(false);
      expect(canReceiveDailyRewardRatingBoost({ offer, rider: riderAt89, ratingKey })).toBe(true);
      expect(canReceiveDailyRewardRatingBoost({ offer, rider: riderAt89, ratingKey, quantity: 2 })).toBe(false);
      expect(canReceiveDailyRewardRatingBoost({ offer, rider: createTargetRider({ [ratingKey]: 88 }), ratingKey, quantity: 2 })).toBe(true);
      expect(canReceiveDailyRewardRatingBoost({ offer, rider: createTargetRider({ [ratingKey]: 95 }), ratingKey })).toBe(false);
    },
  );

  it("plafonne la Cellule haute performance à 80 sans tronquer son bonus", () => {
    const offer = {
      ...createRatingOffer("primary"),
      key: "high-performance-cell",
      payload: { amount: 2, statScope: "primary", maximumRating: 80 },
    };
    const rider = createTargetRider({ mountain: 78, hills: 79 });

    expect(getDailyRewardRatingMaximum(offer)).toBe(80);
    expect(isStackableDailyRewardOffer(offer)).toBe(true);
    expect(
      canReceiveDailyRewardRatingBoost({
        offer,
        rider,
        ratingKey: "mountain",
      }),
    ).toBe(true);
    expect(
      canReceiveDailyRewardRatingBoost({
        offer,
        rider,
        ratingKey: "hills",
      }),
    ).toBe(false);
    expect(
      canReceiveDailyRewardRatingBoost({
        offer,
        rider: createTargetRider({ mountain: 76 }),
        ratingKey: "mountain",
        quantity: 2,
      }),
    ).toBe(true);
    expect(
      canReceiveDailyRewardRatingBoost({
        offer,
        rider,
        ratingKey: "mountain",
        quantity: 2,
      }),
    ).toBe(false);
  });

  it("exige le bonus complet de +2 même sans plafond indiqué pour le cadeau", () => {
    const offer = { ...createRatingOffer("secondary"), payload: { amount: 2, statScope: "secondary" } };
    const canApply = (rating: number, quantity = 1) => canReceiveDailyRewardRatingBoost({
      offer,
      rider: createTargetRider({ acceleration: rating }),
      ratingKey: "acceleration",
      quantity,
    });

    expect(getDailyRewardRatingMaximum(offer)).toBe(80);
    expect(isStackableDailyRewardOffer(offer)).toBe(true);
    expect(canApply(78)).toBe(true);
    expect(canApply(79)).toBe(false);
    expect(canApply(80)).toBe(false);
    expect(canApply(95)).toBe(false);
    expect(canApply(76, 2)).toBe(true);
    expect(canApply(77, 2)).toBe(false);
  });
});

function createTargetRider(
  ratings: Partial<DailyRewardRider["ratings"]>,
) {
  const defaults = Object.fromEntries(
    [
      "mountain", "hills", "flat", "time_trial", "cobbles", "sprint",
      "acceleration", "downhill", "endurance", "resistance", "recovery",
      "breakaway", "prologue",
    ].map((key) => [key, 60]),
  );
  return {
    id: "rider-1",
    firstName: "Test",
    lastName: "Rider",
    name: "Test Rider",
    countryName: "France",
    form: 75,
    experienceDays: 0,
    potentialSteps: 4,
    ratings: { ...defaults, ...ratings },
    abilityCodes: [],
  } as DailyRewardRider;
}

function createInventoryReward(
  id: string,
  quantity: number,
  acquiredAt: string,
): DailyRewardInventoryItem {
  return {
    id,
    key: "energy-ration",
    name: "Ration énergétique",
    description: "",
    effectSummary: "+5 en forme",
    importance: 1,
    effectKind: "form_boost",
    iconKey: "nutrition",
    payload: { amount: 5 },
    quantity,
    acquiredAt,
    expiresAfterGameYear: 2,
  };
}

function createRatingOffer(statScope: "primary" | "secondary"): DailyRewardOffer {
  return {
    key: `test-${statScope}`,
    name: "Test",
    description: "",
    effectSummary: "",
    importance: 5,
    effectKind: "rating_boost",
    iconKey: "rating",
    payload: { statScope },
  };
}
