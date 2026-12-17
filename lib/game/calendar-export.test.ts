import { describe, expect, it } from "vitest";

import {
  buildCalendarExportData,
  buildCalendarExportModel,
  getCalendarPrintHref,
  paginateCalendarForPrint,
  parseCalendarPrintFilters,
} from "./calendar-export";
import type { RaceCalendarEdition, RaceCalendarStage, SeasonRaceCalendar } from "./race-calendar";

function stage(id: string, dayNumber: number, patch: Partial<RaceCalendarStage> = {}): RaceCalendarStage {
  return {
    id, dayNumber, stageNumber: 1, name: "Départ – Arrivée", stageType: "road",
    status: "planned", profileType: "hilly", distanceKm: 112.5,
    daySlot: "early", departureAt: null, segments: [], ...patch,
  };
}

function edition(id: string, stages: RaceCalendarStage[], patch: Partial<RaceCalendarEdition> = {}): RaceCalendarEdition {
  return {
    id, stages, raceId: id, slug: id, name: `Tour ${id}`, shortName: null,
    countryCode: "FR", countryName: "France", categoryCode: "elite", categoryName: "Elite",
    prestigeRank: 1, raceFormat: "stage_race", competitionType: "standard",
    registrationClosesAt: "2026-12-05T07:00:00Z", wildcardClosesAt: null, withdrawalClosesAt: null,
    registrationPolicy: "open", minimumReputation: 0, minimumRosterSize: 1, maximumRosterSize: 4,
    engagedRiders: [], engagedRiderCount: 0, currentTeamRegistration: null, ...patch,
  };
}

function calendar(editions: RaceCalendarEdition[], patch: Partial<SeasonRaceCalendar> = {}): SeasonRaceCalendar {
  return {
    seasonId: "s6", seasonName: "Saison 6", gameYear: 6, startsOn: "2026-12-04", endsOn: "2026-12-31",
    days: Array.from({ length: 28 }, (_, index) => ({
      id: `day-${index + 1}`, dayNumber: index + 1,
      calendarDate: new Date(Date.UTC(2026, 11, 4 + index)).toISOString().slice(0, 10), label: null,
    })),
    currentDayNumber: 1, editions, events: [], ...patch,
  };
}

const now = new Date("2026-12-04T10:00:00Z");
const filters = { scope: "all" as const, showPast: false, categories: [] };

describe("calendar export", () => {
  it("exports Paris departure times, profiles, stage details and both sponsor flags", () => {
    const model = buildCalendarExportModel({
      calendar: calendar([edition("Prologue", [
        stage("first", 1, { departureAt: "2026-12-04T13:10:00Z", stageType: "prologue" }),
        stage("second", 2, { stageNumber: 2, daySlot: "late", profileType: "mountain" }),
      ], { countryCode: "PL", countryName: "Pologne", isGrandTour: true, isSponsorObjective: true, isSecondarySponsorObjective: true })]),
      filters, reputationPoints: 0, now, locale: "en",
    });
    const exported = buildCalendarExportData(model).sheets[0];

    expect(exported.rows).toEqual([
      [1, "2026-12-04", "14:10", "Grand Tour : Tour Prologue", "Elite", "Poland", "PL", "Départ – Arrivée", 1, 2, "Hilly", "Individual prologue", 112.5, "Grand Tour", "Primary and secondary"],
      [2, "2026-12-05", "18:00", "Grand Tour : Tour Prologue", "Elite", "Poland", "PL", "Départ – Arrivée", 2, 2, "Mountain", "Road race", 112.5, "Grand Tour", "Primary and secondary"],
    ]);
  });

  it("honors the team, history and category filters and hides cancelled rows", () => {
    const season = calendar([
      edition("before", [stage("before", 1)], { categoryCode: "local" }),
      edition("available", [stage("only-this", 2), stage("cancelled-stage", 2, { status: "cancelled" })], { categoryCode: "local" }),
      edition("other-category", [stage("not-selected", 2)]),
      edition("cancelled", [stage("cancelled-edition", 2)], { categoryCode: "local", status: "cancelled" }),
      edition("closed", [stage("open-to-none", 2)], { categoryCode: "local", registrationPolicy: "closed" }),
      edition("criterium-de-la-decouverte", [stage("tutorial", 2)], { categoryCode: "local" }),
    ], { currentDayNumber: 2 });
    const options = { calendar: season, reputationPoints: 0, now, locale: "fr" as const };
    const activeFilters = { scope: "team" as const, categories: ["local" as const], showPast: false };
    expect(buildCalendarExportModel({ ...options, filters: activeFilters }).entries.map(({ id }) => id)).toEqual(["only-this"]);
    expect(buildCalendarExportModel({ ...options, filters: { ...activeFilters, showPast: true } }).entries.map(({ id }) => id)).toEqual(["before", "only-this"]);
  });

  it("keeps the itinerary of a matching tour in the filtered export", () => {
    const season = calendar([
      edition("paved-tour", [
        stage("first", 1, { profileType: "flat" }),
        stage("cobbled", 2, { stageNumber: 2, profileVariant: "hilly_cobbles" }),
      ]),
      edition("paved-continental", [stage("other-category", 2, { profileType: "cobbles" })], { categoryCode: "continental" }),
      edition("hilly-tour", [stage("hilly", 2)]),
      edition("cancelled-cobbles", [stage("cancelled", 2, { profileType: "cobbles", status: "cancelled" })]),
    ]);
    const model = buildCalendarExportModel({
      calendar: season, filters: { ...filters, profile: "cobbles", categories: ["elite"] },
      reputationPoints: 0, now, locale: "fr",
    });
    expect(model.entries.map(({ id }) => id)).toEqual(["first", "cobbled"]);
  });

  it("keeps all entries across weeks and splits crowded starts without duplicates", () => {
    const editions = Array.from({ length: 35 }, (_, index) => edition(String(index), [stage(`dense-${index}`, 6)]));
    editions.push(edition("following", [stage("next", 8, { daySlot: "late" })]));
    const season = calendar(editions, { events: [{
      id: "opening", dayNumber: 1, eventType: "season_opening", title: "Ouverture de saison", description: null, href: null,
    }] });
    const model = buildCalendarExportModel({ calendar: season, filters, reputationPoints: 0, now, locale: "fr" });
    const pages = paginateCalendarForPrint(model);
    const printed = pages.flatMap(({ slots }) => slots.flatMap(({ columns }) => columns.flat()));

    expect(pages.filter(({ days }) => days[0].dayNumber === 1).length).toBeGreaterThan(1);
    expect(pages.find(({ days }) => days[0].dayNumber === 8)?.slots[0].departure).toBe("18:00");
    expect(printed.map(({ id }) => id).sort()).toEqual(model.entries.map(({ id }) => id).sort());
  });

  it("parses printable URLs while ignoring unknown categories", () => {
    expect(getCalendarPrintHref({ scope: "all", showPast: true, categories: ["world", "elite"] }))
      .toBe("/impression/calendrier?scope=all&history=1&category=world&category=elite");
    expect(parseCalendarPrintFilters({ scope: "all", history: "1", category: ["elite", "bogus", "elite", "local"] }))
      .toEqual({ scope: "all", showPast: true, categories: ["elite", "local"] });
    expect(getCalendarPrintHref({ ...filters, profile: "cobbles" })).toBe("/impression/calendrier?scope=all&profile=cobbles");
    expect(parseCalendarPrintFilters({ scope: "all", profile: "cobbles" })).toEqual({ ...filters, profile: "cobbles" });
    expect(parseCalendarPrintFilters({ scope: "all", profile: "bogus" })).toEqual(filters);
  });
});
