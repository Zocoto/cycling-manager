"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

import Link from "@/components/ui/app-link";
import {
  buildDevelopmentRaceDisplaySegments,
  DEVELOPMENT_RACE_PROFILE_LABELS,
  getDevelopmentMixedProfileDetail,
} from "@/lib/game/development-race-profile";
import { getJuniorRacePreparationHref } from "@/lib/game/junior-race-preparation";
import { FIRST_FIVE_WEEK_SEASON, gameSeasonDayCount } from "@/lib/game/season-clock";
import type {
  DevelopmentRace,
  DevelopmentRaceStage,
  DevelopmentTeamOverview,
} from "@/services/development-team";
import {
  DevelopmentRaceRegistrationEditor,
  useDevelopmentRaceRegistrationDrafts,
} from "./development-race-registration-editor";
import { DevelopmentRaceSelectionForm } from "./development-race-selection-form";
import { RaceStageProfile } from "./race-stage-profile";

type CalendarOverview = Pick<
  DevelopmentTeamOverview,
  "gameYear" | "currentDayNumber" | "team" | "races" | "roster"
>;

function subscribeToHash(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

function overlapsWeek(race: DevelopmentRace, week: number) {
  return race.startDayNumber <= week * 7 && race.endDayNumber > (week - 1) * 7;
}

export function DevelopmentCalendar({
  overview,
  initialWeek,
}: {
  overview: CalendarOverview;
  initialWeek?: number;
}) {
  const automaticRaceEditionIds = overview.races
    .filter((race) => race.canRegister && race.competitionType === "open" && !race.registration)
    .map((race) => race.id);

  return (
    <DevelopmentRaceRegistrationEditor
      automaticRaceEditionIds={automaticRaceEditionIds}
      internationalLink={(
        <Link
          href="/jeu/championnats-internationaux/juniors"
          className="inline-flex min-h-11 items-center gap-1 px-2 text-xs font-bold text-[#176951] hover:underline"
        >
          Sélections internationales <span aria-hidden="true">→</span>
        </Link>
      )}
    >
      <WeeklyProgram overview={overview} initialWeek={initialWeek} />
    </DevelopmentRaceRegistrationEditor>
  );
}

function WeeklyProgram({ overview, initialWeek }: { overview: CalendarOverview; initialWeek?: number }) {
  const { drafts } = useDevelopmentRaceRegistrationDrafts();
  const { currentDayNumber, gameYear, races } = overview;
  const weekCount = gameSeasonDayCount(gameYear) / 7;
  const currentWeek = Math.min(weekCount, Math.max(1, Math.ceil(currentDayNumber / 7)));
  const [pickedWeek, setPickedWeek] = useState<number>();
  const requested = pickedWeek ?? initialWeek ?? currentWeek;
  const week = Number.isInteger(requested) && requested > 0 && requested <= weekCount ? requested : currentWeek;
  // Dashboard reminders can target an edition several weeks after the current day.
  const hash = useSyncExternalStore(subscribeToHash, () => window.location.hash, () => "");
  const target = races.find((race) => hash === "#dev-race-" + race.id);
  const selectedWeek = target && !overlapsWeek(target, week) ? Math.ceil(target.startDayNumber / 7) : week;

  useEffect(() => {
    if (target) document.getElementById("dev-race-" + target.id)?.scrollIntoView({ block: "start" });
  }, [target]);

  function pickWeek(next: number) {
    const url = new URL(window.location.href);
    url.searchParams.set("semaine", String(next));
    url.hash = "";
    window.history.replaceState(null, "", url);
    if (hash) window.dispatchEvent(new Event("hashchange"));
    setPickedWeek(next);
  }

  const firstDay = selectedWeek * 7 - 6;
  const weekRaces = races.filter((race) => overlapsWeek(race, selectedWeek));
  const nextOpen = weekRaces.find((race) => race.canRegister && !race.registration && !drafts[race.id]);
  const nextRace = races.find((race) => race.startDayNumber > selectedWeek * 7);
  const weekDays = Array.from({ length: 7 }, (_, index) => firstDay + index);

  return (
    <section aria-label="Calendrier U19">
      <div role="group" aria-label="Semaines de la saison" className="mb-3 grid auto-cols-fr grid-flow-col gap-1 sm:gap-2">
        {Array.from({ length: weekCount }, (_, index) => {
          const number = index + 1;
          const changed = races.filter((race) => drafts[race.id] && overlapsWeek(race, number));
          const incomplete = changed.some((race) => !drafts[race.id].complete);
          return (
            <button
              type="button"
              key={number}
              aria-pressed={selectedWeek === number}
              aria-current={currentWeek === number ? "date" : undefined}
              onClick={() => pickWeek(number)}
              className={"relative min-h-12 min-w-0 rounded-xl px-0.5 py-2 text-center text-xs font-black transition sm:text-sm " + (
                selectedWeek === number
                  ? "bg-[#176951] text-white shadow-sm"
                  : "bg-[#EEF4EF] text-[#315B4B] hover:bg-[#DBECE3] aria-[current=date]:inset-ring-2 aria-[current=date]:inset-ring-[#176951]"
              )}
            >
              <span className="sr-only sm:not-sr-only">Semaine </span><span aria-hidden="true" className="sm:hidden">Sem. </span>{number}
              <span className="mt-0.5 block text-[10px] font-semibold tabular-nums sm:text-xs">
                J{number * 7 - 6}–{number * 7}
              </span>
              {changed.length > 0 ? (
                <span className="absolute -top-1 -right-0.5 flex size-4 items-center justify-center rounded-full bg-[#F2C94C] text-[10px] font-black text-[#0B302B]">
                  <span className="sr-only">{incomplete ? "Sélection incomplète" : "Sélection modifiée"}</span>
                  <span aria-hidden="true">{incomplete ? "!" : "✓"}</span>
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      <div className="divide-y divide-[#315B3E]/10 overflow-hidden rounded-2xl border border-[#315B3E]/15 bg-white shadow-sm">
        {weekRaces.length === 0 ? (
          <div className="px-4 py-6 text-center">
            <p className="text-sm font-bold text-[#183F37]">
              {selectedWeek === 1 ? "Composition de l’effectif jusqu’à la fin de J7" : "Aucune épreuve cette semaine."}
            </p>
            {nextRace ? (
              <button
                type="button"
                onClick={() => pickWeek(Math.ceil(nextRace.startDayNumber / 7))}
                className="mt-2 min-h-11 rounded-xl bg-[#E5F4ED] px-4 text-xs font-black text-[#176951] hover:bg-[#D3EBE1]"
              >
                Prochain départ · J{nextRace.startDayNumber} →
              </button>
            ) : null}
          </div>
        ) : weekDays.flatMap((day) => {
          const starts = weekRaces.filter((race) => Math.max(firstDay, race.startDayNumber) === day);
          if (!starts.length) {
            if (weekRaces.some((race) => race.startDayNumber <= day && race.endDayNumber >= day)) return null;
            return (
              <div key={day} className="flex items-center gap-4 bg-[#F6F9F6] px-3 py-2.5 text-xs font-semibold text-[#60756E] sm:px-5">
                <span className="w-14 shrink-0 font-black tabular-nums text-[#315B4B]">J{day}</span>
                {day === 18 && gameYear >= FIRST_FIVE_WEEK_SEASON ? "Trêve de mi-saison" : "Repos des juniors"}
              </div>
            );
          }
          return starts.map((race) => (
            <CalendarRace
              key={race.id}
              race={race}
              overview={overview}
              week={selectedWeek}
              featured={race.id === nextOpen?.id || race.id === target?.id}
            />
          ));
        })}
      </div>
    </section>
  );
}

function CalendarRace({
  race,
  overview,
  week,
  featured,
}: {
  race: DevelopmentRace;
  overview: CalendarOverview;
  week: number;
  featured: boolean;
}) {
  const { drafts } = useDevelopmentRaceRegistrationDrafts();
  const { currentDayNumber, roster, team } = overview;
  const draft = drafts[race.id];
  const [editing, setEditing] = useState(Boolean(draft));
  const international = isJuniorFederationSelectionRace(race);
  const national = race.competitionType.startsWith("national_");
  const isTour = race.raceFormat === "stage_race";
  const canEdit = race.canRegister && !international && race.status === "planned";
  const registeredIds = race.registration?.riderIds ?? [];
  const registered = roster.filter((rider) => registeredIds.includes(rider.id));
  const nextStage = race.stages.find((stage) => stage.dayNumber > currentDayNumber);
  const canPrepare = race.status === "planned" && race.competitionType === "open" &&
    race.registration?.status === "registered";
  const result = race.bestOwnResult;
  const hasResults = race.status !== "cancelled" && (race.status === "completed" || race.publishedStageCount > 0 || !!result);
  const resultsHref = international
    ? "/jeu/resultats-juniors/" + encodeURIComponent(race.slug)
    : "/jeu/centre-de-formation?onglet=development&dev=resultats&course=" + encodeURIComponent(race.slug) + "&semaine=" + week + "#dev-results";
  const stage = race.stages[0];
  const mixed = getDevelopmentMixedProfileDetail(race);
  const championship = getChampionshipLabel(race);

  return (
    <article
      id={"dev-race-" + race.id}
      className={"scroll-mt-24 " + (featured ? "bg-gradient-to-br from-white via-white to-[#E8F4EA]" : "")}
    >
      <div className="grid grid-cols-[3.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1 px-3 py-3 sm:grid-cols-[3.5rem_minmax(0,1fr)_auto] sm:gap-x-4 sm:px-5 sm:py-4">
        <div className="self-start pt-0.5 text-xs font-black tabular-nums text-[#176951] sm:self-center">
          J{race.startDayNumber}{race.startDayNumber !== race.endDayNumber ? "–" + race.endDayNumber : ""}
          {!isTour && stage ? <MiniProfile stage={stage} /> : null}
        </div>
        <div className="min-w-0">
          <h3 className={"font-black tracking-tight text-[#183F37] " + (featured ? "text-lg sm:text-xl" : "text-[15px]")}>
            <span className={"fi fi-" + race.countryCode.toLowerCase() + " mr-2 rounded-sm text-sm"} aria-hidden="true" />
            {international ? <Link href={resultsHref} className="hover:underline">{race.name}</Link> : race.name}
          </h3>
          <p className="mt-0.5 text-xs font-semibold text-[#526C60]">
            {championship ? <span className="text-[#5A2D82]">{championship} · </span> : null}
            {race.locationName} · {isTour ? <>{race.stages.length} étapes</> : DEVELOPMENT_RACE_PROFILE_LABELS[race.profileType]}
            {!isTour && stage ? <> · {stage.distanceKm} km</> : null}
            {canEdit ? <> · Clôture fin J{race.startDayNumber - 1}</> : null}
          </p>
          {!isTour && mixed && canEdit ? <p className="mt-1 text-[11px] font-semibold text-[#176951]">{mixed}</p> : null}
          {draft ? (
            <p className="mt-1 text-xs font-bold text-[#875313]">{draft.complete ? "Sélection modifiée" : "Sélection incomplète"}</p>
          ) : null}
        </div>
        <div className="col-start-2 flex min-w-0 flex-wrap items-center gap-2 sm:col-start-3 sm:max-w-72 sm:justify-end">
          {!canEdit && race.status !== "completed" ? (
            <DevelopmentRaceStatus race={race} currentDayNumber={currentDayNumber} registeredCount={registered.length} />
          ) : null}
          {hasResults ? (
            <Link href={resultsHref} className="inline-flex min-h-11 items-center gap-1.5 text-xs font-black text-[#176951] hover:underline">
              {result ? (
                <span>
                  {result.scope === "stage" ? <>Étape {result.stageNumber} · </> : isTour ? "Général · " : null}
                  {result.rank}{result.rank === 1 ? "er" : "e"} · {result.riderName}
                </span>
              ) : "Voir les résultats"}
              <span aria-hidden="true">→</span>
            </Link>
          ) : null}
          {canPrepare && nextStage ? (
            <Link
              href={getJuniorRacePreparationHref({ slug: race.slug, stageNumber: nextStage.number })}
              className="inline-flex min-h-11 items-center rounded-xl bg-[#176951] px-3 py-2 text-xs font-black text-white hover:bg-[#0B302B]"
            >
              {isTour ? "Préparer l’étape" : "Préparer la course"}
            </Link>
          ) : null}
          {canEdit ? (
            <button
              type="button"
              aria-expanded={editing}
              onClick={() => setEditing(!editing)}
              className={"min-h-11 rounded-xl px-3 py-2 text-xs font-black transition " + (
                featured && !race.registration && !draft
                  ? "bg-[#176951] text-white hover:bg-[#0B302B]"
                  : "bg-[#E5F4ED] text-[#176951] hover:bg-[#D4E9DE]"
              )}
            >
              {editing ? "Fermer" : race.registration || draft ? "Modifier la sélection" : "Choisir les coureurs"}
              {!editing ? <span className="ml-1.5 tabular-nums">{draft?.riderIds.length ?? registeredIds.length}/{race.selectionMaximum}</span> : null}
            </button>
          ) : null}
        </div>
      </div>
      {isTour && race.stages.length > 0 && race.status === "planned" ? (
        <div className="grid auto-cols-fr grid-flow-col gap-1 px-2 pb-3 sm:gap-1.5 sm:px-5 sm:pb-4">
          {race.stages.map((item) => (
            <div key={item.id} className={"@container rounded-lg px-0.5 py-2 text-center text-[10px] tabular-nums text-[#526C60] sm:px-1.5 sm:text-[11px] " + (
              item.dayNumber === currentDayNumber ? "bg-[#FFF3C7]" : "bg-[#F1F6F2]"
            )}>
              J{item.dayNumber}
              <MiniProfile stage={item} />
              <p className="my-0.5 font-black text-[#183F37]">
                {item.profileType === "time_trial" ? "CLM" : (
                  <>
                    <span className="sr-only @min-[68px]:not-sr-only">{DEVELOPMENT_RACE_PROFILE_LABELS[item.profileType]}</span>
                    <span aria-hidden="true" className="@min-[68px]:hidden">{SHORT_STAGE_LABELS[item.profileType]}</span>
                  </>
                )}
              </p>
              {item.distanceKm} km
            </div>
          ))}
        </div>
      ) : null}
      {editing && canEdit && team ? (
        <DevelopmentRaceSelectionForm
          raceEditionId={race.id}
          riders={national ? roster.filter((rider) => rider.age >= 16 && rider.countryCode === race.countryCode) : roster}
          initialSelectedRiderIds={registeredIds}
          selectionMinimum={race.selectionMinimum}
          selectionMaximum={race.selectionMaximum}
          startDayNumber={race.startDayNumber}
          teamJersey={team.jersey}
        />
      ) : null}
      {!canEdit && !hasResults && registered.length ? (
        <p className="px-3 pb-3 text-xs font-bold text-[#176951] sm:px-5">
          {registered.map((rider) => rider.firstName + " " + rider.lastName).join(" · ")}
        </p>
      ) : null}
    </article>
  );
}

const SHORT_STAGE_LABELS = {
  sprint: "Plaine",
  flat: "Plaine",
  mountain: "MON",
  hilly: "VAL",
  cobbles: "PAV",
  mixed: "Mixte",
};

function MiniProfile({ stage }: { stage: DevelopmentRaceStage }) {
  if (!(stage.distanceKm > 0)) return null;
  const segments = buildDevelopmentRaceDisplaySegments({
    stageId: stage.id,
    profileType: stage.profileType,
    distanceKm: stage.distanceKm,
  });
  return (
    <div className="mt-1 [&_svg]:h-7 sm:[&_svg]:h-9">
      <RaceStageProfile compact segments={segments} />
    </div>
  );
}

function getChampionshipLabel(race: DevelopmentRace) {
  if (race.competitionType.startsWith("continental_")) return "CC junior";
  if (race.competitionType.startsWith("world_")) return "Mondial junior";
  if (race.competitionType.startsWith("national_")) return "CN junior";
  if (race.competitionType === "nations_cup_junior") return "Nations Cup juniors";
  return null;
}

function isJuniorFederationSelectionRace(race: Pick<DevelopmentRace, "competitionType">) {
  return (
    race.competitionType === "nations_cup_junior" ||
    race.competitionType.startsWith("continental_") ||
    race.competitionType.startsWith("world_")
  );
}

export function DevelopmentRaceStatus({
  race,
  registeredCount,
  currentDayNumber,
}: {
  race: Pick<DevelopmentRace, "status" | "raceFormat" | "startDayNumber" | "endDayNumber" | "competitionType" | "registration" | "canRegister">;
  registeredCount: number;
  currentDayNumber: number;
}) {
  if (race.status === "completed") return <span className="rounded-full bg-[#E5F4ED] px-3 py-2 text-[10px] font-black uppercase text-[#176951]">Résultats publiés</span>;
  if (race.status === "cancelled") return <span className="rounded-full bg-[#EEE9E5] px-3 py-2 text-[10px] font-black uppercase text-[#72675E]">Épreuve annulée</span>;
  if (race.raceFormat === "stage_race" && currentDayNumber >= race.startDayNumber && currentDayNumber < race.endDayNumber) return <span className="rounded-full bg-[#E4ECFF] px-3 py-2 text-[10px] font-black uppercase text-[#234B9A]">Tour en cours</span>;
  if (currentDayNumber >= race.endDayNumber) return <span className="rounded-full bg-[#EEF1EF] px-3 py-2 text-[10px] font-black uppercase text-[#60756E]">Résultats en cours</span>;
  if (isJuniorFederationSelectionRace(race)) return <span className="rounded-full bg-[#E6D9F5] px-3 py-2 text-[10px] font-black uppercase text-[#5A2D82]">Sélection fédérale</span>;
  if (race.registration) return <span className="rounded-full bg-[#FFF3BC] px-3 py-2 text-[10px] font-black uppercase text-[#7A5B00]">{registeredCount} engagés</span>;
  if (!race.canRegister) return <span className="rounded-full bg-[#EEF1EF] px-3 py-2 text-[10px] font-black uppercase text-[#789087]">Inscriptions closes</span>;
  return <span className="rounded-full bg-[#176951] px-3 py-2 text-[10px] font-black uppercase text-white">À composer</span>;
}
