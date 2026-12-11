import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  rpc: vi.fn(), user: vi.fn(), revalidate: vi.fn(),
  selections: vi.fn(), respondToSelections: vi.fn(),
}));
vi.mock("next/navigation", () => ({ redirect: (href: string) => { throw new Error(`REDIRECT:${href}`); } }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: async () => ({ rpc: mocks.rpc, auth: { getUser: mocks.user } }) }));
vi.mock("@/services/international-championship-selections", () => ({
  getCurrentDirectorInternationalSelections: mocks.selections,
  respondToInternationalChampionshipSelections: mocks.respondToSelections,
}));
import { acceptAllInternationalCallupsAction, answerFederationCallupAction, withdrawFederationCallupAction } from "./actions";
const memberId = "71adc9a8-5df8-48c5-a6d4-7f2cc634f379";
function payload(decision: string | null, audience = "professional") {
  const form = new FormData();
  form.set("memberId", memberId); form.set("audience", audience);
  if (decision !== null) form.set("decision", decision);
  return form;
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.rpc.mockResolvedValue({ data: "confirmed", error: null });
  mocks.user.mockResolvedValue({ data: { user: { id: "owner" } } });
  mocks.selections.mockResolvedValue([]);
  mocks.respondToSelections.mockResolvedValue(1);
});

describe("validation de toutes les convocations", () => {
  const secondId = "1afa9a7f-d87b-42da-875c-c9f30453d8aa";
  const thirdId = "2e551967-9d6d-40e9-a438-215661fb3b4e";
  const otherDirectorId = "5d483679-61a4-4bd0-922d-a8d17d2a50ce";
  const raceId = "81654074-4107-4fc2-ab08-147d34babe16";
  const otherRaceId = "91a3a99f-3f53-42c8-8fe1-41c5b4237816";
  const candidateId = "85fe0dc5-c786-4ceb-a78a-ba6bd6d41802";
  const federationRead = "get_current_director_federation_callups";
  const federationWrite = "respond_to_national_federation_preselection";

  function bulkPayload(ids: string[], { audience = "professional", epreuve }: { audience?: string; epreuve?: string } = {}) {
    const form = new FormData();
    form.set("audience", audience);
    if (epreuve) form.set("epreuve", epreuve);
    for (const id of ids) form.append("memberId", id);
    return form;
  }

  function federationCallup(id: string, category = "professional", edition = raceId) {
    return {
      member_id: id, race_edition_id: edition, rider_category: category,
      response_status: "pending", can_respond: true,
    };
  }

  function stubFederationCallups(
    rows: ReturnType<typeof federationCallup>[],
    reply: (id: string) => Promise<{ data: string | null; error: { message: string } | null }> = async () => ({ data: "confirmed", error: null }),
  ) {
    const read = Object.assign(Promise.resolve({ data: rows, error: null }), {
      select: vi.fn(), eq: vi.fn(), returns: vi.fn(),
    });
    read.select.mockReturnValue(read);
    read.eq.mockReturnValue(read);
    read.returns.mockReturnValue(read);
    mocks.rpc.mockImplementation((name, input) => {
      if (name === federationRead) return read;
      if (name === federationWrite) return reply(input.p_member_id);
      throw new Error(`Unexpected RPC: ${name}`);
    });
    return read;
  }

  async function getRedirect(form: FormData) {
    try {
      await acceptAllInternationalCallupsAction(form);
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("REDIRECT:")) {
        return new URL(error.message.slice("REDIRECT:".length), "https://cyclostratege.fr");
      }
      throw error;
    }
    throw new Error("Expected a redirect after accepting call-ups");
  }

  function acceptedIds() {
    return mocks.rpc.mock.calls.filter(([name]) => name === federationWrite).map(([, args]) => args.p_member_id);
  }

  it("confirme les convocations pros et juniors en une seule demande et garde l’onglet du DS", async () => {
    const read = stubFederationCallups([federationCallup(memberId), federationCallup(secondId, "junior")]);

    const target = await getRedirect(bulkPayload([memberId, secondId], { audience: "junior" }));

    expect(target.pathname).toBe("/jeu/selections-internationales");
    expect(Object.fromEntries(target.searchParams)).toEqual({ categorie: "junior", decision: "confirmees", validees: "2" });
    expect(read.eq).toHaveBeenCalledWith("response_status", "pending");
    expect(read.eq).toHaveBeenCalledWith("can_respond", true);
    expect(mocks.rpc).toHaveBeenCalledWith(federationWrite, { p_member_id: memberId, p_accept: true });
    expect(mocks.rpc).toHaveBeenCalledWith(federationWrite, { p_member_id: secondId, p_accept: true });
    expect(mocks.selections).not.toHaveBeenCalled();
    expect(mocks.revalidate).toHaveBeenCalledWith("/jeu/nations-cup");
    expect(mocks.revalidate).toHaveBeenCalledWith("/jeu/centre-de-formation");
  });

  it("ignore les demandes clôturées, étrangères, hors épreuve ou absentes du formulaire", async () => {
    const visibleId = "f478851d-29f1-46c7-b0d7-268b8fd3273a";
    stubFederationCallups([
      federationCallup(memberId), federationCallup(secondId, "professional", otherRaceId),
      { ...federationCallup(thirdId), can_respond: false }, federationCallup(visibleId),
    ]);

    const target = await getRedirect(bulkPayload([memberId, secondId, thirdId, otherDirectorId], { epreuve: raceId }));

    expect(acceptedIds()).toEqual([memberId]);
    expect(Object.fromEntries(target.searchParams)).toEqual({ epreuve: raceId, decision: "confirmees", validees: "1", ignorees: "3" });
  });

  it("poursuit après une inéligibilité et une erreur et compte uniquement la participation confirmée", async () => {
    stubFederationCallups([federationCallup(memberId), federationCallup(secondId), federationCallup(thirdId)], async (id) => {
      if (id === memberId) return { data: "ineligible", error: null };
      if (id === secondId) return { data: null, error: { message: "La réponse est clôturée." } };
      return { data: "confirmed", error: null };
    });

    const target = await getRedirect(bulkPayload([memberId, secondId, thirdId]));

    expect(acceptedIds()).toHaveLength(3);
    expect(target.searchParams.get("validees")).toBe("1");
    expect(target.searchParams.get("ignorees")).toBe("2");
    expect(mocks.revalidate).toHaveBeenCalledWith("/jeu/selections-internationales");
  });

  it("attend chaque confirmation fédérale avant de lancer la suivante", async () => {
    let releaseFirstCallup!: () => void;
    const firstCallup = new Promise<void>(resolve => { releaseFirstCallup = resolve; });
    stubFederationCallups([federationCallup(memberId), federationCallup(secondId)], async id => {
      if (id === memberId) await firstCallup;
      return { data: "confirmed", error: null };
    });

    const redirect = getRedirect(bulkPayload([memberId, secondId]));
    try {
      await vi.waitFor(() => expect(acceptedIds()).toContain(memberId));
      expect(acceptedIds()).toEqual([memberId]);
    } finally {
      releaseFirstCallup();
      await redirect;
    }
    expect(acceptedIds()).toEqual([memberId, secondId]);
  });

  it("ne rejoue aucune décision devenue indisponible après le premier enregistrement", async () => {
    stubFederationCallups([]);

    const target = await getRedirect(bulkPayload([memberId]));

    expect(acceptedIds()).toEqual([]);
    expect(target.searchParams.get("validees")).toBe("0");
    expect(target.searchParams.get("ignorees")).toBe("1");
  });

  it("conserve l’accord explicite sur les conflits dans le mécanisme historique de réponse groupée", async () => {
    const conflicts = ["course:Tour des Dunes", "wildcard:Coupe du Littoral", "activité:Stage montagne"];
    mocks.selections.mockResolvedValue([{
      candidateId, raceEditionId: raceId, canRespond: true, responseStatus: "pending",
      conflictingRaceNames: ["Tour des Dunes"], conflictingWildcardRaceNames: ["Coupe du Littoral"], conflictingCampNames: ["Stage montagne"],
    }]);
    const form = bulkPayload([], { epreuve: raceId });
    form.append("candidateId", candidateId);
    for (const conflict of conflicts) form.append(`acknowledgedConflict:${candidateId}`, conflict);

    const target = await getRedirect(form);

    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.selections).toHaveBeenCalledExactlyOnceWith({ authUserId: "owner", processDue: false });
    expect(mocks.respondToSelections).toHaveBeenCalledExactlyOnceWith({
      supabase: expect.any(Object), decisions: [{ candidateId, accept: true, acknowledgedConflicts: conflicts }],
    });
    expect(target.searchParams.get("validees")).toBe("1");
  });

  it("exige une session avant de charger ou accepter les convocations", async () => {
    mocks.user.mockResolvedValue({ data: { user: null } });

    const target = await getRedirect(bulkPayload([memberId]));

    expect(target.pathname).toBe("/connexion");
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.selections).not.toHaveBeenCalled();
    expect(mocks.respondToSelections).not.toHaveBeenCalled();
  });
});
describe("réponse aux convocations fédérales", () => {
  it("reproduit le rejet signalé quand le formulaire ne contient pas la décision du bouton", async () => {
    await expect(answerFederationCallupAction(payload(null))).rejects.toThrow("Décision%20invalide");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it.each(["professional", "junior"])("transmet les champs du formulaire %s sans dépendre du bouton cliqué", async audience => {
    for (const decision of ["confirm", "decline"]) {
      await expect(answerFederationCallupAction(payload(decision, audience))).rejects.toThrow(`REDIRECT:/jeu/selections-internationales${audience === "junior" ? "?categorie=junior" : ""}`);
      expect(mocks.rpc).toHaveBeenLastCalledWith("respond_to_national_federation_preselection", { p_member_id: memberId, p_accept: decision === "confirm" });
      expect(mocks.revalidate).toHaveBeenCalledWith("/jeu/effectif");
      expect(mocks.revalidate).toHaveBeenCalledWith("/jeu/centre-de-soin");
      expect(mocks.revalidate).toHaveBeenCalledWith("/jeu/coureurs/[identifiant]", "page");
      expect(mocks.revalidate).toHaveBeenCalledWith("/jeu/centre-de-formation");
    }
  });
  it("affiche un motif explicite après une invalidation enregistrée par le serveur", async () => {
    mocks.rpc.mockResolvedValue({ data: "ineligible", error: null });
    await expect(answerFederationCallupAction(payload("confirm"))).rejects.toThrow(encodeURIComponent("Cette convocation n’est plus valable : le coureur n’est plus éligible."));
    expect(mocks.revalidate).toHaveBeenCalledWith("/jeu/selections-internationales");
  });
  it("ne masque pas une erreur SQL et ne fait aucun traitement global", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "Cette demande a déjà été traitée." } });
    await expect(answerFederationCallupAction(payload("confirm"))).rejects.toThrow(encodeURIComponent("Cette demande a déjà été traitée."));
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });
  it("bloque une session absente", async () => {
    mocks.user.mockResolvedValue({ data: { user: null } });
    await expect(answerFederationCallupAction(payload("confirm"))).rejects.toThrow("REDIRECT:/connexion");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe("retrait d’une convocation acceptée", () => {
  const raceId = "81654074-4107-4fc2-ab08-147d34babe16";

  it("utilise l’action dédiée et garde la catégorie junior et l’épreuve après validation", async () => {
    mocks.rpc.mockResolvedValue({ data: "withdrawn", error: null });
    const form = payload(null, "junior");
    form.set("epreuve", raceId);
    await expect(withdrawFederationCallupAction(form)).rejects.toThrow(
      `REDIRECT:/jeu/selections-internationales?categorie=junior&epreuve=${raceId}&decision=retiree`,
    );
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith(
      "withdraw_confirmed_national_federation_callup", { p_member_id: memberId },
    );
    expect(mocks.revalidate).toHaveBeenCalledWith("/jeu/nations-cup");
    expect(mocks.revalidate).toHaveBeenCalledWith("/jeu/centre-de-formation/development/[academyRiderId]", "page");
    expect(mocks.revalidate).toHaveBeenCalledWith("/jeu/coureurs/[identifiant]", "page");
  });

  it("conserve l’épreuve si le serveur refuse le retrait, par exemple après l’échéance", async () => {
    const message = "L’heure limite de retrait est dépassée.";
    mocks.rpc.mockResolvedValue({ data: null, error: { message } });
    const form = payload(null);
    form.set("epreuve", raceId);
    await expect(withdrawFederationCallupAction(form)).rejects.toThrow(
      `REDIRECT:/jeu/selections-internationales?epreuve=${raceId}&erreur=${encodeURIComponent(message)}`,
    );
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });

  it("filtre les identifiants invalides avant tout appel et exige une session", async () => {
    const invalid = payload(null);
    invalid.set("memberId", "invalide");
    await expect(withdrawFederationCallupAction(invalid)).rejects.toThrow("Retrait%20invalide");
    mocks.user.mockResolvedValue({ data: { user: null } });
    await expect(withdrawFederationCallupAction(payload(null))).rejects.toThrow("REDIRECT:/connexion");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
