import Link from "@/components/ui/app-link";
import { RiderAvatar } from "@/components/game/rider-avatar";
import { RACE_CATEGORY_CODES, RACE_CATEGORY_STYLE, type RaceCategoryCode } from "@/lib/game/race-calendar";
import { ETAPOVORE_RACE_LOAD_BONUS_LABEL, RACE_LOAD_FREE_DAYS, getRaceLoadRuleDescription, getRaceLoadPenaltyLabel } from "@/lib/game/rider-race-load";
import {
  assignRiderPlanningEventLanes,
  countRiderPlannedDays,
  RIDER_PLANNING_EVENT_TYPES,
  type RiderPlanningEntry,
  type RiderPlanningEvent,
  type RiderPlanningEventStatus,
  type RiderPlanningEventType,
  type TeamRiderSeasonPlanning,
} from "@/lib/game/rider-season-planning";
import type { RiderJerseyAppearance } from "@/lib/rider-jersey";

const EVENT_TYPE_LABELS: Record<RiderPlanningEventType, string> = {
  race: "Course",
  form_camp: "Stage de forme",
  reconnaissance: "Reconnaissance",
  injury: "Blessure",
};

type PlanningEventStyle = { background: string; foreground: string; border: string };

const RACE_LEVELS_ASCENDING = [...RACE_CATEGORY_CODES].reverse();

const RACE_LEVEL_STYLES: Record<RaceCategoryCode, PlanningEventStyle> = {
  local: { background: "#DBEBFD", foreground: "#163251", border: "#8BAED7" },
  regional: { background: "#AECDF2", foreground: "#163251", border: "#688FBD" },
  national: { background: "#79A6DB", foreground: "#102A49", border: "#416FAD" },
  continental: { background: "#3D6DAE", foreground: "#FFFFFF", border: "#234878" },
  world: { background: "#284D8A", foreground: "#FFFFFF", border: "#172E56" },
  elite: { background: "#142653", foreground: "#FFFFFF", border: "#445B93" },
};

const EVENT_TYPE_STYLES: Record<RiderPlanningEventType, PlanningEventStyle> = {
  race: {
    background: "#E5EAF1",
    foreground: "#23354B",
    border: "#9FAFC5",
  },
  form_camp: {
    background: "#278B70",
    foreground: "#FFFFFF",
    border: "#176951",
  },
  reconnaissance: {
    background: "#C77A1B",
    foreground: "#FFFFFF",
    border: "#8B5311",
  },
  injury: {
    background: "#D94F4F",
    foreground: "#FFFFFF",
    border: "#A62E2E",
  },
};

const EVENT_STATUS_LABELS: Record<RiderPlanningEventStatus, string> = {
  completed: "Terminé",
  active: "En cours",
  upcoming: "À venir",
};

export function RiderSeasonPlanning({
  planning,
  jersey,
  jerseyByRiderId,
  variant = "team",
  showEventDetails = false,
}: {
  planning: TeamRiderSeasonPlanning;
  jersey: RiderJerseyAppearance;
  jerseyByRiderId?: ReadonlyMap<string, RiderJerseyAppearance>;
  variant?: "team" | "rider";
  showEventDetails?: boolean;
}) {
  const events = planning.riders.flatMap((rider) => rider.events);
  const upcomingEvents = events.filter(
    (event) => event.status === "upcoming",
  ).length;
  const activeEvents = events.filter(
    (event) => event.status === "active",
  ).length;
  const seasonLength = Math.max(...planning.days.map((day) => day.dayNumber), 1);
  const ridersWithEvents = planning.riders.filter(
    (rider) => rider.events.length > 0,
  ).length;

  return (
    <section className="overflow-hidden rounded-[2rem] border border-[#315B3E]/15 bg-white shadow-[0_18px_50px_rgba(19,60,46,0.1)]">
      <header className="bg-[linear-gradient(135deg,#071A17,#0B302B_55%,#176951)] px-5 py-6 text-white sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#9BE0BC]">
              {planning.seasonName} · J{planning.currentDayNumber}/{seasonLength}
            </p>
            <h2 className="mt-2 text-2xl font-black tracking-[-0.03em] sm:text-3xl">
              {variant === "rider"
                ? "Programme de la saison"
                : "Planning de l’effectif"}
            </h2>
            <p className="mt-2 max-w-3xl text-sm font-semibold leading-6 text-[#D6DFD2]">
              Courses, stages, reconnaissances et indisponibilités médicales
              sont réunis sur une seule ligne de temps.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <HeaderMetric label="En cours" value={activeEvents} />
            <HeaderMetric label="À venir" value={upcomingEvents} />
            <HeaderMetric
              label="Programmés"
              value={ridersWithEvents}
              suffix={variant === "team" ? `/${planning.riders.length}` : ""}
            />
          </div>
        </div>
        {planning.riders.some((rider) => rider.raceLoad) ? (
          <p className="mt-3 text-xs font-semibold text-[#D6DFD2]">
            {planning.riders.some((rider) => (rider.raceLoad?.gameYear ?? 5) >= 6)
              ? <>{getRaceLoadRuleDescription(6)} Le compteur repart à zéro chaque saison.</>
              : <>30 JDC sans malus, puis −1 de moral par JDC supplémentaire hors capacité Étapovore. Le compteur repart à zéro chaque saison.</>}
          </p>
        ) : null}
        <PlanningLegend hasUnclassifiedRaces={events.some((event) => event.type === "race" && !event.raceCategoryCode)} />
      </header>

      {planning.riders.length ? (
        <>
          <div className="overflow-x-auto">
            <div style={{ minWidth: 250 + seasonLength * 46 }}>
              <PlanningDayHeader
                days={planning.days}
                seasonLength={seasonLength}
                currentDayNumber={planning.currentDayNumber}
              />
              <div className="divide-y divide-[#315B3E]/10">
                {planning.riders.map((rider) => (
                  <PlanningRiderRow
                    key={rider.id}
                    rider={rider}
                    jersey={jerseyByRiderId?.get(rider.id) ?? jersey}
                    seasonLength={seasonLength}
                    currentDayNumber={planning.currentDayNumber}
                  />
                ))}
              </div>
            </div>
          </div>
          {variant === "rider" && showEventDetails && planning.riders[0] ? (
            <RiderEventDetails rider={planning.riders[0]} />
          ) : null}
        </>
      ) : (
        <div className="px-6 py-12 text-center">
          <p className="text-lg font-black text-[#183F37]">
            Aucun coureur dans l’effectif actif
          </p>
          <p className="mt-2 text-sm font-semibold text-[#60756E]">
            Le planning se remplira dès qu’un coureur rejoindra l’équipe.
          </p>
        </div>
      )}
    </section>
  );
}

function RiderRaceLoadSummary({ load }: { load: NonNullable<RiderPlanningEntry["raceLoad"]> }) {
  const warning = load.warning === "overloaded" ? "Calendrier surchargé"
    : load.warning === "projected" ? "Surcharge prévue"
    : load.warning === "approaching" ? "Seuil de surcharge proche" : null;
  return (
    <div className={`mt-1 text-[10px] font-bold leading-4 ${load.warning === "overloaded" ? "text-[#B84232]" : load.warning ? "text-[#986211]" : "text-[#60756E]"}`}>
      <p>{load.raceDays} / {RACE_LOAD_FREE_DAYS} JDC disputés</p>
      {load.projectedRaceDays > load.raceDays ? <p>Prévision : {load.projectedRaceDays} JDC</p> : null}
      {load.hasEtapovore ? <p className="text-[#176951]">{ETAPOVORE_RACE_LOAD_BONUS_LABEL}</p> : null}
      {warning ? <p>{warning} · {getRaceLoadPenaltyLabel(load.gameYear, Math.max(31, load.projectedRaceDays))}</p> : null}
    </div>
  );
}

function PlanningDayHeader({
  days,
  seasonLength,
  currentDayNumber,
}: {
  days: TeamRiderSeasonPlanning["days"];
  seasonLength: number;
  currentDayNumber: number;
}) {
  const dayByNumber = new Map(days.map((day) => [day.dayNumber, day]));

  return (
    <div className="grid grid-cols-[250px_minmax(0,1fr)] border-b border-[#315B3E]/15 bg-[#F3F8F6]">
      <div className="sticky left-0 z-30 flex items-end border-r border-[#315B3E]/15 bg-[#F3F8F6] px-5 py-3">
        <p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#60756E]">
          Coureur
        </p>
      </div>
      <div
        className="grid"
        style={{ gridTemplateColumns: `repeat(${seasonLength}, minmax(46px, 1fr))` }}
      >
        {Array.from({ length: seasonLength }, (_, index) => {
          const dayNumber = index + 1;
          const day = dayByNumber.get(dayNumber);
          const isCurrent = dayNumber === currentDayNumber;
          return (
            <div
              key={dayNumber}
              className={`border-r px-1 py-2 text-center ${
                dayNumber % 7 === 0
                  ? "border-r-2 border-r-[#315B3E]/30"
                  : "border-r-[#315B3E]/10"
              } ${isCurrent ? "bg-[#F2C94C]/30" : ""}`}
            >
              <p
                className={`text-[10px] font-black ${
                  isCurrent ? "text-[#71580A]" : "text-[#315B3E]"
                }`}
              >
                J{dayNumber}
              </p>
              <p className="mt-0.5 text-[8px] font-bold text-[#86968F]">
                {day ? formatCalendarDate(day.calendarDate) : "—"}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function PlanningRiderRow({
  rider,
  jersey,
  seasonLength,
  currentDayNumber,
}: {
  rider: RiderPlanningEntry;
  jersey: RiderJerseyAppearance;
  seasonLength: number;
  currentDayNumber: number;
}) {
  const layout = assignRiderPlanningEventLanes(rider.events);
  const plannedDays = countRiderPlannedDays(rider.events);
  const rowHeight = Math.max(70, layout.laneCount * 34 + 18);

  return (
    <article className="grid grid-cols-[250px_minmax(0,1fr)] bg-white">
      <div
        className="sticky left-0 z-20 flex items-center gap-3 border-r border-[#315B3E]/15 bg-white px-4 py-3"
        style={{ minHeight: rowHeight }}
      >
        <RiderAvatar
          profileKey={rider.avatarProfileKey}
          seed={rider.avatarSeed}
          riderId={rider.id}
          age={rider.age}
          jersey={jersey}
          label={`Portrait de ${rider.firstName} ${rider.lastName}`}
          className="h-12 w-12 shrink-0"
        />
        <div className="min-w-0">
          <Link
            href={`/jeu/coureurs/${rider.id}`}
            target="_blank"
            rel="noreferrer"
            className="block truncate text-sm font-black text-[#183F37] transition hover:text-[#176951]"
          >
            {rider.firstName} {rider.lastName} ↗
          </Link>
          <p className="mt-1 flex items-center gap-1.5 text-[10px] font-bold text-[#60756E]">
            <span
              className={`fi fi-${rider.countryCode.toLowerCase()} rounded-sm`}
              role="img"
              aria-label={`Drapeau ${rider.countryName}`}
            />
            {plannedDays} jour{plannedDays > 1 ? "s" : ""} occupé{plannedDays > 1 ? "s" : ""}
          </p>
          {rider.raceLoad ? <RiderRaceLoadSummary load={rider.raceLoad} /> : null}
        </div>
      </div>
      <div
        className="relative"
        style={{ minHeight: rowHeight }}
        aria-label={`Planning de ${rider.firstName} ${rider.lastName}`}
      >
        <TimelineGrid
          seasonLength={seasonLength}
          currentDayNumber={currentDayNumber}
          rowHeight={rowHeight}
        />
        <div
          className="absolute inset-0 grid content-center gap-y-1 py-2"
          style={{
            gridTemplateColumns: `repeat(${seasonLength}, minmax(46px, 1fr))`,
            gridTemplateRows: `repeat(${layout.laneCount}, 30px)`,
          }}
        >
          {layout.events.map((event) => (
            <PlanningEventBar key={`${event.id}:${event.startDay}`} event={event} />
          ))}
        </div>
        {rider.events.length === 0 ? (
          <p className="absolute inset-0 flex items-center px-4 text-xs font-bold italic text-[#8A9993]">
            Aucun engagement ni indisponibilité programmé.
          </p>
        ) : null}
      </div>
    </article>
  );
}

function TimelineGrid({
  seasonLength,
  currentDayNumber,
  rowHeight,
}: {
  seasonLength: number;
  currentDayNumber: number;
  rowHeight: number;
}) {
  return (
    <div
      aria-hidden="true"
      className="absolute inset-0 grid"
      style={{
        minHeight: rowHeight,
        gridTemplateColumns: `repeat(${seasonLength}, minmax(46px, 1fr))`,
      }}
    >
      {Array.from({ length: seasonLength }, (_, index) => {
        const dayNumber = index + 1;
        return (
          <span
            key={dayNumber}
            className={`border-r ${
              dayNumber % 7 === 0
                ? "border-r-2 border-r-[#315B3E]/25"
                : "border-r-[#315B3E]/10"
            } ${
              dayNumber === currentDayNumber
                ? "bg-[#F2C94C]/12"
                : dayNumber < currentDayNumber
                  ? "bg-[#F3F8F6]/45"
                  : ""
            }`}
          />
        );
      })}
    </div>
  );
}

function PlanningEventBar({
  event,
}: {
  event: RiderPlanningEvent & { lane: number };
}) {
  const category = event.type === "race" ? event.raceCategoryCode : null;
  const style = getPlanningEventStyle(event);
  const days = event.endDay > event.startDay
    ? `J${event.startDay}–J${event.endDay}`
    : `J${event.startDay}`;
  const completedStyle = event.type === "race" ? "border-dashed" : "opacity-75";
  const className = `relative z-10 mx-0.5 flex min-w-0 items-center truncate rounded-lg border px-2 text-[9px] font-black shadow-sm transition ${
    event.status === "completed" ? completedStyle : ""
  } ${event.href ? "hover:-translate-y-0.5 hover:shadow-md" : ""}`;
  const content = (
    <>
      <span className="mr-1.5 shrink-0" aria-hidden="true">
        {event.type === "race" && event.status === "completed" ? "◇" : eventIcon(event.type)}
      </span>
      <span className="truncate">{event.title}</span>
    </>
  );
  const sharedProps = {
    className,
    "data-planning-event-type": event.type,
    "data-planning-race-category": category ?? undefined,
    style: {
      gridColumn: `${event.startDay} / ${event.endDay + 1}`,
      gridRow: event.lane + 1,
      backgroundColor: style.background,
      borderColor: style.border,
      color: style.foreground,
    },
    title: `${event.title} · ${event.detail} · ${days} · ${EVENT_STATUS_LABELS[event.status]}`,
    "aria-label": [
      EVENT_TYPE_LABELS[event.type],
      category ? RACE_CATEGORY_STYLE[category].label : null,
      event.title,
      days,
      EVENT_STATUS_LABELS[event.status],
    ].filter(Boolean).join(" · "),
  };

  return event.href ? (
    <Link href={event.href} {...sharedProps}>
      {content}
    </Link>
  ) : (
    <div {...sharedProps}>{content}</div>
  );
}

function RiderEventDetails({ rider }: { rider: RiderPlanningEntry }) {
  const plannedDays = countRiderPlannedDays(rider.events);
  return (
    <div className="border-t border-[#315B3E]/12 bg-[#F7FAF8] px-5 py-6 sm:px-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#278B70]">
            Détail du programme
          </p>
          <h3 className="mt-1 text-xl font-black text-[#183F37]">
            {rider.events.length} événement
            {rider.events.length > 1 ? "s" : ""} cette saison
          </h3>
        </div>
        <p className="text-xs font-bold text-[#60756E]">
          {plannedDays} journée{plannedDays > 1 ? "s" : ""} occupée{plannedDays > 1 ? "s" : ""}
        </p>
      </div>
      {rider.events.length ? (
        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {rider.events.map((event) => {
            const style = getPlanningEventStyle(event);
            const content = (
              <article className="h-full rounded-2xl border border-[#315B3E]/10 bg-white p-4 transition hover:border-[#278B70]/35 hover:shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <span
                    className="rounded-full border px-2.5 py-1 text-[9px] font-black uppercase tracking-[0.1em]"
                    style={{
                      color: style.foreground,
                      backgroundColor: style.background,
                      borderColor: style.border,
                    }}
                  >
                    {EVENT_TYPE_LABELS[event.type]}
                  </span>
                  <span className="text-[9px] font-black uppercase tracking-[0.1em] text-[#60756E]">
                    {EVENT_STATUS_LABELS[event.status]}
                  </span>
                </div>
                <h4 className="mt-3 font-black text-[#183F37]">
                  {event.title}
                </h4>
                <p className="mt-1 text-xs font-semibold leading-5 text-[#60756E]">
                  {event.detail}
                </p>
                <p className="mt-3 text-xs font-black text-[#176951]">
                  {(event.raceDayRanges ?? [event]).map(({ startDay, endDay }) =>
                    endDay > startDay ? `J${startDay} → J${endDay}` : `J${startDay}`,
                  ).join(" · ")}
                </p>
              </article>
            );
            return event.href ? (
              <Link key={event.id} href={event.href} className="block">
                {content}
              </Link>
            ) : (
              <div key={event.id}>{content}</div>
            );
          })}
        </div>
      ) : (
        <p className="mt-4 rounded-2xl border border-dashed border-[#315B3E]/20 bg-white p-5 text-sm font-semibold text-[#60756E]">
          Aucun événement n’est encore enregistré pour ce coureur.
        </p>
      )}
    </div>
  );
}

function getPlanningEventStyle(event: RiderPlanningEvent) {
  return event.type === "race" && event.raceCategoryCode
    ? RACE_LEVEL_STYLES[event.raceCategoryCode]
    : EVENT_TYPE_STYLES[event.type];
}

function PlanningLegend({ hasUnclassifiedRaces }: { hasUnclassifiedRaces: boolean }) {
  return (
    <div className="mt-5 flex flex-wrap items-start gap-2">
      <div role="group" aria-label="Catégories de course" className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-white/10 bg-white/10 px-3 py-1.5">
        <span className="text-[9px] font-black uppercase tracking-[0.11em] text-[#F4F8F5]">Courses</span>
        {RACE_LEVELS_ASCENDING.map((category) => (
          <RaceLegendSwatch
            key={category}
            category={category}
            label={RACE_CATEGORY_STYLE[category].label}
            background={RACE_LEVEL_STYLES[category].background}
          />
        ))}
        {hasUnclassifiedRaces ? <RaceLegendSwatch label="Sans catégorie" background={EVENT_TYPE_STYLES.race.background} /> : null}
      </div>
      {RIDER_PLANNING_EVENT_TYPES.filter((type) => type !== "race").map((type) => (
        <span
          key={type}
          className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/10 px-3 py-1.5 text-[9px] font-black uppercase tracking-[0.11em] text-[#F4F8F5]"
        >
          <span
            className="h-2.5 w-2.5 rounded-full"
            data-planning-legend-type={type}
            style={{ backgroundColor: EVENT_TYPE_STYLES[type].background }}
          />
          {EVENT_TYPE_LABELS[type]}
        </span>
      ))}
    </div>
  );
}

function RaceLegendSwatch({ category, label, background }: {
  category?: RaceCategoryCode;
  label: string;
  background: string;
}) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap text-[10px] font-bold text-[#F4F8F5]">
      <span
        aria-hidden="true"
        className="h-2.5 w-2.5 rounded-[3px] border border-white/40"
        data-planning-legend-race-category={category ?? "unclassified"}
        style={{ backgroundColor: background }}
      />
      {label}
    </span>
  );
}

function HeaderMetric({
  label,
  value,
  suffix = "",
}: {
  label: string;
  value: number;
  suffix?: string;
}) {
  return (
    <div className="min-w-20 rounded-xl border border-white/10 bg-white/10 px-3 py-2 text-center">
      <p className="text-lg font-black text-[#F2C94C]">
        {value}
        {suffix}
      </p>
      <p className="text-[8px] font-black uppercase tracking-[0.12em] text-[#BFD1C6]">
        {label}
      </p>
    </div>
  );
}

function eventIcon(type: RiderPlanningEventType) {
  if (type === "race") return "◆";
  if (type === "form_camp") return "↗";
  if (type === "reconnaissance") return "⌖";
  return "✚";
}

function formatCalendarDate(value: string) {
  const [, month, day] = value.split("-");
  return day && month ? `${day}/${month}` : value;
}
