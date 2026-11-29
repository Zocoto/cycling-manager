import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { NationsCupEventTabs } from "./nations-cup-event-tabs";

describe("NationsCupEventTabs", () => {
  it("présente le programme des Jeux sans reprendre les cinq profils Nations Cup", () => {
    const markup = renderToStaticMarkup(<NationsCupEventTabs olympic events={[
      { id:"quad-road",slug:"quad-road",hrefSlug:"quad-road",name:"Course en ligne",profileType:"mixed",status:"planned" },
      { id:"quad-tt",slug:"quad-tt",hrefSlug:"quad-tt",name:"Contre-la-montre",profileType:"time_trial",status:"planned" },
    ]} />);
    expect(markup.match(/role="tab"/g)).toHaveLength(2);
    expect(markup).toContain("Les deux épreuves");
    expect(markup).toContain("Jeux quadriennaux · Course en ligne");
    expect(markup).not.toContain("Les cinq épreuves");
    expect(markup).toContain('href="/jeu/courses/quad-road"');
  });
  it("uses the exact heat's live and replay URLs with its real Paris schedule", () => {
    const event = { id: "nc-hills", slug: "nations-cup-vallons", hrefSlug: "nations-cup-vallons-d2-a", name: "Vallons", profileType: "hilly", status: "planned", departureAt: "2026-12-27T14:00:00Z", distanceKm: 55 };
    const live = renderToStaticMarkup(<NationsCupEventTabs nowIso="2026-12-27T14:02:00Z" events={[event]} />);
    expect(live).toContain('href="/jeu/resultats/nations-cup-vallons-d2-a/1"');
    expect(live).toContain("Suivre le direct");
    expect(live).toContain("15:00");
    expect(live).toContain("55 km");
    const replay = renderToStaticMarkup(<NationsCupEventTabs nowIso="2026-12-27T15:00:00Z" events={[{ ...event, status: "completed" }]} />);
    expect(replay).toContain('href="/jeu/resultats/nations-cup-vallons-d2-a/1?replay=1"');
    expect(replay).toContain("Lire les résultats");
  });
  it("does not offer a live or replay link for a cancelled local heat", () => {
    const html = renderToStaticMarkup(<NationsCupEventTabs nowIso="2026-12-27T15:00:00Z" events={[{
      id: "nc-hills", slug: "nations-cup-vallons", hrefSlug: "nations-cup-vallons-d2-a", name: "Vallons", profileType: "hilly", status: "completed", raceStatus: "cancelled", departureAt: "2026-12-27T14:00:00Z",
    }]} />);
    expect(html).toContain("Annulée");
    expect(html).not.toContain("/jeu/resultats/");
  });
  it("présente les cinq courses comme des onglets dans une page commune", () => {
    const events = [
      ["montagne", "Montagne", "mountain"],
      ["vallons", "Vallons", "hilly"],
      ["sprint", "Sprint", "sprint"],
      ["paves", "Pavés", "cobbles"],
      ["clm", "Contre-la-montre", "time_trial"],
    ].map(([slug, name, profileType]) => ({
      id: slug,
      slug: `nations-cup-${slug}`,
      hrefSlug: `nations-cup-${slug}`,
      name,
      profileType,
      status: "planned",
    }));

    const markup = renderToStaticMarkup(
      <NationsCupEventTabs events={events} />,
    );

    expect(markup.match(/role="tab"/g)).toHaveLength(5);
    expect(markup.match(/aria-selected="true"/g)).toHaveLength(1);
    expect(markup).toContain("Les cinq épreuves");
    expect(markup).toContain("Nations Cup · Montagne");
    expect(markup).toContain('href="/jeu/courses/nations-cup-montagne"');
  });
});
