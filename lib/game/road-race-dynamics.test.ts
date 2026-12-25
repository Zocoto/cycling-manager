import { describe, expect, it } from "vitest";

import { getRaceObjectiveControllingTeamIds, simulateRaceStage } from "./race-simulation";
import { createDemoSimulationInput } from "./race-simulation-demo";
import { DEFAULT_RACE_TEAM_STRATEGY } from "./race-strategy";

describe("road race tactics and results", () => {
  it("respects a refusal to chase even for a sprint favorite with an objective", () => {
    const input = createDemoSimulationInput("sprint-littoral", 7);
    const attacker = input.riders.find(rider => rider.role === "free_agent")!;
    const riders = input.riders.map(rider => rider.id === attacker.id ? { ...rider, form: 90 } : rider);
    const teams = new Set(input.riders.map(rider => rider.teamId));
    const run = (chasePolicy: "never" | "always") => {
      const teamStrategies = [...teams].map(teamId => ({
        ...DEFAULT_RACE_TEAM_STRATEGY, teamId, chasePolicy,
        objective: "sprint" as const, breakawayPolicy: "avoid" as const,
        breakawayRiderId: teamId === attacker.teamId ? attacker.id : null,
      }));
      const controllers = getRaceObjectiveControllingTeamIds({
        baseControllingTeamIds: teams, teamStrategies, likelyMassSprint: true,
      });
      expect(controllers.size).toBe(chasePolicy === "never" ? 0 : teams.size);
      const simulation = simulateRaceStage({ ...input, riders, teamStrategies });
      expect(simulation.timeline.some(frame => frame.groups.some(group =>
        group.type === "breakaway" && group.riderIds.includes(attacker.id),
      ))).toBe(true);
      return simulation.teamWork?.filter(period => period.kind === "peloton") ?? [];
    };
    expect(run("never")).toHaveLength(0);
    expect(run("always").length).toBeGreaterThan(0);
  });

  it.each([4, 34])("does not jump over the escape on the final short climb (seed %i)", seed => {
    const input = createDemoSimulationInput("collines-ardennes", seed);
    const race = simulateRaceStage(input);
    const front = race.visualTimeline!.at(-2)!.groups[0];
    expect(front.type).toBe("breakaway");
    expect(front.riderIds).toHaveLength(2);
    expect(race.timeline.at(-1)!.commentary.some(line => line.includes("prolonge son attaque"))).toBe(true);
    // The bunch can close to the same official time, but the two riders
    // still in front at the final checkpoint cross the line first.
    expect(race.results.slice(0, 2).map(row => row.riderId).sort()).toEqual([...front.riderIds].sort());
    expect(race.results[2].elapsedTimeSeconds).toBeGreaterThanOrEqual(race.results[1].elapsedTimeSeconds!);
  });
});
