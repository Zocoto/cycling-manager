import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type {
  RaceSegmentPrime,
  RaceStageSegment,
} from "@/lib/game/race-profiles";

import { RaceStageProfile } from "./race-stage-profile";

describe("RaceStageProfile", () => {
  it("describes relief, cobbles and slope consistently in selectable profile labels", () => {
    const html = renderToStaticMarkup(<RaceStageProfile segments={[
      { ...createTerrainSegment(7, 5, "climb", 6), surface: "cobbles" },
      { ...createTerrainSegment(12, 3, "descent", -4), surface: "cobbles" },
    ]} onSelectSegment={() => undefined} />);
    expect(html).toContain('aria-label="Tronçon 7, 5 kilomètres, Montée pavée +6 %"');
    expect(html).toContain('title="Tronçon 12, 3 kilomètres, Descente pavée -4 %"');
  });

  it("provides segment hover descriptions even when the profile is not a selector", () => {
    const html = renderToStaticMarkup(<RaceStageProfile segments={[
      { ...createTerrainSegment(7, 5, "climb", 6), surface: "cobbles" },
    ]} />);
    expect(html).toContain("<title>Tronçon 7, 5 kilomètres, Montée pavée +6 %</title>");
  });

  it("ne mentionne pas de GPM avec un sprint intermediaire seul", () => {
    const markup = renderToStaticMarkup(
      <RaceStageProfile
        segments={[
          createSegment({
            type: "intermediate_sprint",
            category: null,
            pointsScale: [20, 17, 15],
          }),
        ]}
        showLegend
      />
    );

    expect(markup).not.toContain("GPM");
    expect(markup).toContain("Sprint interm");
  });

  it("conserve la mention GPM quand une prime montagne existe", () => {
    const markup = renderToStaticMarkup(
      <RaceStageProfile
        segments={[
          createSegment({
            type: "mountain",
            category: "3",
            pointsScale: [2, 1],
          }),
        ]}
        showLegend
      />
    );

    expect(markup).toContain("GPM");
  });

  it.each([
    { compact: false, finishX: 942, primeFlagWidth: 13, checkWidth: 9, checkHeight: 6 },
    { compact: true, finishX: 960, primeFlagWidth: 8, checkWidth: 6, checkHeight: 4 },
  ])("garde la ligne du GPM au sommet en affichage compact $compact", ({
    compact, finishX, primeFlagWidth, checkWidth, checkHeight,
  }) => {
    const markup = renderToStaticMarkup(
      <RaceStageProfile
        segments={[
          createTerrainSegment(1, 15, "flat", 0),
          {
            ...createTerrainSegment(2, 5, "climb", 8),
            prime: { type: "mountain", category: "3", pointsScale: [2, 1] },
          },
        ]}
        compact={compact}
      />,
    );

    expect(markup).toMatch(new RegExp(`<line x1="${finishX}" x2="${finishX}" y1="[^"]+" y2="[^"]+" stroke="#EF5B65"`));
    expect(markup).toMatch(new RegExp(`<path d="M ${finishX} [^ ]+ h -${primeFlagWidth} `));
    expect(markup).toContain(`<rect x="${checkWidth}" y="${checkHeight}" width="${checkWidth}" height="${checkHeight}" fill="#102D27"`);
  });

  it("distingue le drapeau à damier de l’arrivée d’un GPM sur un parcours plat", () => {
    const markup = renderToStaticMarkup(<RaceStageProfile segments={[createSegment(null)]} />);

    expect(markup).toContain('<rect width="18" height="12" fill="#F6FAF7"');
    expect(markup).not.toContain("#EF5B65");
  });

  it("dessine une longue ascension nettement plus haute qu'une courte cote", () => {
    const hilly = renderToStaticMarkup(
      <RaceStageProfile segments={[
        createTerrainSegment(1, 20, "flat", 0),
        createTerrainSegment(2, 10, "climb", 5),
      ]} />,
    );
    const mountain = renderToStaticMarkup(
      <RaceStageProfile segments={[
        createTerrainSegment(1, 20, "flat", 0),
        createTerrainSegment(2, 40, "climb", 6.5),
      ]} showLegend />,
    );

    expect(profileFinishY(mountain)).toBeLessThan(profileFinishY(hilly) - 20);
    expect(mountain).toContain("Arrivée au sommet");
    expect(mountain).toContain("2 600 m");
  });

  it("affiche la météo connue dans le coin supérieur du profil", () => {
    const markup = renderToStaticMarkup(
      <RaceStageProfile
        segments={[createSegment(null)]}
        compact
        weather={{
          condition: "rain",
          rainIntensity: "steady",
          temperatureC: 13,
          windSpeedKph: 21,
          windDirection: "crosswind",
          windIntensity: "breeze",
          isWet: true,
        }}
      />,
    );

    expect(markup).toContain('data-stage-weather="rain"');
    expect(markup).toContain('data-stage-weather-slot="reserved"');
    expect(markup).toContain("Pluie continue");
    expect(markup).toContain("Météo de l’étape");
    expect(markup.indexOf('data-stage-weather="rain"')).toBeLessThan(
      markup.indexOf("<svg"),
    );
  });

  it("masque la condition et affiche un verrou avant la fenêtre de prévision", () => {
    const markup = renderToStaticMarkup(
      <RaceStageProfile
        segments={[createSegment(null)]}
        compact
        weatherUnavailableLabel="Prévision disponible dans 3 jours"
      />,
    );

    expect(markup).toContain('data-stage-weather="hidden"');
    expect(markup).toContain("Prévision disponible dans 3 jours");
    expect(markup).not.toContain("Météo de l’étape");
  });
});

function createSegment(
  prime: RaceSegmentPrime | null,
): RaceStageSegment {
  return {
    segmentNumber: 1,
    distanceKm: 10,
    terrain: "flat",
    averageGradientPct: 0,
    surface: "asphalt",
    prime,
  };
}

function createTerrainSegment(
  segmentNumber: number,
  distanceKm: number,
  terrain: RaceStageSegment["terrain"],
  averageGradientPct: number,
): RaceStageSegment {
  return {
    segmentNumber,
    distanceKm,
    terrain,
    averageGradientPct,
    surface: "asphalt",
    prime: null,
  };
}

function profileFinishY(markup: string): number {
  const linePath = markup.match(/<path d="([^"]+)" fill="none" stroke="#176951"/)?.[1];
  const finishY = linePath?.match(/L [\d.]+ ([\d.]+)$/)?.[1];
  if (!finishY) throw new Error("La ligne du profil est introuvable.");
  return Number(finishY);
}
