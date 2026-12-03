"use client";

import { useState } from "react";

import { useInventoryItemAction } from "@/app/jeu/inventaire/actions";
import { InventoryUseSubmitButton } from "@/components/game/inventory-use-submit-button";
import type { InventoryRiderOption } from "@/components/game/inventory-equipment-form";
import {
  isStackableInventoryCategory,
  type AssignableInventoryCategory,
} from "@/lib/game/inventory";
import {
  formatItemTargetValue,
  formatItemRatingBoostLimit,
  getItemRatingBoostMaximum,
  getItemRatingBoostQuantityLimit,
  readItemAbilityCode,
  readItemTargetRatingKey,
  type ItemTargetValueContext,
} from "@/lib/game/item-target-values";
import { getSpecialAbilityDefinition } from "@/lib/game/special-abilities";

type InventoryConsumableFormProps = {
  inventoryItemId: string;
  category: AssignableInventoryCategory;
  availableQuantity: number;
  effectPayload?: Record<string, unknown>;
  effectSummary?: string;
  riders: InventoryRiderOption[];
  returnPath?: string;
};

export function InventoryConsumableForm({
  inventoryItemId,
  category,
  availableQuantity,
  effectPayload = {},
  effectSummary = "",
  riders,
  returnPath,
}: InventoryConsumableFormProps) {
  const [riderId, setRiderId] = useState("");
  const selectId = `inventory-consumable-rider-${inventoryItemId}`;
  const quantityId = `inventory-consumable-quantity-${inventoryItemId}`;
  const targetContext = getInventoryTargetContext(category, effectPayload);
  const isRatingBoost = targetContext.kind === "rating";
  const ratingKey = isRatingBoost ? targetContext.ratingKey : null;
  const ratingAmount = Number(effectPayload.ratingBonus ?? 1);
  const targets = riders.map((rider) => ({
    rider,
    limit: isRatingBoost
      ? ratingKey ? getItemRatingBoostQuantityLimit(rider.ratings[ratingKey], ratingAmount) : 0
      : availableQuantity,
  }));
  const selectedTarget = targets.find((target) => target.rider.id === riderId && target.limit > 0);
  const quantityMaximum = Math.min(availableQuantity, selectedTarget?.limit ?? availableQuantity);
  const hasEligibleTarget = targets.some((target) => target.limit > 0);
  const canUse = availableQuantity > 0 && hasEligibleTarget;
  const stackable = isStackableInventoryCategory(category);
  const specialAbility =
    category === "special_ability"
      ? getSpecialAbilityDefinition(effectPayload.abilityCode)
      : null;

  return (
    <form
      action={useInventoryItemAction}
      className="mt-5 border-t border-[#315B3E]/10 pt-4"
    >
      <input type="hidden" name="inventoryItemId" value={inventoryItemId} />
      <input type="hidden" name="category" value={category} />
      <input type="hidden" name="returnPath" value={returnPath ?? `/jeu/inventaire?categorie=${category}`} />

      {category === "special_ability" ? (
        <div className="mb-4 rounded-xl border border-[#D6A600]/25 bg-[#FFF9DB] px-3 py-3 text-[#5F4B0D]">
          <p className="text-[10px] font-black uppercase tracking-[0.16em]">
            Capacité attribuée{specialAbility ? ` · ${specialAbility.name}` : ""}
          </p>
          <p className="mt-1 text-xs font-bold leading-5">
            {specialAbility?.effect ||
              effectSummary ||
              "Cette capacité restera acquise au coureur pendant toute sa carrière."}
          </p>
        </div>
      ) : null}

      <label
        htmlFor={selectId}
        className="text-[10px] font-black uppercase tracking-[0.16em] text-[#278B70]"
      >
        Coureur bénéficiaire
      </label>
      <select
        id={selectId}
        name="riderId"
        required
        disabled={!canUse}
        value={selectedTarget?.rider.id ?? ""}
        onChange={(event) => setRiderId(event.target.value)}
        className="mt-2 min-h-11 w-full rounded-xl border border-[#315B3E]/20 bg-[#F8FBF9] px-3 text-sm font-bold text-[#183F37] outline-none transition focus:border-[#176951] focus:ring-2 focus:ring-[#42B99A]/25 disabled:cursor-not-allowed disabled:bg-[#EEF1ED] disabled:text-[#78947D]"
      >
        <option value="">
          {riders.length > 0
            ? "Choisir un coureur"
            : "Aucun coureur dans l’effectif"}
        </option>
        {targets.map(({ rider, limit }) => (
          <option key={rider.id} value={rider.id} disabled={isRatingBoost && limit === 0}>
            {rider.name} {"\u00b7"} {formatItemTargetValue(rider, targetContext)}
            {isRatingBoost && limit === 0 ? " · Bonus indisponible" : ""}
          </option>
        ))}
      </select>

      {isRatingBoost ? (
        <p className="mt-2 text-xs font-bold leading-5 text-[#8A6516]">
          {formatItemRatingBoostLimit(getItemRatingBoostMaximum(ratingAmount))}
          {riders.length > 0 && !hasEligibleTarget ? <> {"Aucun coureur ne peut recevoir ce bonus."}</> : null}
        </p>
      ) : null}

      {stackable ? (
        <label
          htmlFor={quantityId}
          className="mt-3 block text-[10px] font-black uppercase tracking-[0.16em] text-[#278B70]"
        >
          Quantité à utiliser
          <input
            id={quantityId}
            type="number"
            name="quantity"
            min={1}
            max={quantityMaximum}
            defaultValue={1}
            required
            disabled={!canUse}
            className="mt-2 min-h-11 w-full rounded-xl border border-[#315B3E]/20 bg-[#F8FBF9] px-3 text-sm font-bold text-[#183F37] outline-none transition focus:border-[#176951] focus:ring-2 focus:ring-[#42B99A]/25 disabled:cursor-not-allowed disabled:bg-[#EEF1ED] disabled:text-[#78947D]"
          />
          <span className="mt-1.5 block text-[11px] normal-case tracking-normal text-[#789087]">
            {availableQuantity} disponible{availableQuantity > 1 ? "s" : ""} ·
            l’effet sera cumulé
          </span>
          {isRatingBoost && quantityMaximum < availableQuantity ? (
            <span className="mt-1 block text-[11px] normal-case tracking-normal text-[#8A6516]" role="status">
              {`Maximum pour ce coureur · ${quantityMaximum}`}
            </span>
          ) : null}
        </label>
      ) : (
        <input type="hidden" name="quantity" value="1" />
      )}

      <p className="mt-2 text-xs font-bold leading-5 text-[#8A6516]">
        Usage unique : chaque exemplaire attribué sera consommé et son effet
        restera acquis au coureur pendant toute sa carrière.
      </p>

      <div className="mt-3">
        <InventoryUseSubmitButton disabled={!canUse} />
      </div>
    </form>
  );
}

function getInventoryTargetContext(
  category: AssignableInventoryCategory,
  effectPayload: Record<string, unknown>
): ItemTargetValueContext {
  if (category === "special_ability") {
    return {
      kind: "ability",
      abilityCode: readItemAbilityCode(effectPayload.abilityCode),
    };
  }
  if (category === "rating_boost") {
    return {
      kind: "rating",
      ratingKey: readItemTargetRatingKey(effectPayload.ratingKey),
    };
  }
  return { kind: "potential" };
}
