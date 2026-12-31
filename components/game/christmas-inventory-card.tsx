"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "@/components/ui/app-link";
import { useSeasonalDate } from "@/components/layout/seasonal-theme-sync";
import { isChristmasEventOpen } from "@/lib/game/christmas-event";
import type { TeamInventoryItem } from "@/lib/game/inventory";

type Person = { id: string; name: string };
type Reconnaissance = {
  currentDayNumber: number;
  races: (Person & {
    stages: { id: string; label: string; dayNumber: number }[];
    riderIds: string[];
    price: number;
  })[];
  riders: Person[];
  preparers: (Person & { capacity: number })[];
};

const button = "mt-4 inline-flex min-h-11 items-center justify-center rounded-xl bg-[#183F37] px-4 py-3 text-sm font-black text-white hover:bg-[#276451] disabled:opacity-60";
const field = "mt-1 min-h-11 w-full rounded-xl border border-[#315B3E]/20 bg-white px-3 text-sm font-semibold";

export function ChristmasInventoryCard({ item, gameOpen }: { item: TeamInventoryItem; gameOpen: boolean }) {
  const router = useRouter();
  const date = useSeasonalDate();
  const canFly = gameOpen && (!date || isChristmasEventOpen(date));
  const [context, setContext] = useState<Reconnaissance | null>(null);
  const [raceId, setRaceId] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const [busy, startTransition] = useTransition();
  const retry = useRef<{ fingerprint: string; id: string } | null>(null);
  if (!item.isConsumable) return null;

  const carnet = item.sourceId === "carnet-eclaireur";
  const hotte = item.sourceId === "hotte-doublons";
  const race = context?.races.find((entry) => entry.id === raceId);

  function prepare() {
    setError("");
    if (hotte) {
      setConfirming(true);
      return;
    }
    startTransition(async () => {
      try {
        const response = await fetch("/api/christmas?context=reconnaissance", { cache: "no-store" });
        const data = await response.json();
        if (!response.ok || !data.context) throw new Error();
        const next: Reconnaissance = data.context;
        const races = next.races.filter((entry) => entry.stages.length >= 2 && entry.riderIds.length > 0);
        if (!races.length) {
          setError("Aucun tour inscrit avec deux étapes à préparer.");
          return;
        }
        setContext({ ...next, races });
        setRaceId(races[0].id);
      } catch {
        setError("Impossible de charger les tours. Réessayez.");
      }
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const stageIds = form.getAll("stage");
    const riderIds = form.getAll("rider");
    if (carnet && (!riderIds.length || stageIds[0] === stageIds[1])) {
      setError("Choisissez deux étapes différentes et au moins un coureur.");
      return;
    }
    const payload = carnet ? {
      item: item.sourceId, stageIds, riderIds,
      preparerContractId: form.get("preparer") || null,
      startDayNumber: Number(form.get("day")),
    } : { item: item.sourceId };
    const fingerprint = JSON.stringify(payload);
    if (retry.current?.fingerprint !== fingerprint) retry.current = { fingerprint, id: crypto.randomUUID() };
    const body = JSON.stringify({ id: retry.current.id, kind: "use", payload });
    setError("");
    startTransition(async () => {
      try {
        const response = await fetch("/api/christmas", {
          method: "POST", headers: { "Content-Type": "application/json" }, body,
        });
        const data = await response.json();
        if (!response.ok) {
          setError(data.error || "Utilisation indisponible.");
          return;
        }
        if (!data.result) throw new Error();
        retry.current = null;
        setContext(null);
        setConfirming(false);
        const message = carnet
          ? "La reconnaissance des deux étapes est réservée."
          : `Carte Argent nº ${data.result.cardNumber} ajoutée à votre album S4.`;
        const params = new URLSearchParams(window.location.search);
        params.delete("erreur");
        params.set("succes", message);
        router.replace(`/jeu/inventaire?${params}`);
        router.refresh();
      } catch {
        setError("Réponse indisponible. Réessayez avec la même sélection.");
      }
    });
  }

  return (
    <article id={item.sourceId} className="scroll-mt-32 rounded-[2rem] border border-[#315B3E]/15 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-black uppercase tracking-wider text-[#9A431C]">Noël</p>
        <span className="rounded-full bg-[#EAF5F3] px-3 py-1 text-sm font-black text-[#183F37]">× {item.quantity}</span>
      </div>
      <h3 className="mt-2 text-xl font-black text-[#183F37]">{item.name}</h3>
      <p className="mt-3 text-sm font-semibold leading-6 text-[#60756E]">{item.effectSummary}</p>
      {!hotte && !carnet ? (
        canFly ? <Link prefetch={false} href="/jeu/noel#tournee" className={button}>Accéder à la tournée</Link>
          : <p className="mt-4 text-sm font-bold text-[#60756E]">La tournée de Noël est terminée.</p>
      ) : !context && !confirming ? (
        <button type="button" className={button} disabled={busy} onClick={prepare}>
          {carnet ? "Préparer deux étapes" : "Échanger trois doublons"}
        </button>
      ) : (
        <form onSubmit={submit} className="mt-4 border-t border-[#315B3E]/10 pt-4">
          <fieldset disabled={busy} className="space-y-3 text-sm font-bold text-[#183F37]">
            {context && race ? (
              <>
                <label className="block">Tour
                  <select className={field} value={raceId} onChange={(event) => {
                    setRaceId(event.target.value);
                    setError("");
                  }}>
                    {context.races.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
                  </select>
                </label>
                <div key={race.id} className="space-y-3">
                  {["Première étape", "Deuxième étape"].map((label, index) => (
                    <label className="block" key={label}>{label}
                      <select className={field} name="stage" defaultValue={race.stages[index].id}>
                        {race.stages.map((stage) => <option key={stage.id} value={stage.id}>{stage.label} · J{stage.dayNumber}</option>)}
                      </select>
                    </label>
                  ))}
                  <label className="block">Jour de départ
                    <input className={field} name="day" type="number" min={context.currentDayNumber} max={366} defaultValue={context.currentDayNumber} required />
                  </label>
                  <label className="block">Préparateur
                    <select className={field} name="preparer">
                      <option value="">Sans préparateur</option>
                      {context.preparers.map((person) => <option key={person.id} value={person.id}>{person.name} · {person.capacity}</option>)}
                    </select>
                  </label>
                  <fieldset>
                    <legend>Coureurs inscrits</legend>
                    {context.riders.filter((person) => race.riderIds.includes(person.id)).map((person) => (
                      <label key={person.id} className="flex min-h-10 items-center gap-2">
                        <input type="checkbox" name="rider" value={person.id} />
                        <span translate="no">{person.name}</span>
                      </label>
                    ))}
                  </fieldset>
                  <p>Tarif indicatif · {race.price.toLocaleString("fr-FR")} €</p>
                </div>
              </>
            ) : <p>Confirmer l’échange de trois doublons Argent contre une carte manquante de l’album S4 ?</p>}
            <div className="flex flex-wrap gap-3">
              <button type="submit" className={button}>{carnet ? "Valider la préparation" : "Confirmer l’échange"}</button>
              <button type="button" className="mt-4 min-h-11 px-2" onClick={() => {
                setError("");
                setContext(null);
                setConfirming(false);
              }}>Annuler</button>
            </div>
          </fieldset>
        </form>
      )}
      {error && <p role="alert" className="mt-3 text-sm font-bold text-red-800">{error}</p>}
    </article>
  );
}
