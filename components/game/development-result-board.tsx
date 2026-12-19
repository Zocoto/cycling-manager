"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import Link from "@/components/ui/app-link";
import type { DevelopmentStandings } from "@/lib/game/development-result-highlights";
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
  events, raceSlug, calendarHref, tour, boards, portraits, federation,
}: Presentation & {
  events: Pick<DevelopmentRace, "slug" | "name" | "startDayNumber" | "endDayNumber">[];
  raceSlug: string;
  calendarHref: string;
  tour: boolean;
  boards: DevelopmentStandings[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [boardIndex, setBoardIndex] = useState(boards[0].stage ? boards.length - 1 : 0);
  const [showAll, setShowAll] = useState(false);
  const [page, setPage] = useState(0);
  const board = boards[boardIndex];
  const own = board.rows.filter((row) => row.own);
  const best = own[0] ?? board.rows[0];
  const full = showAll || !own.length;
  const offset = page * PAGE_SIZE;
  const rows = full ? board.rows.slice(offset, offset + PAGE_SIZE) : own;
  const podium = board.rows.filter((row) => row.rank <= 3).slice(0, 3);
  const name = board.stage?.name ?? (tour ? "Classement général final" : "Classement final");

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
          <div className="flex flex-wrap gap-1 p-1.5" role="group" aria-label="Classements du tour">
            {boards.map(({ stage }, index) => (
              <button
                type="button"
                key={stage?.id ?? "general"}
                className={`${tabStyle} flex-1 whitespace-nowrap`}
                aria-pressed={index === boardIndex}
                onClick={() => { setBoardIndex(index); setPage(0); }}
              >
                {stage ? `Étape ${stage.number}` : "Général"}
              </button>
            ))}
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
              {own.length ? (
                <span className="block"><RaceBrief best={best} own={own} runnerUp={board.rows[1]} /></span>
              ) : null}
            </p>
          </div>
          <div className="hidden text-right text-xs font-bold tabular-nums sm:block">
            <p className="text-lg font-black text-[#F2C94C]">{best.points} pts</p>
            {formatDifference(best)}
          </div>
        </div>
        {tour && boards[0].stage ? (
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
              <th className="w-8 text-right sm:w-14" scope="col">Pts</th>
              <th className="hidden w-28 text-right md:table-cell" scope="col">Temps</th>
              <th className="w-20 pr-2 text-right sm:w-24 sm:pr-4" scope="col">
                <span className="md:hidden">Temps</span><span className="hidden md:inline">Écart</span>
              </th>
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
                <td className="text-right font-black text-[#875B0C]">{row.points || "—"}</td>
                <td className="hidden text-right md:table-cell">{formatRaceTime(row.elapsedTimeSeconds)}</td>
                <td className="pr-2 text-right text-[11px] sm:pr-4 sm:text-xs">
                  {row.rank === 1 ? (
                    <><span className="md:hidden">{formatRaceTime(row.elapsedTimeSeconds)}</span><span className="hidden md:inline">—</span></>
                  ) : formatDifference(row)}
                </td>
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
