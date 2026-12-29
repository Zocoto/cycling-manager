import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SeasonRaceCalendar } from "@/lib/game/race-calendar";
import { createDemoSimulationInput } from "@/lib/game/race-simulation-demo";
import { simulateRaceStage, type StageSimulationResult } from "@/lib/game/race-simulation";
import { buildStageSportingUnavailabilityRows } from "@/lib/game/stage-sporting-unavailabilities";
import { CURRENT_TOUR_WEAR_VERSION } from "@/lib/game/tour-wear";

const fixture = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  writes: [] as string[],
  client: null as unknown,
  snapshotPopularity: vi.fn(),
  forcedInjuryStageId: null as string | null,
  forcedInjuryRiderId: null as string | null,
}));
vi.mock("@/lib/game/race-simulation", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/game/race-simulation")>();
  return { ...original, simulateRaceStage: (input: Parameters<typeof original.simulateRaceStage>[0]) => {
    const simulation = original.simulateRaceStage(input);
    if (input.id === fixture.forcedInjuryStageId) {
      simulation.results = simulation.results.map((result, rank) => ({
        ...result, status: "finished", rank: rank + 1, abandonment: null,
        injury: result.riderId !== fixture.forcedInjuryRiderId ? null : {
          riderId: result.riderId, segmentNumber: 1, type: "contusion", diagnosisCode: "hip_contusion",
          label: "Contusion", severity: "minor", recoveryHours: 48, recoveryDays: 2,
        },
      }));
    }
    return simulation;
  } };
});
vi.mock("@/services/race-rider-popularity", () => ({ snapshotCrowdSurgePopularity: fixture.snapshotPopularity }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => fixture.client }));
vi.mock("@/lib/game/race-favorites", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/game/race-favorites")>(),
  buildRaceFavorites: () => [],
}));
vi.mock("@/lib/game/race-simulation-demo", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/game/race-simulation-demo")>();
  return { ...original, createCalendarSimulationInput: ({ edition, stage, seed }: {
    edition: SeasonRaceCalendar["editions"][number];
    stage: SeasonRaceCalendar["editions"][number]["stages"][number]; seed: string;
  }) => ({ ...original.createDemoSimulationInput("sprint-littoral", seed), id: stage.id,
    riders: edition.engagedRiders, isStageRace: true }) };
});
import { ensureLockedOfficialRaceSimulations } from "./official-race-simulations";
import { precomputeRequestedOfficialRaceReplay } from "./race-simulation-runner";

function createClient() {
  return { from(table: string) {
    const predicates: Array<(row: Record<string, unknown>) => boolean> = [];
    let inserted: Record<string, unknown> | undefined;
    let deleting = false;
    let start = 0, end = Infinity;
    const result = () => {
      let rows = (fixture.tables[table] ?? []).filter(row => predicates.every(test => test(row)));
      if (deleting) {
        fixture.writes.push(`delete:${table}`);
        fixture.tables[table] = (fixture.tables[table] ?? []).filter(row => !rows.includes(row));
      }
      if (inserted) rows = [inserted];
      return { data: rows.slice(start, end + 1), error: null };
    };
    const builder = {
      select: () => builder, order: () => builder,
      in: (key: string, values: unknown[]) => { predicates.push(row => values.includes(row[key])); return builder; },
      eq: (key: string, value: unknown) => { predicates.push(row => row[key] === value); return builder; },
      lte: () => builder, gt: () => builder, or: () => builder,
      range: (from: number, to: number) => { start = from; end = to; return builder; },
      insert: (row: Record<string, unknown>) => {
        inserted = row;
        fixture.writes.push(`insert:${table}`);
        (fixture.tables[table] ??= []).push(row);
        return builder;
      },
      delete: () => { deleting = true; return builder; },
      returns: async () => result(),
      single: async () => { const response = result(); return { ...response, data: response.data[0] }; },
      then: (resolve: (value: ReturnType<typeof result>) => unknown) => Promise.resolve(result()).then(resolve),
    };
    return builder;
  } };
}

describe("official simulations across a batch of tours", () => {
  beforeEach(() => {
    fixture.tables = {};
    fixture.writes = [];
    fixture.client = createClient();
    fixture.forcedInjuryStageId = null;
    fixture.forcedInjuryRiderId = null;
    fixture.snapshotPopularity.mockReset().mockImplementation(async input => input);
  });

  it("carries wear from a first-stage replay catch-up without locking later stages", async () => {
    const sample = createDemoSimulationInput("sprint-littoral", "wear-replay");
    const stages = [13, 17].map((hour, index) => ({
      id: `stage-${index + 1}`, stageNumber: index + 1, dayNumber: 3,
      departureAt: `2026-12-29T${hour}:00:00Z`, distanceKm: 154,
      stageType: "road", status: "planned", segments: sample.segments,
    }));
    const calendar = {
      seasonId: "season", gameYear: 6, currentDayNumber: 3,
      editions: [{ id: "tour", raceFormat: "stage_race", status: "in_progress",
        engagedRiders: sample.riders.slice(0, 3), stages }],
    } as unknown as SeasonRaceCalendar;
    // Both starts are due. Only the requested stage should be simulated.
    const now = new Date("2026-12-29T17:01:00Z");
    const catchUp = await precomputeRequestedOfficialRaceReplay({
      calendar, raceEditionId: "tour", targetStageNumber: 1, now,
    });
    expect(catchUp.loadedStages).toBe(1);
    expect(fixture.tables.official_stage_simulations).toHaveLength(1);
    expect(fixture.tables.official_stage_simulations[0]).toMatchObject({
      stage_id: "stage-1",
      input_data: { tourWearEnabled: true, tourWearVersion: CURRENT_TOUR_WEAR_VERSION },
    });
    const { tour } = await ensureLockedOfficialRaceSimulations(calendar, now);
    expect(tour).toHaveLength(2);
    expect(tour[1].input.tourWearVersion).toBe(CURRENT_TOUR_WEAR_VERSION);
    const finisher = tour[0].simulation.results.find(result => result.status === "finished")!;
    expect(finisher.tourWear?.value).toBeGreaterThan(0);
    const nextStart = tour[1].input.riders.find(rider => rider.id === finisher.riderId);
    expect(nextStart?.tourWear).toEqual(finisher.tourWear);
    expect(fixture.tables.official_stage_simulations).toHaveLength(2);
  });

  it("limits medical exclusions to each tour and preserves every locked scenario on retry", async () => {
    const sample = createDemoSimulationInput("sprint-littoral", "medical-batch");
    const editions = ["a", "b"].map(id => ({ id, raceFormat: "stage_race", status: "in_progress",
      engagedRiders: sample.riders.slice(0, 3).map((rider, index) => ({ ...rider, id: `${id}-${index}` })),
      stages: [{ id: `${id}-stage`, stageNumber: 1, departureAt: "2026-10-18T12:00:00Z", distanceKm: 154,
        status: "planned", segments: sample.segments }],
    }));
    const calendar = { editions } as unknown as SeasonRaceCalendar;
    fixture.tables.rider_injuries = ["a-0", "b-0"].map(rider_id => ({ rider_id,
      started_at: "2026-10-17T12:00:00Z", expected_recovery_at: "2026-10-20T12:00:00Z", recovered_at: null }));

    const first = await ensureLockedOfficialRaceSimulations(calendar, new Date("2026-10-18T12:01:00Z"));
    expect(first.a[0].input.unavailableRiderIds).toEqual(["a-0"]);
    expect(first.b[0].input.unavailableRiderIds).toEqual(["b-0"]);
    expect(first.a[0].simulation.results.map(row => row.riderId)).not.toContain("a-0");
    expect(first.b[0].simulation.results.map(row => row.riderId)).not.toContain("b-0");
    expect(fixture.writes.filter(write => write === "insert:official_stage_simulations")).toHaveLength(2);

    const writesBeforeRetry = [...fixture.writes];
    const popularityCallsBeforeRetry = fixture.snapshotPopularity.mock.calls.length;
    const retry = await ensureLockedOfficialRaceSimulations(calendar, new Date("2026-10-18T13:00:00Z"));
    expect(retry).toEqual(first);
    expect(fixture.writes).toEqual(writesBeforeRetry);
    expect(fixture.snapshotPopularity).toHaveBeenCalledTimes(popularityCallsBeforeRetry);
    expect(fixture.writes.filter(write => write.startsWith("delete:")))
      .toEqual(["delete:official_stage_simulation_claims", "delete:official_stage_simulation_claims"]);
  });

  it("freezes popularity once after acquiring the first official stage claim", async () => {
    const sample = createDemoSimulationInput("sprint-littoral", "crowd-snapshot");
    const riders = sample.riders.slice(0, 3).map((rider, index) => ({
      ...rider,
      id: `crowd-${index}`,
      specialAbilities: index === 0 ? ["crowd_surge"] : [],
    }));
    const calendar = {
      seasonId: "season", gameYear: 5,
      editions: [{
        id: "edition", raceFormat: "one_day", status: "in_progress", engagedRiders: riders,
        stages: [{ id: "stage", stageNumber: 1, dayNumber: 8,
          departureAt: "2026-10-18T12:00:00Z", distanceKm: 154, status: "planned", segments: sample.segments }],
      }],
    } as unknown as SeasonRaceCalendar;
    fixture.snapshotPopularity.mockImplementationOnce(async input => ({
      ...input,
      riders: input.riders.map((rider: { id: string }) => rider.id === "crowd-0" ? { ...rider, popularity: 77 } : rider),
    }));
    const first = await ensureLockedOfficialRaceSimulations(calendar, new Date("2026-10-18T12:01:00Z"));
    expect(first.edition[0].input.riders[0].popularity).toBe(77);
    expect(fixture.snapshotPopularity).toHaveBeenCalledWith(
      expect.anything(), expect.objectContaining({ seasonId: "season", gameYear: 5, dayNumber: 8 }),
    );
    const retry = await ensureLockedOfficialRaceSimulations(calendar, new Date("2026-10-18T13:00:00Z"));
    expect(retry).toEqual(first);
    expect(fixture.snapshotPopularity).toHaveBeenCalledOnce();
  });

  it("uses fitness recorded before each fresh stage while preserving locked and earlier starts", async () => {
    const sample = createDemoSimulationInput("sprint-littoral", "stage-fitness");
    const riders = sample.riders.slice(0, 3).map((rider, index) => ({
      ...rider, id: `fitness-${index}`, form: 79,
    }));
    const stages = [
      { dayNumber: 3, departureAt: "2026-12-06T13:00:00Z" },
      { dayNumber: 4, departureAt: "2026-12-07T13:00:00Z" },
      { dayNumber: 5, departureAt: "2026-12-08T13:00:00Z" },
      { dayNumber: 5, departureAt: "2026-12-08T17:00:00Z" },
    ].map((departure, index) => ({ ...departure, id: `fitness-stage-${index + 1}`,
      stageNumber: index + 1, distanceKm: 154, stageType: "road",
      status: "planned", segments: sample.segments,
    }));
    const firstInput = { ...sample, id: stages[0].id, riders, isStageRace: true };
    const firstLocked = {
      stage_id: stages[0].id, race_edition_id: "fitness-edition",
      engine_version: "historical-engine", seed: "historical-first-stage",
      input_data: firstInput, simulation_data: simulateRaceStage(firstInput),
    };
    const originalReplay = structuredClone(firstLocked);
    fixture.tables.official_stage_simulations = [firstLocked];
    const currentRaceFormByRiderId = {
      "fitness-0": { form: 98.21, updatedAt: "2026-12-08T11:00:00Z" },
      "fitness-1": { form: 93.65, updatedAt: "2026-12-08T13:10:00Z" },
    };
    const calendar = {
      seasonId: "season", gameYear: 6, currentDayNumber: 5, currentRaceFormByRiderId,
      editions: [{ id: "fitness-edition", raceFormat: "stage_race", status: "in_progress",
        engagedRiders: riders, stages }],
    } as unknown as SeasonRaceCalendar;

    const runs = await ensureLockedOfficialRaceSimulations(calendar, new Date("2026-12-08T17:01:00Z"));
    expect(runs["fitness-edition"].map(run => run.input.riders.map(rider => rider.form))).toEqual([
      [79, 79, 79],
      [79, 79, 79],
      [98, 79, 79],
      [98, 94, 79],
    ]);
    expect(runs["fitness-edition"][2].simulation.resolvedRiders.find(rider => rider.id === "fitness-0")?.form).toBe(98);
    expect(runs["fitness-edition"][3].simulation.resolvedRiders.find(rider => rider.id === "fitness-1")?.form).toBe(94);
    expect(fixture.tables.official_stage_simulations[0]).toEqual(originalReplay);

    const writes = [...fixture.writes];
    const retry = await ensureLockedOfficialRaceSimulations({ ...calendar, currentRaceFormByRiderId: {} },
      new Date("2026-12-08T18:00:00Z"));
    expect(retry).toEqual(runs);
    expect(fixture.writes).toEqual(writes);
  });

  it("allows care before the next start without reviving a healed abandonment or a missed start", async () => {
    const sample = createDemoSimulationInput("sprint-littoral", "injury-continuation");
    const riders = sample.riders.slice(0, 4).map((rider, index) => ({
      ...rider, id: `medical-${index}`, form: 100, morale: 100,
    }));
    const stages = [18, 19, 20].map((day, index) => ({
      id: `medical-stage-${index + 1}`, stageNumber: index + 1, dayNumber: index + 1,
      departureAt: `2026-10-${day}T12:00:00Z`, distanceKm: 154,
      stageType: "road", status: "planned", segments: sample.segments,
    }));
    const firstInput = { ...sample, id: stages[0].id, riders, isStageRace: true };
    const firstSimulation = simulateRaceStage(firstInput);
    firstSimulation.results = firstSimulation.results.map((result) => ({
      ...result,
      status: result.riderId === "medical-1" ? "did_not_finish" : "finished",
      rank: result.riderId === "medical-1" ? null : result.rank,
      injury: result.riderId === "medical-3" ? null : {
        riderId: result.riderId, segmentNumber: 1, type: "contusion",
        diagnosisCode: "hip_contusion", label: "Contusion", severity: "minor",
        recoveryHours: 48, recoveryDays: 2,
      },
    })) as StageSimulationResult["results"];
    const firstLocked = {
      stage_id: stages[0].id, race_edition_id: "medical-edition",
      engine_version: "historical-engine", seed: "historical-first-stage",
      input_data: firstInput, simulation_data: firstSimulation,
    };
    fixture.tables.official_stage_simulations = [firstLocked];
    fixture.tables.rider_injuries = [0, 1, 2].map((index) => ({
      rider_id: `medical-${index}`, source_stage_id: stages[0].id,
      started_at: "2026-10-18T13:00:00Z",
      expected_recovery_at: index === 2 ? "2026-10-19T20:00:00Z" : "2026-10-18T20:00:00Z",
      recovered_at: index === 2 ? "2026-10-19T20:00:00Z" : "2026-10-18T20:00:00Z",
    }));
    fixture.tables.race_rosters = riders.map((rider, index) => ({
      id: `medical-roster-${index}`, rider_id: rider.id,
    }));
    fixture.tables.stage_results = [0, 1, 2].map((index) => ({
      stage_id: stages[0].id, race_roster_id: `medical-roster-${index}`,
      status: index === 1 ? "did_not_finish" : "finished", injury_id: `injury-${index}`,
    }));
    fixture.tables.stage_rider_unavailabilities = [0, 1, 2].map((index) => ({
      stage_id: stages[0].id, rider_id: `medical-${index}`,
      result_status: index === 1 ? "did_not_finish" : "finished",
    }));
    const calendar = {
      editions: [{ id: "medical-edition", raceFormat: "stage_race", status: "in_progress",
        engagedRiders: riders, stages }],
    } as unknown as SeasonRaceCalendar;
    const before = structuredClone(firstLocked);
    const runs = await ensureLockedOfficialRaceSimulations(calendar, new Date("2026-10-20T12:01:00Z"));
    expect(runs["medical-edition"][1].input.unavailableRiderIds).toEqual(["medical-1", "medical-2"]);
    expect(runs["medical-edition"][2].input.unavailableRiderIds).toEqual(["medical-1", "medical-2"]);
    for (const run of runs["medical-edition"].slice(1)) {
      const starters = run.simulation.results.map((row) => row.riderId);
      expect(starters).toContain("medical-0");
      expect(starters).not.toContain("medical-1");
      expect(starters).not.toContain("medical-2");
    }
    expect(firstLocked).toEqual(before);
  });

  it("keeps a cured rider out after a locked DNS with no stage-result row", async () => {
    const sample = createDemoSimulationInput("sprint-littoral", "locked-medical-dns");
    const riders = sample.riders.slice(0, 3).map((rider, index) => ({ ...rider, id: `dns-${index}` }));
    const stages = [18, 19, 20].map((day, index) => ({
      id: `dns-stage-${index + 1}`, stageNumber: index + 1, dayNumber: index + 1,
      departureAt: `2026-10-${day}T12:00:00Z`, distanceKm: 154,
      stageType: "road", status: "planned", segments: sample.segments,
    }));
    const locked = stages.slice(0, 2).map((stage, index) => {
      const input = { ...sample, id: stage.id, riders, isStageRace: true,
        unavailableRiderIds: index === 1 ? ["dns-0", "rider-in-another-tour"] : [] };
      const simulation = simulateRaceStage(input);
      simulation.results = simulation.results.map((result, rank) => ({
        ...result, status: "finished", rank: rank + 1, injury: null, abandonment: null,
      }));
      return { stage_id: stage.id, race_edition_id: "dns-edition", engine_version: "historical-engine",
        seed: `historical-${index}`, input_data: input, simulation_data: simulation };
    });
    fixture.tables.official_stage_simulations = locked;
    // The rider has healed and no per-rider DNS or injury row is needed to
    // preserve the already locked missed start on the second stage.
    const calendar = {
      editions: [{ id: "dns-edition", raceFormat: "stage_race", status: "in_progress", engagedRiders: riders, stages }],
    } as unknown as SeasonRaceCalendar;
    const before = structuredClone(locked);
    const runs = await ensureLockedOfficialRaceSimulations(calendar, new Date("2026-10-20T12:01:00Z"));
    expect(runs["dns-edition"][2].input.unavailableRiderIds).toEqual(["dns-0"]);
    expect(runs["dns-edition"][2].simulation.results.map((row) => row.riderId)).not.toContain("dns-0");
    const missedStage = runs["dns-edition"][1];
    expect(buildStageSportingUnavailabilityRows({
      stageId: missedStage.stageId, raceEditionId: "dns-edition",
      results: missedStage.simulation.results,
      unavailableRiderIds: missedStage.input.unavailableRiderIds ?? [],
      editionRosterRiderIds: new Set(riders.map((rider) => rider.id)),
      injuryIdByRiderId: new Map(),
    })).toEqual([{
      stage_id: "dns-stage-2", race_edition_id: "dns-edition", rider_id: "dns-0",
      reason: "did_not_start", result_status: "did_not_start", injury_id: null,
    }]);
    expect(fixture.tables.official_stage_simulations.slice(0, 2)).toEqual(before);
  });

  it.each([4, 72])("honours a new diagnosis when catching up two fresh stages %i hours apart", async (gapHours) => {
    const sample = createDemoSimulationInput("sprint-littoral", "fresh-batch-medical");
    const riders = sample.riders.slice(0, 3).map((rider, index) => ({ ...rider, id: `batch-${index}` }));
    const firstDeparture = Date.parse("2026-10-18T12:00:00Z");
    const stages = [firstDeparture, firstDeparture + gapHours * 3_600_000].map((departure, index) => ({
      id: `fresh-stage-${index + 1}`, stageNumber: index + 1, dayNumber: index + 1,
      departureAt: new Date(departure).toISOString(), distanceKm: 154,
      stageType: "road", status: "planned", segments: sample.segments,
    }));
    fixture.forcedInjuryStageId = stages[0].id;
    fixture.forcedInjuryRiderId = "batch-0";
    const calendar = { editions: [{ id: "fresh-edition", raceFormat: "stage_race", status: "in_progress",
      engagedRiders: riders, stages }] } as unknown as SeasonRaceCalendar;
    const runs = await ensureLockedOfficialRaceSimulations(calendar,
      new Date(Date.parse(stages[1].departureAt) + 60_000));
    const second = runs["fresh-edition"][1];
    expect(second.input.unavailableRiderIds?.includes("batch-0")).toBe(gapHours < 48);
    expect(second.simulation.results.some((row) => row.riderId === "batch-0")).toBe(gapHours > 48);
  });
});
