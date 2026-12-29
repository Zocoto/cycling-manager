import type {
  RaceCalendarEdition,
  RaceCalendarStage,
  RaceFormat,
} from "./race-calendar";
import { createCalendarSimulationInput } from "./race-simulation-demo";
import { getEstimatedStageFinishAt } from "./race-live";
import { buildPersistedGeneralClassification } from "./race-results";
import { removeOneDayRaceMountainPrimes } from "./race-profiles";
import { calculateStageRaceTimeBonuses } from "./race-time-bonuses";
import {
  assignStageRaceJerseys,
  getStageRaceJerseyByRiderId,
  getStageRaceJerseyVisuals,
} from "./stage-race-jerseys";
import {
  buildStageRaceStandings,
  getMountainObjectiveRiderIdsByTeam,
  simulateRaceStage,
  type StageRaceStandings,
  type StageSimulationInput,
  type StageSimulationResult,
} from "./race-simulation";
import { CURRENT_TOUR_WEAR_VERSION, getInitialTourWear, isTourWearScheduled, recoverTourWear } from "./tour-wear";

export type OfficialStageSimulationRun = {
  stage: RaceCalendarStage;
  input: StageSimulationInput;
  simulation: StageSimulationResult;
};

export type OfficialStageSimulationContext = OfficialStageSimulationRun & {
  standings: StageRaceStandings | null;
  standingsBeforeStage: StageRaceStandings | null;
};

export function applyOfficialTourWear({
  edition,
  stage,
  input,
  previous,
}: {
  edition: Pick<RaceCalendarEdition, "raceFormat" | "stages">;
  stage: RaceCalendarStage;
  input: StageSimulationInput;
  previous?: Pick<OfficialStageSimulationRun, "stage" | "input" | "simulation">;
}): StageSimulationInput {
  if (!input.isStageRace) return input;

  // The first locked stage determines the rules for the entire edition.
  // Later deploys cannot put a tour already under way on a different scale.
  const enabled = previous
    ? previous.input.tourWearEnabled === true
    : stage.stageNumber === 1 && isTourWearScheduled(edition);
  if (!enabled) return input;

  const previousWearByRiderId = new Map(
    previous?.simulation.results.map((result) => [result.riderId, result.tourWear]),
  );
  const daysElapsed = previous ? stage.dayNumber - previous.stage.dayNumber : 0;
  return {
    ...input,
    tourWearEnabled: true,
    // Historical locks predate the version field. Keep their original scale.
    tourWearVersion: previous ? previous.input.tourWearVersion ?? 1 : CURRENT_TOUR_WEAR_VERSION,
    riders: input.riders.map((rider) => ({
      ...rider,
      tourWear: recoverTourWear(
        previousWearByRiderId.get(rider.id) ?? getInitialTourWear(rider),
        rider.ratings.recovery,
        daysElapsed,
      ),
    })),
  };
}

/**
 * Le général utilisé par le moteur et le replay doit suivre les mêmes
 * bonifications que le classement général officiellement persisté.
 * Les points et le classement par équipes conservent leur calcul existant.
 */
export function buildOfficialStageRaceStandings(
  runs: readonly Pick<OfficialStageSimulationRun, "stage" | "simulation">[],
): StageRaceStandings {
  const rawStandings = buildStageRaceStandings(
    runs.map((run) => run.simulation),
  );
  const riderAgeById = new Map(
    runs.flatMap((run) =>
      run.simulation.resolvedRiders.map((rider) => [rider.id, rider.age] as const),
    ),
  );
  const persistedStageResults = runs.map(({ stage, simulation }) => {
    if (stage.id !== simulation.stageId) {
      throw new Error(`Simulation et étape incohérentes : ${stage.id}.`);
    }
    const ridersById = new Map(
      simulation.resolvedRiders.map((rider) => [rider.id, rider]),
    );
    const bonuses = calculateStageRaceTimeBonuses({
      raceFormat: "stage_race",
      stageType: stage.stageType,
      simulation,
    });
    return simulation.results.map((result) => {
      const rider = ridersById.get(result.riderId);
      if (!rider) {
        throw new Error(`Coureur absent de la simulation : ${result.riderId}.`);
      }
      return {
        riderId: result.riderId,
        riderName: rider.name,
        teamId: rider.teamId,
        teamName: rider.teamName,
        rank: result.rank,
        status: result.status,
        elapsedTimeMs:
          result.status === "finished"
            ? result.elapsedTimeSeconds * 1_000
            : null,
        timeBonusSeconds: bonuses[result.riderId] ?? 0,
        timePenaltySeconds: 0,
        abandonmentReason: null,
      };
    });
  });
  const general = buildPersistedGeneralClassification(persistedStageResults)
    .filter(
      (result) =>
        result.status === "finished" && result.elapsedTimeMs !== null,
    )
    .map((result) => ({
      riderId: result.riderId,
      elapsedTimeSeconds: Math.round((result.elapsedTimeMs ?? 0) / 1_000),
    }));

  return {
    ...rawStandings,
    general,
    youth: general.filter(
      (result) => (riderAgeById.get(result.riderId) ?? 99) < 25,
    ),
  };
}

export const OFFICIAL_RACE_ENGINE_VERSION =
  "2026.12-road-race-dynamics-v71";

export type LockedOfficialStageSimulation = {
  stageId: string;
  raceEditionId: string;
  engineVersion: string;
  seed: string;
  input: StageSimulationInput;
  simulation: StageSimulationResult;
};

export type LockedOfficialRaceSimulationDirectory = Record<
  string,
  LockedOfficialStageSimulation[]
>;

export function sanitizeOfficialStageSimulationForRaceFormat({
  raceFormat,
  input,
  simulation,
}: {
  raceFormat: RaceFormat;
  input: StageSimulationInput;
  simulation: StageSimulationResult;
}) {
  if (raceFormat !== "one_day") {
    return { input, simulation };
  }

  const segments = removeOneDayRaceMountainPrimes(input.segments, raceFormat);
  const primes = simulation.primes.filter(
    (prime) => prime.prime.type !== "mountain",
  );
  const sanitizedInput =
    segments === input.segments ? input : { ...input, segments };
  const sanitizedSimulation =
    primes.length === simulation.primes.length &&
    Object.keys(simulation.mountainPoints).length === 0
      ? simulation
      : {
          ...simulation,
          primes,
          mountainPoints: {},
        };

  return {
    input: sanitizedInput,
    simulation: sanitizedSimulation,
  };
}

function hydrateLockedRiderVisualMetadata({
  edition,
  input,
  simulation,
}: {
  edition: RaceCalendarEdition;
  input: StageSimulationInput;
  simulation: StageSimulationResult;
}) {
  const metadataByRiderId = new Map(
    edition.engagedRiders.map((rider) => [rider.id, rider]),
  );
  const hydrateRider = (rider: StageSimulationInput["riders"][number]) => {
    const current = metadataByRiderId.get(rider.id);
    if (!current) return rider;
    const avatarProfileKey = current.avatarProfileKey ?? rider.avatarProfileKey;
    const avatarSeed = current.avatarSeed ?? rider.avatarSeed;
    const nationalChampionships =
      current.nationalChampionships ?? rider.nationalChampionships;
    const shouldHydrateTeamJersey =
      !rider.teamJersey && current.teamJersey !== undefined;
    const teamJersey = rider.teamJersey ?? current.teamJersey;
    const teamPrimaryColor = shouldHydrateTeamJersey
      ? current.teamPrimaryColor
      : rider.teamPrimaryColor;
    const teamSecondaryColor = shouldHydrateTeamJersey
      ? current.teamSecondaryColor
      : rider.teamSecondaryColor;
    if (
      avatarProfileKey === rider.avatarProfileKey &&
      avatarSeed === rider.avatarSeed &&
      nationalChampionships === rider.nationalChampionships &&
      teamJersey === rider.teamJersey &&
      teamPrimaryColor === rider.teamPrimaryColor &&
      teamSecondaryColor === rider.teamSecondaryColor
    ) {
      return rider;
    }
    return {
      ...rider,
      avatarProfileKey,
      avatarSeed,
      nationalChampionships,
      teamPrimaryColor,
      teamSecondaryColor,
      ...(teamJersey ? { teamJersey } : {}),
    };
  };

  const hydratedInputRiders = input.riders.map(hydrateRider);
  const hydratedResolvedRiders = simulation.resolvedRiders.map(hydrateRider);
  const inputChanged = hydratedInputRiders.some(
    (rider, index) => rider !== input.riders[index],
  );
  const simulationChanged = hydratedResolvedRiders.some(
    (rider, index) => rider !== simulation.resolvedRiders[index],
  );

  return {
    input: inputChanged ? { ...input, riders: hydratedInputRiders } : input,
    simulation: simulationChanged
      ? { ...simulation, resolvedRiders: hydratedResolvedRiders }
      : simulation,
  };
}

/**
 * Les résultats d'un scénario verrouillé restent immuables, mais son replay
 * doit présenter les rôles explicitement enregistrés avant le départ. Les
 * anciens scénarios pouvaient écraser ces choix avec le leader automatique du
 * tour. Le rôle `auto` reste, lui, celui déjà résolu dans le scénario.
 */
function hydrateLockedRiderStageRoles({
  stage,
  input,
  simulation,
}: {
  stage: RaceCalendarStage;
  input: StageSimulationInput;
  simulation: StageSimulationResult;
}) {
  const roleOverrides = stage.riderRoleOverrides;
  if (!roleOverrides) return { input, simulation };

  const hydrateRider = (rider: StageSimulationInput["riders"][number]) => {
    const preparedRole = roleOverrides[rider.id];
    if (
      !preparedRole ||
      preparedRole === "auto" ||
      preparedRole === rider.role
    ) {
      return rider;
    }
    return { ...rider, role: preparedRole };
  };
  const hydratedInputRiders = input.riders.map(hydrateRider);
  const hydratedResolvedRiders = simulation.resolvedRiders.map(hydrateRider);
  const inputChanged = hydratedInputRiders.some(
    (rider, index) => rider !== input.riders[index],
  );
  const simulationChanged = hydratedResolvedRiders.some(
    (rider, index) => rider !== simulation.resolvedRiders[index],
  );

  return {
    input: inputChanged ? { ...input, riders: hydratedInputRiders } : input,
    simulation: simulationChanged
      ? { ...simulation, resolvedRiders: hydratedResolvedRiders }
      : simulation,
  };
}

function decorateStageRaceJerseys({
  edition,
  stage,
  input,
  simulation,
  standingsBeforeStage,
}: {
  edition: Pick<RaceCalendarEdition, "countryCode" | "isGrandTour">;
  stage: RaceCalendarStage;
  input: StageSimulationInput;
  simulation: StageSimulationResult;
  standingsBeforeStage: StageRaceStandings | null;
}) {
  const jerseyVisuals = getStageRaceJerseyVisuals(edition);
  const classificationJerseyByRiderId = getStageRaceJerseyByRiderId(
    assignStageRaceJerseys(standingsBeforeStage),
  );
  const nationalChampionshipDiscipline =
    stage.stageType === "individual_time_trial" ||
    stage.stageType === "prologue"
      ? "time_trial"
      : "road";
  const decorateRider = (rider: StageSimulationInput["riders"][number]) => {
    const classificationJersey =
      classificationJerseyByRiderId.get(rider.id) ?? null;
    const classificationJerseyVisual = classificationJersey
      ? jerseyVisuals[classificationJersey]
      : null;
    const activeNationalChampion =
      rider.nationalChampionships?.[nationalChampionshipDiscipline] ?? null;
    const activeContinentalChampion =
      rider.continentalChampionships?.[nationalChampionshipDiscipline] ?? null;
    const activeQuadrennialChampion = rider.quadrennialChampionships?.[nationalChampionshipDiscipline] ?? null;
    const activeWorldChampion =
      rider.worldChampionships?.[nationalChampionshipDiscipline] ?? null;
    if (
      classificationJersey === (rider.classificationJersey ?? null) &&
      classificationJerseyVisual ===
        (rider.classificationJerseyVisual ?? null) &&
      activeNationalChampion === (rider.activeNationalChampion ?? null) &&
      activeWorldChampion === (rider.activeWorldChampion ?? null) &&
      activeQuadrennialChampion === (rider.activeQuadrennialChampion ?? null) &&
      activeContinentalChampion === (rider.activeContinentalChampion ?? null)
    ) {
      return rider;
    }
    return {
      ...rider,
      classificationJersey,
      classificationJerseyVisual,
      activeNationalChampion,
      activeWorldChampion,
      activeQuadrennialChampion,
      activeContinentalChampion,
    };
  };
  const decoratedInputRiders = input.riders.map(decorateRider);
  const decoratedResolvedRiders = simulation.resolvedRiders.map(decorateRider);
  const inputChanged = decoratedInputRiders.some(
    (rider, index) => rider !== input.riders[index],
  );
  const simulationChanged = decoratedResolvedRiders.some(
    (rider, index) => rider !== simulation.resolvedRiders[index],
  );

  return {
    input: inputChanged ? { ...input, riders: decoratedInputRiders } : input,
    simulation: simulationChanged
      ? { ...simulation, resolvedRiders: decoratedResolvedRiders }
      : simulation,
  };
}

export function isUnavailableForFollowingStage(
  result: StageSimulationResult["results"][number],
) {
  // A classified rider may recover before the next start. Only a sporting
  // elimination is permanent; medical availability is checked at departure.
  return result.status !== "finished";
}

export type RiderUnavailabilityWindow = {
  riderId: string;
  sourceStageId?: string | null;
  startedAt: string;
  expectedRecoveryAt: string;
  recoveredAt: string | null;
};

/**
 * Catch-up can generate several stages before their medical rows are saved.
 * These temporary windows use the live finish clock and the diagnosis only;
 * a persisted medical record, including any care, always takes precedence.
 */
export function getTransientStageInjuryWindows({
  stage,
  simulation,
  persistedSourceInjuryKeys,
}: {
  stage: Pick<RaceCalendarStage, "id" | "departureAt" | "distanceKm">;
  simulation: Pick<StageSimulationResult, "results">;
  persistedSourceInjuryKeys?: ReadonlySet<string>;
}): RiderUnavailabilityWindow[] {
  const finishedAt = getEstimatedStageFinishAt(stage);
  if (!finishedAt) return [];
  const startedTimestamp = Date.parse(finishedAt);
  const windows = new Map<string, RiderUnavailabilityWindow>();
  for (const result of simulation.results) {
    if (result.status !== "finished" || !result.injury ||
      persistedSourceInjuryKeys?.has(`${stage.id}:${result.riderId}`)) continue;
    const recoveryHours = result.injury.recoveryHours;
    if (!Number.isFinite(recoveryHours) || recoveryHours <= 0) continue;
    windows.set(result.riderId, {
      riderId: result.riderId, sourceStageId: stage.id,
      startedAt: finishedAt,
      expectedRecoveryAt: new Date(startedTimestamp + recoveryHours * 3_600_000).toISOString(),
      recoveredAt: null,
    });
  }
  return [...windows.values()];
}

export type PersistedStageRiderUnavailability = {
  raceEditionId: string;
  stageNumber: number;
  riderId: string;
};

/**
 * Les blessures persistées peuvent être créées après la simulation (fatigue,
 * soin, incident extérieur à la course). On les évalue à l'heure de départ de
 * l'étape, et non avec `now()`, afin qu'une réparation historique conserve la
 * bonne liste de partants même si le coureur a récupéré depuis.
 */
export function getPersistedUnavailableRiderIdsAtStageDeparture({
  departureAt,
  windows,
}: {
  departureAt: string | null;
  windows: readonly RiderUnavailabilityWindow[];
}) {
  if (!departureAt) return [];

  const departureTimestamp = Date.parse(departureAt);
  if (!Number.isFinite(departureTimestamp)) return [];

  return [
    ...new Set(
      windows.flatMap((window) => {
        const startedTimestamp = Date.parse(window.startedAt);
        const expectedRecoveryTimestamp = Date.parse(window.expectedRecoveryAt);
        const recoveredTimestamp = window.recoveredAt
          ? Date.parse(window.recoveredAt)
          : Number.POSITIVE_INFINITY;

        return Number.isFinite(startedTimestamp) &&
          Number.isFinite(expectedRecoveryTimestamp) &&
          startedTimestamp <= departureTimestamp &&
          expectedRecoveryTimestamp > departureTimestamp &&
          recoveredTimestamp > departureTimestamp
          ? [window.riderId]
          : [];
      }),
    ),
  ].sort();
}

/**
 * Les résultats officiels déjà enregistrés restent la source de vérité si un
 * ancien scénario verrouillé a divergé depuis. Un abandon, non-départ ou une
 * élimination interdit de reprendre le départ plus tard dans le tour.
 */
export function getPersistedStageResultUnavailableRiderIds({
  raceEditionId,
  stageNumber,
  unavailabilities,
}: {
  raceEditionId: string;
  stageNumber: number;
  unavailabilities: readonly PersistedStageRiderUnavailability[];
}) {
  return [
    ...new Set(
      unavailabilities.flatMap((unavailability) =>
        unavailability.raceEditionId === raceEditionId &&
        unavailability.stageNumber < stageNumber
          ? [unavailability.riderId]
          : [],
      ),
    ),
  ].sort();
}

export function simulationStartsUnavailableRider(
  simulation: Pick<StageSimulationResult, "results">,
  unavailableRiderIds: ReadonlySet<string>,
) {
  // Diagnostic only: detecting a historical inconsistency must never trigger
  // an implicit resimulation of an already locked official stage.
  return simulation.results.some((result) =>
    unavailableRiderIds.has(result.riderId),
  );
}

export function officialStageSimulationCoversRoster({
  resultRiderIds,
  unavailableRiderIds,
  rosterRiderIds,
}: {
  resultRiderIds: readonly string[];
  unavailableRiderIds: readonly string[];
  rosterRiderIds: readonly string[];
}) {
  const rosterIds = new Set(rosterRiderIds);
  // Le registre médical peut contenir des coureurs d'autres courses. Les
  // non-partants déjà retirés du contexte de classement n'en font plus partie
  // non plus : seuls les indisponibles de cette startlist restent à couvrir.
  const accountedRiderIds = new Set([
    ...resultRiderIds,
    ...unavailableRiderIds.filter((riderId) => rosterIds.has(riderId)),
  ]);
  return (
    accountedRiderIds.size === rosterIds.size &&
    [...accountedRiderIds].every((riderId) => rosterIds.has(riderId))
  );
}

export function normalizeOfficialStageResultRanks(
  simulation: StageSimulationResult,
): StageSimulationResult {
  const finishedResults = simulation.results
    .filter((result) => result.status === "finished")
    .sort(
      (first, second) =>
        (first.rank ?? Number.MAX_SAFE_INTEGER) -
          (second.rank ?? Number.MAX_SAFE_INTEGER) ||
        first.elapsedTimeSeconds - second.elapsedTimeSeconds ||
        first.riderId.localeCompare(second.riderId),
    );
  const rankByRiderId = new Map(
    finishedResults.map((result, index) => [result.riderId, index + 1]),
  );
  let changed = false;
  const results = simulation.results.map((result) => {
    if (result.status !== "finished") return result;
    const rank = rankByRiderId.get(result.riderId)!;
    if (result.rank === rank) return result;
    changed = true;
    return { ...result, rank };
  });

  return changed ? { ...simulation, results } : simulation;
}

/**
 * Produit une seule chronologie canonique pour une édition entière. Le live,
 * le replay et la consolidation serveur utilisent cette fonction afin que la
 * liste des partants des étapes suivantes et tous les tirages restent alignés.
 */
export function simulateOfficialRaceEdition(
  edition: RaceCalendarEdition,
): OfficialStageSimulationRun[] {
  const unavailableRiderIds = new Set<string>();
  const transientMedicalWindows: RiderUnavailabilityWindow[] = [];
  const orderedStages = [...edition.stages].sort(
    (first, second) =>
      first.stageNumber - second.stageNumber ||
      first.id.localeCompare(second.id),
  );

  const runs: OfficialStageSimulationRun[] = [];

  for (const stage of orderedStages) {
    for (const riderId of getPersistedUnavailableRiderIdsAtStageDeparture({
      departureAt: stage.departureAt, windows: transientMedicalWindows,
    })) unavailableRiderIds.add(riderId);
    const standingsBeforeStage =
      edition.raceFormat === "stage_race" && runs.length > 0
        ? buildOfficialStageRaceStandings(runs)
        : null;
    const baseInput = createCalendarSimulationInput({
      edition,
      stage,
      seed: edition.id + ":" + stage.id + ":official",
      unavailableRiderIds,
    });
    const mountainObjectiveRiderIds = getMountainObjectiveRiderIdsByTeam(
      runs.at(-1)?.simulation.resolvedRiders ?? [],
    );
    const input = applyOfficialTourWear({
      edition,
      stage,
      previous: runs.at(-1),
      input: {
        ...baseInput,
        generalClassification: standingsBeforeStage?.general,
        unavailableRiderIds: [...unavailableRiderIds].sort(),
        ...(Object.keys(mountainObjectiveRiderIds).length > 0
          ? { mountainObjectiveRiderIds }
          : {}),
      },
    });
    const simulation = simulateRaceStage(input);

    for (const result of simulation.results) {
      if (isUnavailableForFollowingStage(result)) {
        unavailableRiderIds.add(result.riderId);
      }
    }
    transientMedicalWindows.push(...getTransientStageInjuryWindows({ stage, simulation }));

    runs.push({ stage, input, simulation });
  }

  return runs;
}

export function getOfficialStageSimulationContext({
  edition,
  stageId,
  lockedSimulations = [],
}: {
  edition: RaceCalendarEdition;
  stageId: string;
  lockedSimulations?: LockedOfficialStageSimulation[];
}): OfficialStageSimulationContext {
  const lockedByStageId = new Map(
    lockedSimulations.map((simulation) => [simulation.stageId, simulation]),
  );
  const selectedLockedSimulation = lockedByStageId.get(stageId);

  if (selectedLockedSimulation) {
    const orderedStages = [...edition.stages].sort(
      (first, second) =>
        first.stageNumber - second.stageNumber ||
        first.id.localeCompare(second.id),
    );
    const selectedIndex = orderedStages.findIndex(
      (stage) => stage.id === stageId,
    );
    const stage = orderedStages[selectedIndex];
    if (!stage) {
      throw new Error(
        `L'étape ${stageId} n'appartient pas à l'édition ${edition.id}.`,
      );
    }
    const simulationsThroughStage = orderedStages
      .slice(0, selectedIndex + 1)
      .map((candidateStage) => lockedByStageId.get(candidateStage.id))
      .filter(
        (simulation): simulation is LockedOfficialStageSimulation =>
          simulation !== undefined,
      );
    const simulationsBeforeStage = orderedStages
      .slice(0, selectedIndex)
      .map((candidateStage) => lockedByStageId.get(candidateStage.id))
      .filter(
        (simulation): simulation is LockedOfficialStageSimulation =>
          simulation !== undefined,
      );
    const standingsBeforeStage =
      edition.raceFormat === "stage_race" && simulationsBeforeStage.length > 0
        ? buildOfficialStageRaceStandings(
            simulationsBeforeStage.map((lockedSimulation) => ({
              stage: orderedStages.find(
                (candidate) => candidate.id === lockedSimulation.stageId,
              )!,
              simulation: lockedSimulation.simulation,
            })),
          )
        : null;

    const sanitizedLockedSimulationData =
      sanitizeOfficialStageSimulationForRaceFormat({
        raceFormat: edition.raceFormat,
        input: selectedLockedSimulation.input,
        simulation: selectedLockedSimulation.simulation,
      });

    const hydratedLockedSimulationData = hydrateLockedRiderVisualMetadata({
      edition,
      input: sanitizedLockedSimulationData.input,
      simulation: sanitizedLockedSimulationData.simulation,
    });

    const roleHydratedLockedSimulationData = hydrateLockedRiderStageRoles({
      stage,
      input: hydratedLockedSimulationData.input,
      simulation: hydratedLockedSimulationData.simulation,
    });

    const decoratedLockedSimulationData = decorateStageRaceJerseys({
      edition,
      stage,
      input: roleHydratedLockedSimulationData.input,
      simulation: roleHydratedLockedSimulationData.simulation,
      standingsBeforeStage,
    });

    return {
      stage,
      input: decoratedLockedSimulationData.input,
      simulation: decoratedLockedSimulationData.simulation,
      standings:
        edition.raceFormat === "stage_race"
          ? buildOfficialStageRaceStandings(
              simulationsThroughStage.map((lockedSimulation) => ({
                stage: orderedStages.find(
                  (candidate) => candidate.id === lockedSimulation.stageId,
                )!,
                simulation: lockedSimulation.simulation,
              })),
            )
          : null,
      standingsBeforeStage,
    };
  }

  const runs = simulateOfficialRaceEdition(edition);
  const selectedIndex = runs.findIndex((run) => run.stage.id === stageId);

  if (selectedIndex < 0) {
    throw new Error(
      `L'étape ${stageId} n'appartient pas à l'édition ${edition.id}.`,
    );
  }

  const selectedRun = runs[selectedIndex];
  const standingsBeforeStage =
    edition.raceFormat === "stage_race" && selectedIndex > 0
      ? buildOfficialStageRaceStandings(runs.slice(0, selectedIndex))
      : null;
  const decoratedSelectedRun = decorateStageRaceJerseys({
    edition,
    stage: selectedRun.stage,
    input: selectedRun.input,
    simulation: selectedRun.simulation,
    standingsBeforeStage,
  });

  return {
    ...selectedRun,
    input: decoratedSelectedRun.input,
    simulation: decoratedSelectedRun.simulation,
    standings:
      edition.raceFormat === "stage_race"
        ? buildOfficialStageRaceStandings(runs.slice(0, selectedIndex + 1))
        : null,
    standingsBeforeStage,
  };
}
