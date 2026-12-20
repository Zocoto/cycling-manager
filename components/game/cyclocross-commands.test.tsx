import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createCxState } from "@/lib/game/cyclocross-engine";
import { CX_SECTOR_TICKS, CX_TICKS, type CxStanding } from "@/lib/game/cyclocross-types";
import { choose, practiceField, schedule, type Choices } from "./cyclocross-model";
import { RaceRoom } from "./cyclocross-room";
import { CxCommands } from "./cyclocross-commands";

const riders = practiceField();
const [rider, mate, , , opponent, other] = riders;
const initial = createCxState("forest", riders);
const self = initial.standings.find(s => s.id === rider.id)!;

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

  it.each([[0, 30], [2, 20], [5, 5], [6, 30]])("annonce le délai du tronçon en pause au pas %i", (tick, seconds) => {
    const standings = initial.standings.map(s => s.id === rider.id ? { ...s, dropping: true } : s);
    const html = renderToStaticMarkup(<RaceRoom initial={{ ...initial, tick, standings }}
      name="Essai" teamId={rider.teamId} />);
    expect(html).toContain("Tronçon</span> " + seconds + " s");
    expect(html).toContain("Augmente l’effort avant la fin du tronçon.");
    expect(html).not.toContain("Ordres ·");
  });
});
