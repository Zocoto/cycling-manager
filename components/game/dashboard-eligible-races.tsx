import Link from "@/components/ui/app-link";
import { RaceImportanceBadge } from "@/components/game/race-importance-badge";
import { RacePreviewLink } from "@/components/game/race-preview-link";
import { SponsorObjectiveBadge } from "@/components/game/sponsor-objective-badge";
import {
  RACE_CATEGORY_STYLE,
  getCalendarRaceDisplayName,
  getGrandTourCalendarAccent,
  getRaceImportance,
  getRaceRegistrationDeadline,
  getRegistrationAvailability,
  isRaceEditionAvailableToCurrentTeam,
  type RaceCalendarEdition,
  type SeasonRaceCalendar,
} from "@/lib/game/race-calendar";
import { getRaceRegistrationHref } from "@/lib/game/race-navigation";

const DASHBOARD_RACE_HORIZON_DAYS = 4;

export type DashboardEligibleRace = {
  edition: RaceCalendarEdition;
  startDayNumber: number;
  endDayNumber: number;
  calendarDate: string | null;
  needsRegistrationAttention: boolean;
};

export function DashboardEligibleRaces({
  calendar,
  reputationPoints,
  riderCount,
  divisionCode,
  now = new Date(),
}: {
  calendar: SeasonRaceCalendar | null;
  reputationPoints: number;
  riderCount: number;
  divisionCode?: string | null;
  now?: Date;
}) {
  const races = calendar
    ? getOpenEligibleDashboardRaces({
        calendar,
        reputationPoints,
        riderCount,
        divisionCode,
        now,
        horizonDays: DASHBOARD_RACE_HORIZON_DAYS,
      })
    : [];

  return (
    <section
      aria-labelledby="dashboard-eligible-races-title"
      className="flex h-[15rem] min-h-0 w-full flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#F8FBF9] text-[#082A2A] shadow-[0_16px_40px_rgba(4,25,21,0.18)]"
    >
      <header className="flex shrink-0 items-center justify-between gap-4 border-b border-[#315B3E]/10 px-4 py-3">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[#278B70]">
            Calendrier court terme
          </p>
          <h3
            id="dashboard-eligible-races-title"
            className="mt-0.5 text-base font-black text-[#082A2A]"
          >
            Inscriptions à suivre
          </h3>
        </div>
        {calendar ? (
          <span className="rounded-full bg-[#E8F7F1] px-3 py-1.5 text-xs font-black text-[#176951]">
            J{calendar.currentDayNumber}
          </span>
        ) : null}
      </header>

      {races.length ? (
        <ol
          data-dashboard-race-scroll=""
          tabIndex={0}
          aria-label="Courses à engager ou inscriptions à corriger des quatre prochains jours"
          className="min-h-0 flex-1 divide-y divide-[#315B3E]/10 overflow-y-auto overscroll-contain [scrollbar-color:#7EB4A3_#E7F0EC] [scrollbar-gutter:stable] [scrollbar-width:thin] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#278B70]"
        >
          {races.map((race) => (
            <DashboardRaceListItem key={race.edition.id} race={race} />
          ))}
        </ol>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center px-6 py-8 text-center">
          <span
            aria-hidden="true"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-[#E8F7F1] text-xl text-[#176951]"
          >
            ✓
          </span>
          <p className="mt-3 text-sm font-black text-[#153C34]">
            Rien à engager aujourd’hui
          </p>
          <p className="mt-1 max-w-sm text-xs font-semibold leading-5 text-[#60756E]">
            Seules les inscriptions ouvertes, compatibles avec votre réputation
            et la taille de votre effectif apparaissent ici.
          </p>
        </div>
      )}

      <Link
        href="/jeu/calendrier"
        prefetchOnIntent
        className="flex shrink-0 items-center justify-between border-t border-[#315B3E]/10 bg-white px-4 py-2.5 text-[11px] font-black text-[#176951] transition hover:bg-[#E8F7F1]"
      >
        Ouvrir toutes les inscriptions
        <span aria-hidden="true">→</span>
      </Link>
    </section>
  );
}

function DashboardRaceListItem({ race }: { race: DashboardEligibleRace }) {
  const {
    edition,
    startDayNumber,
    endDayNumber,
    calendarDate,
    needsRegistrationAttention,
  } = race;
  const style = RACE_CATEGORY_STYLE[edition.categoryCode];
  const importance = getRaceImportance(edition);
  const grandTourAccent = getGrandTourCalendarAccent(edition);
  const displayName = getCalendarRaceDisplayName(edition);
  const registrationHref = getRaceRegistrationHref(edition.slug);
  const registration = edition.currentTeamRegistration;
  const actionLabel = needsRegistrationAttention
    ? "À corriger"
    : registration?.status === "accepted"
      ? "Voir l’inscription"
      : registration?.status === "pending"
        ? "Voir la demande"
        : registration?.status === "withdrawn"
          ? "Se réinscrire"
          : "S’inscrire";

  return (
    <li
      data-race-importance={importance ?? undefined}
      className={`group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2.5 px-4 transition hover:bg-white ${
        needsRegistrationAttention
          ? "bg-[#FFF0F1] ring-1 ring-inset ring-[#EF5B65]/55"
          : edition.isSponsorObjective
            ? "bg-[#F5EEFF] ring-1 ring-inset ring-[#8B5CF6]"
            : edition.isSecondarySponsorObjective
              ? "bg-[#FAF7FF] ring-1 ring-inset ring-[#8B5CF6]/55"
              : importance === "grand_tour"
                ? "bg-[#FFF9DF] ring-1 ring-inset ring-[#C59A19]/70"
                : importance === "monument"
                  ? "bg-[#F3F4F6] ring-1 ring-inset ring-[#222222]/65"
                  : ""
      }`}
    >
      <RacePreviewLink
        href={registrationHref}
        previewTarget={{ slug: edition.slug, stageNumber: null, raceEditionId: edition.id }}
        registrationLabel={actionLabel}
        prefetch={false}
        aria-label={`Aperçu du parcours · ${displayName}`}
        className="grid min-h-11 grid-cols-[auto_minmax(0,1fr)] items-center gap-2.5 rounded-lg py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#278B70]"
      >
        <span
          aria-hidden="true"
          className="h-8 w-1 rounded-full"
          style={{
            backgroundColor:
              grandTourAccent?.color ??
              (importance === "monument" ? "#222222" : style.background),
          }}
        />

        <span className="min-w-0">
          <span className="flex min-w-0 items-center gap-2">
            <span
              className={`fi fi-${edition.countryCode.toLowerCase()} shrink-0 rounded`}
              role="img"
              aria-label={`Drapeau ${edition.countryName}`}
            />
            {needsRegistrationAttention ? <RegistrationWarningIcon /> : null}
            {edition.isSponsorObjective ? (
              <span
                role="img"
                aria-label="Objectif sponsor"
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#8B5CF6] text-[11px] font-black text-white"
              >
                !
              </span>
            ) : null}
            {edition.isSecondarySponsorObjective ? (
              <SponsorObjectiveBadge kind="secondary" />
            ) : null}
            <span className="truncate text-[13px] font-black text-[#183F37] transition group-hover:text-[#176951]">
              {displayName}
            </span>
          </span>
          <span className="mt-1 flex min-w-0 items-center gap-1.5">
            {importance ? (
              <RaceImportanceBadge importance={importance} compact />
            ) : null}
            <span className="truncate text-[9px] font-bold uppercase tracking-[0.08em] text-[#789087]">
              {style.label} · {formatRaceDays(startDayNumber, endDayNumber)}
              {calendarDate ? ` · ${formatCalendarDate(calendarDate)}` : ""}
            </span>
          </span>
          {needsRegistrationAttention && registration ? (
            <span className="mt-0.5 block truncate text-[9px] font-black uppercase tracking-[0.08em] text-[#C4333E]">
              Start-list à revoir · {registration.rosterCount}/
              {edition.minimumRosterSize} coureurs
            </span>
          ) : null}
        </span>
      </RacePreviewLink>
      <Link
        href={registrationHref}
        aria-label={`${actionLabel} · ${displayName}`}
        title={needsRegistrationAttention
          ? "Inscription à revoir : la start-list ne respecte plus le contingent minimum"
          : undefined}
        className="flex min-h-11 items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#278B70]"
      >
        <span
          className={`rounded-lg px-2.5 py-1.5 text-[8px] font-black uppercase tracking-[0.08em] transition group-hover:text-white ${
            needsRegistrationAttention
              ? "bg-[#EF5B65] text-white group-hover:bg-[#C4333E]"
              : "bg-[#E8F7F1] text-[#176951] group-hover:bg-[#176951]"
          }`}
        >
          {actionLabel}
        </span>
      </Link>
    </li>
  );
}

export function getOpenEligibleDashboardRaces({
  calendar,
  reputationPoints,
  riderCount,
  divisionCode,
  now,
  horizonDays,
}: {
  calendar: SeasonRaceCalendar;
  reputationPoints: number;
  riderCount: number;
  divisionCode?: string | null;
  now: Date;
  horizonDays: number;
}): DashboardEligibleRace[] {
  const dateByDayNumber = new Map(
    calendar.days.map((day) => [day.dayNumber, day.calendarDate]),
  );

  return calendar.editions
    .flatMap((edition): DashboardEligibleRace[] => {
      if (
        edition.status === "cancelled" ||
        edition.status === "completed" ||
        edition.status === "in_progress"
      ) {
        return [];
      }

      const registration = edition.currentTeamRegistration;
      const needsRegistrationAttention =
        edition.competitionType === "standard" &&
        registration?.status === "accepted" &&
        registration.rosterCount < edition.minimumRosterSize;

      if (
        !needsRegistrationAttention &&
        riderCount < edition.minimumRosterSize
      ) {
        return [];
      }

      const closesAt = getRaceRegistrationDeadline({ edition, divisionCode });
      const availability = getRegistrationAvailability({
        policy: edition.registrationPolicy,
        closesAt,
        minimumReputation: edition.minimumReputation,
        reputationPoints,
        now,
      });

      if (
        !needsRegistrationAttention &&
        (availability !== "open" ||
          !isRaceEditionAvailableToCurrentTeam({
            edition,
            reputationPoints,
            now,
          }))
      ) {
        return [];
      }

      const activeStages = edition.stages.filter(
        (stage) => stage.status !== "cancelled",
      );
      if (!activeStages.length) return [];

      const startDayNumber = Math.min(
        ...activeStages.map((stage) => stage.dayNumber),
      );
      const endDayNumber = Math.max(
        ...activeStages.map((stage) => stage.dayNumber),
      );
      if (
        startDayNumber < calendar.currentDayNumber ||
        startDayNumber >
          calendar.currentDayNumber + Math.max(0, horizonDays)
      ) {
        return [];
      }

      return [
        {
          edition,
          startDayNumber,
          endDayNumber,
          calendarDate: dateByDayNumber.get(startDayNumber) ?? null,
          needsRegistrationAttention,
        },
      ];
    })
    .sort(
      (left, right) =>
        left.startDayNumber - right.startDayNumber ||
        left.edition.prestigeRank - right.edition.prestigeRank ||
        left.edition.name.localeCompare(right.edition.name, "fr"),
    );
}

function RegistrationWarningIcon() {
  return (
    <span
      role="img"
      aria-label="Attention, inscription à revoir"
      className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#EF5B65] text-white shadow-[0_2px_7px_rgba(196,51,62,0.32)]"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="h-3.5 w-3.5"
        fill="none"
      >
        <path
          d="M12 3.75 21 20.25H3L12 3.75Z"
          fill="currentColor"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path
          d="M12 9v5.2M12 17.4v.1"
          stroke="#7A1720"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}

function formatRaceDays(startDay: number, endDay: number) {
  return startDay === endDay ? `J${startDay}` : `J${startDay}–J${endDay}`;
}

function formatCalendarDate(value: string) {
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
    timeZone: "Europe/Paris",
  }).format(new Date(`${value}T12:00:00Z`));
}
