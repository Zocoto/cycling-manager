import { beforeEach, describe, expect, it, vi } from "vitest";

import { startFederationInfrastructureProjectAction } from "./infrastructure-actions";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: async () => ({ rpc }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const idle = { status: "idle", message: "" } as const;
const architectId = "7b70be39-c609-477a-9e3e-f325d323fea2";
const launchParams = {
  p_country_code: "FR",
  p_infrastructure_code: "national_performance_center",
  p_priority: "cost",
};

function launchForm(staffContractId?: string) {
  const form = new FormData();
  form.set("countryCode", "FR");
  form.set("infrastructureCode", "national_performance_center");
  form.set("priority", "cost");
  if (staffContractId !== undefined) form.set("staffContractId", staffContractId);
  return form;
}

describe("optional architect on federation construction launch", () => {
  beforeEach(() => {
    rpc.mockReset();
    rpc.mockResolvedValue({ data: "project-id", error: null });
  });

  it("passes the selected contract to the atomic launch RPC", async () => {
    await expect(startFederationInfrastructureProjectAction(idle, launchForm(architectId)))
      .resolves.toMatchObject({ status: "success" });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("start_national_federation_infrastructure_project", {
      ...launchParams, p_staff_contract_id: architectId,
    });
  });

  it.each([undefined, ""])("keeps the existing launch without an architect (%s)", async (staffContractId) => {
    await expect(startFederationInfrastructureProjectAction(idle, launchForm(staffContractId)))
      .resolves.toMatchObject({ status: "success" });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("start_national_federation_infrastructure_project", launchParams);
  });

  it("rejects an invalid contract instead of falling back to full price", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await expect(startFederationInfrastructureProjectAction(idle, launchForm("invalide")))
        .resolves.toMatchObject({ status: "error" });
      expect(rpc).not.toHaveBeenCalled();
    } finally {
      log.mockRestore();
    }
  });
});
