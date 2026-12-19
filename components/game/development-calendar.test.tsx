import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { DEFAULT_AMATEUR_JERSEY } from "@/lib/amateur-team";
import type { DevelopmentRace, DevelopmentTeamIdentity } from "@/services/development-team";

import { DevelopmentCalendar } from "./development-calendar";

const team: DevelopmentTeamIdentity = {
  id: "club",
  jersey: DEFAULT_AMATEUR_JERSEY,
  displayName: "Équipe junior",
  status: "active",
  rosterLockedAt: "",
};

const giro: DevelopmentRace = {
  id: "giro",
  slug: "piccolo-giro-juniores",
  name: "Piccolo Giro Juniores",
  shortName: "Piccolo Giro",
  locationName: "Dolomites",
  countryCode: "IT",
  startDayNumber: 25,
  endDayNumber: 29,
  profileType: "mixed",
  raceFormat: "stage_race",
  isWorldChampionship: false,
  competitionType: "open",
  selectionMode: "manual",
  pointsScale: "piccolo",
  rewardPool: 120000,
  selectionMinimum: 4,
  selectionMaximum: 6,
  status: "planned",
  simulatedAt: null,
  publishedStageCount: 0,
  registration: null,
  canRegister: true,
  stages: (["sprint", "hilly", "time_trial", "mountain", "mixed"] as const).map((profileType, i) => ({
    id: "stage-" + i,
    number: i + 1,
    dayNumber: 25 + i,
    name: "Étape " + (i + 1),
    stageType: i === 2 ? "individual_time_trial" : "road",
    distanceKm: [112, 126, 19, 104, 118][i],
    profileType,
  })),
};

function renderCalendar(races: DevelopmentRace[], gameYear = 7, currentDayNumber = 23, initialWeek?: number) {
  return renderToStaticMarkup(
    <DevelopmentCalendar
      overview={{ gameYear, currentDayNumber, team, roster: [], races }}
      initialWeek={initialWeek}
    />,
  );
}

describe("Calendrier de la DevTeam", () => {
  it("ouvre la semaine en cours et conserve le format historique des saisons courtes", () => {
    const current = renderCalendar([giro]);
    expect(current).toContain("Piccolo Giro Juniores");
    expect(current).toContain("J29–35");
    expect(current.match(/role="img"/g)).toHaveLength(5);
    expect(current).toContain("Choisir les coureurs");
    expect(current).toContain("Clôture fin J24");
    const legacy = renderCalendar([], 6, 27, 5);
    expect(legacy).toContain("J22–28");
    expect(legacy).not.toContain("J29–35");
  });

  it("retrouve le même tour sur les deux semaines et conserve la semaine du retour", () => {
    const race: DevelopmentRace = {
      ...giro,
      status: "completed",
      canRegister: false,
      bestOwnResult: { rank: 2, riderName: "Maël Roussel", scope: "general", stageNumber: null },
    };
    for (const week of [4, 5]) {
      const markup = renderCalendar([race], 7, 33, week);
      expect(markup).toContain('id="dev-race-giro"');
      expect(markup).toContain("2e · Maël Roussel");
      expect(markup).toContain("dev=resultats&amp;course=piccolo-giro-juniores&amp;semaine=" + week);
      expect(markup).not.toContain("Choisir les coureurs");
    }
  });

  it("compte les engagements automatiques de toute la saison, même hors de la semaine affichée", () => {
    const markup = renderCalendar([
      { ...giro, id: "cc", competitionType: "continental_road", startDayNumber: 20, endDayNumber: 20, canRegister: false },
      { ...giro, id: "registered", registration: { id: "r", status: "registered", riderIds: ["a"] } },
      giro,
    ], 7, 15);
    expect(markup).toContain("1 course sur la saison");
    expect(markup).toContain("Trêve de mi-saison");
    expect(markup).toContain("Sélection fédérale");
    expect(markup).toContain("/jeu/resultats-juniors/piccolo-giro-juniores");
    expect(markup).not.toContain("Choisir les coureurs");
    expect(markup).not.toContain("Modifier la sélection");
  });

  it("relie la dernière étape publiée à son résultat et la prochaine à sa préparation", () => {
    const markup = renderCalendar([{
      ...giro,
      canRegister: false,
      registration: { id: "r", status: "registered", riderIds: ["a"] },
      bestOwnResult: { rank: 3, riderName: "Ana Costa", scope: "stage", stageNumber: 2 },
    }], 7, 26);
    expect(markup).toContain("Étape 2 · 3e · Ana Costa");
    expect(markup).toContain("dev=resultats&amp;course=piccolo-giro-juniores");
    expect(markup).toContain("juniors?course=piccolo-giro-juniores&amp;etape=3");
  });
});
