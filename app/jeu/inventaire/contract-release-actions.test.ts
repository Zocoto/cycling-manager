import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), rpc: vi.fn(), revalidate: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: async () => ({ auth: { getUser: mocks.auth }, rpc: mocks.rpc }) }));
import { loadContractReleaseTargetsAction, redeemContractReleaseAction } from "./contract-release-actions";

const target = "11111111-1111-4111-8111-111111111111";
const request = "22222222-2222-4222-8222-222222222222";
function selection(requestId = request) {
  const form = new FormData();
  for (const [key, value] of Object.entries({ targetType: "rider", targetId: target, requestId, confirmation: "release", quantity: "1" })) form.set(key, value);
  return form;
}

describe("contract release server actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({ data: { user: { id: "manager" } }, error: null });
  });

  it("loads only the dedicated lightweight target RPC", async () => {
    mocks.rpc.mockResolvedValue({ data: { riders: [{ id: target, name: "Erik", eligible: true }], staffMembers: [] }, error: null });
    expect(await loadContractReleaseTargetsAction()).toMatchObject({ status: "ready", targets: { riders: [{ id: target, eligible: true }] } });
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("get_current_contract_release_targets");
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });

  it("rejects unconfirmed or multi-person requests before any RPC", async () => {
    const form = selection(); form.delete("confirmation");
    expect(await redeemContractReleaseAction(form)).toMatchObject({ status: "error" });
    const multiple = selection(); multiple.append("targetId", request);
    expect(await redeemContractReleaseAction(multiple)).toMatchObject({ status: "error" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("requires authentication for target loading and redemption", async () => {
    mocks.auth.mockResolvedValue({ data: { user: null }, error: null });
    expect(await loadContractReleaseTargetsAction()).toMatchObject({ status: "error" });
    expect(await redeemContractReleaseAction(selection())).toMatchObject({ status: "error" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("preserves the request UUID on retry and uses a new UUID for another single use", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "", message: "Failed to fetch" } });
    expect(await redeemContractReleaseAction(selection())).toMatchObject({ status: "error", uncertain: true });
    mocks.rpc.mockResolvedValueOnce({ data: { targetType: "rider", targetId: target, alreadyApplied: true }, error: null });
    expect(await redeemContractReleaseAction(selection())).toMatchObject({ status: "success", message: expect.stringContaining("Aucun objet supplémentaire") });
    const nextRequest = "33333333-3333-4333-8333-333333333333";
    mocks.rpc.mockResolvedValueOnce({ data: { targetType: "rider", targetId: target, message: "Contrat rompu." }, error: null });
    expect(await redeemContractReleaseAction(selection(nextRequest))).toMatchObject({ status: "success" });
    expect(mocks.rpc.mock.calls.map((call) => call[1])).toEqual([request, request, nextRequest].map((id) => ({ p_target_type: "rider", p_target_id: target, p_request_id: id })));
    expect(mocks.revalidate).toHaveBeenCalledWith("/jeu/inventaire");
    expect(mocks.revalidate).toHaveBeenCalledWith("/jeu/staff");
    expect(mocks.revalidate).toHaveBeenCalledWith("/jeu/finances");
    expect(mocks.revalidate).toHaveBeenCalledWith(`/jeu/coureurs/${target}`);
  });

  it("keeps database refusals visible without invalidating pages or claiming success", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "Le licenciement était déjà gratuit." } });
    expect(await redeemContractReleaseAction(selection())).toEqual({ status: "error", uncertain: false, message: "Le licenciement était déjà gratuit." });
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });
  it("keeps an uncertain result retryable if the receipt is missing or belongs to another person", async () => {
    for (const data of [null, { targetType: "staff", targetId: target }]) {
      mocks.rpc.mockResolvedValueOnce({ data, error: null });
      expect(await redeemContractReleaseAction(selection())).toMatchObject({ status: "error", uncertain: true });
    }
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });
});
