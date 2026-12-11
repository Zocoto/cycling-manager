import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { RiderSeasonPlanning } from "@/components/game/rider-season-planning";
import { RACE_CATEGORY_CODES, RACE_CATEGORY_STYLE } from "@/lib/game/race-calendar";
import {
  RIDER_PLANNING_EVENT_TYPES,
  type RiderPlanningEvent,
  type RiderPlanningEventStatus,
  type TeamRiderSeasonPlanning,
} from "@/lib/game/rider-season-planning";
import { FREE_AGENT_RIDER_JERSEY } from "@/lib/rider-jersey";

const colors = {
  form_camp: "#278B70",
  reconnaissance: "#C77A1B",
  injury: "#D94F4F",
};

function renderPlanning({
  variant,
  status,
  showEventDetails = false,
}: {
  variant: "team" | "rider";
  status: RiderPlanningEventStatus;
  showEventDetails?: boolean;
}) {
  const base: RiderPlanningEvent = {
    id: "event",
    riderId: "rider",
    type: "race",
    title: "Course test",
    detail: "Programme test",
    startDay: 5,
    endDay: 5,
    status,
    href: null,
    raceCategoryCode: null,
  };
  const planning: TeamRiderSeasonPlanning = {
    teamId: "team",
    teamName: "Equipe test",
    seasonId: "season",
    seasonName: "Saison test",
    currentDayNumber: 5,
    days: [],
    riders: [{
      id: "rider",
      firstName: "Luc",
      lastName: "Martin",
      countryName: "France",
      countryCode: "FR",
      avatarProfileKey: null,
      avatarSeed: 42,
      age: 25,
      events: [
        base,
        ...RACE_CATEGORY_CODES.map((category): RiderPlanningEvent => ({
          ...base,
          id: category,
          title: `Course ${category}`,
          raceCategoryCode: category,
          href: `/jeu/courses/${category}`,
        })),
        ...RIDER_PLANNING_EVENT_TYPES.filter((type) => type !== "race").map(
          (type): RiderPlanningEvent => ({ ...base, id: type, title: type, type }),
        ),
      ],
    }],
  };
  return renderToStaticMarkup(
    <RiderSeasonPlanning
      planning={planning}
      jersey={FREE_AGENT_RIDER_JERSEY}
      variant={variant}
      showEventDetails={showEventDetails}
    />,
  );
}

const raceCategories = [...RACE_CATEGORY_CODES].reverse();

function background(tag: string | undefined) {
  return tag?.match(/\bbackground-color:(#[0-9a-f]{6})/i)?.[1];
}

function foreground(tag: string) {
  return tag.match(/[;"]color:(#[0-9a-f]{6})/i)?.[1];
}

function luminance(color: string) {
  const values = color.slice(1).match(/.{2}/g)!.map((hex) => {
    const channel = Number.parseInt(hex, 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * values[0] + 0.7152 * values[1] + 0.0722 * values[2];
}

describe("couleurs des activités du programme", () => {
  for (const variant of ["team", "rider"] as const) {
    for (const status of ["completed", "active", "upcoming"] as const) {
      it(`${variant}/${status}: garde la même couleur par catégorie et la légende triée par niveau`, () => {
        const markup = renderPlanning({ variant, status });
        const bars = [...markup.matchAll(/<(?:a|div)\b[^>]*data-planning-event-type="([^"]+)"[^>]*>/g)];
        expect(bars).toHaveLength(raceCategories.length + 4);
        const swatches = [...markup.matchAll(/<span\b[^>]*data-planning-legend-race-category="([^"]+)"[^>]*>/g)];
        expect(swatches.map(([, category]) => category)).toEqual([...raceCategories, "unclassified"]);
        const raceColors = new Map(swatches.map(([tag, category]) => [category, background(tag)]));

        const shades = raceCategories.map((category) => luminance(raceColors.get(category)!));
        for (let index = 1; index < shades.length; index += 1) {
          expect(shades[index]).toBeLessThan(shades[index - 1]);
        }

        for (const [tag, type] of bars) {
          if (type !== "race") {
            expect(background(tag)).toBe(colors[type as keyof typeof colors]);
            expect(tag.includes("opacity-75")).toBe(status === "completed");
            continue;
          }
          const category = tag.match(/data-planning-race-category="([^"]+)"/)?.[1] ?? "unclassified";
          expect(background(tag)).toBe(raceColors.get(category));
          expect(tag).not.toContain("opacity-75");
          expect(tag.includes("border-dashed")).toBe(status === "completed");

          const levels = [luminance(background(tag)!), luminance(foreground(tag)!)];
          expect((Math.max(...levels) + 0.05) / (Math.min(...levels) + 0.05)).toBeGreaterThanOrEqual(4.5);
          if (category !== "unclassified") {
            expect(tag).toContain(`aria-label="Course · ${RACE_CATEGORY_STYLE[category as keyof typeof RACE_CATEGORY_STYLE].label} ·`);
          }
        }

        const activitySwatches = [...markup.matchAll(/<span\b[^>]*data-planning-legend-type="([^"]+)"[^>]*>/g)];
        expect(activitySwatches.map(([, type]) => type)).toEqual(["form_camp", "reconnaissance", "injury"]);
        for (const [tag, type] of activitySwatches) {
          expect(background(tag)).toBe(colors[type as keyof typeof colors]);
        }
      });
    }
  }

  it("réutilise les couleurs de la légende dans les détails", () => {
    const markup = renderPlanning({ variant: "rider", status: "active", showEventDetails: true });
    const details = markup.slice(markup.indexOf("Détail du programme"));
    const swatches = [...markup.matchAll(/<span\b[^>]*data-planning-legend-(?:race-category|type)="[^"]+"[^>]*>/g)];
    for (const [tag] of swatches) {
      const color = background(tag);
      expect(color).toBeDefined();
      expect(details.split(`background-color:${color}`).length - 1).toBe(1);
    }
  });
});
