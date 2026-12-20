import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createCxState } from "@/lib/game/cyclocross-engine";
import { cxGroups } from "@/lib/game/cyclocross-groups";
import { practiceField } from "@/lib/game/cyclocross-practice";
import { cxGap, cxGroupEffort, GroupGaps } from "./cyclocross-gaps";
import { cxTags } from "./cyclocross-scene";

const field = practiceField();
const own = field.slice(0, 4);
const grid = createCxState("forest", field).standings;

function render(times: number[], focus?: number, interactive = false) {
  const groups = cxGroups(times.map((time, i) => ({
    ...grid[i], id: field[i].id, time, group: times.indexOf(time), gapDelta: i % 2 ? -0.3 : 0.1,
  })));
  return renderToStaticMarkup(<GroupGaps groups={groups} own={own} focusedId={field[focus ?? -1]?.id}
    onFocusGroup={interactive ? () => {} : undefined} />);
}

describe("Écarts des groupes CX", () => {
  it("affiche les secondes au dixième, y compris au-delà de 100 s", () => {
    expect(cxGap(4)).toBe(" +4,0 s");
    expect(cxGap(4.15)).toBe(" +4,2 s");
    const html = render([0, 123.49, 256.8]);
    expect(html).toContain(" +123,5 s");
    expect(html).toContain(" +133,3 s");
    expect(html).toContain(" +256,8 s");
  });

  it("écarte l'effort solitaire du rythme collectif, et affiche uniquement les efforts appliqués", () => {
    const groups = cxGroups([
      { ...grid[0], group: 0, effort: 99, action: "solo" },
      { ...grid[1], group: 0, effort: 80, appliedEffort: 71, action: "pull" },
      { ...grid[2], group: 1, time: 4, effort: 93, action: "solo" },
      { ...grid[3], group: 1, time: 4, effort: 79, action: "manage" },
      { ...grid[4], group: 2, time: 7, effort: 88, action: "solo" },
    ]);
    expect(groups.map(cxGroupEffort)).toEqual([
      { effort: 71, relay: true }, { effort: 79, relay: false, source: "group" }, { effort: 88, relay: false, source: "solo" },
    ]);
    const html = renderToStaticMarkup(<GroupGaps groups={groups} own={own} />);
    expect(html).toContain(">Solo<");
    expect(html).toContain(">Groupe<");
    expect(html).not.toContain("99 %");
  });

  it("compte les alertes actives de tous les groupes, y compris les groupes hors écran", () => {
    const groups = cxGroups(grid.slice(0, 7).map((row, i) => ({
      ...row, group: i, time: 3 * i, attacking: i === 1 || i === 5, dropping: i === 4,
    })));
    const html = renderToStaticMarkup(<GroupGaps groups={groups} own={own} />);
    expect(html).toContain("Attaque en cours<b>2</b>");
    expect(html).toContain("En difficulté<b>1</b>");
    expect(html.match(/<li /g)).toHaveLength(7);
  });

  it("affiche le relais le plus appuyé du peloton, en ignorant les attaques et le sprint", () => {
    const groups = cxGroups([
      { ...grid[0], effort: 100, action: "attack" },
      { ...grid[1], effort: 68, action: "pull" },
      { ...grid[2], effort: 95, action: "pull" },
      { ...grid[3], effort: 99, action: "sprint" },
    ]);
    expect(cxGroupEffort(groups[0])).toEqual({ effort: 95, relay: true });
    const html = renderToStaticMarkup(<GroupGaps groups={groups} own={own} />);
    expect(html).toContain('data-relay="true"');
    expect(html).toContain('data-intensity="high"');
    expect(html).toContain(">Relais<");
    expect(html).toContain("95 %");
    expect(html).not.toContain("100 %");
  });

  it("isole le rythme de chaque groupe et ne confond pas un effort individuel avec un relais", () => {
    const groups = cxGroups([
      { ...grid[0], group: 0, effort: 98, action: "attack" },
      { ...grid[1], group: 1, time: 3, effort: 74, action: "manage" },
      { ...grid[2], group: 1, time: 3.2, effort: 100, action: "sprint" },
      { ...grid[3], group: 1, time: 3.4, effort: 0, action: "pull" },
      { ...grid[4], group: 2, time: 9, effort: 84, action: "pull" },
    ]);
    expect(groups.map(cxGroupEffort)).toEqual([
      { effort: 98, relay: false }, { effort: 74, relay: false }, { effort: 84, relay: true },
    ]);
    const html = renderToStaticMarkup(<GroupGaps groups={groups} own={own} />);
    expect(html.match(/aria-label="Rythme"/g)).toHaveLength(3);
    expect(html.match(/data-relay="true"/g)).toHaveLength(1);
    expect(html.match(/data-relay="false"/g)).toHaveLength(2);
    expect(html).toContain('data-intensity="medium"');
    expect(html).toContain(" +6,0 s");
    expect(html).toContain(" +9,0 s");
  });

  it("n'invente aucun effort sur la grille de départ", () => {
    const groups = cxGroups(grid);
    expect(cxGroupEffort(groups[0])).toEqual({ effort: 0, relay: false });
    const html = renderToStaticMarkup(<GroupGaps groups={groups} own={own} />);
    expect(html).toContain(">—</span>");
    expect(html).not.toContain("0 %");
  });

  it("affiche un seul peloton compact avec les quatre dossards maison", () => {
    const html = render([0, 0, 0, 0, 0], 2);
    expect(html).toContain('aria-label="Groupes en course"');
    expect(html).toContain("Peloton");
    expect(html).toContain('aria-label="5 coureurs"');
    expect(html).toContain("En tête");
    expect(html).toContain('data-single="true"');
    expect(html).not.toContain("Écart avec");
    expect(html).not.toContain("<button");
    expect(html).not.toContain("<section");
    expect(html).toContain('data-tracked="true"');
    for (const color of cxTags) expect(html).toContain(color);
  });

  it("distingue l’intervalle avec le groupe précédent du retard sur la tête et sa tendance", () => {
    const html = render([0, 2.8, 7, 7]);
    expect(html).toContain('aria-label="Écart avec le groupe précédent"');
    expect(html).toContain('aria-label="Écart avec la tête"');
    expect(html).toContain(">Tête<");
    const [, third, second, first] = html.split("<li ");
    expect(first).toContain('aria-label="1 coureur"');
    expect(first).not.toContain("Perd du terrain");
    expect(first).not.toContain("Écart avec");
    expect(second).toContain('aria-label="Se rapproche de la tête"');
    expect(second.match(/ \+2,8 s/g)).toHaveLength(2);
    expect(third.split("Écart avec la tête")[0]).toContain(" +4,2 s");
    expect(third.split("Écart avec la tête").at(-1)).toContain(" +7,0 s");
    expect(third).toContain('aria-label="Perd du terrain"');
  });

  it.each([undefined, 0, 4, 7])("ordonne tous les groupes de l'arrière à gauche vers la tête à droite, suivi %s", focus => {
    const html = render([0, 2, 5, 9, 14, 20, 27, 35], focus);
    const cards = html.split("<li ").slice(1);
    expect(cards).toHaveLength(8);
    cards.forEach((card, i) => {
      expect(card).toContain(">G" + (8 - i) + "</b>");
      expect(card.includes('aria-current="true"')).toBe(7 - i === focus);
    });
    expect(cards[0]).toContain(" +8,0 s");
    expect(cards[0]).toContain(" +35,0 s");
    expect(cards[7]).toContain("En tête");
    expect(html.match(/aria-label="Écart avec le groupe précédent"/g)).toHaveLength(7);
  });

  it("ne réserve aucun espace sans participants", () => {
    expect(render([])).toBe("");
  });

  it("propose une caméra par groupe visible, même pour les adversaires seuls", () => {
    const html = render([0, 1, 2, 3, 4, 5, 6], 5, true);
    const cards = html.split("<li ").slice(1);
    expect(cards).toHaveLength(7);
    for (const [i, card] of cards.entries()) {
      expect(card.match(/<button/g)).toHaveLength(1);
      expect(card).toContain('aria-label="Voir le groupe G' + (7 - i) + '"');
    }
    expect(cards[1]).toContain('aria-current="true"');
    expect(cards[1]).not.toContain('data-tracked="true"');
    expect(render([0, 0, 0], undefined, true)).toContain('aria-label="Voir le groupe G1"');
  });
});
