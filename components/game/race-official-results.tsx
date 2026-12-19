"use client";

import Link from "@/components/ui/app-link";
import { useId, useMemo, useState } from "react";
import styles from "./race-official-results.module.css";

import { RaceClassificationMenu, RACE_CLASSIFICATIONS, type RaceClassificationKey } from "@/components/game/race-classification-menu";
import { RaceCourseJournal } from "@/components/game/race-course-journal";
import type { TeamStageReport } from "@/lib/game/race-team-stage-report";
import { isSponsorRaceReportFinal, type SponsorRaceBrief } from "@/lib/game/sponsor-project";
import { PostRaceInterviewPanel } from "@/components/game/post-race-interview-panel";
import { RaceRewardDetails } from "@/components/game/race-reward-details";
import { RaceResultRiderAvatar, RaceResultTeamJersey } from "@/components/game/race-result-identity";
import { RaceStageEquipmentBadge } from "@/components/game/race-stage-equipment-badge";
import { RaceWeatherBadge } from "@/components/game/race-weather-overlay";
import type { RaceWeather } from "@/lib/game/race-weather";
import { getRaceProfileLabel, type RaceCalendarEdition } from "@/lib/game/race-calendar";
import type { RaceCourseJournalEntry } from "@/lib/game/race-course-journal";
import { formatTourWear } from "@/lib/game/race-rider-condition";
import { buildRaceResultIdentityDirectory, type RaceResultIdentityDirectory, type RaceResultRiderIdentity } from "@/lib/game/race-result-identity";
import type { TourWear } from "@/lib/game/tour-wear";
import type { PostRaceInterviewSnapshot } from "@/lib/game/post-race-interview";
import type {
  OfficialAttackParticipant,
  OfficialCombativityAward,
  OfficialRaceEditionResults,
  OfficialRiderResult,
  OfficialSecondaryClassification,
} from "@/lib/game/race-results";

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
  resultIdentity,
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
  initialClassification?: RaceClassificationKey;
  resultIdentity?: RaceResultIdentityDirectory;
}) {
  const resultId = useId();
  const isStageRace = edition.raceFormat === "stage_race";
  const stage = edition.stages.find(({ id }) => id === selectedStageId);
  const stageClassification = officialResults.stages.find(
    (stage) => stage.stageId === selectedStageId
  );
  const availableTabs = (Object.keys(RACE_CLASSIFICATIONS) as RaceClassificationKey[]).filter((tab) =>
    tab === "stage" ? Boolean(stageClassification)
      : tab === "general" ? isStageRace && officialResults.general.length > 0
      : officialResults.secondary.some(({ type }) => type === tab),
  );
  const [activeTab, setActiveTab] = useState<RaceClassificationKey>(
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
  const winningTeam = resolvedTab === "team" ? secondary?.teams.find((team) => team.rank === 1) : null;
  const leader = winner ?? winningTeam;
  const activeClassification = RACE_CLASSIFICATIONS[resolvedTab];
  const classificationLabel = resolvedTab === "stage" && !isStageRace ? "Classement" : activeClassification.label;
  const leaderMetric = winningTeam ? formatDuration(winningTeam.totalTimeMs)
    : winner && (resolvedTab === "mountain" || resolvedTab === "sprint") ? formatSecondaryPoints(winner, resolvedTab)
    : winner?.elapsedTimeMs != null ? formatDuration(winner.elapsedTimeMs) : null;
  const stageNumber = stage?.stageNumber ?? stageClassification?.stageNumber;
  const showCombativity = (officialResults.combativityAwards ?? []).some((award) =>
    award.scope === "race" || award.stageId === selectedStageId,
  );
  const showTabs = availableTabs.length > 1;
  const riderIdentities = useMemo(() => buildRaceResultIdentityDirectory({
    riders: resultIdentity ? Object.values(resultIdentity) : [],
    fallbackRiders: edition.engagedRiders,
  }), [edition.engagedRiders, resultIdentity]);
  const teamIdentities = useMemo(() => {
    const teams = new Map<string, RaceResultRiderIdentity>();
    for (const source of [resultIdentity, riderIdentities]) {
      for (const rider of Object.values(source ?? {})) {
        const existing = teams.get(rider.teamId);
        if (!existing || (!existing.teamJersey && rider.teamJersey) ||
            (existing.teamJersey?.status === "sponsored" && !existing.teamJersey.imagePath &&
              rider.teamJersey?.status === "sponsored" && rider.teamJersey.imagePath)) {
          teams.set(rider.teamId, rider);
        }
      }
    }
    return teams;
  }, [resultIdentity, riderIdentities]);
  const leaderIdentity = winner ? getResultRiderIdentity(riderIdentities, winner) : winningTeam ? teamIdentities.get(winningTeam.teamId) : undefined;
  const [onlyMine, setOnlyMine] = useState(false);
  const ownRiders = useMemo(() => new Set([
    ...(edition.currentTeamRiderIds ?? []),
    ...(teamStageReport?.riders.map(({ result }) => result.riderId) ?? []),
  ]), [edition.currentTeamRiderIds, teamStageReport]);
  const myResults = riderResults.filter(({ riderId }) => ownRiders.has(riderId));
  const filtered = onlyMine && myResults.length > 0;

  return (
    <section className="@container min-w-0 overflow-hidden rounded-[1.65rem] border border-[#315B3E]/20 bg-white shadow-[0_20px_56px_rgba(19,60,46,0.12)]">
      <header className="relative isolate overflow-hidden bg-[radial-gradient(ellipse_at_90%_10%,#245848_0%,#0F352E_45%,#091C18_100%)] p-4 text-white sm:px-6 sm:py-5">
        <div aria-hidden="true" className="pointer-events-none absolute -right-14 -top-20 -z-10 h-80 w-80 rotate-[-18deg] bg-[repeating-linear-gradient(90deg,transparent_0_16px,rgba(228,243,235,.09)_16px_17px)]" />
        <div className="grid items-center gap-3 @min-[42rem]:grid-cols-[minmax(0,1fr)_minmax(16rem,19rem)] @min-[42rem]:gap-6">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.18em] text-[#A6E5CF]">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#79D2B9] shadow-[0_0_12px_#79D2B9]" />
              Résultats officiels
            </p>
            <h2 className="mt-2 text-[clamp(1.55rem,4vw,2.4rem)] font-black leading-[1.06] tracking-tight">
              {edition.name}
            </h2>
            {isStageRace && stageNumber ? (
              <p className="mt-2 text-sm font-semibold text-[#C2DDD1]">Étape {stageNumber} · {stageClassification?.stageName ?? stage?.name}</p>
            ) : null}
            {stage ? (
              <p className="mt-1 text-xs font-bold tabular-nums text-[#AFC6BB]">{getRaceProfileLabel(stage)} · {formatRaceDistance(stage.distanceKm)}</p>
            ) : null}
            {weather ? (
              <div data-race-results-weather={weather.condition} className="mt-2 flex flex-wrap items-center gap-2">
                <p className="sr-only text-[10px] font-bold text-[#BED6CA] @min-[58rem]:not-sr-only">
                  {edition.raceFormat === "stage_race" && stageClassification
                    ? `Météo de l’étape ${stageClassification.stageNumber}`
                    : "Météo de la course"}
                </p>
                <div className="flex max-w-full">
                  <RaceWeatherBadge weather={weather} />
                </div>
              </div>
            ) : null}
          </div>
          {leader ? (
            <div className="flex min-w-0 items-center justify-between gap-2 rounded-2xl border border-white/15 border-l-[3px] bg-[#0A241F]/75 p-2.5 shadow-[0_12px_25px_rgba(5,19,15,.3)] @min-[42rem]:block @min-[42rem]:p-3.5" style={{ borderLeftColor: activeClassification.accent }}>
              <div className="flex min-w-0 items-center gap-2.5">
                {winner ? <RaceResultRiderAvatar identity={leaderIdentity} riderId={winner.riderId} riderName={winner.riderName} className="h-12 w-12 shrink-0 rounded-full bg-[#DDECE4] ring-2 ring-white/15" />
                  : leaderIdentity ? <RaceResultTeamJersey identity={leaderIdentity} teamName={leader.teamName} className="h-11 w-11" /> : null}
                <div className="min-w-0">
                  <p className="text-[9px] font-black uppercase tracking-wide @min-[42rem]:text-[10px] @min-[42rem]:tracking-[0.14em]" style={{ color: activeClassification.accent }}>En tête du classement</p>
                  {winner ? (
                    <Link href={`/jeu/coureurs/${winner.riderId}`} prefetch={false} className="mt-0.5 block text-sm font-black leading-tight text-white hover:underline @min-[42rem]:text-lg">
                      {winner.riderName}
                    </Link>
                  ) : (
                    <TeamHistoryName {...leader} className="mt-1 block text-lg font-black leading-tight text-white" linkClassName="hover:underline" />
                  )}
                  {winner ? <div className="mt-1 flex items-center gap-1.5">
                    {leaderIdentity ? <RaceResultTeamJersey identity={leaderIdentity} teamName={winner.teamName} className="h-6 w-5" /> : null}
                    <TeamHistoryName {...winner} className="text-xs font-bold text-[#BFDBCF]" linkClassName="hover:text-white" />
                  </div> : null}
                </div>
              </div>
              {leaderMetric ? <p className="shrink-0 text-right text-xs font-black tabular-nums text-white @min-[42rem]:mt-2.5 @min-[42rem]:border-t @min-[42rem]:border-white/15 @min-[42rem]:pt-2 @min-[42rem]:text-sm">{leaderMetric}</p> : null}
            </div>
          ) : null}
        </div>
        <RaceRewardDetails
          edition={edition}
          gameYear={gameYear}
          tone="dark"
          compact
          className="mt-3"
        />
      </header>

      <RaceCourseJournal key={selectedStageId} entries={courseJournal} teamReport={teamStageReport}
        sponsorRaceBrief={teamStageReport && isSponsorRaceReportFinal(edition, officialResults, selectedStageId) ? sponsorRaceBrief : null} />

      <RaceClassificationMenu
        tabs={availableTabs}
        active={resolvedTab}
        id={resultId}
        stageNumber={stageNumber}
        isStageRace={isStageRace}
        onSelect={(tab) => {
          if (tab !== resolvedTab) setOnlyMine(false);
          setActiveTab(tab);
        }}
      />
      <div
        id={`${resultId}-panel`}
        role={showTabs ? "tabpanel" : "region"}
        tabIndex={showTabs ? 0 : undefined}
        aria-label={showTabs ? undefined : "Classements de la course"}
        aria-labelledby={showTabs ? `${resultId}-${resolvedTab}` : undefined}
      >
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 py-2.5 sm:px-6">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h3 className="flex items-center gap-2 text-base font-black leading-tight text-[#0B302B] sm:text-xl">
              <span aria-hidden="true" className="h-5 w-1 rounded-full" style={{ backgroundColor: activeClassification.accent }} />
              {classificationLabel}
            </h3>
            {resolvedTab === "general" && officialResults.generalIsProvisional ? (
              <span className="rounded-full bg-[#FAEFCC] px-2.5 py-1 text-[10px] font-black uppercase tracking-wide text-[#725200]">Provisoire</span>
            ) : null}
          </div>
          {showCombativity || postRaceInterview || myResults.length > 0 ? <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-[#176951]">
            {myResults.length > 0 ? (
              <button type="button" aria-pressed={filtered} onClick={() => setOnlyMine(!filtered)}
                className="flex min-h-9 items-center gap-2 rounded-full border border-[#176951]/25 bg-[#EDF7F3] px-3 text-[11px] font-black transition-colors hover:border-[#176951] aria-pressed:bg-[#176951] aria-pressed:text-white">
                Mes coureurs <span className="tabular-nums">{myResults.length}</span>
              </button>
            ) : null}
            {showCombativity ? <a href={`#${resultId}-combativity`} className="underline decoration-[#176951]/30 underline-offset-4 hover:decoration-current">Combativité</a> : null}
            {postRaceInterview ? <a href={`#${resultId}-interview`} className="underline decoration-[#176951]/30 underline-offset-4 hover:decoration-current">Zone mixte</a> : null}
          </div> : null}
        </div>
        {resolvedTab === "team" && secondary ? (
          <TeamResultsTable classification={secondary} teamIdentities={teamIdentities} />
        ) : (
          <RiderResultsTable
            key={`${selectedStageId}-${resolvedTab}`}
            results={filtered ? myResults : riderResults}
            leader={winner}
            filtered={filtered}
            ownRiders={ownRiders}
            classification={resolvedTab}
            riderIdentities={riderIdentities}
            showTimeBonus={isStageRace && resolvedTab === "stage"}
          />
        )}
      </div>
      {showCombativity ? <div id={`${resultId}-combativity`} className="scroll-mt-24">
        <CombativityTrophies awards={officialResults.combativityAwards ?? []} selectedStageId={selectedStageId} isStageRace={isStageRace} />
      </div> : null}
      {postRaceInterview ? <div id={`${resultId}-interview`} className="scroll-mt-24">
        <PostRaceInterviewPanel initialInterview={postRaceInterview} />
      </div> : null}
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

function getResultRiderIdentity(identities: RaceResultIdentityDirectory, result: OfficialRiderResult) {
  const identity = identities[result.riderId];
  return identity?.teamId === result.teamId ? identity : undefined;
}

function RiderResultsTable({
  results,
  leader,
  filtered,
  ownRiders,
  classification,
  showTimeBonus,
  riderIdentities,
}: {
  results: OfficialRiderResult[];
  leader: OfficialRiderResult | null;
  filtered: boolean;
  ownRiders: ReadonlySet<string>;
  classification: RaceClassificationKey;
  showTimeBonus: boolean;
  riderIdentities: RaceResultIdentityDirectory;
}) {
  const [visibleCount, setVisibleCount] = useState(40);
  const visibleResults = results.slice(0, visibleCount);
  const showTourWear = (classification === "stage" || classification === "general") &&
    results.some((result) => result.tourWear);
  const isPointsClassification = classification === "mountain" || classification === "sprint";
  const pointsKey = classification === "mountain" ? "mountainPoints" : "sprintPoints";

  return (
    <div className="overflow-x-auto">
      <table className={`${styles.riders} w-full border-collapse text-left`}>
        <thead>
          <tr className="border-y border-[#DDE9E2] bg-[#F3F8F5] text-[10px] font-black uppercase tracking-wide text-[#526F63]">
            <th scope="col" className="w-12 px-2.5 py-3 text-center sm:w-16 sm:px-4">Pos.</th>
            <th scope="col" className="min-w-36 px-2 py-3 sm:px-4">Coureur</th>
            {isPointsClassification ? (
              <>
                <th scope="col" className="px-2.5 py-3 text-right sm:px-4">Points</th>
                <th scope="col" className={`${styles.extra} px-2.5 py-3 text-right sm:px-4`}>Écart</th>
              </>
            ) : <th scope="col" className="whitespace-nowrap px-2.5 py-3 text-right sm:px-4">Temps / écart</th>}
            {classification === "stage" ? <th scope="col" className={`${styles.extra} px-2.5 py-3 text-right sm:px-4`}>Points annexes</th> : null}
            {showTourWear ? <th scope="col" className={`${styles.extra} px-3 py-3 text-right sm:px-5`}>Usure</th> : null}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#315B3E]/10">
          {visibleResults.map((result, index) => {
            const identity = getResultRiderIdentity(riderIdentities, result);
            const own = ownRiders.has(result.riderId);
            const gap = isPointsClassification && leader ? leader[pointsKey] - result[pointsKey] : null;
            return (
              <tr
                key={result.riderId}
                className={`${result.rank === 1 ? "bg-[#FFFAEB]" : own ? "bg-[#EDF8F2]" : "bg-white even:bg-[#F9FCFA]"} ${own ? "shadow-[inset_3px_0_#278B70]" : ""} transition-colors hover:bg-[#EAF5EF]`}
              >
                <td className="px-2.5 py-2.5 text-center sm:px-4">
                  <Rank rank={result.rank} />
                </td>
                <td className="px-2 py-2.5 sm:px-4">
                  <div className={styles.riderIdentity}>
                    <RaceResultRiderAvatar identity={identity} riderId={result.riderId} riderName={result.riderName} className="h-7 w-7 shrink-0 rounded-full bg-[#E4EFE8] ring-1 ring-[#315B3E]/15 sm:h-8 sm:w-8" />
                    <div className="col-start-2 col-end-4 row-start-1 flex min-w-0 flex-wrap items-center gap-1.5 @min-[40rem]:col-start-3">
                      <Link href={`/jeu/coureurs/${result.riderId}`} prefetch={false} className="text-[13px] font-black leading-snug text-[#0B302B] hover:text-[#176951] hover:underline sm:text-sm">
                        {result.riderName}
                      </Link>
                      {classification === "stage" && result.stageEquipmentSnapshot && result.status !== "did_not_start" ? (
                        <RaceStageEquipmentBadge riderName={result.riderName} snapshot={result.stageEquipmentSnapshot} />
                      ) : null}
                    </div>
                    {identity ? <RaceResultTeamJersey identity={identity} teamName={result.teamName} className="col-start-2 row-start-2 h-6 w-5 @min-[40rem]:row-span-2 @min-[40rem]:row-start-1 @min-[40rem]:h-10 @min-[40rem]:w-8" /> : null}
                    <TeamHistoryName {...result} className="col-start-3 row-start-2 min-w-0 text-[11px] font-semibold leading-tight text-[#557368] sm:text-xs" linkClassName="hover:text-[#176951] hover:underline" />
                    {result.status !== "finished" && result.abandonmentReason === "tour_wear" ? (
                      <span className="col-start-2 col-end-4 text-[10px] font-bold text-[#9A3443] @min-[40rem]:col-start-3">Abandon sur usure</span>
                    ) : null}
                  </div>
                </td>
                {isPointsClassification ? (
                  <>
                    <td className="whitespace-nowrap px-2.5 py-2.5 text-right text-sm font-black tabular-nums text-[#176951] sm:px-4">
                      {formatSecondaryPoints(result, classification)}
                    </td>
                    <td className={`${styles.gap} whitespace-nowrap px-2.5 py-2.5 text-right text-xs font-bold tabular-nums text-[#557368] sm:px-4`}>
                      {gap === null || result.rank === 1 ? "—" : `${gap > 0 ? "−" : ""}${gap} pts`}
                    </td>
                  </>
                ) : (
                  <td className="whitespace-nowrap px-2.5 py-2.5 text-right text-xs font-black tabular-nums text-[#173E35] sm:px-4 sm:text-sm">
                    <span className="block">
                      {formatResultTime(result, filtered ? undefined : results[index - 1])}
                    </span>
                    {showTimeBonus && (result.timeBonusSeconds ?? 0) > 0 ? (
                      <span className="mt-1 block font-sans text-[10px] font-black uppercase tracking-wide text-[#176951]">
                        Bonif. −{result.timeBonusSeconds} s
                      </span>
                    ) : null}
                  </td>
                )}
                {classification === "stage" ? (
                  <td className={`${styles.points} px-2.5 py-2.5 text-right text-xs font-bold tabular-nums text-[#557368] sm:px-4`}>
                    {formatSecondaryPoints(result, classification)}
                  </td>
                ) : null}
                {showTourWear ? (
                  <td className={`${styles.wear} min-w-25 px-3 py-2.5 text-right sm:min-w-32 sm:px-5`}>
                    <span className="hidden @max-[40rem]:block">Usure</span>
                    {result.tourWear ? <TourWearGauge wear={result.tourWear} /> : <span className="text-xs text-[#688176]">—</span>}
                  </td>
                ) : null}
              </tr>
            );
          })}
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

function TourWearGauge({ wear }: { wear: TourWear }) {
  const label = formatTourWear(wear);
  const measuredValue = Math.min(wear.limit, Math.max(0, wear.value));
  return (
    <div
      role="meter"
      aria-label="Usure"
      aria-valuemin={0}
      aria-valuemax={wear.limit}
      aria-valuenow={measuredValue}
      aria-valuetext={label}
      data-tour-wear-gauge=""
      className="ml-auto grid max-w-24 gap-1.5 whitespace-nowrap text-[10px] font-bold leading-none tabular-nums text-[#843A45]"
    >
      <span>{label}</span>
      <span aria-hidden="true" className="h-1.5 w-full overflow-hidden rounded-full bg-[#F3DFE1]">
        <span className="block h-full rounded-full bg-[linear-gradient(90deg,#F0A29A,#BC354C)]" style={{ width: `${(measuredValue / wear.limit) * 100}%` }} />
      </span>
    </div>
  );
}

function TeamResultsTable({
  classification,
  teamIdentities,
}: {
  classification: OfficialSecondaryClassification;
  teamIdentities: ReadonlyMap<string, RaceResultRiderIdentity>;
}) {
  const winnerTime = classification.teams[0]?.totalTimeMs ?? 0;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-y border-[#DDE9E2] bg-[#F3F8F5] text-[10px] font-black uppercase tracking-wide text-[#526F63]">
            <th scope="col" className="w-12 px-2.5 py-3 text-center sm:w-16 sm:px-4">Pos.</th>
            <th scope="col" className="px-2 py-3 sm:px-4">Équipe</th>
            <th scope="col" className="px-3 py-3 text-right sm:px-6">Temps moyen pondéré</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#315B3E]/10">
          {classification.teams.map((team) => (
            <tr key={team.teamId} className={`${team.rank === 1 ? "bg-[#FFFAEB]" : "bg-white even:bg-[#F9FCFA]"} hover:bg-[#EAF5EF]`}>
              <td className="px-2.5 py-2.5 text-center sm:px-4"><Rank rank={team.rank} /></td>
              <td className="px-2 py-2.5 sm:px-4">
                <div className="flex items-center gap-2.5">
                  {teamIdentities.has(team.teamId) ? <RaceResultTeamJersey identity={teamIdentities.get(team.teamId)} teamName={team.teamName} className="h-10 w-8" /> : null}
                  <TeamHistoryName {...team} className="text-sm font-black text-[#0B302B]" linkClassName="hover:text-[#176951] hover:underline" />
                </div>
              </td>
              <td className="whitespace-nowrap px-3 py-2.5 text-right text-sm font-black tabular-nums text-[#173E35] sm:px-6">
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
      prefetch={false}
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
  classification: RaceClassificationKey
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
