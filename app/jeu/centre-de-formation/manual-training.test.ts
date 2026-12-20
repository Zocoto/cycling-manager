import { beforeEach, describe, expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";
import { startYouthManualTrainingAction } from "./actions";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "manager" } }, error: null }) },
    rpc,
  }),
}));

const academyRiderId = "00000000-0000-4000-8000-000000000001";

describe("démarrage de l’entraînement manuel", () => {
  beforeEach(() => vi.clearAllMocks());

  it("réactualise une seule fois une école où le créneau a déjà été validé ailleurs", async () => {
    rpc.mockResolvedValueOnce({
      error: { code: "P0001", message: "Ce créneau d’entraînement a déjà été réalisé." },
    });
    expect(await startYouthManualTrainingAction({ academyRiderId })).toMatchObject({
      ok: false, alreadyCompleted: true,
    });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("start_current_youth_training_attempt", { p_academy_rider_id: academyRiderId });
    expect(revalidatePath).toHaveBeenCalledExactlyOnceWith("/jeu/centre-de-formation");
  });

  it("ne marque pas la séance comme réalisée pour une autre erreur", async () => {
    rpc.mockResolvedValueOnce({ error: { code: "P0001", message: "Ce jeune est programmé en entraînement automatique." } });
    expect(await startYouthManualTrainingAction({ academyRiderId })).toMatchObject({
      ok: false, alreadyCompleted: false,
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
