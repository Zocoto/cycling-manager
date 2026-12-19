import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createCxState, stepCx } from "@/lib/game/cyclocross-engine";
import { CX_TICKS, type CxRace } from "@/lib/game/cyclocross-types";
import { choose, practiceField, standingsFor, teamOrders } from "./cyclocross-model";
import { CyclocrossPilot } from "./cyclocross-pilot";

const roster = practiceField();
const [leader, helper] = roster;
const { teamId } = leader;
const state = createCxState("forest", roster);

describe("Cyclocross privé", () => {
  it("mémorise le pourcentage par action et coureur, sans écraser un préréglage au retour de l’IA", () => {
    let choices = choose({}, leader.id, 0, "pull", 75);
    choices = choose(choices, helper.id, 0, "pull", 66);
    choices = choose(choices, leader.id, 0, "attack", 95);
    expect(teamOrders(state, teamId, choices)[leader.id]).toEqual({ action: "attack", effort: 95 });
    choices = choose(choices, leader.id, 0, null);
    expect(teamOrders(state, teamId, choices)).toEqual({ [helper.id]: { action: "pull", effort: 66 } });
    choices = choose(choices, leader.id, 0, "pull");
    expect(teamOrders(state, teamId, choices)[leader.id]).toEqual({ action: "pull", effort: 75 });
    expect(teamOrders(state, teamId, choose(choices, helper.id, 0, "manage", 0))[helper.id].effort).toBe(0);
  });

  it("ne répète pas les actions ponctuelles et conserve les ordres continus", () => {
    for (const action of ["place", "launch", "attack"] as const) {
      const pair = choose(choose({}, leader.id, 0, action), helper.id, 0, "follow");
      const next = stepCx(state, teamOrders(state, teamId, pair));
      const orders = teamOrders(next, teamId, pair);
      expect(orders[leader.id].action).toBe("manage");
      expect(orders[helper.id].action).toBe("follow");
    }
    expect(teamOrders(state, teamId, {})).toEqual({});
  });

  it("présente les indices expérimentaux du duo sans afficher ceux d’un adversaire", () => {
    const field = roster.map(r => r.teamId === teamId ? r : { ...r, ter: 99, rel: 98 });
    const markup = renderToStaticMarkup(<CyclocrossPilot initial={{
      teamId, roster: roster.slice(0, 2), now: 1,
      races: [{ id: "one", name: "Essai", start: 0, riders: field, course: "forest", state: createCxState("forest", field) }],
    }} />);
    expect(markup).toContain("Test privé");
    expect(markup).toContain("TER 85 · REL 72");
    expect(markup).not.toContain("TER 99");
    expect(markup).not.toContain("REL 98");
    expect(markup).not.toContain("Jouer ce secteur");
    expect(markup).not.toContain("Pause");
  });

  it("permet d’éditer une inscription et d’enlever le duo avant départ", () => {
    const markup = renderToStaticMarkup(<CyclocrossPilot initial={{
      teamId, roster: roster.slice(0, 2), now: 1,
      races: [{ id: "one", name: "Essai", start: 10, riders: roster, course: "forest", state: null }],
    }} />);
    expect(markup).toContain("Duo inscrit");
    expect(markup).toContain("Retirer mon duo");
    expect(markup).toContain("Coureur 1");
    expect(markup).toContain("Coureur 2");
    expect(markup).toContain("ACC ");
  });

  it("cumule uniquement les manches terminées et exclut les équipes fictives du général", () => {
    const riders = roster.map(r => r.teamId === teamId ? r : { ...r, teamId: "bot-" + r.teamId });
    const race: CxRace = { id: "a", start: 0, name: "Cross", course: "prairie", riders, state };
    expect(standingsFor([race], false)).toEqual([]);
    const done = { ...race, state: { ...state, riders, tick: CX_TICKS } };
    expect(standingsFor([done], false)).toHaveLength(2);
    const individual = standingsFor([done], false).reduce((sum, item) => sum + item.points, 0);
    expect(standingsFor([race, done, done], true)).toEqual([expect.objectContaining({ teamId, points: individual * 2 })]);
  });
});
