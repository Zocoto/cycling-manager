import { beforeEach, describe, expect, it, vi } from "vitest";

const { auth, rpc, kits } = vi.hoisted(() => ({ auth: vi.fn(), rpc: vi.fn(), kits: vi.fn() }));
vi.mock("@/services/cyclocross-kits", () => ({ loadCxKits: kits }));
const skins = vi.hoisted(() => vi.fn());
vi.mock("@/services/cyclocross-skin", () => ({ loadCxSkin: skins }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: async () => ({}) }));
vi.mock("@/lib/supabase/authenticated-user", () => ({ getAuthenticatedUser: auth }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({ rpc }) }));

import { GET, POST } from "./route";
import { practiceField } from "@/lib/game/cyclocross-practice";
import { projectCxSession } from "@/services/cyclocross";

const pilot = "58140add-54c6-40af-9528-f823d0051d0f";
const raceId = "10000000-0000-4000-8000-000000000001-hills";
const body = { kind: "register", raceId, riderIds: [] };
const poll = () => GET(new Request("https://cyclostratege.fr/api/cyclocross"));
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
  it("acknowledges orders without returning a full race or replaying the simulation", async () => {
    const orders = { kind: "orders", raceId, tick: 2, orders: {} };
    const send = request(undefined, orders);
    send.headers.set("X-CX-Compact", "1");
    rpc.mockResolvedValueOnce({ data: { accepted: true, now: 42, teamId: "team", log: ["private"] } });
    expect(await (await POST(send)).json()).toEqual({ accepted: true, teamId: "team", now: 42 });
    expect(rpc).toHaveBeenCalledWith("cx_pilot_session", {
      p_account: pilot, p_request: { ...orders, compact: true },
    });
    expect(kits).not.toHaveBeenCalled();
    expect(skins).not.toHaveBeenCalled();
  });

  it("resumes only closed ticks, projects them for each viewer and falls back on a missing frame", async () => {
    const riders = practiceField().slice(0, 8).map(r => ({ ...r, downhill: r.downhill ?? 70, cobbles: 77, prologue: 72 }));
    const entries = [riders.slice(0, 4), riders.slice(4)];
    const race = { id: raceId, start: 0, name: "Test", course: "hills", entries } as const;
    const teamId = riders[0].teamId;
    const other = riders[4].teamId;
    const first = { [riders[0].id]: { action: "attack", effort: 85 } } as const;
    const second = { [riders[4].id]: { action: "pull", effort: 92 } } as const;
    const frame = async () => (await GET(new Request("https://cyclostratege.fr/api/cyclocross", {
      headers: { "X-CX-Race": raceId },
    }))).json();
    rpc.mockResolvedValueOnce({ data: { teamId, now: 5001, fromTick: 0, roster: [],
      races: [{ ...race, log: [[0, first]] }] } });
    const mine = await frame();
    expect(mine.frame.tick).toBe(1);
    expect(mine.frame).not.toHaveProperty("riders");
    expect(mine.frame.standings.find((r: { id: string }) => r.id === riders[0].id).energy).toBeGreaterThan(0);
    rpc.mockResolvedValueOnce({ data: { teamId: other, now: 10001, fromTick: 1, roster: [],
      races: [{ ...race, log: [[1, second]] }] } });
    const theirs = await frame();
    expect(rpc).toHaveBeenLastCalledWith("cx_pilot_session", {
      p_account: pilot, p_request: { kind: "frame", raceId, fromTick: 1 },
    });
    const reference = projectCxSession({ teamId: other, now: 10001, roster: [],
      races: [{ ...race, log: [[0, first], [1, second]] }] }).races[0];
    expect(theirs.frame.standings).toEqual(reference.state!.standings);
    expect(theirs.frame.standings.find((r: { id: string }) => r.id === riders[0].id).energy).toBe(0);
    rpc.mockResolvedValueOnce({ error: { message: "CX_INVALID" } });
    expect(await frame()).toMatchObject({ roster: [], races: [] });
    expect(rpc).toHaveBeenLastCalledWith("cx_pilot_session", { p_account: pilot, p_request: null });
  });

  it("resumes a V3 move across a sector on different accounts without disclosing pending commands", async () => {
    const riders = practiceField().slice(0, 8).map(r => ({ ...r, downhill: r.downhill ?? 70, cobbles: 77, prologue: 72 }));
    const entries = [riders.slice(0, 4), riders.slice(4)];
    const id = raceId.replace("-hills", "-forest");
    const start = Date.UTC(2026, 11, 22, 15);
    const race = { id, start, name: "Test", course: "forest", entries } as const;
    const attacker = riders[0], laggard = riders[1], rival = riders[4];
    const attack = {
      [attacker.id]: { action: "attack", effort: 85, base: { action: "manage", effort: 75 } },
      [laggard.id]: { action: "manage", effort: 5 },
    } as const;
    const counter = { [rival.id]: { action: "respond", targetId: attacker.id, effort: 88,
      base: { action: "manage", effort: 82 } } } as const;
    const log: Parameters<typeof projectCxSession>[0]["races"][number]["log"] =
      Array.from({ length: 12 }, (_, tick) => [tick, tick < 6 ? attack : counter]);
    const view = async (teamId: string, tick: number, fromTick: number) => {
      const session = { teamId, now: start + tick * 5000, roster: [] };
      rpc.mockResolvedValueOnce({ data: { ...session, fromTick, races: [{ ...race, log: log.slice(fromTick, tick + 1) }] } });
      const frame = await (await GET(new Request("https://cyclostratege.fr/api/cyclocross", {
        headers: { "X-CX-Race": id },
      }))).json();
      expect(rpc).toHaveBeenLastCalledWith("cx_pilot_session", {
        p_account: pilot, p_request: { kind: "frame", raceId: id, fromTick },
      });
      const reference = projectCxSession({ ...session, races: [{ ...race, log }] }).races[0];
      expect(frame.frame.standings).toEqual(reference.state!.standings);
      expect(frame.frame).not.toHaveProperty("tactics");
      return frame;
    };
    const before = await view(rival.teamId, 5, 0);
    expect(before.myOrders).toEqual({});
    expect(before.frame.standings.find((s: { id: string }) => s.id === attacker.id)).not.toHaveProperty("attacking");
    const active = await view(rival.teamId, 6, 5);
    expect(active.myOrders).toEqual(counter);
    expect(active.frame.standings).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: attacker.id, attacking: true, action: "manage", effort: 75 }),
      expect.objectContaining({ id: laggard.id, dropping: true }),
    ]));
    expect((await view(attacker.teamId, 6, 6)).myOrders).toEqual({});
    const resolved = await view(attacker.teamId, 12, 6);
    expect(resolved.frame.standings).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: attacker.id, action: "attack", effort: 85 }),
      expect.objectContaining({ id: rival.id, action: "respond" }),
    ]));
  });

  it.each([null, { id: "sixth", displayName: "Gouille", role: "admin" }])("hides reads and changes from non-members", async user => {
    auth.mockResolvedValue({ data: { user }, error: null });
    expect((await poll()).status).toBe(404);
    expect((await GET(new Request("https://cyclostratege.fr/api/cyclocross", { headers: { "X-CX-Kits": "1" } }))).status).toBe(404);
    expect(kits).not.toHaveBeenCalled();
    expect(skins).not.toHaveBeenCalled();
    expect((await POST(request())).status).toBe(404);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("only refreshes kits for the authorized start list when explicitly requested", async () => {
    kits.mockResolvedValue({ team: { primaryColor: "#167836" } });
    skins.mockResolvedValue({ rider: { skinTone: "#f7bd83", skinShadow: "#dea46a" } });
    await poll();
    await POST(request());
    expect(kits).not.toHaveBeenCalled();
    expect(skins).not.toHaveBeenCalled();
    const res = await GET(new Request("https://cyclostratege.fr/api/cyclocross", { headers: { "X-CX-Kits": "1" } }));
    expect(kits).toHaveBeenCalledWith(expect.objectContaining({ teamId: "team", races: [] }));
    expect(await res.json()).toMatchObject({ kits: { team: { primaryColor: "#167836" } },
      skins: { rider: { skinTone: "#f7bd83", skinShadow: "#dea46a" } } });
  });

  it("uses the current session on a same-origin request, and never caches the response", async () => {
    expect((await POST(request("https://unrelated.invalid"))).status).toBe(403);
    expect(rpc).not.toHaveBeenCalled();
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(rpc).toHaveBeenCalledWith("cx_pilot_session", { p_account: pilot, p_request: body });
    expect((await poll()).headers.get("cache-control")).toContain("private");
  });

  it("reports closed ticks and loss of permission without leaking DB details", async () => {
    rpc.mockResolvedValueOnce({ error: { message: "CX_LATE" } });
    expect((await POST(request())).status).toBe(409);
    rpc.mockResolvedValueOnce({ error: { message: "CX_FORBIDDEN" } });
    expect((await poll()).status).toBe(404);
  });

  it.each(["follow", "protect", "respond"])("requires an explicit target before logging a manual %s command", async action => {
    const rider = "10000000-0000-4000-8000-000000000002";
    const command = { action, effort: 85 };
    const intent = { kind: "orders", raceId, tick: 3 };
    const missing = { ...intent, orders: { [rider]: command } };
    expect((await POST(request(undefined, missing))).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
    const targetId = action === "protect" ? "10000000-0000-4000-8000-000000000003" : "bot-demo-4";
    const valid = { ...intent, orders: { [rider]: { ...command, targetId } } };
    expect((await POST(request(undefined, valid))).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("cx_pilot_session", { p_account: pilot, p_request: valid });
  });
});
