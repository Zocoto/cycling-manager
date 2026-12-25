import { beforeEach, describe, expect, it, vi } from "vitest";

const fixtures = vi.hoisted(() => ({ tables: {} as Record<string, unknown[]> }));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    rpc: async (name: string, args?: Record<string, string>) => ({
      data: name === "get_federation_candidacy_status" && args?.p_election_id === "election"
        && args.p_team_id === "kigali" && args.p_sporting_director_id === "sevri"
        ? { eligible: true, declined: true } : {},
      error: null,
    }),
    from: (table: string) => {
      const rows = () => fixtures.tables[table] ?? [];
      const query = {
        select: () => query, eq: () => query, gte: () => query,
        lte: () => query, order: () => query, limit: () => query,
        is: () => query, in: () => query,
        maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
        returns: async () => ({ data: rows(), error: null }),
      };
      return query;
    },
  }),
}));

import { getFederationGovernanceOverview } from "./federation-governance";

const context = { countryId: "rw", season: { id: "s4", gameYear: 4, currentDayNumber: 1 }, viewerTeamId: "kigali" };

describe("federation presidency without a fabricated election", () => {
  beforeEach(() => {
    fixtures.tables = {
      national_federation_terms: [{ governance_mode: "elected", president_director_id: "sevri", start_game_year: 3, end_game_year: 4 }],
      sporting_directors: [{ id: "sevri", display_name: "sevrinovitch" }],
      team_manager_assignments: [{ sporting_director_id: "sevri" }],
    };
  });
  it("shows the actual current mandate and presidential authority after a nomination", async () => {
    expect(await getFederationGovernanceOverview(context)).toMatchObject({
      phase: "automatic", termStartGameYear: 3, termEndGameYear: 4,
      presidentName: "sevrinovitch", viewerIsPresident: true,
      canApply: false, canVote: false, candidates: [], voteCount: 0,
    });
  });
  it("keeps the scheduled next election when no president exists", async () => {
    fixtures.tables.national_federation_terms = [];
    expect(await getFederationGovernanceOverview(context)).toMatchObject({
      phase: "scheduled", termStartGameYear: 5, termEndGameYear: 6,
      presidentName: null, viewerIsPresident: false,
    });
  });
  it("does not hide the regular next-mandate election behind the current appointment", async () => {
    fixtures.tables.national_federation_elections = [{
      id: "next-election", status: "applications", election_type: "regular",
      term_start_game_year: 5, term_end_game_year: 6, elected_director_id: null,
      applications_close_at: null, voting_close_at: null, created_at: "2026-10-29T12:00:00Z",
    }];
    expect(await getFederationGovernanceOverview(context)).toMatchObject({
      phase: "applications", termStartGameYear: 5, termEndGameYear: 6,
      presidentName: "sevrinovitch", viewerIsPresident: true,
    });
  });
  it("offers a claim for the current AI mandate without another data request", async () => {
    fixtures.tables.national_federation_terms = [{ governance_mode: "automatic", president_director_id: null, start_game_year: 3, end_game_year: 4 }];
    expect(await getFederationGovernanceOverview(context)).toMatchObject({ phase: "automatic", termStartGameYear: 3, canClaimPresidency: true });
    expect(await getFederationGovernanceOverview({ ...context, viewerTeamId: null })).toMatchObject({ canClaimPresidency: false });
    expect(await getFederationGovernanceOverview({ ...context, season: { ...context.season, currentDayNumber: 26 } })).toMatchObject({ canClaimPresidency: false });
  });
  it("does not show a future elected president as the current president or block a vacant current mandate", async () => {
    fixtures.tables.national_federation_terms = [{ governance_mode: "automatic", president_director_id: null, start_game_year: 3, end_game_year: 4 }];
    fixtures.tables.national_federation_elections = [{ id: "future", election_type: "regular", status: "finalized", term_start_game_year: 5, term_end_game_year: 6, elected_director_id: "future-president" }];
    expect(await getFederationGovernanceOverview(context)).toMatchObject({ presidentName: null, viewerIsPresident: false, canClaimPresidency: true });
  });
  it("exposes the short ballot and prevents a second claim while it is open", async () => {
    fixtures.tables.national_federation_terms = [{ governance_mode: "automatic", president_director_id: null, start_game_year: 3, end_game_year: 4 }];
    fixtures.tables.national_federation_elections = [{ id: "claim", status: "applications", election_type: "exceptional", is_presidency_claim: true, term_start_game_year: 3, term_end_game_year: 4 }];
    expect(await getFederationGovernanceOverview(context)).toMatchObject({ phase: "applications", isPresidencyClaim: true, canClaimPresidency: false });
  });
});

describe("personal election choices", () => {
  const voter = { team_id: "kigali", sporting_director_id: "sevri" };
  const show = (status: string) => {
    fixtures.tables.national_federation_elections = [{
      id: "election", status, election_type: "regular", term_start_game_year: 5, term_end_game_year: 6,
    }];
    return getFederationGovernanceOverview(context);
  };
  beforeEach(() => {
    fixtures.tables = {
      team_manager_assignments: [voter],
      national_federation_electorate: [voter],
      national_federation_candidates: [{ id: "nominee", sporting_director_id: "other", team_id: "rival" }],
      national_federation_votes: [],
    };
  });

  it("allows a manager who declined to stand after all", async () => {
    expect(await show("applications")).toMatchObject({
      electionId: "election", viewerDeclinedCandidacy: true, canApply: true, canVote: false,
    });
  });
  it("counts blanks for turnout, keeping the breakdown private until the result", async () => {
    expect(await show("voting")).toMatchObject({
      canVote: true, voteCount: 0, viewerVotedBlank: false, viewerVotedCandidateId: null,
    });
    fixtures.tables.national_federation_votes = [{ ...voter, candidate_id: null }];
    expect(await show("voting")).toMatchObject({
      canVote: true, voteCount: 1, blankVoteCount: null, viewerVotedBlank: true,
      viewerVotedCandidateId: null, candidates: [{ voteCount: null }],
    });
    expect(await show("automatic")).toMatchObject({
      canVote: false, voteCount: 1, blankVoteCount: 1, candidates: [{ voteCount: 0 }],
    });
    fixtures.tables.national_federation_votes = [{ ...voter, candidate_id: "nominee" }];
    expect(await show("finalized")).toMatchObject({
      viewerVotedBlank: false, viewerVotedCandidateId: "nominee", blankVoteCount: 0,
      voteCount: 1, candidates: [{ voteCount: 1 }],
    });
  });
  it.each([null, "nominee"])("does not give a new manager access to their predecessor’s choices (%s)", async (choice) => {
    fixtures.tables.team_manager_assignments = [{ sporting_director_id: "new" }];
    fixtures.tables.national_federation_votes = [{ ...voter, candidate_id: choice }];
    expect(await show("applications")).toMatchObject({ canApply: false, viewerDeclinedCandidacy: false });
    expect(await show("voting")).toMatchObject({
      canVote: false, viewerIsEligible: false, viewerVotedBlank: false, viewerVotedCandidateId: null,
    });
  });
});
