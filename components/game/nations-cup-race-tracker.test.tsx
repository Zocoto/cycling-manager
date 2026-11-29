import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { NationsCupRaceTracker } from "./nations-cup-race-tracker";
import type { NationsCupStoryEvent, NationsCupStoryNation } from "@/lib/game/nations-cup-story";

const events: NationsCupStoryEvent[] = ["Montagne", "Vallons", "Sprint", "Pavés", "Contre-la-montre"].map((name, i) => ({
  slug: `event-${i}`, hrefSlug: `event-${i}-d2-a`, name, status: i === 0 ? "completed" : "planned",
  departureAt: `2026-12-27T${13 + i}:00:00Z`, distanceKm: 50,
}));
const standings: NationsCupStoryNation[] = [
  { countryId: "be", countryCode: "BE", countryName: "Belgique", division: 2, groupCode: "A", uciRank: 1, eventRanks: { "event-0": 2, "event-1": 1 } },
  { countryId: "fr", countryCode: "FR", countryName: "France", division: 2, groupCode: "A", uciRank: 2, eventRanks: { "event-0": 1, "event-1": 2 } },
];
const props = { events, standings, viewerFederation: { countryId: "be", division: 2, groupCode: "A" }, gameYear: 6, nowIso: "2026-12-27T13:15:00Z" };

describe("Nations Cup race tracker", () => {
  it("shows the viewer's current pool, real chase gap and earned share without future results", () => {
    const html = renderToStaticMarkup(<NationsCupRaceTracker {...props} />);
    expect(html).toContain("Après · Montagne");
    expect(html).toContain("Prochaine cible");
    expect(html).toContain("France · 10 pts");
    expect(html).toContain("Prime estimée à ce pointage");
    // D2, second place, one classified profile: 800k × 80% × 1/5.
    expect(html).toContain("128 000 €");
    expect(html).not.toContain("90 pts");
    expect(html).toContain('href="/jeu/resultats/event-0-d2-a/1?replay=1"');
  });
  it("does not display a new prize as already earned in historical S5", () => {
    const html = renderToStaticMarkup(<NationsCupRaceTracker {...props} gameYear={5} />);
    expect(html).not.toContain("Prime estimée à ce pointage");
    expect(html).toContain("Dès la saison 6");
    expect(html).not.toContain("128 000 €");
  });
  it("has no made-up podium before the first departure", () => {
    const html = renderToStaticMarkup(<NationsCupRaceTracker {...props} nowIso="2026-12-27T12:00:00Z" />);
    expect(html).toContain("Le coup d’envoi approche");
    expect(html).toContain("Les premiers résultats de cette poule sont attendus.");
    expect(html).not.toContain("128 000 €");
    expect(html).not.toContain("/jeu/resultats/");
  });
  it("closes a competition with cancelled events without promising another race or replay", () => {
    const html = renderToStaticMarkup(<NationsCupRaceTracker {...props} events={events.map(event => ({ ...event, status: "cancelled" }))} />);
    expect(html).toContain("Compétition clôturée");
    expect(html).toContain("Aucun résultat à afficher.");
    expect(html).not.toContain("/jeu/resultats/");
  });
});
