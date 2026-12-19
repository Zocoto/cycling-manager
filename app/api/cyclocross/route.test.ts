import { beforeEach, describe, expect, it, vi } from "vitest";

const { auth, rpc } = vi.hoisted(() => ({ auth: vi.fn(), rpc: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: async () => ({}) }));
vi.mock("@/lib/supabase/authenticated-user", () => ({ getAuthenticatedUser: auth }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({ rpc }) }));

import { GET, POST } from "./route";

const pilot = "58140add-54c6-40af-9528-f823d0051d0f";
const raceId = "10000000-0000-4000-8000-000000000001-hills";
const body = { kind: "register", raceId, riderIds: [] };
const request = (origin = "https://cyclostratege.fr", intent: object = body) => new Request("https://cyclostratege.fr/api/cyclocross", {
  method: "POST", headers: { origin, "content-type": "application/json" },
  body: JSON.stringify({ ...intent, teamId: "another team", account: "someone else" }),
});
beforeEach(() => {
  vi.clearAllMocks();
  auth.mockResolvedValue({ data: { user: { id: pilot } }, error: null });
  rpc.mockResolvedValue({ data: { now: 1, teamId: "team", roster: [], races: [] }, error: null });
});

describe("CX route isolation", () => {
  it.each([null, { id: "sixth", displayName: "Gouille", role: "admin" }])("hides reads and changes from non-members", async user => {
    auth.mockResolvedValue({ data: { user }, error: null });
    expect((await GET()).status).toBe(404);
    expect((await POST(request())).status).toBe(404);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("uses the current session on a same-origin request, and never caches the response", async () => {
    expect((await POST(request("https://unrelated.invalid"))).status).toBe(403);
    expect(rpc).not.toHaveBeenCalled();
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(rpc).toHaveBeenCalledWith("cx_pilot_session", { p_account: pilot, p_request: body });
    expect((await GET()).headers.get("cache-control")).toContain("private");
  });

  it("reports closed ticks and loss of permission without leaking DB details", async () => {
    rpc.mockResolvedValueOnce({ error: { message: "CX_LATE" } });
    expect((await POST(request())).status).toBe(409);
    rpc.mockResolvedValueOnce({ error: { message: "CX_FORBIDDEN" } });
    expect((await GET()).status).toBe(404);
  });

  it.each(["follow", "protect"])("requires an explicit target before logging a manual %s command", async action => {
    const rider = "10000000-0000-4000-8000-000000000002";
    const command = { action, effort: 85 };
    const intent = { kind: "orders", raceId, tick: 3 };
    const missing = { ...intent, orders: { [rider]: command } };
    expect((await POST(request(undefined, missing))).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
    const targetId = action === "follow" ? "bot-demo-4" : "10000000-0000-4000-8000-000000000003";
    const valid = { ...intent, orders: { [rider]: { ...command, targetId } } };
    expect((await POST(request(undefined, valid))).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("cx_pilot_session", { p_account: pilot, p_request: valid });
  });
});
