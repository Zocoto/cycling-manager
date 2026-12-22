import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createCxState } from "@/lib/game/cyclocross-engine";
import { CX_TICKS, type CxRace } from "@/lib/game/cyclocross-types";
import { canAttack, choose, instant, practiceField, preset, reconcileChoices, restoreChoices, schedule, standingsFor, targetsFor, teamOrders } from "./cyclocross-model";
import { CyclocrossPilot, mergeCxFrame } from "./cyclocross-pilot";
import { CxBatchCommands } from "./cyclocross-batch-commands";
import { applyCxBatch } from "./cyclocross-batch";
import { RaceRoom } from "./cyclocross-room";

const roster = practiceField();
const [leader, helper] = roster;
const { teamId } = leader;
const state = createCxState("forest", roster);
const myOrders = { [leader.id]: { action: "manage" as const, effort: 80 } };

describe("Cyclocross privé", () => {
  it("shows two Paris starts, their own entry status and only the latest winner", () => {
    const start = Date.parse("2026-12-22T15:00:00Z");
    const slot: CxRace = {
      id: "day", start, name: "Sous-bois des Fougères", course: "forest", riders: [], state: null,
    };
    const previous = {
      ...slot, id: "previous", start: start - 72000000, riders: roster, state: { ...state, tick: CX_TICKS },
    };
    const evening = { ...slot, id: "evening", start: start + 14400000, riders: roster.slice(0, 4) };
    const rendered = renderToStaticMarkup(<CyclocrossPilot initial={{
      teamId, now: start - 1, roster, races: [previous, slot, evening],
    }} />);
    const menu = rendered.slice(rendered.indexOf("<aside"), rendered.indexOf("</aside>"));
    expect(menu).toContain("16 h");
    expect(menu).toContain("20 h");
    expect(menu).toContain("Résultats");
    expect(menu).toContain(roster.find(r => r.id === previous.state.standings[0].id)!.name);
    expect(menu.match(/Inscrit/g)).toHaveLength(1);
    expect(rendered).not.toContain("Coupe de cyclocross");
    expect(rendered).toContain("Inscrire mon équipe");
  });

  it("keeps the previous result through tick 95 and replaces it on the finish frame only", () => {
    const race: CxRace = { id: "live", name: "Cross", course: "forest", start: 0, riders: roster, state };
    const past = { ...race, id: "past", start: -14400000, state: { ...state, tick: CX_TICKS } };
    const future = { ...race, id: "future", start: 72000000, state: null };
    const data = { teamId, now: 0, roster, races: [past, race, future] };
    const frame = (tick: number) => ({
      teamId, now: tick * 5000, raceId: "live", myOrders: {},
      frame: { tick, news: "Test", standings: state.standings },
    });
    const running = mergeCxFrame(data, frame(95));
    expect(running.races[0]).toBe(past);
    const final = mergeCxFrame(running, frame(96));
    expect(final.races.map(r => r.id)).toEqual(["live", "future"]);
    expect(final.races[1]).toBe(future);
    expect(mergeCxFrame(final, frame(95))).toBe(final);
    expect(mergeCxFrame(final, { ...frame(96), raceId: "past" })).toBe(final);
    expect(mergeCxFrame(data, { ...frame(96), teamId: "other" })).toBe(data);
  });

  it.each([
    [0, "Tour 1/4", "8:00", 0],
    [24, "Tour 2/4", "6:00", 25],
    [48, "Tour 3/4", "4:00", 50],
    [71, "Tour 3/4", "2:05", 73],
    [72, "Dernier tour", "2:00", 75],
    [92, "Dernier tour", "0:20", 95],
    [93, "Sprint final", "0:15", 96],
    [94, "Sprint final", "0:10", 97],
    [95, "Sprint final", "0:05", 98],
    [96, "Arrivée", "0:00", 100],
  ] as const)("situe la course au pas %i, y compris en pause", (tick, label, clock, percent) => {
    const markup = renderToStaticMarkup(<RaceRoom initial={{ ...state, tick }} name="Forêt" teamId={teamId} />);
    expect(markup).toContain('role="progressbar"');
    expect(markup).toContain('aria-valuetext="' + label + ' · ' + percent + ' %"');
    expect(markup).toContain(">" + clock + "</time>");
    expect(markup).not.toContain("Tour 5/");
  });

  it("montre le maillot et les deux sponsors dans les commandes du coureur", () => {
    const html = renderToStaticMarkup(<CyclocrossPilot initial={{
      teamId, roster: roster.slice(0, 4), now: 1,
      kits: { [teamId]: {
        pattern: "hoops", primaryColor: "#556b2f", secondaryColor: "#ffffff", accentColor: "#333333",
        sponsorName: "Kriti Gea", imagePath: "/images/sponsors/kriti-gea/jersey-bold.webp",
        partner: { name: "Soramei", primaryColor: "#fff", accentColor: "#000",
          placement: { xPercent: 50, yPercent: 50, scale: 1, rotationDegrees: 0, colorMode: "original" } },
      } },
      races: [{ id: "one", name: "Essai", start: 0, riders: roster, course: "forest", state, myOrders }],
    }} />);
    const panel = html.split("<section")[1].split("</section>")[0];
    expect(panel).toContain("/images/sponsor-mini/kriti-gea/jersey-bold.webp");
    expect(panel).toContain("Kriti Gea · Soramei");
  });

  it("mémorise le pourcentage par action et coureur, sans écraser un préréglage au retour de l’IA", () => {
    let choices = choose({}, leader.id, 0, "pull", 75);
    choices = choose(choices, helper.id, 0, "pull", 66);
    choices = choose(choices, leader.id, 0, "attack", 95);
    expect(teamOrders(state, teamId, choices)[leader.id]).toEqual({ action: "attack", effort: 95, base: { action: "pull", effort: 75 } });
    choices = choose(choices, leader.id, 0, null);
    expect(teamOrders(state, teamId, choices)).toEqual({ [helper.id]: { action: "pull", effort: 66 } });
    choices = choose(choices, leader.id, 0, "pull");
    expect(teamOrders(state, teamId, choices)[leader.id]).toEqual({ action: "pull", effort: 75 });
    expect(teamOrders(state, teamId, choose(choices, helper.id, 0, "manage", 0))[helper.id].effort).toBe(0);
  });

  it("annule ou conserve les actions jusqu’à leur échéance sans perdre le soutien", () => {
    const duties = choose(choose({}, leader.id, 0, "pull", 79), helper.id, 0, "protect", 73, leader.id);
    const base = { action: "protect", effort: 73, targetId: leader.id } as const;
    const screen = { ...state, standings: state.standings.map(s => s.id === roster[4].id ? { ...s, attacking: true } : s) };
    for (const action of instant) {
      const prepared = preset(duties, helper.id, action, 89);
      expect(teamOrders(screen, teamId, prepared)).toEqual(teamOrders(screen, teamId, duties));
      const target = action === "respond" ? roster[4].id : undefined;
      const queued = choose(prepared, helper.id, 0, action, undefined, target);
      const command = { action, effort: 89, ...(action !== "sprint" && { base }), ...(target && { targetId: target }) };
      expect(teamOrders(screen, teamId, queued)[helper.id]).toEqual(command);
      const cancelled = choose(queued, helper.id, 0, action);
      expect(teamOrders(screen, teamId, cancelled)[helper.id]).toEqual(base);
      expect(teamOrders({ ...screen, tick: 5 }, teamId, queued)[helper.id]).toEqual(action === "sprint" ? base : command);
      expect(teamOrders({ ...screen, tick: 6 }, teamId, queued)[helper.id]).toEqual(base);
      expect(teamOrders(screen, teamId, restoreChoices(screen, teamId, { [helper.id]: command }))[helper.id]).toEqual(command);
    }
  });

  it("ne transmet que le contre ciblé dans le groupe et le retire si la cible disparaît", () => {
    const screen = { ...state, standings: state.standings.map(s => ({ ...s, attacking: true,
      group: s.id === roster[5].id ? 1 : 0 })) };
    const pos = screen.standings.find(s => s.id === leader.id)!;
    pos.attacking = false;
    const ids = targetsFor(screen, pos, teamId, "respond").map(s => s.id);
    expect(ids).toContain(roster[4].id);
    expect(ids).not.toContain(roster[5].id);
    expect(ids).not.toContain(leader.id);
    const unsure = choose({}, leader.id, 0, "respond");
    expect(teamOrders(screen, teamId, unsure)).toEqual({});
    const counter = choose(unsure, leader.id, 2, "respond", undefined, roster[4].id);
    expect(teamOrders({ ...screen, tick: 4 }, teamId, counter)[leader.id]).toMatchObject({ action: "respond", targetId: roster[4].id });
    expect(reconcileChoices({ ...state, tick: 4 }, teamId, counter)[leader.id].once).toBeUndefined();
    expect(canAttack({ ...state, tick: 90 }, pos)).toBe(false);
  });

  it("programme, ajuste ou annule un effort au prochain tronçon sans modifier le rythme actuel", () => {
    const current = choose({}, leader.id, 2, "pull", 64);
    const planned = schedule(schedule(current, leader.id, 2, "solo"), leader.id, 3, "solo", 83);
    expect(teamOrders({ ...state, tick: 5 }, teamId, planned)).toEqual(teamOrders(state, teamId, current));
    const next = { ...state, tick: 6 };
    const expected = { [leader.id]: { action: "solo", effort: 83 } };
    expect(teamOrders(next, teamId, planned)).toEqual(expected);
    expect(teamOrders(next, teamId, restoreChoices(next, teamId, {}, JSON.stringify(planned)))).toEqual(expected);
    expect(teamOrders(next, teamId, schedule(planned, leader.id, 5, null))).toEqual(teamOrders(state, teamId, current));
    const pair = schedule(current, leader.id, 1, "follow", 90, helper.id);
    const split = { ...next, standings: state.standings.map(s => s.id === helper.id ? { ...s, group: 2 } : s) };
    expect(teamOrders(split, teamId, pair)[leader.id].action).toBe("manage");
    expect(reconcileChoices(split, teamId, pair)[leader.id].lostWheel).toBe(helper.id);
  });

  it("restaure le plan d’équipe à la reprise sans répéter une attaque ancienne", () => {
    let plan = choose({}, leader.id, 0, "follow", 76, roster[4].id);
    plan = choose(plan, leader.id, 0, "attack", 97);
    plan = choose(plan, roster[3].id, 0, "pull", 64);
    const orders = teamOrders(state, teamId, plan);
    const saved = JSON.stringify(plan);
    expect(teamOrders(state, teamId, restoreChoices(state, teamId, orders, saved))).toEqual(orders);
    const next = { ...state, tick: 6 };
    const restored = restoreChoices(next, teamId, {}, saved);
    expect(restored[leader.id].efforts.attack).toBe(97);
    expect(teamOrders(next, teamId, restored)).toEqual({
      [leader.id]: { action: "follow", effort: 76, targetId: roster[4].id },
      [roster[3].id]: { action: "pull", effort: 64 },
    });
    expect(restoreChoices(state, teamId, {}, "invalide")).toEqual({});
  });

  it("les trois actions ponctuelles exigent une réserve suffisante", () => {
    const empty = { ...state, standings: state.standings.map(pos => ({ ...pos, kick: 5 })) };
    for (const key of instant) {
      const choices = choose(choose({}, leader.id, 0, "pull", 74), leader.id, 0, key);
      expect(teamOrders(empty, teamId, choices)[leader.id]).toEqual({ action: "pull", effort: 74 });
    }
  });

  it("attend le choix explicite d’une roue, alliée ou adverse, et garde l’effort par action", () => {
    const pending = choose({}, helper.id, 0, "follow", 91);
    expect(teamOrders(state, teamId, pending)[helper.id]).toEqual({ action: "manage", effort: 70 });
    for (const target of [leader, roster[4]]) {
      const chosen = choose(pending, helper.id, 0, "follow", undefined, target.id);
      const adjusted = choose(chosen, helper.id, 0, "follow", 78);
      expect(teamOrders(state, teamId, adjusted)[helper.id]).toEqual({ action: "follow", effort: 78, targetId: target.id });
      expect(teamOrders(state, teamId, choose(adjusted, helper.id, 0, "pull"))[helper.id]).not.toHaveProperty("targetId");
    }
    for (const targetId of [helper.id, "absent"]) {
      const rejected = choose(pending, helper.id, 0, "follow", 75, targetId);
      expect(teamOrders(state, teamId, rejected)[helper.id].action).toBe("manage");
    }
  });

  it("arrête le suivi et le soutien en cas de cassure même si l’écart est inférieur à 3 secondes", () => {
    const split = { ...state, tick: 1, standings: state.standings.map(
      pos => pos.id === leader.id ? { ...pos, group: 0 } : { ...pos, group: 1, time: 1.6 }
    ).sort((a,b) => a.time - b.time) };
    for (const action of ["protect", "follow"] as const) {
      const pair = choose({}, helper.id, split.tick, action, 85, leader.id);
      expect(teamOrders(split, teamId, pair)[helper.id]).toEqual({ action: "manage", effort: 70 });
      const cancelled = reconcileChoices(split, teamId, pair);
      if (action === "follow") expect(cancelled[helper.id].lostWheel).toBe(leader.id);
      expect(teamOrders({ ...state, tick: 2 }, teamId, cancelled)[helper.id].action).toBe("manage");
    }
  });

  it("la protection reste active pendant la préparation de l’attaque et cesse pour le solo ou une autre roue", () => {
    const picker = choose({}, helper.id, 0, "protect");
    expect(teamOrders(state, teamId, picker)[helper.id].action).toBe("manage");
    const invalid = choose(picker, helper.id, 0, "protect", 82, roster[4].id);
    expect(teamOrders(state, teamId, invalid)[helper.id].action).toBe("manage");
    const protect = choose(picker, helper.id, 0, "protect", 82, leader.id);
    const wheel = choose(protect, leader.id, 0, "follow", 80, helper.id);
    expect(teamOrders(state, teamId, wheel)[helper.id].action).toBe("protect");
    const other = choose(protect, leader.id, 0, "follow", 80, roster[2].id);
    expect(teamOrders(state, teamId, other)[helper.id].action).toBe("manage");
    const attack = choose(protect, leader.id, 0, "attack");
    expect(teamOrders(state, teamId, attack)[helper.id].action).toBe("protect");
    const solo = choose(protect, leader.id, 0, "solo");
    expect(teamOrders(state, teamId, solo)[helper.id].action).toBe("manage");
    expect(teamOrders({ ...state, tick: 1 }, teamId, attack)[helper.id]).toEqual({ action: "protect", effort: 82, targetId: leader.id });
  });

  it("montre l’équipe, les écarts et la roue sélectionnée dans le bon groupe à la reprise", () => {
    const standings = state.standings.map(pos => ({
      ...pos, group: pos.id === roster[2].id ? 0 : 1, time: pos.id === roster[2].id ? 0 : 2.8,
      protectedBy: pos.id === leader.id ? helper.id : undefined, gapDelta: -0.3,
    })).sort((a,b) => a.time - b.time);
    const markup = renderToStaticMarkup(<CyclocrossPilot initial={{
      teamId, roster: roster.slice(0, 4), now: 5000,
      races: [{ id: "one", name: "Essai", start: 0, riders: roster, course: "forest",
        state: { ...state, tick: 1, standings },
        myOrders: { [leader.id]: { action: "follow", targetId: helper.id, effort: 78 } } }],
    }} />);
    expect(markup).toContain("Groupes en course");
    expect(markup).toContain("Se rapproche de la tête");
    expect(markup).toContain(" +2,8 s");
    expect(markup).toContain("Dans la roue de " + helper.name);
    // Rider 3 breaks away. The management panel follows road order, while
    // bib numbers and the initially controlled rider remain unchanged.
    const squad = markup.split('aria-label="Mes coureurs"')[1].split("<section")[0];
    const [front, pack] = squad.split('aria-label="G2 · Peloton"');
    expect(front).toContain('aria-label="G1 · Tête"');
    expect(front).toContain("En tête");
    expect(front).toContain(roster[2].name);
    expect(front).toContain(">3</span>");
    expect(front).not.toContain(leader.name);
    expect(pack).toContain(leader.name);
    expect(pack).toContain(helper.name);
    expect(pack).toContain(roster[3].name);
    expect(pack).not.toContain(roster[2].name);
    expect(pack).toContain(" +2,8 s");
    expect(pack).toContain('aria-pressed="true"');
    expect(markup).not.toContain("Vue d’ensemble");
    expect(squad.match(/role="meter"/g)).toHaveLength(8);
    expect(markup.match(/role="meter"/g)).toHaveLength(10);
    expect(markup).toContain("Contre-attaquer");
    expect(markup).toContain("Sprinter");
    expect(markup).not.toContain(">Lancer<");
    expect(markup).not.toContain(">Placer<");
    const options = markup.match(/<select[^>]*>.*?<\/select>/g)?.find(select => select.includes(helper.name));
    expect(options).toContain("Équipier");
    expect(options).toContain(roster[4].teamName);
    expect(options).not.toContain(roster[2].name);
    expect(options).not.toContain(leader.name);
    expect(options).toContain('value="' + helper.id + '" selected');
  });

  it("affiche les réserves du coureur piloté et distingue leurs seuils de l’effort demandé", () => {
    function panel(energy: number, kick?: number) {
      const standings = state.standings.map(s => s.id === leader.id ? { ...s, energy, kick } : s);
      const html = renderToStaticMarkup(<CyclocrossPilot initial={{
        teamId, roster: roster.slice(0, 4), now: 1,
        races: [{ id: "one", name: "Essai", start: 0, riders: roster, course: "forest",
          state: { ...state, standings }, myOrders: { [leader.id]: { action: "pull", effort: 76 } } }],
      }} />);
      return html.split("<section")[1].split("</section>")[0];
    }
    const healthy = panel(63.3, 38.2);
    expect(healthy).toContain('aria-label="Énergie CX"');
    expect(healthy).toContain('aria-label="Réserve d’attaque"');
    expect(healthy).toContain("63 %");
    expect(healthy).toContain("38 %");
    expect(healthy).toContain("76 %");
    expect(panel(20, 6)).not.toContain('data-low="true"');
    expect(panel(19.8, 6).match(/data-low="true"/g)).toHaveLength(1);
    const low = panel(16, 5.9);
    expect(low.match(/data-low="true"/g)).toHaveLength(2);
    expect(low).toContain("Réserve d’attaque insuffisante · 6 % minimum.");
    expect(panel(84).match(/aria-valuenow="84"/g)).toHaveLength(2);
  });

  it("propose uniquement les trois autres équipiers pour la protection", () => {
    const markup = renderToStaticMarkup(<CyclocrossPilot initial={{
      teamId, roster: roster.slice(0, 4), now: 1,
      races: [{ id: "one", name: "Essai", start: 0, riders: roster, course: "forest",
        state: { ...state, standings: state.standings.map(s => s.id === helper.id ? { ...s, protectedBy: leader.id } : s) },
        myOrders: { [leader.id]: { action: "protect", targetId: helper.id, effort: 76 } } }],
    }} />);
    expect(markup).toContain("Protège " + helper.name);
    const options = markup.match(/<select[^>]*>.*?<\/select>/g)?.find(select => select.includes(helper.name));
    expect(options).toContain('value="' + helper.id + '" selected');
    expect(options).toContain(roster[2].name);
    expect(options).toContain(roster[3].name);
    expect(options).not.toContain(leader.name);
    expect(options).not.toContain(roster[4].name);
  });

  it("résume les profils en course et réserve les indices bruts à la gestion et au détail", () => {
    const field = roster.map(r => r.teamId === teamId ? r : { ...r, ter: 99, rel: 98 });
    const markup = renderToStaticMarkup(<CyclocrossPilot initial={{
      teamId, roster: roster.slice(0, 4), now: 1,
      races: [{ id: "one", name: "Essai", start: 0, riders: field, course: "forest", state: createCxState("forest", field) }],
    }} />);
    expect(markup).toContain("Test privé");
    expect(markup).not.toContain("TER 85 · REL 72");
    expect(markup).toContain('aria-label="Aptitudes par terrain"');
    expect(markup).not.toContain("TER 99");
    expect(markup).not.toContain("REL 98");
    expect(markup).not.toContain("Jouer ce secteur");
    expect(markup).not.toContain("Pause");
  });

  it("démarre en pilotage simplifié sans monter les réglages avancés ni proposer de commandes aux spectateurs", () => {
    const render = (team: string, tick = 0) => renderToStaticMarkup(
      <RaceRoom initial={{ ...state, tick }} name="Forêt" teamId={team} />);
    const simple = render(teamId);
    for (const label of ["Pilotage des coureurs", "Manuel", "Protéger", "Accélérer", "Attaquer", "Guide"]) expect(simple).toContain(label);
    expect(simple).not.toContain("Leader suggéré");
    for (const r of roster) expect(simple.includes('aria-label="Piloter ' + r.name + '"')).toBe(r.teamId === teamId);
    expect(simple).not.toContain('type="checkbox"');
    expect(simple).not.toContain('type="range"');
    expect(render("spectateur")).not.toContain("Pilotage des coureurs");
    expect(render(teamId, CX_TICKS)).not.toContain("Pilotage des coureurs");
  });

  it("réserve la sélection groupée à mes coureurs et conserve le pilotage individuel lors d’une reprise", () => {
    const race: CxRace = { id: "one", name: "Essai", start: 0, riders: roster, course: "forest", state, myOrders };
    const markup = renderToStaticMarkup(<RaceRoom initial={state} name="Forêt" teamId={teamId}
      live={{ race, request: async () => {}, now: () => 0 }} />);
    expect(markup).toContain("Toute l’équipe");
    expect(markup).toContain("Consignes groupées · 0/4");
    expect(markup.match(/type="checkbox"/g)).toHaveLength(5);
    for (const rider of roster) {
      expect(markup.includes('aria-label="Sélectionner ' + rider.name + '"')).toBe(rider.teamId === teamId);
    }
    expect(markup).toContain('aria-label="Aptitudes par terrain"');
  });

  it("affiche une jauge pour deux relayeurs et distingue leur consigne prévue de leur effort actuel", () => {
    const ids = [leader.id, helper.id];
    const relay = applyCxBatch(state, teamId, {}, ids, { action: "pull", effort: 80 });
    const choices = applyCxBatch(state, teamId, relay, ids, { action: "manage", effort: 70, planned: true });
    const render = (split: boolean) => renderToStaticMarkup(<CxBatchCommands
      state={split ? { ...state, standings: state.standings.map(s => s.id === helper.id ? { ...s, group: 1 } : s) } : state}
      teamId={teamId} ids={ids} choices={choices} onChange={() => {}} onClear={() => {}} clock={null} />);
    const markup = render(false);
    expect(markup).toContain("2 coureurs sélectionnés");
    expect(markup.match(/type="range"/g)).toHaveLength(1);
    expect(markup).toMatch(/aria-label="Effort groupé · Relayer"[^>]+value="80"/);
    expect(markup).toContain("→ Bourbier · Garder position 70 %");
    expect(markup).not.toContain('aria-label="Protéger"');
    expect(render(true)).toContain("Chacun relaie dans son groupe.");
  });

  it("annonce les notes du prochain passage et distingue les deux versants du talus", () => {
    const field = roster.map(r => r === leader ? { ...r, hills: 82, mountain: 73, downhill: 86 } : r);
    const cross = createCxState("hills", field);
    const screen = (tick: number) => renderToStaticMarkup(<CyclocrossPilot initial={{
      teamId, roster: field.slice(0, 4), now: tick * 5000,
      races: [{ id: "one", name: "Essai", start: 0, riders: field, course: "hills", state: { ...cross, tick } }],
    }} />);
    const uphill = screen(12);
    const [active, next] = uphill.split('aria-label="Passage actuel"')[1].split('aria-label="Prochain passage"');
    expect(uphill).toContain('aria-current="true">▸ Talus<small>Montée +11 %');
    expect(active).toContain("Talus");
    expect(active).toContain("/100");
    expect(next).toContain("Relances");
    expect(next).toContain("/100");
    const downhill = screen(15);
    expect(downhill).toContain('aria-current="true">▸ Talus<small>Descente −11 %');
    expect(downhill.split('aria-label="Prochain passage"')[1]).toContain("Relances");
    expect(screen(18).split('aria-label="Prochain passage"')[1]).toContain("Prairie");
    expect(screen(CX_TICKS - 4)).not.toContain('aria-label="Prochain passage"');
    const sprint = screen(CX_TICKS - 3);
    expect(sprint).toContain('aria-current="true">▸ Relances<small>Sprint');
    expect(sprint).not.toContain('aria-label="Prochain passage"');
  });

  it.each([2, 3, 4])("permet de modifier ou retirer une équipe de %i coureurs avant le départ", size => {
    const markup = renderToStaticMarkup(<CyclocrossPilot initial={{
      teamId, roster: roster.slice(0, 4), now: 1,
      races: [{ id: "one", name: "Essai", start: 10, riders: roster.slice(0, size), course: "forest", state: null }],
    }} />);
    expect(markup).toContain("Équipe inscrite");
    expect(markup).toContain("Retirer mon équipe");
    expect(markup).toContain("Coureur " + size);
    expect(markup).not.toContain("Coureur " + (size + 1));
    expect(markup).toContain("ACC ");
  });

  it("cumule uniquement les manches terminées et exclut les équipes fictives du général", () => {
    const riders = roster.map(r => r.teamId === teamId ? r : { ...r, teamId: "bot-" + r.teamId });
    const race: CxRace = { id: "a", start: 0, name: "Cross", course: "prairie", riders, state };
    expect(standingsFor([race], false)).toEqual([]);
    const done = { ...race, state: { ...state, riders, tick: CX_TICKS } };
    expect(standingsFor([done], false)).toHaveLength(4);
    const individual = standingsFor([done], false).reduce((sum, item) => sum + item.points, 0);
    expect(standingsFor([race, done, done], true)).toEqual([expect.objectContaining({ teamId, points: individual * 2 })]);
  });
});
