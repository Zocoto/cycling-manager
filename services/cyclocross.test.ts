import { describe, expect, it, vi } from "vitest";

import { canAccessCyclocross } from "@/lib/game/cyclocross-access";
import { practiceField } from "@/lib/game/cyclocross-practice";
import { cxRatings } from "@/lib/game/cyclocross-types";
import { getCxPilot, parseCxRequest, projectCxSession } from "@/services/cyclocross";

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => { throw new Error("Unexpected DB call"); },
}));

const raceId = "10000000-0000-4000-8000-000000000001-forest";
const key = (n: number) => "10000000-0000-4000-8000-00000000000" + n;
const snapshot = practiceField().slice(0, 4).map((r, i) => ({
  ...r, id: key(i), downhill: 73, cobbles: 81, prologue: 85,
}));
const own = snapshot.slice(0, 2);
const rival = snapshot.slice(2);
const start = 1_800_000_000_000;
const orders = { [key(0)]: { action: "attack", effort: 93 } } as const;
const away = { [key(2)]: { action: "manage", effort: 67 } } as const;
type Input = Parameters<typeof projectCxSession>[0];
function session(time: number): Input {
  return {
    teamId: own[0].teamId, now: start + time, roster: own,
    races: [{ id: raceId, course: "forest", start, name: "Test", entries: [own, rival], log: [[0, orders], [0, away]] }],
  };
}

describe("Cyclocross private server", () => {
  it("denies unknown identities before opening the admin client", async () => {
    for (const id of ["", "Sousou", "Gouille", key(8)]) {
      expect(canAccessCyclocross(id)).toBe(false);
      await expect(getCxPilot(id)).rejects.toMatchObject({ status: 404 });
    }
  });

  it("only accepts identifiers or bounded orders, never a custom roster or clock", () => {
    const body = { kind: "orders", raceId, tick: 0, orders };
    expect(parseCxRequest({ ...body, now: 1, stats: own })).toEqual(body);
    expect(parseCxRequest({ kind: "register", raceId, riderIds: [] })).toMatchObject({ riderIds: [] });
    expect(parseCxRequest({ ...body, orders: {} })).toMatchObject({ orders: {} });
    for (const invalid of [null, {}, { ...body, tick: 96 }, { ...body, tick: 1.5 },
      { ...body, orders: { [key(0)]: { action: "attack", effort: 101 } } },
      { ...body, orders: { [key(1)]: { action: "win", effort: 70 } } },
      { kind: "register", raceId, riderIds: [key(1),key(1)] },
      { kind: "register", raceId, riderIds: [key(1)] }]) {
      expect(() => parseCxRequest(invalid)).toThrow();
    }
  });

  it("isolates pending orders and ratings from the start list and replay", () => {
    const before = projectCxSession(session(-1));
    expect(before.roster[0]).toMatchObject(cxRatings(own[0]));
    expect(before.races[0].riders).toHaveLength(4);
    expect(before.races[0].state).toBeNull();
    const startList = projectCxSession(session(4999)).races[0];
    expect(startList.state?.standings).toHaveLength(10);
    expect(startList.state?.tick).toBe(0);
    expect(startList.myOrders).toEqual(orders);
    expect(startList.state?.riders.find(r => r.id === key(2))).toMatchObject({ ter: 0, rel: 0, sprint: 0 });
    expect(startList.state?.riders[0]).not.toHaveProperty("prologue");
    const result = projectCxSession(session(5000)).races[0];
    expect(result.myOrders).toEqual({});
    expect(result.state?.tick).toBe(1);
    expect(result.state?.standings.find(s => s.id === key(0))).toMatchObject({ action: "attack", effort: 93 });
    expect(result.state?.standings.find(s => s.id === key(2))).toMatchObject({ energy: 0, effort: 0 });
    const rivalView = projectCxSession({ ...session(5000), teamId: rival[0].teamId, roster: rival }).races[0];
    expect(rivalView.state?.standings.find(s => s.id === key(2))).toMatchObject({ action: "manage", effort: 67 });
    expect(rivalView.state?.standings.map(r => [r.id, r.time])).toEqual(result.state?.standings.map(r => [r.id, r.time]));
  });

  it("reconstructs the same finish without any spectators, and leaves empty races alone", () => {
    const first = projectCxSession(session(480_000)).races[0];
    expect(first.state?.tick).toBe(96);
    expect(first).toEqual(projectCxSession(session(950_000)).races[0]);
    const empty = session(480_000);
    empty.races[0].entries = [];
    expect(projectCxSession(empty).races[0].state).toBeNull();
  });
});
