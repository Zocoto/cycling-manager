"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import Link from "@/components/ui/app-link";
import { getInterimStandings, type DevelopmentStandings } from "@/lib/game/development-result-highlights";
import { createAmateurRiderJersey, createNationalTeamRiderJersey } from "@/lib/rider-jersey";
import type { DevelopmentRace, DevelopmentTeamOverview } from "@/services/development-team";
import { DevelopmentPodiumProgressionBadge } from "./development-podium-progression-badge";
import { DevelopmentResultRiderLink } from "./development-result-rider-link";
import { RiderAvatar } from "./rider-avatar";

const PAGE_SIZE = 20;
const tabStyle = "min-h-11 rounded-xl px-2 py-2 text-xs font-black text-[#41665A] hover:bg-[#F4F7F5] aria-pressed:bg-[#E1F2E9] aria-pressed:text-[#0D5640] aria-pressed:shadow-[inset_0_-2px_#176951]";

type Result = DevelopmentStandings["rows"][number];
type Presentation = {
  portraits: NonNullable<DevelopmentTeamOverview["resultRiders"]>;
  federation: boolean;
};

export function DevelopmentResultBoard({
  events, raceSlug, calendarHref, tour, lastStageNumber, pointsScale, boards, portraits, federation,
}: Presentation & {
  events: Pick<DevelopmentRace, "slug" | "name" | "startDayNumber" | "endDayNumber">[];
  raceSlug: string;
  calendarHref: string;
  tour: boolean;
  lastStageNumber: number;
  pointsScale: DevelopmentRace["pointsScale"];
  boards: DevelopmentStandings[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const official = boards[0].stage ? undefined : boards[0];
  const stages = boards.filter(board => board.stage);
  const [stageNumber, setStageNumber] = useState(official ? lastStageNumber : stages.at(-1)!.stage!.number);
  const [general, setGeneral] = useState(!!official);
  const [showAll, setShowAll] = useState(false);
  const [page, setPage] = useState(0);
  const stage = stages.find(board => board.stage?.number === stageNumber);
  const final = stageNumber === lastStageNumber ? official : undefined;
  const cumulative = final ?? (stage && getInterimStandings(stage));
  const board = (general ? cumulative : stage) ?? stage ?? official!;
  const interim = board === cumulative && !final;
  const gc = tour && board === cumulative;
  const own = board.rows.filter((row) => row.own);
  const best = own[0] ?? board.rows[0];
  const full = showAll || !own.length;
  const offset = page * PAGE_SIZE;
  const rows = full ? board.rows.slice(offset, offset + PAGE_SIZE) : own;
  const podium = board.rows.filter((row) => row.rank <= 3).slice(0, 3);
  const name = interim ? `Général provisoire après l’étape ${stageNumber}`
    : board.stage?.name ?? (tour ? "Classement général final" : "Classement final");

  function chooseRace(slug: string) {
    startTransition(() => {
      router.push(`/jeu/centre-de-formation?onglet=development&dev=resultats&course=${encodeURIComponent(slug)}#dev-results`);
    });
  }

  return (
    <div aria-busy={pending} className="space-y-3">
      <div className="flex flex-col-reverse gap-1 sm:flex-row sm:items-center sm:gap-3">
        <select
          aria-label="Résultats de l’épreuve"
          value={raceSlug}
          disabled={pending}
          onChange={(event) => chooseRace(event.target.value)}
          className="min-h-11 min-w-0 flex-1 rounded-xl border border-[#315B3E]/15 bg-white px-3 text-base font-black text-[#123F34] disabled:opacity-60 sm:text-sm"
        >
          {events.map((event) => (
            <option key={event.slug} value={event.slug} data-i18n-skip>
              J{event.startDayNumber}{event.startDayNumber !== event.endDayNumber ? `–${event.endDayNumber}` : ""} · {event.name}
            </option>
          ))}
        </select>
        <Link href={calendarHref} className="inline-flex min-h-11 items-center gap-2 text-xs font-black text-[#176951] hover:underline">
          <span aria-hidden="true">←</span> Retour au calendrier
        </Link>
      </div>

      <div className="overflow-hidden rounded-2xl border border-[#315B3E]/15 bg-white shadow-sm">
        {tour ? (
          <div className="space-y-1 p-2">
            <div className="flex flex-wrap gap-1" role="group" aria-label="Étapes publiées">
              {stages.map(({ stage: leg }) => leg && (
                <button key={leg.id} type="button" className={`${tabStyle} flex-1 whitespace-nowrap`}
                  aria-pressed={leg.number === stageNumber}
                  onClick={() => { setStageNumber(leg.number); setPage(0); }}>
                  Étape {leg.number}
                </button>
              ))}
              {official && stages.length > 0 && !stages.some(item => item.stage?.number === lastStageNumber) ? (
                <button type="button" className={tabStyle} aria-pressed={!!final}
                  onClick={() => { setStageNumber(lastStageNumber); setGeneral(true); setPage(0); }}>
                  Général final
                </button>
              ) : null}
            </div>
            {stage ? (
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#F4F7F5] p-1" role="group" aria-label="Classements du tour">
                <button type="button" className={tabStyle} aria-pressed={!gc}
                  onClick={() => { setGeneral(false); setPage(0); }}>
                  Résultat de l’étape
                </button>
                <button type="button" className={`${tabStyle} disabled:opacity-50`} aria-pressed={gc} disabled={!cumulative}
                  onClick={() => { setGeneral(true); setPage(0); }}>
                  Général au temps
                </button>
              </div>
            ) : null}
            <p className="px-2 py-1 text-xs font-medium leading-relaxed text-[#41665A]">
              <strong>Le temps cumulé des étapes détermine le général.</strong>{" "}
              Les points comptent pour le classement UCI juniors une fois le tour terminé.
            </p>
            <details className="px-2 pb-1 text-xs leading-relaxed text-[#41665A]">
              <summary className="cursor-pointer font-bold text-[#176951]">Comment sont attribués les points UCI ?</summary>
              <p className="mt-1">Les six premiers de chaque étape gagnent respectivement 6, 5, 4, 3, 2 et 1 points. Le général final rapporte des points supplémentaires selon le barème du tour.</p>
              {pointsScale === "piccolo" ? (
                <p className="mt-1">Les 19 premiers du général marquent des points. Le podium rapporte 40, 35 et 30 points.</p>
              ) : pointsScale === "standard" ? (
                <p className="mt-1">Les 20 premiers du général marquent des points. Le podium rapporte 30, 25 et 20 points.</p>
              ) : null}
              <p className="mt-1">Les gains de progression améliorent les notes du junior. Ils ne modifient ni son temps ni ses points UCI.</p>
            </details>
          </div>
        ) : null}
        <div className="flex items-center gap-3 bg-gradient-to-br from-[#0B302B] to-[#1B5D46] px-3 py-4 text-white sm:gap-5 sm:px-5" aria-live="polite">
          <ResultPortrait row={best} portraits={portraits} federation={federation} large />
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-black uppercase tracking-wider text-[#E8D492]">{name}</p>
            <h3 className="mt-1 text-lg font-black leading-tight tracking-tight [overflow-wrap:anywhere] sm:text-2xl">
              <span className="mr-2 text-[#F2C94C]">{best.rank}<sup>{best.rank === 1 ? "er" : "e"}</sup></span>
              <DevelopmentResultRiderLink result={best} />
            </h3>
            <p className="mt-1 text-xs font-semibold text-[#D5EBE1]">
              {board.highlight ?? (own.length ? "Meilleur junior de l’équipe" : "Aucun de vos juniors au classement")}
              {own.length && !interim ? (
                <span className="block"><RaceBrief best={best} own={own} runnerUp={board.rows[1]} /></span>
              ) : null}
            </p>
            <p className="mt-1 flex flex-wrap items-baseline gap-x-3 font-black tabular-nums text-[#F2C94C]">
              <span className="text-base sm:text-lg">{formatRaceTime(best.elapsedTimeSeconds)}</span>
              {best.rank > 1 ? <span className="text-xs text-white">{formatDifference(best)}</span> : null}
            </p>
          </div>
        </div>
        {tour && !official ? (
          <p className="bg-[#F4F7F5] px-4 py-2.5 text-xs font-semibold text-[#526B62]">
            Le classement général final sera publié après la dernière étape.
          </p>
        ) : null}

        {podium.length === 3 ? (
          <ol aria-label="Podium" className="grid grid-cols-3 gap-1.5 border-b border-[#315B3E]/10 px-2 py-3 sm:gap-3 sm:px-4">
            {podium.map((row) => (
              <li key={row.id} className="flex min-w-0 flex-col items-center gap-1.5 rounded-xl bg-[#F6F8F6] px-1.5 py-2 text-center sm:flex-row sm:gap-2 sm:px-3 sm:text-left">
                <ResultPortrait row={row} portraits={portraits} federation={federation} />
                <div className="min-w-0 text-[11px] font-black leading-tight text-[#183F37] [overflow-wrap:anywhere] sm:text-xs">
                  <DevelopmentResultRiderLink result={row} />
                  <p className="mt-1 hidden text-[10px] font-semibold text-[#526B62] sm:block" data-i18n-skip>{row.teamName}</p>
                </div>
              </li>
            ))}
          </ol>
        ) : null}

        <div className="flex items-center justify-between gap-1 p-2" role="group" aria-label="Coureurs affichés">
          <button type="button" className={`${tabStyle} disabled:opacity-60`} disabled={!own.length} aria-pressed={!full}
            onClick={() => { setShowAll(false); setPage(0); }}>
            Mes juniors ({own.length})
          </button>
          <button type="button" className={tabStyle} aria-pressed={full}
            onClick={() => { setShowAll(true); setPage(0); }}>
            Classement complet
          </button>
        </div>
        <table className="w-full table-fixed border-collapse text-left text-xs text-[#183F37]">
          <caption className="sr-only">{name}</caption>
          <thead className="bg-[#F1F6F3] text-[10px] uppercase tracking-wide text-[#526B62]">
            <tr>
              <th className="w-9 py-2 text-center sm:w-14" scope="col">Rang</th>
              <th className="px-1" scope="col">Coureur</th>
              <th className={`w-[5.75rem] text-right sm:w-28 ${interim ? "pr-3 md:pr-0" : ""}`} scope="col">
                {gc ? "Cumul" : "Temps"}<span className="block text-[#526B62] md:hidden">Écart</span>
              </th>
              <th className="hidden w-24 pr-3 text-right md:table-cell" scope="col">Écart</th>
              {!interim ? <th className="w-11 pr-2 text-right sm:w-20 sm:pr-4" scope="col">Pts UCI</th> : null}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className={`border-t border-[#315B3E]/10 tabular-nums ${full && row.own ? "bg-[#FFF6D6]" : "even:bg-[#FBFCFB]"}`}>
                <td className="py-3 text-center font-black text-[#176951]">{row.rank}</td>
                <td className="px-1 py-2.5 font-bold [overflow-wrap:anywhere]">
                  <span className={`fi fi-${row.countryCode.toLowerCase()} mr-1.5 rounded-sm`} aria-label={row.countryCode} role="img" />
                  <DevelopmentResultRiderLink result={row} />
                  {full ? <p className="mt-0.5 text-[11px] font-medium text-[#526B62]" data-i18n-skip>{row.teamName}</p> : null}
                  {row.podiumProgression ? <DevelopmentPodiumProgressionBadge progression={row.podiumProgression} /> : null}
                </td>
                <td className={`text-right text-[11px] font-bold sm:text-xs ${interim ? "pr-3 md:pr-0" : ""}`}>
                  <span className="whitespace-nowrap">{formatRaceTime(row.elapsedTimeSeconds)}</span>
                  <span className="block text-[#526B62] md:hidden">{row.rank === 1 ? "—" : formatDifference(row)}</span>
                </td>
                <td className="hidden pr-3 text-right md:table-cell">{row.rank === 1 ? "—" : formatDifference(row)}</td>
                {!interim ? <td className="pr-2 text-right font-bold text-[#875B0C] sm:pr-4">{row.points || "—"}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
        {full && board.rows.length > PAGE_SIZE ? (
          <div className="flex items-center justify-center gap-4 border-t border-[#315B3E]/10 p-2 text-xs font-bold text-[#176951]">
            <button type="button" aria-label="Page précédente" disabled={page === 0} onClick={() => setPage(page - 1)}
              className="size-11 rounded-xl border border-[#315B3E]/15 text-lg disabled:opacity-40">←</button>
            <span aria-live="polite" className="tabular-nums">{offset + 1}–{offset + rows.length} / {board.rows.length}</span>
            <button type="button" aria-label="Page suivante" disabled={offset + rows.length >= board.rows.length} onClick={() => setPage(page + 1)}
              className="size-11 rounded-xl border border-[#315B3E]/15 text-lg disabled:opacity-40">→</button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function RaceBrief({ best, own, runnerUp }: { best: Result; own: Result[]; runnerUp?: Result }) {
  const inTopTen = own.filter((row) => row.rank <= 10).length;
  if (best.rank === 1 && runnerUp?.rank === 2) {
    return runnerUp.gapToWinnerSeconds === 0
      ? "Il devance son dauphin dans le même temps."
      : `Il s’impose avec ${formatRaceTime(runnerUp.gapToWinnerSeconds)} d’avance.`;
  }
  if (best.rank > 1 && best.gapToWinnerSeconds > 0 && best.gapToWinnerSeconds <= 30) {
    return `Il termine à ${formatRaceTime(best.gapToWinnerSeconds)} de la victoire.`;
  }
  if (inTopTen > 1) return `L’équipe place ${inTopTen} juniors dans le top 10.`;
  return null;
}

function ResultPortrait({ row, portraits, federation, large = false }: Presentation & { row: Result; large?: boolean }) {
  const portrait = row.academyRiderId ? portraits[row.academyRiderId] : undefined;
  const medal = row.rank === 1 ? "bg-[#F2C94C]" : row.rank === 2 ? "bg-[#DFE7EA]" : "bg-[#E9B489]";
  return (
    <span className="relative inline-flex shrink-0" aria-hidden="true">
      {portrait ? (
        <RiderAvatar
          profileKey={portrait.profileKey}
          seed={portrait.avatarSeed}
          age={portrait.age}
          riderId={row.academyRiderId ?? undefined}
          jersey={federation ? createNationalTeamRiderJersey(row.countryCode) : portrait.jersey ? createAmateurRiderJersey(portrait.jersey) : null}
          label={row.riderName}
          className={large ? "size-14 sm:size-[76px]" : "size-10"}
        />
      ) : (
        <span className={`grid place-items-center rounded-full bg-[#E4EFE9] ${large ? "size-14 text-2xl" : "size-10 text-lg"}`}>
          <span className={`fi fi-${row.countryCode.toLowerCase()} rounded-sm`} />
        </span>
      )}
      {!large ? (
        <span className={`absolute -bottom-0.5 -right-0.5 grid size-5 place-items-center rounded-full text-[10px] font-black text-[#11352E] shadow-sm ${medal}`}>{row.rank}</span>
      ) : null}
    </span>
  );
}

function formatDifference(row: Result) {
  if (row.rank === 1) return formatRaceTime(row.elapsedTimeSeconds);
  return row.gapToWinnerSeconds ? `+${formatRaceTime(row.gapToWinnerSeconds)}` : "m.t.";
}

function formatRaceTime(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = String(seconds % 60).padStart(2, "0");
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, "0")}′ ${rest}″`;
  return minutes ? `${minutes}′ ${rest}″` : `${seconds}″`;
}
