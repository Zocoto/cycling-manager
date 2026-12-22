import { describe, expect, it } from "vitest";
import { createCxState, stepCx } from "@/lib/game/cyclocross-engine";
import { CX_SECTOR_TICKS, CX_TICK_MS, CX_TICKS, type CxState } from "@/lib/game/cyclocross-types";
import { choose, practiceField, schedule, teamOrders, type Choices } from "./cyclocross-model";
import {
  cxPlanKey, cxSprintStart, quickOrder, restoreControls, updateControls, type CxControls,
} from "./cyclocross-assist";

const field = practiceField();
const [a, b, c, d, rival, other] = field.map(r => r.id);
const { teamId } = field[0];
const race = (tick = 0): CxState => ({ ...createCxState("forest", field, 4), tick });
const orders = (state: CxState, choices: Choices) => teamOrders(state, teamId, choices);
const pos = (state: CxState, id: string) => state.standings.find(s => s.id === id)!;

describe("Pilotage individuel du cyclo-cross", () => {
  it("démarre sans aucun ordre, même avec un ancien plan collectif ou des données illisibles", () => {
    const state = race();
    for (const saved of [undefined, "{", JSON.stringify({ plan: { leaderId: a, paceUntil: 6 } })]) {
      const controls = restoreControls(state, teamId, {}, saved);
      expect(controls).toEqual({ manual: false, choices: {} });
      expect(orders(state, controls.choices)).toEqual({});
    }
    expect(cxPlanKey(teamId, "16")).not.toBe(cxPlanKey(teamId, "20"));
    expect(cxPlanKey(teamId, "16")).not.toBe(cxPlanKey(field[4].teamId, "16"));
  });

  it.each([2, 3, 4])("ne donne un ordre qu’au coureur choisi sur les %i engagés", count => {
    const state = createCxState("forest", [...field.slice(0, count), ...field.slice(4)], 4);
    const id = field[count - 1].id;
    const first = quickOrder({}, id, 0, "manage");
    expect(orders(state, first)).toEqual({ [id]: { action: "manage", effort: 80 } });
    const second = quickOrder(first, a, 0, "pull");
    expect(second[id]).toBe(first[id]);
    expect(orders(state, second)).toEqual({
      [id]: { action: "manage", effort: 80 }, [a]: { action: "pull", effort: 85 },
    });
    expect(orders(state, quickOrder(second, a, 0, null))).toEqual(orders(state, first));
    expect(orders(state, quickOrder(first, rival, 0, "solo"))).toEqual(orders(state, first));
  });

  it("conserve les choix des deux panneaux, les ordres différés et les délais après rechargement", () => {
    const state = race(8);
    let choices = quickOrder({}, a, state.tick, "solo");
    choices = choose(choices, b, state.tick, "manage", 69);
    choices = schedule(choices, b, state.tick, "follow", 73, rival);
    choices = choose(choices, c, state.tick, "attack", 91);
    const sent = orders(state, choices);
    for (const manual of [true, false]) {
      const saved = JSON.stringify({ manual, choices });
      const restored = restoreControls(state, teamId, {}, saved);
      expect(restored.manual).toBe(manual);
      expect(orders(state, restored.choices)).toEqual(sent);
      expect(restored.choices[a].assistUntil).toBe(14);
      const next = updateControls(race(12), teamId, restored);
      expect(next.manual).toBe(manual);
      expect(orders(race(12), next.choices)).toEqual({
        [a]: { action: "solo", effort: 90 }, [b]: { action: "follow", effort: 73, targetId: rival },
      });
    }
  });

  it("reprend les anciennes consignes individuelles et les ordres en attente, sans importer d’adversaire", () => {
    const state = race(5);
    const base = choose({}, a, state.tick, "manage", 77);
    const legacy = choose(base, a, state.tick, "attack", 94);
    const pending = { ...orders(state, legacy), [rival]: { action: "pull" as const, effort: 70 } };
    for (const saved of [undefined, "{", JSON.stringify(legacy), JSON.stringify({ plan: { leaderId: d } })]) {
      const restored = restoreControls(state, teamId, pending, saved);
      expect(restored.manual).toBe(true);
      expect(orders(state, restored.choices)).toEqual({
        [a]: { action: "attack", effort: 94, base: { action: "manage", effort: 77 } },
      });
    }
    const saved = JSON.stringify({ manual: false, choices: quickOrder({}, b, state.tick, "manage") });
    expect(orders(state, restoreControls(state, teamId, pending, saved).choices)).toEqual({
      [a]: pending[a], [b]: { action: "manage", effort: 80 },
    });
  });

  it.each(["solo", "pull"] as const)("arrête %s après 30 s, même à cheval sur deux secteurs et après reconnexion", action => {
    const tick = 8;
    const choices = quickOrder(quickOrder({}, a, tick, action), b, tick + 1, action);
    const saved = JSON.stringify({ manual: false, choices });
    const until = tick + CX_SECTOR_TICKS;
    expect((until - tick) * CX_TICK_MS).toBe(30_000);
    const current = restoreControls(race(until - 1), teamId, {}, saved);
    expect(orders(race(until - 1), current.choices)[a].action).toBe(action);
    const next = updateControls(race(until), teamId, current);
    expect(Object.keys(orders(race(until), next.choices))).toEqual([b]);
    expect(restoreControls(race(until), teamId, {}, saved).choices[a].action).toBeNull();
    expect(orders(race(until + 1), next.choices)).toEqual({});
    const manual = choose(choices, a, tick + 2, action, 71);
    expect(orders(race(until + 1), manual)).toEqual({ [a]: { action, effort: 71 } });
  });

  it("ne retire que les ordres du coureur remis en auto, y compris les actions prévues", () => {
    let choices = quickOrder({}, a, 0, "pull");
    choices = choose(choices, a, 0, "attack", 87);
    choices = schedule(choices, a, 0, "solo", 75);
    choices = quickOrder(choices, b, 0, "follow", rival);
    const auto = quickOrder(choices, a, 0, null);
    expect(auto[a].once).toBeUndefined();
    expect(auto[a].next).toBeUndefined();
    expect(auto[a].assistUntil).toBeUndefined();
    for (const tick of [0, CX_SECTOR_TICKS]) {
      expect(orders(race(tick), auto)).toEqual({ [b]: { action: "follow", targetId: rival, effort: 80 } });
    }
  });

  it("protège uniquement l’équipier désigné et cesse dès la perte du contact sans choisir un remplaçant", () => {
    const state = race();
    const choices = quickOrder({}, b, 0, "protect", d);
    const sent = orders(state, choices);
    expect(sent).toEqual({ [b]: { action: "protect", effort: 74, targetId: d } });
    const next = stepCx(state, sent);
    expect(pos(next, d).protectedBy).toBe(b);
    pos(next, d).group = 1;
    const lost = updateControls(next, teamId, { manual: false, choices });
    expect(lost.choices[b].lostWheel).toBe(d);
    expect(lost.choices[b].assistUntil).toBe(cxSprintStart);
    expect(orders(race(2), lost.choices)[b].action).toBe("manage");
    expect(orders(race(cxSprintStart), lost.choices)).toEqual({});
    expect(orders(state, quickOrder({}, b, 0, "protect", rival))[b].targetId).toBeUndefined();
  });

  it("annonce une attaque puis la déclenche une seule fois sans perdre la consigne individuelle", () => {
    let state = race();
    const choices = choose(quickOrder({}, c, 0, "manage"), c, 0, "attack", 90);
    let controls: CxControls = { manual: false, choices };
    while (state.tick < CX_SECTOR_TICKS * 2) {
      state = stepCx(state, orders(state, controls.choices));
      controls = updateControls(state, teamId, controls);
      if (state.tick === CX_SECTOR_TICKS) {
        expect(pos(state, c).attacking).toBe(true);
        expect(controls.choices[c].once).toBeUndefined();
      }
    }
    expect(pos(state, c).action).toBe("attack");
    expect(orders(state, controls.choices)).toEqual({ [c]: { action: "manage", effort: 80 } });
  });

  it("contre le rival choisi, sans changer de cible en cas de cassure ou de manque de réserve", () => {
    const state = race(6);
    pos(state, rival).attacking = pos(state, other).attacking = true;
    const base = quickOrder({}, a, state.tick, "manage");
    const choices = choose(base, a, state.tick, "respond", 90, rival);
    expect(orders(state, choices)[a]).toMatchObject({ action: "respond", targetId: rival, effort: 90 });
    pos(state, rival).group = 1;
    expect(orders(state, choices)).toEqual(orders(state, base));
    pos(state, rival).group = 0;
    pos(state, a).kick = 5;
    expect(orders(state, choices)).toEqual(orders(state, base));
    expect(orders(state, choose(base, a, state.tick, "attack", 95))).toEqual(orders(state, base));
  });

  it("rend les consignes rapides à l’IA dès la fenêtre de sprint et conserve le pilotage manuel", () => {
    const tick = cxSprintStart - 1;
    let choices = quickOrder({}, a, tick, "solo");
    choices = quickOrder(choices, b, tick, "pull");
    choices = quickOrder(choices, c, tick, "follow", rival);
    choices = choose(choices, d, tick, "manage", 72);
    expect(Object.keys(orders(race(tick), choices))).toHaveLength(4);
    const current = restoreControls(race(cxSprintStart), teamId, {}, JSON.stringify({ manual: true, choices }));
    expect(orders(race(cxSprintStart), current.choices)).toEqual({ [d]: { action: "manage", effort: 72 } });
    const last = race(CX_TICKS - 1);
    const end = stepCx(last, orders(last, current.choices));
    for (const id of [a, b, c]) expect(pos(end, id).action).toBe("sprint");
    expect(pos(end, d).action).toBe("manage");
  });
});
