import type { ReactNode } from "react";

import {
  getDevelopmentStandings,
  getPublishedDevelopmentRaces,
  getSelectedDevelopmentRace,
} from "@/lib/game/development-result-highlights";
import type { DevelopmentTeamOverview } from "@/services/development-team";
import { DevelopmentResultBoard } from "./development-result-board";

export function DevelopmentResults({
  overview,
  initialRaceSlug,
  initialWeek,
  children,
}: {
  overview: DevelopmentTeamOverview;
  initialRaceSlug?: string;
  initialWeek?: number;
  children?: ReactNode;
}) {
  const races = getPublishedDevelopmentRaces(overview.races, overview.results);
  const race = getSelectedDevelopmentRace(races, initialRaceSlug);
  if (!race) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm font-bold text-[#526B62]">
        Les premiers résultats juniors seront disponibles après les premières arrivées.
      </p>
    );
  }

  const boards = getDevelopmentStandings(overview, race);
  const defaultBoard = boards[0].stage ? boards.at(-1)! : boards[0];
  const day = defaultBoard.stage?.dayNumber ?? race.endDayNumber;
  const fromCalendar = initialWeek && initialWeek >= Math.ceil(race.startDayNumber / 7) &&
    initialWeek <= Math.ceil(race.endDayNumber / 7);
  const week = fromCalendar ? initialWeek : Math.ceil(day / 7);
  const portraits = { ...overview.resultRiders };
  for (const rider of overview.roster) {
    portraits[rider.id] ??= {
      profileKey: rider.profileKey,
      avatarSeed: rider.avatarSeed,
      age: rider.age,
      jersey: overview.team?.jersey ?? null,
    };
  }

  // Only the selected event crosses the client boundary, never the full season's tables.
  return (
    <section id="dev-results" className="scroll-mt-24 space-y-4">
      <DevelopmentResultBoard
        key={`${race.id}:${defaultBoard.stage?.id ?? "general"}:${boards.length}`}
        raceSlug={race.slug}
        calendarHref={`/jeu/centre-de-formation?onglet=development&dev=calendrier&semaine=${week}#dev-race-${race.id}`}
        tour={race.raceFormat === "stage_race"}
        pointsScale={race.pointsScale}
        lastStageNumber={Math.max(0, ...race.stages.map(stage => stage.number))}
        federation={race.selectionMode !== "manual" && race.competitionType !== "open"}
        events={races.map(({ slug, name, startDayNumber, endDayNumber }) => ({
          slug, name, startDayNumber, endDayNumber,
        }))}
        boards={boards}
        portraits={portraits}
      />
      {children}
    </section>
  );
}
