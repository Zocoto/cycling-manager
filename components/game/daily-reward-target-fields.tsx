"use client";

import { useState } from "react";

import {
  canReceiveDailyRewardRatingBoost,
  getDailyRewardRatingBoostQuantityLimit,
  getDailyRewardRatingMaximum,
  getRatingOptionsForOffer,
  isStackableDailyRewardOffer,
  requiresRiderTarget,
  type DailyRewardAbility,
  type DailyRewardInventoryItem,
  type DailyRewardRider,
} from "@/lib/game/daily-rewards";
import {
  canUseNaturalizationPassport,
  formatItemRatingBoostLimit,
  formatItemTargetValue,
  readItemTargetRatingKey,
  type ItemTargetValueContext,
} from "@/lib/game/item-target-values";
import { getSpecialAbilityDefinition } from "@/lib/game/special-abilities";
import { getMaxInjuryCareQuantity } from "@/lib/game/injury-care";

export function DailyRewardTargetFields({
  item,
  riders,
  abilities,
}: {
  item: DailyRewardInventoryItem;
  riders: DailyRewardRider[];
  abilities: DailyRewardAbility[];
}) {
  const isRatingBoost = item.effectKind === "rating_boost";
  const ratingOptions = isRatingBoost ? getRatingOptionsForOffer(item).map((option) => ({
    ...option,
    available: riders.some((rider) => canReceiveDailyRewardRatingBoost({
      offer: item,
      rider,
      ratingKey: option.databaseKey,
    })),
  })) : [];
  const hasEligibleRating = ratingOptions.some((option) => option.available);
  const [ratingChoice, setRatingChoice] = useState("");
  const [abilityCode, setAbilityCode] = useState("");
  const [riderId, setRiderId] = useState("");
  const ratingKey = ratingOptions.find((option) => option.databaseKey === ratingChoice && option.available)?.databaseKey;
  const needsRider = requiresRiderTarget(item.effectKind);
  const riderSelectionDisabled =
    (isRatingBoost && (!ratingKey || item.quantity < 1)) ||
    (item.effectKind === "special_ability" && !abilityCode);
  const context = getTargetContext(item, ratingKey ?? "", abilityCode);
  const ratingMaximum = getDailyRewardRatingMaximum(item);
  const hasQuantityField = isRatingBoost && isStackableDailyRewardOffer(item);
  const targetRiders = (item.effectKind === "naturalization"
    ? riders.filter(canUseNaturalizationPassport)
    : riders).map((rider) => ({
    rider,
    limit: ratingKey ? getDailyRewardRatingBoostQuantityLimit(item, rider, ratingKey) : null,
  }));
  const selectedTarget = targetRiders.find(({ rider, limit }) => rider.id === riderId && limit !== 0);
  const injury = item.effectKind === "injury_care" ? selectedTarget?.rider.injury : null;
  const quantityMaximum = Math.min(item.quantity, selectedTarget?.limit ?? item.quantity);
  const selectedAbility = abilities.find(
    (ability) => ability.code === abilityCode,
  );
  const selectedAbilityDefinition = getSpecialAbilityDefinition(abilityCode);

  return (
    <>
      {isRatingBoost ? (
        <>
          <SelectField
            name="ratingKey"
            label="Statistique"
            required
            value={ratingKey ?? ""}
            disabled={!hasEligibleRating || item.quantity < 1}
            onChange={(value) => {
              setRatingChoice(value);
              setRiderId("");
            }}
          >
            <option value="">Choisir une statistique</option>
            {ratingOptions.map((option) => (
              <option key={option.databaseKey} value={option.databaseKey} disabled={!option.available}>
                {option.shortLabel} · {option.label}
                {!option.available ? " · Bonus indisponible" : ""}
              </option>
            ))}
          </SelectField>
          {ratingMaximum !== null ? (
            <p className="rounded-xl border border-[#D6A600]/25 bg-[#FFF9DB] px-3 py-2 text-[11px] font-bold leading-5 text-[#715700]">
              {formatItemRatingBoostLimit(ratingMaximum)}
            </p>
          ) : null}
        </>
      ) : null}

      {item.effectKind === "special_ability" ? (
        <SelectField
          name="abilityCode"
          label="Capacité"
          required
          value={abilityCode}
          onChange={(value) => {
            setAbilityCode(value);
            setRiderId("");
          }}
        >
          <option value="">Choisir une capacité</option>
          {abilities.map((ability) => {
            const definition = getSpecialAbilityDefinition(ability.code);
            return (
              <option key={ability.code} value={ability.code}>
                {definition?.name ?? ability.name} ·{" "}
                {definition?.effect ?? ability.effectSummary}
              </option>
            );
          })}
        </SelectField>
      ) : null}

      {item.effectKind === "special_ability" && selectedAbility ? (
        <div
          aria-live="polite"
          className="rounded-xl border border-[#D6A600]/25 bg-[#FFF9DB] px-3 py-3 text-[#5F4B0D]"
        >
          <p className="text-[10px] font-black uppercase tracking-[0.16em]">
            Effet de {selectedAbilityDefinition?.name ?? selectedAbility.name}
          </p>
          <p className="mt-1 text-xs font-bold leading-5">
            {selectedAbilityDefinition?.effect ||
              selectedAbility.effectSummary ||
              "Effet détaillé indisponible."}
          </p>
        </div>
      ) : null}

      {needsRider ? (
        <SelectField
          name="riderId"
          label={
            item.effectKind === "injury_care"
              ? "Coureur blessé"
              : "Coureur"
          }
          required
          disabled={riderSelectionDisabled || targetRiders.length === 0}
          value={selectedTarget?.rider.id ?? ""}
          onChange={setRiderId}
        >
          <option value="">
            {targetRiders.length === 0
              ? item.effectKind === "injury_care"
                ? "Aucune blessure compatible"
                : item.effectKind === "naturalization"
                  ? "Aucun coureur éligible à la naturalisation"
                  : "Aucun coureur disponible"
              : riderSelectionDisabled
                ? isRatingBoost
                  ? "Choisir d’abord une statistique"
                  : "Choisir d’abord une capacité"
                : "Choisir un coureur"}
          </option>
          {targetRiders.map(({ rider, limit }) => (
            <option key={rider.id} value={rider.id} disabled={limit === 0}>
              {rider.name}
              {context ? ` · ${formatItemTargetValue(rider, context)}` : ""}
              {limit === 0 ? " · Bonus indisponible" : ""}
            </option>
          ))}
        </SelectField>
      ) : null}

      {injury ? (
        <InjuryCareQuantityFields
          key={injury.id}
          injury={injury}
          stock={item.quantity}
          recoveryHours={Number(item.payload.recoveryHours)}
        />
      ) : null}

      {hasQuantityField ? (
        <label className="block text-xs font-black text-[#315B3E]">
          Quantité à utiliser
          <input
            key={`${ratingKey}-${riderId}`}
            type="number"
            name="quantity"
            min={1}
            max={quantityMaximum}
            defaultValue={1}
            required
            disabled={!hasEligibleRating || item.quantity < 1}
            className="mt-1.5 min-h-11 w-full rounded-xl border border-[#315B3E]/18 bg-white px-3 text-sm font-bold text-[#183F37] outline-none focus:border-[#278B70] focus:ring-2 focus:ring-[#42B99A]/20 disabled:cursor-not-allowed disabled:bg-[#EEF1ED]"
          />
          <span className="mt-1.5 block text-[11px] font-semibold text-[#789087]">
            {item.quantity} disponible{item.quantity > 1 ? "s" : ""} · les
            effets seront cumulés
          </span>
          {quantityMaximum < item.quantity ? (
            <span className="mt-1 block text-[11px] font-semibold text-[#8A6516]" role="status">
              {`Maximum pour ce coureur · ${quantityMaximum}`}
            </span>
          ) : null}
        </label>
      ) : null}
    </>
  );
}

export function InjuryCareQuantityFields({
  injury, stock, recoveryHours,
}: {
  injury: NonNullable<DailyRewardRider["injury"]>;
  stock: number;
  recoveryHours: number;
}) {
  const [quantity, setQuantity] = useState("1");
  const maximum = getMaxInjuryCareQuantity({ quantity: stock, recoveryHours }, injury.remainingHours);
  if (!injury.canShorten || injury.diagnosisCode === "fatigue_exhaustion" || maximum < 1) return null;
  const requested = Number(quantity);
  const valid = Number.isSafeInteger(requested) && requested >= 1 && requested <= maximum;

  return (
    <>
      <input type="hidden" name="injuryId" value={injury.id} />
      <label className="block text-xs font-black text-[#315B3E]">
        Quantité à utiliser
        <input
          type="number"
          inputMode="numeric"
          name="quantity"
          min={1}
          max={maximum}
          value={quantity}
          onChange={(event) => setQuantity(event.target.value)}
          required
          className="mt-1.5 min-h-11 w-full rounded-xl border border-[#315B3E]/18 bg-white px-3 text-sm font-bold text-[#183F37] outline-none focus:border-[#278B70] focus:ring-2 focus:ring-[#42B99A]/20"
        />
        <span className="mt-1.5 block text-[11px] font-semibold text-[#60756E]">
          {`Stock disponible : ${stock} · Quantité maximale utile : ${maximum}`}
        </span>
      </label>
      {valid ? (
        <p role="status" className="text-xs font-semibold leading-5 text-[#176951]">
          {`Jusqu’à ${Math.min(injury.remainingHours, requested * recoveryHours)} h de convalescence en moins.`}
        </p>
      ) : null}
    </>
  );
}

function getTargetContext(
  item: DailyRewardInventoryItem,
  ratingKey: string,
  abilityCode: string
): ItemTargetValueContext | null {
  if (item.effectKind === "form_boost") return { kind: "form" };
  if (item.effectKind === "morale_boost") return { kind: "morale" };
  if (item.effectKind === "personality_reroll") return { kind: "personality" };
  if (item.effectKind === "rider_experience") {
    return { kind: "experience" };
  }
  if (item.effectKind === "naturalization") return { kind: "nationality" };
  if (item.effectKind === "injury_care") return { kind: "injury" };
  if (item.effectKind === "rating_boost") {
    return {
      kind: "rating",
      ratingKey: readItemTargetRatingKey(ratingKey),
    };
  }
  if (item.effectKind === "special_ability") {
    return { kind: "ability", abilityCode: abilityCode || null };
  }
  return null;
}

function SelectField({
  name,
  label,
  required,
  disabled = false,
  value,
  onChange,
  children,
}: {
  name: string;
  label: string;
  required?: boolean;
  disabled?: boolean;
  value: string;
  onChange: (value: string) => void;
  children: React.ReactNode;
}) {
  return (
    <label className="block text-xs font-black text-[#315B3E]">
      {label}
      <select
        name={name}
        required={required}
        disabled={disabled}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1.5 min-h-11 w-full rounded-xl border border-[#315B3E]/18 bg-white px-3 text-sm font-bold text-[#183F37] outline-none focus:border-[#278B70] focus:ring-2 focus:ring-[#42B99A]/20 disabled:cursor-not-allowed disabled:bg-[#EEF1ED] disabled:text-[#789087]"
      >
        {children}
      </select>
    </label>
  );
}
