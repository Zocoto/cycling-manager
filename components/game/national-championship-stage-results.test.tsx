import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

import type {
  RaceCalendarEdition,
  RaceCalendarStage,
} from "@/lib/game/race-calendar";
import type { OfficialRaceEditionResults } from "@/lib/game/race-results";

import { NationalChampionshipStageResults } from "./national-championship-stage-results";

vi.mock("@/app/jeu/resultats/interview-actions", () => ({
  submitPostRaceInterviewAction: vi.fn(),
}));

it.each([
  {
    competitionType: "national_road",
    stageType: "road",
    profileType: "flat",
    distanceKm: 154,
  },
  {
    competitionType: "national_time_trial",
    stageType: "individual_time_trial",
    profileType: "time_trial",
    distanceKm: 32,
  },
] as const)("affiche le profil de $competitionType au-dessus du classement", ({
  competitionType,
  stageType,
  profileType,
  distanceKm,
}) => {
  const stage: RaceCalendarStage = {
    id: "stage-1",
    dayNumber: 8,
    stageNumber: 1,
    name: "Championnat national",
    stageType,
    status: "completed",
    profileType,
    distanceKm,
    daySlot: "early",
    departureAt: null,
    segments: [{
      segmentNumber: 1,
      distanceKm,
      terrain: "flat",
      averageGradientPct: 0,
      surface: "asphalt",
      prime: null,
    }],
  };
  const edition: RaceCalendarEdition = {
    id: "edition-1",
    status: "completed",
    raceId: "race-1",
    slug: "cn-france",
    name: "Championnat de France",
    shortName: null,
    countryCode: "FR",
    countryName: "France",
    categoryCode: "national",
    categoryName: "National",
    prestigeRank: 1,
    raceFormat: "one_day",
    competitionType,
    registrationPolicy: "closed",
    registrationClosesAt: null,
    wildcardClosesAt: null,
    withdrawalClosesAt: null,
    minimumReputation: null,
    minimumRosterSize: 1,
    maximumRosterSize: 200,
    engagedRiderCount: 1,
    engagedRiders: [],
    currentTeamRegistration: null,
    stages: [stage],
  };
  const officialResults: OfficialRaceEditionResults = {
    editionId: edition.id,
    isComplete: true,
    stages: [{
      stageId: stage.id,
      stageNumber: stage.stageNumber,
      stageName: stage.name,
      results: [{
        riderId: "rider-1",
        riderName: "Camille Rapide",
        teamId: "team-1",
        teamName: "Vélo Club",
        rank: 1,
        status: "finished",
        elapsedTimeMs: 3_600_000,
        gapToWinnerMs: 0,
        mountainPoints: 0,
        sprintPoints: 0,
        abandonmentReason: null,
      }],
    }],
    general: [],
    generalIsProvisional: false,
    secondary: [],
    attackParticipants: [],
  };

  const markup = renderToStaticMarkup(
    <NationalChampionshipStageResults
      edition={edition}
      gameYear={6}
      stage={stage}
      nowIso="2026-12-12T18:00:00Z"
      officialResults={officialResults}
    />,
  );
  const profile = `aria-label="Profil de ${distanceKm} kilomètres`;

  expect(markup).toContain("Profil du parcours");
  expect(markup).toContain(profile);
  expect(markup).toContain("<table");
  expect(markup).toContain("Camille Rapide");
  expect(markup.indexOf(profile)).toBeLessThan(markup.indexOf("<table"));
});
