import {
  getRiderBodyMassIndex,
  getRiderPhysiologyProfiles,
  getRiderWeightBand,
  HEAVY_TALENT_FULL_BONUS_EXCESS_BMI,
  HEAVY_TALENT_MAX_EXCESS_BMI,
  LIGHT_TALENT_PROTECTED_DEFICIT_BMI,
  RIDER_OVERWEIGHT_BONUS_FADE_BMI,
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

  const { naturalProfile: profile, secondaryProfile, profileLabel } = getRiderPhysiologyProfiles(ratings);
  const { maximumBmi, minimumBmi, talent } = getRiderWeightBand(
    profile, secondaryProfile, { specialAbilities: abilityCodes },
  );
  const heightSquared = (heightCm / 100) ** 2;
  const maximumBodyMassIndex = maximumBmi +
    (talent === "force_du_gabarit" ? HEAVY_TALENT_FULL_BONUS_EXCESS_BMI : 0);
  const maximumWeightKg = Math.floor(maximumBodyMassIndex * heightSquared * 10) / 10;
  const unroundedBmi = weightKg / heightSquared;
  const isOverweight = talent === "force_du_gabarit"
    ? unroundedBmi > maximumBodyMassIndex + 1e-9
    : weightKg > maximumWeightKg + 1e-9;
  const minimumBodyMassIndex = minimumBmi !== null ? minimumBmi -
    (talent === "plume_du_peloton" ? LIGHT_TALENT_PROTECTED_DEFICIT_BMI : 0) : null;
  const minimumWeightKg = minimumBodyMassIndex === null ? null :
    Math.ceil(minimumBodyMassIndex * heightSquared * 10 - 1e-9) / 10;
  const isUnderweight = minimumBodyMassIndex !== null && minimumWeightKg !== null &&
    (talent === "plume_du_peloton"
      ? unroundedBmi < minimumBodyMassIndex - 1e-9
      : weightKg < minimumWeightKg - 1e-9);
  const penaltyExcessBmi = talent === "force_du_gabarit"
    ? HEAVY_TALENT_MAX_EXCESS_BMI
    : RIDER_OVERWEIGHT_BONUS_FADE_BMI;
  const overweightPhase: RiderOverweightPhase = !isOverweight ? "none" :
    unroundedBmi >= maximumBmi + penaltyExcessBmi
      ? "penalty" : talent === "force_du_gabarit" ? "talent_fade" : "reduced_bonus";
  let activeWeightTalent: RiderWeightTalent | null = null;
  if (talent === "force_du_gabarit" && !isOverweight && unroundedBmi > maximumBmi + 1e-9) {
    activeWeightTalent = talent;
  }
  if (talent === "plume_du_peloton" && minimumBmi !== null && !isUnderweight &&
      unroundedBmi < minimumBmi - 1e-9) {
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
    minimumWeightKg,
    minimumBodyMassIndex,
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
