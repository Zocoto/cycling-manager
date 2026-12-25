import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { FederationElectionPanel } from "./federation-election-panel";
import type { FederationGovernanceOverview } from "@/services/federation-governance";

describe("FederationElectionPanel", () => {
  it("shows a nominated president in office without claiming a vote took place", () => {
    const overview: FederationGovernanceOverview = {
      phase: "automatic", electionType: "regular", termStartGameYear: 3,
      termEndGameYear: 4, applicationsCloseAt: null, votingCloseAt: null,
      eligibleTeamCount: 0, voteCount: 0, viewerIsEligible: false,
      viewerCandidateId: null, viewerVotedCandidateId: null, canApply: false,
      canVote: false, candidacyBlockReason: null, viewerIsPresident: true,
      presidentName: "sevrinovitch", candidates: [], journal: [],
    };
    const markup = renderToStaticMarkup(<FederationElectionPanel countryCode="RW" overview={overview} />);
    expect(markup).toContain("Président en fonction");
    expect(markup).toContain("sevrinovitch préside la fédération jusqu’à la fin de la Saison 4");
    expect(markup).toContain("l’unique DS humain actif est nommé automatiquement");
    expect(markup).not.toContain("Aucun candidat n’a réuni de voix");
    expect(markup).not.toContain("sevrinovitch a été élu");
    expect(markup).not.toContain("Vote des équipes");
    expect(markup).not.toContain("Participation");
    const vacantMarkup = renderToStaticMarkup(<FederationElectionPanel countryCode="RW" overview={{ ...overview, presidentName: null, viewerIsPresident: false }} />);
    expect(vacantMarkup).toContain("Administration automatique");
    expect(vacantMarkup).toContain("Aucun candidat n’a réuni de voix");
  });
  it("explains an exceptional election and a sponsor-nationality candidacy block", () => {
    const markup = renderToStaticMarkup(
      <FederationElectionPanel
        countryCode="FR"
        overview={{
          phase: "applications",
          electionType: "exceptional",
          termStartGameYear: 3,
          termEndGameYear: 4,
          applicationsCloseAt: "2026-09-08T18:00:00.000Z",
          votingCloseAt: "2026-09-10T18:00:00.000Z",
          eligibleTeamCount: 8,
          voteCount: 0,
          viewerIsEligible: true,
          viewerCandidateId: null,
          viewerVotedCandidateId: null,
          canApply: false,
          canVote: false,
          candidacyBlockReason:
            "Votre prochain sponsor principal affiliera votre équipe à une autre fédération pendant ce mandat : vous ne pouvez pas vous présenter.",
          viewerIsPresident: false,
          presidentName: null,
          candidates: [],
          journal: [],
        }}
      />,
    );

    expect(markup).toContain("Élection exceptionnelle");
    expect(markup).toContain("Une élection exceptionnelle est ouverte");
    expect(markup).toContain("48 h suivantes");
    expect(markup).toContain("vous ne pouvez pas vous présenter");
    expect(markup).toContain("disabled");
    const claimMarkup = renderToStaticMarkup(<FederationElectionPanel countryCode="BW" overview={{
      phase: "automatic", electionType: "regular", termStartGameYear: 3, termEndGameYear: 4,
      applicationsCloseAt: null, votingCloseAt: null, eligibleTeamCount: 0, voteCount: 0,
      viewerIsEligible: false, viewerCandidateId: null, viewerVotedCandidateId: null, canApply: false,
      canVote: false, candidacyBlockReason: null, viewerIsPresident: false, presidentName: null,
      canClaimPresidency: true, candidates: [], journal: [],
    }} />);
    expect(claimMarkup).toContain("Revendiquer la présidence");
    expect(claimMarkup).toContain("24 heures");
    expect(claimMarkup).toContain('name="manifesto"');
    expect(claimMarkup).toContain('name="countryCode"');
    expect(claimMarkup).toContain("Pensez à voter");
  });
});

const electionId = "52671bf7-efa4-4d60-891a-be264404a6d9";
const candidate = {
  id: "c53997a3-4f41-47df-9d8b-48efafdf6397", directorName: "Dan Martin",
  teamName: "Test", manifesto: "Mon projet de fédération", isViewer: false, voteCount: null,
};
function panel(changes: Partial<FederationGovernanceOverview> = {}) {
  const overview: FederationGovernanceOverview = {
    electionId, phase: "applications", electionType: "regular", termStartGameYear: 7,
    termEndGameYear: 8, applicationsCloseAt: null, votingCloseAt: null,
    eligibleTeamCount: 6, voteCount: 0, viewerIsEligible: true,
    viewerCandidateId: null, viewerVotedCandidateId: null, canApply: true,
    canVote: false, candidacyBlockReason: null, viewerIsPresident: false,
    presidentName: null, candidates: [candidate], journal: [], ...changes,
  };
  return renderToStaticMarkup(<FederationElectionPanel countryCode="FR" overview={overview} />);
}

describe("Choix du DS pour le scrutin fédéral", () => {
  it.each([[7, "J21–J24", "J25–J28"], [9, "J28–J31", "J32–J35"]] as const)(
    "affiche les fenêtres du mandat S%i et un refus indépendant de la profession de foi",
    (termStartGameYear, applications, votes) => {
      const markup = panel({ termStartGameYear, termEndGameYear: termStartGameYear + 1 });
      expect(markup).toContain(applications);
      expect(markup).toContain(votes);
      const declineForm = markup.split("</form>").find(form => form.includes("Je ne souhaite pas me présenter"));
      expect(declineForm).toContain(electionId);
      expect(declineForm).not.toContain('name="manifesto"');
      expect(markup).toContain("Déposer");
    },
  );

  it("permet de changer d’avis sans redemander une réponse", () => {
    const declined = panel({ viewerDeclinedCandidacy: true });
    expect(declined).toContain("Le rappel de candidature est désactivé pour ce scrutin.");
    expect(declined).not.toContain("Je ne souhaite pas me présenter");
    expect(declined).toContain("Déposer");
    for (const hidden of [panel({ viewerCandidateId: candidate.id }), panel({ canApply: false })]) {
      expect(hidden).not.toContain("Je ne souhaite pas me présenter");
    }
  });

  it("distingue un vote blanc explicite, un vote exprimé et une absence de vote", () => {
    const voting = { phase: "voting" as const, canApply: false, canVote: true, voteCount: 3, blankVoteCount: 2 };
    const pending = panel(voting);
    expect(pending).toContain("Voter blanc");
    expect(pending).toContain("3/6");
    expect(pending).toContain(electionId);
    expect(pending).not.toContain("Bulletins blancs");
    expect(pending).not.toMatch(/<input[^>]* checked=/);
    expect(pending).toContain("Enregistrer mon vote");
    const blank = panel({ ...voting, viewerVotedBlank: true });
    expect(blank).toMatch(/<input(?=[^>]*value="blank")(?=[^>]* checked=)[^>]*>/);
    expect(blank).toContain("Modifier mon vote");
    const chosen = panel({ ...voting, viewerVotedCandidateId: candidate.id });
    expect(chosen).not.toMatch(/<input(?=[^>]*value="blank")(?=[^>]* checked=)[^>]*>/);
    expect(chosen).toContain("Modifier mon vote");
    expect(panel({ ...voting, candidates: [] })).not.toContain("Voter blanc");
    expect(panel({ ...voting, canVote: false, viewerIsEligible: false }))
      .toMatch(/<input(?=[^>]*value="blank")(?=[^>]* disabled=)[^>]*>/);
  });

  it.each(["finalized", "automatic"] as const)("affiche les blancs après clôture (%s)", (phase) => {
    const markup = panel({ phase, voteCount: 3, blankVoteCount: 2 });
    expect(markup).toContain("Bulletins blancs · 2");
    expect(markup).not.toContain("Voter blanc");
  });
});
