import { describe, expect, it } from "vitest";
import { createCxState, stepCx } from "@/lib/game/cyclocross-engine";
import { CX_SECTOR_TICKS, CX_TICKS, type CxState } from "@/lib/game/cyclocross-types";
import { choose, practiceField, teamOrders } from "./cyclocross-model";
import {
  assistedChoices, cxPlanKey, restoreControls, situation, suggestedLeader, updateControls, type CxControls,
} from "./cyclocross-assist";

const field = practiceField();
const own = field.slice(0, 4);
const { id: leaderId, teamId } = own[0];
const protect = { plan: { leaderId } };
const race = () => createCxState("forest", field, 4);
const orders = (state: CxState, controls: CxControls = protect) =>
  teamOrders(state, teamId, assistedChoices(state, teamId, controls));
const pos = (state: CxState, id = leaderId) => state.standings.find(s => s.id === id)!;

describe("Pilotage assisté du cyclo-cross", () => {
  it("laisse travailler l’IA sans écrire de consigne par défaut et propose un spécialiste de l’équipe", () => {
    const state = race();
    expect(suggestedLeader(state.course, own).id).toBe(leaderId);
    expect(orders(state, restoreControls(state, teamId))).toEqual({});
    expect(orders(state, restoreControls(state, teamId, {}, "{"))).toEqual({});
    expect(orders(state, { plan: { leaderId: field[4].id } })).toEqual({});
    expect(cxPlanKey(teamId, "16")).not.toBe(cxPlanKey(teamId, "20"));
    expect(cxPlanKey(teamId, "16")).not.toBe(cxPlanKey(field[4].teamId, "16"));
  });

  it("reprend le plan du départ ou les anciens réglages sans écraser un ordre manuel", () => {
    const state = race();
    expect(restoreControls(state, teamId, {}, JSON.stringify(protect))).toEqual(protect);
    const manual = choose({}, leaderId, 0, "solo", 77);
    const sent = teamOrders(state, teamId, manual);
    expect(orders(state, restoreControls(state, teamId, sent))).toEqual(sent);
    expect(orders(state, restoreControls(state, teamId, undefined, JSON.stringify(manual)))).toEqual(sent);
    expect(orders(state, { plan: null })).toEqual({});
  });

  it("protège dès la première action et passe le relais si le garde du corps est distancé", () => {
    const state = race();
    const first = orders(state);
    const helper = Object.keys(first).find(id => id !== leaderId)!;
    expect(first[helper]).toMatchObject({ action: "protect", targetId: leaderId });
    const after = stepCx(state, first);
    expect(pos(after).protectedBy).toBe(helper);
    pos(after, helper).group = 1;
    expect(orders(after)[helper]).toBeUndefined();
    expect(Object.values(orders(after)).filter(o => o.action === "protect")).toHaveLength(1);
    for (const r of own.slice(1)) pos(after, r.id).energy = 5;
    expect(Object.keys(orders(after))).toEqual([leaderId]);
    pos(after).dropping = true;
    expect(orders(after)[leaderId].effort).toBeGreaterThan(85);
  });

  it("arrête la poursuite après six pas même après une reconnexion et limite le risque en solo", () => {
    const state = race();
    state.tick = 8;
    const push = { plan: { leaderId, paceUntil: 14 } };
    expect(Object.values(orders(state, push)).some(o => o.action === "pull")).toBe(true);
    pos(state).group = 1;
    expect(orders(state, push)[leaderId].action).toBe("solo");
    pos(state).energy = 14;
    expect(orders(state, push)[leaderId].action).toBe("manage");
    state.tick = 14;
    expect(restoreControls(state, teamId, {}, JSON.stringify(push))).toEqual(protect);
  });

  it("annonce une attaque au prochain secteur et ne la relance pas en boucle", () => {
    let state = race();
    let controls: CxControls = { plan: { leaderId, move: { action: "attack", tick: 0 } } };
    while (state.tick < CX_SECTOR_TICKS * 2) {
      state = stepCx(state, orders(state, controls));
      controls = updateControls(state, teamId, controls);
      if (state.tick === CX_SECTOR_TICKS) {
        expect(pos(state).attacking).toBe(true);
        expect(controls).toEqual(protect);
      }
    }
    expect(pos(state).action).toBe("attack");
    expect(orders(state, controls)[leaderId].action).toBe("manage");
  });

  it("contre uniquement le rival annoncé dans le groupe et respecte la réserve du leader", () => {
    const state = race();
    const rival = field[5].id;
    pos(state, own[1].id).attacking = true;
    pos(state, rival).attacking = true;
    const response = { plan: { leaderId, move: { tick: 0, action: "respond" as const, targetId: rival } } };
    expect(situation(state, teamId, leaderId).attack?.id).toBe(rival);
    expect(orders(state, response)[leaderId]).toMatchObject({ action: "respond", targetId: rival });
    pos(state, rival).group = 1;
    expect(orders(state, response)[leaderId].action).toBe("manage");
    pos(state).kick = 5;
    expect(situation(state, teamId, leaderId).canLaunch).toBe(false);
    state.tick = CX_TICKS - 1;
    expect(orders(state)[leaderId].action).toBe("manage");
  });

  it.each(["forest", "prairie", "hills"] as const)("gère quatre tours et le sprint, y compris en duo (%s)", course => {
    let state = createCxState(course, [...own.slice(0, 2), ...field.slice(4)], 4);
    while (state.tick < CX_TICKS) {
      const current = orders(state);
      expect(Object.keys(current).every(id => id === leaderId || id === own[1].id)).toBe(true);
      if (state.tick >= CX_TICKS - 2 * CX_SECTOR_TICKS) expect(situation(state, teamId, leaderId).canLaunch).toBe(false);
      state = stepCx(state, current);
    }
    expect(pos(state).action).toBe("sprint");
    expect(orders(state)).toEqual({});
  });
});
