import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  rpc: vi.fn(),
  revalidate: vi.fn(),
  redirect: vi.fn((url: string): never => { throw new Error(`REDIRECT:${url}`); }),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ auth: { getUser: mocks.auth }, rpc: mocks.rpc }),
}));
vi.mock("@/services/empty-roster-recovery", () => ({ recoverCurrentEmptyTeamRoster: vi.fn() }));

import { releaseRosterOverflowAction } from "./actions";

const riders = [
  "c1ff7f9d-19aa-421d-8387-ca78e680a2f3",
  "6ff1109f-347c-46ea-b2e1-148fdb42990a",
];

function selection(riderIds: string[], confirmed = true) {
  const form = new FormData();
  for (const id of riderIds) form.append("riderId", id);
  if (confirmed) form.set("confirmation", "release");
  return form;
}

describe("roster arbitration action", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({ data: { user: { id: "manager" } }, error: null });
  });

  it("requires explicit confirmation and a unique selection before sending the request", async () => {
    for (const form of [selection(riders, false), selection([riders[0], riders[0]])]) {
      await expect(releaseRosterOverflowAction(form)).rejects.toThrow("REDIRECT:/jeu/effectif?erreur=");
    }
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });

  it("sends the confirmed riders together and refreshes the game after release", async () => {
    mocks.rpc.mockResolvedValue({ data: 2, error: null });
    await expect(releaseRosterOverflowAction(selection(riders))).rejects.toThrow("REDIRECT:/jeu/effectif?succes=");
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("release_current_team_roster_overflow", {
      p_rider_ids: riders,
    });
    expect(mocks.revalidate).toHaveBeenCalledExactlyOnceWith("/jeu", "layout");
  });

  it("returns to the arbitration without claiming success when the DB rejects a stale choice", async () => {
    mocks.rpc.mockResolvedValue({
      data: null, error: { message: "L’effectif a changé. Actualisez la page." },
    });
    await expect(releaseRosterOverflowAction(selection(riders))).rejects.toThrow("REDIRECT:/jeu/effectif?erreur=");
    expect(mocks.redirect.mock.calls[0][0]).toMatch(/#arbitrage-effectif$/);
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });
});
