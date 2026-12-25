import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { FederationRaceCreationPanel } from "@/components/game/federation-race-creation-panel";
import { createFederationRaceStage } from "@/lib/game/federation-race-creation";
import type { FederationRaceCreationState } from "@/services/federation-race-creation";

const terms = { existingRaceCount: 1, officeLevel: 1, denseCalendar: false, renown: 609, capacity: 2 };
const eligibleState: FederationRaceCreationState = {
  terms,
  officeLevel: 1,
  viewerIsPresident: true,
  viewerTeamId: "team-1",
  canCreate: true,
  canVote: false,
  project: null,
  availableBalance: 2_000_000,
  voteDeadline: "2026-09-09T10:00:00.000Z",
  voteWindowOpen: true,
  targetGameYear: 5,
  calendarStatus: "pending",
  calendar: [],
};

describe("FederationRaceCreationPanel", () => {
  it.each([
    [1, 800, "Nationale"],
    [2, 549, "Nationale"],
    [2, 399, "Régionale"],
  ] as const)("keeps a quote for a locked draft at office %s and renown %s but only suggests an eligible category", (officeLevel, liveRenown, alternative) => {
    const project: NonNullable<FederationRaceCreationState["project"]> = {
      id: "classic", name: "Course test", shortName: "TEST", raceFormat: "one_day",
      categoryCode: "continental", startDay: 12, startSlot: "early", activationGameYear: 7,
      status: "draft", submittedAt: "2026-12-10T10:00:00Z", voteClosesAt: null, approvedAt: null,
      decisionError: null, electorateCount: 0, approveVotes: 0, rejectVotes: 0, viewerVote: null,
      cost: { creationMoney: officeLevel === 1 ? 1_164_000 : 1_140_000, creationReputation: 0, annualMaintenance: 80_000 },
      stages: [createFederationRaceStage("flat", "Route")],
    };
    const markup = renderToStaticMarkup(
      <FederationRaceCreationPanel countryCode="MA" gameYear={6} state={{
        ...eligibleState, officeLevel, targetGameYear: 7, project, terms: { ...terms, officeLevel, liveRenown },
      }} />,
    ).replaceAll(/[\u00a0\u202f]/g, " ");
    expect(markup).toContain("Devis uniquement");
    expect(markup).toContain(`Bureau requis · niveau 2 (actuellement ${officeLevel})`);
    expect(markup).toContain(`Renommée requise · 550 (actuellement ${liveRenown})`);
    expect(markup).toContain("80 000 €");
    expect(markup).toContain(`Passer en ${alternative}`);
    expect(markup).toMatch(/<button[^>]*disabled[^>]*>Mettre à jour le brouillon<\/button>/);
    expect(markup).toMatch(/<button[^>]*disabled[^>]*>Soumettre au vote pendant 24 h<\/button>/);
  });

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


  it("explains the quota, ignores legacy sporting points, and allows an underfunded provisional draft", () => {
    const markup = renderToStaticMarkup(
      <FederationRaceCreationPanel countryCode="MA" gameYear={6}
        state={{ ...eligibleState, availableBalance: 145000 }} />,
    ).replaceAll(/[\u00a0\u202f]/g, " ");
    expect(markup).toContain("1 / 2");
    expect(markup).toContain("146 000 €");
    expect(markup).toContain("20 000 €");
    expect(markup).toContain("1 000 €");
    expect(markup).toContain("Montant manquant");
    expect(markup).toContain("Fonds insuffisants pour le vote");
    expect(markup).toContain("brouillon provisoire");
    expect(markup).toContain("Personnaliser les tronçons");
    expect(markup).toContain('name="blueprint"');
    expect(markup).not.toContain('value="elite"');
    expect(markup).not.toContain('value="world"');
    expect(markup).toContain("Enregistrer le brouillon");
    expect(markup).toMatch(/<button[^>]*disabled[^>]*>Soumettre au vote pendant 24 h<\/button>/);
    expect(markup).not.toContain("homologation");
    expect(markup).not.toContain("Réputation");
  });

  it.each([
    [{ terms: { ...terms, existingRaceCount: 8 } }, "Toutes les places sont occupées"],
    [{ terms: { ...terms, officeLevel: 0, capacity: 0 } }, "Construisez le Bureau"],
    [{ voteWindowOpen: false }, "La période d’ouverture des votes est terminée."],
    [{ viewerIsPresident: false }, "Le président élu prépare la course."],
    [{ terms: undefined }, "La capacité de création est indisponible."],
  ] as const)("gives a specific reason and hides the form when unavailable", (change, reason) => {
    const markup = renderToStaticMarkup(
      <FederationRaceCreationPanel countryCode="BE" gameYear={6}
        state={{ ...eligibleState, ...change, canCreate: false }} />,
    );
    expect(markup).toContain(reason);
    expect(markup).not.toContain("Enregistrer le brouillon");
  });

  it("keeps the approved route, quote and vote accessible to members, independently of creation rights", () => {
    const project: NonNullable<FederationRaceCreationState["project"]> = {
      id: "tour", name: "Tour des plaines", shortName: "TDP", raceFormat: "stage_race",
      categoryCode: "national", startDay: 12, startSlot: "late", activationGameYear: 7,
      status: "voting", submittedAt: "2026-12-10T10:00:00Z", voteClosesAt: "2026-12-11T10:00:00Z", approvedAt: null,
      decisionError: null, electorateCount: 3, approveVotes: 1, rejectVotes: 0, viewerVote: "approve",
      cost: { creationMoney: 600_000, creationReputation: 0, annualMaintenance: 80_000 },
      stages: [createFederationRaceStage("flat", "Plaine"), createFederationRaceStage("time_trial", "Chrono")],
    };
    const markup = renderToStaticMarkup(
      <FederationRaceCreationPanel countryCode="BE" gameYear={6}
        state={{ ...eligibleState, project, canVote: true, canCreate: false, viewerIsPresident: false }} />,
    ).replaceAll(/[\u00a0\u202f]/g, " ");
    expect(markup).toContain("J12 · 18 h");
    expect(markup).toContain("J13 · 14 h");
    expect(markup).toContain("600 000 €");
    expect(markup).toContain("80 000 €");
    expect(markup).toContain("CLM individuel");
    expect(markup).toContain("Votre vote · Pour");
    expect(markup).toContain("Refuser");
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
    expect(markup).not.toContain("Annuler les prochaines éditions");
  });
});
