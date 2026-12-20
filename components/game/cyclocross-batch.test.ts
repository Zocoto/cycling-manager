import { describe, expect, it } from "vitest";
import { createCxState, cxMaxEffort } from "@/lib/game/cyclocross-engine";
import { CX_SECTOR_TICKS, type CxState } from "@/lib/game/cyclocross-types";
import { applyCxBatch, batchLimit, batchRiders, commonTargets } from "./cyclocross-batch";
import { choose, practiceField, schedule, teamOrders } from "./cyclocross-model";

const riders = practiceField();
const team = riders[0].teamId;
const [a, b, c, d, rival] = riders.map(r => r.id);
const pair = [a, b];
const relay = { action: "pull", effort: 80 } as const;
const start = () => ({ ...createCxState("forest", riders), tick: 2 });
const pos = (state: CxState, id: string) => state.standings.find(s => s.id === id)!;

describe("Consignes groupées du cyclocross", () => {
  it.each([2, 4])("envoie un relais à 80 %% à %i coureurs de l’équipe uniquement", count => {
    const state = start();
    const ids = [a, b, c, d].slice(0, count);
    const next = applyCxBatch(state, team, {}, [...ids, rival, "absent"], relay);
    expect(Object.keys(next).sort()).toEqual(ids);
    expect(teamOrders(state, team, next)).toEqual(Object.fromEntries(ids.map(id => [id, relay])));
  });

  it("applique le plafond individuel sans réduire l’effort du partenaire ni modifier les autres consignes", () => {
    const state = start();
    const tired = pos(state, b);
    tired.energy = 0.6;
    const old = schedule(choose({}, c, state.tick, "manage", 61), c, state.tick, "solo", 74);
    const original = structuredClone(old);
    const next = applyCxBatch(state, team, old, pair, relay);
    expect(old).toEqual(original);
    expect(next[c]).toEqual(original[c]);
    const orders = teamOrders(state, team, next);
    const limit = cxMaxEffort("pull", tired.energy, riders[1], tired, state.tick);
    expect(limit).toBeLessThan(80);
    expect(orders[b]).toEqual({ action: "pull", effort: limit });
    expect(orders[a]).toEqual(relay);
    expect(orders[c]).toEqual({ action: "manage", effort: 61 });
    expect(orders[d]).toBeUndefined();
  });

  it("prépare un changement sans interrompre le relais puis bascule à la limite du tronçon", () => {
    const state = start();
    const solo = { action: "solo", effort: 85 } as const;
    const current = applyCxBatch(state, team, {}, pair, relay);
    const plan = applyCxBatch(state, team, current, pair, { ...solo, planned: true });
    const at = (tick: number) => teamOrders({ ...state, tick }, team, plan);
    expect(at(CX_SECTOR_TICKS - 1)).toEqual({ [a]: relay, [b]: relay });
    expect(at(CX_SECTOR_TICKS)).toEqual({ [a]: solo, [b]: solo });
    const cancelled = applyCxBatch(state, team, plan, pair, { action: "cancelNext" });
    expect(teamOrders({ ...state, tick: CX_SECTOR_TICKS }, team, cancelled)).toEqual({ [a]: relay, [b]: relay });
  });

  it("préserve les consignes continues après un sprint ou l’annulation de deux attaques", () => {
    const state = start();
    const current = applyCxBatch(state, team, {}, pair, relay);
    const sprint = { action: "sprint", effort: 98 } as const;
    const finish = applyCxBatch(state, team, current, pair, sprint);
    expect(teamOrders(state, team, finish)).toEqual({ [a]: sprint, [b]: sprint });
    expect(teamOrders({ ...state, tick: state.tick + 1 }, team, finish)).toEqual({ [a]: relay, [b]: relay });
    const attack = { action: "attack", effort: 91 } as const;
    const attacks = applyCxBatch(state, team, current, pair, attack);
    const orders = teamOrders(state, team, attacks);
    for (const id of pair) expect(orders[id]).toEqual({ ...attack, base: relay });
    const cancelled = applyCxBatch(state, team, attacks, pair, { action: "cancelOnce" });
    expect(teamOrders(state, team, cancelled)).toEqual({ [a]: relay, [b]: relay });
  });

  it("rend à l’IA les deux coureurs choisis, sans réactiver leur prochaine consigne", () => {
    const state = start();
    const current = applyCxBatch(state, team, {}, [a, b, c, d], relay);
    const plan = applyCxBatch(state, team, current, pair, { action: "manage", effort: 70, planned: true });
    const attacks = applyCxBatch(state, team, plan, pair, { action: "attack", effort: 90 });
    const free = applyCxBatch(state, team, attacks, pair, { action: "ai" });
    for (const tick of [state.tick, CX_SECTOR_TICKS]) {
      expect(teamOrders({ ...state, tick }, team, free)).toEqual({ [c]: relay, [d]: relay });
    }
  });

  it.each(["follow", "respond"] as const)("valide la cible de %s pour toute la sélection avant d’agir", action => {
    const state = start();
    const current = applyCxBatch(state, team, {}, pair, relay);
    const command = { action, effort: 86, targetId: rival };
    if (action === "respond") {
      expect(applyCxBatch(state, team, current, pair, command)).toEqual(current);
      pos(state, rival).attacking = true;
    }
    const next = applyCxBatch(state, team, current, pair, command);
    const orders = teamOrders(state, team, next);
    for (const id of pair) expect(orders[id]).toMatchObject(command);
    const original = structuredClone(current);
    pos(state, b).group = 1;
    expect(applyCxBatch(state, team, current, pair, command)).toEqual(original);
  });

  it("propose les roues alliées et adverses accessibles sans inclure les coureurs sélectionnés", () => {
    const state = start();
    const selected = batchRiders(state, team, pair);
    const targets = commonTargets(state, selected, "follow").map(s => s.id);
    expect(targets).toEqual(expect.arrayContaining([c, rival]));
    for (const id of pair) expect(targets).not.toContain(id);
    pos(state, rival).attacking = true;
    expect(commonTargets(state, selected, "respond").map(s => s.id)).toEqual([rival]);
  });

  it("évite une attaque ou un sprint partiel si un des deux coureurs est déjà engagé", () => {
    const state = start();
    pos(state, b).attacking = true;
    const [, engaged] = batchRiders(state, team, pair);
    const current = applyCxBatch(state, team, {}, pair, relay);
    expect(batchLimit(state, engaged, "attack")).toBe(0);
    expect(applyCxBatch(state, team, current, pair, { action: "attack", effort: 95 })).toBe(current);
    expect(batchLimit(state, engaged, "sprint")).toBeGreaterThan(0);
    state.tick = CX_SECTOR_TICKS - 1;
    expect(batchLimit(state, engaged, "sprint")).toBe(0);
    expect(applyCxBatch(state, team, current, pair, { action: "sprint", effort: 95 })).toBe(current);
  });
});
