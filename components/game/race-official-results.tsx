"use client";

import Link from "@/components/ui/app-link";
import { useMemo, useState } from "react";

import { RaceCourseJournal } from "@/components/game/race-course-journal";
import type { TeamStageReport } from "@/lib/game/race-team-stage-report";
import { isSponsorRaceReportFinal, type SponsorRaceBrief } from "@/lib/game/sponsor-project";
import { PostRaceInterviewPanel } from "@/components/game/post-race-interview-panel";
import { RaceRewardDetails } from "@/components/game/race-reward-details";
import { RaceStageEquipmentBadge } from "@/components/game/race-stage-equipment-badge";
import { RaceWeatherBadge } from "@/components/game/race-weather-overlay";
import type { RaceWeather } from "@/lib/game/race-weather";
import type { RaceCalendarEdition } from "@/lib/game/race-calendar";
import type { RaceCourseJournalEntry } from "@/lib/game/race-course-journal";
import { formatTourWear } from "@/lib/game/race-rider-condition";
import type { PostRaceInterviewSnapshot } from "@/lib/game/post-race-interview";
import type {
  OfficialAttackParticipant,
  OfficialCombativityAward,
  OfficialRaceEditionResults,
  OfficialRiderResult,
  OfficialSecondaryClassification,
} from "@/lib/game/race-results";

type ClassificationKey =
  | "stage"
  | "general"
  | "mountain"
  | "sprint"
  | "youth"
  | "team";

const CLASSIFICATION_LABELS: Record<ClassificationKey, string> = {
  stage: "Résultat de l’étape",
  general: "Classement général",
  mountain: "Meilleur grimpeur",
  sprint: "Classement par points",
  youth: "Meilleur jeune",
  team: "Équipes",
};

export function RaceOfficialResults({
  edition,
  gameYear,
  selectedStageId,
  officialResults,
  weather = null,
  courseJournal = [],
  teamStageReport = null,
  sponsorRaceBrief = null,
  postRaceInterview = null,
  initialClassification,
}: {
  edition: RaceCalendarEdition;
  gameYear: number;
  selectedStageId: string;
  officialResults: OfficialRaceEditionResults;
  weather?: RaceWeather | null;
  courseJournal?: RaceCourseJournalEntry[];
  teamStageReport?: TeamStageReport | null;
  sponsorRaceBrief?: SponsorRaceBrief | null;
  postRaceInterview?: PostRaceInterviewSnapshot | null;
  initialClassification?: ClassificationKey;
}) {
  const stageClassification = officialResults.stages.find(
    (stage) => stage.stageId === selectedStageId
  );
  const availableTabs = useMemo(() => {
    const tabs: ClassificationKey[] = [];
    if (stageClassification) tabs.push("stage");
    if (edition.raceFormat === "stage_race" && officialResults.general.length > 0) {
      tabs.push("general");
    }
    for (const secondary of officialResults.secondary) {
      tabs.push(secondary.type);
    }
    return tabs;
  }, [edition.raceFormat, officialResults, stageClassification]);
  const [activeTab, setActiveTab] = useState<ClassificationKey>(
    initialClassification && availableTabs.includes(initialClassification)
      ? initialClassification
      : availableTabs[0] ?? "stage"
  );

  const resolvedTab = availableTabs.includes(activeTab)
    ? activeTab
    : availableTabs[0] ?? "stage";

  const secondary = officialResults.secondary.find(
    (classification) => classification.type === resolvedTab
  );
  const riderResults =
    resolvedTab === "stage"
      ? stageClassification?.results ?? []
      : resolvedTab === "general"
        ? officialResults.general
        : secondary?.riders ?? [];
  const winner = riderResults.find((result) => result.rank === 1) ?? null;

  return (
    <section className="overflow-hidden rounded-[2rem] border border-[#315B3E]/15 bg-white shadow-[0_28px_80px_rgba(19,60,46,0.14)]">
      <header className="bg-[linear-gradient(135deg,#071A17,#123F35)] px-5 py-6 text-white sm:px-8 sm:py-8">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[0.22em] text-[#72D4B7]">
              Résultats officiels enregistrés
            </p>
            <h2 className="mt-2 text-2xl font-black sm:text-3xl">
              {edition.name}
            </h2>
            <p className="mt-2 text-sm font-semibold text-[#AFC6BB]">
              {resolvedTab === "stage" && stageClassification
                ? `${edition.raceFormat === "stage_race" ? `Étape ${stageClassification.stageNumber} · ` : ""}${stageClassification.stageName}`
                : `${CLASSIFICATION_LABELS[resolvedTab]}${officialResults.generalIsProvisional && resolvedTab === "general" ? " · provisoire" : ""}`}
            </p>
            {weather ? (
              <div data-race-results-weather={weather.condition} className="mt-4">
                <p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#AFC6BB]">
                  {edition.raceFormat === "stage_race" && stageClassification
                    ? `Météo de l’étape ${stageClassification.stageNumber}`
                    : "Météo de la course"}
                </p>
                <div className="mt-2 flex max-w-full">
                  <RaceWeatherBadge weather={weather} />
                </div>
              </div>
            ) : null}
          </div>
          {winner ? (
            <div className="min-w-[230px] rounded-2xl border border-[#F2C94C]/30 bg-[#F2C94C]/10 px-4 py-3">
              <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[#F2C94C]">
                En tête du classement
              </p>
              <Link
                href={`/jeu/coureurs/${winner.riderId}`}
                className="mt-1 block text-lg font-black text-white hover:text-[#F2C94C]"
              >
                {winner.riderName}
              </Link>
              <TeamHistoryName
                teamId={winner.teamId}
                teamProfileId={winner.teamProfileId}
                teamName={winner.teamName}
                className="text-xs font-bold text-[#BFD2C9]"
                linkClassName="hover:text-white"
              />
            </div>
          ) : null}
        </div>
        <RaceRewardDetails
          edition={edition}
          gameYear={gameYear}
          tone="dark"
          compact
          className="mt-5"
        />
      </header>

      <RaceCourseJournal key={selectedStageId} entries={courseJournal} teamReport={teamStageReport}
        sponsorRaceBrief={teamStageReport && isSponsorRaceReportFinal(edition, officialResults, selectedStageId) ? sponsorRaceBrief : null} />

      <CombativityTrophies
        awards={officialResults.combativityAwards ?? []}
        selectedStageId={selectedStageId}
        isStageRace={edition.raceFormat === "stage_race"}
      />

      {postRaceInterview ? (
        <PostRaceInterviewPanel initialInterview={postRaceInterview} />
      ) : null}

      <nav
        aria-label="Classements de la course"
        className="flex gap-2 overflow-x-auto border-b border-[#315B3E]/12 bg-[#F3F8F5] px-4 py-3 sm:px-6"
      >
        {availableTabs.map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setActiveTab(tab)}
            aria-pressed={resolvedTab === tab}
            className={`whitespace-nowrap rounded-full px-4 py-2 text-xs font-black transition ${
              resolvedTab === tab
                ? "bg-[#0B302B] text-white shadow-sm"
                : "border border-[#315B3E]/15 bg-white text-[#315B3E] hover:border-[#176951]/45"
            }`}
          >
            {edition.raceFormat === "one_day" && tab === "stage"
              ? "Classement"
              : CLASSIFICATION_LABELS[tab]}
          </button>
        ))}
      </nav>

      {resolvedTab === "team" && secondary ? (
        <TeamResultsTable classification={secondary} />
      ) : (
        <RiderResultsTable
          key={`${selectedStageId}-${resolvedTab}`}
          results={riderResults}
          classification={resolvedTab}
          showTimeBonus={
            edition.raceFormat === "stage_race" && resolvedTab === "stage"
          }
        />
      )}
      <RaceAnimators
        participants={officialResults.attackParticipants}
        isStageRace={edition.raceFormat === "stage_race"}
      />
    </section>
  );
}

function CombativityTrophies({
  awards,
  selectedStageId,
  isStageRace,
}: {
  awards: OfficialCombativityAward[];
  selectedStageId: string;
  isStageRace: boolean;
}) {
  const selectedStageAward = awards.find(
    (award) => award.scope === "stage" && award.stageId === selectedStageId,
  );
  const overallAward = awards.find((award) => award.scope === "race");
  const visibleAwards = [selectedStageAward, overallAward].filter(
    (award): award is OfficialCombativityAward => Boolean(award),
  );
  if (visibleAwards.length === 0) return null;

  return (
    <section className="border-b border-[#315B3E]/12 bg-[linear-gradient(135deg,#FFF8DF,#FFFDF5)] px-5 py-5 sm:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#9A6D00]">
            Les coureurs qui ont fait la course
          </p>
          <h3 className="mt-1 text-lg font-black text-[#3E3108]">
            Trophées de la combativité
          </h3>
        </div>
        <p className="max-w-xl text-xs font-semibold leading-5 text-[#756837]">
          L’attribution valorise les attaques, les kilomètres à l’avant, les
          relais assumés et l’écart créé — indépendamment de la place à l’arrivée.
        </p>
      </div>

      <div className={`mt-4 grid gap-3 ${visibleAwards.length > 1 ? "lg:grid-cols-2" : ""}`}>
        {visibleAwards.map((award) => {
          const facts = formatCombativityFacts(award);
          const title =
            award.scope === "race"
              ? "Super-combatif du tour"
              : isStageRace
                ? `Plus combatif de l’étape ${award.stageNumber ?? ""}`.trim()
                : "Plus combatif de la classique";
          return (
            <article
              key={`${award.scope}-${award.stageId ?? "overall"}`}
              className="rounded-2xl border border-[#D8B33F]/35 bg-white px-4 py-4 shadow-[0_8px_24px_rgba(92,69,5,0.08)]"
            >
              <div className="flex items-start gap-3">
                <span
                  aria-hidden="true"
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#F2C94C] text-xl shadow-inner"
                >
                  🏆
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#9A6D00]">
                    {title}
                  </p>
                  <Link
                    href={`/jeu/coureurs/${award.riderId}`}
                    className="mt-0.5 block truncate text-base font-black text-[#0B302B] hover:text-[#176951] hover:underline"
                  >
                    {award.riderName}
                  </Link>
                  <TeamHistoryName
                    teamId={award.teamId}
                    teamProfileId={award.teamProfileId}
                    teamName={award.teamName}
                    className="block truncate text-xs font-bold text-[#688176]"
                    linkClassName="hover:text-[#176951] hover:underline"
                  />
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-xs font-black text-[#745600]">
                    +{award.cashPrize.toLocaleString("fr-FR")} €
                  </p>
                  <p className="mt-0.5 text-[10px] font-extrabold uppercase tracking-wide text-[#8A7A42]">
                    +{award.experiencePoints} XP
                  </p>
                </div>
              </div>
              {facts.length > 0 ? (
                <p className="mt-3 border-t border-[#D8B33F]/20 pt-3 text-xs font-semibold leading-5 text-[#756837]">
                  {facts.join(" · ")}
                </p>
              ) : null}
            </article>
          );
        })}
      </div>
    </section>
  );
}

function formatCombativityFacts(award: OfficialCombativityAward) {
  const facts = [
    award.distanceAtFrontKm >= 1
      ? `${formatRaceDistance(award.distanceAtFrontKm)} à l’avant`
      : null,
    award.activeRelayDistanceKm >= 1
      ? `${formatRaceDistance(award.activeRelayDistanceKm)} de relais actifs`
      : null,
    award.attacks > 0
      ? `${award.attacks} ${award.attacks > 1 ? "attaques" : "attaque"}`
      : null,
    award.maxAdvantageSeconds >= 30
      ? `écart maximal ${formatRaceGap(award.maxAdvantageSeconds)}`
      : null,
  ].filter((fact): fact is string => Boolean(fact));
  return facts.slice(0, 4);
}

function formatRaceDistance(distanceKm: number) {
  return `${distanceKm.toLocaleString("fr-FR", {
    maximumFractionDigits: 1,
  })} km`;
}

function formatRaceGap(seconds: number) {
  const roundedSeconds = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(roundedSeconds / 60);
  const remainingSeconds = roundedSeconds % 60;
  return minutes > 0
    ? `${minutes}′${String(remainingSeconds).padStart(2, "0")}″`
    : `${remainingSeconds}″`;
}

function RaceAnimators({
  participants,
  isStageRace,
}: {
  participants: OfficialAttackParticipant[];
  isStageRace: boolean;
}) {
  return (
    <section className="border-t border-[#315B3E]/12 bg-[#F3F8F5] px-5 py-6 sm:px-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[#278B70]">
            Attaquants enregistrés
          </p>
          <h3 className="mt-1 text-lg font-black text-[#0B302B]">
            Les animateurs de la course
          </h3>
        </div>
        <p className="max-w-xl text-xs font-semibold leading-5 text-[#688176]">
          Coureurs passés par une échappée ou un groupe de chasse pendant le live officiel.
        </p>
      </div>

      {participants.length > 0 ? (
        <ul className="mt-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {participants.map((participant) => (
            <li
              key={participant.riderId}
              className="rounded-2xl border border-[#315B3E]/12 bg-white px-4 py-3 shadow-sm"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <Link
                    href={`/jeu/coureurs/${participant.riderId}`}
                    className="block truncate text-sm font-black text-[#0B302B] hover:text-[#176951] hover:underline"
                  >
                    {participant.riderName}
                  </Link>
                  <TeamHistoryName
                    teamId={participant.teamId}
                    teamProfileId={participant.teamProfileId}
                    teamName={participant.teamName}
                    className="mt-0.5 block truncate text-xs font-bold text-[#688176]"
                    linkClassName="hover:text-[#176951] hover:underline"
                  />
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[9px] font-black uppercase tracking-wide ${
                    participant.participationType === "breakaway"
                      ? "bg-[#F2C94C]/20 text-[#7B5A00]"
                      : "bg-[#7D5BB1]/12 text-[#684397]"
                  }`}
                >
                  {participant.participationType === "breakaway"
                    ? "Échappée"
                    : "Chasse"}
                </span>
              </div>
              {isStageRace ? (
                <p className="mt-2 text-[10px] font-extrabold uppercase tracking-wide text-[#8A9D96]">
                  {participant.stageNumbers.length > 1 ? "Étapes" : "Étape"}{" "}
                  {participant.stageNumbers.join(", ")}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 rounded-xl border border-dashed border-[#315B3E]/20 bg-white px-4 py-4 text-sm font-semibold text-[#688176]">
          Aucun attaquant n’a été enregistré sur cette course.
        </p>
      )}
    </section>
  );
}

function RiderResultsTable({
  results,
  classification,
  showTimeBonus,
}: {
  results: OfficialRiderResult[];
  classification: ClassificationKey;
  showTimeBonus: boolean;
}) {
  const [visibleCount, setVisibleCount] = useState(40);
  const visibleResults = results.slice(0, visibleCount);
  const showTourWear = (classification === "stage" || classification === "general") &&
    results.some((result) => result.tourWear);

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] border-collapse text-left">
        <thead>
          <tr className="border-b border-[#315B3E]/12 bg-white text-[10px] font-black uppercase tracking-[0.16em] text-[#688176]">
            <th className="w-20 px-5 py-4 sm:px-7">Pos.</th>
            <th className="px-4 py-4">Coureur</th>
            {showTourWear ? <th className="px-4 py-4 text-right">Usure</th> : null}
            <th className="px-4 py-4">Équipe</th>
            <th className="px-4 py-4">Temps / écart</th>
            {(classification === "stage" || classification === "mountain" || classification === "sprint") ? (
              <th className="px-4 py-4 text-right">Points annexes</th>
            ) : null}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#315B3E]/10">
          {visibleResults.map((result, index) => (
            <tr
              key={result.riderId}
              className={`${result.rank !== null && result.rank <= 3 ? "bg-[#F7FAF0]" : "bg-white"} transition hover:bg-[#EEF7F2]`}
            >
              <td className="px-5 py-4 sm:px-7">
                <Rank rank={result.rank} />
              </td>
              <td className="px-4 py-4">
                <div className="flex items-center gap-1">
                <Link
                  href={`/jeu/coureurs/${result.riderId}`}
                  className="font-black text-[#0B302B] hover:text-[#176951] hover:underline"
                >
                  {result.riderName}
                </Link>
                {classification === "stage" && result.stageEquipmentSnapshot && result.status !== "did_not_start" ? (
                  <RaceStageEquipmentBadge riderName={result.riderName} snapshot={result.stageEquipmentSnapshot} />
                ) : null}
                {result.status !== "finished" ? (
                  <span className="ml-2 rounded-full bg-[#A33A3A]/10 px-2 py-1 text-[9px] font-black uppercase text-[#A33A3A]">
                    {result.abandonmentReason === "tour_wear" ? "Abandon sur usure" : statusLabel(result.status)}
                  </span>
                ) : null}
                </div>
              </td>
              {showTourWear ? (
                <td className={`whitespace-nowrap px-4 py-4 text-right text-xs font-black tabular-nums ${(result.tourWear?.value ?? 0) >= 80 ? "text-[#A62B3D]" : "text-[#48665F]"}`}>
                  {result.tourWear ? formatTourWear(result.tourWear) : "—"}
                </td>
              ) : null}
              <td className="px-4 py-4">
                <TeamHistoryName
                  teamId={result.teamId}
                  teamProfileId={result.teamProfileId}
                  teamName={result.teamName}
                  className="text-sm font-bold text-[#48665F]"
                  linkClassName="hover:text-[#176951] hover:underline"
                />
              </td>
              <td className="px-4 py-4 font-mono text-sm font-black text-[#173E35]">
                <span className="block">
                  {formatResultTime(result, results[index - 1])}
                </span>
                {showTimeBonus && (result.timeBonusSeconds ?? 0) > 0 ? (
                  <span className="mt-1 block font-sans text-[10px] font-black uppercase tracking-wide text-[#176951]">
                    Bonif. −{result.timeBonusSeconds} s
                  </span>
                ) : null}
              </td>
              {(classification === "stage" || classification === "mountain" || classification === "sprint") ? (
                <td className="px-4 py-4 text-right text-xs font-black text-[#176951]">
                  {formatSecondaryPoints(result, classification)}
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
      {results.length === 0 ? (
        <p className="px-6 py-12 text-center text-sm font-bold text-[#688176]">
          Ce classement ne contient encore aucun résultat.
        </p>
      ) : null}
      {visibleCount < results.length ? (
        <div className="sticky left-0 flex justify-center border-t border-[#315B3E]/10 bg-[#F5F9F7] px-5 py-4">
          <button
            type="button"
            onClick={() =>
              setVisibleCount((current) =>
                Math.min(results.length, current + 40),
              )
            }
            className="min-h-10 rounded-xl bg-[#176951] px-5 text-xs font-black text-white transition hover:bg-[#0F5845]"
          >
            Afficher les {Math.min(40, results.length - visibleCount)} suivants
          </button>
        </div>
      ) : null}
    </div>
  );
}

function TeamResultsTable({
  classification,
}: {
  classification: OfficialSecondaryClassification;
}) {
  const winnerTime = classification.teams[0]?.totalTimeMs ?? 0;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[620px] border-collapse text-left">
        <thead>
          <tr className="border-b border-[#315B3E]/12 text-[10px] font-black uppercase tracking-[0.16em] text-[#688176]">
            <th className="w-20 px-5 py-4 sm:px-7">Pos.</th>
            <th className="px-4 py-4">Équipe</th>
            <th className="px-4 py-4">Temps moyen pondéré</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#315B3E]/10">
          {classification.teams.map((team) => (
            <tr key={team.teamId} className="bg-white hover:bg-[#EEF7F2]">
              <td className="px-5 py-4 sm:px-7"><Rank rank={team.rank} /></td>
              <td className="px-4 py-4">
                <TeamHistoryName
                  teamId={team.teamId}
                  teamProfileId={team.teamProfileId}
                  teamName={team.teamName}
                  className="font-black text-[#0B302B]"
                  linkClassName="hover:text-[#176951] hover:underline"
                />
              </td>
              <td className="px-4 py-4 font-mono text-sm font-black text-[#173E35]">
                {team.rank === 1
                  ? formatDuration(team.totalTimeMs)
                  : formatGap(team.totalTimeMs - winnerTime)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Rank({ rank }: { rank: number | null }) {
  if (rank === null) return <span className="text-xs font-black text-[#A33A3A]">ABD</span>;
  const tone = rank === 1 ? "bg-[#F2C94C] text-[#382E00]" : rank === 2 ? "bg-[#DDE5E2] text-[#173E35]" : rank === 3 ? "bg-[#D7A36A]/25 text-[#734719]" : "bg-[#176951]/10 text-[#176951]";
  return <span className={`inline-grid h-8 min-w-8 place-items-center rounded-full px-2 text-xs font-black ${tone}`}>{rank}</span>;
}

function TeamHistoryName({
  teamId,
  teamProfileId,
  teamName,
  className,
  linkClassName,
}: {
  teamId: string;
  teamProfileId?: string | null;
  teamName: string;
  className: string;
  linkClassName: string;
}) {
  const resolvedTeamProfileId =
    teamProfileId === undefined ? teamId : teamProfileId;

  if (resolvedTeamProfileId === null) {
    return <span className={className}>{teamName}</span>;
  }

  return (
    <Link
      href={`/jeu/equipes/${resolvedTeamProfileId}`}
      className={`${className} ${linkClassName}`}
    >
      {teamName}
    </Link>
  );
}

type OfficialResultStatusLike = OfficialRiderResult["status"];

function formatResultTime(
  result: OfficialRiderResult,
  previousResult: OfficialRiderResult | undefined
) {
  if (result.status !== "finished" || result.elapsedTimeMs === null) {
    return statusLabel(result.status);
  }
  if (result.rank === 1) return formatDuration(result.elapsedTimeMs);
  if (
    previousResult?.status === "finished" &&
    previousResult.elapsedTimeMs === result.elapsedTimeMs
  ) {
    return "MT";
  }
  return formatGap(result.gapToWinnerMs ?? 0);
}

function formatDuration(milliseconds: number) {
  const seconds = Math.max(0, Math.round(milliseconds / 1_000));
  const hours = Math.floor(seconds / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  const remainingSeconds = seconds % 60;
  return `${hours}h ${String(minutes).padStart(2, "0")}′ ${String(remainingSeconds).padStart(2, "0")}″`;
}

function formatGap(milliseconds: number) {
  const seconds = Math.max(0, Math.round(milliseconds / 1_000));
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return minutes > 0
    ? `+ ${minutes}′ ${String(remainingSeconds).padStart(2, "0")}″`
    : `+ ${remainingSeconds}″`;
}

function formatSecondaryPoints(
  result: OfficialRiderResult,
  classification: ClassificationKey
) {
  if (classification === "mountain") return `${result.mountainPoints} pts`;
  if (classification === "sprint") return `${result.sprintPoints} pts`;
  const points = [
    result.mountainPoints > 0 ? `${result.mountainPoints} GPM` : null,
    result.sprintPoints > 0 ? `${result.sprintPoints} SI` : null,
  ].filter(Boolean);
  return points.length > 0 ? points.join(" · ") : "—";
}

function statusLabel(status: OfficialResultStatusLike) {
  return {
    finished: "Classé",
    did_not_start: "Non-partant",
    did_not_finish: "Abandon",
    disqualified: "Disqualifié",
    outside_time_limit: "Hors délais",
    withdrawn: "Retiré",
  }[status];
}
