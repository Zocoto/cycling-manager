import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { translateUiText } from "@/lib/i18n/ui-translations";
import { GalaDashboardShortcut } from "./dashboard-gala-shortcut";
import { DashboardSeasonSixGala } from "./dashboard-season-six-gala";
import { SeasonSixGalaPreview } from "./season-six-gala-preview";
import { GALA_S6, GALA_S6_COURSES } from "@/lib/game/season-six-gala";
import { GALA_S6_PROGRAM } from "@/lib/game/season-six-gala-program";
import GALA_S6_PROFILES from "@/lib/game/season-six-gala-profiles.json";

describe("Gala du Nouvel An", () => {
  it("affiche les inscriptions puis le programme et retire la tuile après le direct", () => {
    const render = (now: string) => renderToStaticMarkup(<GalaDashboardShortcut now={Date.parse(now)} />);
    const previous = render("2026-12-04T22:59:59.999Z");
    expect(previous).toContain('href="/jeu/gala-saison-5"');
    expect(previous).not.toContain("2027");
    expect(render("2026-12-04T23:00:00Z")).toBe("");
    expect(render("2026-12-19T22:59:59.999Z")).toBe("");
    expect(render("2026-12-19T23:00:00Z")).toContain('href="/jeu/gala-saison-6"');
    const active = render("2026-12-31T16:59:59Z");
    expect(active).toContain('href="/jeu/gala-saison-6"');
    expect(active).toContain("Inscrire mon équipe");
    expect(active).toContain("Vendredi 1er janvier à 16 h");
    expect(active).toContain("31 décembre à 18 h");
    expect(render(GALA_S6.closesAt)).toContain("Inscriptions closes");
    expect(render(GALA_S6.liveAt)).toContain("Voir les courses");
    expect(render("2027-01-01T22:59:59.999Z")).toContain("Voir les courses");
    expect(render("2027-01-01T23:00:00Z")).toBe("");
  });

  it("identifie les mêmes variantes PCM dans le programme, l’éditeur et les listes de départ", () => {
    for (const course of GALA_S6_COURSES) {
      const { file, pcmRaceId, pcmStageId, startlistFilename, pcmEditionYear, pcmStageNumber } = GALA_S6_PROFILES[course.key];
      expect(course).toMatchObject({ stageFile: file, pcmRaceId, pcmStageId, startlistFilename, pcmEditionYear, pcmStageNumber });
    }
  });
  it("affiche les deux horaires de Paris de part et d’autre du Nouvel An", () => {
    const parts = new Intl.DateTimeFormat("fr-FR", {
      timeZone: GALA_S6.timeZone, dateStyle: "full", timeStyle: "short",
    });
    expect(parts.format(new Date(GALA_S6.closesAt))).toMatch(/jeudi 31 décembre 2026.*18:00/);
    expect(parts.format(new Date(GALA_S6.liveAt))).toMatch(/vendredi 1 janvier 2027.*16:00/);
    expect(translateUiText("Vendredi 1er janvier à 16 h")).toBe("Friday 1 January at 4 pm");
    const html = renderToStaticMarkup(<DashboardSeasonSixGala programHref="#programme" />);
    expect(html).toContain(GALA_S6.liveAt);
    expect(html).toContain(GALA_S6.closesAt);
    expect(html).toContain('href="#programme"');
    expect(html).toContain('src="/images/gala/gala-s6-reveillon.webp"');
    expect(html).toMatch(/href="https:\/\/www.twitch.tv\/gouille_tw"[^>]*><img [^>]*gouille-twitch.png/);
  });

  it("affecte trois courses par division avec six fichiers de départ distincts", () => {
    for (const division of GALA_S6.categories) expect(GALA_S6_PROGRAM[division]).toHaveLength(3);
    expect(GALA_S6_PROGRAM["Pro Tour"][0].key).toBe("strade");
    const races = Object.values(GALA_S6_PROGRAM).flat().map(({ key }) => GALA_S6_PROFILES[key]);
    for (const field of ["pcmRaceId", "startlistFilename", "file", "sceneFile"] as const) {
      expect(new Set(races.map((race) => race[field])).size).toBe(6);
    }
    for (const race of races) {
      expect(race.sceneFile).toBe(race.file.replace(".cds", ".zces"));
      expect(race.points[0][0]).toBe(0);
      expect(race.points.at(-1)?.[0]).toBe(1);
      expect(race.points.every(([x, y], i) => Number.isFinite(y) && (!i || x > race.points[i - 1][0]))).toBe(true);
    }
  });

  it("permet de consulter les profils et les lots sans inscription active", () => {
    const page = renderToStaticMarkup(<SeasonSixGalaPreview />);
    const invitation = page.match(/Chers DS,[^<]+/)?.[0] ?? "";
    expect(invitation).toContain("Rendez-vous à 16 h, heure de Paris");
    expect(translateUiText(invitation)).toContain("Join us at 4 pm Paris time");
    expect(page.match(/<article /g)).toHaveLength(6);
    expect(page.match(/Profil PCM 26 · /g)).toHaveLength(6);
    expect(page).toContain('id="programme"');
    expect(page).toContain('id="lots"');
    expect(page.match(/<dt>/g)).toHaveLength(5);
    expect(page).toContain("Minuit d’or");
    expect(page).toContain("6e à 10e");
    expect(page).toContain("Les trois coureurs du podium conservent leurs médailles.");
    expect(page).toContain("Maximum 75");
    expect(page).toContain("22 équipes par course");
    expect(page).not.toContain("équipes par division");
    expect(page).not.toContain("<form");
  });
});
