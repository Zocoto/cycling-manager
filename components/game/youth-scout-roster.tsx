"use client";

import { useActionState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";

import { repeatYouthScoutingAction } from "@/app/jeu/centre-de-formation/actions";
import type { YouthScoutingRepeatPlan } from "@/lib/game/youth-scouting-history";

type ScoutCard = {
  contractId: string;
  name: string;
  active: boolean;
  profile: ReactNode;
  current?: { countryName: string; countryCode: string; durationDays: number; reportDay: number; supervision: number };
  plan: YouthScoutingRepeatPlan | null;
};

function RepeatButton({ missions, describedBy }: {
  missions: YouthScoutingRepeatPlan["mission"][];
  describedBy?: string;
}) {
  const { pending, data } = useFormStatus();
  const value = JSON.stringify(missions);
  const sending = pending && data.get("missions") === value;
  const group = missions.length > 1;
  return (
    <button
      type="submit"
      name="missions"
      value={value}
      aria-describedby={describedBy}
      disabled={pending}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl text-xs font-black transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#176951] disabled:cursor-wait disabled:opacity-65 ${group
        ? "bg-[#176951] px-4 text-white hover:bg-[#0B302B]"
        : "grow bg-[#EAF5F3] px-3 text-[#176951] hover:bg-[#D5EDE5]"}`}
    >
      <svg aria-hidden="true" className={`size-4 shrink-0 ${sending ? "motion-safe:animate-spin" : ""}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5" />
      </svg>
      {sending ? "Envoi…" : group ? `Renvoyer les ${missions.length} scouts` : "Renvoyer"}
    </button>
  );
}

function MissionSummary({ card }: { card: ScoutCard }) {
  const { contractId, name, plan, current } = card;
  const summary = current ?? plan;
  if (!summary) return null;
  const id = `repeat-${contractId}`;
  const duration = current?.durationDays ?? plan?.mission.durationDays;
  return (
    <div className="mt-auto pt-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-[#315B3E]/10 pt-3">
        <div id={id} className="min-w-0 grow basis-36">
          <span className="sr-only">{name} · </span>
          <p className="text-[9px] font-black uppercase tracking-[0.14em] text-[#60756E]">
            {current ? "Mission en cours" : "Dernière mission"}
          </p>
          <p className="mt-1 flex items-center gap-2 text-sm font-black text-[#183F37]">
            <span aria-hidden="true" className={`fi fi-${summary.countryCode.toLowerCase()} shrink-0 rounded-sm shadow-sm`} />
            <span className="[overflow-wrap:anywhere]">{summary.countryName}</span>
          </p>
          <p className="mt-0.5 text-xs font-bold text-[#526861]">
            {summary.reportDay !== null ? `${duration} jours · Rapport J${summary.reportDay}` : `${duration} jours`}
          </p>
          {summary.reportDay === null ? (
            <p className="mt-1 text-xs font-bold text-[#8A6714]">Durée trop longue pour cette fin de saison.</p>
          ) : summary.supervision > 0 ? (
            <p className="mt-1 text-xs font-bold text-[#176951]">Supervision +{summary.supervision} %</p>
          ) : plan?.supervisionExpires ? (
            <p className="mt-1 text-xs font-bold text-[#8A6714]">Bonus expiré au retour</p>
          ) : null}
        </div>
        {plan?.reportDay ? <RepeatButton missions={[plan.mission]} describedBy={id} /> : null}
      </div>
    </div>
  );
}

export function YouthScoutRoster({ cards }: { cards: ScoutCard[] }) {
  const [state, dispatch, pending] = useActionState(repeatYouthScoutingAction, {
    started: [], failed: [], error: null,
  });
  const missions = cards.flatMap(({ plan }) => plan?.reportDay ? [plan.mission] : []);
  const grid = (
    <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
      {cards.map((card) => (
        <article
          key={card.contractId}
          className={`flex min-w-0 flex-col rounded-2xl border bg-white p-4 ${card.active ? "border-[#F2C94C]/60" : "border-[#315B3E]/12"}`}
        >
          {card.profile}
          <MissionSummary card={card} />
        </article>
      ))}
    </div>
  );

  // Keep the form mounted after the last departure so the DS sees the result.
  if (!missions.length && !state.started.length && !state.error) return grid;
  const names = (ids: string[]) => cards.filter((card) => ids.includes(card.contractId)).map((card) => card.name).join(", ");
  return (
    <form action={dispatch} aria-busy={pending}>
      {grid}
      {missions.length > 1 ? (
        <div className="mt-3 flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
          <p id="repeat-scouts-summary" className="text-xs font-bold text-[#526861]">Chaque scout reprend sa dernière mission.</p>
          <RepeatButton missions={missions} describedBy="repeat-scouts-summary" />
        </div>
      ) : null}
      <div role="status" aria-live="polite">
        {!pending && state.started.length ? (
          <p className="mt-3 rounded-xl bg-[#DDF2E9] px-4 py-3 text-sm font-bold text-[#176951]">
            {state.started.length === 1 ? "Mission lancée" : "Missions lancées"} · {names(state.started)}
          </p>
        ) : null}
        {!pending && state.error ? (
          <p className="mt-3 rounded-xl bg-[#FFF0ED] px-4 py-3 text-sm font-bold text-[#A32F2F]">
            {names(state.failed) ? <>{names(state.failed)} · </> : null}{state.error}
          </p>
        ) : null}
      </div>
    </form>
  );
}
