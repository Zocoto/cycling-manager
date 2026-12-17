import type { GameExportData } from "@/lib/game/game-export";
import {
  RACE_CATEGORY_STYLE,
  RACE_DAY_SLOT_CONFIG,
  RACE_STAGE_TYPE_LABELS,
  getCalendarRaceDisplayName,
  getRaceImportance,
  getRaceProfileLabel,
  isCalendarRaceProfile,
  isFederationSelectionEdition,
  isRaceCategoryCode,
  isRaceEditionAvailableToCurrentTeam,
  isRaceEditionPast,
  matchesCalendarEventProfile,
  matchesCalendarRaceProfile,
  type CalendarRaceProfile,
  type RaceCalendarStage,
  type RaceCategoryCode,
  type SeasonCalendarDay,
  type SeasonCalendarEvent,
  type SeasonRaceCalendar,
} from "@/lib/game/race-calendar";
import type { AppLocale } from "@/lib/i18n/config";
import { CRITERIUM_DISCOVERY_SLUG } from "@/lib/tutorial/criterium-discovery-slug";

export type CalendarExportFilters = {
  scope: "team" | "all";
  showPast: boolean;
  categories: readonly RaceCategoryCode[];
  profile?: CalendarRaceProfile;
};

type CalendarExportEntry = {
  id: string;
  dayNumber: number;
  date: string;
  departure: string | null;
  title: string;
  category: RaceCategoryCode | null;
  countryCode: string | null;
  country: string | null;
  stageName: string | null;
  stageNumber: number | null;
  stageCount: number | null;
  profile: string | null;
  stageType: string | null;
  distanceKm: number | null;
  importance: "grand_tour" | "monument" | null;
  primaryObjective: boolean;
  secondaryObjective: boolean;
};

export type CalendarExportModel = {
  locale: AppLocale;
  gameYear: number;
  days: SeasonCalendarDay[];
  entries: CalendarExportEntry[];
};

const parisTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Paris",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const countriesInEnglish = new Intl.DisplayNames("en", { type: "region", fallback: "none" });
const categoryLabelsInEnglish: Record<RaceCategoryCode, string> = {
  elite: "Elite",
  world: "World",
  continental: "Continental",
  national: "National",
  regional: "Regional",
  local: "Local",
};
const stageTypeLabelsInEnglish: Record<RaceCalendarStage["stageType"], string> = {
  road: "Road race",
  individual_time_trial: "Individual time trial",
  team_time_trial: "Team time trial",
  prologue: "Individual prologue",
};
const profileLabelsInEnglish: Record<string, string> = {
  Plaine: "Flat",
  Vallonné: "Hilly",
  Montagne: "Mountain",
  Pavés: "Cobbles",
  "Contre-la-montre": "Time trial",
  Mixte: "Mixed",
  "Plaine / Vallonné": "Flat / Hilly",
  "Pavé / Vallonné": "Cobbles / Hilly",
  "Sprint / Pavé": "Sprint / Cobbles",
};
const eventLabelsInEnglish: Record<SeasonCalendarEvent["eventType"], string> = {
  season_opening: "Season opening",
  midseason_break: "Mid-season break",
  sponsor_renewal: "Sponsor renewal",
  national_time_trial_championships: "National time trial championships",
  national_road_championships: "National road championships",
  continental_championships: "Continental championships",
  world_championships: "World championships",
  nations_cup: "Nations Cup",
};

export function calendarCategoryLabel(category: RaceCategoryCode, locale: AppLocale) {
  return locale === "fr" ? RACE_CATEGORY_STYLE[category].label : categoryLabelsInEnglish[category];
}

export function calendarProfileLabel(profile: string, locale: AppLocale) {
  return locale === "fr" ? profile : profileLabelsInEnglish[profile] ?? profile;
}

function departureTime(stage: RaceCalendarStage) {
  const departure = stage.departureAt ? Date.parse(stage.departureAt) : NaN;
  if (Number.isFinite(departure)) return parisTime.format(departure);

  return `${RACE_DAY_SLOT_CONFIG[stage.daySlot].departureHour}:00`;
}

export function getCalendarPrintHref(filters: CalendarExportFilters) {
  const params = new URLSearchParams({ scope: filters.scope });
  if (filters.showPast) params.set("history", "1");
  for (const category of filters.categories) params.append("category", category);
  if (filters.profile) params.set("profile", filters.profile);
  return `/impression/calendrier?${params}`;
}

export function parseCalendarPrintFilters(params: Record<string, string | string[] | undefined>): CalendarExportFilters {
  const categories = typeof params.category === "string" ? [params.category] : params.category ?? [];
  const profile = params.profile;
  return {
    scope: params.scope === "all" ? "all" : "team",
    showPast: params.history === "1",
    categories: [...new Set(categories.filter(isRaceCategoryCode))],
    ...(typeof profile === "string" && isCalendarRaceProfile(profile) ? { profile } : {}),
  };
}

export function buildCalendarExportModel({
  calendar, filters, reputationPoints, now, locale,
}: {
  calendar: SeasonRaceCalendar;
  filters: CalendarExportFilters;
  reputationPoints: number;
  now: Date;
  locale: AppLocale;
}): CalendarExportModel {
  const days = calendar.days
    .filter((day) => filters.showPast || day.dayNumber >= calendar.currentDayNumber)
    .sort((a, b) => a.dayNumber - b.dayNumber);
  const dates = new Map(days.map((day) => [day.dayNumber, day.calendarDate]));
  const entries: CalendarExportEntry[] = [];
  const detailEvents = new Set<string>();

  for (const edition of calendar.editions) {
    if (edition.status === "cancelled" || edition.isJuniorChampionship || edition.slug === CRITERIUM_DISCOVERY_SLUG) continue;
    const international = isFederationSelectionEdition(edition);
    if (edition.competitionType !== "standard" && !international) continue;
    if (filters.categories.length && !filters.categories.includes(edition.categoryCode)) continue;
    if (filters.profile && !matchesCalendarRaceProfile(edition, filters.profile)) continue;

    const past = isRaceEditionPast({ edition, currentDayNumber: calendar.currentDayNumber });
    if (past && !filters.showPast) continue;
    if (filters.scope === "team" && !international && !past &&
      !isRaceEditionAvailableToCurrentTeam({ edition, now, reputationPoints })) continue;

    const liveStages = edition.stages.filter((stage) => stage.status !== "cancelled");
    const countryCode = edition.countryCode.toUpperCase();
    const country = locale === "en" && /^[A-Z]{2}$/.test(countryCode)
      ? countriesInEnglish.of(countryCode) ?? edition.countryName
      : edition.countryName;

    for (const stage of liveStages) {
      const date = dates.get(stage.dayNumber);
      if (!date) continue;

      entries.push({
        id: stage.id,
        dayNumber: stage.dayNumber,
        date,
        departure: departureTime(stage),
        title: getCalendarRaceDisplayName(edition),
        category: edition.categoryCode,
        countryCode: countryCode || null,
        country: country || null,
        stageName: edition.raceFormat === "stage_race" ? stage.name : null,
        stageNumber: edition.raceFormat === "stage_race" ? stage.stageNumber : null,
        stageCount: edition.raceFormat === "stage_race" ? edition.stages.length : null,
        profile: calendarProfileLabel(getRaceProfileLabel(stage), locale),
        stageType: locale === "fr" ? RACE_STAGE_TYPE_LABELS[stage.stageType] : stageTypeLabelsInEnglish[stage.stageType],
        distanceKm: stage.distanceKm > 0 ? stage.distanceKm : null,
        importance: getRaceImportance(edition),
        primaryObjective: edition.isSponsorObjective === true,
        secondaryObjective: edition.isSecondarySponsorObjective === true,
      });
      if (international) {
        detailEvents.add(`${edition.competitionType}:${stage.dayNumber}`);
      }
    }
  }

  for (const event of calendar.events) {
    if (filters.profile && !matchesCalendarEventProfile(event, filters.profile)) continue;
    const date = dates.get(event.dayNumber);
    if (!date) continue;
    const detailType = event.eventType === "continental_championships" ? "continental_championship"
      : event.eventType === "world_championships" ? "world_championship" : event.eventType;
    if (detailEvents.has(`${detailType}:${event.dayNumber}`)) continue;
    entries.push({
      id: event.id,
      dayNumber: event.dayNumber,
      date,
      departure: null,
      title: locale === "fr" ? event.title : eventLabelsInEnglish[event.eventType],
      category: null,
      countryCode: null,
      country: null,
      stageName: null,
      stageNumber: null,
      stageCount: null,
      profile: null,
      stageType: null,
      distanceKm: null,
      importance: null,
      primaryObjective: false,
      secondaryObjective: false,
    });
  }

  entries.sort((a, b) => a.dayNumber - b.dayNumber || (a.departure ?? "").localeCompare(b.departure ?? "") ||
    Number(b.importance === "grand_tour") - Number(a.importance === "grand_tour") ||
    a.title.localeCompare(b.title, locale) || a.id.localeCompare(b.id));

  return { locale, gameYear: calendar.gameYear, days, entries };
}

export function calendarObjectiveLabel(entry: CalendarExportEntry, locale: AppLocale) {
  if (entry.primaryObjective && entry.secondaryObjective) return locale === "fr" ? "Principal et secondaire" : "Primary and secondary";
  if (entry.primaryObjective) return locale === "fr" ? "Principal" : "Primary";
  if (entry.secondaryObjective) return locale === "fr" ? "Secondaire" : "Secondary";
  return null;
}

export function buildCalendarExportData({ entries, gameYear, locale }: CalendarExportModel): GameExportData {
  const title = locale === "fr" ? "Calendrier" : "Calendar";
  return {
    title: locale === "fr" ? `Calendrier de la saison ${gameYear}` : `Season ${gameYear} calendar`,
    filename: `cyclostratege-${title.toLowerCase()}-s${gameYear}`,
    sheets: [{
      name: title,
      columns: locale === "fr"
        ? ["Jour", "Date", "Départ (Paris)", "Course / événement", "Catégorie", "Pays", "Code pays", "Étape", "N° d’étape", "Nombre d’étapes", "Profil", "Type d’étape", "Distance (km)", "Importance", "Objectif sponsor"]
        : ["Day", "Date", "Start (Paris)", "Race / event", "Category", "Country", "Country code", "Stage", "Stage number", "Stage count", "Profile", "Stage type", "Distance (km)", "Importance", "Sponsor objective"],
      rows: entries.map((entry) => [
        entry.dayNumber, entry.date, entry.departure, entry.title,
        entry.category ? calendarCategoryLabel(entry.category, locale) : null, entry.country, entry.countryCode,
        entry.stageName, entry.stageNumber, entry.stageCount, entry.profile, entry.stageType,
        entry.distanceKm, entry.importance === "grand_tour" ? "Grand Tour" : entry.importance === "monument" ? "Monument" : null,
        calendarObjectiveLabel(entry, locale),
      ]),
    }],
  };
}

type CalendarPrintSlot = { departure: string | null; columns: CalendarExportEntry[][] };

export type CalendarPrintPage = { days: SeasonCalendarDay[]; slots: CalendarPrintSlot[] };

// Text wraps in the seven narrow day columns. Reserve space per line and split dense slots before printing.
const PRINT_PAGE_LINES = 52;

function entryLines(entry: CalendarExportEntry) {
  const titleLines = Math.max(1, Math.ceil((entry.title.length + (entry.category ? 9 : 0)) / 25));
  return titleLines + (entry.category ? 2 : 1) + (entry.primaryObjective || entry.secondaryObjective ? 1 : 0);
}

export function paginateCalendarForPrint(model: CalendarExportModel): CalendarPrintPage[] {
  const weekNumbers = [...new Set(model.days.map((day) => Math.floor((day.dayNumber - 1) / 7)))];
  const pages: CalendarPrintPage[] = [];

  for (const week of weekNumbers) {
    const days = model.days.filter((day) => Math.floor((day.dayNumber - 1) / 7) === week);
    const dayNumbers = new Set(days.map((day) => day.dayNumber));
    const weekEntries = model.entries.filter((entry) => dayNumbers.has(entry.dayNumber));
    const departures = [...new Set(weekEntries.map((entry) => entry.departure))]
      .sort((a, b) => (a ?? "").localeCompare(b ?? ""));
    let page: CalendarPrintPage = { days, slots: [] };
    let pageLines = 0;

    for (const departure of departures) {
      const remaining = days.map((day) => weekEntries.filter((entry) =>
        entry.dayNumber === day.dayNumber && entry.departure === departure));

      while (remaining.some((column) => column.length)) {
        const remainingLines = remaining.map((column) => column.reduce((total, entry) => total + entryLines(entry), 1));
        const rowLines = Math.max(...remainingLines);
        if (page.slots.length && pageLines + rowLines > PRINT_PAGE_LINES && PRINT_PAGE_LINES - pageLines < 12) {
          pages.push(page);
          page = { days, slots: [] };
          pageLines = 0;
        }

        const lineBudget = PRINT_PAGE_LINES - pageLines;
        let tallestColumn = 1;
        const columns = remaining.map((column) => {
          let columnLines = 1;
          const visible: CalendarExportEntry[] = [];
          while (column.length) {
            const lines = entryLines(column[0]);
            if (visible.length && columnLines + lines > lineBudget) break;
            const entry = column.shift();
            if (entry) visible.push(entry);
            columnLines += lines;
          }
          tallestColumn = Math.max(tallestColumn, columnLines);
          return visible;
        });
        page.slots.push({ departure, columns });
        pageLines += tallestColumn;
      }
    }

    pages.push(page);
  }

  return pages;
}
