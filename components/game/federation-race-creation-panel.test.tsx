import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { FederationRaceCreationPanel } from "@/components/game/federation-race-creation-panel";
import type { FederationRaceCreationState } from "@/services/federation-race-creation";

const eligibleState: FederationRaceCreationState = {
  score: {
    nationRank: 1,
    rankingPoints: 40,
    completedObjectiveCount: 4,
    objectivePoints: 60,
    existingRaceCount: 4,
    calendarPenaltyPerRace: 10,
    calendarPenalty: 40,
    total: 60,
    threshold: 60,
    continentalThreshold: 60,
    eligible: true,
  },
  officeLevel: 1,
  viewerIsPresident: true,
  viewerTeamId: "team-1",
  canCreate: true,
  canVote: false,
  canCancel: true,
  project: null,
  managedRaces: [],
  availableBalance: 2_000_000,
  viewerReputation: 250,
  voteDeadline: "2026-09-09T10:00:00.000Z",
  voteWindowOpen: true,
  targetGameYear: 5,
  calendarStatus: "pending",
  calendar: [],
};

describe("FederationRaceCreationPanel", () => {
  it("uses the target season to block saving a flat team time trial tour without altering homologated projects", () => {
    const project: NonNullable<FederationRaceCreationState["project"]> = {
      id: "tour", name: "Tour des plaines", shortName: "TDP", raceFormat: "stage_race",
      categoryCode: "national", startDay: 12, startSlot: "early", activationGameYear: 7,
      status: "draft", submittedAt: "2026-12-10T10:00:00Z", voteClosesAt: null, approvedAt: null,
      decisionError: null, electorateCount: 0, approveVotes: 0, rejectVotes: 0, viewerVote: null,
      cost: { creationMoney: 1_150_000, creationReputation: 58, annualMaintenance: 375_000 },
      stages: [
        { name: "Plaine", stageType: "road", profileType: "flat", segments: [] },
        { name: "Chrono", stageType: "team_time_trial", profileType: "time_trial", segments: [] },
      ],
    };
    const render = (status: "draft" | "scheduled") => renderToStaticMarkup(
      <FederationRaceCreationPanel countryCode="BE" gameYear={6}
        state={{ ...eligibleState, targetGameYear: 7, project: { ...project, status } }} />,
    );
    const draft = render("draft");
    expect(draft).toContain("Un tour sans étape en ligne sélective");
    expect(draft).toMatch(/<button[^>]*disabled[^>]*>Mettre à jour le brouillon<\/button>/);
    const scheduled = render("scheduled");
    expect(scheduled).not.toContain("Un tour sans étape en ligne sélective");
    expect(scheduled).toContain("Course homologuée · Saison 7");
  });

  it("opens the complete homologation form only when every gate is met", () => {
    const markup = renderToStaticMarkup(
      <FederationRaceCreationPanel
        countryCode="BE"
        gameYear={4}
        state={eligibleState}
      />,
    );

    expect(markup).toContain("Enregistrer le brouillon");
    expect(markup).toContain('name="name"');
    expect(markup).toContain('name="shortName"');
    expect(markup).toContain('name="blueprint"');
    expect(markup).toContain("Tour par étapes");
    expect(markup).toContain("Continentale");
    expect(markup).toContain("Nationale");
    expect(markup).toContain("Régionale");
    expect(markup).not.toContain('value="elite"');
    expect(markup).not.toContain('value="world"');
    expect(markup).toContain("Ajouter un tronçon");
    expect(markup).toContain("Pente");
    expect(markup).toContain("Calendrier territorial · Saison 5");
    expect(markup).toContain("Maintenance annuelle");
    expect(markup).toContain("Réputation minimale du président");
    expect(markup).toContain("Solde fédéral libre");
    expect(markup).toContain("Débitée à partir de la deuxième édition");
    expect(markup).toContain('min="2"');
    expect(markup).toContain("09/09/2026 12:00 (heure de Paris)");
    expect(markup).not.toContain("Le prestige d’organisation ajoute");
    expect(markup).not.toContain("Comment gagner du prestige d’organisation ?");
  });

  it("shows the organization contribution in the homologation breakdown", () => {
    const markup = renderToStaticMarkup(
      <FederationRaceCreationPanel
        countryCode="BE"
        gameYear={6}
        state={{
          ...eligibleState,
          targetGameYear: 7,
          score: {
            ...eligibleState.score,
            total: 65,
            organizationPrestige: 110,
            organizationPrestigeBonus: 5,
          },
        }}
      />,
    );

    expect(markup).toContain("Prestige d’organisation");
    expect(markup).toContain("110/200");
    expect(markup).toContain(">+5<");
    expect(markup).toContain("1 point par tranche de 20");
    expect(markup).toContain("Comment gagner du prestige d’organisation ?");
    expect(markup).toContain("10 points en Élite, 6 en Mondiale et 3 en Continentale");
    expect(markup).toContain("L’accueil officiel d’une compétition internationale");
    expect(markup).toContain("la saison en cours et les quatre précédentes");
  });

  it("shows unmet sporting and operational conditions only", () => {
    const markup = renderToStaticMarkup(
      <FederationRaceCreationPanel
        countryCode="BE"
        gameYear={6}
        state={{
          ...eligibleState,
          canCreate: false,
          voteWindowOpen: false,
          score: { ...eligibleState.score, total: 45, eligible: false },
        }}
      />,
    );

    expect(markup).toContain("Dépôt du projet indisponible");
    expect(markup).toContain("La période de dépôt est fermée.");
    expect(markup).toContain("Indice d’homologation de 60 points requis.");
    expect(markup).not.toContain("Bureau d’organisation de niveau 1 requis.");
    expect(markup).not.toContain("Ouverture du vote jusqu’au");
    expect(markup).not.toContain("Saison 4");
    expect(markup).not.toContain("Président élu connecté");
    expect(markup).not.toContain("Enregistrer le brouillon");
  });

  it("explains the presidency permission, and lists non-local races without a negative zero", () => {
    const markup = renderToStaticMarkup(
      <FederationRaceCreationPanel
        countryCode="BE"
        gameYear={6}
        state={{
          ...eligibleState,
          canCreate: false,
          viewerIsPresident: false,
          score: { ...eligibleState.score, existingRaceCount: 0, calendarPenalty: 0 },
        }}
      />,
    );

    expect(markup).toContain("Dépôt réservé à la présidence de la fédération.");
    expect(markup).toContain("Courses hors niveau local");
    expect(markup).toContain("0 courses du pays");
    expect(markup).toContain("Chaque course hors niveau local retire 10 points.");
    expect(markup).not.toContain("−0");
    expect(markup).not.toContain("Enregistrer le brouillon");
  });

  it("replaces the form with the public next-season summary after homologation", () => {
    const markup = renderToStaticMarkup(
      <FederationRaceCreationPanel
        countryCode="BE"
        gameYear={4}
        state={{
          ...eligibleState,
          canCreate: false,
          project: {
            id: "project-1",
            name: "Classique des Ardennes",
            shortName: "CDA",
            raceFormat: "one_day",
            categoryCode: "national",
            startDay: 12,
            startSlot: "early",
            activationGameYear: 5,
            status: "scheduled",
            submittedAt: "2026-09-04T10:00:00.000Z",
            voteClosesAt: null,
            decisionError: null,
            approvedAt: "2026-09-05T10:00:00.000Z",
            cost: {
              creationMoney: 900_000,
              creationReputation: 50,
              annualMaintenance: 300_000,
            },
            electorateCount: 2,
            approveVotes: 2,
            rejectVotes: 0,
            viewerVote: "approve",
            stages: [
              {
                name: "Classique des Ardennes",
                stageType: "road",
                profileType: "hilly",
                segments: [
                  {
                    distanceKm: 165,
                    terrainType: "climb",
                    surfaceType: "asphalt",
                    averageGradientPct: 3.5,
                  },
                ],
              },
            ],
          },
        }}
      />,
    );

    expect(markup).toContain("Course homologuée · Saison 5");
    expect(markup).toContain("Classique des Ardennes");
    expect(markup).toContain("165 km");
    expect(markup).not.toContain("Enregistrer le brouillon");
    expect(markup).not.toContain("Ouverture du vote jusqu’au");
    expect(markup).toContain("Annuler les prochaines éditions");
  });
});
