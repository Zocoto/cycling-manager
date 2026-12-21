"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import type { DailyRewardConstructionProject, DailyRewardStaffMember } from "@/lib/game/daily-rewards";

type ManagementTarget =
  | { kind: "construction"; projects: DailyRewardConstructionProject[]; days: number }
  | { kind: "staff"; members: DailyRewardStaffMember[] };

const fieldClass = "mt-1.5 min-h-11 w-full rounded-xl border border-[#315B3E]/18 bg-white px-3 text-sm font-bold text-[#183F37] outline-none focus:border-[#278B70] focus:ring-2 focus:ring-[#42B99A]/20 disabled:opacity-60";

export function ManagementRewardFields({ target, stock }: { target: ManagementTarget; stock: number }) {
  const { pending } = useFormStatus();
  const construction = target.kind === "construction";
  const options = construction
    ? target.projects.map(({ id, name, targetLevel, remainingDays }) => ({
        id,
        label: `${name} · niveau ${targetLevel} · ${remainingDays} ${remainingDays === 1 ? "jour restant" : "jours restants"}`,
        current: remainingDays,
        limit: Number.isInteger(target.days) && target.days > 0
          ? Math.ceil((remainingDays - 1) / target.days) : 0,
      }))
    : target.members.map(({ contractId, name, roleLabel, level }) => ({
        id: contractId,
        label: `${name} · ${roleLabel} · ${level}★${level === 4 ? " → 5★" : ""}`,
        current: level,
        limit: 5 - level,
      }));
  const eligible = options.filter((option) => option.limit > 0);
  const [chosenId, setChosenId] = useState(eligible.length === 1 ? eligible[0].id : "");
  const [amount, setAmount] = useState("1");
  const selected = eligible.find(({ id }) => id === chosenId);
  const maximum = Math.min(stock, selected?.limit ?? 0, 1000);
  const quantity = Number(amount);
  const valid = Number.isSafeInteger(quantity) && quantity > 0 && quantity <= maximum;
  const removed = construction && selected ? Math.min(selected.current - 1, quantity * target.days) : 0;
  const unavailable = !eligible.length || stock < 1;

  return (
    <>
      <label className="block text-xs font-black text-[#315B3E]">
        {construction ? "Chantier en cours" : "Membre du staff"}
        <select
          name={construction ? "constructionProjectId" : "staffContractId"}
          value={selected?.id ?? ""}
          required
          disabled={pending || unavailable}
          onChange={(event) => {
            setChosenId(event.target.value);
            setAmount("1");
          }}
          className={fieldClass}
        >
          <option value="">{construction ? "Choisir un chantier" : "Choisir un membre à faire progresser"}</option>
          {options.map(({ id, label, limit }) => (
            <option key={id} value={id} disabled={limit <= 0}>{label}</option>
          ))}
        </select>
      </label>
      {selected && maximum > 0 ? (
        <>
          <input type="hidden" name="expectedRemaining" value={selected.current} />
          <label className="block text-xs font-black text-[#315B3E]">
            Quantité à utiliser
            <input
              type="number"
              inputMode="numeric"
              name="quantity"
              min={1}
              max={maximum}
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              required
              disabled={pending}
              aria-invalid={!valid}
              className={fieldClass}
            />
            <span className="mt-1.5 block text-[11px] font-semibold text-[#60756E]">
              {`Stock disponible : ${stock} · Quantité maximale utile : ${maximum}`}
            </span>
          </label>
          <output aria-live="polite" className={`block rounded-xl px-3 py-2 text-xs font-bold leading-5 ${valid ? "bg-[#EAF5F3] text-[#176951]" : "bg-[#FFF0EE] text-[#9A453D]"}`}>
            {!valid ? "Quantité invalide." : construction
              ? `Jours retirés : ${removed} · Jours restants : ${selected.current - removed}`
              : `${selected.current}★ → ${selected.current + quantity}★`}
          </output>
        </>
      ) : null}
      <button
        type="submit"
        disabled={pending || !valid}
        aria-busy={pending}
        className="min-h-11 w-full rounded-xl bg-[#176951] px-4 py-3 text-xs font-black uppercase tracking-[0.12em] text-white transition hover:bg-[#0B302B] disabled:cursor-not-allowed disabled:bg-[#A9B9B2]"
      >
        {construction ? "Accélérer ce chantier" : quantity > 1 ? "Attribuer les étoiles" : "Attribuer l’étoile"}
      </button>
      {unavailable ? (
        <p className="text-xs font-bold text-[#9A453D]">
          Aucun choix compatible n’est disponible actuellement.
        </p>
      ) : null}
    </>
  );
}
