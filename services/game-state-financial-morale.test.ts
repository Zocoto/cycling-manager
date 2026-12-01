import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), upsert: vi.fn(), update: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({
  rpc: mocks.rpc, from: () => ({ upsert: mocks.upsert, update: mocks.update }),
}) }));
vi.mock("@/services/youth-development", () => ({ settleDueYouthAutomaticTrainingSessions: vi.fn() }));
import { runGameMaintenanceTask } from "./game-state-settlement";

describe("financial morale maintenance", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.upsert.mockResolvedValue({ error: null });
    mocks.update.mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) });
    mocks.rpc.mockResolvedValue({ data: { assessed: false }, error: null });
  });

  it("runs after health and recovery on the existing maintenance cadence", async () => {
    await runGameMaintenanceTask("health");
    expect(mocks.rpc.mock.calls.map(([name]) => name)).toEqual([
      "run_game_maintenance_task", "settle_due_roster_rotation_recovery", "settle_due_team_financial_morale",
    ]);
    expect(mocks.update.mock.calls.at(-1)?.[0]).toMatchObject({ status: "succeeded" });
  });

  it("records a failure for retry without replaying completed health work", async () => {
    mocks.rpc.mockImplementation(async (name) => ({ data: null, error: name === "settle_due_team_financial_morale" ? { message: "Timed out" } : null }));
    await expect(runGameMaintenanceTask("health")).rejects.toThrow("Timed out");
    expect(mocks.update.mock.calls.at(-1)?.[0]).toMatchObject({ status: "failed" });
    expect(mocks.rpc.mock.calls.filter(([name]) => name === "run_game_maintenance_task")).toHaveLength(1);
  });
});
