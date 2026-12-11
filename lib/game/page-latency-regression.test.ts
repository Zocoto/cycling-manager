import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("critical page request budgets", () => {
  it("never loads a trophy career or daily rewards on the objectives tab", () => {
    const source=readFileSync("app/jeu/objectifs/page.tsx","utf8");
    expect(source).toContain('selectedTab === "objectifs" ? getCurrentGameObjectives(supabase, { withSeasons: true })');
    expect(source).toContain('selectedTab === "trophees" ? getSportingDirectorTrophyGallery(user.id)');
    expect(source).toContain('selectedTab === "quotidiennes" ? getCurrentDailyRewardOverview(supabase)');
  });
  it("streams the dashboard shell without waiting for sponsor identity and renders the interactive header once", () => {
    const source=readFileSync("app/jeu/page.tsx","utf8");
    const shell = source.slice(source.indexOf("export default async function GamePage()"), source.indexOf("<main className="));
    const awaited = [...shell.matchAll(/\bawait\s+([^;]+);/g)].map(([, expression]) => expression);
    expect(awaited).toEqual([
      "createSupabaseServerClient()",
      "getAuthenticatedUser(supabase)",
      expect.stringMatching(/^Promise\.all\(\[\s*dashboardProfilePromise,\s*fastSummaryPromise,\s*\]\)$/),
    ]);
    expect(source.match(/<GameHeader\s/g)).toHaveLength(1);
    expect(source).toContain("promise={sponsorIdentityPromise} fallback={<DashboardHeaderPlaceholder />}");
    const teamCardsEnd = source.indexOf("<RaceOperationsCard alertsPromise=");
    expect(source.slice(teamCardsEnd)).toContain('href="/jeu/entrainement"');
    expect(source.slice(source.indexOf("fallback={<DashboardIdentityPlaceholder />}"), teamCardsEnd).trimEnd())
      .toMatch(/<\/DeferredDashboardValue>$/);
    for (const promise of ["reputationBreakdownPromise", "sponsorObjectiveSummaryPromise", "inventoryOverviewPromise", "fanClubBuildingsPromise"]) {
      expect(source).toContain(`promise={${promise}}`);
    }
  });
  it("uses the already authenticated race-page team and overlaps identity/calendar reads", () => {
    const source=readFileSync("app/jeu/courses/[slug]/race-profile-content.tsx","utf8");
    expect(source).not.toContain("getActiveTeamSponsorIdentityForAuthUser");
    expect(source).not.toContain("getTeamAmateurIdentityForAuthUser");
    expect(source).toContain("getActiveTeamSponsorIdentity(header.teamId)");
    expect(source.indexOf("const sponsorPromise")).toBeLessThan(source.indexOf("await Promise.all([" ,source.indexOf("const sponsorPromise")));
    expect(source).toContain("raceSlug: slug");
  });
});
