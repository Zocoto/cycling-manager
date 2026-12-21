import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { RaceGroupSnapshot, RiderSimulationInput, StageSimulationResult } from "@/lib/game/race-simulation";
import { createDemoSimulationInput } from "@/lib/game/race-simulation-demo";
import { RaceGapLine, buildLiveClassificationRows, getGroupScreenPosition, getVisibleRiderIds } from "./race-live-lab";

const template = createDemoSimulationInput("collines-ardennes", "group-list-test").riders[0];
const riders = new Map<string, RiderSimulationInput>(["other-1", "own-2", "other-2", "own-1"].map(id => [id, {
  ...template, id, name: id, teamId: "national-team", teamName: "Sélection nationale",
}]));
const group = (id: string, riderIds: string[], gap = 0): RaceGroupSnapshot => ({
  id, label: id, type: gap ? "chase" : "breakaway", riderIds,
  gapToLeaderSeconds: gap, averageEnergy: 65,
});
const displayedIds = (markup: string) => [...markup.matchAll(/data-race-group-rider="([^"]+)"/g)].map(match => match[1]);

describe("group membership lists", () => {
  it("prioritizes only owned rider IDs, even when everyone wears the same national jersey", () => {
    const groups = [group("head", ["other-1", "own-2", "other-2", "own-1"])];
    const markup = renderToStaticMarkup(<RaceGapLine groups={groups} riderById={riders} ownRiderIds={new Set(["own-1", "own-2"])} />);
    expect(displayedIds(markup)).toEqual(["own-2", "own-1", "other-1", "other-2"]);
    expect(markup.match(/data-race-group-own-rider="true"/g)).toHaveLength(2);
    expect(groups[0].riderIds).toEqual(["other-1", "own-2", "other-2", "own-1"]);
  });
  it("does not reorder groups or provisional/official ranks to favor the viewer", () => {
    const groups = [group("head", ["other-1", "own-2"]), group("chase", ["other-2", "own-1"], 45)];
    const markup = renderToStaticMarkup(<RaceGapLine groups={groups} riderById={riders} ownRiderIds={new Set(["own-1", "own-2"])} />);
    expect(displayedIds(markup)).toEqual(["own-2", "other-1", "own-1", "other-2"]);
    const snapshot = { segmentNumber: 1, completedDistanceKm: 15, groups, incidents: [], abandonments: [], commentary: [] };
    expect(buildLiveClassificationRows({ snapshot, officialResults: [], isRaceFinished: false }).map(row => row.riderId))
      .toEqual(["other-1", "own-2", "other-2", "own-1"]);
    const officialResults: StageSimulationResult["results"] = ["other-2", "own-1", "other-1", "own-2"].map((riderId, i) => ({
      riderId, rank: i + 1, status: "finished", elapsedTimeSeconds: 1000 + i,
      gapToWinnerSeconds: i, energyAfter: 40, injury: null, abandonment: null,
    }));
    expect(buildLiveClassificationRows({ snapshot, officialResults, isRaceFinished: true }).map(row => row.riderId))
      .toEqual(["other-2", "own-1", "other-1", "own-2"]);
  });
  it("shows a complete rider and sponsor name, with bounded pages even for a big peloton", () => {
    const ids = Array.from({ length: 144 }, (_, i) => String(i));
    const riderById = new Map(ids.map(id => [id, {
      ...template, id, name: "Jean-Baptiste Van den Broeck", teamName: "Abbaye du Lion – Uhuru Baobab Capital",
    }]));
    const peloton = { ...group("P", ids), type: "peloton" as const };
    const html = renderToStaticMarkup(<RaceGapLine groups={[peloton]} riderById={riderById} ownRiderIds={new Set(["143"])} />);
    expect(displayedIds(html)).toEqual(["143", ...ids.slice(0, 14)]);
    expect(html).toContain("Jean-Baptiste Van den Broeck");
    expect(html).toContain("Abbaye du Lion – Uhuru Baobab Capital");
    expect(html).toContain("Coureurs suivants");
    expect(html).toContain("1–15 / 144");
  });
  it("draws the riders on the front only once and within their own formation", () => {
    const roster = new Map(riders);
    roster.set("other-2", { ...roster.get("other-2")!, role: "domestique" });
    roster.set("own-1", { ...roster.get("own-1")!, role: "leader" });
    expect(getVisibleRiderIds({
      group: { ...group("P", ["own-1", "other-2", "own-2"]), type: "peloton" },
      riderById: roster, priorityRiderIds: ["other-1", "own-2", "own-2"],
      chasing: true, incidents: [], maximumVisibleRiders: 2,
    })).toEqual(["own-2", "other-2"]);
  });
  it("keeps six formations separated even when several share the same displayed gap", () => {
    const groups = [0, 2, 2, 3, 3, 220].map((gap, i) => group(String(i), ["a", "b", "c"], gap));
    const xs = groups.map(g => getGroupScreenPosition(g, groups));
    expect(xs[0]).toBeLessThan(100);
    expect(xs.at(-1)).toBeGreaterThan(0);
    for (let i = 1; i < xs.length; i++) expect(xs[i - 1] - xs[i]).toBeGreaterThan(12);
  });
  it("keeps spectator order and tolerates riders missing from an old replay", () => {
    const groups = [group("head", ["other-2", "missing", "own-1", "other-1"])];
    expect(displayedIds(renderToStaticMarkup(<RaceGapLine groups={groups} riderById={riders} />)))
      .toEqual(["other-2", "own-1", "other-1"]);
  });
});
