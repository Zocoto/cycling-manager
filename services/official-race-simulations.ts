import "server-only";

import { randomUUID } from "node:crypto";

import type { SeasonRaceCalendar } from "@/lib/game/race-calendar";
import { getStageLiveState } from "@/lib/game/race-live";
import {
  applyOfficialTourWear,
  buildOfficialStageRaceStandings,
  getPersistedStageResultUnavailableRiderIds,
  getPersistedUnavailableRiderIdsAtStageDeparture,
  getTransientStageInjuryWindows,
  isUnavailableForFollowingStage,
  normalizeOfficialStageResultRanks,
  OFFICIAL_RACE_ENGINE_VERSION,
  type LockedOfficialRaceSimulationDirectory,
  type LockedOfficialStageSimulation,
  type PersistedStageRiderUnavailability,
  type RiderUnavailabilityWindow,
} from "@/lib/game/official-race-simulation";
import { createCalendarSimulationInput } from "@/lib/game/race-simulation-demo";
import { buildRaceFavorites } from "@/lib/game/race-favorites";
import {
  getMountainObjectiveRiderIdsByTeam,
  simulateRaceStage,
  type StageSimulationInput,
  type StageSimulationResult,
} from "@/lib/game/race-simulation";
import { TOUR_WEAR_ENGINE_SUFFIX } from "@/lib/game/tour-wear";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { collectChunkedPaginatedRows } from "@/lib/supabase/pagination";
import { snapshotCrowdSurgePopularity } from "@/services/race-rider-popularity";

type OfficialStageSimulationRow = {
  stage_id: string;
  race_edition_id: string;
  engine_version: string;
  seed: string;
  input_data: StageSimulationInput;
  simulation_data: StageSimulationResult;
};

type OfficialSimulationClaimRow = {
  claim_token: string;
  claimed_at: string;
};

type RiderInjuryWindowRow = {
  rider_id: string;
  source_stage_id: string | null;
  started_at: string;
  expected_recovery_at: string;
  recovered_at: string | null;
};

type PersistedUnavailableStageResultRow = {
  stage_id: string;
  race_roster_id: string;
};

type RaceRosterRiderRow = {
  id: string;
  rider_id: string;
};

type PersistedCourseUnavailabilityRow = {
  stage_id: string;
  rider_id: string;
};

const OFFICIAL_SIMULATION_CLAIM_STALE_MS = 120_000;
const OFFICIAL_SIMULATION_POLL_ATTEMPTS = 20;
const OFFICIAL_SIMULATION_POLL_DELAY_MS = 75;
const RECENT_STAGE_RACE_REPAIR_WINDOW_MS = 24 * 60 * 60 * 1_000;
const PERMANENT_STAGE_EXIT_STATUSES = [
  "did_not_start", "did_not_finish", "disqualified", "outside_time_limit",
] as const;

export async function getLockedOfficialRaceSimulations(
  calendar: SeasonRaceCalendar,
  requestedStageIds?: readonly string[],
): Promise<LockedOfficialRaceSimulationDirectory> {
  const calendarStageIds = new Set(
    calendar.editions.flatMap((edition) =>
      edition.stages.map((stage) => stage.id),
    ),
  );
  const stageIds = requestedStageIds
    ? [...new Set(requestedStageIds)].filter((stageId) =>
        calendarStageIds.has(stageId),
      )
    : [...calendarStageIds];
  if (stageIds.length === 0) return {};

  const rows = await loadOfficialStageSimulationRows(stageIds);
  const simulationByStageId = new Map(
    rows.map((row) => [row.stage_id, toLockedSimulation(row)]),
  );
  const directory: LockedOfficialRaceSimulationDirectory = {};

  for (const edition of calendar.editions) {
    const simulations = [...edition.stages]
      .sort(
        (first, second) =>
          first.stageNumber - second.stageNumber ||
          first.id.localeCompare(second.id),
      )
      .flatMap((stage) => {
        const simulation = simulationByStageId.get(stage.id);
        return simulation ? [simulation] : [];
      });
    if (simulations.length > 0) directory[edition.id] = simulations;
  }

  return directory;
}

export async function ensureLockedOfficialRaceSimulations(
  calendar: SeasonRaceCalendar,
  now = new Date(),
  throughStageNumber?: number,
): Promise<LockedOfficialRaceSimulationDirectory> {
  // A replay catch-up limits database reads and locks. The engine still needs
  // the complete route to recognize tour wear and the final road stage.
  const readCalendar = throughStageNumber === undefined ? calendar : {
    ...calendar,
    editions: calendar.editions.map((edition) => ({
      ...edition,
      stages: edition.stages.filter((stage) => stage.stageNumber <= throughStageNumber),
    })),
  };
  const stageIds = readCalendar.editions.flatMap((edition) =>
    edition.stages.map((stage) => stage.id)
  );
  if (stageIds.length === 0) return {};

  const data = await loadOfficialStageSimulationRows(stageIds);
  const lockedByStageId = new Map(
    data.map((row) => [row.stage_id, toLockedSimulation(row)])
  );
  const initiallyLockedStageIds = new Set(lockedByStageId.keys());
  const [
    persistedUnavailabilityWindows,
    persistedStageResultUnavailabilities,
    persistedCourseUnavailabilities,
  ] = await Promise.all([
    loadPersistedRiderUnavailabilityWindows(readCalendar, now),
    loadPersistedStageResultUnavailabilities(readCalendar, now),
    loadPersistedCourseUnavailabilities(readCalendar, now),
  ]);
  const persistedStageUnavailabilities = [
    ...persistedStageResultUnavailabilities,
    ...persistedCourseUnavailabilities,
  ];
  const persistedSourceInjuryKeys = new Set(persistedUnavailabilityWindows.flatMap((window) =>
    window.sourceStageId ? [`${window.sourceStageId}:${window.riderId}`] : [],
  ));
  const directory: LockedOfficialRaceSimulationDirectory = {};

  for (const edition of calendar.editions) {
    const unavailableRiderIds = new Set<string>();
    const transientMedicalWindows: RiderUnavailabilityWindow[] = [];
    const editionRiderIds = new Set(
      edition.engagedRiders.map((rider) => rider.id),
    );
    const editionSimulations: LockedOfficialStageSimulation[] = [];
    const orderedStages = [...edition.stages].sort(
      (first, second) =>
        first.stageNumber - second.stageNumber ||
        first.id.localeCompare(second.id)
    );

    for (const [stageIndex, stage] of orderedStages.entries()) {
      if (throughStageNumber !== undefined && stage.stageNumber > throughStageNumber) break;
      for (const riderId of getPersistedStageResultUnavailableRiderIds({
        raceEditionId: edition.id,
        stageNumber: stage.stageNumber,
        unavailabilities: persistedStageUnavailabilities,
      })) {
        unavailableRiderIds.add(riderId);
      }
      for (const riderId of getPersistedUnavailableRiderIdsAtStageDeparture({
        departureAt: stage.departureAt,
        windows: transientMedicalWindows.length
          ? [...persistedUnavailabilityWindows, ...transientMedicalWindows]
          : persistedUnavailabilityWindows,
      })) {
        // Les fenêtres médicales sont chargées pour tout le lot de courses.
        // Le scénario d'une édition ne conserve que ses propres partants.
        if (editionRiderIds.has(riderId)) unavailableRiderIds.add(riderId);
      }

      let lockedSimulation = lockedByStageId.get(stage.id) ?? null;

      // Une ligne officielle déjà enregistrée appartient à l'historique de la
      // course. Sa version de moteur, ses partants et son résultat restent
      // intacts : seuls les départs encore dépourvus de simulation utilisent
      // la version courante du moteur.
      if (!lockedSimulation) {
        const liveState = getStageLiveState(stage, now);
        if (
          liveState.status === "scheduled" ||
          liveState.status === "cancelled" ||
          edition.engagedRiders.length === 0
        ) {
          break;
        }

        const claimToken = await acquireOfficialSimulationClaim(
          stage.id,
          edition.id,
        );

        if (!claimToken) {
          lockedSimulation = await waitForLockedSimulation(stage.id);
          if (!lockedSimulation) break;
          lockedByStageId.set(stage.id, lockedSimulation);
        } else {
          try {
            const stageProcessingStartedAt = Date.now();
            const standingsBeforeStage =
              edition.raceFormat === "stage_race" &&
              editionSimulations.length > 0
                ? buildOfficialStageRaceStandings(
                    editionSimulations.map((locked) => ({
                      stage: orderedStages.find(
                        (candidate) => candidate.id === locked.stageId,
                      )!,
                      simulation: locked.simulation,
                    })),
                  )
                : null;
            // The roster stores the first start of the tour. A new stage uses
            // the form observed on its own day before the rider departed.
            const currentRaceForm = edition.raceFormat === "stage_race" &&
              stage.stageNumber > 1 && stage.dayNumber === calendar.currentDayNumber
              ? calendar.currentRaceFormByRiderId
              : undefined;
            const departureTimestamp = stage.departureAt ? Date.parse(stage.departureAt) : NaN;
            const stageEdition = currentRaceForm && Number.isFinite(departureTimestamp)
              ? {
                  ...edition,
                  engagedRiders: edition.engagedRiders.map((rider) => {
                    const condition = currentRaceForm[rider.id];
                    return condition && Date.parse(condition.updatedAt) <= departureTimestamp
                      ? { ...rider, form: Math.round(condition.form) }
                      : rider;
                  }),
                }
              : edition;
            const input = await snapshotCrowdSurgePopularity(createCalendarSimulationInput({
              edition: stageEdition,
              stage,
              seed: `${edition.id}:${stage.id}:official`,
              unavailableRiderIds,
            }), {
              admin: createSupabaseAdminClient(),
              seasonId: calendar.seasonId,
              gameYear: calendar.gameYear,
              dayNumber: stage.dayNumber,
            });
            const mountainObjectiveRiderIds =
              getMountainObjectiveRiderIdsByTeam(
                editionSimulations.at(-1)?.simulation.resolvedRiders ?? [],
              );
            const previous = editionSimulations.at(-1);
            const officialInput = applyOfficialTourWear({
              edition,
              stage,
              previous: previous ? { ...previous, stage: orderedStages[stageIndex - 1] } : undefined,
              input: {
                ...input,
                careerAchievementFavorites: buildRaceFavorites({
                  edition: stageEdition,
                  riders: input.riders.filter(rider => !unavailableRiderIds.has(rider.id)),
                  limit: 10,
                }).map(favorite => favorite.rider.id),
                generalClassification: standingsBeforeStage?.general,
                unavailableRiderIds: [...unavailableRiderIds].sort(),
                ...(Object.keys(mountainObjectiveRiderIds).length > 0
                  ? { mountainObjectiveRiderIds }
                  : {}),
              },
            });
            const simulation = normalizeOfficialStageResultRanks(
              simulateRaceStage(officialInput),
            );
            const simulationDurationMs =
              Date.now() - stageProcessingStartedAt;
            const candidate: LockedOfficialStageSimulation = {
              stageId: stage.id,
              raceEditionId: edition.id,
              engineVersion: OFFICIAL_RACE_ENGINE_VERSION +
                (officialInput.tourWearEnabled ? TOUR_WEAR_ENGINE_SUFFIX : ""),
              seed: String(officialInput.seed),
              input: officialInput,
              simulation,
            };
            const persistenceStartedAt = Date.now();
            lockedSimulation = await insertOrReadLockedSimulation(candidate);
            lockedByStageId.set(stage.id, lockedSimulation);
            console.info("official_stage_simulation_completed", {
              raceEditionId: edition.id,
              stageId: stage.id,
              stageNumber: stage.stageNumber,
              riderCount: officialInput.riders.length,
              segmentCount: stage.segments.length,
              simulationDurationMs,
              persistenceDurationMs: Date.now() - persistenceStartedAt,
              durationMs: Date.now() - stageProcessingStartedAt,
            });
          } finally {
            await releaseOfficialSimulationClaim(stage.id, claimToken);
          }
        }
      }

      editionSimulations.push(lockedSimulation);
      const actualStarterIds = new Set(
        lockedSimulation.simulation.results.map((result) => result.riderId),
      );
      // A missed official start is permanent even when no stage_result was
      // written for the absent rider and the medical condition later clears.
      for (const riderId of lockedSimulation.input.unavailableRiderIds ?? []) {
        if (editionRiderIds.has(riderId) && !actualStarterIds.has(riderId)) {
          unavailableRiderIds.add(riderId);
        }
      }
      for (const result of lockedSimulation.simulation.results) {
        if (isUnavailableForFollowingStage(result)) {
          unavailableRiderIds.add(result.riderId);
        }
      }
      // Old official runs use their persisted medical history and any care.
      // Only a newly generated run needs a temporary diagnosis in this batch.
      if (!initiallyLockedStageIds.has(stage.id)) {
        transientMedicalWindows.push(...getTransientStageInjuryWindows({
          stage, simulation: lockedSimulation.simulation, persistedSourceInjuryKeys,
        }));
      }
    }

    if (editionSimulations.length > 0) {
      directory[edition.id] = editionSimulations;
    }
  }

  return directory;
}

async function loadOfficialStageSimulationRows(stageIds: string[]) {
  const admin = createSupabaseAdminClient();
  const { data, error } = await collectChunkedPaginatedRows<
    OfficialStageSimulationRow,
    { message: string },
    string
  >({
    values: stageIds,
    fetchPage: async (chunk, from, to) => {
      const result = await admin
        .from("official_stage_simulations")
        .select(
          "stage_id, race_edition_id, engine_version, seed, input_data, simulation_data"
        )
        .in("stage_id", chunk)
        .order("stage_id", { ascending: true })
        .range(from, to)
        .returns<OfficialStageSimulationRow[]>();
      return { data: result.data, error: result.error };
    },
  });
  assertQuery(error, "les scénarios officiels existants");
  return data ?? [];
}

/**
 * Registre sportif immuable : il est écrit par l'homologation de la course,
 * indépendamment de la Gazette et de l'état médical courant. Il permet de
 * reconstruire une étape sans jamais faire repartir un coureur déjà retiré.
 */
async function loadPersistedCourseUnavailabilities(
  calendar: SeasonRaceCalendar,
  now: Date,
): Promise<PersistedStageRiderUnavailability[]> {
  const activeStageRaceEditions = getRepairableStageRaceEditions(calendar, now);
  const stageById = new Map(
    activeStageRaceEditions.flatMap((edition) =>
      edition.stages.map(
        (stage) =>
          [
            stage.id,
            {
              raceEditionId: edition.id,
              stageNumber: stage.stageNumber,
            },
          ] as const,
      ),
    ),
  );
  const stageIds = [...stageById.keys()];
  if (stageIds.length === 0) return [];

  const admin = createSupabaseAdminClient();
  const { data, error } = await collectChunkedPaginatedRows<
    PersistedCourseUnavailabilityRow,
    { message: string },
    string
  >({
    values: stageIds,
    fetchPage: async (chunk, from, to) => {
      const result = await admin
        .from("stage_rider_unavailabilities")
        .select("stage_id, rider_id")
        .in("stage_id", chunk)
        // Legacy ledger rows may describe an injured finisher. That medical
        // diagnosis alone is not a permanent sporting elimination.
        .in("result_status", PERMANENT_STAGE_EXIT_STATUSES)
        .order("stage_id", { ascending: true })
        .order("rider_id", { ascending: true })
        .range(from, to)
        .returns<PersistedCourseUnavailabilityRow[]>();
      return { data: result.data, error: result.error };
    },
  });
  assertQuery(error, "le registre sportif des non-partants");

  return (data ?? []).flatMap((row) => {
    const stage = stageById.get(row.stage_id);
    return stage
      ? [
          {
            ...stage,
            riderId: row.rider_id,
          },
        ]
      : [];
  });
}

async function loadPersistedStageResultUnavailabilities(
  calendar: SeasonRaceCalendar,
  now: Date,
): Promise<PersistedStageRiderUnavailability[]> {
  const activeStageRaceEditions = getRepairableStageRaceEditions(calendar, now);
  const stageById = new Map(
    activeStageRaceEditions.flatMap((edition) =>
      edition.stages.map(
        (stage) =>
          [
            stage.id,
            {
              raceEditionId: edition.id,
              stageNumber: stage.stageNumber,
            },
          ] as const,
      ),
    ),
  );
  const stageIds = [...stageById.keys()];
  if (stageIds.length === 0) return [];

  const admin = createSupabaseAdminClient();
  const { data: resultRows, error: resultError } =
    await collectChunkedPaginatedRows<
      PersistedUnavailableStageResultRow,
      { message: string },
      string
    >({
      values: stageIds,
      fetchPage: async (chunk, from, to) => {
        const result = await admin
          .from("stage_results")
          .select("stage_id, race_roster_id")
          .in("stage_id", chunk)
          .in("status", PERMANENT_STAGE_EXIT_STATUSES)
          .order("stage_id", { ascending: true })
          .order("race_roster_id", { ascending: true })
          .range(from, to)
          .returns<PersistedUnavailableStageResultRow[]>();
        return { data: result.data, error: result.error };
      },
    });
  assertQuery(resultError, "les non-partants officiels deja enregistres");

  const rosterIds = [
    ...new Set((resultRows ?? []).map((row) => row.race_roster_id)),
  ];
  if (rosterIds.length === 0) return [];

  const { data: rosterRows, error: rosterError } =
    await collectChunkedPaginatedRows<
      RaceRosterRiderRow,
      { message: string },
      string
    >({
      values: rosterIds,
      fetchPage: async (chunk, from, to) => {
        const result = await admin
          .from("race_rosters")
          .select("id, rider_id")
          .in("id", chunk)
          .order("id", { ascending: true })
          .range(from, to)
          .returns<RaceRosterRiderRow[]>();
        return { data: result.data, error: result.error };
      },
    });
  assertQuery(rosterError, "l'identite des non-partants officiels");

  const riderIdByRosterId = new Map(
    (rosterRows ?? []).map((row) => [row.id, row.rider_id]),
  );
  return (resultRows ?? []).flatMap((row) => {
    const stage = stageById.get(row.stage_id);
    const riderId = riderIdByRosterId.get(row.race_roster_id);
    return stage && riderId
      ? [
          {
            ...stage,
            riderId,
          },
        ]
      : [];
  });
}

async function loadPersistedRiderUnavailabilityWindows(
  calendar: SeasonRaceCalendar,
  now: Date,
): Promise<RiderUnavailabilityWindow[]> {
  const activeStageRaceEditions = getRepairableStageRaceEditions(calendar, now);
  const riderIds = [
    ...new Set(
      activeStageRaceEditions.flatMap((edition) =>
        edition.engagedRiders.map((rider) => rider.id),
      ),
    ),
  ];
  const departureTimestamps = activeStageRaceEditions
    .flatMap((edition) => edition.stages)
    .flatMap((stage) => {
      const timestamp = stage.departureAt
        ? Date.parse(stage.departureAt)
        : Number.NaN;
      return Number.isFinite(timestamp) ? [timestamp] : [];
    });
  if (riderIds.length === 0 || departureTimestamps.length === 0) return [];

  const earliestDepartureAt = new Date(
    Math.min(...departureTimestamps),
  ).toISOString();
  const latestDepartureAt = new Date(
    Math.max(...departureTimestamps),
  ).toISOString();
  const admin = createSupabaseAdminClient();
  const { data, error } = await collectChunkedPaginatedRows<
    RiderInjuryWindowRow,
    { message: string },
    string
  >({
    values: riderIds,
    fetchPage: async (chunk, from, to) => {
      const result = await admin
        .from("rider_injuries")
        .select(
          "rider_id, source_stage_id, started_at, expected_recovery_at, recovered_at",
        )
        .in("rider_id", chunk)
        .lte("started_at", latestDepartureAt)
        .gt("expected_recovery_at", earliestDepartureAt)
        .order("rider_id", { ascending: true })
        .order("started_at", { ascending: true })
        .range(from, to)
        .returns<RiderInjuryWindowRow[]>();
      return { data: result.data, error: result.error };
    },
  });
  assertQuery(error, "les indisponibilites medicales des partants");

  return (data ?? []).map((row) => ({
    riderId: row.rider_id,
    sourceStageId: row.source_stage_id,
    startedAt: row.started_at,
    expectedRecoveryAt: row.expected_recovery_at,
    recoveredAt: row.recovered_at,
  }));
}

function getRepairableStageRaceEditions(
  calendar: SeasonRaceCalendar,
  now: Date,
) {
  const recentFinishThreshold =
    now.getTime() - RECENT_STAGE_RACE_REPAIR_WINDOW_MS;

  return calendar.editions.filter((edition) => {
    if (edition.raceFormat !== "stage_race" || edition.status === "cancelled") {
      return false;
    }

    const states = edition.stages.map((stage) =>
      getStageLiveState(stage, now),
    );
    const hasStarted = states.some(
      (state) => state.status === "live" || state.status === "finished",
    );
    if (!hasStarted) return false;

    const hasRemainingStage = states.some(
      (state) => state.status === "scheduled" || state.status === "live",
    );
    if (hasRemainingStage) return true;

    const latestFinishTimestamp = Math.max(
      ...states.flatMap((state) => {
        const timestamp = state.endsAt ? Date.parse(state.endsAt) : Number.NaN;
        return Number.isFinite(timestamp) ? [timestamp] : [];
      }),
    );
    return latestFinishTimestamp >= recentFinishThreshold;
  });
}

async function acquireOfficialSimulationClaim(
  stageId: string,
  raceEditionId: string,
) {
  const admin = createSupabaseAdminClient();
  const claimToken = randomUUID();
  const inserted = await admin
    .from("official_stage_simulation_claims")
    .insert({
      stage_id: stageId,
      race_edition_id: raceEditionId,
      claim_token: claimToken,
    })
    .select("claim_token, claimed_at")
    .single<OfficialSimulationClaimRow>();

  if (!inserted.error && inserted.data) return claimToken;
  if (inserted.error?.code !== "23505") {
    assertQuery(inserted.error, "la réservation du calcul officiel");
  }

  const existing = await admin
    .from("official_stage_simulation_claims")
    .select("claim_token, claimed_at")
    .eq("stage_id", stageId)
    .maybeSingle<OfficialSimulationClaimRow>();
  assertQuery(existing.error, "la réservation officielle en cours");
  if (!existing.data) return null;

  const staleBefore = new Date(
    Date.now() - OFFICIAL_SIMULATION_CLAIM_STALE_MS,
  ).toISOString();
  if (
    Date.parse(existing.data.claimed_at) >=
    Date.now() - OFFICIAL_SIMULATION_CLAIM_STALE_MS
  ) {
    return null;
  }

  const takeover = await admin
    .from("official_stage_simulation_claims")
    .update({
      race_edition_id: raceEditionId,
      claim_token: claimToken,
      claimed_at: new Date().toISOString(),
    })
    .eq("stage_id", stageId)
    .eq("claim_token", existing.data.claim_token)
    .lt("claimed_at", staleBefore)
    .select("claim_token, claimed_at")
    .maybeSingle<OfficialSimulationClaimRow>();
  assertQuery(takeover.error, "la reprise d’un calcul officiel interrompu");
  return takeover.data?.claim_token === claimToken ? claimToken : null;
}

async function waitForLockedSimulation(stageId: string) {
  const admin = createSupabaseAdminClient();

  for (
    let attempt = 0;
    attempt < OFFICIAL_SIMULATION_POLL_ATTEMPTS;
    attempt += 1
  ) {
    const existing = await admin
      .from("official_stage_simulations")
      .select(
        "stage_id, race_edition_id, engine_version, seed, input_data, simulation_data",
      )
      .eq("stage_id", stageId)
      .maybeSingle<OfficialStageSimulationRow>();
    assertQuery(existing.error, "le scénario officiel calculé en parallèle");
    if (existing.data) {
      return toLockedSimulation(existing.data);
    }

    if (attempt + 1 < OFFICIAL_SIMULATION_POLL_ATTEMPTS) {
      await new Promise((resolve) =>
        setTimeout(resolve, OFFICIAL_SIMULATION_POLL_DELAY_MS),
      );
    }
  }

  return null;
}

async function releaseOfficialSimulationClaim(
  stageId: string,
  claimToken: string,
) {
  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("official_stage_simulation_claims")
    .delete()
    .eq("stage_id", stageId)
    .eq("claim_token", claimToken);

  if (error) {
    console.error(
      "Impossible de libérer la réservation du calcul officiel.",
      error,
    );
  }
}

async function insertOrReadLockedSimulation(
  candidate: LockedOfficialStageSimulation
) {
  const admin = createSupabaseAdminClient();
  const inserted = await admin
    .from("official_stage_simulations")
    .insert({
      stage_id: candidate.stageId,
      race_edition_id: candidate.raceEditionId,
      engine_version: candidate.engineVersion,
      seed: candidate.seed,
      input_data: candidate.input,
      simulation_data: candidate.simulation,
    })
    .select(
      "stage_id, race_edition_id, engine_version, seed, input_data, simulation_data"
    )
    .single<OfficialStageSimulationRow>();

  if (!inserted.error && inserted.data) {
    return toLockedSimulation(inserted.data);
  }
  if (inserted.error?.code !== "23505") {
    assertQuery(inserted.error, "le verrouillage du scénario officiel");
  }

  const existing = await admin
    .from("official_stage_simulations")
    .select(
      "stage_id, race_edition_id, engine_version, seed, input_data, simulation_data"
    )
    .eq("stage_id", candidate.stageId)
    .single<OfficialStageSimulationRow>();
  assertQuery(existing.error, "le scénario officiel verrouillé en parallèle");
  return toLockedSimulation(existing.data!);
}

function toLockedSimulation(
  row: OfficialStageSimulationRow
): LockedOfficialStageSimulation {
  return {
    stageId: row.stage_id,
    raceEditionId: row.race_edition_id,
    engineVersion: row.engine_version,
    seed: row.seed,
    input: row.input_data,
    simulation: normalizeOfficialStageResultRanks(row.simulation_data),
  };
}

function assertQuery(
  error: { message: string } | null,
  subject: string
): asserts error is null {
  if (error) {
    throw new Error(`Impossible de charger ${subject} : ${error.message}`);
  }
}
