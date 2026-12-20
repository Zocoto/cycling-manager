import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createCxState } from "@/lib/game/cyclocross-engine";
import { cxSectorIndex, cxSectorProfiles, cxSectorScore } from "@/lib/game/cyclocross-terrain";
import { practiceField } from "@/lib/game/cyclocross-practice";
import { getRiderRatingColorClasses } from "@/lib/game/rider-rating-colors";
import { CxSectorDetails, CxTerrainRating } from "./cyclocross-rating";
import { TerrainPreview } from "./cyclocross-terrain-preview";
import { cxHeadsToPanel, cxInspectAt, cxOrderLabel, CxInspector, CxRaceSkills } from "./cyclocross-inspect";
import { cxFieldPositions } from "./cyclocross-scene";
import { mergeCxFrame } from "./cyclocross-pilot";

const riders = practiceField();
const initial = createCxState("forest", riders);

describe("CX inspection", () => {
  it("switches immediately on a lateral sweep and only protects a path towards the ratings", () => {
    const panel = { left: 250, right: 730, bottom: 80 };
    const spots = [5, 8, 11].map((id, i) => ({ id: String(id), x: 300 + 33 * i, y: 170, scale: 1 }));
    const seen: string[] = [];
    for (let x = 300; x <= 366; x += 3) {
      expect(cxHeadsToPanel({ x: x - 3, y: 170 }, { x, y: 170 }, panel)).toBe(false);
      const id = cxInspectAt(spots, x, 170);
      if (id && id !== seen.at(-1)) seen.push(id);
    }
    expect(seen).toEqual(["5", "8", "11"]);
    expect(cxHeadsToPanel(spots[0], { x: 345, y: 135 }, panel)).toBe(true);
    expect(cxHeadsToPanel(spots[0], { x: 282, y: 161 }, panel)).toBe(false);
    expect(cxHeadsToPanel(spots[0], { x: 312, y: 177 }, panel)).toBe(false);
  });

  it("only hits the painted area and cycles through overlapping riders on successive taps", () => {
    const spots = [{ id: "team", x: 120, y: 80, scale: 1 }, { id: "rival", x: 123, y: 76, scale: 1 }];
    expect(cxInspectAt(spots, 20, 90)).toBeUndefined();
    expect(cxInspectAt(spots, 123, 76)).toBe("rival");
    expect(cxInspectAt(spots, 123, 76, "rival")).toBe("team");
    expect(cxInspectAt(spots, 123, 76, "team")).toBeUndefined();
    expect(cxOrderLabel({ ...initial.standings[0], action: "pull" }, 1)).toBe("Relayer");
    expect(cxOrderLabel({ ...initial.standings[0], action: "solo" }, 1)).toBe("Effort solitaire");
    expect(cxOrderLabel({ ...initial.standings[0], action: "respond" }, 1)).toBe("Contre-attaquer");
    expect(cxOrderLabel(initial.standings[0], 0)).toBe("Au départ");
  });

  it("targets the marked rider directly on a nameplate and dismisses a pinned tip on a second tap", () => {
    const tags = [{ id: "attacker", x: 65, y: 51, width: 70 }, { id: "other", x: 140, y: 51, width: 70 }];
    const spots = [{ id: "other", x: 94, y: 68, scale: 1 }];
    expect(cxInspectAt(spots, 92, 54, undefined, tags)).toBe("attacker");
    expect(cxInspectAt(spots, 92, 54, "attacker", tags)).toBeUndefined();
    expect(cxInspectAt(spots, 110, 54, "attacker", tags)).toBe("other");
  });

  it("announces both response windows and the current effort to keyboard users", () => {
    const standings = [
      { ...initial.standings[0], attacking: true, effort: 85, appliedEffort: 72 },
      { ...initial.standings[1], dropping: true, effort: 5 },
      { ...initial.standings[2], action: "attack" as const, effort: 90 },
    ];
    const html = renderToStaticMarkup(<CxInspector inspection={{ current: { spots: [] } }}
      standings={standings} riders={riders} tick={7} course="forest" highlight={() => {}} />);
    expect(html).toContain("72 % · Attaque en cours");
    expect(html).toContain("5 % · En difficulté");
    expect(html.match(/Attaque en cours/g)).toHaveLength(1);
    expect(html).not.toContain("85 %");
  });

  it.each(["forest", "prairie", "hills"] as const)("shows the same four weighted scores on the rider and inspector for %s", course => {
    const parts = cxSectorProfiles(course);
    expect(parts.map(p => p.label)).toEqual(["Prairie", "Bourbier", "Talus", "Relances"]);
    for (const rider of [riders[0], riders[5]]) for (const tick of [0, 6, 12, 15, 18, 23, 24, 89, 90, 93, 95]) {
      const current = cxSectorIndex(tick);
      const html = renderToStaticMarkup(<CxRaceSkills course={course} tick={tick} rider={rider} />);
      const controls = renderToStaticMarkup(<TerrainPreview rider={rider} course={course} tick={tick}
        own={[rider]} onSelect={() => {}} />);
      expect(html.match(/aria-expanded="false"/g)).toHaveLength(4);
      expect(controls.match(/aria-expanded="false"/g)).toHaveLength(4);
      expect(html.match(/aria-current="true"/g)).toHaveLength(1);
      const buttons = html.split("<button ").slice(1);
      const cards = controls.split('data-current="').slice(1);
      parts.forEach((part, i) => {
        const score = cxSectorScore(rider, course, part).toFixed(1).replace(".", ",");
        expect(buttons[i]).toContain(">" + part.label + "</span><b ");
        expect(buttons[i]).toContain(">" + score + "</b>");
        expect(buttons[i]).toContain(getRiderRatingColorClasses(Number(score.replace(",", "."))));
        expect(buttons[i].includes('aria-current="true"')).toBe(i === current);
        expect(cards[i]).toContain(">" + part.label + "</span><b ");
        expect(cards[i]).toContain(">" + score + "<span>/100</span></b>");
        expect(cards[i].includes("Passage actuel")).toBe(i === current);
        expect(cards[i].includes("Prochain passage")).toBe(tick < 90 && i === (current + 1) % 4);
      });
      expect(html).not.toContain("TER");
    }
  });

  it("preserves the two slopes and the final sprint inside the corresponding details", () => {
    const parts = cxSectorProfiles("hills");
    const details = parts.map(part => renderToStaticMarkup(<CxSectorDetails rider={riders[0]} course="hills" part={part} />));
    expect(details[0]).toBe("");
    expect(details[1]).toBe("");
    expect(details[2]).toContain("Montée +11 % · 15 s");
    expect(details[2]).toContain("Descente −11 % · 15 s");
    expect(details[3]).toContain("Sprint final");
  });

  it.each([[79.94, "79,9", "bg-[#2F7650]"], [79.96, "80,0", "bg-[#F2B94B]"],
    [85, "85,0", "bg-[#E58A3F]"], [91, "91,0", "bg-[#C84E47]"]] as const)(
    "uses the normal CS palette for the rounded terrain score %s", (value, label, colour) => {
      const rider = { ...riders[0], ter: value, flat: value, rel: value, sprint: value };
      for (const scale of [true, false]) {
        const html = renderToStaticMarkup(<CxTerrainRating rider={rider} course="prairie"
          part={cxSectorProfiles("prairie")[0]} scale={scale} />);
        expect(html).toContain(label);
        expect(html).toContain(colour);
        expect(html.includes("/100")).toBe(scale);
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
