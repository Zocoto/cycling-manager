import type { RaceProfileType } from "./race-calendar";
import { getRiderSportingSpecialties, type RiderSpecialtyProfile } from "./rider-profile";
import type {
  RiderSimulationRatings,
} from "./race-simulation";

export type RiderPhysiology = {
  heightCm: number;
  weightKg: number;
  baselineWeightKg: number;
  physiologyVersion: number;
  // Locked before race-day/equipment adjustments so warning and simulation
  // keep the same natural profile throughout a race.
  naturalProfile?: RiderPhysiologyProfile;
  secondaryProfile?: RiderPhysiologyProfile;
};

export type RiderPhysiologyProfile =
  | "climber"
  | "puncheur"
  | "stage_racer"
  | "northern_classics"
  | "rouleur"
  | "breakaway"
  | "sprinter"
  | "all_rounder";

type TerrainPhysiologyContext = {
  terrain: "flat" | "climb" | "descent";
  surface: "asphalt" | "cobbles" | "gravel";
  distanceKm: number;
  averageGradientPct: number;
};

export const RIDER_PHYSIOLOGY_PROFILE_REFERENCE: Record<
  RiderPhysiologyProfile,
  { heightCm: number; weightKg: number }
> = {
  climber: { heightCm: 170, weightKg: 59 },
  puncheur: { heightCm: 175, weightKg: 66 },
  stage_racer: { heightCm: 176, weightKg: 65 },
  northern_classics: { heightCm: 182, weightKg: 76 },
  rouleur: { heightCm: 183, weightKg: 74 },
  breakaway: { heightCm: 176, weightKg: 66 },
  sprinter: { heightCm: 181, weightKg: 77 },
  all_rounder: { heightCm: 177, weightKg: 68 },
};

// Sporting/gameplay thresholds, not medical BMI classifications.
export const RIDER_PHYSIOLOGY_WEIGHT_LIMITS: Record<
  RiderPhysiologyProfile,
  { label: string; bmiAllowance: number }
> = {
  climber: { label: "Grimpeur", bmiAllowance: 0.5 },
  puncheur: { label: "Puncheur", bmiAllowance: 0.7 },
  stage_racer: { label: "Coureur de tour", bmiAllowance: 0.6 },
  northern_classics: { label: "Coureur de pavés", bmiAllowance: 1 },
  rouleur: { label: "Rouleur", bmiAllowance: 1 },
  breakaway: { label: "Baroudeur", bmiAllowance: 0.8 },
  sprinter: { label: "Sprinteur", bmiAllowance: 1 },
  all_rounder: { label: "Coureur équilibré", bmiAllowance: 0.8 },
};

export const RIDER_OVERWEIGHT_BONUS_FADE_BMI = 2;
export const RIDER_POWER_UNDERWEIGHT_BMI_ALLOWANCE = 1;
export const RIDER_POWER_PROFILES: RiderPhysiologyProfile[] = ["rouleur", "northern_classics", "sprinter"];
export const RIDER_WEIGHT_TALENT_CODES = ["force_du_gabarit", "plume_du_peloton"] as const;
export type RiderWeightTalent = (typeof RIDER_WEIGHT_TALENT_CODES)[number];

type RiderWeightTalentSource = {
  specialAbility?: string | null;
  specialAbilities?: readonly string[] | null;
};

export const HEAVY_TALENT_FULL_BONUS_EXCESS_BMI = 3;
export const HEAVY_TALENT_MAX_EXCESS_BMI = 4;
export const LIGHT_TALENT_PROTECTED_DEFICIT_BMI = 2;

export function getRiderWeightTalent(
  profile: RiderPhysiologyProfile,
  abilities?: RiderWeightTalentSource,
): RiderWeightTalent | null {
  if (!abilities?.specialAbility && !abilities?.specialAbilities?.length) return null;
  const compatibleTalent = RIDER_POWER_PROFILES.includes(profile)
    ? "force_du_gabarit"
    : profile === "climber" || profile === "puncheur"
      ? "plume_du_peloton"
      : null;
  return compatibleTalent && (
    abilities.specialAbility === compatibleTalent ||
    abilities.specialAbilities?.includes(compatibleTalent)
  ) ? compatibleTalent : null;
}

export const RIDER_OVERWEIGHT_RULES = {
  cobbles: { label: "Pavés", penaltyPerBmi: 0.6, maximumPenalty: 3 },
  flat: { label: "Plat / sprint", penaltyPerBmi: 0.8, maximumPenalty: 4 },
  time_trial: { label: "CLM", penaltyPerBmi: 1, maximumPenalty: 4 },
} as const;
type OverweightTerrain = keyof typeof RIDER_OVERWEIGHT_RULES;

function getReferenceBmi(profile: RiderPhysiologyProfile) {
  const reference = RIDER_PHYSIOLOGY_PROFILE_REFERENCE[profile];
  return reference.weightKg / (reference.heightCm / 100) ** 2;
}

function getMaximumBmi(profile: RiderPhysiologyProfile) {
  return getReferenceBmi(profile) + RIDER_PHYSIOLOGY_WEIGHT_LIMITS[profile].bmiAllowance;
}

export function getRiderWeightThreshold(
  profile: RiderPhysiologyProfile,
  heightCm: number,
  extraBmiAllowance = 0,
) {
  const warning = RIDER_PHYSIOLOGY_WEIGHT_LIMITS[profile];
  const maximumBodyMassIndex = getMaximumBmi(profile) + extraBmiAllowance;
  const maximumWeightKg = Math.floor(maximumBodyMassIndex * (heightCm / 100) ** 2 * 10) / 10;
  return { maximumBodyMassIndex, maximumWeightKg, profileLabel: warning.label };
}

export function getRiderMinimumPowerWeight(profile: RiderPhysiologyProfile, heightCm: number) {
  if (!RIDER_POWER_PROFILES.includes(profile)) return null;
  return getRiderMinimumWeight(profile, heightCm, RIDER_POWER_UNDERWEIGHT_BMI_ALLOWANCE);
}

export function getRiderMinimumWeight(
  profile: RiderPhysiologyProfile,
  heightCm: number,
  bmiAllowance: number,
) {
  const referenceBmi = getReferenceBmi(profile);
  const minimumBodyMassIndex = referenceBmi - bmiAllowance;
  return {
    minimumBodyMassIndex,
    minimumWeightKg: Math.ceil(minimumBodyMassIndex * (heightCm / 100) ** 2 * 10 - 1e-9) / 10,
    typicalWeightKg: Math.round(referenceBmi * (heightCm / 100) ** 2 * 10) / 10,
  };
}

const PHYSIOLOGY_BY_SPECIALTY: Record<RiderSpecialtyProfile, RiderPhysiologyProfile> = {
  "Grimpeur": "climber",
  "Puncheur": "puncheur",
  "Coureur de tour": "stage_racer",
  "Coureur de pavés": "northern_classics",
  "Rouleur": "rouleur",
  "Sprinteur": "sprinter",
  "Baroudeur": "breakaway",
};

export function getRiderPhysiologyProfiles(ratings: RiderSimulationRatings) {
  const { primary, secondary, label } = getRiderSportingSpecialties(ratings);
  return {
    naturalProfile: primary ? PHYSIOLOGY_BY_SPECIALTY[primary] : "all_rounder" as const,
    secondaryProfile: secondary ? PHYSIOLOGY_BY_SPECIALTY[secondary] : undefined,
    profileLabel: label,
  };
}

export function inferRiderPhysiologyProfile(ratings: RiderSimulationRatings): RiderPhysiologyProfile {
  return getRiderPhysiologyProfiles(ratings).naturalProfile;
}

type LockedPhysiology = RiderPhysiology & { naturalProfile: RiderPhysiologyProfile };

export function lockRiderPhysiology(
  physiology: RiderPhysiology,
  ratings: RiderSimulationRatings,
): LockedPhysiology {
  // An existing snapshot (including older single-profile races) takes precedence.
  if (physiology.naturalProfile) return physiology as LockedPhysiology;
  const { naturalProfile, secondaryProfile } = getRiderPhysiologyProfiles(ratings);
  return { ...physiology, naturalProfile, secondaryProfile };
}

// Use the full range covered by both specialties, independent of their order.
// The race engine consumes the raw BMI boundaries, the UI their playable tenths.
export function getRiderWeightBand(
  primary: RiderPhysiologyProfile,
  secondary: RiderPhysiologyProfile | undefined,
  abilities?: RiderWeightTalentSource,
) {
  const maximumBmi = secondary
    ? Math.max(getMaximumBmi(primary), getMaximumBmi(secondary))
    : getMaximumBmi(primary);
  const firstTalent = getRiderWeightTalent(primary, abilities);
  const secondTalent = secondary && getRiderWeightTalent(secondary, abilities);
  const talent = firstTalent === "force_du_gabarit" || secondTalent === "force_du_gabarit"
    ? "force_du_gabarit" : firstTalent ?? secondTalent ?? null;
  let minimumBmi: number | null = null;
  if (talent === "plume_du_peloton") {
    // Plume protects the first two points below the compatible light profile.
    const lightProfile = primary === "climber" || secondary === "climber" ? "climber" : "puncheur";
    minimumBmi = getReferenceBmi(lightProfile) - RIDER_POWER_UNDERWEIGHT_BMI_ALLOWANCE;
  } else if (RIDER_POWER_PROFILES.includes(primary) && (!secondary || RIDER_POWER_PROFILES.includes(secondary))) {
    const lowerReference = secondary
      ? Math.min(getReferenceBmi(primary), getReferenceBmi(secondary))
      : getReferenceBmi(primary);
    minimumBmi = lowerReference - RIDER_POWER_UNDERWEIGHT_BMI_ALLOWANCE;
  }
  return { maximumBmi, minimumBmi, talent };
}

/**
 * Returns the rating-equivalent effect of a rider's physique. Legacy riders
 * start neutral (version 0), but later weight changes still matter. New
 * riders also receive their small intrinsic morphology effect. Excess BMI
 * fades positive power/stability bonuses and eventually penalizes all riders.
 */
export function getRiderPhysiologyProfileModifier({
  physiology,
  ratings,
  profileType,
  abilities,
}: {
  physiology?: RiderPhysiology | null;
  ratings: RiderSimulationRatings;
  profileType: RaceProfileType;
  abilities?: RiderWeightTalentSource;
}) {
  if (!isUsablePhysiology(physiology)) return 0;
  const locked = lockRiderPhysiology(physiology, ratings);
  const reference = getReference(locked);
  const massDelta = physiology.weightKg - reference.weightKg;
  const heightDelta = physiology.heightCm - reference.heightCm;

  if (profileType === "mountain") {
    return clamp(-massDelta * 0.62 - heightDelta * 0.025, -4.5, 4.5);
  }
  if (profileType === "hilly") {
    return clamp(-massDelta * 0.36 - heightDelta * 0.012, -3, 3);
  }
  if (profileType === "cobbles") {
    return getPowerTerrainModifier(locked, reference, abilities, "cobbles", 0.2, 0.035, 2.2);
  }
  if (profileType === "sprint" || profileType === "flat") {
    return getPowerTerrainModifier(locked, reference, abilities, "flat", 0.14, 0.025, 1.8);
  }
  if (profileType === "time_trial") {
    return getPowerTerrainModifier(locked, reference, abilities, "time_trial", 0.08, 0.035, 1.6);
  }
  return clamp(-massDelta * 0.12 + heightDelta * 0.008, -1.5, 1.5);
}

export function getRiderPhysiologyTerrainModifier({
  physiology,
  ratings,
  segment,
  abilities,
}: {
  physiology?: RiderPhysiology | null;
  ratings: RiderSimulationRatings;
  segment: TerrainPhysiologyContext;
  abilities?: RiderWeightTalentSource;
}) {
  if (!isUsablePhysiology(physiology)) return 0;
  const locked = lockRiderPhysiology(physiology, ratings);
  const reference = getReference(locked);
  const massDelta = physiology.weightKg - reference.weightKg;
  const heightDelta = physiology.heightCm - reference.heightCm;

  if (segment.surface === "cobbles" || segment.surface === "gravel") {
    const roughness = segment.surface === "cobbles" ? 1 : 0.68;
    // Retain the existing surface multiplier; both positive stability and
    // excess-weight penalties are weaker on gravel than on cobbles.
    return getPowerTerrainModifier(locked, reference, abilities, "cobbles", 0.2 * roughness, 0.035 * roughness, 2.2, roughness);
  }
  if (segment.terrain === "climb") {
    const difficulty = clamp(
      0.62 +
        Math.abs(segment.averageGradientPct) / 14 +
        Math.min(18, segment.distanceKm) / 45,
      0.7,
      1.45,
    );
    return clamp(
      (-massDelta * 0.56 - heightDelta * 0.022) * difficulty,
      -4.5,
      4.5,
    );
  }
  if (segment.terrain === "descent") {
    return clamp(massDelta * 0.1 + heightDelta * 0.012, -1.2, 1.2);
  }
  return getPowerTerrainModifier(locked, reference, abilities, "flat", 0.07, 0.015, 1);
}

function getPowerTerrainModifier(
  physiology: LockedPhysiology,
  reference: { heightCm: number; weightKg: number },
  abilities: RiderWeightTalentSource | undefined,
  terrain: OverweightTerrain,
  massCoefficient: number,
  heightCoefficient: number,
  currentCap: number,
  penaltyMultiplier = 1,
) {
  const { maximumBmi: maximumBodyMassIndex, minimumBmi, talent } = getRiderWeightBand(
    physiology.naturalProfile, physiology.secondaryProfile, abilities,
  );
  const heightSquared = (physiology.heightCm / 100) ** 2;
  const bmi = physiology.weightKg / heightSquared;
  const excessBmi = bmi - maximumBodyMassIndex;
  const deficitBmi = minimumBmi === null ? 0 : minimumBmi - bmi;
  const massDelta = physiology.weightKg - reference.weightKg;
  let effectiveMassDelta = massDelta;
  if (deficitBmi > 0 && massDelta < 0 && talent === "plume_du_peloton") {
    const protectedMassKg = Math.min(deficitBmi, LIGHT_TALENT_PROTECTED_DEFICIT_BMI) * heightSquared;
    // Cancel only the contribution of the protected weight loss. A lighter
    // rider cannot gain a positive power modifier from this talent.
    effectiveMassDelta = Math.min(0, massDelta + protectedMassKg);
  }
  const currentModifier = clamp(
    effectiveMassDelta * massCoefficient +
      (physiology.heightCm - reference.heightCm) * heightCoefficient,
    -currentCap, currentCap,
  );
  if (deficitBmi > 0 && talent !== "plume_du_peloton") {
    const rule = RIDER_OVERWEIGHT_RULES[terrain];
    return clamp(
      Math.min(0, currentModifier) + Math.max(0, currentModifier) * Math.max(0, 1 - deficitBmi) -
        Math.min(rule.maximumPenalty, deficitBmi * rule.penaltyPerBmi) * penaltyMultiplier,
      -Math.max(currentCap, rule.maximumPenalty * penaltyMultiplier), currentCap,
    );
  }
  if (excessBmi <= 0) return currentModifier;

  // Freeze the bonus at the exact threshold before fading it. Multiplying
  // the bonus at the current weight would still reward some further gains.
  const thresholdModifier = clamp(
    (maximumBodyMassIndex * heightSquared - reference.weightKg) * massCoefficient +
      (physiology.heightCm - reference.heightCm) * heightCoefficient,
    -currentCap, currentCap,
  );
  const retainedBonus = Math.max(0, thresholdModifier) *
    Math.max(0, 1 - excessBmi / RIDER_OVERWEIGHT_BONUS_FADE_BMI);
  const rule = RIDER_OVERWEIGHT_RULES[terrain];
  const excessPenalty = Math.min(
    rule.maximumPenalty,
    Math.max(0, excessBmi - RIDER_OVERWEIGHT_BONUS_FADE_BMI) * rule.penaltyPerBmi,
  ) * penaltyMultiplier;
  // Never turn an existing negative modifier into a bonus or erase it.
  // Keep the maximum a bound on this modifier, not an extra additive tax.
  const ordinaryModifier = clamp(
    Math.min(0, currentModifier, thresholdModifier) + retainedBonus - excessPenalty,
    -Math.max(currentCap, rule.maximumPenalty * penaltyMultiplier), currentCap,
  );
  if (excessBmi >= HEAVY_TALENT_MAX_EXCESS_BMI || talent !== "force_du_gabarit") {
    return ordinaryModifier;
  }
  const strength = Math.min(
    1,
    excessBmi,
    (HEAVY_TALENT_MAX_EXCESS_BMI - excessBmi) /
      (HEAVY_TALENT_MAX_EXCESS_BMI - HEAVY_TALENT_FULL_BONUS_EXCESS_BMI),
  );
  const talentTarget = Math.max(ordinaryModifier, Math.min(currentCap, penaltyMultiplier));
  return ordinaryModifier + (talentTarget - ordinaryModifier) * strength;
}

export function getRiderBodyMassIndex({
  heightCm,
  weightKg,
}: Pick<RiderPhysiology, "heightCm" | "weightKg">) {
  if (heightCm <= 0 || weightKg <= 0) return null;
  return Math.round((weightKg / (heightCm / 100) ** 2) * 10) / 10;
}

function getReference(physiology: LockedPhysiology) {
  if (physiology.physiologyVersion <= 0) {
    return {
      heightCm: physiology.heightCm,
      weightKg: physiology.baselineWeightKg,
    };
  }
  const primary = RIDER_PHYSIOLOGY_PROFILE_REFERENCE[physiology.naturalProfile];
  if (!physiology.secondaryProfile) return primary;
  const secondary = RIDER_PHYSIOLOGY_PROFILE_REFERENCE[physiology.secondaryProfile];
  return {
    heightCm: (primary.heightCm + secondary.heightCm) / 2,
    weightKg: (primary.weightKg + secondary.weightKg) / 2,
  };
}

function isUsablePhysiology(
  physiology?: RiderPhysiology | null,
): physiology is RiderPhysiology {
  return Boolean(
    physiology &&
      Number.isFinite(physiology.heightCm) &&
      Number.isFinite(physiology.weightKg) &&
      Number.isFinite(physiology.baselineWeightKg) &&
      physiology.heightCm >= 145 &&
      physiology.weightKg >= 40,
  );
}

function clamp(value: number, minimum: number, maximum: number) {
  const clamped = Math.min(maximum, Math.max(minimum, value));
  return Object.is(clamped, -0) ? 0 : clamped;
}
