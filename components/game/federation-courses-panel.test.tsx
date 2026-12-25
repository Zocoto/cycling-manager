import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { FederationCoursesPanel, FederationRenownPanel } from "@/components/game/federation-courses-panel";
import type { FederationRaceManagement, RaceDecision } from "@/services/federation-race-management";
import type { FederationRaceCreationState } from "@/services/federation-race-creation";
import type { FederationCoursesState, FederationHostingCandidacy } from "@/services/federation-courses";

const state: FederationCoursesState = {
  renown: {
    score: 418,
    label: "Nation reconnue",
    sourceThroughGameYear: 3,
    breakdown: { uciHistory: 260, teamLegacy: 90, riderLegacy: 62, hostingLegacy: 6 },
  },
  officeLevel: 1,
  portfolio: [
    {
      id: "race-1",
      slug: "tour-du-pays",
      name: "Tour du pays",
      shortName: "TDP",
      format: "stage_race",
      competitionType: "standard",
      editionId: "edition-1",
      editionStatus: "registration_open",
      categoryCode: "continental",
      categoryName: "Continental",
      prestigeRank: 3,
      acceptedTeamCount: 18,
      pendingTeamCount: 2,
      rejectedTeamCount: 1,
      withdrawnTeamCount: 1,
      activeRiderCount: 108,
      fieldLimit: 30,
      teamParticipationPercentage: 60,
      riderFillPercentage: 86,
      completedStageCount: 0,
      creditedStageCount: 4,
      totalStageCount: 4,
      returnStatus: "projected",
      moneyGain: 25_000,
      prestigeGain: 12,
      gainKind: "mixed",
      profiles: [
        { type: "flat", count: 2 },
        { type: "mountain", count: 2 },
      ],
      pastWinners: [
        {
          gameYear: 2,
          riderName: "Jeanne Peloton",
          teamName: "Équipe formatrice",
        },
      ],
    },
  ],
  hosting: {
    targetGameYear: 4,
    applicationCloseDay: 20,
    decisionDay: 21,
    applicationCloseDate: "2026-11-25",
    decisionDate: "2026-11-26",
    viewerIsPresident: true,
    balance: 4_000_000,
    reservedAmount: 0,
    candidacies: [],
    reports: [],
    opportunities: [
      {
        eventType: "quadrennial_games_pro",
        riderCategory: "professional",
        eventKey: "quadrennial_games_pro",
        label: "Jeux quadriennaux professionnels",
        shortLabel: "JQ Pro",
        hostingCost: 2_400_000,
        prestigeGain: 45,
        projectedGrossRevenue: [2_500_000, 3_060_000],
        projectedNetReturn: [100_000, 660_000],
        candidacy: null,
        selectedHostName: null,
        isNeutralHost: false,
        canApply: true,
        canWithdraw: false,
        unavailableReason: null,
      },
    ],
  },
};

describe("FederationCoursesPanel", () => {
  it("separates the national calendar from international bids and country renown", () => {
    const markup = renderToStaticMarkup(
      <FederationCoursesPanel
        countryCode="FR"
        gameYear={3}
        state={state}
        raceCreationState={null}
      />,
    );

    expect(markup).toContain("Courses du pays");
    expect(markup).toContain("Tour du pays");
    expect(markup).toContain("Participation équipes");
    expect(markup).toContain("Montagne");
    expect(markup).toContain("Derniers vainqueurs");
    expect(markup).toContain("Jeanne Peloton");
    expect(markup).toContain("60 %");
    expect(markup).not.toContain("Candidater à l’accueil d’une compétition");
    expect(markup).not.toContain("Nation reconnue");
    const overview = renderToStaticMarkup(<FederationRenownPanel renown={state.renown} />);
    expect(overview).toContain("Nation reconnue");
    expect(overview).toContain("Classements UCI · 10 saisons");
    expect(overview).toContain("Épreuves accueillies · 5 saisons");
    expect(overview).toContain("6/100");
    expect(markup).not.toContain("jusqu’à 10 points à l’indice");
  });

  it("only loads international candidacies in their own section", () => {
    const markup = renderToStaticMarkup(
      <FederationCoursesPanel hostingOnly countryCode="FR" gameYear={3} state={state} raceCreationState={null} />,
    );
    expect(markup).not.toContain("Tour du pays");
    expect(markup).not.toContain("Nations Cup juniors");
    expect(markup).toContain("Jeux quadriennaux professionnels");
    expect(markup).not.toContain("Nations Cup professionnelle");
    expect(markup).toContain("Candidater à l’accueil d’une compétition");
    expect(markup).toContain("Coût si retenu");
    expect(markup).toContain("Déposer la candidature");
    expect(markup).toContain('name="eventType"');
  });

  it("shows the new national renown weights from Season 6", () => {
    const markup = renderToStaticMarkup(
      <FederationRenownPanel renown={{ ...state.renown, sourceThroughGameYear: 6 }} />,
    );

    expect(markup).toContain("260/500");
    expect(markup).toContain("90/150");
    expect(markup).toContain("62/150");
    expect(markup).toContain("6/200");
    expect(markup).not.toContain("jusqu’à 10 points à l’indice");
  });

  it("shows submitted bids and the jury calendar to an affiliated member without judging criteria", () => {
    const [opportunity] = state.hosting.opportunities;
    const ownCandidacy: FederationHostingCandidacy = {
      id: "fr-bid",
      countryId: "france",
      countryCode: "FR",
      countryName: "France",
      eventType: opportunity.eventType,
      eventKey: opportunity.eventKey,
      riderCategory: opportunity.riderCategory,
      targetGameYear: 4,
      status: "pending",
      hostingCost: 2_400_000,
      submittedAt: "2026-11-19T19:00:00Z",
    };
    const otherCandidacy: FederationHostingCandidacy = {
      ...ownCandidacy,
      id: "de-bid",
      countryId: "germany",
      countryCode: "DE",
      countryName: "Allemagne",
    };
    const markup = renderToStaticMarkup(
      <FederationCoursesPanel hostingOnly
        countryCode="FR"
        gameYear={3}
        state={{
          ...state,
          hosting: {
            ...state.hosting,
            viewerIsPresident: false,
            candidacies: [otherCandidacy, ownCandidacy],
            opportunities: [
              { ...opportunity, candidacy: ownCandidacy, canApply: false },
              {
                ...opportunity,
                eventKey: "world_championship_pro",
                eventType: "world_championship_pro",
                label: "Championnats du monde professionnels",
                shortLabel: "CM Pro",
                isNeutralHost: true,
                canApply: false,
              },
            ],
          },
        }}
        viewerIsAffiliated
        raceCreationState={null}
      />,
    );

    expect(markup).toContain('href="#candidatures-internationales"');
    expect(markup).toContain('dateTime="2026-11-25">25 novembre 2026');
    expect(markup).toContain('dateTime="2026-11-26">26 novembre 2026');
    expect(markup).toContain("Votre fédération");
    expect(markup.indexOf(">France<")).toBeLessThan(markup.indexOf(">Allemagne<"));
    expect(markup).toContain("19 novembre 2026");
    expect(markup).toContain("Déposée");
    expect(markup).toContain("Terrain neutre");
    expect(markup).not.toContain("Détail du score");
    expect(markup).not.toContain("complètent le barème");
    expect(markup).not.toContain("Déposer la candidature");
    expect(markup).not.toContain("Retirer la candidature");
  });

  it("groups races from local to elite, with counts and stage profiles", () => {
    const [tour] = state.portfolio;
    const markup = renderToStaticMarkup(
      <FederationCoursesPanel
        countryCode="FR"
        gameYear={3}
        state={{
          ...state,
          portfolio: [
            { ...tour, id: "elite", categoryCode: "elite", categoryName: "Élite" },
            {
              ...tour,
              id: "local-1",
              categoryCode: "local",
              categoryName: "Locale",
              profiles: [
                { type: "flat", variant: "flat_hilly", count: 2 },
                { type: "flat", count: 3 },
              ],
            },
            { ...tour, id: "other", categoryCode: null, categoryName: null, profiles: [] },
            tour,
            { ...tour, id: "local-2", categoryCode: "local", categoryName: "Locale" },
          ],
        }}
        raceCreationState={null}
      />,
    );

    const categorySummaries = [...markup.matchAll(/<summary[^>]*>(.*?)<\/summary>/g)]
      .map(([, content]) => content.replace(/<[^>]*>/g, ""))
      .filter((content) => /\d courses?⌄$/.test(content));

    expect(categorySummaries).toEqual(["Locale2 courses⌄", "Continental1 course⌄", "Élite1 course⌄", "Hors calendrier1 course⌄"]);
    expect(markup).not.toMatch(/<details[^>]*\bopen(?:=""|\s|>)/);
    expect(markup).toContain("Plaine / Vallonné ×2");
    expect(markup).toContain("Plaine ×3");
    expect(markup).toContain("Profil détaillé à venir.");
  });
});

const creation: FederationRaceCreationState = {
  viewerIsPresident: true, viewerTeamId: "team", officeLevel: 1,
  terms: { existingRaceCount: 1, capacity: 2, officeLevel: 1, denseCalendar: false, renown: 609 },
  availableBalance: 172000, voteWindowOpen: true, voteDeadline: "2026-12-30T11:00:00Z",
  canCreate: true, canVote: false, project: null, targetGameYear: 7, calendarStatus: "pending", calendar: [],
};

const decision: RaceDecision = {
  qualifying_season: 6, world_taken: false, last_start_at: null,
  race_id: "race-1", change_id: null, status: null, action: null, source_category: "national",
  target_category: null, stage_count: 3, promotion_cost: 120000, vote_closes_at: null,
  electorate_count: 0, approve_votes: 0, reject_votes: 0, viewer_vote: null, can_vote: false, blocked_reason: null,
};

function renderPortfolio(change: Partial<RaceDecision>, president = true, overrides: Partial<FederationRaceCreationState> = {}, completed = true) {
  const management: FederationRaceManagement = {
    decisions: [{ ...decision, ...change }],
    accounts: [{
      race_id: "race-1", race_edition_id: "edition-1", category_code: "national", stage_count: 3,
      starter_count: 80, country_count: 10, starter_target: 80, country_target: 10, office_level: 1,
      maintenance_cost: 120000, gross_revenue: 126000, net_return: 6000, is_completed: true,
      first_edition_included: false, is_preview: true,
    }],
  };
  return renderToStaticMarkup(
    <FederationCoursesPanel state={{ ...state, portfolio: [
      { ...state.portfolio[0], editionStatus: completed ? "completed" : "registration_open", categoryCode: change.source_category ?? "national", totalStageCount: change.stage_count ?? 3 },
      { ...state.portfolio[0], id: "local", name: "Course de quartier", categoryCode: "local", categoryName: "Locale" },
    ] }} management={management} countryCode="MA" gameYear={6}
      raceCreationState={{ ...creation, viewerIsPresident: president, canCreate: president, ...overrides }} />,
  ).replaceAll(/[\u00a0\u202f]/g, " ");
}

describe("federation race management", () => {
  it("shows a next-season decision only for the national race, and distinguishes S6 estimates", () => {
    const html = renderPortfolio({});
    expect(html).toContain("Gérer la course · S7");
    expect(html).toContain("Simulation · +6 000 €");
    expect(html).toContain("126 000 €");
    expect(html).toContain("120 000 €");
    expect(html).toContain("Course de quartier");
    expect(html.match(/name="raceId"/g)).toHaveLength(1);
    expect(html).toContain('value="promote"');
    expect(html).toContain('value="demote"');
    expect(html).toContain('value="retire"');
    expect(html).not.toContain('name="changeId"');
    expect(renderPortfolio({}, false)).not.toContain('name="raceId"');
  });
  it("allows the late Botswana regional based on S4 and charges only when the vote opens", () => {
    const late = { source_category: "regional", qualifying_season: 4, stage_count: 1,
      promotion_cost: 20000, last_start_at: "2026-12-31T13:00:00Z" } as const;
    const html = renderPortfolio(late, true, { availableBalance: 28000 }, false);
    expect(html).toContain("Promotion possible");
    const unavailable = renderPortfolio({ ...late, qualifying_season: null }, true, { availableBalance: 18000 }, false);
    expect(unavailable).toContain("Aucune édition terminée à ce niveau entre S4 et S6.");
    expect(unavailable).toContain("Il intervient après la date limite");
    expect(unavailable).toContain("Montant manquant · 2 000 €");
    expect(unavailable).toContain("Coût de promotion · 20 000 €");
    expect(unavailable).toMatch(/<option value="promote">/);
  });
  it("explains why money alone cannot unlock a second World race or enable Elite", () => {
    const html = renderPortfolio({ source_category: "continental", world_taken: true, promotion_cost: 240000 }, true,
      { availableBalance: 999999, terms: { ...creation.terms!, liveRenown: 614 } });
    expect(html).toContain("Bureau niv. 1 · minimum 3");
    expect(html).toContain("Renommée 614 · minimum 700");
    expect(html).toContain("Une Mondiale est déjà prévue ou en vote");
    expect(html).not.toContain("Promotion possible");
    expect(html).not.toMatch(/<option[^>]*>[^<]*Élite/);
  });
  it("explains an existing commitment before a president can open a vote", () => {
    const html = renderPortfolio({ blocked_reason: "Objectif sponsor en cours" });
    expect(html).toContain("Objectif sponsor en cours");
    expect(html).not.toContain('name="raceId"');
  });
  it("shows the promotion price, target season and vote to an eligible member", () => {
    const html = renderPortfolio({ change_id: "vote", action: "promote", target_category: "continental",
      status: "voting", vote_closes_at: "2026-12-27T13:00:00Z", can_vote: true, viewer_vote: "approve" }, false);
    expect(html).toContain("S7 · Continentale");
    expect(html).toContain("Entretien prévu · 240 000 €");
    expect(html).toContain("Coût de promotion · 120 000 €");
    expect(html).toContain('name="changeId" value="vote"');
    expect(html).toContain('aria-pressed="true"');
    expect(html).not.toContain('name="raceId"');
  });
  it("never promises a free slot after an unsuccessful retirement", () => {
    const html = renderPortfolio({ change_id: "vote", action: "retire", status: "conflict" }, false);
    expect(html).toContain("Course maintenue en S7.");
    expect(html).not.toContain("La course libère une place");
  });
});
