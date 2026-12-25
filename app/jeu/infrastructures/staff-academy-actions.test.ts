import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), revalidate: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => { throw new Error(decodeURIComponent(url)); },
}));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "manager" } }, error: null }) },
    rpc: mocks.rpc,
  }),
}));

import { startStaffAcademyTrainingAction } from "./actions";

const trainee = "00000000-0000-4000-8000-000000000001";
const educator = "00000000-0000-4000-8000-000000000002";
function enrollment(fee?: string) {
  const form = new FormData();
  form.set("staffContractId", trainee);
  form.set("trainerContractId", educator);
  form.set("improvementType", "level");
  if (fee !== undefined) form.set("expectedCost", fee);
  return startStaffAcademyTrainingAction(form);
}

describe("staff training enrollment", () => {
  beforeEach(() => vi.resetAllMocks());

  it.each([undefined, "", "0", "9999", "-10000", "NaN"])("requires an explicit quote (%s)", async fee => {
    await expect(enrollment(fee)).rejects.toThrow("Le tarif du stage a changé");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("sends the displayed price and refreshes staff, cash and assistant when paid", async () => {
    mocks.rpc.mockResolvedValue({ data: "course", error: null });
    await expect(enrollment("75000")).rejects.toThrow("Le stage est payé et lancé");
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("start_current_team_staff_academy_training", {
      p_staff_contract_id: trainee,
      p_educator_contract_id: educator,
      p_improvement_type: "level",
      p_expected_cost: 75_000,
    });
    for (const path of ["/jeu/staff", "/jeu/finances", "/jeu"]) {
      expect(mocks.revalidate).toHaveBeenCalledWith(path);
    }
  });

  it("reports a refused charge without falling back to an old launcher", async () => {
    mocks.rpc.mockResolvedValue({ error: { message: "Trésorerie insuffisante." } });
    await expect(enrollment("40000")).rejects.toThrow("erreur=Trésorerie insuffisante.");
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });
});
