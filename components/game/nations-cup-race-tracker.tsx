"use client";

import { useMemo, useState } from "react";
import { useLocale } from "@/components/i18n/locale-provider";
import Link from "@/components/ui/app-link";
import {
  buildNationsCupStorySnapshot, getLatestNationsCupStoryIndex, getNationsCupEventAction,
  getNationsCupEventPhase, getNationsCupStoryPool, getNationsCupStoryPoolRank,
  NATIONS_CUP_PHASE_LABELS, type NationsCupStoryEvent, type NationsCupStoryNation,
} from "@/lib/game/nations-cup-story";
import {
  calculateNationsCupClubReward, calculateNationsCupFederationPrize,
  NATIONS_CUP_FEDERATION_PRIZE_CAPS, usesEnhancedNationsCupRewards,
} from "@/lib/game/nations-cup-rewards";
import { SvgCountryFlag } from "./svg-country-flag";

export function NationsCupRaceTracker({ events, standings, viewerFederation, gameYear, nowIso }: {
  events: NationsCupStoryEvent[];
  standings: NationsCupStoryNation[];
  viewerFederation?: { countryId: string; division: number; groupCode: string | null } | null;
  gameYear: number;
  nowIso: string;
}) {
  const { locale } = useLocale();
  const number = new Intl.NumberFormat(locale === "en" ? "en-GB" : "fr-FR");
  const money = (value: number) => `${number.format(value)} €`;
  const time = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const date = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short" });
  const [chosenSlug, setChosenSlug] = useState<string | null>(null);
  const [chosenDivision, setChosenDivision] = useState(viewerFederation?.division ?? 1);
  const [chosenGroup, setChosenGroup] = useState<string | null>(viewerFederation?.groupCode ?? null);
  const latestIndex = getLatestNationsCupStoryIndex(events, nowIso);
  const chosenIndex = chosenSlug ? events.findIndex(event => event.slug === chosenSlug) : -1;
  const selectedIndex = chosenIndex >= 0 ? chosenIndex : Math.max(0, latestIndex);
  const selected = events[selectedIndex];
  const divisions = [...new Set(standings.map(row => row.division))].sort((a, b) => a - b);
  const division = divisions.includes(chosenDivision) ? chosenDivision : divisions[0] ?? 1;
  const groups = [...new Set(standings.filter(row => row.division === division).flatMap(row => row.groupCode ? [row.groupCode] : []))].sort();
  const group = chosenGroup && groups.includes(chosenGroup) ? chosenGroup : groups[0] ?? null;
  const snapshot = useMemo(() => buildNationsCupStorySnapshot(standings, events, selectedIndex, nowIso), [standings, events, selectedIndex, nowIso]);
  const previous = useMemo(() => buildNationsCupStorySnapshot(standings, events, selectedIndex - 1, nowIso), [standings, events, selectedIndex, nowIso]);
  if (!selected) return null;
  const pool = getNationsCupStoryPool(snapshot, division, group);
  const leaders = pool.filter(row => row.eventsCount > 0).slice(0, 3);
  const viewer = pool.find(row => row.countryId === viewerFederation?.countryId);
  const previousViewer = previous.find(row => row.countryId === viewerFederation?.countryId);
  const viewerRank = viewer?.eventsCount ? getNationsCupStoryPoolRank(viewer) : null;
  const previousRank = previousViewer?.eventsCount ? getNationsCupStoryPoolRank(previousViewer) : null;
  const delta = viewerRank && previousRank ? previousRank - viewerRank : null;
  const nearest = viewer?.eventsCount
    ? viewerRank === 1 ? pool.find(row => row.countryId !== viewer.countryId && row.eventsCount > 0)
      : pool.find(row => getNationsCupStoryPoolRank(row) === (viewerRank ?? 0) - 1)
    : undefined;
  const selectedPhase = getNationsCupEventPhase(selected, nowIso);
  const allResolved = events.every(event => ["completed", "cancelled"].includes(getNationsCupEventPhase(event, nowIso)));
  const isFinalCheckpoint = allResolved && selectedIndex === Math.max(0, latestIndex);
  const action = getNationsCupEventAction(selected, nowIso);
  const nextEvent = events.find(event => getNationsCupEventPhase(event, nowIso) === "upcoming");
  const nextDeparture = nextEvent?.departureAt ? new Date(nextEvent.departureAt) : null;
  const enhancedRewards = usesEnhancedNationsCupRewards(gameYear);
  const prize = enhancedRewards && viewer && viewerRank ? calculateNationsCupFederationPrize({ division, rank: viewerRank, completedEvents: viewer.eventsCount }) : 0;
  const cap = NATIONS_CUP_FEDERATION_PRIZE_CAPS[division as keyof typeof NATIONS_CUP_FEDERATION_PRIZE_CAPS];

  return (
    <section className="mt-7 min-w-0 overflow-hidden rounded-[2rem] border border-[#D5AC18]/35 bg-white shadow-[0_18px_50px_rgba(19,60,46,.09)]" aria-labelledby="nations-cup-story-title">
      <div className="bg-[linear-gradient(115deg,#071A17,#176951)] px-5 py-5 text-white sm:px-8 sm:py-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-[.17em] text-[#F2C94C]">Nation contre nation</p>
            <h2 id="nations-cup-story-title" className="mt-1 text-2xl font-black sm:text-3xl">Le fil de la compétition</h2>
            <p className="mt-2 max-w-2xl text-xs font-semibold leading-5 text-[#D6DFD2]">Revivez le classement cumulé après chaque épreuve. Chaque point peut changer la suite.</p>
          </div>
          <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-[10px] font-black uppercase tracking-wide text-[#F2C94C]">{events.filter(event => getNationsCupEventPhase(event, nowIso) === "completed").length}/{events.length} · Épreuves terminées</span>
        </div>
        <div className="mt-5 grid auto-cols-[minmax(126px,1fr)] grid-flow-col gap-2 overflow-x-auto pb-2" aria-label="Cumul après chaque épreuve">
          {events.map((event, index) => {
            const phase = getNationsCupEventPhase(event, nowIso);
            const selected = selectedIndex === index;
            const disabled = phase === "upcoming" || phase === "cancelled";
            const departure = event.departureAt ? new Date(event.departureAt) : null;
            return <button key={event.slug} type="button" disabled={disabled} aria-pressed={selected} onClick={() => setChosenSlug(event.slug)}
              className={`min-h-[96px] rounded-2xl border px-3 py-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2C94C] ${selected ? "border-[#F2C94C] bg-[#F2C94C] text-[#183F37]" : "border-white/20 bg-white/[.07] text-white hover:bg-white/15 disabled:opacity-60"}`}>
              <span className="flex items-center justify-between gap-2 text-[9px] font-black uppercase tracking-wide"><span>{index + 1}/{events.length}</span><span>{NATIONS_CUP_PHASE_LABELS[phase]}</span></span>
              <span className="mt-2 block text-xs font-black leading-4">{event.name}</span>
              <span className={`mt-1 block text-[10px] font-semibold ${selected ? "text-[#596342]" : "text-[#C4D7CE]"}`}>{departure && Number.isFinite(departure.getTime()) ? <time dateTime={event.departureAt ?? undefined}>{date.format(departure)} · {time.format(departure)}</time> : "Horaire à confirmer"}</span>
            </button>;
          })}
        </div>
        <p className="mt-1 text-[9px] font-semibold text-[#BFD1C6]">Heure de Paris</p>
      </div>

      <div className="px-5 py-5 sm:px-8 sm:py-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[.15em] text-[#397A67]">{isFinalCheckpoint ? "Classement final" : "Point de course"}</p>
            <h3 className="mt-1 text-xl font-black text-[#183F37]">{latestIndex < 0 ? allResolved ? "Compétition clôturée" : "Le coup d’envoi approche" : <>{selectedPhase === "completed" ? "Après" : "En cours"} · {selected.name}</>}</h3>
            <p className="mt-1 text-xs font-semibold text-[#60756E]">{latestIndex < 0 ? allResolved ? "Aucun résultat à afficher." : "Le classement apparaîtra dès les premiers résultats." : selectedPhase === "completed" ? "Cumul des épreuves terminées à ce point de la compétition." : "Classement provisoire : toutes les poules n’ont pas encore terminé."}</p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs font-black text-[#315B3E]">
            <label><span className="sr-only">Division du suivi</span><select value={division} onChange={event => { setChosenDivision(Number(event.target.value)); setChosenGroup(null); }} className="min-h-10 rounded-xl border border-[#315B3E]/20 bg-[#F3F8F6] px-3">{divisions.map(value => <option key={value} value={value}>Division {value}</option>)}</select></label>
            {groups.length ? <label><span className="sr-only">Groupe du suivi</span><select value={group ?? ""} onChange={event => setChosenGroup(event.target.value)} className="min-h-10 rounded-xl border border-[#315B3E]/20 bg-[#F3F8F6] px-3">{groups.map(value => <option key={value} value={value}>Groupe {value}</option>)}</select></label> : null}
          </div>
        </div>

        {leaders.length ? <div className="mt-4 grid gap-2 sm:grid-cols-3">{leaders.map((row, index) => <div key={row.countryId} className={`flex min-w-0 items-center gap-3 rounded-2xl border px-4 py-3 ${row.countryId === viewerFederation?.countryId ? "border-[#D5AC18]/55 bg-[#FFF8D8]" : "border-[#315B3E]/12 bg-[#F3F8F6]"}`}>
          <span className="text-xl font-black tabular-nums text-[#397A67]">{index + 1}</span><CountryFlag code={row.countryCode} />
          <span className="min-w-0 flex-1"><strong className="block break-words text-sm font-black text-[#183F37]">{row.countryName}</strong><span className="mt-0.5 block text-xs font-bold text-[#60756E]">{number.format(row.points)} pts</span></span>
        </div>)}</div> : <p className="mt-4 rounded-2xl bg-[#F3F8F6] px-4 py-5 text-sm font-semibold text-[#60756E]">Les premiers résultats de cette poule sont attendus.</p>}

        {viewer ? <div data-nations-cup-story-viewer={viewer.countryCode.toLowerCase()} className="mt-4 rounded-2xl border border-[#D5AC18]/40 bg-[#FFFBEB] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3"><CountryFlag code={viewer.countryCode} /><span className="min-w-0"><span className="block text-[9px] font-black uppercase tracking-[.14em] text-[#8A6810]">Votre fédération</span><strong className="block break-words text-sm font-black text-[#183F37]">{viewer.countryName}</strong></span></div>
            <span className="text-lg font-black tabular-nums text-[#183F37]">{viewerRank ? `#${viewerRank}` : "—"}<span className="ml-2 text-xs text-[#60756E]">{number.format(viewer.points)} pts</span></span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-[#D5AC18]/20 pt-3 sm:grid-cols-3">
            <div><p className="text-[9px] font-black uppercase tracking-wide text-[#8A6810]">Évolution du rang</p><p className="mt-1 text-sm font-black text-[#183F37]">{!viewer.eventsCount ? "Pas de résultat" : delta === null ? "Premier pointage" : delta === 0 ? "Rang stable" : `${delta > 0 ? "+" : ""}${delta}`}</p></div>
            <div><p className="text-[9px] font-black uppercase tracking-wide text-[#8A6810]">{viewerRank === 1 ? "Premier poursuivant" : "Prochaine cible"}</p><p className="mt-1 break-words text-xs font-black text-[#183F37]">{nearest ? <>{nearest.countryName} · {number.format(Math.abs(nearest.points - viewer.points))} pts</> : "—"}</p></div>
            {enhancedRewards ? <div className="col-span-2 sm:col-span-1"><p className="text-[9px] font-black uppercase tracking-wide text-[#8A6810]">{isFinalCheckpoint ? "Prime de classement" : "Prime estimée à ce pointage"}</p><p className="mt-1 text-sm font-black text-[#183F37]">{money(prize)}</p></div> : null}
          </div>
        </div> : null}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-xl text-xs font-semibold leading-5 text-[#60756E]">{nextEvent ? <>Prochain rendez-vous · <strong className="text-[#183F37]">{nextEvent.name}</strong>{nextDeparture && Number.isFinite(nextDeparture.getTime()) ? <> · {time.format(nextDeparture)}</> : null}</> : allResolved ? "La compétition est terminée. Retrouvez le classement général officiel ci-dessous." : "La dernière épreuve décidera du classement final."}</p>
          <Link href={action.href} className="inline-flex min-h-10 items-center justify-center rounded-xl bg-[#176951] px-4 text-xs font-black text-white transition hover:bg-[#0B302B]">{action.label}<span aria-hidden="true" className="ml-2">→</span></Link>
        </div>
      </div>

      <details className="border-t border-[#315B3E]/12 bg-[#F7FAF8] px-5 py-4 sm:px-8">
        <summary className="cursor-pointer text-xs font-black text-[#315B3E]">Les enjeux · fédération et équipes</summary>
        <div className="mt-3 grid gap-4 text-xs leading-5 text-[#60756E] sm:grid-cols-2">
          <div><p className="font-black text-[#183F37]">Dès la saison 6</p><p>La prime fédérale récompense le classement de la poule et les épreuves réellement disputées. Une inscription oubliée réduit les gains possibles.</p><p className="mt-2 font-black text-[#176951]">Division {division} · {money(cap)} maximum</p><p>La prime est versée après les cinq épreuves. Le socle de division reste distinct.</p></div>
          <div><p className="font-black text-[#183F37]">Les coureurs font aussi gagner leur équipe</p><div className="mt-2 grid grid-cols-3 gap-2">{[1, 2, 3].map(rank => <p key={rank} className="rounded-xl border border-[#315B3E]/10 bg-white px-3 py-2"><span className="block font-black text-[#60756E]">#{rank}</span><strong className="block whitespace-nowrap text-[11px] font-black text-[#176951]">{money(calculateNationsCupClubReward(rank, 6).cashPrize)}</strong></p>)}</div><p className="mt-2">Une prime est prévue pour chaque coureur classé, avec de l’expérience pour son DS. Aucun point UCI.</p></div>
        </div>
      </details>
    </section>
  );
}

function CountryFlag({ code }: { code: string }) {
  return <span className="h-6 w-8 shrink-0 overflow-hidden rounded-sm border border-[#315B3E]/10 bg-white" aria-hidden="true"><svg viewBox="0 0 32 24" className="h-full w-full"><SvgCountryFlag countryCode={code} x={0} y={0} width={32} height={24} /></svg></span>;
}
