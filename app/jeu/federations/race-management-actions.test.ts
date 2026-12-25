import { beforeEach, describe, expect, it, vi } from "vitest";
import { manageFederationCourseAction } from "./governance-actions";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), rpc: vi.fn(), refresh: vi.fn(), revalidate: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate, refresh: mocks.refresh }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ auth: { getUser: mocks.auth }, rpc: mocks.rpc }),
}));

const id = "3a74d61c-4546-492b-a9b4-a74f9e676b51";
async function act(params: Record<string, string>) {
  const input = new FormData();
  input.set("countryCode", "ma");
  for (const [k, v] of Object.entries(params)) input.set(k, v);
  return manageFederationCourseAction({ status: "idle", message: "" }, input);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.mockResolvedValue({ data: { user: { id: "manager" } }, error: null });
  mocks.rpc.mockResolvedValue({ data: id, error: null });
});

describe("race portfolio actions", () => {
  it("only sends the desired action, leaving season, category and price to the server", async () => {
    const result = await act({ intent: "propose", raceId: id, action: "promote", amount: "0", category: "elite", year: "6" });
    expect(result.status).toBe("success");
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("propose_national_federation_race_change", {
      p_country_code: "MA", p_race_id: id, p_action: "promote",
    });
    expect(mocks.revalidate).toHaveBeenCalledWith("/jeu/federations/ma");
    expect(mocks.refresh).toHaveBeenCalledOnce();
  });
  it("rejects unknown decisions and expired sessions", async () => {
    expect((await act({ intent: "propose", action: "delete", raceId: id })).status).toBe("error");
    expect((await act({ intent: "vote", choice: "approve", changeId: "" })).status).toBe("error");
    expect(mocks.auth).not.toHaveBeenCalled();
    mocks.auth.mockResolvedValueOnce({ data: { user: null }, error: null });
    expect((await act({ intent: "propose", action: "retire", raceId: id })).status).toBe("error");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("uses the current voter and does not announce a vote if the poll closed meanwhile", async () => {
    mocks.rpc.mockResolvedValueOnce({ error: { code: "P0001", message: "Vote clos" } });
    expect(await act({ intent: "vote", changeId: id, teamId: "other", choice: "reject" })).toEqual({
      status: "error", message: "Vote clos",
    });
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("vote_national_federation_race_change", {
      p_country_code: "MA", p_change_id: id, p_choice: "reject",
    });
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});
