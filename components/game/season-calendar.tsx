"use client";

import Link from "@/components/ui/app-link";
import { useMemo, useState } from "react";
import { GameExportMenu } from "@/components/game/game-export-menu";
import { RaceImportanceBadge } from "@/components/game/race-importance-badge";
import { SponsorObjectiveBadge } from "@/components/game/sponsor-objective-badge";
import { useLocale } from "@/components/i18n/locale-provider";
import { FIRST_FIVE_WEEK_SEASON, gameSeasonDayCount } from "@/lib/game/season-clock";
import gamesTile from "./games-tile.module.css";

import { buildCalendarExportData, buildCalendarExportModel, calendarProfileLabel, getCalendarPrintHref } from "@/lib/game/calendar-export";
import { getRaceRegistrationHref } from "@/lib/game/race-navigation";
import { getInternationalChampionshipDirectoryHref } from "@/lib/game/international-championship-navigation";

import {
  CALENDAR_RACE_PROFILES,
  RACE_CATEGORY_CODES,
  RACE_CATEGORY_STYLE,
  RACE_DAY_SLOTS,
  RACE_DAY_SLOT_CONFIG,
  RACE_PROFILE_LABELS,
  getRaceProfileLabel,
  buildCalendarWeeks,
  compareRaceDaySlots,
  consolidateFederationCalendarEditions,
  getCalendarRaceDisplayName,
  getEditionDayRange,
  getGrandTourCalendarAccent,
  getRaceImportance,
  getRaceRegistrationDeadline,
  getRegistrationAvailability,
  getStageCalendarProfiles,
  isCalendarRaceProfile,
  isFederationSelectionEdition,
  isInternationalChampionshipEdition,
  isProfessionalNationsCupEdition,
  isRaceEditionAvailableToCurrentTeam,
  isRaceEditionPast,
  isRaceRegistrationClosed,
  matchesCalendarEventProfile,
  matchesCalendarRaceProfile,
  type CalendarRaceProfile,
  type CalendarWeek,
  type RaceCalendarEdition,
  type RaceCategoryCode,
  type SeasonRaceCalendar,
} from "@/lib/game/race-calendar";

const DEFAULT_VISIBLE_LANES = 5;
export function isQuadrennialGamesCalendarEdition(edition: RaceCalendarEdition) {
  return isProfessionalNationsCupEdition(edition) && edition.name.startsWith("Jeux quadriennaux");
}

function isNationsCupOverviewEdition(edition: RaceCalendarEdition) {
  return isProfessionalNationsCupEdition(edition) && !isQuadrennialGamesCalendarEdition(edition);
}

export function getNationsCupCalendarEvent(
  editions: readonly RaceCalendarEdition[],
): SeasonRaceCalendar["events"][number] | null {
  const nationsCupEditions = editions.filter((edition) =>
    isNationsCupOverviewEdition(edition) && edition.status !== "cancelled" &&
      edition.stages.some((stage) => stage.status !== "cancelled"),
  );
  const stages = nationsCupEditions.flatMap((edition) => edition.stages)
    .filter((stage) => stage.status !== "cancelled");
  if (stages.length === 0) return null;

  return {
    id: "calendar-event:nations-cup",
    dayNumber: Math.min(...stages.map((stage) => stage.dayNumber)),
    eventType: "nations_cup",
    title: "Nations Cup",
    description: "Montagne, vallons, sprint, pavés et CLM : 5 coureurs par équipe nationale.",
    href: "/jeu/nations-cup",
    currentTeamInternationalRiderCount: nationsCupEditions.reduce(
      (count, edition) => count + (edition.currentTeamInternationalRiderCount ?? 0), 0,
    ),
  };
}
const CLOSED_RACE_PATTERN_ON_LIGHT =
  "repeating-linear-gradient(135deg, rgba(11, 48, 43, 0.11) 0, rgba(11, 48, 43, 0.11) 1px, transparent 1px, transparent 7px)";
const CLOSED_RACE_PATTERN_ON_DARK =
  "repeating-linear-gradient(135deg, rgba(255, 255, 255, 0.14) 0, rgba(255, 255, 255, 0.14) 1px, transparent 1px, transparent 7px)";

const shortDateFormatter =
  new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
const parisDepartureTimeFormatter = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Europe/Paris",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

type SeasonCalendarProps = {
  calendar: SeasonRaceCalendar;
  reputationPoints: number;
  nowIso: string;
  divisionCode?: string | null;
};

type CalendarScope = "team" | "all";
type CalendarView = "planning" | "list";

function getCurrentTeamEngagementBadge(edition: RaceCalendarEdition) {
  if (
    edition.currentTeamRegistration?.status === "accepted" &&
    edition.currentTeamRegistration.rosterCount > 0
  ) {
    const count = edition.currentTeamRegistration.rosterCount;
    return {
      count,
      title: `${count} coureur${count > 1 ? "s" : ""} engagé${count > 1 ? "s" : ""} par votre équipe`,
    };
  }

  const count = edition.currentTeamInternationalRiderCount ?? 0;
  if (!isFederationSelectionEdition(edition) || count <= 0) return null;

  return {
    count,
    title: edition.calendarGroup
      ? `${count} coureur${count > 1 ? "s" : ""} de votre équipe mobilisé${count > 1 ? "s" : ""} sur ce créneau par les sélections nationales, toutes nationalités confondues`
      : `${count} coureur${count > 1 ? "s" : ""} de votre équipe retenu${count > 1 ? "s" : ""} en sélection nationale`,
  };
}

export function SeasonCalendar({
  calendar,
  reputationPoints,
  nowIso,
  divisionCode,
}: SeasonCalendarProps) {
  const { locale } = useLocale();
  const [scope, setScope] =
    useState<CalendarScope>("team");
  const [view, setView] =
    useState<CalendarView>("planning");
  const [showPast, setShowPast] = useState(false);
  const [selectedCategories, setSelectedCategories] =
    useState<RaceCategoryCode[]>([]);
  const [selectedProfile, setSelectedProfile] = useState<CalendarRaceProfile>();
  const exportFilters = useMemo(() => ({ scope, showPast, categories: selectedCategories, profile: selectedProfile }), [scope, showPast, selectedCategories, selectedProfile]);
  const exportData = useMemo(() => buildCalendarExportData(buildCalendarExportModel({
    calendar, filters: exportFilters, reputationPoints, now: new Date(nowIso), locale,
  })), [calendar, exportFilters, locale, nowIso, reputationPoints]);
  const standardEditions = useMemo(() => getVisibleCalendarRaceEditions({
    editions: calendar.editions,
    currentDayNumber: calendar.currentDayNumber,
    showPast,
  }), [calendar.editions, calendar.currentDayNumber, showPast]);
  const scopeEditions = useMemo(
    () => {
      const now = new Date(nowIso);
      return scope === "all"
        ? standardEditions
        : standardEditions.filter((edition) => {
            const isPast = isRaceEditionPast({
              edition,
              currentDayNumber: calendar.currentDayNumber,
            });

            return (
              isFederationSelectionEdition(edition) ||
              (showPast && isPast) ||
              isRaceEditionAvailableToCurrentTeam({
                edition,
                reputationPoints,
                now,
              })
            );
          });
    },
    [
      calendar.currentDayNumber,
      nowIso,
      reputationPoints,
      showPast,
      scope,
      standardEditions,
    ]
  );
  const pastStandardEditionCount = useMemo(
    () =>
      calendar.editions.filter(
        (edition) =>
          edition.isJuniorChampionship !== true &&
          (edition.competitionType === "standard" ||
            isFederationSelectionEdition(edition)) &&
          isRaceEditionPast({
            edition,
            currentDayNumber: calendar.currentDayNumber,
          }),
      ).length,
    [calendar.currentDayNumber, calendar.editions],
  );
  const visibleEditions = useMemo(
    () =>
      scopeEditions.filter((edition) =>
        (selectedCategories.length === 0 || selectedCategories.includes(edition.categoryCode)) &&
        (!selectedProfile || matchesCalendarRaceProfile(edition, selectedProfile)),
      ),
    [scopeEditions, selectedCategories, selectedProfile]
  );
  const weeks = useMemo(
    () => buildCalendarWeeks(visibleEditions.filter((edition) => !isNationsCupOverviewEdition(edition)), gameSeasonDayCount(calendar.gameYear)),
    [visibleEditions, calendar.gameYear]
  );
  const visibleWeeks = useMemo(
    () =>
      showPast
        ? weeks
        : weeks.filter(
            (week) => week.endDay >= calendar.currentDayNumber,
          ),
    [calendar.currentDayNumber, showPast, weeks]
  );
  const visibleDays = useMemo(
    () =>
      showPast
        ? calendar.days
        : calendar.days.filter(
            (day) => day.dayNumber >= calendar.currentDayNumber,
          ),
    [calendar.currentDayNumber, calendar.days, showPast]
  );
  const dayByNumber = useMemo(
    () =>
      new Map(
        calendar.days.map((day) => [
          day.dayNumber,
          day,
        ])
      ),
    [calendar.days]
  );
  const eventsByDay = useMemo(() => {
    const groupedEvents = new Map<
      number,
      SeasonRaceCalendar["events"]
    >();
    const hasConsolidatedContinentalChampionships = scopeEditions.some(
      (edition) =>
        edition.calendarGroup?.kind === "continental_championships",
    );

    const nationsCupEvent = getNationsCupCalendarEvent(calendar.editions);
    const showNationsCup = Boolean(nationsCupEvent) && visibleEditions.some(isNationsCupOverviewEdition);
    const events = nationsCupEvent
      ? [...calendar.events.filter((event) => event.eventType !== "nations_cup"), nationsCupEvent]
      : calendar.events;

    for (const event of events) {
      if (selectedProfile) {
        const matchesProfile = event.eventType === "nations_cup"
          ? showNationsCup
          : matchesCalendarEventProfile(event, selectedProfile);
        if (!matchesProfile) continue;
      }
      if (
        hasConsolidatedContinentalChampionships &&
        event.eventType === "continental_championships"
      ) {
        continue;
      }
      const dayEvents =
        groupedEvents.get(event.dayNumber) ?? [];
      dayEvents.push(event);
      groupedEvents.set(
        event.dayNumber,
        dayEvents
      );
    }

    if (calendar.gameYear >= FIRST_FIVE_WEEK_SEASON) {
      const dayNumber = 18;
      groupedEvents.set(dayNumber, [
        ...(groupedEvents.get(dayNumber) ?? []),
        {
          id: "midseason-break",
          dayNumber,
          eventType: "midseason_break",
          title: "Pause de mi-saison",
          description: null,
          href: null,
        },
      ]);
    }

    return groupedEvents;
  }, [calendar.editions, calendar.events, calendar.gameYear, scopeEditions, selectedProfile, visibleEditions]);

  function toggleCategory(
    categoryCode: RaceCategoryCode
  ) {
    setSelectedCategories((current) =>
      current.includes(categoryCode)
        ? current.filter(
            (value) => value !== categoryCode
          )
        : [...current, categoryCode]
    );
  }

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#176951]/15 bg-[#EAF5F0] p-4 sm:px-5">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#176951]">
            Courses proposées
          </p>
          <p className="mt-1 text-sm font-medium text-[#557064]">
            Les épreuves accessibles selon votre réputation et les délais sont affichées en priorité.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <div className="flex flex-wrap gap-2" aria-label="Portée du calendrier">
          <button
            type="button"
            onClick={() => {
              setScope("team");
            }}
            aria-pressed={scope === "team"}
            className={`min-h-10 rounded-full border px-4 py-2 text-xs font-extrabold uppercase tracking-wider transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#176951] ${
              scope === "team"
                ? "border-[#176951] bg-[#176951] text-white"
                : "border-[#176951]/25 bg-white text-[#176951] hover:border-[#176951]/55"
            }`}
          >
            Accessibles à mon équipe
          </button>
          <button
            type="button"
            onClick={() => {
              setScope("all");
            }}
            aria-pressed={scope === "all"}
            className={`min-h-10 rounded-full border px-4 py-2 text-xs font-extrabold uppercase tracking-wider transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#176951] ${
              scope === "all"
                ? "border-[#0B302B] bg-[#0B302B] text-white"
                : "border-[#315B3E]/25 bg-white text-[#315B3E] hover:border-[#315B3E]/55"
            }`}
          >
            Toutes les courses
          </button>
          <span className="inline-flex min-h-10 items-center rounded-full border border-[#315B3E]/15 bg-white px-3 text-xs font-black text-[#315B3E]">
            {visibleEditions.length} / {standardEditions.length}
          </span>
          </div>

          {pastStandardEditionCount > 0 ? (
            <button
              type="button"
              onClick={() => setShowPast((current) => !current)}
              aria-pressed={showPast}
              data-calendar-history-toggle=""
              className={`inline-flex min-h-10 items-center gap-2 rounded-full border px-4 py-2 text-xs font-extrabold uppercase tracking-wider transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#176951] ${
                showPast
                  ? "border-[#A66A2C] bg-[#FFF0D8] text-[#704417]"
                  : "border-[#315B3E]/25 bg-white text-[#315B3E] hover:border-[#A66A2C]/60 hover:text-[#704417]"
              }`}
            >
              <HistoryIcon />
              {showPast
                ? "Masquer l’historique"
                : `Voir l’historique (${pastStandardEditionCount})`}
            </button>
          ) : null}

          <span aria-hidden="true" className="mx-1 hidden h-7 w-px bg-[#315B3E]/15 sm:block" />

          <div className="flex rounded-xl border border-[#315B3E]/15 bg-white p-1" aria-label="Mode d’affichage">
            <ViewButton active={view === "planning"} onClick={() => setView("planning")}>
              <PlanningIcon />
              Planning
            </ViewButton>
            <ViewButton active={view === "list"} onClick={() => setView("list")}>
              <ListIcon />
              Liste
            </ViewButton>
          </div>
          <GameExportMenu data={exportData} printHref={getCalendarPrintHref(exportFilters)} />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#315B3E]">
            Filtrer le circuit
          </p>

          <p className="mt-1 text-sm font-medium text-[#557064]">
            Plusieurs catégories peuvent être combinées dans la sélection ci-dessus.
          </p>
        </div>

        <div className="flex flex-wrap gap-2" aria-label="Filtres du calendrier">
          <button
            type="button"
            onClick={() => {
              setSelectedCategories([]);
            }}
            aria-pressed={
              selectedCategories.length === 0
            }
            className={`min-h-10 rounded-full border px-4 py-2 text-xs font-extrabold uppercase tracking-wider transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#176951] ${
              selectedCategories.length === 0
                ? "border-[#0B302B] bg-[#0B302B] text-white"
                : "border-[#315B3E]/25 bg-white text-[#315B3E] hover:border-[#315B3E]/55"
            }`}
          >
            Toutes catégories
          </button>

          {RACE_CATEGORY_CODES.map(
            (categoryCode) => {
              const style =
                RACE_CATEGORY_STYLE[
                  categoryCode
                ];
              const isSelected =
                selectedCategories.includes(
                  categoryCode
                );

              return (
                <button
                  key={categoryCode}
                  type="button"
                  onClick={() =>
                    toggleCategory(categoryCode)
                  }
                  aria-pressed={isSelected}
                  className="inline-flex min-h-10 items-center gap-2 rounded-full border px-4 py-2 text-xs font-extrabold uppercase tracking-wider transition hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#176951]"
                  style={{
                    borderColor: style.border,
                    backgroundColor: isSelected
                      ? style.background
                      : "#FFFFFF",
                    color: isSelected
                      ? style.foreground
                      : style.border,
                  }}
                >
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 rounded-full"
                    style={{
                      backgroundColor:
                        style.background,
                    }}
                  />
                  {style.label}
                </button>
              );
            }
          )}
        </div>
        <label className="flex w-full flex-wrap items-center gap-x-3 gap-y-2 sm:w-auto">
          <span className="text-xs font-extrabold uppercase tracking-wider text-[#315B3E]">Profil de course</span>
          <select
            value={selectedProfile ?? ""}
            onChange={(event) => {
              const profile = event.currentTarget.value;
              setSelectedProfile(isCalendarRaceProfile(profile) ? profile : undefined);
            }}
            className="min-h-10 min-w-40 flex-1 rounded-xl border border-[#315B3E]/25 bg-white px-3 py-2 text-sm font-bold text-[#0B302B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#176951] sm:flex-none"
          >
            <option value="">Tous les profils</option>
            {CALENDAR_RACE_PROFILES.map((profile) => (
              <option key={profile} value={profile}>{calendarProfileLabel(RACE_PROFILE_LABELS[profile], locale)}</option>
            ))}
          </select>
        </label>
      </div>

      {view === "planning" ? (
        <>
          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-[#315B3E]/15 bg-[#F3F8F5] px-4 py-3 text-[11px] font-bold text-[#557064]">
            <span className="font-black uppercase tracking-[0.14em] text-[#0B302B]">
              Deux créneaux par jour
            </span>
            <span>
              <strong className="text-[#176951]">AM</strong> · départ 14 h · gel 8 h
            </span>
            <span>
              <strong className="text-[#176951]">PM</strong> · départ 18 h · gel 12 h
            </span>
            <span className="inline-flex items-center gap-2">
              <span
                aria-hidden="true"
                className="h-4 w-7 rounded border border-[#315B3E]/20 bg-white"
                style={{
                  backgroundImage:
                    CLOSED_RACE_PATTERN_ON_LIGHT,
                }}
              />
              Hachuré : inscriptions closes
            </span>
            <span className="inline-flex items-center gap-2">
              <SponsorObjectiveBadge compact />
              Objectif sponsor principal
            </span>
            <span className="inline-flex items-center gap-2">
              <SponsorObjectiveBadge compact kind="secondary" />
              Objectif sponsor secondaire
            </span>
            <span className="inline-flex items-center gap-2"><SponsorObjectiveBadge compact kind="affinity" />Affinité sportive — sans prime dédiée</span>
            <span className="inline-flex items-center gap-2">
              <RaceImportanceBadge importance="grand_tour" compact />
              Grand Tour
            </span>
            <span className="inline-flex items-center gap-2">
              <RaceImportanceBadge importance="monument" compact />
              Monument
            </span>
            <span>Les tours comptent jusqu’à deux étapes par jour. Une coupure indique une pause.</span>
          </div>

      <div className="mt-7 hidden space-y-4 md:block">
        {visibleWeeks.map((week) => (
          <DesktopCalendarWeek
            key={week.weekNumber}
            week={week}
            currentDayNumber={
              calendar.currentDayNumber
            }
            nowIso={nowIso}
            divisionCode={divisionCode}
            dayByNumber={dayByNumber}
            eventsByDay={eventsByDay}
          />
        ))}
      </div>

      <div className="mt-7 space-y-4 md:hidden">
        {visibleDays.map((day) => {
          const dayEditions = visibleEditions
            .filter((edition) => !isNationsCupOverviewEdition(edition))
            .flatMap((edition) =>
              edition.stages
                .filter(
                  (stage) =>
                    stage.dayNumber ===
                    day.dayNumber
                )
                .map((stage) => ({ edition, stage }))
            )
            .sort(
              (first, second) =>
                compareRaceDaySlots(first.stage.daySlot, second.stage.daySlot) ||
                first.edition.prestigeRank - second.edition.prestigeRank ||
                first.edition.name.localeCompare(second.edition.name, "fr") ||
                first.stage.stageNumber - second.stage.stageNumber
            );

          return (
            <MobileCalendarDay
              key={day.id}
              dayNumber={day.dayNumber}
              date={day.calendarDate}
              isCurrent={
                day.dayNumber ===
                calendar.currentDayNumber
              }
              isPast={
                day.dayNumber <
                calendar.currentDayNumber
              }
              currentDayNumber={
                calendar.currentDayNumber
              }
              nowIso={nowIso}
              divisionCode={divisionCode}
              events={
                eventsByDay.get(day.dayNumber) ??
                []
              }
              entries={dayEditions}
            />
          );
        })}
      </div>

        </>
      ) : (
        <RaceCalendarList
          editions={visibleEditions}
          selectedProfile={selectedProfile}
          days={calendar.days}
          currentDayNumber={calendar.currentDayNumber}
          reputationPoints={reputationPoints}
          nowIso={nowIso}
          divisionCode={divisionCode}
        />
      )}

      {visibleEditions.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-[#315B3E]/30 bg-[#F6FAF7] px-6 py-10 text-center">
          <p className="font-black text-[#0B302B]">
            Aucune course ne correspond à ces filtres.
          </p>

          <button
            type="button"
            onClick={() => {
              setSelectedCategories([]);
              setSelectedProfile(undefined);
              if (scope === "team") {
                setScope("all");
              }
            }}
            className="mt-4 rounded-full bg-[#0B302B] px-5 py-2 text-xs font-extrabold uppercase tracking-wider text-white"
          >
            {scope === "team"
              ? "Afficher toutes les courses"
              : "Réinitialiser les filtres"}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function ViewButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex min-h-9 items-center gap-2 rounded-lg px-3 text-xs font-black uppercase tracking-wider transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#176951] ${
        active
          ? "bg-[#0B302B] text-white shadow-sm"
          : "text-[#60756E] hover:bg-[#EAF5F0] hover:text-[#176951]"
      }`}
    >
      {children}
    </button>
  );
}

function RaceCalendarList({
  editions,
  selectedProfile,
  days,
  currentDayNumber,
  reputationPoints,
  nowIso,
  divisionCode,
}: {
  editions: RaceCalendarEdition[];
  selectedProfile?: CalendarRaceProfile;
  days: SeasonRaceCalendar["days"];
  currentDayNumber: number;
  reputationPoints: number;
  nowIso: string;
  divisionCode?: string | null;
}) {
  const dayByNumber = new Map(days.map((day) => [day.dayNumber, day]));
  const orderedEditions = [...editions].sort((left, right) => {
    const leftRange = getEditionDayRange(left);
    const rightRange = getEditionDayRange(right);
    return (
      leftRange.startDay - rightRange.startDay ||
      left.prestigeRank - right.prestigeRank ||
      left.name.localeCompare(right.name, "fr")
    );
  });

  return (
    <section className="mt-7" aria-labelledby="race-list-title">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#315B3E]">
            Vue synthétique
          </p>
          <h2 id="race-list-title" className="mt-1 text-2xl font-black text-[#0B302B]">
            Courses et inscriptions
          </h2>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-3">
          <span className="inline-flex items-center gap-2 text-[11px] font-bold text-[#557064]">
            <span
              aria-hidden="true"
              className="h-4 w-7 rounded border border-[#315B3E]/20 bg-white"
              style={{
                backgroundImage:
                  CLOSED_RACE_PATTERN_ON_LIGHT,
              }}
            />
            Hachuré : inscriptions closes
          </span>
          <span className="rounded-full border border-[#315B3E]/15 bg-[#F6FAF7] px-3 py-1.5 text-xs font-black text-[#315B3E]">
            {orderedEditions.length} course{orderedEditions.length > 1 ? "s" : ""}
          </span>
        </div>
      </div>

      <div className="mt-5 overflow-hidden rounded-2xl border border-[#315B3E]/15 bg-white shadow-sm">
        <div className="hidden grid-cols-[105px_minmax(260px,1.4fr)_150px_150px_150px_145px] gap-4 border-b border-[#315B3E]/10 bg-[#F3F8F5] px-5 py-3 text-[10px] font-black uppercase tracking-[0.13em] text-[#60756E] lg:grid">
          <span>Départ</span>
          <span>Épreuve</span>
          <span>Profil</span>
          <span>Participation</span>
          <span>Statut</span>
          <span className="text-right">Action</span>
        </div>

        {orderedEditions.map((edition) => {
          const range = getEditionDayRange(edition);
          const stages = [...edition.stages].sort(
            (left, right) => left.stageNumber - right.stageNumber
          );
          const firstStage = stages[0];
          const profileStage = selectedProfile && edition.raceFormat === "stage_race"
            ? stages.find((stage) => stage.status !== "cancelled" && getStageCalendarProfiles(stage).includes(selectedProfile)) ?? firstStage
            : firstStage;
          const totalDistance = edition.stages.reduce(
            (total, stage) => total + stage.distanceKm,
            0
          );
          const style = RACE_CATEGORY_STYLE[edition.categoryCode];
          const grandTourAccent = getGrandTourCalendarAccent(edition);
          const importance = getRaceImportance(edition);
          const displayName = getCalendarRaceDisplayName(edition);
          const registration = edition.currentTeamRegistration;
          const currentTeamEngagement =
            getCurrentTeamEngagementBadge(edition);
          const availability = getRegistrationAvailability({
            policy: edition.registrationPolicy,
            closesAt: getRaceRegistrationDeadline({ edition, divisionCode }),
            minimumReputation: edition.minimumReputation,
            reputationPoints,
            now: new Date(nowIso),
          });
          const startDate = dayByNumber.get(range.startDay)?.calendarDate;
          const departureAt = firstStage?.status === "cancelled" ? null : firstStage?.departureAt;
          const departureTimestamp = departureAt ? Date.parse(departureAt) : NaN;
          const isPast = range.endDay < currentDayNumber;
          const isInternationalChampionship =
            isInternationalChampionshipEdition(edition);
          const isProfessionalNationsCup =
            isProfessionalNationsCupEdition(edition);
          const isFederationSelection =
            isFederationSelectionEdition(edition);
          const registrationClosed =
            !isFederationSelection && isRaceRegistrationClosed({
              edition,
              currentDayNumber,
              divisionCode,
              now: new Date(nowIso),
            });
          const status = isFederationSelection
            ? currentTeamEngagement
              ? {
                  label: `✓ ${currentTeamEngagement.count} de votre équipe`,
                  tone: "success" as const,
                }
              : edition.calendarGroup
              ? {
                  label: "Épreuves regroupées",
                  tone: "success" as const,
                }
              : {
                label: `${edition.engagedRiderCount} sélectionné${edition.engagedRiderCount > 1 ? "s" : ""}`,
                tone: "success" as const,
              }
            : getListRegistrationStatus({
                registration,
                availability,
                isPast,
                minimumReputation: edition.minimumReputation,
              });

          return (
            <article
              key={edition.id}
              data-registration-status={
                registrationClosed
                  ? "closed"
                  : "not-closed"
              }
              data-grand-tour-accent={grandTourAccent?.key}
              data-race-importance={importance ?? undefined}
              data-international-championship={
                isInternationalChampionship ? "true" : undefined
              }
              data-federation-selection={
                isFederationSelection ? "true" : undefined
              }
              title={
                registrationClosed
                  ? isPast
                    ? `${displayName} · Voir les résultats`
                    : `${displayName} · Inscriptions closes`
                  : displayName
              }
              data-quadrennial-games-tile={isQuadrennialGamesCalendarEdition(edition) ? "true" : undefined}
              className={`${isQuadrennialGamesCalendarEdition(edition) ? gamesTile.tile : ""} relative grid gap-4 border-b border-[#315B3E]/10 px-5 py-5 last:border-b-0 lg:grid-cols-[105px_minmax(260px,1.4fr)_150px_150px_150px_145px] lg:items-center ${getSponsorObjectiveOutline(edition)} ${
                edition.isSponsorObjective
                  ? "bg-[#F5EEFF] outline-offset-[-2px]"
                  : edition.isSecondarySponsorObjective
                    ? "bg-[#8B5CF6]/5 outline-offset-[-1px]"
                    : isNationsCupOverviewEdition(edition)
                      ? "bg-[#FFF2C7]"
                      : ""
              }`}
              style={{
                backgroundImage:
                  registrationClosed
                    ? CLOSED_RACE_PATTERN_ON_LIGHT
                    : undefined,
                boxShadow: grandTourAccent
                  ? `inset 0 0 0 2px ${grandTourAccent.color}`
                  : importance === "monument"
                    ? "inset 5px 0 0 #222222, inset 0 0 0 1px rgba(34,34,34,0.32)"
                    : undefined,
              }}
            >
              <InternationalChampionshipStripe edition={edition} />
              <div>
                <p className="text-sm font-black text-[#0B302B]">
                  J{range.startDay}{range.endDay > range.startDay ? `–J${range.endDay}` : ""}
                </p>
                <p className="mt-1 text-[10px] font-bold uppercase tracking-wide text-[#789087]">
                  {startDate ? formatShortDate(startDate) : "Date à venir"}
                </p>
                {Number.isFinite(departureTimestamp) ? (
                  <time dateTime={departureAt ?? undefined} className="mt-0.5 block text-xs font-bold tabular-nums text-[#315B3E]">
                    {parisDepartureTimeFormatter.format(departureTimestamp)}
                  </time>
                ) : null}
              </div>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  {!edition.isNeutralHost ? <RaceCountryFlag countryCode={edition.countryCode} countryName={edition.countryName} /> : null}
                  <span
                    className="rounded px-2 py-1 text-[9px] font-black uppercase tracking-wider"
                    style={{ backgroundColor: style.background, color: style.foreground }}
                  >
                    {style.shortLabel}
                  </span>
                  <SponsorObjectiveBadges edition={edition} />
                  {importance ? (
                    <RaceImportanceBadge importance={importance} />
                  ) : null}
                  <span className="text-[10px] font-black uppercase tracking-wider text-[#789087]">
                    {edition.calendarGroup
                      ? `${edition.calendarGroup.editionCount} épreuves`
                      : edition.raceFormat === "stage_race"
                        ? `${edition.stages.length} étapes`
                        : "Un jour"}
                  </span>
                </div>
                <h3 className="mt-2 truncate text-base font-black text-[#0B302B]">{displayName}</h3>
                <p className="mt-1 text-xs font-semibold text-[#688176]">
                  {edition.isNeutralHost ? "Terrain neutre" : edition.calendarGroup?.locationLabel ?? edition.countryName}
                </p>
              </div>

              <div>
                <p className="text-xs font-black text-[#183F37]">
                  {edition.calendarGroup?.profileLabel ??
                    (profileStage
                      ? getRaceProfileLabel(profileStage)
                      : "À définir")}
                </p>
                <p className="mt-1 text-[11px] font-semibold text-[#789087]">
                  {edition.calendarGroup
                    ? "Une seule entrée calendrier"
                    : `${totalDistance.toLocaleString("fr-FR", { maximumFractionDigits: 0 })} km`}
                </p>
              </div>

              <div>
                <p className="text-xs font-black text-[#183F37]">
                  {edition.calendarGroup && currentTeamEngagement
                    ? `${currentTeamEngagement.count} coureur${currentTeamEngagement.count > 1 ? "s" : ""} de votre équipe`
                    : edition.calendarGroup
                    ? `${edition.calendarGroup.editionCount} épreuves`
                    : `${edition.engagedRiderCount} engagé${edition.engagedRiderCount > 1 ? "s" : ""}`}
                </p>
                <p className="mt-1 text-[11px] font-semibold text-[#789087]">
                  {edition.calendarGroup && currentTeamEngagement
                    ? "Mobilisés sur ce créneau"
                    : edition.calendarGroup
                    ? "Sélections nationales"
                    : isFederationSelection
                    ? `${edition.minimumRosterSize}–${edition.maximumRosterSize} par nation`
                    : `${edition.minimumRosterSize}–${edition.maximumRosterSize} par équipe`}
                </p>
              </div>

              <ListStatusBadge tone={status.tone}>{status.label}</ListStatusBadge>

              <Link
                href={getCalendarEditionHref(edition, currentDayNumber)}
                className="inline-flex min-h-10 items-center justify-center rounded-xl bg-[#176951] px-4 text-center text-[10px] font-black uppercase tracking-[0.11em] text-white transition hover:bg-[#0B302B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#176951] lg:justify-self-end"
              >
                {edition.isJuniorChampionship
                  ? "Résultats juniors"
                  : edition.calendarGroup
                    ? "Ouvrir les épreuves"
                  : isProfessionalNationsCup
                    ? "Voir la Nations Cup"
                  : isInternationalChampionship
                  ? "Voir les CC & CM"
                  : registration?.status === "accepted"
                  ? "Voir l’inscription"
                  : registration?.status === "pending"
                    ? "Voir la demande"
                    : registration?.status === "rejected"
                      ? "Voir la décision"
                      : registration?.status === "withdrawn"
                        ? "Consulter"
                      : availability === "open" && !isPast
                        ? "S’inscrire"
                        : "Consulter"}
              </Link>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function getListRegistrationStatus({
  registration,
  availability,
  isPast,
  minimumReputation,
}: {
  registration: RaceCalendarEdition["currentTeamRegistration"];
  availability: ReturnType<typeof getRegistrationAvailability>;
  isPast: boolean;
  minimumReputation: number | null;
}): { label: string; tone: "success" | "warning" | "neutral" | "danger" } {
  if (registration?.status === "accepted") {
    return { label: `Inscrite · ${registration.rosterCount}`, tone: "success" };
  }
  if (registration?.status === "pending") {
    return { label: "En attente", tone: "warning" };
  }
  if (registration?.status === "rejected") {
    return { label: "Refusée", tone: "danger" };
  }
  if (registration?.status === "withdrawn") {
    return { label: "Retirée", tone: "neutral" };
  }
  if (isPast || availability === "closed") {
    return { label: "Clôturée", tone: "neutral" };
  }
  if (availability === "reputation_locked") {
    return {
      label:
        minimumReputation === null
          ? "Réputation requise"
          : `${minimumReputation} pts requis`,
      tone: "danger",
    };
  }
  if (availability === "criteria_pending") {
    return { label: "Critères à venir", tone: "warning" };
  }
  return { label: "Ouverte", tone: "success" };
}

function ListStatusBadge({
  tone,
  children,
}: {
  tone: "success" | "warning" | "neutral" | "danger";
  children: React.ReactNode;
}) {
  const classes = {
    success: "bg-[#DFF5EA] text-[#176951]",
    warning: "bg-[#FFF3CC] text-[#7B621B]",
    neutral: "bg-[#EEF2EF] text-[#60756E]",
    danger: "bg-[#FFF0EE] text-[#A23D3D]",
  }[tone];
  return (
    <span className={`inline-flex w-fit rounded-full px-3 py-1.5 text-[10px] font-black uppercase tracking-wider ${classes}`}>
      {children}
    </span>
  );
}

function PlanningIcon() {
  return <span aria-hidden="true" className="text-sm leading-none">▦</span>;
}

function ListIcon() {
  return <span aria-hidden="true" className="text-sm leading-none">☷</span>;
}

function HistoryIcon() {
  return <span aria-hidden="true" className="text-sm leading-none">↶</span>;
}

function InternationalChampionshipStripe({
  edition,
}: {
  edition: Pick<RaceCalendarEdition, "competitionType">;
}) {
  if (!isInternationalChampionshipEdition(edition)) return null;

  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-[linear-gradient(90deg,#0085C7_0_20%,#E31837_20%_40%,#111827_40%_60%,#FFD100_60%_80%,#009B3A_80%_100%)]"
    />
  );
}

export function getVisibleStandardCalendarEditions({
  editions,
  currentDayNumber,
  showPast,
}: {
  editions: RaceCalendarEdition[];
  currentDayNumber: number;
  showPast: boolean;
}) {
  return editions.filter(
    (edition) =>
      edition.competitionType === "standard" &&
      (showPast ||
        !isRaceEditionPast({ edition, currentDayNumber })),
  );
}

export function getVisibleCalendarRaceEditions({
  editions,
  currentDayNumber,
  showPast,
}: {
  editions: RaceCalendarEdition[];
  currentDayNumber: number;
  showPast: boolean;
}) {
  return consolidateFederationCalendarEditions(
    editions.filter(
      (edition) =>
        edition.isJuniorChampionship !== true &&
        (edition.competitionType === "standard" ||
          isFederationSelectionEdition(edition)) &&
        (showPast || !isRaceEditionPast({ edition, currentDayNumber })),
    ),
  );
}

export function getCalendarEditionHref(
  edition: RaceCalendarEdition,
  currentDayNumber: number,
) {
  if (edition.calendarHref) {
    return edition.calendarHref;
  }

  if (isProfessionalNationsCupEdition(edition)) {
    return "/jeu/nations-cup";
  }

  if (isInternationalChampionshipEdition(edition)) {
    return getInternationalChampionshipDirectoryHref(edition.slug);
  }

  return isRaceEditionPast({ edition, currentDayNumber })
    ? `/jeu/resultats/${encodeURIComponent(edition.slug)}`
    : getRaceRegistrationHref(edition.slug);
}

function DesktopCalendarWeek({
  week,
  currentDayNumber,
  nowIso,
  divisionCode,
  dayByNumber,
  eventsByDay,
}: {
  week: CalendarWeek;
  currentDayNumber: number;
  nowIso: string;
  divisionCode?: string | null;
  dayByNumber: Map<
    number,
    SeasonRaceCalendar["days"][number]
  >;
  eventsByDay: Map<
    number,
    SeasonRaceCalendar["events"]
  >;
}) {
  const visibleLaneCount = Math.min(DEFAULT_VISIBLE_LANES, week.laneCount);
  const hasHiddenLanes = week.laneCount > DEFAULT_VISIBLE_LANES;
  const raceRowCount = Math.max(1, visibleLaneCount);
  const totalRowCount = 2 + raceRowCount + (hasHiddenLanes ? 1 : 0);

  return (
    <section
      aria-label={`Semaine ${week.weekNumber}, J${week.startDay} à J${week.endDay}`}
      className="overflow-hidden rounded-2xl border border-[#315B3E]/15 bg-[#DCEAE4] shadow-sm [contain-intrinsic-size:auto_32rem] [content-visibility:auto]"
    >
      <div className="overflow-x-auto p-2">
        <div
          className="grid min-w-[70rem] grid-cols-14 gap-x-1.5"
          style={{
            gridTemplateRows: `minmax(8.5rem, auto) minmax(2.35rem, auto) repeat(${raceRowCount}, minmax(3.25rem, auto))${hasHiddenLanes ? " minmax(2.6rem, auto)" : ""}`,
          }}
        >
          {Array.from({ length: 7 }, (_, index) => {
            const dayNumber = week.startDay + index;
            const isCurrent = dayNumber === currentDayNumber;
            const isPast = dayNumber < currentDayNumber;

            return (
              <div
                key={`fond-${dayNumber}`}
                aria-hidden="true"
                className={`relative z-0 rounded-xl border ${
                  isCurrent
                    ? "border-[#F2C94C] bg-[#FFF8D9] shadow-[inset_0_0_0_2px_rgba(242,201,76,0.28)]"
                    : isPast
                      ? "border-[#315B3E]/10 bg-[#F3F6F3]/80"
                      : "border-[#315B3E]/10 bg-white"
                }`}
                style={{
                  gridColumn: `${index * 2 + 1} / span 2`,
                  gridRow: `1 / span ${totalRowCount}`,
                }}
              />
            );
          })}

          {Array.from({ length: 7 }, (_, index) => {
            const dayNumber = week.startDay + index;
            const day = dayByNumber.get(dayNumber);
            const isCurrent = dayNumber === currentDayNumber;

            return (
              <div
                key={`entete-${dayNumber}`}
                className="relative z-10 min-w-0 px-3 py-3"
                style={{
                  gridColumn: `${index * 2 + 1} / span 2`,
                  gridRow: 1,
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-lg font-black text-[#0B302B]">
                      J{dayNumber}
                    </p>
                    {day ? (
                      <p className="mt-0.5 text-[11px] font-bold uppercase tracking-wide text-[#688176]">
                        {formatShortDate(day.calendarDate)}
                      </p>
                    ) : null}
                  </div>

                  {isCurrent ? (
                    <span className="rounded-full bg-[#F2C94C] px-2 py-1 text-[9px] font-black uppercase tracking-wider text-[#17261E]">
                      Aujourd’hui
                    </span>
                  ) : null}
                </div>

                <div className="mt-3 space-y-1.5">
                  {(eventsByDay.get(dayNumber) ?? []).map((event) => (
                    <SeasonEventBadge key={event.id} event={event} compact />
                  ))}
                </div>
              </div>
            );
          })}

          {Array.from({ length: 7 }, (_, dayIndex) =>
            RACE_DAY_SLOTS.map((slot, slotIndex) => {
              const config = RACE_DAY_SLOT_CONFIG[slot];
              const dayNumber = week.startDay + dayIndex;

              return (
                <div
                  key={`${dayNumber}-${slot}`}
                  className="relative z-10 mx-1 flex items-center justify-between gap-1 rounded-lg border border-white/10 bg-[#0B302B] px-2 py-1.5 text-white shadow-sm"
                  style={{
                    gridColumn: dayIndex * 2 + slotIndex + 1,
                    gridRow: 2,
                  }}
                  title={`${config.departureLabel} · ${config.registrationCutoffLabel}`}
                >
                  <span className="text-[10px] font-black uppercase tracking-[0.16em]">
                    {config.calendarLabel}
                  </span>
                  <span className="text-[9px] font-bold text-[#A9C6BB]">
                    {config.departureHour} h
                  </span>
                </div>
              );
            })
          )}

          {week.segments
            .filter((segment) => segment.lane < visibleLaneCount)
            .map((segment) => {
              const style = RACE_CATEGORY_STYLE[segment.edition.categoryCode];
              const grandTourAccent = getGrandTourCalendarAccent(
                segment.edition,
              );
              const importance = getRaceImportance(segment.edition);
              const displayName = getCalendarRaceDisplayName(segment.edition);
              const columnStart =
                segment.startHalfDayIndex - week.startHalfDayIndex + 1;
              const columnEnd =
                segment.endHalfDayIndex - week.startHalfDayIndex + 2;
              const halfDaySpan =
                segment.endHalfDayIndex - segment.startHalfDayIndex + 1;
              const firstStage = segment.stages[0];
              const lastStage = segment.stages.at(-1);
              const hasSeveralStages = segment.stages.length > 1;
              const stageLabel =
                segment.edition.raceFormat === "stage_race" && firstStage
                  ? firstStage.stageNumber === lastStage?.stageNumber
                    ? `E${firstStage.stageNumber}`
                    : `E${firstStage.stageNumber}–E${lastStage?.stageNumber}`
                  : null;
              const isInternationalChampionship =
                isInternationalChampionshipEdition(segment.edition);
              const isFederationSelection =
                isFederationSelectionEdition(segment.edition);
              const currentTeamEngagement =
                getCurrentTeamEngagementBadge(segment.edition);
              const registrationClosed =
                !isFederationSelection && isRaceRegistrationClosed({
                  edition: segment.edition,
                  currentDayNumber,
                  divisionCode,
                  now: new Date(nowIso),
                });
              const editionIsPast = isRaceEditionPast({
                edition: segment.edition,
                currentDayNumber,
              });

              return (
                <Link
                  key={`${segment.edition.id}-${week.weekNumber}-${segment.startHalfDayIndex}`}
                  href={getCalendarEditionHref(
                    segment.edition,
                    currentDayNumber,
                  )}
                  aria-label={`${getCalendarEditionActionLabel(segment.edition)} · ${displayName}`}
                  data-registration-status={
                    registrationClosed
                      ? "closed"
                      : "not-closed"
                  }
                  data-grand-tour-accent={grandTourAccent?.key}
                  data-race-importance={importance ?? undefined}
                  data-international-championship={
                    isInternationalChampionship ? "true" : undefined
                  }
                  data-federation-selection={
                    isFederationSelection ? "true" : undefined
                  }
                  title={`${displayName} — ${segment.edition.isNeutralHost ? "Terrain neutre" : segment.edition.countryName}${stageLabel ? ` · ${stageLabel}` : ""}${editionIsPast ? " · Voir les résultats" : registrationClosed ? " · Inscriptions closes" : ""}`}
                  data-quadrennial-games-tile={isQuadrennialGamesCalendarEdition(segment.edition) ? "true" : undefined}
                  className={`${isQuadrennialGamesCalendarEdition(segment.edition) ? gamesTile.tile : ""} relative z-10 mx-1 flex min-w-0 items-center gap-2 self-center overflow-hidden border px-2 py-2 text-[10px] font-black shadow-sm transition hover:z-20 hover:-translate-y-0.5 hover:brightness-110 focus-visible:z-20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#071A17] ${
                    hasSeveralStages ? "pb-5" : ""
                  } ${
                    segment.startsBeforeWeek ? "rounded-l-sm" : "rounded-l-lg"
                  } ${
                    segment.continuesAfterWeek ? "rounded-r-sm" : "rounded-r-lg"
                  } ${
                    getSponsorObjectiveOutline(segment.edition)
                  }`}
                  style={{
                    gridColumn: `${columnStart} / ${columnEnd}`,
                    gridRow: segment.lane + 3,
                    backgroundColor: style.background,
                    backgroundImage:
                      registrationClosed
                        ? getClosedRacePattern(
                            style.foreground
                          )
                        : undefined,
                    borderColor:
                      grandTourAccent?.color ??
                      (importance === "monument" ? "#222222" : style.border),
                    boxShadow: grandTourAccent
                      ? `0 0 0 2px ${grandTourAccent.color}`
                      : importance === "monument"
                        ? "0 0 0 2px rgba(34,34,34,0.65)"
                        : undefined,
                    color: style.foreground,
                  }}
                >
                  <InternationalChampionshipStripe
                    edition={segment.edition}
                  />
                  <span className="shrink-0 rounded bg-black/15 px-1 py-0.5 text-[8px] tracking-wider">
                    {style.shortLabel}
                  </span>
                  <SponsorObjectiveBadges edition={segment.edition} compact />
                  {importance ? (
                    <RaceImportanceBadge importance={importance} compact />
                  ) : null}

                  <RaceCountryFlag
                    countryCode={segment.edition.countryCode}
                    countryName={segment.edition.countryName}
                    isNeutralHost={segment.edition.isNeutralHost}
                    className="border-white/70"
                  />

                  <span className="min-w-0 flex-1 truncate">
                    {segment.startsBeforeWeek ? "← " : ""}
                    {segment.edition.isGrandTour
                      ? displayName
                      : halfDaySpan <= 2
                      ? segment.edition.shortName ?? segment.edition.name
                      : segment.edition.name}
                    {segment.continuesAfterWeek ? " →" : ""}
                  </span>

                  {stageLabel ? (
                    <span className="shrink-0 rounded-full bg-white/20 px-1.5 py-0.5 text-[8px] font-black">
                      {stageLabel}
                    </span>
                  ) : null}

                  {currentTeamEngagement ? (
                    <span
                      className="shrink-0 rounded-full bg-white/20 px-1.5 py-0.5 text-[9px] font-black"
                      title={currentTeamEngagement.title}
                    >
                      ✓ {currentTeamEngagement.count} équipe
                    </span>
                  ) : null}

                  {hasSeveralStages ? (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 grid h-4 border-t border-black/10 bg-black/10"
                      style={{
                        gridTemplateColumns: `repeat(${halfDaySpan}, minmax(0, 1fr))`,
                      }}
                    >
                      {segment.stages.map((stage) => (
                        <span
                          key={stage.id}
                          className="flex items-center justify-center border-l border-white/20 text-[8px] font-black first:border-l-0"
                        >
                          E{stage.stageNumber}
                        </span>
                      ))}
                    </span>
                  ) : null}
                </Link>
              );
            })}

          {visibleLaneCount === 0 ? (
            <p
              className="relative z-10 mx-1 self-center rounded-lg border border-dashed border-[#315B3E]/20 bg-white/70 px-4 py-2 text-center text-xs font-semibold text-[#688176]"
              style={{ gridColumn: "1 / 15", gridRow: 3 }}
            >
              Aucune course programmée cette semaine.
            </p>
          ) : null}

          {hasHiddenLanes
            ? Array.from({ length: 7 }, (_, index) => {
                const dayNumber = week.startDay + index;
                const dayStartHalfDayIndex = week.startHalfDayIndex + index * 2;
                const dayEndHalfDayIndex = dayStartHalfDayIndex + 1;
                const hiddenSegments = week.segments.filter(
                  (segment) =>
                    segment.lane >= visibleLaneCount &&
                    segment.startHalfDayIndex <= dayEndHalfDayIndex &&
                    segment.endHalfDayIndex >= dayStartHalfDayIndex
                );

                if (hiddenSegments.length === 0) {
                  return null;
                }

                const tooltipId = `calendar-overflow-${week.weekNumber}-${dayNumber}`;

                return (
                  <div
                    key={dayNumber}
                    className="group/overflow relative z-30 mx-1 self-center"
                    style={{
                      gridColumn: `${index * 2 + 1} / span 2`,
                      gridRow: raceRowCount + 3,
                    }}
                  >
                    <button
                      type="button"
                      aria-describedby={tooltipId}
                      aria-label={`${hiddenSegments.length} autres courses à J${dayNumber}`}
                      className="w-full rounded-lg border border-[#315B3E]/20 bg-white/95 px-2 py-1.5 text-xs font-black text-[#315B3E] shadow-sm transition hover:border-[#176951]/45 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#176951]"
                    >
                      +{hiddenSegments.length}
                    </button>

                    <div
                      id={tooltipId}
                      role="tooltip"
                      className="pointer-events-none invisible absolute bottom-full left-1/2 z-50 mb-2 w-64 -translate-x-1/2 rounded-xl border border-[#315B3E]/15 bg-[#071A17] p-3 text-left text-white opacity-0 shadow-xl transition group-hover/overflow:visible group-hover/overflow:opacity-100 group-focus-within/overflow:visible group-focus-within/overflow:opacity-100"
                    >
                      <p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#9BE0BC]">
                        Autres courses · J{dayNumber}
                      </p>
                      <ul className="mt-2 space-y-2">
                        {hiddenSegments.map((segment) => {
                          const style = RACE_CATEGORY_STYLE[segment.edition.categoryCode];
                          const importance = getRaceImportance(segment.edition);
                          const displayName = getCalendarRaceDisplayName(segment.edition);
                          const registrationClosed =
                            !isFederationSelectionEdition(
                              segment.edition,
                            ) && isRaceRegistrationClosed({
                              edition:
                                segment.edition,
                              currentDayNumber,
                              divisionCode,
                              now: new Date(
                                nowIso
                              ),
                            });

                          return (
                            <li
                              key={`${segment.edition.id}-${segment.startHalfDayIndex}`}
                              data-registration-status={
                                registrationClosed
                                  ? "closed"
                                  : "not-closed"
                              }
                              className="flex min-w-0 items-center gap-2"
                            >
                              <span
                                className="rounded px-1.5 py-0.5 text-[9px] font-black tracking-wider"
                                style={{
                                  backgroundColor: style.background,
                                  backgroundImage:
                                    registrationClosed
                                      ? getClosedRacePattern(
                                          style.foreground
                                        )
                                      : undefined,
                                  color: style.foreground,
                                }}
                              >
                                {style.shortLabel}
                              </span>
                              <RaceCountryFlag
                                countryCode={segment.edition.countryCode}
                                countryName={segment.edition.countryName}
                                isNeutralHost={segment.edition.isNeutralHost}
                              />
                              <SponsorObjectiveBadges edition={segment.edition} compact />
                              {importance ? (
                                <RaceImportanceBadge importance={importance} compact />
                              ) : null}
                              <span className="truncate text-[11px] font-bold">
                                {displayName}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                      <p className="mt-3 border-t border-white/10 pt-2 text-[10px] font-semibold leading-4 text-[#C8D8D0]">
                        Filtrez une catégorie pour afficher et ouvrir la course souhaitée.
                      </p>
                    </div>
                  </div>
                );
              })
            : null}
        </div>
      </div>
    </section>
  );
}

function MobileCalendarDay({
  dayNumber,
  date,
  isCurrent,
  isPast,
  currentDayNumber,
  nowIso,
  divisionCode,
  events,
  entries,
}: {
  dayNumber: number;
  date: string;
  isCurrent: boolean;
  isPast: boolean;
  currentDayNumber: number;
  nowIso: string;
  divisionCode?: string | null;
  events: SeasonRaceCalendar["events"];
  entries: Array<{
    edition: RaceCalendarEdition;
    stage: RaceCalendarEdition["stages"][number];
  }>;
}) {
  return (
    <section
      className={`rounded-2xl border p-4 [contain-intrinsic-size:auto_20rem] [content-visibility:auto] ${
        isCurrent
          ? "border-[#F2C94C] bg-[#FFF8D9]"
          : isPast
            ? "border-[#315B3E]/10 bg-[#F3F6F3]"
            : "border-[#315B3E]/15 bg-white"
      }`}
    >
      <div className="flex items-center justify-between gap-4">
        <div>
          <h3 className="text-xl font-black text-[#0B302B]">
            J{dayNumber}
          </h3>
          <p className="text-xs font-bold uppercase tracking-wide text-[#688176]">
            {formatShortDate(date)}
          </p>
        </div>

        {isCurrent ? (
          <span className="rounded-full bg-[#F2C94C] px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-[#17261E]">
            Aujourd’hui
          </span>
        ) : null}
      </div>

      {events.length > 0 ? (
        <div className="mt-4 space-y-2">
          {events.map((event) => (
            <SeasonEventBadge
              key={event.id}
              event={event}
            />
          ))}
        </div>
      ) : null}

      <div className="mt-4 space-y-2">
        {entries.map(({ edition, stage }, entryIndex) => {
          const style =
            RACE_CATEGORY_STYLE[
              edition.categoryCode
            ];
          const grandTourAccent = getGrandTourCalendarAccent(edition);
          const importance = getRaceImportance(edition);
          const displayName = getCalendarRaceDisplayName(edition);
          const slotConfig =
            RACE_DAY_SLOT_CONFIG[stage.daySlot];
          const startsSlot =
            entries[entryIndex - 1]?.stage
              .daySlot !== stage.daySlot;
          const isInternationalChampionship =
            isInternationalChampionshipEdition(edition);
          const isFederationSelection =
            isFederationSelectionEdition(edition);
          const currentTeamEngagement =
            getCurrentTeamEngagementBadge(edition);
          const registrationClosed =
            !isFederationSelection && isRaceRegistrationClosed({
              edition,
              currentDayNumber,
              divisionCode,
              now: new Date(nowIso),
            });
          const editionIsPast = isRaceEditionPast({
            edition,
            currentDayNumber,
          });

          return (
            <div key={stage.id} className="space-y-2">
            {startsSlot ? (
              <div className="flex items-center justify-between gap-3 rounded-lg bg-[#0B302B] px-3 py-2 text-white">
                <span className="text-[10px] font-black uppercase tracking-[0.16em]">
                  {slotConfig.label} · {slotConfig.departureLabel}
                </span>
                <span className="text-[9px] font-bold text-[#A9C6BB]">
                  Gel {slotConfig.registrationCutoffHour} h
                </span>
              </div>
            ) : null}
            <Link
              href={getCalendarEditionHref(edition, currentDayNumber)}
              aria-label={`${getCalendarEditionActionLabel(edition)} · ${displayName}`}
              data-registration-status={
                registrationClosed
                  ? "closed"
                  : "not-closed"
              }
              data-grand-tour-accent={grandTourAccent?.key}
              data-race-importance={importance ?? undefined}
              data-international-championship={
                isInternationalChampionship ? "true" : undefined
              }
              data-federation-selection={
                isFederationSelection ? "true" : undefined
              }
              title={
                registrationClosed
                  ? editionIsPast
                    ? `${displayName} · Voir les résultats`
                    : `${displayName} · Inscriptions closes`
                  : displayName
              }
              data-quadrennial-games-tile={isQuadrennialGamesCalendarEdition(edition) ? "true" : undefined}
              className={`${isQuadrennialGamesCalendarEdition(edition) ? gamesTile.tile : ""} relative flex items-center gap-3 overflow-hidden rounded-xl border px-3 py-3 shadow-sm transition hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#071A17] ${getSponsorObjectiveOutline(edition)}`}
              style={{
                borderColor:
                  grandTourAccent?.color ??
                  (importance === "monument" ? "#222222" : style.border),
                boxShadow: grandTourAccent
                  ? `0 0 0 2px ${grandTourAccent.color}`
                  : importance === "monument"
                    ? "0 0 0 2px rgba(34,34,34,0.65)"
                    : undefined,
                backgroundColor: style.background,
                backgroundImage:
                  registrationClosed
                    ? getClosedRacePattern(
                        style.foreground
                      )
                    : undefined,
                color: style.foreground,
              }}
            >
              <InternationalChampionshipStripe edition={edition} />
              <span className="rounded bg-black/15 px-2 py-1 text-[10px] font-black tracking-wider">
                {style.shortLabel}
              </span>

              <SponsorObjectiveBadges edition={edition} compact />
              {importance ? (
                <RaceImportanceBadge importance={importance} compact />
              ) : null}
              <RaceCountryFlag
                countryCode={edition.countryCode}
                countryName={edition.countryName}
                isNeutralHost={edition.isNeutralHost}
                className="border-white/70"
              />

              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-black">
                  {displayName}
                </span>
                <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[11px] font-semibold">
                  <span
                    data-mobile-race-profile={stage.profileType}
                    className="shrink-0 rounded-full bg-white/20 px-1.5 py-0.5 font-black"
                  >
                    {edition.calendarGroup?.profileLabel ??
                      getRaceProfileLabel(stage)}
                  </span>
                  <span className="min-w-0 truncate opacity-85">
                    {edition.calendarGroup
                      ? `${edition.calendarGroup.editionCount} épreuves`
                      : `${edition.raceFormat === "stage_race" ? `Étape ${stage.stageNumber} · ` : ""}${slotConfig.shortLabel} · ${stage.distanceKm.toLocaleString("fr-FR", { maximumFractionDigits: 0 })} km`}
                  </span>
                </span>
              </span>

              {currentTeamEngagement ? (
                <span
                  className="shrink-0 rounded-full bg-white/20 px-2 py-1 text-[10px] font-black"
                  title={currentTeamEngagement.title}
                >
                  ✓ {currentTeamEngagement.count} de votre équipe
                </span>
              ) : null}
            </Link>
            </div>
          );
        })}

        {entries.length === 0 &&
        events.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[#315B3E]/20 px-4 py-3 text-sm font-semibold text-[#688176]">
            Aucune course programmée.
          </p>
        ) : null}
      </div>
    </section>
  );
}

function getCalendarEditionActionLabel(edition: RaceCalendarEdition) {
  if (edition.isJuniorChampionship) return "Résultats juniors";
  if (edition.calendarGroup) return edition.calendarGroup.editionCount === 1 ? "Ouvrir l’épreuve" : `Ouvrir les ${edition.calendarGroup.editionCount} épreuves`;
  if (isProfessionalNationsCupEdition(edition)) return "Voir la Nations Cup";
  if (isInternationalChampionshipEdition(edition)) return "Voir les CC & CM";
  return "Ouvrir la course";
}

function getSponsorObjectiveOutline(edition: RaceCalendarEdition) {
  if (edition.isSponsorObjective) return "outline outline-2 outline-[#8B5CF6]";
  if (edition.isSecondarySponsorObjective) return "outline outline-1 outline-[#8B5CF6]/55";
  return "";
}

function SponsorObjectiveBadges({
  edition,
  compact = false,
}: {
  edition: RaceCalendarEdition;
  compact?: boolean;
}) {
  return (
    <>
      {edition.isSponsorObjective ? <SponsorObjectiveBadge compact={compact} /> : null}
      {edition.isSecondarySponsorObjective ? <SponsorObjectiveBadge compact={compact} kind="secondary" /> : null}
      {!edition.isSponsorObjective && !edition.isSecondarySponsorObjective && edition.sponsorInterest === "affinity" ? (
        <SponsorObjectiveBadge compact={compact} kind="affinity" />
      ) : null}
    </>
  );
}

function RaceCountryFlag({
  countryCode,
  countryName,
  isNeutralHost,
  className = "border-white",
}: {
  countryCode: string;
  countryName: string;
  isNeutralHost?: boolean;
  className?: string;
}) {
  if (isNeutralHost) {
    return <span className="shrink-0 text-[9px] font-black">Terrain neutre</span>;
  }
  return (
    <span
      role="img"
      aria-label={`Drapeau ${countryName}`}
      title={countryName}
      className={`fi fi-${countryCode.toLowerCase()} inline-block h-3.5 w-5 shrink-0 rounded-sm border shadow-sm ${className}`}
    />
  );
}

function SeasonEventBadge({
  event,
  compact = false,
}: {
  event: SeasonRaceCalendar["events"][number];
  compact?: boolean;
}) {
  const isNationsCup = event.eventType === "nations_cup";
  const currentTeamRiderCount = event.currentTeamInternationalRiderCount ?? 0;
  const content = (
    <>
      <span
        aria-hidden="true"
        className="h-2 w-2 shrink-0 rounded-full bg-[#176951]"
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate">{event.title}</span>
        {isNationsCup ? (
          <span className="mt-0.5 block text-[10px] font-semibold">
            5 coureurs par équipe nationale
          </span>
        ) : null}
      </span>
      {isNationsCup || currentTeamRiderCount > 0 ? (
        <span
          className={`${isNationsCup ? "w-full" : "ml-auto shrink-0"} rounded-full bg-white/65 px-2 py-0.5 text-[10px] font-black`}
          title={`${currentTeamRiderCount} coureur${currentTeamRiderCount === 1 ? "" : "s"} de votre équipe mobilisé${currentTeamRiderCount === 1 ? "" : "s"} sur ce créneau par les sélections nationales, toutes nationalités confondues`}
        >
          {isNationsCup
            ? `${currentTeamRiderCount} coureur${currentTeamRiderCount === 1 ? "" : "s"} de votre équipe`
            : <>✓ {currentTeamRiderCount} {compact ? "équipe" : "de votre équipe"}</>}
        </span>
      ) : null}
    </>
  );
  const className = `flex ${isNationsCup ? "flex-wrap" : ""} items-center gap-2 rounded-lg border border-[#B99525]/55 bg-[#FFF2C7] text-[#17261E] shadow-sm ${
    compact
      ? "px-2 py-1.5 text-[10px] font-extrabold"
      : "px-3 py-2.5 text-xs font-extrabold"
  }`;

  if (event.href) {
    return (
      <Link
        href={event.href}
        data-season-calendar-event={event.eventType}
        className={`${className} transition hover:border-[#8A6B16] hover:bg-[#FFE58A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#176951]`}
        title={event.description ?? event.title}
      >
        {content}
      </Link>
    );
  }

  return (
    <div
      className={className}
      title={event.description ?? event.title}
    >
      {content}
    </div>
  );
}

function formatShortDate(value: string) {
  return shortDateFormatter.format(
    new Date(`${value}T00:00:00Z`)
  );
}

function getClosedRacePattern(foregroundColor: string) {
  return foregroundColor.toUpperCase() === "#FFFFFF"
    ? CLOSED_RACE_PATTERN_ON_DARK
    : CLOSED_RACE_PATTERN_ON_LIGHT;
}
