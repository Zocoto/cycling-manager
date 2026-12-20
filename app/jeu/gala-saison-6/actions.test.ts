import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), rpc: vi.fn(), abort: vi.fn(), path: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: async () => ({ rpc: mocks.rpc }) }));
vi.mock("@/lib/supabase/authenticated-user", () => ({ getAuthenticatedUser: mocks.auth }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.path }));

import { saveSeasonSixGalaRegistrationAction, withdrawSeasonSixGalaRegistrationAction } from "./actions";
import { initialGalaS6RegistrationState } from "@/lib/game/season-six-gala-registration";

const ids = Array.from({ length: 8 }, (_, index) => `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`);
const selections = { "pt-strade": ids.slice(0, 7), "pt-sanremo": [], "pt-angliru": [] };
function form(value: unknown = selections, previousProgram = "") {
  const data = new FormData();
  data.set("program", "pro-tour");
  data.set("selections", JSON.stringify(value));
  data.set("previousProgram", previousProgram);
  return data;
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.mockResolvedValue({ data: { user: { id: "58140add-54c6-40af-9528-f823d0051d0f" } }, error: null });
  mocks.rpc.mockReturnValue({ abortSignal: mocks.abort });
  mocks.abort.mockResolvedValue({ data: "registration-id", error: null });
});
afterEach(() => vi.restoreAllMocks());

describe("season six gala official registration actions", () => {
  it.each([saveSeasonSixGalaRegistrationAction, withdrawSeasonSixGalaRegistrationAction])("requires a valid session for each mutation", async (action) => {
    mocks.auth.mockResolvedValue({ data: { user: null }, error: null });
    expect((await action(initialGalaS6RegistrationState, form())).status).toBe("error");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it.each([saveSeasonSixGalaRegistrationAction, withdrawSeasonSixGalaRegistrationAction])("allows authenticated DS mutations through the ownership-checking RPC", async (action) => {
    mocks.auth.mockResolvedValue({ data: { user: { id: ids[0] } }, error: null });
    expect((await action(initialGalaS6RegistrationState, form())).status).toBe("success");
    expect(mocks.rpc).toHaveBeenCalledOnce();
  });

  it("saves selected courses atomically in one RPC and only refreshes the gala page", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    expect((await saveSeasonSixGalaRegistrationAction(initialGalaS6RegistrationState, form())).status).toBe("success");
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("save_current_season_six_gala_registration", {
      p_program: "pro-tour", p_selections: selections, p_previous_program: null,
    });
    expect(timeout).toHaveBeenCalledExactlyOnceWith(8000);
    expect(mocks.path).toHaveBeenCalledExactlyOnceWith("/jeu/gala-saison-6");
  });

  it("forwards the previous program on edits", async () => {
    await saveSeasonSixGalaRegistrationAction(initialGalaS6RegistrationState, form(selections, "pro-tour"));
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("save_current_season_six_gala_registration", {
      p_program: "pro-tour", p_selections: selections, p_previous_program: "pro-tour",
    });
  });

  it("requires a withdrawal before the category can change", async () => {
    const state = await saveSeasonSixGalaRegistrationAction(initialGalaS6RegistrationState, form(selections, "continental"));
    expect(state.status).toBe("error");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it.each([
    { ...selections, "pt-strade": ids.slice(0, 6) },
    { "pt-zoncolan": ids, "pt-liege": [], "pt-hamburg": [] },
    { ...selections, "pt-strade": Array(7).fill(ids[0]) },
    { "pt-strade": ids.slice(0, 7), "pt-sanremo": [], "ct-e3": [] },
    { "pt-strade": [], "pt-sanremo": [], "pt-angliru": [] },
    { ...selections, teamId: ids[0] },
  ])("rejects invalid or mixed compositions before calling SQL", async (value) => {
    expect((await saveSeasonSixGalaRegistrationAction(initialGalaS6RegistrationState, form(value))).status).toBe("error");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("rejects malformed and oversized JSON", async () => {
    for (const value of ["{", " ".repeat(16385)]) {
      const data = form();
      data.set("selections", value);
      expect((await saveSeasonSixGalaRegistrationAction(initialGalaS6RegistrationState, data)).status).toBe("error");
    }
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("withdraws through the ownership-checked RPC", async () => {
    expect((await withdrawSeasonSixGalaRegistrationAction(initialGalaS6RegistrationState, new FormData())).status).toBe("success");
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("withdraw_current_season_six_gala_registration");
    expect(mocks.path).toHaveBeenCalledExactlyOnceWith("/jeu/gala-saison-6");
  });

  it("reports a lost last place without confirming the save and refreshes the capacity counters", async () => {
    mocks.abort.mockResolvedValue({ data: null, error: { code: "P0001", message: "Cette catégorie du gala est complète (22 équipes maximum)." } });
    const state = await saveSeasonSixGalaRegistrationAction(initialGalaS6RegistrationState, form());
    expect(state).toEqual({
      status: "error",
      message: "Cette catégorie est complète (22 équipes). Votre inscription n’a pas été enregistrée. Les places disponibles ont été actualisées.",
    });
    expect(mocks.rpc).toHaveBeenCalledOnce();
    expect(mocks.path).toHaveBeenCalledExactlyOnceWith("/jeu/gala-saison-6");
  });

  it.each([
    [{ message: "Les inscriptions du gala sont closes." }, "Les inscriptions du gala sont closes."],
    [{ message: "Retirez d’abord votre inscription actuelle pour changer de programme." }, "Retirez d’abord votre inscription actuelle pour changer de programme."],
    [{ message: "Votre catégorie a changé. Rechargez la page avant de continuer." }, "Votre programme a changé."],
    [{ code: "40001", message: "serialization failure" }, "Une inscription est déjà en cours."],
    [{ message: "Coureur hors effectif de saison 6 ou inéligible" }, "Vérifiez votre effectif de saison 6"],
    [{ message: "Un coureur est déjà inscrit par une autre équipe pour ce gala. Contactez l’organisation." }, "Un coureur est déjà inscrit par une autre équipe pour ce gala. Contactez l’organisation."],
    [{ message: "relation private.fixture does not exist" }, "Confirmation indisponible."],
  ])("reports controlled error messages and keeps a failed save unconfirmed", async (error, expected) => {
    mocks.abort.mockResolvedValue({ data: null, error });
    const state = await saveSeasonSixGalaRegistrationAction(initialGalaS6RegistrationState, form());
    expect(state.status).toBe("error");
    expect(state.message).toContain(expected);
    expect(mocks.path).toHaveBeenCalledTimes(/closes|catégorie a changé/.test(error.message) ? 1 : 0);
  });

  it("requires a reload after a timeout instead of retrying an uncertain mutation", async () => {
    mocks.abort.mockRejectedValue(new Error("AbortError"));
    const state = await saveSeasonSixGalaRegistrationAction(initialGalaS6RegistrationState, form());
    expect(state).toMatchObject({ status: "error", message: expect.stringContaining("Rechargez la page") });
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    expect(mocks.path).not.toHaveBeenCalled();
  });
});
