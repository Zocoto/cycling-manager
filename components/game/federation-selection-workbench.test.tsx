import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { FederationSelectionWorkbench, getFederationSelectionSlots } from "@/components/game/federation-selection-workbench";
import {
  FederationSelectionCoursePreview,
  getFederationCourseProfileLabel,
} from "@/components/game/federation-selection-course";
import type { FederationSelectionCourse } from "@/lib/game/federation-selection-weather";
import { getRaceWeather } from "@/lib/game/race-weather";
import type { FederationSelectionSchedule } from "@/lib/game/federation-callups";

const course: FederationSelectionCourse = {
  raceEditionId: "edition-cc",
  stageId: "stage-cc",
  stageName: "Championnats d’Afrique en ligne",
  stageType: "road",
  profileType: "hilly",
  distanceKm: 180,
  dayNumber: 16,
  countryCode: "ZA",
  countryName: "Afrique du Sud",
  href: "/jeu/courses/championnats-afrique",
  segments: [
    { segmentNumber: 1, distanceKm: 80, terrain: "flat", averageGradientPct: 0, surface: "asphalt", prime: null },
    { segmentNumber: 2, distanceKm: 5, terrain: "climb", averageGradientPct: 5, surface: "asphalt", prime: null },
    { segmentNumber: 3, distanceKm: 95, terrain: "descent", averageGradientPct: -1, surface: "asphalt", prime: null },
  ],
};

describe("FederationSelectionWorkbench calendar", () => {
  it.each([[6, 15, 26], [7, 20, 34], [8, 20, 34], [9, 20, 34]])(
    "keeps all tiles and slots aligned without a published course in S%i",
    (gameYear, continental, world) => {
      const tiles = renderToStaticMarkup(
        <FederationSelectionWorkbench countryCode="CH" countryName="Suisse" riders={[]} gameYear={gameYear} selectionState={null} />,
      );
      const slots = getFederationSelectionSlots(gameYear);
      for (const [id, day] of Object.entries({
        "continental-pro": continental,
        "continental-junior": continental,
        "nations-pro": 24,
        "world-pro": world,
        "world-junior": world,
      })) {
        const tile = tiles.split('data-selection-competition="' + id + '"')[1].split("</button>")[0];
        expect(tile).toContain(">J" + day + "</span>");
        const group = slots.filter((slot) => slot.competitionId === id);
        expect(group.length).toBe(id === "nations-pro" && gameYear !== 8 ? 5 : 2);
        expect(group.every((slot) => slot.day === day)).toBe(true);
      }
      expect(tiles).toContain("J" + continental + " · Pays hôte");
    },
  );

  it("uses the actual days for both disciplines if the host programme splits them", () => {
    const forecast = {
      gameYear: 7, eventDayNumber: 20, revealDayNumber: 19, isVisible: false,
      isOfficialCourse: true, weather: null,
    };
    const html = renderToStaticMarkup(
      <FederationSelectionWorkbench countryCode="CH" countryName="Suisse" riders={[]} gameYear={7}
        selectionState={{ canManage: true, automaticSelection: false, competitionHosts: {},
          pendingConfirmations: [], selections: {}, forecasts: {
            "cc-pro-road": { ...forecast, slotKey: "cc-pro-road", course: { ...course, dayNumber: 20 } },
            "cc-pro-itt": { ...forecast, slotKey: "cc-pro-itt", course: { ...course, dayNumber: 19 } },
          } }}
      />,
    );
    expect(html).toContain(">J19 / J20</span>");
    expect(html).toContain("J20 · Pays hôte : Afrique du Sud");
    expect(html).toContain("Disponible J19");
  });
});

describe("FederationSelectionWorkbench hosting", () => {
  it.each([
    { state: "pending", canPrepare: true, canPublish: false, message: "gel prévu à J8" },
    { state: "qualified", canPrepare: true, canPublish: true, message: "Modifications possibles" },
    { state: "not_qualified", canPrepare: false, canPublish: false, message: "pas qualifiée" },
    { state: "qualified", canPrepare: false, canPublish: false, message: "Date limite dépassée" },
  ] as const)("separates draft and dispatch availability: $state / $canPrepare", ({ state, canPrepare, canPublish, message }) => {
    const schedule: FederationSelectionSchedule = {
      slot_key: "cc-pro-road", label: "CC Route", rider_category: "professional",
      race_edition_id: "edition-cc", race_href: "/jeu/courses/cc", departure_at: "2026-10-23T16:00:00Z",
      closes_at: "2026-10-22T16:00:00Z", is_open: canPublish, can_prepare: canPrepare,
      qualification_status: state, qualification_day_number: 8,
    };
    const markup = renderToStaticMarkup(<FederationSelectionWorkbench
      countryCode="FR" countryName="France" riders={[]} gameYear={4}
      selectionState={{ canManage: true, automaticSelection: false, competitionHosts: {}, forecasts: {},
        schedules: { "cc-pro-road": schedule }, pendingConfirmations: [],
        selections: { "cc-pro-road": { status: "draft", revision: 1, riderIds: [], confirmedRiderIds: [], responses: {} } },
      }} />);
    const save = markup.match(/<button\b[^>]*>Enregistrer le brouillon<\/button>/)?.[0];
    const publish = markup.match(/<button\b[^>]*>(?:Soumettre aux DS|Qualifications à J8 · brouillon conservé)<\/button>/)?.[0];
    expect(save).toBeDefined();
    expect(publish).toBeDefined();
    expect(save?.includes("disabled=\"\"")).toBe(!canPrepare);
    expect(publish?.includes("disabled=\"\"")).toBe(!canPublish);
    expect(markup).toContain(message);
    expect(markup).not.toContain("lorsque le calendrier sera confirmé");
    if (state === "pending") expect(markup).toContain("préparer et enregistrer votre brouillon dès maintenant");
  });

  it("shows the actual course at J1 while weather and automatic selection stay locked", () => {
    const markup = renderToStaticMarkup(
      <FederationSelectionWorkbench
        countryCode="MU"
        countryName="Maurice"
        riders={[]}
        gameYear={3}
        selectionState={{
          canManage: true,
          automaticSelection: true,
          competitionHosts: {},
          forecasts: {
            "cc-pro-road": {
              slotKey: "cc-pro-road", gameYear: 3, eventDayNumber: 16,
              revealDayNumber: 15, isVisible: false, isOfficialCourse: true,
              weather: null, course,
            },
          },
          selections: {},
          pendingConfirmations: [],
        }}
      />,
    );
    expect(markup).toContain("Profil : Vallonné");
    expect(markup).not.toContain("Profil : Route");
    expect(markup).toContain(">J16</span>");
    expect(markup).toContain("J16 · Pays hôte : Afrique du Sud");
    expect(markup).toContain("180 km");
    expect(markup).toContain('href="/jeu/courses/championnats-afrique"');
    expect(markup).toContain("Disponible J15");
    // Navigation and read-only profiles must remain usable in automatic mode.
    const lockedChoices = markup.indexOf("<fieldset disabled");
    expect(lockedChoices).toBeGreaterThan(markup.indexOf("Sous-épreuves"));
    expect(lockedChoices).toBeGreaterThan(markup.indexOf("</svg>"));
    expect(lockedChoices).toBeGreaterThan(markup.indexOf("Voir la course"));
  });

  it("keeps discipline distinct from terrain, including a cobbled time trial", () => {
    const timeTrial: FederationSelectionCourse = {
      ...course, stageType: "individual_time_trial", profileType: "time_trial",
      segments: [{ segmentNumber: 1, distanceKm: 30, terrain: "flat", averageGradientPct: 0, surface: "cobbles", prime: null }],
    };
    expect(getFederationCourseProfileLabel(timeTrial)).toBe("Plaine · Pavé");
    const markup = renderToStaticMarkup(<FederationSelectionCoursePreview course={timeTrial} />);
    expect(markup).toContain("CLM individuel");
  });

  it("shows junior course information without inventing an elevation chart", () => {
    const junior = { ...course, stageName: "Mondiaux juniors", profileType: "mountain" as const, distanceKm: 120, segments: [] };
    expect(getFederationCourseProfileLabel(junior)).toBe("Montagneux");
    const markup = renderToStaticMarkup(<FederationSelectionCoursePreview course={junior} />);
    expect(markup).toContain("Mondiaux juniors");
    expect(markup).toContain("120 km");
    expect(markup).not.toContain("<svg");
  });

  it("uses the seasonal professional host without changing the static slot", () => {
    const markup = renderToStaticMarkup(
      <FederationSelectionWorkbench
        countryCode="FR"
        countryName="France"
        riders={[]}
        gameYear={4}
        selectionState={{
          canManage: false,
          automaticSelection: true,
          competitionHosts: {
            continental_championship_pro: {
              countryCode: "DE",
              countryName: "Allemagne",
            },
          },
          forecasts: {},
          selections: {},
          pendingConfirmations: [],
        }}
      />,
    );

    expect(markup).toContain("Pays hôte : Allemagne");
    expect(markup).toContain("fi-de");
    expect(markup).toContain("Jeux quadriennaux");
    expect(markup.match(/data-quadrennial-games-tile="true"/g)).toHaveLength(1);
    expect(markup).not.toContain("Nations Cup juniors");
    expect(markup).not.toContain("Nations Cup · Montagne");
    expect(markup).toContain("Jeux quadriennaux · un seul peloton mondial");
    expect(markup).not.toContain("Cinq épreuves professionnelles exceptionnelles");
  });

  it("uses six competition tiles as navigation and summarizes selection maturity", () => {
    const roadRiderIds = Array.from({ length: 8 }, (_, index) => `road-${index}`);
    const timeTrialRiderIds = Array.from({ length: 2 }, (_, index) => `itt-${index}`);
    const confirmedSelection = (riderIds: string[]) => ({
      status: "finalized" as const,
      revision: 1,
      riderIds,
      confirmedRiderIds: riderIds,
      responses: Object.fromEntries(
        riderIds.map((riderId) => [riderId, "confirmed" as const]),
      ),
    });
    const markup = renderToStaticMarkup(
      <FederationSelectionWorkbench
        countryCode="FR"
        countryName="France"
        riders={[]}
        gameYear={3}
        selectionState={{
          canManage: true,
          automaticSelection: false,
          competitionHosts: {},
          forecasts: {},
          selections: {
            "cc-pro-road": confirmedSelection(roadRiderIds),
            "cc-pro-itt": confirmedSelection(timeTrialRiderIds),
          },
          pendingConfirmations: [],
        }}
      />,
    );

    expect(markup.match(/data-selection-competition=/g)).toHaveLength(5);
    expect(markup).toContain(
      "Championnats continentaux : 10 convocations envoyées, 10 confirmées, 0 en attente, sélection finalisée",
    );
    expect(markup).toContain("Sélection finalisée");
    expect(markup).toContain("Sous-épreuves");
    expect(markup).toContain("En ligne");
    expect(markup).toContain("Contre-la-montre");
    expect(markup).not.toContain("Construire les listes dès J1");
    expect(markup).not.toContain("Épreuve à préparer");
    expect(markup.indexOf("Sélection automatique")).toBeLessThan(
      markup.indexOf('data-selection-competition="continental-pro"'),
    );
    expect(markup.indexOf("Sous-épreuves")).toBeLessThan(
      markup.indexOf('id="federation-selection-detail"'),
    );
  });

  it("shows statistical sorting, rider affinities and federation weather", () => {
    const weather = getRaceWeather("federation-selection-component");
    const markup = renderToStaticMarkup(
      <FederationSelectionWorkbench
        countryCode="FR"
        countryName="France"
        riders={[
          {
            id: "rider-1",
            teamId: "team-1",
            name: "Lou Martin",
            category: "professional",
            juniorAffiliation: null,
            teamName: "Vélo Club",
            age: 24,
            profile: "Montagne",
            overall: 78,
            ratings: {
              mountain: 84,
              hills: 80,
              flat: 71,
              timeTrial: 73,
              cobbles: 66,
              sprint: 64,
              acceleration: 76,
              downhill: 79,
              endurance: 81,
              resistance: 82,
              recovery: 77,
              breakaway: 74,
              prologue: 69,
            },
          },
        ]}
        gameYear={3}
        selectionState={{
          canManage: true,
          automaticSelection: false,
          competitionHosts: {},
          forecasts: {
            "cc-pro-road": {
              slotKey: "cc-pro-road",
              gameYear: 3,
              eventDayNumber: 15,
              revealDayNumber: 14,
              isVisible: true,
              isOfficialCourse: true,
              weather,
            },
          },
          selections: {},
          pendingConfirmations: [],
        }}
      />,
    );

    expect(markup).toContain("Trier par");
    expect(markup).toContain("Accélération");
    expect(markup).toContain("Affinités météo");
    expect(markup).toContain("Prévision fédérale · parcours officiel");
    expect(markup).toContain("Condition favorite");
    expect(markup).toContain('href="/jeu/coureurs/rider-1"');
    expect(markup).toContain('data-rider-preview-trigger=""');
    expect(markup).toContain('aria-haspopup="dialog"');
  });

  it("shows a withdrawn rider without reserving the slot or allowing a new call-up", () => {
    const rider = {
      id: "rider-withdrawn",
      teamId: "team-1",
      name: "Lou Martin",
      category: "professional" as const,
      juniorAffiliation: null,
      teamName: "Vélo Club",
      age: 24,
      profile: "Montagne" as const,
      overall: 78,
      ratings: {
        mountain: 84, hills: 80, flat: 71, timeTrial: 73, cobbles: 66, sprint: 64, acceleration: 76,
        downhill: 79, endurance: 81, resistance: 82, recovery: 77, breakaway: 74, prologue: 69,
      },
    };
    const markup = renderToStaticMarkup(<FederationSelectionWorkbench
      countryCode="FR" countryName="France" gameYear={5}
      riders={[rider, { ...rider, id: "rider-replacement", name: "Noa Dupont" }]}
      selectionState={{
        canManage: true,
        automaticSelection: false,
        competitionHosts: {},
        forecasts: {},
        pendingConfirmations: [],
        schedules: {
          "cc-pro-road": {
            slot_key: "cc-pro-road", label: "CC Route", rider_category: "professional",
            race_edition_id: "edition-cc", race_href: "/jeu/courses/cc", departure_at: "2026-10-23T16:00:00Z",
            closes_at: "2026-10-22T16:00:00Z", is_open: true, can_prepare: true, rider_limit: 1,
          },
        },
        selections: {
          "cc-pro-road": {
            status: "finalized", revision: 2, riderIds: [rider.id], confirmedRiderIds: [],
            responses: { [rider.id]: "withdrawn" },
          },
        },
      }}
    />);
    const withdrawn = markup.match(/<input[^>]*aria-label="Sélectionner Lou Martin"[^>]*>/)?.[0];
    const replacement = markup.match(/<input[^>]*aria-label="Sélectionner Noa Dupont"[^>]*>/)?.[0];
    expect(markup).toContain("Retiré par son DS");
    expect(withdrawn).toContain('disabled=""');
    expect(withdrawn).not.toContain('checked=""');
    expect(replacement).toBeDefined();
    expect(replacement).not.toContain('disabled=""');
  });
});
