import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/jeu/resultats/interview-actions", () => ({
  submitPostRaceInterviewAction: vi.fn(),
}));


import type {
  RaceCalendarEdition,
  RaceCalendarStage,
} from "@/lib/game/race-calendar";
import type { OfficialRaceEditionResults } from "@/lib/game/race-results";

import { RaceOfficialResults } from "./race-official-results";
import { createRaceJournalFixture } from "@/test/race-journal-fixture";
import { getRaceWeather } from "@/lib/game/race-weather";
import { createAmateurRiderJersey } from "@/lib/rider-jersey";

const stage = {
  id: "stage-1",
  dayNumber: 1,
  stageNumber: 1,
  name: "Course test",
  stageType: "road",
  status: "completed",
  profileType: "flat",
  distanceKm: 150,
  daySlot: "early",
  departureAt: null,
  segments: [],
} satisfies RaceCalendarStage;

const edition = {
  id: "edition-1",
  name: "Course test",
  categoryCode: "continental",
  categoryName: "Continentale",
  competitionType: "standard",
  raceFormat: "one_day",
  engagedRiders: [],
  stages: [stage],
} as unknown as RaceCalendarEdition;

function buildResults(
  teamProfileId: string | null
): OfficialRaceEditionResults {
  return {
    editionId: edition.id,
    isComplete: true,
    stages: [
      {
        stageId: "stage-1",
        stageNumber: 1,
        stageName: "Course test",
        results: [
          {
            riderId: "rider-1",
            riderName: "Camille Rapide",
            teamId: teamProfileId ?? "history-registration-1",
            teamProfileId,
            teamName: "Vélo Club Amateur",
            rank: 1,
            status: "finished",
            elapsedTimeMs: 3_600_000,
            gapToWinnerMs: 0,
            mountainPoints: 0,
            sprintPoints: 0,
            abandonmentReason: null,
          },
        ],
      },
    ],
    general: [],
    generalIsProvisional: false,
    secondary: [],
    attackParticipants: [],
  };
}

it("n'affiche pas les favoris dans les resultats officiels", () => {
  const markup = renderToStaticMarkup(
    <RaceOfficialResults
      gameYear={3}
      edition={edition}
      selectedStageId="stage-1"
      officialResults={buildResults("team-active")}
    />
  );

  expect(markup).not.toContain("data-race-favorites");
  expect(markup).not.toContain("Pronostic d&#x27;avant-course");
});

describe("RaceOfficialResults", () => {
  it("affiche l’usure enregistrée à l’étape et au général sans en inventer pour les anciens résultats", () => {
    const results = buildResults("team-active");
    const result = results.stages[0].results[0];
    const tour = { ...edition, raceFormat: "stage_race" as const };
    const render = (classification: "stage" | "general") => renderToStaticMarkup(
      <RaceOfficialResults
        gameYear={7}
        edition={tour}
        selectedStageId="stage-1"
        officialResults={results}
        initialClassification={classification}
      />,
    );

    expect(render("stage")).not.toContain(">Usure</th>");

    result.tourWear = { value: 91, limit: 110 };
    results.general = [{ ...result, tourWear: { value: 101, limit: 110 } }];
    const markup = render("stage");
    expect(markup).toContain("91 % / 110 %");
    expect(markup).toContain('role="meter" aria-label="Usure" aria-valuemin="0" aria-valuemax="110" aria-valuenow="91"');
    expect(markup.indexOf("Points annexes")).toBeLessThan(markup.indexOf(">Usure</th>"));
    expect(render("general")).toContain("101 % / 110 %");
  });

  it.each(["sprint", "mountain"] as const)("affiche les points et l’écart réel sans temps dans le classement %s", (classification) => {
    const results = buildResults("team-active");
    const winner = { ...results.stages[0].results[0], elapsedTimeMs: null, gapToWinnerMs: null, sprintPoints: 22, mountainPoints: 12 };
    const riders = [winner, { ...winner, riderId: "rider-2", rank: 2, sprintPoints: 18, mountainPoints: 10 }];
    results.general = results.stages[0].results;
    results.secondary = [
      { type: "sprint", riders, teams: [] },
      { type: "mountain", riders, teams: [] },
    ];
    const markup = renderToStaticMarkup(<RaceOfficialResults gameYear={7} edition={{ ...edition, raceFormat: "stage_race" }} selectedStageId="stage-1" officialResults={results} initialClassification={classification} />);

    expect(markup.match(/role="tab"/g)).toHaveLength(4);
    expect(markup).toContain(`-${classification}" role="tab" type="button" tabindex="0" aria-selected="true"`);
    expect(markup).toContain('role="tabpanel"');
    expect(markup).toContain(classification === "sprint" ? "Classement par points" : "Meilleur grimpeur");
    expect(markup).toContain(classification === "sprint" ? "−4 pts" : "−2 pts");
    expect(markup).toContain(">Points</th>");
    expect(markup).not.toContain(">Temps / écart</th>");
    expect(markup).not.toContain(">Classé<");
  });

  it("ne propose le filtre personnel que si le DS a un coureur dans le classement", () => {
    const render = (currentTeamRiderIds: string[]) => renderToStaticMarkup(
      <RaceOfficialResults gameYear={7} edition={{ ...edition, currentTeamRiderIds }} selectedStageId="stage-1" officialResults={buildResults("team-active")} />,
    );
    expect(render(["rider-1"])).toContain("Mes coureurs");
    expect(render(["rider-2"])).not.toContain("Mes coureurs");
  });

  it("réutilise l’identité historique quand le coureur et l’équipe correspondent au résultat", () => {
    const historicalJersey = {
      ...createAmateurRiderJersey({ primaryColor: "#151F34", secondaryColor: "#CD2F48", accentColor: "#EDE6DA", pattern: "classic" }),
      imagePath: "/images/sponsors/almyra/jersey-classic.webp",
    };
    const identity = { id: "rider-1", teamId: "team-active", age: 28, avatarSeed: 11, teamPrimaryColor: "#151F34", teamSecondaryColor: "#CD2F48", teamJersey: historicalJersey };
    const render = (teamId: string) => renderToStaticMarkup(<RaceOfficialResults gameYear={7} edition={edition} selectedStageId="stage-1" officialResults={buildResults("team-active")} resultIdentity={{ "rider-1": { ...identity, teamId } }} />);
    const markup = render("team-active");
    const thumbnail = 'src="/images/sponsor-mini/almyra/jersey-classic.webp"';
    expect(markup).toContain('loading="lazy"');
    expect(markup.split(thumbnail)).toHaveLength(3); // winner and standings share one URL
    expect(markup).not.toContain("/images/sponsors/");
    expect(render("new-team")).not.toContain(thumbnail);
  });

  it("affiche le vrai maillot de l’équipe même si le premier coureur n’a pas de visuel", () => {
    const results = buildResults("team-active");
    results.secondary = [{ type: "team", riders: [], teams: [
      { teamId: "team-active", teamName: "Almyra", rank: 1, totalTimeMs: 3600000 },
    ] }];
    const rider = { id: "rider-1", teamId: "team-active", age: 25, teamPrimaryColor: "#151F34", teamSecondaryColor: "#CD2F48" };
    const teamJersey = { primaryColor: "#151F34", secondaryColor: "#CD2F48", accentColor: "#EDE6DA", pattern: "split" as const, status: "sponsored" as const, imagePath: "/images/sponsors/almyra/jersey-bold.webp" };
    const markup = renderToStaticMarkup(
      <RaceOfficialResults gameYear={7} edition={edition} selectedStageId="stage-1" officialResults={results} initialClassification="team"
        resultIdentity={{ "rider-1": rider, "rider-2": { ...rider, id: "rider-2", teamJersey } }} />,
    );
    expect(markup.split('src="/images/sponsor-mini/almyra/jersey-bold.webp"')).toHaveLength(3);
    expect(markup).not.toContain('Maillot amateur');
  });

  it("affiche les conditions officielles discrètement dans l’en-tête du classement", () => {
    const weather = { ...getRaceWeather("results"), condition: "rain" as const, rainIntensity: "heavy" as const, temperatureC: 8, windSpeedKph: 33, windDirection: "crosswind" as const };
    const markup = renderToStaticMarkup(<RaceOfficialResults gameYear={4} edition={edition} selectedStageId="stage-1" officialResults={buildResults("team-active")} weather={weather} />);
    expect(markup).toContain('data-race-results-weather="rain"');
    expect(markup).toContain("Météo de la course");
    expect(markup).toContain("Forte pluie");
    expect(markup).toContain("8 °C");
    expect(markup).toContain("vent latéral 33 km/h");
    expect(markup.indexOf("data-race-results-weather")).toBeLessThan(markup.indexOf("</header>"));
    expect(markup).not.toContain("Prévision");
  });
  it("identifie l’étape même quand le classement général est sélectionné", () => {
    const results = buildResults("team-active");
    results.general = results.stages[0].results;
    const markup = renderToStaticMarkup(<RaceOfficialResults gameYear={4} edition={{ ...edition, raceFormat: "stage_race" }} selectedStageId="stage-1" officialResults={results} weather={getRaceWeather("results")} initialClassification="general" />);
    expect(markup).toContain("Météo de l’étape 1");
    expect(markup).not.toContain("Météo de la course");
  });
  it("ne présente pas de météo non renseignée comme une météo réelle", () => {
    const markup = renderToStaticMarkup(<RaceOfficialResults gameYear={4} edition={edition} selectedStageId="stage-1" officialResults={buildResults("team-active")} />);
    expect(markup).not.toContain("data-race-results-weather");
    expect(markup).toContain("Camille Rapide");
  });
  const stageEquipmentSnapshot = { items: [{ slot: "frame" as const, equipmentItemId: "frame-2", name: "Cadre montagne" }], ratingBonuses: { mountain: 4 }, ratingChanges: { mountain: 3 } };
  it("place une pastille de montage spécifique à côté du coureur", () => {
    const results = buildResults("team-active");
    results.stages[0].results[0].stageEquipmentSnapshot = stageEquipmentSnapshot;
    const markup = renderToStaticMarkup(<RaceOfficialResults gameYear={4} edition={edition} selectedStageId="stage-1" officialResults={results} />);
    expect(markup).toContain('data-stage-equipment-badge="true"');
    expect(markup).toContain("Camille Rapide : voir les bonus de notes");
    expect(markup).toContain('aria-haspopup="dialog"');
  });
  it("n’affiche pas de montage non enregistré ou d’étape sur le classement général", () => {
    const results = buildResults("team-active");
    const noSnapshotMarkup = renderToStaticMarkup(<RaceOfficialResults gameYear={4} edition={edition} selectedStageId="stage-1" officialResults={results} />);
    expect(noSnapshotMarkup).not.toContain("data-stage-equipment-badge");
    results.stages[0].results[0].stageEquipmentSnapshot = stageEquipmentSnapshot;
    results.general = results.stages[0].results;
    const generalMarkup = renderToStaticMarkup(<RaceOfficialResults gameYear={4} edition={{ ...edition, raceFormat: "stage_race" }} selectedStageId="stage-1" officialResults={results} initialClassification="general" />);
    expect(generalMarkup).not.toContain("data-stage-equipment-badge");
  });
  it("ne présente pas les bonus d’un non-partant comme appliqués en course", () => {
    const results = buildResults("team-active");
    results.stages[0].results[0].status = "did_not_start";
    results.stages[0].results[0].stageEquipmentSnapshot = stageEquipmentSnapshot;
    const markup = renderToStaticMarkup(<RaceOfficialResults gameYear={4} edition={edition} selectedStageId="stage-1" officialResults={results} />);
    expect(markup).not.toContain("data-stage-equipment-badge");
  });
  it("affiche la bonification obtenue sur une étape de tour", () => {
    const stageRaceEdition = {
      ...edition,
      raceFormat: "stage_race",
    } as RaceCalendarEdition;
    const results = buildResults("team-active");
    results.stages[0].results[0].timeBonusSeconds = 10;

    const markup = renderToStaticMarkup(
      <RaceOfficialResults
        gameYear={3}
        edition={stageRaceEdition}
        selectedStageId="stage-1"
        officialResults={results}
      />,
    );

    expect(markup).toContain("Bonif. −10 s");
  });

  it("ouvre directement le classement général demandé par la page du tour", () => {
    const stageRaceEdition = {
      ...edition,
      raceFormat: "stage_race",
    } as RaceCalendarEdition;
    const results = buildResults("team-active");
    results.general = [
      {
        ...results.stages[0].results[0],
        riderId: "rider-general",
        riderName: "Camille Général",
      },
    ];

    const markup = renderToStaticMarkup(
      <RaceOfficialResults
        gameYear={3}
        edition={stageRaceEdition}
        selectedStageId="stage-1"
        officialResults={results}
        initialClassification="general"
      />,
    );

    expect(markup).toContain("Camille Général");
    expect(markup).not.toContain("Camille Rapide");
  });
  it("affiche le nom d'une équipe supprimée sans lien persistant", () => {
    const markup = renderToStaticMarkup(
      <RaceOfficialResults
        gameYear={3}
        edition={edition}
        selectedStageId="stage-1"
        officialResults={buildResults(null)}
      />
    );

    expect(markup).toContain("Vélo Club Amateur");
    expect(markup).not.toContain("/jeu/equipes/history-registration-1");
  });

  it("conserve le lien vers le profil d'une équipe active", () => {
    const markup = renderToStaticMarkup(
      <RaceOfficialResults
        gameYear={3}
        edition={edition}
        selectedStageId="stage-1"
        officialResults={buildResults("team-active")}
      />
    );

    expect(markup).toContain('href="/jeu/equipes/team-active"');
  });

  it("presente les dotations sans deployer leur detail par defaut", () => {
    const markup = renderToStaticMarkup(
      <RaceOfficialResults
        gameYear={3}
        edition={edition}
        selectedStageId="stage-1"
        officialResults={buildResults("team-active")}
      />
    );

    expect(markup).toContain("Dotations");
    expect(markup).toContain("Victoire");
    expect(markup).toContain("4\u202f000 \u20ac");
    expect(markup).toContain("60 pts UCI");
    expect(markup).toContain("<details");
    expect(markup).not.toContain("<details open");
  });

  it("place le journal de course dans l'en-tête des résultats", () => {
    const markup = renderToStaticMarkup(
      <RaceOfficialResults
        gameYear={3}
        edition={edition}
        selectedStageId="stage-1"
        officialResults={buildResults("team-active")}
        courseJournal={[
          {
            id: "finish",
            kind: "finish",
            distanceKm: 150,
            title: "Victoire",
            detail: "Camille Rapide s’impose.",
          },
        ]}
      />,
    );

    expect(markup).toContain("data-race-course-journal");
    expect(markup.indexOf("Journal de course")).toBeLessThan(
      markup.indexOf("Classements de la course"),
    );
  });

  it("n’affiche plus un bilan d’équipe séparé et ne monte pas ses détails dans la page fermée", () => {
    const {entries, report} = createRaceJournalFixture();
    const markup = renderToStaticMarkup(<RaceOfficialResults edition={edition} gameYear={3} selectedStageId="stage-1" officialResults={buildResults("team-active")} courseJournal={entries} teamStageReport={report} />);
    expect(markup.match(/data-race-course-journal/g)).toHaveLength(1);
    expect(markup).not.toContain("Le débrief du directeur sportif");
    expect(markup).not.toContain("Bilan de votre équipe sur l’étape");
    expect(markup).not.toContain("data-rider-journal");
    expect(markup).toContain("Classements de la course");
    expect(markup).toContain("Camille Rapide");
  });

  it("met en avant le plus combatif de la classique et sa prime", () => {
    const results = buildResults("team-active");
    results.combativityAwards = [
      {
        scope: "stage",
        stageId: "stage-1",
        stageNumber: 1,
        riderId: "rider-1",
        riderName: "Camille Rapide",
        teamId: "team-active",
        teamProfileId: "team-active",
        teamName: "Vélo Club Amateur",
        score: 142,
        distanceAtFrontKm: 82.5,
        activeRelayDistanceKm: 31,
        chaseDistanceKm: 0,
        attacks: 2,
        maxAdvantageSeconds: 245,
        cashPrize: 700,
        experiencePoints: 12,
      },
    ];

    const markup = renderToStaticMarkup(
      <RaceOfficialResults
        gameYear={3}
        edition={edition}
        selectedStageId="stage-1"
        officialResults={results}
      />,
    );

    expect(markup).toContain("Trophées de la combativité");
    expect(markup).toContain("Plus combatif de la classique");
    expect(markup).toContain("82,5 km à l’avant");
    expect(markup).toContain("+700 €");
    expect(markup).toContain("+12 XP");
  });
});
