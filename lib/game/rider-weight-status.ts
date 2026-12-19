import {
  getRiderBodyMassIndex,
  getRiderWeightThreshold,
  getRiderMinimumWeight,
  getRiderMinimumPowerWeight,
  getRiderWeightTalent,
  HEAVY_TALENT_FULL_BONUS_EXCESS_BMI,
  HEAVY_TALENT_MAX_EXCESS_BMI,
  inferRiderPhysiologyProfile,
  LIGHT_TALENT_PROTECTED_DEFICIT_BMI,
  RIDER_OVERWEIGHT_BONUS_FADE_BMI,
  RIDER_POWER_UNDERWEIGHT_BMI_ALLOWANCE,
  type RiderPhysiologyProfile,
  type RiderWeightTalent,
} from "./rider-physiology";
import type { RiderRatings } from "./rider-profile";

export type RiderOverweightPhase = "none" | "reduced_bonus" | "talent_fade" | "penalty";

export type RiderWeightStatus = {
  profile: RiderPhysiologyProfile;
  profileLabel: string;
  bodyMassIndex: number;
  maximumBodyMassIndex: number;
  maximumWeightKg: number;
  isOverweight: boolean;
  overweightPhase: RiderOverweightPhase;
  isUnderweight: boolean;
  minimumWeightKg: number | null;
  minimumBodyMassIndex: number | null;
  activeWeightTalent: RiderWeightTalent | null;
};

export type OverweightRiderSummary = {
  riderId: string;
  name: string;
  profileLabel: string;
  weightKg: number;
  maximumWeightKg: number;
  overweightPhase?: RiderOverweightPhase;
  isUnderweight?: boolean;
  minimumWeightKg?: number;
  lastWeightProgramDate?: string;
};

export function getRiderWeightStatus({
  heightCm, weightKg, ratings, abilityCodes,
}: {
  heightCm: number | null;
  weightKg: number | null;
  ratings: RiderRatings | null;
  abilityCodes?: readonly string[] | null;
}): RiderWeightStatus | null {
  if (heightCm === null || weightKg === null || !ratings ||
      !Number.isFinite(heightCm) || !Number.isFinite(weightKg) ||
      heightCm < 145 || heightCm > 210 || weightKg < 40 || weightKg > 120 ||
      Object.values(ratings).some((rating) => !Number.isFinite(rating))) return null;

  const profile = inferRiderPhysiologyProfile(ratings);
  const talent = getRiderWeightTalent(profile, { specialAbilities: abilityCodes });
  const nativeThreshold = getRiderWeightThreshold(profile, heightCm);
  const { maximumBodyMassIndex, maximumWeightKg, profileLabel } = talent === "force_du_gabarit"
    ? getRiderWeightThreshold(profile, heightCm, HEAVY_TALENT_FULL_BONUS_EXCESS_BMI)
    : nativeThreshold;
  const unroundedBmi = weightKg / (heightCm / 100) ** 2;
  const isOverweight = talent === "force_du_gabarit"
    ? unroundedBmi > maximumBodyMassIndex + 1e-9
    : weightKg > maximumWeightKg + 1e-9;
  const minimum = talent === "plume_du_peloton"
    ? getRiderMinimumWeight(profile, heightCm, RIDER_POWER_UNDERWEIGHT_BMI_ALLOWANCE + LIGHT_TALENT_PROTECTED_DEFICIT_BMI)
    : getRiderMinimumPowerWeight(profile, heightCm);
  const isUnderweight = minimum !== null && (talent === "plume_du_peloton"
    ? unroundedBmi < minimum.minimumBodyMassIndex - 1e-9
    : weightKg < minimum.minimumWeightKg - 1e-9);
  const penaltyExcessBmi = talent === "force_du_gabarit"
    ? HEAVY_TALENT_MAX_EXCESS_BMI
    : RIDER_OVERWEIGHT_BONUS_FADE_BMI;
  const overweightPhase: RiderOverweightPhase = !isOverweight ? "none" :
    unroundedBmi >= nativeThreshold.maximumBodyMassIndex + penaltyExcessBmi
      ? "penalty" : talent === "force_du_gabarit" ? "talent_fade" : "reduced_bonus";
  let activeWeightTalent: RiderWeightTalent | null = null;
  if (talent === "force_du_gabarit" && !isOverweight && unroundedBmi > nativeThreshold.maximumBodyMassIndex + 1e-9) {
    activeWeightTalent = talent;
  }
  if (talent === "plume_du_peloton" && minimum && !isUnderweight &&
      unroundedBmi < minimum.minimumBodyMassIndex + LIGHT_TALENT_PROTECTED_DEFICIT_BMI - 1e-9) {
    activeWeightTalent = talent;
  }
  return {
    profile,
    profileLabel,
    bodyMassIndex: getRiderBodyMassIndex({ heightCm, weightKg })!,
    maximumBodyMassIndex: Math.round(maximumBodyMassIndex * 100) / 100,
    maximumWeightKg,
    isOverweight,
    overweightPhase,
    isUnderweight,
    minimumWeightKg: minimum?.minimumWeightKg ?? null,
    minimumBodyMassIndex: minimum?.minimumBodyMassIndex ?? null,
    activeWeightTalent,
  };
}

export function getRiderWeightStatusLabel(status: RiderWeightStatus): string {
  const number = (value: number) => value.toLocaleString("fr-FR", { maximumFractionDigits: 2 });
  if (status.activeWeightTalent === "force_du_gabarit") return `Force du gabarit actif · profil ${status.profileLabel} · IMC ${number(status.bodyMassIndex)} · bonus sur pavés, plat/sprint et CLM`;
  if (status.activeWeightTalent === "plume_du_peloton") return `Plume du peloton active · profil ${status.profileLabel} · IMC ${number(status.bodyMassIndex)} · puissance préservée sur pavés, plat/sprint et CLM`;
  if (status.isUnderweight) return `Sous-poids pour le profil ${status.profileLabel} · IMC ${number(status.bodyMassIndex)} · poids minimal ${number(status.minimumWeightKg!)} kg · manque de puissance sur pavés, plat/sprint et CLM`;
  const impact = status.overweightPhase === "penalty" ? " · malus sur pavés, plat/sprint et CLM" :
    status.overweightPhase === "talent_fade" ? " · effet du talent réduit sur pavés, plat/sprint et CLM" :
    status.overweightPhase === "reduced_bonus" ? " · bonus réduit sur pavés, plat/sprint et CLM" : "";
  return `${status.isOverweight ? "Surpoids pour le profil" : "Profil"} ${status.profileLabel} · IMC ${number(status.bodyMassIndex)} · seuil de poids ${number(status.maximumWeightKg)} kg${impact}`;
}
