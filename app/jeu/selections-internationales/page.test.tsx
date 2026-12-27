import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { FederationCallup } from "@/lib/game/federation-callups";
import type { InternationalChampionshipSelection } from "@/services/international-championship-selections";

const mocks = vi.hoisted(() => ({
  federationCallups: vi.fn(),
  legacySelections: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    rpc: () => ({ select: () => ({ returns: mocks.federationCallups }) }),
  }),
}));
vi.mock("@/lib/supabase/authenticated-user", () => ({
  getAuthenticatedUser: async () => ({ data: { user: { id: "ds" } }, error: null }),
}));
vi.mock("@/services/international-championship-selections", () => ({
  getCurrentDirectorInternationalSelections: mocks.legacySelections,
}));
vi.mock("@/services/game-header-data", () => ({ getGameHeaderData: async () => ({ displayName: "DS" }) }));
vi.mock("@/components/game/game-header", () => ({ GameHeader: () => null }));
vi.mock("@/components/ui/app-link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("./actions", () => ({
  acceptAllInternationalCallupsAction: vi.fn(),
  answerFederationCallupAction: vi.fn(),
  answerInternationalSelectionsAction: vi.fn(),
  withdrawFederationCallupAction: vi.fn(),
}));

import InternationalSelectionsPage from "./page";

const juniorRace = "6a7fc880-481b-492a-9bd9-43b2953aaa1a";
const professionalRace = "00263ad2-8142-4473-9b38-30decf96e767";

const professionalCallup: FederationCallup = {
  member_id: "8f05e518-a07f-4236-a90b-e79d4303703e",
  country_code: "FR",
  country_name: "France",
  slot_key: "nations-cup",
  competition_label: "Nations Cup",
  rider_id: "rider-one",
  rider_name: "Pierre Dupont",
  rider_category: "professional",
  response_status: "pending",
  published_at: "2026-12-10T12:00:00Z",
  closes_at: "2026-12-15T12:00:00Z",
  can_respond: true,
  race_edition_id: professionalRace,
  race_href: null,
  conflicting_race_names: [],
};

const juniorCallup: FederationCallup = {
  ...professionalCallup,
  member_id: "cff78b08-c4d0-41c5-8535-e3ce202faa95",
  rider_category: "junior",
  rider_name: "Jules Martin",
  competition_label: "Mondial juniors",
  race_edition_id: juniorRace,
};

const legacySelection: InternationalChampionshipSelection = {
  candidateId: "db286121-1276-4f2f-8974-f8191126fdcd",
  riderId: "rider-two",
  riderName: "Henri Legrand",
  riderRank: 1,
  uciPoints: 100,
  overallRating: 72,
  currentForm: 90,
  currentMorale: 90,
  responseStatus: "pending",
  isSelected: true,
  wasSelected: true,
  respondedAt: null,
  countryName: "France",
  countryCode: "FR",
  nationRank: 1,
  continentCode: null,
  championshipName: "Mondial sur route",
  championshipSlug: "world-championship",
  competitionType: "world_championship",
  raceEditionId: professionalRace,
  dayNumber: 15,
  departureAt: "2026-12-15T12:00:00Z",
  conflictingRaceNames: ["Circuit du Nord"],
  conflictingWildcardRaceNames: ["GP des Dunes"],
  conflictingCampNames: ["Stage des Alpes"],
  canRespond: true,
};

async function renderPage(
  federationCallups: FederationCallup[],
  selections: InternationalChampionshipSelection[],
  params: Record<string, string> = {},
) {
  mocks.federationCallups.mockResolvedValue({ data: federationCallups, error: null });
  mocks.legacySelections.mockResolvedValue(selections);
  return renderToStaticMarkup(await InternationalSelectionsPage({ searchParams: Promise.resolve(params) }));
}

function bulkForm(html: string) {
  return html.match(/<form\b[^>]*>[\s\S]*?<\/form>/g)
    ?.find((form) => form.includes("Valider toutes les convocations"));
}

describe("Validation groupée des convocations internationales", () => {
  it("uses the server rule for S7 without advertising automatic entry for S6", async () => {
    const active = await renderPage([{ ...professionalCallup, auto_confirm_on_deadline: true }], []);
    expect(active).toContain("Les courses et stages déjà prévus restent prioritaires.");
    expect(active).toContain("1 convocation en attente");
    const previous = await renderPage([professionalCallup], []);
    expect(previous).not.toContain("Les courses et stages déjà prévus restent prioritaires.");
    expect(previous).toContain("1 décision à traiter");
  });
  it("includes actionable professional, junior and legacy convocations even when the junior tab is shown", async () => {
    const closedCallup = { ...juniorCallup, member_id: "closed", can_respond: false };
    const html = await renderPage([professionalCallup, juniorCallup, closedCallup], [legacySelection], { categorie: "junior" });
    const form = bulkForm(html);
    expect(form).toContain('name="audience" value="junior"');
    expect(form).toContain(`name="memberId" value="${professionalCallup.member_id}"`);
    expect(form).toContain(`name="memberId" value="${juniorCallup.member_id}"`);
    expect(form).toContain(`name="candidateId" value="${legacySelection.candidateId}"`);
    expect(form).not.toContain('value="closed"');
    expect(form).toMatch(/Convocations en attente, pros et juniors <span[^>]*>3<\/span>/);
    expect(form).toContain("Circuit du Nord, GP des Dunes, Stage des Alpes");
    expect(form).toContain(`name="acknowledgedConflict:${legacySelection.candidateId}" value="course:Circuit du Nord"`);
    expect(form).toContain(`name="acknowledgedConflict:${legacySelection.candidateId}" value="wildcard:GP des Dunes"`);
    expect(form).toContain(`name="acknowledgedConflict:${legacySelection.candidateId}" value="activité:Stage des Alpes"`);
    expect(html).toContain("Confirmer la participation");
  });

  it("bounds the grouped form to the selected race when the page is filtered", async () => {
    const html = await renderPage([professionalCallup, juniorCallup], [legacySelection], { categorie: "junior", epreuve: juniorRace });
    const form = bulkForm(html);
    expect(form).toContain(`name="epreuve" value="${juniorRace}"`);
    expect(form).toContain(`name="memberId" value="${juniorCallup.member_id}"`);
    expect(form).not.toContain(professionalCallup.member_id);
    expect(form).not.toContain(legacySelection.candidateId);
    expect(form).toMatch(/Convocations en attente pour cette épreuve <span[^>]*>1<\/span>/);
  });

  it("offers the global action when the other category alone is waiting", async () => {
    const html = await renderPage([juniorCallup], []);
    expect(bulkForm(html)).toContain(`name="memberId" value="${juniorCallup.member_id}"`);
    expect(html).toContain("Aucune convocation en attente dans cette catégorie");
  });

  it("keeps withdrawal available while hiding bulk acceptance after all actionable rows have been handled", async () => {
    const html = await renderPage([
      { ...professionalCallup, response_status: "confirmed", can_respond: false, can_withdraw: true },
    ], [], { decision: "confirmees", validees: "2", ignorees: "1" });
    expect(bulkForm(html)).toBeUndefined();
    expect(html).toContain("Confirmer le retrait");
    expect(html).toContain("2 convocations ont été validées.");
    expect(html).toContain("Une convocation n’a pas pu être validée.");
  });
});
