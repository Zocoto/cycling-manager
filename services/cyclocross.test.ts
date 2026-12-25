import { describe, expect, it, vi } from "vitest";

import { canAccessCyclocross } from "@/lib/game/cyclocross-access";
import * as engine from "@/lib/game/cyclocross-engine";
import { practiceField } from "@/lib/game/cyclocross-practice";
import { cxRatings } from "@/lib/game/cyclocross-types";
import { getCxPilot, parseCxRequest, projectCxSession } from "@/services/cyclocross";

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => { throw new Error("Unexpected DB call"); },
}));

const raceId = "10000000-0000-4000-8000-000000000001-forest";
const key = (n: number) => "10000000-0000-4000-8000-" + String(n).padStart(12, "0");
const snapshot = practiceField().map((r, i) => ({
  ...r, id: key(i), downhill: 73, cobbles: 81, prologue: 85,
}));
const own = snapshot.slice(0, 2);
const rival = snapshot.slice(4, 6);
const start = Date.UTC(2026, 11, 19, 19);
const nextStart = Date.UTC(2026, 11, 22, 15);
const orders = { [key(0)]: { action: "attack", effort: 93 } } as const;
const away = { [key(4)]: { action: "manage", effort: 67 } } as const;
type Input = Parameters<typeof projectCxSession>[0];
function session(time: number): Input {
  return {
    teamId: own[0].teamId, now: start + time, roster: own,
    races: [{ id: raceId, course: "forest", start, name: "Test", entries: [own, rival], log: [[0, orders], [0, away]] }],
  };
}

describe("Cyclocross private server", () => {
  it("accepts dated rounds for both daily slots and rejects unrelated IDs", () => {
    for (const suffix of ["-20261222-20", "-20270328-16"]) {
      const request = { kind: "register", raceId: raceId + suffix, riderIds: own.map(r => r.id) };
      expect(parseCxRequest(request)).toEqual(request);
      const command = { kind: "orders", raceId: raceId + suffix, tick: 0, orders };
      expect(parseCxRequest(command)).toEqual(command);
    }
    for (const suffix of ["-20261222-17", "-20261320-16", "-20261222", "-20261222-20x", "-20261200-20"]) {
      expect(() => parseCxRequest({ kind: "register", raceId: raceId + suffix, riderIds: [] })).toThrow();
    }
  });

  it("reuses the closed result without carrying private reserves or commands between pilots", () => {
    const input = session(480000);
    input.races[0].id += "-20261222-20";
    const step = vi.spyOn(engine, "stepCx");
    try {
      const mine = projectCxSession(input, true);
      expect(step).toHaveBeenCalledTimes(96);
      const other = projectCxSession({ ...input, teamId: rival[0].teamId }, true);
      expect(step).toHaveBeenCalledTimes(96);
      expect(other.races[0].state?.standings.map(r => r.id)).toEqual(mine.races[0].state?.standings.map(r => r.id));
      for (const row of other.races[0].state!.standings.filter(r => own.some(rider => rider.id === r.id))) {
        expect(row.energy).toBe(0);
        expect(row).not.toHaveProperty("kick");
      }
      expect(other.races[0].state).not.toHaveProperty("tactics");
      expect(other.races[0].myOrders).toEqual({});
      input.races[0].id = raceId + "-20261223-16";
      projectCxSession(input, true);
      expect(step).toHaveBeenCalledTimes(192);
    } finally {
      step.mockRestore();
    }
  });

  it("allows BelgianSteph by verified account ID only", () => {
    expect(canAccessCyclocross("0dab75cb-b42a-4a9c-a222-3b79b3585cf6")).toBe(true);
    expect(canAccessCyclocross("BelgianSteph")).toBe(false);
  });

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

  it("allows 2 to 4 distinct riders, 4 simultaneous commands and no client-supplied reserves", () => {
    const body = { kind: "register", raceId };
    for (const n of [2, 3, 4]) {
      const request = { ...body, riderIds: snapshot.slice(0, n).map(r => r.id) };
      expect(parseCxRequest(request)).toEqual(request);
    }
    for (const ids of [[0, 1, 2, 1], [0, 1, 2, 3, 4]]) {
      expect(() => parseCxRequest({ ...body, riderIds: ids.map(key) })).toThrow();
    }
    const four = {
      [key(0)]: { action: "respond", effort: 87, targetId: key(4) },
      [key(1)]: { action: "sprint", effort: 100 },
      [key(2)]: { action: "protect", effort: 68, targetId: key(0) },
      [key(3)]: { action: "follow", effort: 70, targetId: key(4) },
    };
    const send = (orders: object) => parseCxRequest({ kind: "orders", raceId, tick: 1, orders });
    expect(send({ ...four, [key(0)]: { ...four[key(0)], kick: 100, mud: 0 } }))
      .toEqual({ kind: "orders", raceId, tick: 1, orders: four });
    expect(() => send({ ...four, ...away })).toThrow();
    for (const targetId of [undefined, key(2), "bot-demo-4", "invalid"]) {
      expect(() => send({ [key(2)]: { ...four[key(2)], targetId } })).toThrow();
    }
  });

  it("accepts a targeted counter and a single continuous order, filtering out simulation data", () => {
    const body = { kind: "orders", raceId, tick: 6 };
    const submit = (value: object) => parseCxRequest({ ...body, orders: { [key(0)]: value } });
    const solo = { action: "solo", effort: 88 };
    const counter = { action: "respond", effort: 92, targetId: "bot-demo-19" };
    expect(submit({ ...solo, targetId: key(1) })).toEqual({ ...body, orders: { [key(0)]: solo } });
    for (const move of [orders[key(0)], counter]) {
      for (const base of [
        solo, { action: "pull", effort: 70 }, { action: "manage", effort: 0 },
        { action: "protect", effort: 90, targetId: key(1) },
        { action: "follow", effort: 100, targetId: "bot-demo-4" },
      ]) {
        expect(submit({ ...move, attacking: true, base: { ...base, energy: 100, group: 0 } }))
          .toEqual({ ...body, orders: { [key(0)]: { ...move, base } } });
      }
    }
    for (const value of [
      ...[undefined, null, "", key(0), "bot-demo-20"].map(targetId => ({ ...counter, targetId })),
      { ...solo, base: solo }, { action: "sprint", effort: 100, base: solo },
      ...[null, {}, 1, [], counter, orders[key(0)], { ...solo, base: solo }, { ...solo, effort: 101 },
        { ...solo, effort: 50.5 }, { ...solo, effort: "89" }, { action: "follow", effort: 79 },
        { action: "protect", targetId: "bot-demo-5", effort: 80 }, { action: "follow", targetId: key(0), effort: 61 },
      ].map(base => ({ ...counter, base })),
    ]) expect(() => submit(value)).toThrow();
  });

  it("only forwards explicit follow targets, whether teammate, rival or scheduled bot", () => {
    const body = { kind: "orders", raceId, tick: 0 };
    const send = (targetId: unknown) => parseCxRequest({ ...body, orders: {
      [key(0)]: { action: "follow", effort: 72, targetId, group: 0, followingId: key(3) },
    } });
    for (const targetId of [key(1), key(4), "bot-demo-4", "bot-demo-19"]) {
      expect(send(targetId)).toEqual({ ...body, orders: {
        [key(0)]: { action: "follow", effort: 72, targetId },
      } });
    }
    for (const target of [undefined, null, "", key(0), [key(2)], { id: key(2) }, "demo-3", "bot-demo-3", "bot-demo-20"]) {
      expect(() => send(target)).toThrow();
    }
    expect(parseCxRequest({ ...body, orders: { [key(0)]: { ...orders[key(0)], targetId: key(1) } } }))
      .toEqual({ ...body, orders });
  });

  it("keeps the selected wheel private and exposes identical groups to each DS", () => {
    const input = session(4999);
    const follow = { ...orders, [key(1)]: { action: "follow", effort: 93, targetId: key(0) } } as const;
    const cover = { ...away, [key(5)]: { action: "protect", effort: 80, targetId: key(4) } } as const;
    input.races[0].log = [[0, follow], [0, cover]];
    const view = (team: typeof own) => projectCxSession({ ...input, teamId: team[0].teamId, roster: team }).races[0];
    expect(view(own).myOrders).toEqual(follow);
    expect(view(rival).myOrders).toEqual(cover);
    input.now = start + 5000;
    const mine = view(own).state!.standings;
    const theirs = view(rival).state!.standings;
    expect(mine.find(s => s.id === key(1))?.followingId).toBe(key(0));
    expect(theirs.find(s => s.id === key(4))?.protectedBy).toBe(key(5));
    expect(mine.every(s => Number.isInteger(s.group) && Number.isFinite(s.gapDelta))).toBe(true);
    expect(mine.find(s => s.id === key(4))?.group).toBeGreaterThan(0);
    expect(theirs.map(s => [s.id, s.group, s.gapDelta])).toEqual(mine.map(s => [s.id, s.group, s.gapDelta]));
    expect(mine.find(s => s.id === key(4))).not.toHaveProperty("protectedBy");
    expect(theirs.find(s => s.id === key(1))).not.toHaveProperty("followingId");
    expect(mine.find(s => s.id === key(0))?.kick).toEqual(expect.any(Number));
    for (const row of mine.filter(s => !own.some(r => r.id === s.id))) expect(row).not.toHaveProperty("kick");
  });

  it("shows precise mud only to the rider's DS and rounds other teams to visual levels", () => {
    const create = engine.createCxState;
    const spy = vi.spyOn(engine, "createCxState").mockImplementationOnce((course, riders) => {
      const state = create(course, riders);
      for (const row of state.standings) {
        row.mud = row.id.startsWith("bot-") ? 98 : row.id === key(4) ? 34.9 : 35;
      }
      return state;
    });
    try {
      const rows = projectCxSession(session(0)).races[0].state!.standings;
      expect(rows.find(r => r.id === key(0))?.mud).toBe(35);
      expect(rows.find(r => r.id === key(4))).toMatchObject({ mud: 30, energy: 0, effort: 0 });
      expect(rows.find(r => r.id === key(5))?.mud).toBe(40);
      expect(rows.find(r => r.id === "bot-demo-4")?.mud).toBe(100);
    } finally {
      spy.mockRestore();
    }
  });

  it("fills only missing teams with four bots, leaving partial registrations intact", () => {
    const input = session(0);
    for (const sizes of [[2], [3, 4], [4], [2, 3, 4, 2, 3], [4, 4, 4, 4, 4]]) {
      input.races[0].entries = sizes.map((size, i) => snapshot.slice(i * 4, i * 4 + size));
      const { riders } = projectCxSession(input).races[0];
      const teamIds = [...new Set(riders.map(r => r.teamId))];
      expect(teamIds.map(id => riders.filter(r => r.teamId === id).length))
        .toEqual([...sizes, ...Array(5 - sizes.length).fill(4)]);
      expect(new Set(riders.map(r => r.id)).size).toBe(riders.length);
      expect(riders.length).toBeLessThanOrEqual(20);
      expect(riders.filter(r => r.id.startsWith("bot-")).map(r => r.id))
        .toEqual(Array.from({ length: 4 * (5 - sizes.length) }, (_, i) => "bot-demo-" + (i + 4)));
    }
  });

  it("makes course ratings inspectable in the private race, never in the rival start list", () => {
    const input = session(-1);
    const rivals = rival.map((r, i) => ({ ...r, downhill: 80 + i }));
    input.races[0].entries = [own, rivals];
    const before = projectCxSession(input);
    expect(before.roster[0].downhill).toBe(own[0].downhill);
    expect(before.races[0].riders.find(r => r.id === key(4))).not.toHaveProperty("downhill");
    const create = vi.spyOn(engine, "createCxState");
    try {
      input.now = start + 5000;
      const mine = projectCxSession(input).races[0];
      expect(create.mock.calls[0][1].slice(0, 4).map(r => r.downhill)).toEqual([73, 73, 80, 81]);
      expect(mine.state!.riders.find(r => r.id === key(0))?.downhill).toBe(73);
      expect(mine.state!.riders.find(r => r.id === key(4))?.downhill).toBe(80);
      expect(mine.riders.find(r => r.id === key(4))).not.toHaveProperty("downhill");
      const theirs = projectCxSession({ ...input, teamId: rivals[0].teamId, roster: rivals }).races[0];
      expect(theirs.riders.find(r => r.id === key(5))?.downhill).toBe(81);
      expect(theirs.riders.find(r => r.id === key(0))).not.toHaveProperty("downhill");
    } finally {
      create.mockRestore();
    }
  });

  it("only reveals resolved actions and CX ratings while keeping pending orders and reserves private", () => {
    const before = projectCxSession(session(-1));
    expect(before.roster[0]).toMatchObject(cxRatings(own[0]));
    expect(before.races[0].riders).toHaveLength(4);
    expect(before.races[0].state).toBeNull();
    const startList = projectCxSession(session(4999)).races[0];
    expect(startList.state?.standings).toHaveLength(16);
    expect(startList.state?.tick).toBe(0);
    expect(startList.myOrders).toEqual(orders);
    expect(startList.riders.find(r => r.id === key(4))).toMatchObject({ ter: 0, rel: 0, sprint: 0 });
    const inspected = startList.state?.riders.find(r => r.id === key(4));
    expect(inspected).toMatchObject({ ...cxRatings(rival[0]), sprint: rival[0].sprint });
    expect(inspected).not.toHaveProperty("prologue");
    expect(inspected).not.toHaveProperty("cobbles");
    expect(startList.state?.standings.find(s => s.id === key(4))).toMatchObject({ effort: 0 });
    expect(startList.state?.riders[0]).not.toHaveProperty("prologue");
    const result = projectCxSession(session(5000)).races[0];
    expect(result.myOrders).toEqual({});
    expect(result.state?.tick).toBe(1);
    expect(result.state?.standings.find(s => s.id === key(0))).toMatchObject({ action: "attack", effort: 93 });
    expect(result.state?.standings.find(s => s.id === key(4))).toMatchObject({ energy: 0, action: "manage", effort: 67 });
    const rivalView = projectCxSession({ ...session(5000), teamId: rival[0].teamId, roster: rival }).races[0];
    expect(rivalView.state?.standings.find(s => s.id === key(4))).toMatchObject({ action: "manage", effort: 67 });
    expect(rivalView.state?.standings.find(s => s.id === key(0))).toMatchObject({ action: "attack", effort: 93, energy: 0 });
    expect(rivalView.state?.standings.map(r => [r.id, r.time, r.group, r.gapDelta]))
      .toEqual(result.state?.standings.map(r => [r.id, r.time, r.group, r.gapDelta]));
  });

  it("reconstructs the same finish without any spectators, and leaves empty races alone", () => {
    const first = projectCxSession(session(480_000)).races[0];
    expect(first.state?.tick).toBe(96);
    expect(first).toEqual(projectCxSession(session(950_000)).races[0]);
    const empty = session(480_000);
    empty.races[0].entries = [];
    expect(projectCxSession(empty).races[0].state).toBeNull();
  });

  it("preserves the original V2 result, including legacy untargeted responses", () => {
    const past = session(480_000);
    past.races[0].log[1][1] = { [key(4)]: { action: "respond", effort: 87 } };
    const race = projectCxSession(past).races[0];
    expect(race.state?.rules).toBe(2);
    // Frozen from the V2 engine in 72961082 with this same synthetic field.
    expect(race.state?.standings.map(({ id, time }) => [id, time])).toEqual([
      [key(0), 444.849], [key(1), 444.993], ["bot-demo-4", 445.27], ["bot-demo-12", 446.609],
      [key(4), 447.355], ["bot-demo-14", 448.02], ["bot-demo-13", 448.421], ["bot-demo-8", 448.609],
      ["bot-demo-11", 448.832], ["bot-demo-6", 448.856], ["bot-demo-5", 448.926], ["bot-demo-15", 448.927],
      [key(5), 449.137], ["bot-demo-9", 449.799], ["bot-demo-10", 458.781], ["bot-demo-7", 465.64],
    ]);
  });

  it("replays the original V3 finish after the assisted start rules go live", () => {
    const past = session(0);
    past.races[0].start = Date.UTC(2026, 11, 21, 19);
    past.races[0].log.push([5, orders]);
    past.now = nextStart + 480_000;
    const race = projectCxSession(past).races[0];
    expect(race.state?.rules).toBe(3);
    // Frozen from 06cd3e25 with a player attack confirmed at the first sector boundary.
    expect(race.state?.standings.map(({ id, time }) => [id, time])).toEqual([
      [key(1), 435.539], ["bot-demo-4", 435.726], ["bot-demo-13", 436.276], [key(0), 443.383],
      ["bot-demo-12", 443.666], ["bot-demo-14", 443.855], ["bot-demo-6", 444.03], ["bot-demo-5", 444.102],
      ["bot-demo-8", 444.269], ["bot-demo-9", 444.31], ["bot-demo-15", 444.936], ["bot-demo-10", 452.051],
      [key(5), 453.426], ["bot-demo-11", 453.784], [key(4), 455.688], ["bot-demo-7", 467.181],
    ]);
  });

  it("switches at the scheduled 16:00 Paris start, even with a cached result for a rescheduled race", () => {
    const input = session(0);
    input.now = nextStart + 480_000;
    input.races[0].start = nextStart - 1;
    expect(projectCxSession(input, true).races[0].state?.rules).toBe(3);
    input.races[0].start = nextStart;
    const cold = projectCxSession(input).races[0];
    expect(cold.state).toMatchObject({ rules: 4, tick: 96 });
    expect(projectCxSession(input, true).races[0]).toEqual(cold);
    const later = { ...input, now: input.now + 10_000, teamId: rival[0].teamId, roster: rival };
    expect(projectCxSession(later, true).races[0]).toEqual(projectCxSession(later).races[0]);
    input.now = input.races[0].start = nextStart + 4 * 3_600_000;
    expect(projectCxSession(input).races[0].state).toMatchObject({ rules: 4, tick: 0 });
  });

  it("still lets a human initiate an attack from the first V4 sector", () => {
    const input = session(0);
    input.races[0].start = nextStart;
    const attack = { [key(0)]: { action: "attack", effort: 93, base: { action: "manage", effort: 81 } } } as const;
    input.races[0].log = [[0, attack], [5, attack]];
    const at = (tick: number) => projectCxSession({ ...input, now: nextStart + tick * 5000 })
      .races[0].state!.standings.find(row => row.id === key(0));
    expect(at(1)).toMatchObject({ action: "manage", effort: 81 });
    expect(at(6)).toMatchObject({ attacking: true });
    expect(at(12)).toMatchObject({ action: "attack", effort: 93 });
  });

  it.each([3, 4])("exposes the V%s alerts to all viewers without sending the checkpoint or an opponent’s plan", version => {
    const input = session(0);
    input.now = input.races[0].start = version === 3 ? nextStart - 1 : nextStart;
    const create = engine.createCxState;
    const spy = vi.spyOn(engine, "createCxState").mockImplementation((course, riders, rules) => {
      const state = create(course, riders, rules);
      state.tactics = { [key(0)]: { attackPower: 95 }, [key(4)]: { risk: 2 } };
      for (const row of state.standings) {
        row.attacking = row.id === key(0);
        row.dropping = row.id === key(4);
        if (row.id === key(1)) Object.assign(row, { action: "pull", relayCount: 3, relayTeams: 2, relaySaving: 39 });
      }
      return state;
    });
    try {
      for (const [roster, pending] of [[own, orders], [rival, away]] as const) {
        const view = projectCxSession({ ...input, teamId: roster[0].teamId, roster }).races[0];
        expect(view.state?.rules).toBe(version);
        expect(view.myOrders).toEqual(pending);
        expect(view.state).not.toHaveProperty("tactics");
        const rows = view.state!.standings;
        expect(rows.filter(s => s.attacking).map(s => s.id)).toEqual([key(0)]);
        expect(rows.filter(s => s.dropping).map(s => s.id)).toEqual([key(4)]);
        const shared = rows.find(row => row.id === key(1));
        expect(shared).toMatchObject({ relayCount: 3, relayTeams: 2 });
        if (roster === own) expect(shared?.relaySaving).toBe(39);
        else expect(shared).not.toHaveProperty("relaySaving");
        const bot = rows.find(s => s.id === "bot-demo-4");
        expect(bot).not.toHaveProperty("attacking");
        expect(bot).not.toHaveProperty("dropping");
      }
    } finally {
      spy.mockRestore();
    }
  });
});
