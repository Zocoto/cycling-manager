import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), revalidate: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "manager" } }, error: null }) },
    rpc: mocks.rpc,
  }),
}));
vi.mock("@/services/daily-reward-recruitment", () => ({ redeemCustomStaffRecruitmentReward: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(url); } }));
import { redeemDailyRewardAction } from "./actions";

const inventoryId = "00000000-0000-4000-8000-000000000001";
const target = "00000000-0000-4000-8000-000000000002";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.rpc.mockResolvedValue({ data: { message: "Lot utilisé" }, error: null });
});

describe.each([
  ["construction_time_reduction", "constructionProjectId", "redeem_construction_time_reward", "p_project_id", 6],
  ["staff_level_boost", "staffContractId", "redeem_staff_level_boost_reward", "p_staff_contract_id", 2],
] as const)("%s", (effectKind, field, rpc, targetArg, expected) => {
  function batch() {
    const data = new FormData();
    for (const [name, value] of Object.entries({
      inventoryId, effectKind, [field]: target, expectedRemaining: String(expected), quantity: "3",
      returnPath: "/jeu/inventaire?categorie=other",
    })) data.set(name, value);
    return data;
  }

  it("envoie le lot et l’état initial en un seul appel", async () => {
    await expect(redeemDailyRewardAction(batch())).rejects.toThrow("/jeu/inventaire?categorie=other&succes=");
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith(rpc, {
      p_inventory_id: inventoryId, [targetArg]: target, p_quantity: 3, p_expected_remaining: expected,
    });
    expect(mocks.revalidate).toHaveBeenCalledWith("/jeu/inventaire");
    expect(mocks.revalidate).toHaveBeenCalledWith("/jeu/infrastructures");
    expect(mocks.revalidate).toHaveBeenCalledWith("/jeu/staff");
  });

  it("conserve l’utilisation unitaire depuis un ancien formulaire", async () => {
    const data = batch();
    data.set("quantity", "1");
    data.delete("expectedRemaining");
    data.delete("returnPath");
    await expect(redeemDailyRewardAction(data)).rejects.toThrow("/jeu/objectifs?onglet=quotidiennes&succes=");
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith(rpc, {
      p_inventory_id: inventoryId, [targetArg]: target, p_quantity: 1, p_expected_remaining: null,
    });
  });

  it.each([[field, ""], ["quantity", "0"], ["quantity", "1.5"], ["quantity", "1001"], ["expectedRemaining", ""]])(
    "rejette le champ invalide %s=%s avant tout débit", async (key, value) => {
      const data = batch();
      data.set(key, value);
      await expect(redeemDailyRewardAction(data)).rejects.toThrow("&erreur=");
      expect(mocks.rpc).not.toHaveBeenCalled();
    },
  );

  it("ne relance pas une transaction refusée en mode unitaire", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: "Stock insuffisant" } });
    await expect(redeemDailyRewardAction(batch())).rejects.toThrow("&erreur=Stock+insuffisant");
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });
});
