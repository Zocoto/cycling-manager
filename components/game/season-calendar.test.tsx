import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  RACE_CATEGORY_CODES,
  type RaceCalendarEdition,
  type SeasonRaceCalendar,
} from "@/lib/game/race-calendar";

import {
  SeasonCalendar,
  isQuadrennialGamesCalendarEdition,
  getCalendarEditionHref,
  getVisibleCalendarRaceEditions,
  getVisibleStandardCalendarEditions,
  getNationsCupCalendarEvent,
} from "./season-calendar";

const calendarSource = readFileSync(
  new URL("./season-calendar.tsx", import.meta.url),
  "utf8",
);

describe("SeasonCalendar", () => {
  it.each([
    { gameYear: 6, startsOn: "2026-12-04", endsOn: "2026-12-31", length: 28 },
    { gameYear: 7, startsOn: "2027-01-01", endsOn: "2027-02-04", length: 35 },
  ])("affiche les bonnes semaines et journées sur PC et mobile en S$gameYear", ({ gameYear, startsOn, endsOn, length }) => {
    const calendar: SeasonRaceCalendar = {
      seasonId: `s${gameYear}`, seasonName: `Saison ${gameYear}`, gameYear, startsOn, endsOn,
      currentDayNumber: 1, events: [], editions: [],
      days: Array.from({ length }, (_, index) => ({
        id: `day-${index + 1}`, dayNumber: index + 1, label: null,
        calendarDate: new Date(Date.parse(startsOn) + index * 86_400_000).toISOString().slice(0, 10),
      })),
    };
    const markup = renderToStaticMarkup(
      <SeasonCalendar calendar={calendar} reputationPoints={100} nowIso={`${startsOn}T07:00:00Z`} />,
    );
    expect(markup.match(/aria-label="Semaine \d+,/g)).toHaveLength(length / 7);
    expect(markup.match(/>J\d+<\/h3>/g)).toHaveLength(length);
    expect(markup).toContain(`>J${length}</h3>`);
    expect(markup).not.toContain(`>J${length + 1}<`);
  });

  it("highlights only actual Games editions, not the ordinary Nations Cup", () => {
    const edition = { competitionType: "nations_cup", name: "Jeux quadriennaux · Course en ligne" } as RaceCalendarEdition;
    expect(isQuadrennialGamesCalendarEdition(edition)).toBe(true);
    expect(isQuadrennialGamesCalendarEdition({ ...edition, name: "Nations Cup · Vallons" })).toBe(false);
    expect(isQuadrennialGamesCalendarEdition({ ...edition, competitionType: "standard" })).toBe(false);
    expect(calendarSource.match(/data-quadrennial-games-tile=/g)).toHaveLength(3);
    const dashboard = readFileSync(new URL("../../app/jeu/page.tsx", import.meta.url), "utf8");
    expect(dashboard).not.toContain("DashboardGamesShortcut");
  });
  it("abrège Grand Tour en GT dans le calendrier mobile", () => {
    const mobileCalendarSource = calendarSource.slice(
      calendarSource.indexOf("function MobileCalendarDay"),
    );

    expect(mobileCalendarSource).toContain(
      '<RaceImportanceBadge importance={importance} compact />',
    );
  });

  it("conserve le profil visible sur mobile avec un macaron GT ou Monument", () => {
    const grandTour = createEdition({
      id: "grand-tour-profile",
      name: "Grand Tour de test",
      categoryCode: "elite",
      dayNumber: 1,
      daySlot: "early",
      registrationClosesAt: "2026-08-02T08:00:00Z",
      accepted: false,
      isGrandTour: true,
      raceFormat: "stage_race",
    });
    const monument = createEdition({
      id: "monument-profile",
      name: "Monument de test",
      categoryCode: "elite",
      dayNumber: 2,
      daySlot: "late",
      registrationClosesAt: "2026-08-03T08:00:00Z",
      accepted: false,
      isMonument: true,
    });
    grandTour.stages[0].profileType = "hilly";
    monument.stages[0].profileType = "cobbles";

    const calendar: SeasonRaceCalendar = {
      seasonId: "season-mobile-profiles",
      seasonName: "Saison profils mobiles",
      gameYear: 3,
      startsOn: "2026-08-01",
      endsOn: "2026-08-28",
      currentDayNumber: 1,
      days: Array.from({ length: 28 }, (_, index) => ({
        id: `day-${index + 1}`,
        dayNumber: index + 1,
        calendarDate: new Date(Date.UTC(2026, 7, 1 + index))
          .toISOString()
          .slice(0, 10),
        label: null,
      })),
      events: [],
      editions: [grandTour, monument],
    };

    const markup = renderToStaticMarkup(
      <SeasonCalendar
        calendar={calendar}
        reputationPoints={100}
        nowIso="2026-08-01T07:00:00Z"
      />,
    );

    expect(markup).toContain('data-race-importance="grand_tour"');
    expect(markup).toContain('data-race-importance="monument"');
    expect(markup).toContain('data-mobile-race-profile="hilly"');
    expect(markup).toContain('data-mobile-race-profile="cobbles"');
    expect(markup).toContain("Profil de course");
    expect(markup).toContain('<option value="cobbles">Pavés</option>');
    expect(markup).not.toContain('<option value="sprint">');
    expect(markup).toContain("Vallonné");
    expect(markup).toContain("Pavés");
  });

  it("évite une troisième copie des courses et isole le rendu hors écran", () => {
    expect(calendarSource).not.toContain("profileEntries");
    expect(calendarSource).toContain("[content-visibility:auto]");
    expect(calendarSource).toContain('type CalendarView = "planning" | "list"');
  });

  it("distingue les objectifs secondaires, les objectifs communs et les affinités sur ordinateur et mobile", () => {
    const secondary: RaceCalendarEdition = {
      ...createEdition({
        id: "sponsor-secondaire",
        name: "Objectif secondaire",
        categoryCode: "continental",
        dayNumber: 1,
        daySlot: "early",
        registrationClosesAt: "2026-08-01T12:00:00Z",
        accepted: false,
      }),
      isSecondarySponsorObjective: true,
      sponsorInterest: "affinity",
    };
    const both = {
      ...createEdition({
        id: "deux-sponsors",
        name: "Objectif commun",
        categoryCode: "continental",
        dayNumber: 2,
        daySlot: "early",
        registrationClosesAt: "2026-08-02T12:00:00Z",
        accepted: false,
      }),
      isSponsorObjective: true,
      isSecondarySponsorObjective: true,
    };
    const affinity: RaceCalendarEdition = {
      ...createEdition({
        id: "affinite-sportive",
        name: "Course d’affinité",
        categoryCode: "continental",
        dayNumber: 3,
        daySlot: "early",
        registrationClosesAt: "2026-08-03T12:00:00Z",
        accepted: false,
      }),
      sponsorInterest: "affinity",
    };
    const calendar: SeasonRaceCalendar = {
      seasonId: "season-sponsor-objectives",
      seasonName: "Saison de test",
      gameYear: 3,
      startsOn: "2026-08-01",
      endsOn: "2026-08-28",
      currentDayNumber: 1,
      days: Array.from({ length: 28 }, (_, index) => ({
        id: `day-${index + 1}`,
        dayNumber: index + 1,
        calendarDate: new Date(Date.UTC(2026, 7, 1 + index)).toISOString().slice(0, 10),
        label: null,
      })),
      events: [],
      editions: [secondary, both, affinity],
    };
    const markup = renderToStaticMarkup(
      <SeasonCalendar calendar={calendar} reputationPoints={100} nowIso="2026-08-01T07:00:00Z" />,
    );
    const links = markup.match(/<a\b[^>]*>[\s\S]*?<\/a>/g) ?? [];
    const raceLinks = (id: string) => links.filter((link) => link.includes(`href="/jeu/courses/${id}#inscription"`));

    expect(markup).toContain("</span>Objectif sponsor secondaire</span>");
    expect(raceLinks(secondary.id)).toHaveLength(2);
    for (const link of raceLinks(secondary.id)) {
      expect(link).toContain('aria-label="Objectif sponsor secondaire"');
      expect(link).toContain("outline outline-1 outline-[#8B5CF6]/55");
      expect(link).not.toContain('aria-label="Objectif sponsor principal"');
      expect(link).not.toContain('aria-label="Affinité sportive"');
    }
    expect(raceLinks(both.id)).toHaveLength(2);
    for (const link of raceLinks(both.id)) {
      expect(link).toContain('aria-label="Objectif sponsor principal"');
      expect(link).toContain('aria-label="Objectif sponsor secondaire"');
      expect(link).toContain("outline outline-2 outline-[#8B5CF6]");
      expect(link).not.toContain("outline-[#8B5CF6]/55");
    }
    expect(raceLinks(affinity.id)).toHaveLength(2);
    for (const link of raceLinks(affinity.id)) {
      expect(link).toContain('aria-label="Affinité sportive"');
      expect(link).not.toContain('aria-label="Objectif sponsor secondaire"');
    }
  });

  it("hachure les inscriptions closes dans toutes les catégories sans hachurer une course ouverte", () => {
    const closedEditions =
      RACE_CATEGORY_CODES.map(
        (categoryCode, index) =>
          createEdition({
            id: `closed-${categoryCode}`,
            name: `Course ${categoryCode}`,
            categoryCode,
            dayNumber: 1,
            daySlot:
              index % 2 === 0
                ? "early"
                : "late",
            registrationClosesAt:
              "2026-07-26T10:00:00Z",
            accepted: true,
          })
      );
    const openEdition = createEdition({
      id: "open-national",
      name: "Course ouverte",
      categoryCode: "national",
      dayNumber: 2,
      daySlot: "early",
      registrationClosesAt:
        "2026-07-27T08:00:00Z",
      accepted: false,
    });
    const calendar: SeasonRaceCalendar = {
      seasonId: "season-1",
      seasonName: "Saison test",
      gameYear: 1,
      startsOn: "2026-07-26",
      endsOn: "2026-08-22",
      currentDayNumber: 1,
      days: Array.from(
        { length: 28 },
        (_, index) => ({
          id: `day-${index + 1}`,
          dayNumber: index + 1,
          calendarDate: new Date(
            Date.UTC(2026, 6, 26 + index)
          )
            .toISOString()
            .slice(0, 10),
          label: null,
        })
      ),
      events: [],
      editions: [
        ...closedEditions,
        openEdition,
      ],
    };

    const markup = renderToStaticMarkup(
      <SeasonCalendar
        calendar={calendar}
        reputationPoints={100}
        nowIso="2026-07-26T10:00:00Z"
      />
    );

    expect(markup).toContain(
      "Hachuré : inscriptions closes"
    );
    expect(
      markup.match(
        /data-registration-status="closed"/g
      )?.length
    ).toBeGreaterThanOrEqual(
      RACE_CATEGORY_CODES.length
    );
    expect(markup).toContain(
      'data-registration-status="not-closed"'
    );
    expect(markup).toContain(
      "repeating-linear-gradient"
    );

    for (const edition of closedEditions) {
      expect(markup).toContain(
        `${edition.name} · Inscriptions closes`
      );
    }
  });

  it("met en valeur les trois Grands Tours avec leur liseré national", () => {
    const calendar: SeasonRaceCalendar = {
      seasonId: "season-grand-tours",
      seasonName: "Saison des Grands Tours",
      gameYear: 1,
      startsOn: "2026-08-01",
      endsOn: "2026-08-28",
      currentDayNumber: 1,
      days: Array.from({ length: 28 }, (_, index) => ({
        id: `day-${index + 1}`,
        dayNumber: index + 1,
        calendarDate: new Date(Date.UTC(2026, 7, 1 + index))
          .toISOString()
          .slice(0, 10),
        label: null,
      })),
      events: [],
      editions: [
        createEdition({
          id: "corsa-delle-regioni",
          name: "Corsa delle Regioni",
          categoryCode: "elite",
          countryCode: "IT",
          dayNumber: 1,
          daySlot: "early",
          registrationClosesAt: "2026-08-02T08:00:00Z",
          accepted: false,
          isGrandTour: true,
          raceFormat: "stage_race",
        }),
        createEdition({
          id: "boucle-des-provinces",
          name: "Boucle des Provinces",
          categoryCode: "elite",
          countryCode: "FR",
          dayNumber: 2,
          daySlot: "early",
          registrationClosesAt: "2026-08-03T08:00:00Z",
          accepted: false,
          isGrandTour: true,
          raceFormat: "stage_race",
        }),
        createEdition({
          id: "ruta-de-las-sierras",
          name: "Ruta de las Sierras",
          categoryCode: "elite",
          countryCode: "ES",
          dayNumber: 3,
          daySlot: "early",
          registrationClosesAt: "2026-08-04T08:00:00Z",
          accepted: false,
          isGrandTour: true,
          raceFormat: "stage_race",
        }),
      ],
    };

    const markup = renderToStaticMarkup(
      <SeasonCalendar
        calendar={calendar}
        reputationPoints={100}
        nowIso="2026-08-01T07:00:00Z"
      />,
    );

    expect(markup).toContain('data-grand-tour-accent="italy"');
    expect(markup).toContain('data-grand-tour-accent="france"');
    expect(markup).toContain('data-grand-tour-accent="spain"');
    expect(markup.match(/data-race-importance="grand_tour"/g)?.length).toBeGreaterThanOrEqual(3);
    expect(markup).toContain("Grand Tour : Corsa delle Regioni");
    expect(markup).toContain("Grand Tour : Boucle des Provinces");
    expect(markup).toContain("Grand Tour : Ruta de las Sierras");
    expect(markup).toContain("0 0 0 2px #F0A1BB");
    expect(markup).toContain("0 0 0 2px #F2C94C");
    expect(markup).toContain("0 0 0 2px #E05252");
  });

  it("distingue un Monument des autres courses élite", () => {
    const monument = createEdition({
      id: "enfer-des-dunes",
      name: "Enfer des Dunes",
      categoryCode: "elite",
      countryCode: "FR",
      dayNumber: 4,
      daySlot: "early",
      registrationClosesAt: "2026-08-04T08:00:00Z",
      accepted: false,
      isMonument: true,
    });
    const calendar: SeasonRaceCalendar = {
      seasonId: "season-monument",
      seasonName: "Saison des Monuments",
      gameYear: 1,
      startsOn: "2026-08-01",
      endsOn: "2026-08-28",
      currentDayNumber: 1,
      days: Array.from({ length: 28 }, (_, index) => ({
        id: `day-${index + 1}`,
        dayNumber: index + 1,
        calendarDate: new Date(Date.UTC(2026, 7, 1 + index))
          .toISOString()
          .slice(0, 10),
        label: null,
      })),
      events: [],
      editions: [monument],
    };

    const markup = renderToStaticMarkup(
      <SeasonCalendar
        calendar={calendar}
        reputationPoints={100}
        nowIso="2026-08-01T07:00:00Z"
      />,
    );

    expect(markup).toContain('data-race-importance="monument"');
    expect(markup).toContain('aria-label="Course majeure : Monument"');
    expect(markup).toContain("#222222");
  });

  it("affiche les championnats internationaux en consultation avec le liseré arc-en-ciel", () => {
    const championship = createEdition({
      id: "championnats-du-monde",
      name: "Championnats du monde",
      categoryCode: "world",
      countryCode: "CA",
      dayNumber: 26,
      daySlot: "late",
      registrationClosesAt: "2026-08-26T12:00:00Z",
      accepted: false,
      competitionType: "world_championship",
    });
    championship.registrationPolicy = "closed";
    championship.engagedRiderCount = 37;
    championship.currentTeamInternationalRiderCount = 2;
    const calendar: SeasonRaceCalendar = {
      seasonId: "season-worlds",
      seasonName: "Saison des Mondiaux",
      gameYear: 3,
      startsOn: "2026-08-01",
      endsOn: "2026-08-28",
      currentDayNumber: 20,
      days: Array.from({ length: 28 }, (_, index) => ({
        id: `day-${index + 1}`,
        dayNumber: index + 1,
        calendarDate: new Date(Date.UTC(2026, 7, 1 + index))
          .toISOString()
          .slice(0, 10),
        label: null,
      })),
      events: [],
      editions: [championship],
    };

    expect(
      getVisibleCalendarRaceEditions({
        editions: [championship],
        currentDayNumber: 20,
        showPast: false,
      }),
    ).toEqual([championship]);

    const markup = renderToStaticMarkup(
      <SeasonCalendar
        calendar={calendar}
        reputationPoints={0}
        nowIso="2026-08-20T08:00:00Z"
      />,
    );

    expect(markup).toContain("Championnats du monde");
    expect(markup).toContain('data-international-championship="true"');
    expect(markup).toContain("linear-gradient(90deg");
    expect(markup).toContain(
      "/jeu/championnats-internationaux#championnats-du-monde",
    );
    expect(markup).toContain("Voir les CC &amp; CM");
    expect(markup).toContain("✓ 2");
    expect(markup).toContain(
      "2 coureurs de votre équipe retenus en sélection nationale",
    );
  });

  it("affiche la Nations Cup dans une seule tuile beige au-dessus des courses sur chaque format", () => {
    const nationsCupEditions = [
      ["nations-cup-montagne", "Nations Cup · Montagne"],
      ["nations-cup-vallons", "Nations Cup · Vallons"],
      ["nations-cup-sprint", "Nations Cup · Sprint"],
      ["nations-cup-paves", "Nations Cup · Pavés"],
      ["nations-cup-contre-la-montre", "Nations Cup · Contre-la-montre"],
    ].map(([id, name]) => {
      const edition = createEdition({
        id,
        name,
        categoryCode: "world",
        countryCode: "CH",
        dayNumber: 24,
        daySlot: "late",
        registrationClosesAt: "2026-08-23T16:00:00Z",
        accepted: false,
        competitionType: "nations_cup",
      });
      edition.registrationPolicy = "closed";
      edition.minimumRosterSize = 1;
      edition.maximumRosterSize = 1;
      edition.engagedRiderCount = 32;
      edition.currentTeamInternationalRiderCount = 7;
      return edition;
    });

    const visibleEditions = getVisibleCalendarRaceEditions({
      editions: nationsCupEditions,
      currentDayNumber: 20,
      showPast: false,
    });

    expect(visibleEditions).toHaveLength(1);
    expect(visibleEditions[0]).toMatchObject({
      name: "Nations Cup",
      currentTeamInternationalRiderCount: 35,
      calendarGroup: {
        kind: "nations_cup",
        editionCount: 5,
      },
    });

    for (const edition of nationsCupEditions) {
      expect(getCalendarEditionHref(edition, 20)).toBe("/jeu/nations-cup");
    }

    const markup = renderToStaticMarkup(
      <SeasonCalendar
        calendar={{
          seasonId: "season-nations-cup",
          seasonName: "Saison 3",
          gameYear: 3,
          startsOn: "2026-08-01",
          endsOn: "2026-08-28",
          currentDayNumber: 20,
          days: Array.from({ length: 28 }, (_, index) => ({
            id: `day-${index + 1}`,
            dayNumber: index + 1,
            calendarDate: new Date(Date.UTC(2026, 7, 1 + index))
              .toISOString()
              .slice(0, 10),
            label: null,
          })),
          events: [],
          editions: nationsCupEditions,
        }}
        reputationPoints={0}
        nowIso="2026-08-20T08:00:00Z"
      />,
    );

    expect(markup).toContain("Nations Cup");
    expect(markup).not.toContain("Nations Cup · Montagne");
    // Desktop and mobile share the same event, without a duplicate race row.
    expect(markup.match(/data-season-calendar-event="nations_cup"/g)).toHaveLength(2);
    expect(markup).not.toContain('data-federation-selection="true"');
    expect(markup).toContain("bg-[#FFF2C7]");
    expect(markup).toContain('href="/jeu/nations-cup"');
    expect(markup.match(/5 coureurs par équipe nationale<\/span>/g)).toHaveLength(2);
    expect(markup.match(/35 coureurs de votre équipe<\/span>/g)).toHaveLength(2);
    expect(markup).toContain(
      "35 coureurs de votre équipe mobilisés sur ce créneau par les sélections nationales, toutes nationalités confondues",
    );
  });

  it("conserve la date réelle de la Nations Cup et exclut les Jeux, juniors et étapes annulées", () => {
    const nationsCup = createEdition({
      id: "nc-day-25", name: "Nations Cup · Sprint", categoryCode: "world",
      dayNumber: 25, daySlot: "late", registrationClosesAt: "2026-08-24T16:00:00Z",
      accepted: false, competitionType: "nations_cup",
    });
    const olympic = { ...nationsCup, id: "games", name: "Jeux quadriennaux · Course en ligne" };
    const junior = { ...nationsCup, id: "junior", isJuniorChampionship: true };
    nationsCup.currentTeamInternationalRiderCount = 2;
    const cancelled = {
      ...nationsCup, id: "cancelled", currentTeamInternationalRiderCount: 9, stages: nationsCup.stages.map((stage) => ({
        ...stage, dayNumber: 23, status: "cancelled" as const,
      })),
    };
    expect(getNationsCupCalendarEvent([olympic, junior, cancelled])).toBeNull();
    expect(getNationsCupCalendarEvent([nationsCup, olympic, junior, cancelled])).toMatchObject({
      dayNumber: 25, title: "Nations Cup", href: "/jeu/nations-cup",
      currentTeamInternationalRiderCount: 2,
    });
  });

  it("affiche zéro coureur du club sans reprendre les engagés des autres équipes", () => {
    const edition = createEdition({
      id: "nations-cup-zero", name: "Nations Cup · Sprint", categoryCode: "world",
      dayNumber: 24, daySlot: "late", registrationClosesAt: "2026-08-23T16:00:00Z",
      accepted: false, competitionType: "nations_cup",
    });
    edition.engagedRiderCount = 160;
    edition.currentTeamInternationalRiderCount = 0;
    const markup = renderToStaticMarkup(
      <SeasonCalendar
        calendar={{
          seasonId: "season-nations-cup-zero", seasonName: "Saison 5", gameYear: 5,
          startsOn: "2026-08-01", endsOn: "2026-08-28", currentDayNumber: 20,
          days: [{ id: "day-24", dayNumber: 24, calendarDate: "2026-08-24", label: null }],
          events: [], editions: [edition],
        }}
        reputationPoints={0}
        nowIso="2026-08-20T08:00:00Z"
      />,
    );

    expect(markup).toContain("0 coureurs de votre équipe");
    expect(markup).not.toContain("160 coureurs");
  });

  it("affiche une seule entrée pour les championnats continentaux pros sans les juniors", () => {
    const continentalEditions = Array.from({ length: 10 }, (_, index) => {
      const edition = createEdition({
        id: `continental-${index + 1}`,
        name: `CC ${index + 1}`,
        categoryCode: "world",
        countryCode: index % 2 === 0 ? "FR" : "JP",
        dayNumber: 15,
        daySlot: index % 2 === 0 ? "early" : "late",
        registrationClosesAt: "2026-08-14T12:00:00Z",
        accepted: false,
        competitionType: "continental_championship",
      });
      edition.registrationPolicy = "closed";
      return edition;
    });
    const juniorContinentalEditions = Array.from(
      { length: 10 },
      (_, index) => {
        const edition = createEdition({
          id: `continental-junior-${index + 1}`,
          name: `CC junior ${index + 1}`,
          categoryCode: "continental",
          countryCode: index % 2 === 0 ? "MA" : "CA",
          dayNumber: 15,
          daySlot: index % 2 === 0 ? "early" : "late",
          registrationClosesAt: "2026-08-14T12:00:00Z",
          accepted: false,
          competitionType: "continental_championship",
        });
        edition.isJuniorChampionship = true;
        edition.calendarHref = `/jeu/resultats-juniors/${edition.slug}`;
        edition.registrationPolicy = "closed";
        return edition;
      },
    );
    const allContinentalEditions = [
      ...continentalEditions,
      ...juniorContinentalEditions,
    ];

    const visibleEditions = getVisibleCalendarRaceEditions({
      editions: allContinentalEditions,
      currentDayNumber: 10,
      showPast: false,
    });

    expect(visibleEditions).toHaveLength(1);
    expect(visibleEditions[0]).toMatchObject({
      name: "Championnats continentaux",
      calendarGroup: {
        kind: "continental_championships",
        editionCount: 10,
      },
    });

    const markup = renderToStaticMarkup(
      <SeasonCalendar
        calendar={{
          seasonId: "season-cc",
          seasonName: "Saison 3",
          gameYear: 3,
          startsOn: "2026-08-01",
          endsOn: "2026-08-28",
          currentDayNumber: 10,
          days: Array.from({ length: 28 }, (_, index) => ({
            id: `day-${index + 1}`,
            dayNumber: index + 1,
            calendarDate: new Date(Date.UTC(2026, 7, 1 + index))
              .toISOString()
              .slice(0, 10),
            label: null,
          })),
          events: [
            {
              id: "legacy-cc-event",
              dayNumber: 15,
              eventType: "continental_championships",
              title: "Ancien repère CC",
              description: null,
              href: "/jeu/selections-internationales",
            },
          ],
          editions: allContinentalEditions,
        }}
        reputationPoints={0}
        nowIso="2026-08-10T08:00:00Z"
      />,
    );

    expect(markup).toContain("Championnats continentaux");
    expect(markup).toContain("10 épreuves");
    expect(markup).not.toContain("CC 1");
    expect(markup).not.toContain("CC junior 1");
    expect(markup).not.toContain("Ancien repère CC");
    expect(markup).toContain(
      'href="/jeu/championnats-internationaux#championnats-continentaux"',
    );
  });

  it("retire CM, CC et Nations Cup juniors du calendrier professionnel", () => {
    const juniorChampionship = createEdition({
      id: "mondial-junior-route",
      name: "Championnat du monde junior — Route",
      categoryCode: "world",
      countryCode: "CH",
      dayNumber: 27,
      daySlot: "late",
      registrationClosesAt: "2026-08-27T12:00:00Z",
      accepted: false,
      competitionType: "world_championship",
    });
    juniorChampionship.isJuniorChampionship = true;
    juniorChampionship.calendarHref =
      "/jeu/resultats-juniors/mondial-junior-route";
    juniorChampionship.registrationPolicy = "closed";
    juniorChampionship.minimumRosterSize = 1;
    juniorChampionship.maximumRosterSize = 6;
    juniorChampionship.currentTeamInternationalRiderCount = 1;
    const juniorContinental = {
      ...juniorChampionship,
      id: "continental-junior-route",
      raceId: "continental-junior-route",
      slug: "continental-junior-route",
      name: "Championnat continental junior — Route",
      competitionType: "continental_championship" as const,
    };
    const juniorNationsCup = {
      ...juniorChampionship,
      id: "nations-cup-juniors",
      raceId: "nations-cup-juniors",
      slug: "nations-cup-juniors",
      name: "Nations Cup juniors",
      competitionType: "nations_cup" as const,
    };
    const juniorEditions = [
      juniorChampionship,
      juniorContinental,
      juniorNationsCup,
    ];

    expect(getCalendarEditionHref(juniorChampionship, 20)).toBe(
      "/jeu/resultats-juniors/mondial-junior-route",
    );

    const markup = renderToStaticMarkup(
      <SeasonCalendar
        calendar={{
          seasonId: "season-juniors",
          seasonName: "Saison 3",
          gameYear: 3,
          startsOn: "2026-08-01",
          endsOn: "2026-08-28",
          currentDayNumber: 20,
          days: Array.from({ length: 28 }, (_, index) => ({
            id: `day-${index + 1}`,
            dayNumber: index + 1,
            calendarDate: new Date(Date.UTC(2026, 7, 1 + index))
              .toISOString()
              .slice(0, 10),
            label: null,
          })),
          events: [],
          editions: juniorEditions,
        }}
        reputationPoints={0}
        nowIso="2026-08-20T08:00:00Z"
      />,
    );

    expect(markup).not.toContain("Championnat du monde junior");
    expect(markup).not.toContain("Championnat continental junior");
    expect(markup).not.toContain("Nations Cup juniors");
    expect(markup).not.toContain("Résultats juniors");
    expect(
      getVisibleCalendarRaceEditions({
        editions: juniorEditions,
        currentDayNumber: 20,
        showPast: false,
      }),
    ).toEqual([]);
  });

  it("retire les courses révolues du calendrier", () => {
    const pastEdition = createEdition({
      id: "course-passee",
      name: "Course passée invisible",
      categoryCode: "national",
      dayNumber: 4,
      daySlot: "early",
      registrationClosesAt:
        "2026-07-28T08:00:00Z",
      accepted: true,
    });
    const upcomingEdition = createEdition({
      id: "course-a-venir",
      name: "Course à venir visible",
      categoryCode: "national",
      dayNumber: 6,
      daySlot: "early",
      registrationClosesAt:
        "2026-07-30T08:00:00Z",
      accepted: true,
    });
    const calendar: SeasonRaceCalendar = {
      seasonId: "season-1",
      seasonName: "Saison test",
      gameYear: 1,
      startsOn: "2026-07-26",
      endsOn: "2026-08-22",
      currentDayNumber: 5,
      days: Array.from(
        { length: 28 },
        (_, index) => ({
          id: `day-${index + 1}`,
          dayNumber: index + 1,
          calendarDate: new Date(
            Date.UTC(2026, 6, 26 + index)
          )
            .toISOString()
            .slice(0, 10),
          label: null,
        })
      ),
      events: [],
      editions: [pastEdition, upcomingEdition],
    };

    const markup = renderToStaticMarkup(
      <SeasonCalendar
        calendar={calendar}
        reputationPoints={100}
        nowIso="2026-07-30T07:00:00Z"
      />
    );

    expect(markup).not.toContain(
      "Course passée invisible"
    );
    expect(markup).toContain(
      'data-calendar-history-toggle=""'
    );
    expect(markup).toContain(
      "Voir l’historique (1)"
    );
    expect(markup).toContain(
      "Course à venir visible"
    );
    expect(markup).toContain(
      "/jeu/courses/course-a-venir#inscription"
    );
    expect(markup).toContain(
      'data-navigation-mode="document"'
    );
    expect(markup).not.toContain(
      "data-race-preview-trigger"
    );
  });

  it("réintègre les épreuves passées à la demande et les ouvre sur leurs résultats", () => {
    const pastEdition = createEdition({
      id: "ancienne-classique",
      name: "Ancienne classique",
      categoryCode: "national",
      dayNumber: 4,
      daySlot: "early",
      registrationClosesAt: "2026-07-28T08:00:00Z",
      accepted: false,
    });
    const upcomingEdition = createEdition({
      id: "prochaine-classique",
      name: "Prochaine classique",
      categoryCode: "national",
      dayNumber: 8,
      daySlot: "early",
      registrationClosesAt: "2026-08-01T08:00:00Z",
      accepted: false,
    });

    expect(
      getVisibleStandardCalendarEditions({
        editions: [pastEdition, upcomingEdition],
        currentDayNumber: 6,
        showPast: false,
      }).map((edition) => edition.id),
    ).toEqual(["prochaine-classique"]);
    expect(
      getVisibleStandardCalendarEditions({
        editions: [pastEdition, upcomingEdition],
        currentDayNumber: 6,
        showPast: true,
      }).map((edition) => edition.id),
    ).toEqual(["ancienne-classique", "prochaine-classique"]);
    expect(getCalendarEditionHref(pastEdition, 6)).toBe(
      "/jeu/resultats/ancienne-classique",
    );
    expect(getCalendarEditionHref(upcomingEdition, 6)).toBe(
      "/jeu/courses/prochaine-classique#inscription",
    );
  });
});

function createEdition({
  id,
  name,
  categoryCode,
  dayNumber,
  daySlot,
  registrationClosesAt,
  accepted,
  countryCode = "FR",
  isGrandTour = false,
  isMonument = false,
  raceFormat = "one_day",
  competitionType = "standard",
}: {
  id: string;
  name: string;
  categoryCode: RaceCalendarEdition["categoryCode"];
  dayNumber: number;
  daySlot: "early" | "late";
  registrationClosesAt: string;
  accepted: boolean;
  countryCode?: string;
  isGrandTour?: boolean;
  isMonument?: boolean;
  raceFormat?: RaceCalendarEdition["raceFormat"];
  competitionType?: RaceCalendarEdition["competitionType"];
}): RaceCalendarEdition {
  return {
    id,
    raceId: `race-${id}`,
    slug: id,
    name,
    shortName: name,
    countryName:
      countryCode === "IT"
        ? "Italie"
        : countryCode === "ES"
          ? "Espagne"
          : "France",
    countryCode,
    categoryCode,
    categoryName: categoryCode,
    prestigeRank:
      RACE_CATEGORY_CODES.indexOf(
        categoryCode
      ) + 1,
    raceFormat,
    competitionType,
    isGrandTour,
    isMonument,
    registrationClosesAt,
    wildcardClosesAt: registrationClosesAt,
    withdrawalClosesAt:
      registrationClosesAt,
    registrationPolicy: "open",
    minimumReputation: 0,
    minimumRosterSize: 5,
    maximumRosterSize: 8,
    engagedRiderCount: 0,
    engagedRiders: [],
    currentTeamRegistration: accepted
      ? {
          status: "accepted",
          rosterCount: 6,
        }
      : null,
    stages: [
      {
        id: `stage-${id}`,
        dayNumber,
        stageNumber: 1,
        name,
        stageType: "road",
        status: "planned",
        profileType: "flat",
        distanceKm: 145,
        daySlot,
        departureAt: null,
        segments: [],
      },
    ],
  };
}
