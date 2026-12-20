import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createCxState } from "@/lib/game/cyclocross-engine";
import { practiceField } from "@/lib/game/cyclocross-practice";
import { CxTrend, cxRemember } from "./cyclocross-trend";

const state = createCxState("forest", practiceField().slice(0, 3));
function frame(tick: number, gap: number) {
  return { tick, standings: state.standings.map((row, i) => ({
    ...row, group: i && gap ? 1 : 0, time: tick * 5 + (i ? gap : 0),
    action: i ? "pull" as const : "solo" as const, effort: i ? 88 : 95,
  })) };
}
function html(frames: ReturnType<typeof cxRemember>, index = 0) {
  return renderToStaticMarkup(<CxTrend history={frames} course="forest" id={state.standings[index].id} />);
}

describe("lecture des écarts en course", () => {
  it("montre les deux côtés de la poursuite avec les consignes appliquées", () => {
    const frames = [frame(12, 3), frame(13, 4)];
    expect(html(frames)).toContain("4,0 s d’avance sur G2");
    expect(html(frames)).toContain("Gain de 1,0 s en 5 s");
    expect(html(frames)).toContain("Solo 95 %");
    expect(html(frames)).toContain("Relais 88 %");
    expect(html(frames, 1)).toContain("4,0 s de retard sur G1");
    expect(html(frames, 1)).toContain("Perte de 1,0 s en 5 s");
  });

  it("annonce la jonction et évite les gains fictifs lors des regroupements", () => {
    const frames = [frame(11, 2), frame(12, 0)];
    expect(html(frames)).toContain("Retour des poursuivants");
    expect(html(frames, 1)).toContain("Retour en tête");
    expect(html(frames)).not.toContain("Gain de");
  });

  it("conserve un seul tronçon, gère un retour de réseau et les doublons", () => {
    let history = cxRemember([], frame(1, 0));
    for (let tick = 2; tick <= 15; tick++) history = cxRemember(history, frame(tick, 3));
    expect(history).toHaveLength(7);
    history = cxRemember(history, frame(17, 5));
    expect(cxRemember(history, frame(17, 5))).toEqual(history);
    expect(html(history)).toContain("Gain de 2,0 s en 10 s");
    expect(html(history)).not.toContain("−5 s");
    expect(html(history.slice(-1))).not.toContain("Gain de");
  });
});
