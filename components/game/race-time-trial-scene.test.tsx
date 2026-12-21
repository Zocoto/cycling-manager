import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { StageSimulationInput, StageSimulationResult } from "@/lib/game/race-simulation";
import { createDemoSimulationInput } from "@/lib/game/race-simulation-demo";
import { getTimeTrialVisualFrame } from "@/lib/game/race-time-trial-visual";
import { getRaceWeather } from "@/lib/game/race-weather";
import { RaceRiderConditionProvider } from "./race-rider-condition";
import { RaceTimeTrialScene } from "./race-time-trial-scene";

const name = "Jean-Baptiste Van der Meersch";
const teamName = "Abbaye du Lion – Uhuru Baobab Company";

function renderTrial(progress: number, team = false) {
  const base = createDemoSimulationInput("chrono-algarve", "captions");
  const riders = base.riders.slice(0, 7).map((rider, index) => ({
    ...rider, teamId: `team-${index}`,
    name: index ? `Coureur ${index}` : name,
    teamName: index ? `Collectif ${index}` : teamName,
  }));
  const input: StageSimulationInput = {
    ...base, riders, stageType: team ? "team_time_trial" : "individual_time_trial",
    segments: base.segments.slice(0, 3),
  };
  const riderById = new Map(riders.map(rider => [rider.id, rider]));
  const schedule = riders.map((rider, index) => ({
    id: team ? rider.teamId : rider.id,
    label: team ? rider.teamName : rider.name,
    riderIds: [rider.id],
    startOrder: index + 1, startSeconds: index, pacingBias: 0,
    elapsedTimeSeconds: 300 + 21 * index,
  }));
  const simulation: StageSimulationResult = {
    stageId: input.id, seed: "captions", resolvedRiders: riders,
    results: [], primes: [], mountainPoints: {}, sprintPoints: {},
    timeline: [1, 2, 3].map(segmentNumber => ({
      segmentNumber, completedDistanceKm: segmentNumber * 5,
      groups: schedule.map(({ id, label, riderIds }, index) => ({
        id, label, type: "time_trial", riderIds, averageEnergy: 80,
        elapsedTimeSeconds: (100 + 7 * index) * segmentNumber,
        gapToLeaderSeconds: 7 * index * segmentNumber,
      })),
      incidents: [], abandonments: [], commentary: [],
    })),
  };

  return renderToStaticMarkup(
    <RaceRiderConditionProvider riderById={riderById}>
      <RaceTimeTrialScene
        input={input} simulation={simulation} schedule={schedule} riderById={riderById}
        frame={getTimeTrialVisualFrame(schedule, progress, simulation.timeline)}
        displayedIndex={0} weather={getRaceWeather(input.seed)} isMoving={false} favoriteNames={[]}
      />
    </RaceRiderConditionProvider>,
  );
}

describe("time trial camera and split boards", () => {
  it("keeps a full name in the camera and shows only splits already crossed", () => {
    const initial = renderTrial(0);
    expect(initial).not.toContain("data-time-trial-caption");
    expect(initial).not.toContain("data-time-trial-split=");
    const markup = renderTrial(0.24);
    expect(markup).toMatch(/data-time-trial-caption=[^>]+>Jean-Baptiste Van der Meersch</);
    expect(markup).toContain('data-time-trial-recorded-count="1"');
    expect(markup).not.toContain('data-time-trial-split="2"');
  });

  it("shows elapsed leader time, gaps, full names, team jerseys and five entries per board", () => {
    const markup = renderTrial(1);
    const boards = markup.slice(markup.indexOf("<section"));
    expect(boards).toContain("repeat(auto-fit");
    expect(boards).not.toMatch(/truncate|overflow-x-auto/);
    expect(boards.match(/data-time-trial-split=/g)).toHaveLength(3);
    expect(boards.match(/data-race-rider-condition-trigger=/g)).toHaveLength(15);
    expect(boards.match(/aria-label="Page suivante"/g)).toHaveLength(3);
    expect(boards).toContain(`>${name}</strong>`);
    expect(boards).toContain(`>${teamName}</span>`);
    expect(boards).toContain(`aria-label="Maillot de ${teamName}"`);
    expect(boards).toContain(">5:00<");
    expect(boards).toContain(">+21”<");
    expect(boards).not.toContain("Coureur 5");
  });

  it("identifies each team without presenting its first rider as the team", () => {
    const active = renderTrial(0.1, true);
    expect(active.match(/data-time-trial-caption=/g)).toHaveLength(6);
    expect(active).not.toContain("truncate");
    const markup = renderTrial(1, true);
    const boards = markup.slice(markup.indexOf("<section"));
    expect(boards).toContain(`>${teamName}</strong>`);
    expect(boards).not.toContain(name);
    expect(boards).not.toContain("data-race-rider-condition-trigger");
  });
});
