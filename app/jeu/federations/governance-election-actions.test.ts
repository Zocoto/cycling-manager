import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(), rpc: vi.fn(), revalidate: vi.fn(), refresh: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate, refresh: mocks.refresh }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ auth: { getUser: mocks.auth }, rpc: mocks.rpc }),
}));

import {
  declineFederationCandidacyAction, submitFederationCandidacyAction, voteFederationPresidentAction,
} from "./governance-actions";

const previous = { status: "idle" as const, message: "" };
const electionId = "3b22613f-5f38-47c3-b72c-396b2114abe5";
const candidateId = "8861d622-058c-4834-8c56-b5dbb5514631";
function form(...choices: string[]) {
  const data = new FormData();
  data.set("countryCode", "fr");
  data.set("electionId", electionId);
  for (const choice of choices) data.append("candidateId", choice);
  return data;
}

function expectElectionRefresh() {
  expect(mocks.revalidate).toHaveBeenCalledWith("/jeu/federations/fr");
  expect(mocks.revalidate).toHaveBeenCalledWith("/jeu");
  expect(mocks.refresh).toHaveBeenCalledOnce();
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.mockResolvedValue({ data: { user: { id: "viewer" } }, error: null });
  mocks.rpc.mockResolvedValue({ error: null });
});

describe("Actions du scrutin fédéral", () => {
  it("transmet le refus pour ce seul scrutin sans profession de foi", async () => {
    const state = await declineFederationCandidacyAction(previous, form());
    expect(state.status).toBe("success");
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("decline_national_federation_candidacy", {
      p_election_id: electionId,
    });
    expectElectionRefresh();
  });

  it("actualise aussi le bureau après un dépôt", async () => {
    const data = form();
    data.set("manifesto", "Je propose de soutenir la formation des jeunes coureurs de notre pays.");
    expect((await submitFederationCandidacyAction(previous, data)).status).toBe("success");
    expectElectionRefresh();
  });

  it.each(["blank", candidateId])("transmet un seul bulletin explicite pour %s", async (choice) => {
    const state = await voteFederationPresidentAction(previous, form(choice));
    expect(state.status).toBe("success");
    expect(state.message.includes("vote blanc")).toBe(choice === "blank");
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("cast_national_federation_ballot", {
      p_election_id: electionId, p_blank: choice === "blank", p_candidate_id: choice === "blank" ? null : choice,
    });
    expectElectionRefresh();
  });

  it("ne convertit jamais une valeur manquante, invalide ou ambiguë en vote blanc", async () => {
    for (const data of [form(), form(""), form("invalid"), form(candidateId, "blank")]) {
      expect((await voteFederationPresidentAction(previous, data)).status).toBe("error");
    }
    expect(mocks.auth).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  for (const action of [declineFederationCandidacyAction, voteFederationPresidentAction]) {
    it(`rejette un scrutin invalide et une session expirée dans ${action.name}`, async () => {
      const data = form("blank");
      data.delete("electionId");
      expect((await action(previous, data)).status).toBe("error");
      expect(mocks.auth).not.toHaveBeenCalled();
      mocks.auth.mockResolvedValue({ data: { user: null }, error: null });
      expect((await action(previous, form("blank"))).status).toBe("error");
      expect(mocks.rpc).not.toHaveBeenCalled();
    });
    it(`n’annonce pas de réussite si le serveur refuse ${action.name}`, async () => {
      mocks.rpc.mockResolvedValue({ error: { code: "P0001", message: "Scrutin clos." } });
      expect(await action(previous, form("blank"))).toEqual({ status: "error", message: "Scrutin clos." });
      expect(mocks.revalidate).not.toHaveBeenCalled();
      expect(mocks.refresh).not.toHaveBeenCalled();
    });
  }
});
