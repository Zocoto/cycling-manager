"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { loadEquipmentRndRewardTargetsAction, redeemEquipmentRndTimeRewardAction } from "@/app/jeu/inventaire/equipment-rnd-reward-actions";
import {
  EQUIPMENT_RND_TIME_REWARDS, getEquipmentRndRewardPreview, formatEquipmentRndRewardTarget,
  type EquipmentRndTimeRewardKey, type EquipmentRndRewardTarget, type EquipmentRndRewardResult,
} from "@/lib/game/equipment-rnd-rewards";

export function EquipmentRndRewardForm({ rewardKey, availableQuantity }: { rewardKey: EquipmentRndTimeRewardKey; availableQuantity: number }) {
  const router = useRouter();
  const reward = EQUIPMENT_RND_TIME_REWARDS[rewardKey];
  const [projects, setProjects] = useState<EquipmentRndRewardTarget[] | null>(null);
  const [projectId, setProjectId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [requestId, setRequestId] = useState("");
  const [loadError, setLoadError] = useState("");
  const [result, setResult] = useState<EquipmentRndRewardResult | null>(null);
  const [stock, setStock] = useState({ propQuantity: availableQuantity, remaining: availableQuantity });
  const [pending, startTransition] = useTransition();
  const availableStock = stock.propQuantity === availableQuantity ? stock.remaining : availableQuantity;
  const uncertain = result?.status === "error" && result.uncertain === true;
  const completed = result?.status === "success";
  const project = projects?.find((entry) => entry.id === projectId);
  const selectedQuantity = /^[1-9]\d*$/.test(quantity) ? Number(quantity) : 0;
  const preview = getEquipmentRndRewardPreview(rewardKey, project?.remainingDays ?? 0, availableStock, selectedQuantity);
  const canUse = !pending && !completed && Boolean(requestId) && (uncertain || Boolean(project && preview.eligible));

  function loadTargets() {
    setLoadError("");
    startTransition(async () => {
      try {
        const response = await loadEquipmentRndRewardTargetsAction();
        if (response.status === "error") setLoadError(response.message);
        else setProjects(response.projects);
      } catch {
        setLoadError("Impossible de charger les recherches. Réessayez.");
      }
    });
  }

  function chooseProject(id: string) {
    setProjectId(id);
    setQuantity("1");
    setRequestId(id ? crypto.randomUUID() : "");
    setResult(null);
  }

  function submit(form: FormData) {
    startTransition(async () => {
      try {
        const response = await redeemEquipmentRndTimeRewardAction(form);
        setResult(response);
        if (response.status === "success") {
          setStock({ propQuantity: availableQuantity, remaining: Math.max(0, availableStock - response.quantityApplied) });
          router.refresh();
        }
      } catch {
        setResult({ status: "error", uncertain: true, message: "L’accélération n’a pas pu être confirmée. Réessayez sans modifier votre sélection." });
      }
    });
  }

  return <div className="mt-5 space-y-3 border-t border-[#315B3E]/10 pt-4">
    <p className="text-xs font-semibold leading-5 text-[#60756E]">
      {`Chaque exemplaire retire jusqu’à ${reward.days} jours d’essais à une recherche R&D. Il reste toujours au moins un jour avant son résultat.`}
    </p>
    {projects === null ? <>
      <button type="button" onClick={loadTargets} disabled={pending || availableStock < 1}
        className="min-h-11 w-full rounded-xl bg-[#176951] px-4 py-3 text-xs font-black text-white disabled:opacity-50">
        {pending ? "Chargement des recherches…" : loadError ? "Réessayer" : "Choisir une recherche"}
      </button>
    </> : <form action={submit} className="space-y-3">
      <input type="hidden" name="rewardKey" value={rewardKey} />
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="quantity" value={quantity} />
      <input type="hidden" name="requestId" value={requestId} />
      <label className="block text-xs font-black text-[#315B3E]">
        Recherche R&D en cours
        <select required value={projectId} onChange={(event) => chooseProject(event.target.value)} disabled={pending || uncertain || completed}
          className="mt-1.5 min-h-11 w-full rounded-xl border border-[#315B3E]/20 bg-white px-3 text-sm font-bold text-[#183F37] disabled:opacity-60">
          <option value="">Choisir une recherche</option>
          {projects.map((entry) => <option key={entry.id} value={entry.id} disabled={entry.remainingDays <= 1}>
            {formatEquipmentRndRewardTarget(entry)}
          </option>)}
        </select>
      </label>
      {project ? <>
        <label className="block text-xs font-black text-[#315B3E]">
          Quantité à utiliser
          <input type="number" min={1} max={preview.maximumQuantity} value={quantity} required disabled={pending || uncertain || completed}
            onChange={(event) => { setQuantity(event.target.value); setRequestId(crypto.randomUUID()); setResult(null); }}
            className="mt-1.5 min-h-11 w-full rounded-xl border border-[#315B3E]/20 bg-white px-3 text-sm font-bold text-[#183F37] disabled:opacity-60" />
          <span className="mt-1.5 block text-[11px] font-semibold text-[#789087]">{`Stock disponible : ${availableStock} · Quantité maximale utile : ${preview.maximumQuantity}`}</span>
        </label>
        {preview.eligible ? <p className="rounded-xl bg-[#EAF5F3] px-3 py-3 text-xs font-bold leading-5 text-[#176951]">
          {`Jours retirés : ${preview.daysRemoved} · Jours restants : ${preview.remainingDays}`}
        </p> : null}
      </> : null}
      {!completed ? <button type="submit" disabled={!canUse}
        className="min-h-11 w-full rounded-xl bg-[#176951] px-4 py-3 text-xs font-black text-white disabled:cursor-not-allowed disabled:opacity-50">
        {pending ? "Accélération…" : uncertain ? "Réessayer la même accélération" : "Accélérer cette recherche"}
      </button> : null}
      {!projects.some((entry) => entry.remainingDays > 1) ? <p className="text-xs font-bold text-[#9A453D]">
        Aucune recherche R&D ne peut être accélérée actuellement. Il faut plus d’un jour d’essais restant.
      </p> : null}
    </form>}
    {loadError ? <p role="alert" className="text-xs font-bold text-[#9A453D]">{loadError}</p> : null}
    {result ? <p role={result.status === "error" ? "alert" : "status"}
      className={`rounded-xl px-3 py-3 text-xs font-bold leading-5 ${result.status === "error" ? "bg-[#FFF0EE] text-[#9A453D]" : "bg-[#EAF5F3] text-[#176951]"}`}>{result.message}</p> : null}
    {result?.status === "success" ? <p className="text-xs font-bold text-[#176951]">
      {`Jours retirés : ${result.daysRemoved} · Jours restants : ${result.remainingDays}`}
    </p> : null}
    {completed && availableStock > 0 ? <button type="button" disabled={pending}
      onClick={() => { setProjects(null); chooseProject(""); loadTargets(); }}
      className="min-h-11 w-full rounded-xl bg-[#176951] px-4 py-3 text-xs font-black text-white disabled:opacity-50">
      Utiliser d’autres accélérateurs R&D
    </button> : null}
  </div>;
}
