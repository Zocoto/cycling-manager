import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import {
  getDevelopmentStandings,
  getInterimStandings,
  getPublishedDevelopmentRaces,
  getSelectedDevelopmentRace,
} from "@/lib/game/development-result-highlights";
import type { DevelopmentRace, DevelopmentRaceResult, DevelopmentTeamOverview } from "@/services/development-team";
import { DevelopmentResults } from "./development-results";
import { getDevelopmentSeasonReview } from "@/lib/game/development-season-review";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

function race(id: string, startDayNumber: number, days = 1): DevelopmentRace {
  return {
    id, slug: id, name: id, shortName: id, locationName: "Annecy", countryCode: "FR",
    startDayNumber, endDayNumber: startDayNumber + days - 1,
    profileType: "mixed", raceFormat: days > 1 ? "stage_race" : "one_day",
    isWorldChampionship: false, competitionType: "open", selectionMode: "manual",
    pointsScale: "standard", rewardPool: 30000, selectionMinimum: 3, selectionMaximum: 6,
    status: "planned", simulatedAt: null, publishedStageCount: 0,
    stages: Array.from({ length: days }, (_, i) => ({
      id: id + (i + 1), number: i + 1, dayNumber: startDayNumber + i, name: "Course " + (i + 1),
      stageType: "road", profileType: "mixed", distanceKm: 100,
    })),
    registration: null, canRegister: false,
  };
}

function result(event: DevelopmentRace, rank: number, stage?: number): DevelopmentRaceResult {
  return {
    id: event.id + "-" + rank + "-" + (stage ?? 0),
    raceEditionId: event.id, stageId: stage ? event.id + stage : null, scope: stage ? "stage" : "general",
    rank, academyRiderId: "junior", developmentTeamId: null, riderName: "Nils Meyer", teamName: "France",
    countryCode: "FR", elapsedTimeSeconds: 7000 + rank, gapToWinnerSeconds: rank - 1, points: 2,
    podiumProgression: null,
  };
}

const classic = race("lacs", 9);
const tour = race("releve", 21, 3);
const later = race("piccolo", 25, 5);
function fixture(results: DevelopmentRaceResult[]) {
  return {
    races: [classic, tour, later], results, roster: [{ id: "junior", profileKey: "generic", age: 17, avatarSeed: "123" }],
    team: { id: "my-team", jersey: null }, previousWinningRiderIds: [],
  } as unknown as DevelopmentTeamOverview;
}

describe("Bilan de saison", () => {
  it("distingue les finales, les étapes de tours et les doublons des classiques", () => {
    const data = fixture([
      result(classic, 14), result(classic, 14, 1),
      result(tour, 1, 1), result(tour, 17, 2),
      { ...result(tour, 2), podiumProgression: {
          rank: 2, profileType: "mixed", stageNumber: null, primaryRatingKey: "endurance",
          ratingChanges: { endurance: 0.312 },
        },
      },
    ]);
    const review = getDevelopmentSeasonReview({ ...data, currentDayNumber: 23 });
    expect(review.standings).toHaveLength(1);
    expect(review.standings[0]).toMatchObject({ points: 8, wins: 0, stageWins: 1, podiums: 1, bestRank: 2 });
    expect(review.standings[0].gains.get("endurance")).toBe(0.312);
    expect(review.revelation).toMatchObject({ previousBest: 14, weekBest: 2, weekRace: "releve" });
  });

  it("cumule les gains de chaque podium d’étape et du général sans doubler une classique", () => {
    const progression = (rank: number, stageNumber: number | null, mountain: number) => ({
      rank, stageNumber, profileType: "mountain" as const, primaryRatingKey: "mountain" as const,
      ratingChanges: { mountain },
    });
    const data = fixture([
      { ...result(tour, 1, 1), podiumProgression: progression(1, 1, 0.248) },
      { ...result(tour, 2, 2), podiumProgression: progression(2, 2, 0.144) },
      { ...result(tour, 3, 3), podiumProgression: progression(3, 3, 0.08) },
      { ...result(tour, 2), podiumProgression: progression(2, null, 0.592) },
      { ...result(classic, 7), podiumProgression: progression(7, null, 0.016) },
      { ...result(classic, 7, 1), podiumProgression: progression(7, 1, 50) },
    ]);
    const review = getDevelopmentSeasonReview({ ...data, currentDayNumber: 23 });
    expect(review.standings[0].gains.get("mountain")).toBeCloseTo(1.08, 3);
    expect(review.standings[0]).toMatchObject({ stageWins: 1, wins: 0, podiums: 1, bestRank: 2 });
  });

  it("attend un résultat antérieur pour retenir une révélation et ignore les gains des rivaux", () => {
    const data = fixture([result(tour, 2), { ...result(classic, 10), academyRiderId: "rival" }]);
    const review = getDevelopmentSeasonReview({ ...data, currentDayNumber: 23 });
    expect(review.revelation).toBeUndefined();
    expect(review.standings[0].points).toBe(2);
  });
});

describe("Résultats de l’équipe de développement", () => {
  it("ordonne les publications d’après les étapes disputées et respecte le lien du calendrier", () => {
    const parallel = race("parallele", 22);
    const races = getPublishedDevelopmentRaces(
      [later, parallel, tour, classic],
      [result(tour, 3, 1), result(parallel, 1), result(classic, 2)],
    );
    expect(races.map((item) => item.slug)).toEqual(["parallele", "releve", "lacs"]);
    expect(getSelectedDevelopmentRace(races, "inconnue")).toBe(parallel);
    expect(getSelectedDevelopmentRace(races, "lacs")).toBe(classic);
    expect(getSelectedDevelopmentRace([], "lacs")).toBeUndefined();
  });

  it("met la dernière étape publiée en avant puis le général et retrouve les juniors en sélection", () => {
    const data = fixture([result(tour, 10, 1), result(tour, 1, 2)]);
    const open = renderToStaticMarkup(<DevelopmentResults overview={data} initialWeek={3} />);
    expect(open).toContain("Première victoire d’étape de la saison");
    expect(open).toContain("après la dernière étape");
    expect(open).toContain("Général au temps");
    expect(open).toContain("Le temps cumulé des étapes détermine le général.");
    expect(open).toContain("Pts UCI");
    expect(open).toContain("semaine=3#dev-race-releve");
    expect(open).not.toContain("Étape 3");
    data.results.push(result(tour, 11, 3), result(tour, 2));
    const closed = renderToStaticMarkup(<DevelopmentResults overview={data} />);
    expect(closed).toContain("Premier podium au général cette saison");
    expect(closed).toContain("Classement général final");
    expect(closed).toContain("semaine=4#dev-race-releve");
    expect(closed).not.toContain("après la dernière étape");
  });

  it("ne reporte ni les gains ni les points de l’étape dans le cumul provisoire", () => {
    const winner = {
      ...result(tour, 1, 2), points: 6, checkpoint: { rank: 2, seconds: 14501 },
      podiumProgression: { rank: 1, stageNumber: 2, profileType: "hilly", primaryRatingKey: "hills", ratingChanges: { hills: 0.1 } },
    } satisfies DevelopmentRaceResult;
    const rival = { ...result(tour, 2, 2), academyRiderId: null, checkpoint: { rank: 1, seconds: 14480 } };
    const [stage] = getDevelopmentStandings(fixture([winner, rival]), tour);
    const gc = getInterimStandings(stage);
    expect(gc?.highlight).toBeNull();
    expect(gc?.rows.map(r => [r.rank, r.elapsedTimeSeconds, r.gapToWinnerSeconds, r.own])).toEqual([
      [1, 14480, 0, false], [2, 14501, 21, true],
    ]);
    expect(gc?.rows.every(r => !r.podiumProgression && !r.points)).toBe(true);
    expect(stage.rows[0]).toMatchObject({ rank: 1, points: 6, podiumProgression: winner.podiumProgression });
    expect(getInterimStandings(getDevelopmentStandings(fixture([result(classic, 1)]), classic)[0])).toBeUndefined();
  });

  it("distingue le barème du Piccolo Giro et celui des autres tours", () => {
    const data = fixture([result(tour, 3, 1)]);
    const render = () => renderToStaticMarkup(<DevelopmentResults overview={data} />);
    expect(render()).toContain("30, 25 et 20 points");
    data.races = data.races.map(race => ({ ...race, pointsScale: "piccolo" }));
    expect(render()).toContain("40, 35 et 30 points");
    expect(render()).not.toContain("30, 25 et 20 points");
  });

  it("réserve la première victoire en carrière aux classements finaux vérifiables", () => {
    const data = fixture([result(classic, 1), result(tour, 1, 3), result(tour, 1), result(later, 1)]);
    const first = getDevelopmentStandings(data, classic)[0];
    expect(first.highlight).toMatch(/carrière junior/);
    const boards = getDevelopmentStandings(data, tour);
    expect(boards[0].highlight).toBe("Premier tour remporté cette saison");
    expect(boards[1].highlight).toBe("Première victoire d’étape de la saison");
    expect(getDevelopmentStandings(data, later)[0].highlight).toBeNull();
    data.previousWinningRiderIds = ["junior"];
    expect(getDevelopmentStandings(data, classic)[0].highlight).not.toMatch(/carrière/);
    data.previousWinningRiderIds = undefined;
    expect(getDevelopmentStandings(data, classic)[0].highlight).not.toMatch(/carrière/);
  });

  it.each([2, 3])("montre le gain enregistré sous le junior classé %i sur la dernière étape", (rank) => {
    const own = result(tour, rank, 2);
    own.podiumProgression = {
      rank, stageNumber: 2, profileType: "hilly", primaryRatingKey: "hills", ratingChanges: { hills: 0.088 },
    };
    const markup = renderToStaticMarkup(<DevelopmentResults overview={fixture([own])} />);
    expect(markup).toContain("Nils Meyer");
    expect(markup).toContain("Podium d’étape");
    expect(markup).toContain("+0,088");
    expect(markup).not.toContain("Victoire d’étape");
    expect(markup).not.toContain("Progression podium");
  });

  it("conserve le rang et les gains du junior dans un peloton de plus de 20 coureurs", () => {
    const rows = Array.from({ length: 32 }, (_, i) => ({
      ...result(tour, i + 1), academyRiderId: null, riderName: "Adversaire " + (i + 1),
    }));
    const others = renderToStaticMarkup(<DevelopmentResults overview={fixture(rows)} />);
    expect(others).toContain("Aucun de vos juniors au classement");
    expect(others).toContain("Adversaire 20");
    expect(others).not.toContain("Adversaire 21");
    const junior = result(tour, 7);
    junior.podiumProgression = {
      rank: 7, stageNumber: null, profileType: "mixed", primaryRatingKey: "endurance", ratingChanges: { endurance: 0.016 },
    };
    const data = fixture([junior, ...rows.filter((row) => row.rank !== 7)]);
    const own = renderToStaticMarkup(<DevelopmentResults overview={data} />);
    expect(own).toContain("Adversaire 1");
    expect(own).not.toContain("Adversaire 4");
    expect(own).toContain("Nils Meyer");
    expect(own).toContain(">7</td>");
    expect(own).toContain("+0,016");
  });
});
