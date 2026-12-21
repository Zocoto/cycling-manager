import {
  getRiderWeightStatusLabel,
  type RiderWeightStatus,
} from "@/lib/game/rider-weight-status";
import { getSpecialAbilityDefinition } from "@/lib/game/special-abilities";

export function NutritionRiderWeightSummary({
  heightCm,
  weightKg,
  seasonWeightDeltaKg,
  weightStatus,
}: {
  heightCm: number | null;
  weightKg: number | null;
  seasonWeightDeltaKg: number;
  weightStatus: RiderWeightStatus | null;
}) {
  const hasHeight = heightCm !== null && Number.isFinite(heightCm);
  const hasWeight = weightKg !== null && Number.isFinite(weightKg);
  if (!hasHeight && !hasWeight) return null;

  // The service already includes all seasonal sources, including consumed tea.
  const balance = Math.round(seasonWeightDeltaKg * 10) / 10;
  const targetWeightKg = weightStatus?.isUnderweight
    ? weightStatus.minimumWeightKg
    : weightStatus?.isOverweight ? weightStatus.maximumWeightKg : null;
  const hasTarget = hasWeight && targetWeightKg !== null && Number.isFinite(targetWeightKg);
  const differenceKg = hasTarget ? Math.round(Math.abs(weightKg - targetWeightKg) * 10) / 10 : 0;
  const activeWeightTalent = getSpecialAbilityDefinition(weightStatus?.activeWeightTalent);

  return (
    <div className="mt-1 min-w-0" data-nutrition-weight-summary>
      <p className="flex flex-wrap items-baseline gap-x-2 text-xs font-bold text-[#60756E]">
        {hasHeight ? <span>Taille {heightCm.toLocaleString("fr-FR")} cm</span> : null}
        {hasWeight ? (
          <span
            className={weightStatus?.isOverweight || weightStatus?.isUnderweight ? "font-black text-[#C5483D]" : undefined}
            title={weightStatus ? getRiderWeightStatusLabel(weightStatus) : undefined}
          >
            Poids {formatWeight(weightKg)} kg
            {weightStatus?.isOverweight ? " · Surpoids" : weightStatus?.isUnderweight ? " · Sous-poids" : ""}
            {activeWeightTalent ? <> · <span>{activeWeightTalent.name}</span></> : null}
          </span>
        ) : null}
      </p>
      {hasHeight && hasWeight && weightStatus ? (
        <p className="mt-1 flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[11px] font-bold leading-4 text-[#48665F]" data-nutrition-weight-range>
          <span className="min-w-0 break-words">{weightStatus.profileLabel}</span>
          <strong className="whitespace-nowrap rounded bg-[#EEF6F2] px-1.5 font-black tabular-nums text-[#1E604D]">
            <span>Cible</span>{" "}
            {weightStatus.minimumWeightKg === null ? "≤ " : `${formatWeight(weightStatus.minimumWeightKg)}–`}
            {formatWeight(weightStatus.maximumWeightKg)} kg
          </strong>
          {hasTarget ? (
            <span
              className="whitespace-nowrap font-black text-[#B34036]"
              title={weightStatus.isUnderweight ? "Poids minimal pour sortir du sous-poids" : "Poids maximal pour sortir du surpoids"}
              data-nutrition-weight-target
            >
              {formatWeight(differenceKg)} kg <span>{weightStatus.isUnderweight ? "à prendre" : "à perdre"}</span>
            </span>
          ) : null}
        </p>
      ) : null}
      {hasWeight && Number.isFinite(balance) ? (
        <p className="mt-1 flex flex-wrap items-baseline gap-x-1 text-[10px] leading-4 text-[#718078]" data-nutrition-weight-balance>
          <span>Balance sur la saison :</span>
          <strong className={`whitespace-nowrap font-black ${balance > 0 ? "text-[#C5483D]" : balance < 0 ? "text-[#2F6FB5]" : "text-[#809189]"}`}>
            {balance > 0 ? "+" : balance < 0 ? "−" : "±"}{formatWeight(Math.abs(balance))} kg
          </strong>
        </p>
      ) : null}
    </div>
  );
}

function formatWeight(value: number) {
  return value.toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}
