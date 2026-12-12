"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { loadContractReleaseTargetsAction, redeemContractReleaseAction } from "@/app/jeu/inventaire/contract-release-actions";
import type { ContractReleaseResult, ContractReleaseTargets, ContractReleaseTargetType } from "@/lib/game/contract-release";

export function ContractReleaseForm({ availableQuantity }: { availableQuantity: number }) {
  const router = useRouter();
  const [targets, setTargets] = useState<ContractReleaseTargets | null>(null);
  const [targetType, setTargetType] = useState<ContractReleaseTargetType>("staff");
  const [targetId, setTargetId] = useState("");
  const [requestId, setRequestId] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [result, setResult] = useState<ContractReleaseResult | null>(null);
  const [pending, startTransition] = useTransition();
  const uncertain = result?.status === "error" && result.uncertain === true;
  const completed = result?.status === "success";
  const people = targets ? targetType === "staff" ? targets.staffMembers : targets.riders : [];
  const person = people.find((entry) => entry.id === targetId);
  const canUse = availableQuantity > 0 && person?.eligible && confirmed && !pending && !completed;

  function loadTargets() {
    setLoadError("");
    startTransition(async () => {
      try {
        const response = await loadContractReleaseTargetsAction();
        if (response.status === "error") setLoadError(response.message);
        else setTargets(response.targets);
      } catch {
        setLoadError("Impossible de charger les personnes. Réessayez.");
      }
    });
  }

  function choosePerson(id: string) {
    setTargetId(id);
    setRequestId(id ? crypto.randomUUID() : "");
    setConfirmed(false);
    setResult(null);
  }

  function submit(form: FormData) {
    startTransition(async () => {
      try {
        const response = await redeemContractReleaseAction(form);
        setResult(response);
        if (response.status === "success") router.refresh();
      } catch {
        setResult({ status: "error", uncertain: true, message: "Le licenciement n’a pas pu être confirmé. Réessayez sans modifier votre sélection." });
      }
    });
  }

  return (
    <div className="mt-5 space-y-3 border-t border-[#315B3E]/10 pt-4">
      <p className="text-xs font-semibold leading-5 text-[#60756E]">
        Sélectionnez une seule personne. Un Bon de sortie sera consommé. Aucun frais de licenciement ne sera prélevé.
      </p>
      {!targets ? <>
        <button type="button" onClick={loadTargets} disabled={pending || availableQuantity < 1}
          className="min-h-11 w-full rounded-xl bg-[#176951] px-4 py-3 text-xs font-black text-white disabled:opacity-50">
          {pending ? "Chargement des personnes…" : loadError ? "Réessayer" : "Choisir une personne"}
        </button>
        {loadError ? <p role="alert" className="text-xs font-bold text-[#9A453D]">{loadError}</p> : null}
      </> : <form action={submit} className="space-y-3">
        <input type="hidden" name="quantity" value="1" />
        <input type="hidden" name="targetType" value={targetType} />
        <input type="hidden" name="requestId" value={requestId} />
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Type de personne à licencier">
          {(["staff", "rider"] as const).map((type) => <button key={type} type="button" aria-pressed={targetType === type}
            disabled={pending || uncertain || completed}
            onClick={() => { setTargetType(type); choosePerson(""); }}
            className={`min-h-11 rounded-xl border px-3 py-2 text-xs font-black disabled:opacity-50 ${targetType === type ? "border-[#176951] bg-[#EAF5F3] text-[#176951]" : "border-[#315B3E]/20 text-[#60756E]"}`}>
            {type === "staff" ? "Staff" : "Coureur pro"}
          </button>)}
        </div>
        <label className="block text-xs font-black text-[#315B3E]">
          {targetType === "staff" ? "Membre du staff à licencier" : "Coureur à licencier"}
          <select name="targetId" required value={targetId} onChange={(event) => choosePerson(event.target.value)}
            disabled={pending || uncertain || completed}
            className="mt-1.5 min-h-11 w-full rounded-xl border border-[#315B3E]/20 bg-white px-3 text-sm font-bold text-[#183F37] disabled:opacity-60">
            <option value="">{targetType === "staff" ? "Choisir un membre du staff" : "Choisir un coureur"}</option>
            {people.map((entry) => <option key={entry.id} value={entry.id} disabled={!entry.eligible}>
              {entry.name}{entry.roleLabel ? ` · ${entry.roleLabel}` : ""}{entry.level ? ` · ${entry.level}★` : ""}{!entry.eligible && entry.reason ? ` · ${entry.reason}` : ""}
            </option>)}
          </select>
        </label>
        {person ? <div className="space-y-3 rounded-xl border border-[#C94F4F]/25 bg-[#FFF6F3] px-3 py-3 text-[#702E2E]">
          <p className="text-xs font-semibold leading-5">
            Le contrat et ses effets prendront fin immédiatement. Les missions, formations ou engagements concernés seront annulés selon les règles habituelles.
          </p>
          <label className="flex items-start gap-2 text-xs font-bold leading-5">
            <input type="checkbox" name="confirmation" value="release" required checked={confirmed}
              disabled={pending || uncertain || completed} onChange={(event) => setConfirmed(event.target.checked)} className="mt-1 accent-[#B54242]" />
            <span>{`Je confirme le licenciement définitif de ${person.name} et l’utilisation d’un Bon de sortie.`}</span>
          </label>
        </div> : null}
        {uncertain ? <>
          <input type="hidden" name="targetId" value={targetId} />
          <input type="hidden" name="confirmation" value="release" />
        </> : null}
        {!completed ? <button type="submit" disabled={!canUse}
          className="min-h-11 w-full rounded-xl border border-[#C94848]/35 bg-[#FFF1F1] px-4 py-3 text-xs font-black text-[#A12E2E] disabled:cursor-not-allowed disabled:opacity-50">
          {pending ? "Licenciement…" : uncertain ? "Réessayer" : "Licencier sans frais"}
        </button> : null}
        {people.length === 0 || !people.some((entry) => entry.eligible)
          ? <p className="text-xs font-bold text-[#9A453D]">Aucune personne compatible n’est disponible actuellement.</p> : null}
      </form>}
      {result ? <p role={result.status === "error" ? "alert" : "status"}
        className={`rounded-xl px-3 py-3 text-xs font-bold leading-5 ${result.status === "error" ? "bg-[#FFF0EE] text-[#9A453D]" : "bg-[#EAF5F3] text-[#176951]"}`}>{result.message}</p> : null}
      {completed && availableQuantity > 0 ? <button type="button" disabled={pending}
        onClick={() => { setTargets(null); choosePerson(""); loadTargets(); }}
        className="min-h-11 w-full rounded-xl bg-[#176951] px-4 py-3 text-xs font-black text-white disabled:opacity-50">
        Utiliser un autre Bon de sortie
      </button> : null}
    </div>
  );
}
