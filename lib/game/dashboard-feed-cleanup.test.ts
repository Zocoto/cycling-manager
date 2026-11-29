import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isDashboardNationsCupVisible } from "./dashboard-nations-cup";

const dashboard = readFileSync(join(process.cwd(), "app/jeu/page.tsx"), "utf8");
const tutorial = readFileSync(join(process.cwd(), "lib/tutorial/catalog.ts"), "utf8");

describe("Bureau du Directeur Sportif allégé", () => {
  it("retire le panneau déroulant des fils et classements", () => {
    expect(dashboard).not.toContain("DashboardMonitoringPanel");
    expect(dashboard).not.toContain("dashboard-news-feed");
  });

  it("oriente le tutoriel vers la boîte mail du Directeur Sportif", () => {
    expect(tutorial).toContain('targetId: "dashboard-overview"');
    expect(tutorial).toContain("boîte mail du Directeur Sportif");
    expect(tutorial).not.toContain('targetId: "dashboard-news-feed"');
  });

  it("place la fédération avant l’assistant, puis les tuiles de gestion", () => {
    const federationIndex = dashboard.indexOf("data-dashboard-federation");
    const assistantIndex = dashboard.indexOf("<DashboardAssistant");
    const profileIndex = dashboard.indexOf("<DirectorProfileCard");
    const raceOperationsIndex = dashboard.indexOf("<RaceOperationsCard");

    expect(federationIndex).toBeGreaterThan(-1);
    expect(assistantIndex).toBeGreaterThan(-1);
    expect(federationIndex).toBeLessThan(assistantIndex);
    expect(assistantIndex).toBeLessThan(profileIndex);
    expect(assistantIndex).toBeLessThan(raceOperationsIndex);
  });

  it("met en avant la préparation dès J20 puis les résultats jusqu’à J26", () => {
    const now = new Date("2026-11-27T10:00:00Z");
    expect([19, 20, 21, 22, 24, 26, 27].map(day => isDashboardNationsCupVisible(day, now)))
      .toEqual([false, true, true, true, true, true, false]);
  });

  it("affiche la Nations Cup à droite jusqu’aux résultats officiels", () => {
    const now = new Date("2026-11-28T00:00:00+01:00");
    expect([null, 21, 23, 24, 25, 26].map((day) => isDashboardNationsCupVisible(day, now)))
      .toEqual([false, true, true, true, true, true]);
    expect(dashboard).toContain("isDashboardNationsCupVisible(nationsCupDay, now)");
    expect(dashboard).toContain('data-dashboard-nations-cup="true"');
    expect(dashboard).toContain(
      'href={beforeRace ? "/jeu/nations-cup" : "/jeu/nations-cup#classement-de-ma-federation"}',
    );
    expect(dashboard).toContain("Le fil de la journée");
    expect(dashboard).toContain("DashboardNationsCupProgress");
  });
});
