import {
  RACE_DEMO_SCENARIOS,
  createDemoSimulationInput,
} from "../lib/game/race-simulation-demo";
import { simulateRaceStage } from "../lib/game/race-simulation";
import { getStageFavoriteScore } from "../lib/game/race-favorites";

const requestedSample = process.argv
  .find((argument) => argument.startsWith("--samples="))
  ?.split("=")[1];
const sampleSize = Math.max(10, Number.parseInt(requestedSample ?? "100", 10));
const roadScenarios = RACE_DEMO_SCENARIOS.filter(
  (scenario) => scenario.stageType === "road",
);

const rows = roadScenarios.map((scenario) => {
  const winnerCounts = new Map<string, number>();
  let favoriteWins = 0;
  let topThreeWins = 0;
  let outsideTopTenWins = 0;
  let breakawayWins = 0;
  let finishGroups = 0;
  let incidents = 0;
  let abandonments = 0;
  let crashes = 0;
  let finalSprintCrashes = 0;
  let climbCrashes = 0;
  let injuredRiders = 0;

  for (let seed = 1; seed <= sampleSize; seed += 1) {
    const input = createDemoSimulationInput(scenario.id, seed);
    // Rank the start list before the race. Tied ratings share the same rank.
    const ratings = new Map(input.riders
      .filter(rider => !input.unavailableRiderIds?.includes(rider.id))
      .map(rider => [rider.id, getStageFavoriteScore(input, rider)]));
    const simulation = simulateRaceStage(input);
    const winnerId = simulation.results.find((result) => result.rank === 1)
      ?.riderId;
    if (!winnerId || !ratings.has(winnerId)) throw new Error(`Missing winner for ${scenario.id} / ${seed}`);
    winnerCounts.set(winnerId, (winnerCounts.get(winnerId) ?? 0) + 1);
    const winnerScore = ratings.get(winnerId)!;
    const rank = 1 + [...ratings.values()].filter(score => score > winnerScore).length;
    if (rank === 1) favoriteWins++;
    if (rank <= 3) topThreeWins++;
    if (rank > 10) outsideTopTenWins++;

    const finalSnapshot = simulation.timeline.at(-1);
    if (finalSnapshot?.groups.some(group => group.type === "breakaway" && group.riderIds.includes(winnerId))) {
      breakawayWins += 1;
    }
    finishGroups += finalSnapshot?.groups.length ?? 0;
    // An incident can remain visible in several interpolated replay frames.
    const uniqueIncidents = [...new Map(simulation.timeline.flatMap(
      (snapshot) => snapshot.incidents.map((incident) => [incident.id, incident] as const),
    )).values()];
    incidents += uniqueIncidents.length;
    const crashIncidents = uniqueIncidents.filter(
      (incident) => incident.type === "crash_individual" || incident.type === "crash_mass",
    );
    crashes += crashIncidents.length;
    const segmentNumberByIncidentId = new Map(simulation.timeline.flatMap(
      (snapshot) => snapshot.incidents.map((incident) => [incident.id, snapshot.segmentNumber] as const),
    ));
    climbCrashes += crashIncidents.filter(
      (incident) => input.segments[(segmentNumberByIncidentId.get(incident.id) ?? 0) - 1]?.terrain === "climb",
    ).length;
    finalSprintCrashes += finalSnapshot?.incidents.filter(
      (incident) => incident.type === "crash_mass",
    ).length ?? 0;
    injuredRiders += simulation.results.filter(
      (result) => result.injury !== null,
    ).length;
    abandonments += simulation.results.filter(
      (result) => result.status === "did_not_finish",
    ).length;
  }

  const mostWins = Math.max(0, ...winnerCounts.values());
  return {
    scenario: scenario.id,
    samples: sampleSize,
    uniqueWinners: winnerCounts.size,
    mostFrequentWinnerPct: round((mostWins / sampleSize) * 100),
    favoriteWinRatePct: round((favoriteWins / sampleSize) * 100),
    topThreeWinRatePct: round((topThreeWins / sampleSize) * 100),
    outsideTopTenWinRatePct: round((outsideTopTenWins / sampleSize) * 100),
    breakawayWinRatePct: round((breakawayWins / sampleSize) * 100),
    averageFinishGroups: round(finishGroups / sampleSize),
    averageIncidents: round(incidents / sampleSize),
    averageCrashes: round(crashes / sampleSize),
    averageInjuredRiders: round(injuredRiders / sampleSize),
    finalSprintCrashRatePct: round(finalSprintCrashes / sampleSize * 100),
    climbCrashes,
    averageAbandonments: round(abandonments / sampleSize),
  };
});

console.table(rows);

function round(value: number) {
  return Math.round(value * 100) / 100;
}
