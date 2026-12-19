import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createCxState } from "@/lib/game/cyclocross-engine";
import { practiceField } from "@/lib/game/cyclocross-practice";
import { cxInspectAt, cxOrderLabel, CxRaceSkills } from "./cyclocross-inspect";
import { cxFieldPositions } from "./cyclocross-scene";
import { mergeCxFrame } from "./cyclocross-pilot";

const riders = practiceField();
const initial = createCxState("forest", riders);

describe("CX inspection", () => {
  it("only hits the painted area and cycles through overlapping riders on successive taps", () => {
    const spots = [{ id: "team", x: 120, y: 80, scale: 1 }, { id: "rival", x: 123, y: 76, scale: 1 }];
    expect(cxInspectAt(spots, 20, 90)).toBeUndefined();
    expect(cxInspectAt(spots, 123, 76)).toBe("rival");
    expect(cxInspectAt(spots, 123, 76, "rival")).toBe("team");
    expect(cxInspectAt(spots, 123, 76, "team")).toBeUndefined();
    expect(cxOrderLabel({ ...initial.standings[0], action: "pull" }, 1)).toBe("Rouler");
    expect(cxOrderLabel(initial.standings[0], 0)).toBe("Au départ");
  });

  it("highlights the two relevant ratings among ten for any participant", () => {
    for (const [tick, a, b] of [[6,"TER","RES"], [12,"VAL","MON"], [15,"DES","VAL"], [93,"SPR","ACC"]] as const) {
      const html = renderToStaticMarkup(<CxRaceSkills course="hills" tick={tick} rider={riders[5]} />);
      expect(html.match(/data-terrain=/g)).toHaveLength(10);
      expect(html.match(/data-terrain="true"/g)).toHaveLength(2);
      for (const skill of [a,b]) expect(html).toContain('data-terrain="true">' + skill);
    }
  });

  it("centres a rival group independently of which rider started tracking it", () => {
    const field = initial.standings.map((row, i) => ({ ...row, time: i < 4 ? 0 : i < 8 ? 4 : 7 }));
    for (const index of [4,5,7]) {
      const positions = cxFieldPositions(field, 360, 180, 0, field[index].id, true);
      expect((positions.get(field[4].id)!.x + positions.get(field[7].id)!.x) / 2).toBeCloseTo(180, 5);
    }
  });

  it("updates a live frame without replacing the roster, kits, portraits or race field", () => {
    const teamId = riders[0].teamId;
    const race = { id: "cx", name: "Essai", start: 0, course: initial.course, riders, state: initial };
    const data = { now: 0, teamId, roster: riders.slice(0,4), races: [race], kits: {}, skins: {} };
    const next = { now: 5000, raceId: "cx", teamId, myOrders: {}, frame: {
      tick: 1, news: "Test", standings: initial.standings,
    } };
    const merged = mergeCxFrame(data, next);
    expect(merged.races[0].state?.tick).toBe(1);
    expect(merged.races[0].state?.riders).toBe(initial.riders);
    expect(merged.kits).toBe(data.kits);
    expect(merged.skins).toBe(data.skins);
    expect(merged.roster).toBe(data.roster);
    expect(mergeCxFrame(data, { ...next, teamId: "other" })).toBe(data);
  });
});
