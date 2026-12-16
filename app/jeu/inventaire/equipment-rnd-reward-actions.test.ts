import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ auth: vi.fn(), rpc: vi.fn(), revalidate: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: async () => ({ auth: { getUser: mocks.auth }, rpc: mocks.rpc }) }));
import { loadEquipmentRndRewardTargetsAction, redeemEquipmentRndTimeRewardAction } from "./equipment-rnd-reward-actions";
const projectId = "11111111-1111-4111-8111-111111111111";
const requestId = "22222222-2222-4222-8222-222222222222";
const rewardKey = "rnd-innovation-protocol";
const receipt = { projectId, rewardKey, quantityApplied: 2, daysRemoved: 8, remainingDays: 1, alreadyApplied: false };
function selection(id = requestId) {
  const form = new FormData();
  for (const [key, value] of Object.entries({ rewardKey, projectId, quantity: "2", requestId: id })) form.set(key, value);
  return form;
}

describe("R&D reward server actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({ data: { user: { id: "manager" } }, error: null });
  });
  it("loads only the dedicated target RPC on demand, without R&D settlement or overview", async () => {
    mocks.rpc.mockResolvedValue({ data: { projects: [{ id: projectId, name: "Cadre", engineerName: "Alice", remainingDays: 8, completesGameDayIndex: 120 }] }, error: null });
    expect(await loadEquipmentRndRewardTargetsAction()).toMatchObject({ status: "ready", projects: [{ id: projectId }] });
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("get_current_equipment_rnd_reward_targets");
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });
  it("handles no projects and requires authentication before any query", async () => {
    mocks.rpc.mockResolvedValue({ data: { projects: [] }, error: null });
    expect(await loadEquipmentRndRewardTargetsAction()).toEqual({ status: "ready", projects: [] });
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({ data: { user: null }, error: null });
    expect(await loadEquipmentRndRewardTargetsAction()).toMatchObject({ status: "error" });
    expect(await redeemEquipmentRndTimeRewardAction(selection())).toMatchObject({ status: "error" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("rejects malformed or duplicate selections before authentication", async () => {
    const form = selection(); form.append("quantity", "1");
    expect(await redeemEquipmentRndTimeRewardAction(form)).toMatchObject({ status: "error" });
    expect(mocks.auth).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("keeps the UUID for an uncertain retry, then permits a second use with a new UUID", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "", message: "Failed to fetch" } });
    expect(await redeemEquipmentRndTimeRewardAction(selection())).toMatchObject({ status: "error", uncertain: true });
    mocks.rpc.mockResolvedValueOnce({ data: { ...receipt, alreadyApplied: true }, error: null });
    expect(await redeemEquipmentRndTimeRewardAction(selection())).toMatchObject({ status: "success", message: expect.stringContaining("Aucun objet supplémentaire") });
    const nextId = "33333333-3333-4333-8333-333333333333";
    mocks.rpc.mockResolvedValueOnce({ data: receipt, error: null });
    expect(await redeemEquipmentRndTimeRewardAction(selection(nextId))).toMatchObject({ status: "success", quantityApplied: 2 });
    expect(mocks.rpc.mock.calls.map((call) => call[1])).toEqual([requestId, requestId, nextId].map((id) => ({
      p_reward_key: rewardKey, p_project_id: projectId, p_quantity: 2, p_request_id: id,
    })));
    expect(mocks.revalidate).toHaveBeenCalledWith("/jeu/materiel/laboratoire");
    expect(mocks.revalidate).toHaveBeenCalledWith("/jeu/inventaire");
  });
  it("returns bounded database refusals and never treats an unrelated receipt as success", async () => {
    const message = "Cette recherche se termine déjà dans un jour : aucun accélérateur n’est nécessaire.";
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "P0001", message } });
    expect(await redeemEquipmentRndTimeRewardAction(selection())).toEqual({ status: "error", uncertain: false, message });
    for (const data of [null, { ...receipt, projectId: requestId }, { ...receipt, rewardKey: "rnd-test-notebook" }, { ...receipt, quantityApplied: 1 }]) {
      mocks.rpc.mockResolvedValueOnce({ data, error: null });
      expect(await redeemEquipmentRndTimeRewardAction(selection())).toMatchObject({ status: "error", uncertain: true });
    }
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });
});
