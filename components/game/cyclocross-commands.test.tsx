import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createCxState, stepCx } from "@/lib/game/cyclocross-engine";
import { CX_SECTOR_TICKS, CX_TICKS, type CxStanding } from "@/lib/game/cyclocross-types";
import { choose, practiceField, schedule, type Choices } from "./cyclocross-model";
import { RaceRoom } from "./cyclocross-room";
import { CxCommands } from "./cyclocross-commands";

const riders = practiceField();
const [rider, mate, , , opponent, other] = riders;
const initial = createCxState("forest", riders);
const self = initial.standings.find(s => s.id === rider.id)!;
const manual = {
  race: { id: "one", name: "Essai", start: 0, riders, course: initial.course, state: initial,
    myOrders: { [rider.id]: { action: "manage" as const, effort: 80 } } },
  request: async () => {}, now: () => 0,
};

function commands(tick: number, choices: Choices = {}, status: Partial<CxStanding> = {}) {
  const pos = { ...self, ...status };
  const standings = initial.standings.map(row => {
    if (row.id === self.id) return pos;
    if (row.id === opponent.id || row.id === mate.id) return { ...row, attacking: true };
    if (row.id === other.id) return { ...row, attacking: true, group: 2 };
    return row;
  });
  return renderToStaticMarkup(<CxCommands state={{ ...initial, tick, standings }}
    pos={pos} rider={rider} choices={choices} clock={null} onChange={() => {}} />);
}

function button(html: string, label: string) {
  return html.match(/<button[^>]*>.*?<\/button>/g)?.find(b => b.includes('aria-label="' + label + '"'));
}

describe("Pilotage de la manche de cyclocross", () => {
  it("affiche les huit gestes avec une légende accessible et une silhouette originale", () => {
    const html = commands(0);
    for (const label of ["Garder position", "Relayer", "Effort solitaire", "Suivre", "Protéger",
      "Attaquer", "Contre-attaquer", "Sprinter"]) {
      expect(button(html, label)).toContain("<svg");
      expect(button(html, label)).toContain('aria-hidden="true"');
    }
    expect(html).toContain('aria-label="Consigne continue"');
    expect(html).toContain('aria-label="Action ponctuelle"');
  });

  it("propose uniquement les attaques du groupe et attend la cible explicite", () => {
    const picking = choose({}, self.id, 0, "respond");
    const html = commands(0, picking);
    const options = html.match(/<select[^>]*>.*?<\/select>/)?.[0];
    expect(options).toContain(opponent.name);
    expect(options).toContain(mate.name);
    expect(options).not.toContain(other.name);
    expect(options).not.toContain(rider.name);
    expect(html).toContain("Choisis l’attaquant à contrer.");
    const targeted = commands(0, choose(picking, self.id, 0, "respond", undefined, opponent.id));
    expect(targeted).toContain('value="' + opponent.id + '" selected');
    expect(targeted).toContain("Contre prévu");
  });

  it("distingue la consigne continue actuelle, celle du prochain tronçon et le déclenchement de l’attaque", () => {
    const current = choose({}, self.id, 1, "pull", 79);
    const future = schedule(current, self.id, 1, "solo", 90);
    const html = commands(1, choose(future, self.id, 1, "attack", 85));
    expect(button(html, "Relayer")).toContain('aria-pressed="true"');
    expect(button(html, "Effort solitaire")).toContain('aria-pressed="false"');
    expect(html).toContain("Bourbier · Effort solitaire 90 %");
    expect(html).toContain("Départ à la fin du prochain tronçon.");
    expect(html).toContain("Annuler la prochaine consigne");
    expect(html).toContain("Annuler l’action ponctuelle");
  });

  it("explique quand un relais peut être partagé, y compris entre équipes", () => {
    const weak = commands(1, choose({}, self.id, 1, "pull", 49));
    const active = commands(1, choose({}, self.id, 1, "pull", 50));
    expect(weak).toContain("Relais non partagé · 50 % d’effort minimum.");
    expect(active).toContain("même entre équipes.");
    expect(active).not.toContain("Relais non partagé");
  });

  it("affiche le coût réel du solo et prévient avant que la puissance ne soit bridée", () => {
    const tick = 48;
    const status = { energy: 12, action: "attack", effort: 90 } as const;
    const state = { ...initial, tick, standings: initial.standings.map(s => s.id === self.id ? { ...s, ...status } : s) };
    const result = stepCx(state, { [self.id]: { action: "solo", effort: 100 } });
    const cost = status.energy - result.standings.find(s => s.id === self.id)!.energy;
    const plan = choose({}, self.id, tick, "solo", 100);
    const html = commands(tick, plan, status);
    expect(html).toContain("−" + cost.toFixed(1).replace(".", ",") + " d’énergie / 5 s.");
    expect(html).toContain("Encore ≈ 15 s à ce rythme.");
    expect(html).toContain("Réduis l’effort pour tenir.");
    expect(commands(tick, choose({}, self.id, tick, "solo", 60), status)).not.toContain("Réduis l’effort");
  });

  it("évite les fausses alertes si l’arrivée ou la consigne suivante précède l’épuisement", () => {
    const plan = choose({}, self.id, 0, "solo", 100);
    const energy = { energy: 12 };
    expect(commands(CX_TICKS - 2, plan, energy)).not.toContain("Encore ≈");
    const queued = schedule(plan, self.id, 5, "manage", 60);
    expect(commands(5, queued, energy)).not.toContain("Encore ≈");
    expect(commands(5, plan, { energy: 0 })).not.toContain("Encore ≈");
    expect(commands(5, choose({}, self.id, 5, "pull", 100), energy)).not.toContain("d’énergie /");
  });

  it("affiche la coopération du groupe et uniquement l’économie du coureur sélectionné", () => {
    function panel(selected: Partial<CxStanding>, separate = false) {
      const standings = initial.standings.map(row => {
        if (row.id === self.id) return { ...row, ...selected };
        if (row.id !== opponent.id && row.id !== other.id) return row;
        return { ...row, action: "pull" as const, effort: 88, relayCount: 2, relayTeams: 1, relaySaving: 24,
          group: separate ? 1 : 0, time: separate ? 3 : 0 };
      }).sort((a, b) => a.time - b.time);
      return renderToStaticMarkup(<RaceRoom initial={{ ...initial, tick: 2, standings }}
        name="Essai" teamId={rider.teamId} live={manual} />).split("<section")[1].split("</section>")[0];
    }
    const joined = panel({ action: "pull", effort: 80, relayCount: 3, relayTeams: 2, relaySaving: 32 });
    expect(joined).toContain("3 relayeurs · 2 équipes");
    expect(joined).toContain("Coût du relais −32 %");
    expect(joined).not.toContain("−24 %");
    const resting = panel({ action: "manage" });
    expect(resting).toContain("2 relayeurs · 1 équipe");
    expect(resting).not.toContain("Coût du relais");
    expect(panel({ action: "solo" }, true)).not.toContain("relayeurs");
    expect(panel({ action: "pull", effort: 80 }, true)).not.toContain("Coût du relais");
  });

  it("verrouille le contre durant sa propre attaque et le sprint à son déclenchement", () => {
    const ongoing = commands(CX_SECTOR_TICKS, {}, { attacking: true });
    expect(button(ongoing, "Contre-attaquer")).toContain("disabled");
    expect(button(ongoing, "Attaquer")).toContain("disabled");
    expect(button(ongoing, "Sprinter")).not.toContain("disabled");
    const last = commands(2 * CX_SECTOR_TICKS - 1, {}, { attacking: true });
    expect(button(last, "Sprinter")).toContain("disabled");
    const final = commands(CX_TICKS - 1);
    expect(final).not.toContain("Prochain tronçon");
    expect(button(final, "Attaquer")).toContain("disabled");
    expect(button(final, "Sprinter")).not.toContain("disabled");
  });

  it.each([[0, 30], [2, 20], [5, 5], [6, 30]])("annonce le délai du tronçon en manuel au pas %i", (tick, seconds) => {
    const standings = initial.standings.map(s => s.id === rider.id ? { ...s, dropping: true } : s);
    const html = renderToStaticMarkup(<RaceRoom initial={{ ...initial, tick, standings }}
      name="Essai" teamId={rider.teamId} live={manual} />);
    expect(html).toContain("Tronçon</span> " + seconds + " s");
    expect(html).toContain("Augmente l’effort avant la fin du tronçon.");
    expect(html).not.toContain("Ordres ·");
  });
});
