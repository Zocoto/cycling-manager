import { beforeEach, describe, expect, it, vi } from "vitest";

import { repeatYouthScoutingAction, startYouthScoutingAction } from "./actions";

const mocks = vi.hoisted(() => ({ getUser: vi.fn(), rpc: vi.fn(), revalidate: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ auth: { getUser: mocks.getUser }, rpc: mocks.rpc }),
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
vi.mock("next/navigation", () => ({ redirect: (href: string) => { throw new Error(href); } }));

const empty = { started: [], failed: [], error: null };
const id = (n: number) => `abcdef01-0000-4000-8000-${String(n).padStart(12, "0")}`;
const first = { scoutContractId: id(1), countryId: id(80), durationDays: 3 };
const second = { ...first, scoutContractId: id(2), durationDays: 7 };
const refreshes = [["/jeu/centre-de-formation"], ["/jeu"]];

function request(missions: unknown) {
  const form = new FormData();
  form.set("missions", JSON.stringify(missions));
  return form;
}

describe("renvoi rapide des scouts", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getUser.mockResolvedValue({ data: { user: { id: id(90) } }, error: null });
    mocks.rpc.mockResolvedValue({ data: id(99), error: null });
  });

  it("utilise la même procédure que la carte et ignore le résultat du précédent envoi", async () => {
    const form = new FormData();
    for (const [key, value] of Object.entries(first)) form.set(key, String(value));
    await expect(startYouthScoutingAction(form)).rejects.toThrow("onglet=scouting&succes=");
    const previous = { started: [id(3)], failed: [id(4)], error: "Ancienne erreur" };
    const result = await repeatYouthScoutingAction(previous, request([first]));
    expect(result).toEqual({ started: [id(1)], failed: [], error: null });
    expect(mocks.rpc.mock.calls[1]).toEqual(mocks.rpc.mock.calls[0]);
  });

  it("envoie les scouts l’un après l’autre vers le même pays et rafraîchit une seule fois", async () => {
    let active = 0;
    let peak = 0;
    mocks.rpc.mockImplementation(async () => {
      peak = Math.max(peak, ++active);
      await Promise.resolve();
      active--;
      return { data: id(99), error: null };
    });
    const result = await repeatYouthScoutingAction(empty, request([first, second]));
    expect(result).toEqual({ started: [id(1), id(2)], failed: [], error: null });
    expect(mocks.getUser).toHaveBeenCalledTimes(1);
    expect(peak).toBe(1);
    expect(mocks.rpc.mock.calls).toEqual([first, second].map((mission) => [
      "start_current_team_youth_scouting",
      {
        p_scout_contract_id: mission.scoutContractId,
        p_country_id: mission.countryId,
        p_duration_days: mission.durationDays,
      },
    ]));
    expect(mocks.revalidate.mock.calls).toEqual(refreshes);
  });

  it("valide tout le lot avant le premier envoi", async () => {
    const repeated = request([first]);
    repeated.append("missions", JSON.stringify([second]));
    const broken = new FormData();
    broken.set("missions", "[");
    const oversized = new FormData();
    oversized.set("missions", " ".repeat(4_000) + JSON.stringify([first]));
    const invalid = [
      new FormData(), repeated, broken, oversized, request([]), request(first),
      request(Array.from({ length: 21 }, (_, i) => ({ ...first, scoutContractId: id(i) }))),
      ...[
        null, first, { ...second, scoutContractId: first.scoutContractId.toUpperCase() },
        { ...second, scoutContractId: "incorrect" }, { ...second, countryId: [id(80)] },
        { ...second, teamId: id(50) }, ...[2, 8, 3.5, "3", null].map((durationDays) => ({ ...second, durationDays })),
      ].map((entry) => request([first, entry])),
    ];
    for (const form of invalid) {
      await expect(repeatYouthScoutingAction(empty, form)).resolves.toEqual({
        started: [], failed: [], error: "Les missions sélectionnées sont invalides.",
      });
    }
    expect(mocks.getUser).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });

  it("exige une session active", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: null });
    await expect(repeatYouthScoutingAction(empty, request([first]))).rejects.toThrow("/connexion");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it.each([
    ["23505", "duplicate key value", "Ce scout est déjà en mission."],
    ["P0001", "Ce scout est déjà en mission.", "Ce scout est déjà en mission."],
    ["P0001", "Cette mission se terminerait après la fin de la saison.", "Cette mission dépasserait la fin de la saison."],
    ["P0001", "Ce pays ne peut pas être scouté.", "Ce scout ou ce pays n’est plus disponible."],
    ["P0001", "Ce scout ne fait pas partie du staff actif de votre équipe.", "Ce scout ou ce pays n’est plus disponible."],
  ])("actualise une vue périmée même sans départ pour %s %s", async (code, message, error) => {
    mocks.rpc.mockResolvedValue({ error: { code, message } });
    const result = await repeatYouthScoutingAction(empty, request([first]));
    expect(result).toEqual({ started: [], failed: [id(1)], error });
    expect(mocks.revalidate.mock.calls).toEqual(refreshes);
  });

  it("conserve les réussites et ne divulgue ni les erreurs SQL ni celles du réseau", async () => {
    mocks.rpc
      .mockResolvedValueOnce({ data: id(99), error: null })
      .mockResolvedValueOnce({ error: { code: "XX000", message: "private details" } })
      .mockRejectedValueOnce(new Error("network details"));
    const result = await repeatYouthScoutingAction(empty, request([
      first, second, { ...first, scoutContractId: id(3) }, { ...first, scoutContractId: id(4) },
    ]));
    expect(result).toEqual({
      started: [id(1), id(4)], failed: [id(2), id(3)], error: "Envoi non confirmé. Vérifiez les missions en cours.",
    });
    expect(mocks.revalidate.mock.calls).toEqual(refreshes);
  });
});
