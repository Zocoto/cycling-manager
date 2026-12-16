import "server-only";

import { settleFederationRaceClubRewards, settleNationsCupFederationPrizes, usesFederationClubRewards } from "@/services/federation-race-club-rewards";

import {
  calculateCombativityReward,
  calculateInternationalChampionshipReward,
  calculateNationalChampionshipReward,
  calculateRaceRewardBreakdown,
  calculateStageReward,
  type RaceRewardScope,
} from "@/lib/game/economy";
import type {
  RaceCalendarEdition,
  RaceCalendarStage,
  SeasonRaceCalendar,
} from "@/lib/game/race-calendar";
import {
  NATIONAL_CHAMPIONSHIP_RESULTS_ONLY_ENGINE_VERSION,
  shouldUseNationalChampionshipResultsOnly,
} from "@/lib/game/national-championship-results-only";
import { getStageLiveState } from "@/lib/game/race-live";
import {
  buildPersistedGeneralClassification,
  buildPersistedStageRaceStandings,
  buildTeamTimeTrialStageClassification,
  filterInactiveTeamsFromOfficialClassification,
  getCharismaticReputationReasons,
  normalizeOfficialResultGapsToLeader,
  shouldKeepRaceRosterInResultContext,
  shouldSettleRaceEdition,
  type OfficialAttackParticipant,
  type OfficialCombativityAward,
  type OfficialRaceEditionResults,
  type OfficialRaceResultsDirectory,
  type OfficialResultStatus,
  type OfficialRiderResult,
  type OfficialSecondaryClassification,
  type PersistedStageRaceStandings,
  type PersistedStageResultForGeneral,
} from "@/lib/game/race-results";
import type { TourWear } from "@/lib/game/tour-wear";
import {
  calculateStageCombativityRanking,
  calculateTourCombativityRanking,
  type CombativityBreakdown,
} from "@/lib/game/race-combativity";
import {
  officialStageSimulationCoversRoster,
  sanitizeOfficialStageSimulationForRaceFormat,
  type LockedOfficialRaceSimulationDirectory,
  type LockedOfficialStageSimulation,
} from "@/lib/game/official-race-simulation";
import { buildStageSportingUnavailabilityRows } from "@/lib/game/stage-sporting-unavailabilities";
import {
  getStageAttackParticipants,
  simulateRaceStageResultsOnly,
  type StageSimulationResult,
} from "@/lib/game/race-simulation";
import { createCalendarSimulationInput } from "@/lib/game/race-simulation-demo";
import { snapshotCrowdSurgePopularity } from "@/services/race-rider-popularity";
import type { StageEquipmentSnapshot } from "@/lib/game/race-stage-equipment";
import { calculateStageRaceTimeBonuses } from "@/lib/game/race-time-bonuses";
import { hasSpecialAbility } from "@/lib/game/special-abilities";
import { shouldRewardTeamTimeTrialByTeam } from "@/lib/game/team-time-trial-rewards";
import { isQuadrennialGamesEdition } from "@/lib/game/quadrennial-games";
import { hasClassifiedGamesRiders } from "@/lib/game/quadrennial-games-rewards";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  chunkValues,
  collectChunkedPaginatedRows,
  collectPaginatedRows,
} from "@/lib/supabase/pagination";
import { persistPostRaceNewsEvents } from "@/services/post-race-news";
import { ensureLockedOfficialRaceSimulations } from "@/services/official-race-simulations";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

type RosterContext = {
  rosterId: string;
  riderId: string;
  teamSeasonId: string | null;
  historicalTeamName: string | null;
  detectionTeamNumber: number | null;
};

type RaceRegistrationRow = {
  id: string;
  race_edition_id: string;
  team_season_id: string | null;
  historical_team_name: string | null;
  detection_team_number: number | null;
};

type RaceRosterRow = {
  id: string;
  race_registration_id: string;
  rider_id: string;
  status: "selected" | "confirmed" | "withdrawn";
};

type TeamSeasonRow = {
  id: string;
  team_id: string;
  display_name: string;
};

type OfficialResultRiderIdentity = {
  id: string;
  name: string;
};

type OfficialResultRiderRow = {
  id: string;
  first_name: string;
  last_name: string;
};

type StageResultRow = {
  equipment_snapshot?: StageEquipmentSnapshot | null;
  tour_wear?: number | null;
  tour_wear_limit?: TourWear["limit"] | null;
  stage_id: string;
  race_roster_id: string;
  status: Exclude<OfficialResultStatus, "withdrawn">;
  rank: number | null;
  elapsed_time_ms: number | null;
  gap_to_winner_ms: number | null;
  mountain_points: number;
  sprint_points: number;
  time_bonus_seconds: number;
  time_penalty_seconds: number;
  abandonment_reason: string | null;
  injury_id: string | null;
};

type RaceResultRow = {
  race_edition_id: string;
  race_roster_id: string;
  status:
    | "classified"
    | "did_not_start"
    | "did_not_finish"
    | "disqualified"
    | "outside_time_limit"
    | "withdrawn";
  final_rank: number | null;
  total_time_ms: number | null;
  gap_to_winner_ms: number | null;
  abandonment_reason: string | null;
};

type SecondaryResultRow = {
  race_edition_id: string;
  classification_type: "mountain" | "sprint" | "youth" | "team";
  race_roster_id: string | null;
  team_season_id: string | null;
  historical_team_name: string | null;
  rank: number;
  points: number | null;
  total_time_ms: number | null;
};

type StageAttackParticipantRow = {
  stage_id: string;
  race_roster_id: string;
  participation_type: "breakaway" | "chase";
  first_segment_number: number;
};

type RaceCombativityAwardRow = {
  race_edition_id: string;
  stage_id: string | null;
  race_roster_id: string;
  award_scope: "stage" | "race";
  combativity_score: number | string;
  score_breakdown: Partial<CombativityBreakdown> | null;
  cash_prize: number;
  experience_points: number;
};

type IncompleteCompletedEditionRow = {
  race_edition_id: string;
};

export const NATIONAL_CHAMPIONSHIP_SETTLEMENT_CONCURRENCY = 1;

export async function loadIncompleteCompletedEditionIds({
  admin,
  calendar,
}: {
  admin: AdminClient;
  calendar: SeasonRaceCalendar;
}) {
  if (!calendar.editions.some((edition) => edition.status === "completed")) {
    return new Set<string>();
  }

  const { data, error } = await admin.rpc(
    "get_incomplete_completed_race_edition_ids",
    { p_season_id: calendar.seasonId },
  );
  assertQuery(error, "la detection des classements termines incomplets");

  const rows = (data as IncompleteCompletedEditionRow[] | null) ?? [];
  return new Set<string>(rows.map((row) => row.race_edition_id));
}

export async function settleFinishedRaceResults(
  calendar: SeasonRaceCalendar,
  now = new Date(),
  lockedDirectory?: LockedOfficialRaceSimulationDirectory,
  knownRepairableCompletedEditionIds?: ReadonlySet<string>,
) {
  const admin = createSupabaseAdminClient();
  const repairableCompletedEditionIds =
    knownRepairableCompletedEditionIds ??
    (await loadIncompleteCompletedEditionIds({ admin, calendar }));
  const allowSimulationRelock = lockedDirectory === undefined;
  const dueEditions = calendar.editions.filter((edition) => {
    const hasPendingStage = edition.stages.some(
      (stage) => getStageLiveState(stage, now).status !== "finished",
    );
    return shouldSettleRaceEdition(
      edition,
      repairableCompletedEditionIds,
      hasPendingStage,
    );
  });
  const nationalChampionshipEditions = dueEditions.filter((edition) =>
    shouldUseNationalChampionshipResultsOnly({
      gameYear: calendar.gameYear,
      competitionType: edition.competitionType,
    }),
  );
  const standardEditions = dueEditions.filter(
    (edition) => !nationalChampionshipEditions.includes(edition),
  );

  const settleEdition = async (edition: RaceCalendarEdition) => {
    // La fin de journée marque les éditions « completed » même si leurs
    // résultats n'ont jamais été consolidés (bug historique). Sur l'espace
    // dédié d'une course, on réévalue donc ces éditions pour les réparer.
    // Chaque édition est consolidée indépendamment : une course en erreur ne
    // doit jamais bloquer les primes et classements de toutes les autres.
    try {
      const resultsOnly = shouldUseNationalChampionshipResultsOnly({
        gameYear: calendar.gameYear,
        competitionType: edition.competitionType,
      });
      const lockedSimulations = resultsOnly
        ? await createNationalChampionshipResultsOnlySimulations({ edition, now, admin, calendar })
        : lockedDirectory
          ? (lockedDirectory[edition.id] ?? [])
          : (
              await ensureLockedOfficialRaceSimulations(
                { ...calendar, editions: [edition] },
                now,
              )
            )[edition.id] ?? [];
      const settlement = await settleEditionRaceResults({
        admin,
        calendar,
        edition,
        now,
        resultsOnly,
        lockedSimulations,
        allowSimulationRelock,
      });
      return {
        ...settlement,
        failedEditions: 0,
        needsDeferredConditionSettlement:
          resultsOnly && settlement.processedStages > 0,
      };
    } catch (error) {
      console.error(`Impossible de consolider ${edition.name} :`, error);
      return {
        processedStages: 0,
        completedEditions: 0,
        failedEditions: 1,
        needsDeferredConditionSettlement: false,
      };
    }
  };

  const settlements = [];
  // Les CN sont indépendants les uns des autres. Un pool borné les résout en
  // parallèle sans saturer Postgres et sans qu'un pays lent bloque tous les
  // suivants jusqu'au timeout de la fonction serveur.
  for (const editionBatch of chunkValues(
    nationalChampionshipEditions,
    NATIONAL_CHAMPIONSHIP_SETTLEMENT_CONCURRENCY,
  )) {
    settlements.push(...(await Promise.all(editionBatch.map(settleEdition))));
  }
  // Les courses par étapes restent séquentielles : leur historique sportif
  // peut dépendre de la consolidation d'une étape précédente.
  for (const edition of standardEditions) {
    settlements.push(await settleEdition(edition));
  }

  const processedStages = settlements.reduce(
    (total, settlement) => total + settlement.processedStages,
    0,
  );
  const completedEditions = settlements.reduce(
    (total, settlement) => total + settlement.completedEditions,
    0,
  );
  const failedEditions = settlements.reduce(
    (total, settlement) => total + settlement.failedEditions,
    0,
  );
  const needsDeferredConditionSettlement = settlements.some(
    (settlement) => settlement.needsDeferredConditionSettlement,
  );

  if (needsDeferredConditionSettlement || nationalChampionshipEditions.length > 0) {
    // Never scan every finished race after a CN batch. The existing scoped
    // ledger is idempotent and also repairs a country interrupted after results.
    for (const edition of nationalChampionshipEditions) {
      for (const stage of edition.stages) {
        if (getStageLiveState(stage, now).status !== "finished") continue;
        const { error } = await admin.rpc("settle_finished_stage_conditions", {p_stage_id:stage.id});
        assertQuery(error, `les conditions du CN ${edition.name}`);
      }
    }
  }

  return { processedStages, completedEditions, failedEditions };
}

async function createNationalChampionshipResultsOnlySimulations({
  edition,
  now,
  admin,
  calendar,
}: {
  edition: RaceCalendarEdition;
  now: Date;
  admin: AdminClient;
  calendar: SeasonRaceCalendar;
}): Promise<LockedOfficialStageSimulation[]> {
  const simulations: LockedOfficialStageSimulation[] = [];
  for (const stage of [...edition.stages].sort(
      (first, second) =>
        first.stageNumber - second.stageNumber ||
        first.id.localeCompare(second.id),
    )) {
      if (getStageLiveState(stage, now).status !== "finished") continue;

      const baseInput = createCalendarSimulationInput({
        edition,
        stage,
        seed: `${edition.id}:${stage.id}:national-results-only-s2`,
      });
      const input = stage.status === "completed"
        ? baseInput
        : await snapshotCrowdSurgePopularity(baseInput, {
            admin, seasonId: calendar.seasonId, gameYear: calendar.gameYear, dayNumber: stage.dayNumber,
          });
      simulations.push(
        {
          stageId: stage.id,
          raceEditionId: edition.id,
          engineVersion: NATIONAL_CHAMPIONSHIP_RESULTS_ONLY_ENGINE_VERSION,
          seed: String(input.seed),
          input,
          simulation: simulateRaceStageResultsOnly(input),
        },
      );
  }
  return simulations;
}

async function settleEditionRaceResults({
  admin,
  calendar,
  edition,
  now,
  resultsOnly,
  lockedSimulations,
  allowSimulationRelock,
}: {
  admin: AdminClient;
  calendar: SeasonRaceCalendar;
  edition: RaceCalendarEdition;
  now: Date;
  resultsOnly: boolean;
  lockedSimulations: LockedOfficialStageSimulation[];
  allowSimulationRelock: boolean;
}) {
  const minimumFieldSize = edition.competitionType === "standard" ? 2 : 1;
  if (edition.engagedRiders.length < minimumFieldSize) {
    return { processedStages: 0, completedEditions: 0 };
  }

  const rosterByRiderId = await loadRosterContext(admin, edition.id);
  const editionRosterRiderIds = new Set(rosterByRiderId.keys());
  const firstStage = [...edition.stages].sort(
    (first, second) =>
      first.stageNumber - second.stageNumber || first.id.localeCompare(second.id),
  )[0];
  const firstStageSimulation = firstStage
    ? lockedSimulations.find(
        (lockedSimulation) => lockedSimulation.stageId === firstStage.id,
      )
    : null;
  const initiallyUnavailableRiderIds = new Set(
    firstStageSimulation?.input.unavailableRiderIds ?? [],
  );
  // Un coureur explicitement indisponible avant la première étape n'a jamais
  // pris le départ. Il reste dans la startlist historique, mais ne doit pas
  // être attendu dans le classement général de l'édition.
  for (const riderId of initiallyUnavailableRiderIds) {
    rosterByRiderId.delete(riderId);
  }
  if (rosterByRiderId.size < minimumFieldSize) {
    return { processedStages: 0, completedEditions: 0 };
  }

  // Une édition déjà clôturée avec un classement général complet est saine :
  // inutile de la retraiter.
  const hasPendingStage = edition.stages.some(
    (stage) => getStageLiveState(stage, now).status !== "finished",
  );
  if (edition.status === "completed" && !hasPendingStage) {
    const alreadySettled = await hasCompleteRaceClassification(
      admin,
      edition.id,
      rosterByRiderId.size,
    );
    if (alreadySettled) {
      // Repair money independently of the already homologated classification.
      // This path never regenerates a simulation or rewrites a race result.
      await settleFederationRaceClubRewards(admin, edition, calendar.gameYear);
      await settleNationsCupFederationPrizes(admin, edition, calendar.gameYear);
      return { processedStages: 0, completedEditions: 0 };
    }
  }

  const orderedStages = [...edition.stages].sort(
    (first, second) => first.stageNumber - second.stageNumber,
  );

  // Un scénario verrouillé avec une startlist tronquée (bug historique de
  // pagination) ne pourra jamais produire un classement complet : on le
  // reconstruit tant que la course n'a pas été clôturée.
  let editionSimulations = lockedSimulations;
  const firstPersistedStageSimulation = editionSimulations.find(
    (lockedSimulation) => lockedSimulation.stageId === orderedStages[0]?.id,
  );
  if (firstPersistedStageSimulation && !resultsOnly) {
    // Un coureur peut appartenir à la startlist verrouillée tout en étant
    // explicitement non-partant (blessure, indisponibilité déjà connue). Le
    // moteur l'inscrit alors dans unavailableRiderIds et, légitimement, ne le
    // place pas dans les résultats. Ne pas en tenir compte faisait considérer
    // le scénario comme tronqué et relançait inutilement toute la simulation.
    const coversRoster = officialStageSimulationCoversRoster({
      resultRiderIds: firstPersistedStageSimulation.simulation.results.map(
        (result) => result.riderId,
      ),
      unavailableRiderIds:
        firstPersistedStageSimulation.input.unavailableRiderIds ?? [],
      rosterRiderIds: [...rosterByRiderId.keys()],
    });
    if (!coversRoster) {
      const alreadyComplete = await hasCompleteRaceClassification(
        admin,
        edition.id,
        rosterByRiderId.size,
      );
      if (!alreadyComplete) {
        if (!allowSimulationRelock) {
          throw new Error(
            `Le scénario officiel fourni pour ${edition.name} ne couvre pas la startlist et ne peut pas être reverrouillé.`,
          );
        }
        const hasHomologatedStageResults = await hasAnyPersistedStageResults(
          admin,
          orderedStages.map((stage) => stage.id),
        );
        if (hasHomologatedStageResults) {
          throw new Error(
            `Le scénario officiel de ${edition.name} ne couvre pas la startlist, mais des résultats d'étape sont déjà homologués. Réparation manuelle requise : aucun résultat existant n'a été modifié.`,
          );
        }
        editionSimulations = await relockEditionOfficialSimulations({
          admin,
          calendar,
          edition,
          now,
        });
      }
    }
  }

  let processedStages = 0;
  let visibilityStageId: string | null = null;
  const finishedSimulations: StageSimulationResult[] = [];
  const persistedStageClassifications: Array<{
    stage: RaceCalendarStage;
    results: OfficialRiderResult[];
  }> = [];
  let persistedStageRows = await loadPersistedStageResultRows(
    admin,
    orderedStages.map((stage) => stage.id),
  );
  const officialStageById = new Map(
    editionSimulations.map((lockedSimulation) => [
      lockedSimulation.stageId,
      sanitizeOfficialStageSimulationForRaceFormat({
        raceFormat: edition.raceFormat,
        input: lockedSimulation.input,
        simulation: lockedSimulation.simulation,
      }),
    ]),
  );

  for (const stage of orderedStages) {
    if (getStageLiveState(stage, now).status !== "finished") break;
    const officialStage = officialStageById.get(stage.id);
    if (!officialStage) {
      throw new Error(
        `Le scénario officiel de ${edition.name} — étape ${stage.stageNumber} n'est pas verrouillé.`,
      );
    }
    const simulation = officialStage.simulation;

    // Les partants attendus sont les coureurs simulés : les abandonnés et
    // blessés des étapes précédentes ne reprennent pas le départ. Cette liste
    // ne sert toutefois qu'à valider une toute première écriture. Dès qu'une
    // étape possède des résultats, ces lignes homologuées sont la source de
    // vérité et un nouveau scénario ne doit jamais pouvoir les remplacer.
    const expectedRosterIds = new Set(
      simulation.results.map(
        (result) => requireRoster(rosterByRiderId, result.riderId).rosterId,
      ),
    );
    const allPersistedStageRows = persistedStageRows.filter(
      (row) => row.stage_id === stage.id,
    );
    let stageRows = allPersistedStageRows;
    const stageAlreadyHomologated = stageRows.length > 0 ||
      (officialStage.input.tourWearEnabled && stage.status === "completed" &&
        expectedRosterIds.size === 0);

    if (!stageAlreadyHomologated) {
      await persistStageResult({
        admin,
        edition,
        stage,
        simulation,
        unavailableRiderIds: officialStage.input.unavailableRiderIds ?? [],
        editionRosterRiderIds,
        resultsOnly,
        rosterByRiderId,
      });
      processedStages += 1;
      const reloadedRows = await loadPersistedStageResultRows(admin, [
        stage.id,
      ]);
      persistedStageRows = [
        ...persistedStageRows.filter((row) => row.stage_id !== stage.id),
        ...reloadedRows,
      ];
      stageRows = reloadedRows;
    } else if (stage.status !== "completed") {
      // Une tentative interrompue peut avoir écrit tous les résultats avant
      // de marquer l'étape comme terminée. La reprise doit aussi réparer ce
      // statut, même lorsqu'aucune ligne de résultat n'est à réécrire.
      if (!resultsOnly) await settleStagePersonalityTeamMorale(admin, stage, simulation);
      const { error: stageStatusError } = await admin
        .from("stages")
        .update({ status: "completed" })
        .eq("id", stage.id);
      assertQuery(stageStatusError, `la reprise du statut de ${stage.name}`);
    }

    if (
      !resultsOnly &&
      edition.competitionType === "standard" &&
      stage.stageType === "road"
    ) {
      await persistStageCombativityAward({
        admin,
        edition,
        stage,
        simulation,
        rosterByRiderId,
      });
      visibilityStageId = stage.id;
    }

    if (!stageAlreadyHomologated && stageRows.length !== expectedRosterIds.size) {
      throw new Error(
        `Le classement de ${stage.name} est incomplet (${stageRows.length}/${expectedRosterIds.size}).`,
      );
    }

    const officialStageResults = buildPersistedStageClassification({
      rows: stageRows,
      edition,
      rosterByRiderId,
    });
    persistedStageClassifications.push({
      stage,
      results: officialStageResults,
    });
    finishedSimulations.push(simulation);
  }

  // The sponsor refresh recomputes the entire edition after its race facts
  // are settled. One call also covers retries and tours with several stages.
  if (visibilityStageId) {
    try {
      const { error } = await admin.rpc("refresh_sponsor_visibility_for_stage", {
        p_stage_id: visibilityStageId,
      });
      if (error) throw error;
    } catch (error) {
      console.error("sponsor_visibility_refresh_failed", { stageId: visibilityStageId, error });
    }
  }

  if (persistedStageClassifications.length === 0) {
    return { processedStages, completedEditions: 0 };
  }

  const standings = buildPersistedStageRaceStandings(
    persistedStageClassifications.map(
      (classification) => classification.results,
    ),
    new Map(edition.engagedRiders.map((rider) => [rider.id, rider.age])),
  );
  if (edition.raceFormat === "stage_race") {
    await persistSecondaryClassifications({
      admin,
      edition,
      standings,
      rosterByRiderId,
    });
  }

  const editionIsComplete =
    persistedStageClassifications.length === orderedStages.length;
  if (!editionIsComplete) {
    return { processedStages, completedEditions: 0 };
  }

  const general = buildPersistedGeneralClassification(
    persistedStageClassifications.map((classification) =>
      classification.results.map(toPersistedGeneralInput),
    ),
  );
  const raceClassificationAlreadyComplete = await hasCompleteRaceClassification(
    admin,
    edition.id,
    rosterByRiderId.size,
  );
  await persistRaceClassification({
    admin,
    gameYear: calendar.gameYear,
    edition,
    finalStage: orderedStages.at(-1)!,
    general,
    simulations: finishedSimulations,
    standings: edition.raceFormat === "stage_race" ? standings : null,
    stageClassifications: persistedStageClassifications,
    rosterByRiderId,
  });

  if (edition.competitionType === "standard" && edition.slug !== "criterium-de-la-decouverte") {
    const researchRiderIds = [...new Set(finishedSimulations.flatMap(simulation =>
      simulation.resolvedRiders.filter(rider => rider.ownResearchBonusApplied).map(rider => rider.id),
    ))];
    const { error: achievementError } = await admin.rpc("record_prospective_career_race", {
      p_race_edition_id: edition.id,
      p_frozen_favorites: editionSimulations[0]?.input.careerAchievementFavorites ?? null,
      p_research_rider_ids: researchRiderIds,
    });
    assertQuery(achievementError, `les nouveaux succès de ${edition.name}`);
  }

  const { error: editionError } = await admin
    .from("race_editions")
    .update({ status: "completed" })
    .eq("id", edition.id);
  assertQuery(editionError, `la clôture de ${edition.name}`);
  await settleNationsCupFederationPrizes(admin, edition, calendar.gameYear);

  return {
    processedStages,
    completedEditions: raceClassificationAlreadyComplete ? 0 : 1,
  };
}

/**
 * Purge les résultats partiels d'une édition et verrouille un nouveau
 * scénario officiel couvrant la startlist complète. Utilisé uniquement pour
 * réparer les éditions corrompues par l'ancienne troncature des requêtes.
 */
async function relockEditionOfficialSimulations({
  admin,
  calendar,
  edition,
  now,
}: {
  admin: AdminClient;
  calendar: SeasonRaceCalendar;
  edition: RaceCalendarEdition;
  now: Date;
}): Promise<LockedOfficialStageSimulation[]> {
  console.warn(
    `Le scénario officiel de ${edition.name} ne couvre pas la startlist : reconstruction du classement.`,
  );
  const stageIds = edition.stages.map((stage) => stage.id);

  const { error: attackError } = await admin
    .from("stage_attack_participants")
    .delete()
    .in("stage_id", stageIds);
  assertQuery(attackError, `la purge des attaquants de ${edition.name}`);

  const { error: combativityError } = await admin
    .from("race_combativity_awards")
    .delete()
    .eq("race_edition_id", edition.id);
  assertQuery(
    combativityError,
    `la purge des trophées de combativité de ${edition.name}`,
  );

  const { error: stageResultError } = await admin
    .from("stage_results")
    .delete()
    .in("stage_id", stageIds);
  assertQuery(
    stageResultError,
    `la purge des résultats d'étapes de ${edition.name}`,
  );

  const { error: secondaryError } = await admin
    .from("race_secondary_results")
    .delete()
    .eq("race_edition_id", edition.id);
  assertQuery(
    secondaryError,
    `la purge des classements annexes de ${edition.name}`,
  );

  const { error: raceResultError } = await admin
    .from("race_results")
    .delete()
    .eq("race_edition_id", edition.id);
  assertQuery(
    raceResultError,
    `la purge du classement général de ${edition.name}`,
  );

  const { error: simulationError } = await admin
    .from("official_stage_simulations")
    .delete()
    .eq("race_edition_id", edition.id);
  assertQuery(
    simulationError,
    `la purge du scénario officiel de ${edition.name}`,
  );

  const directory = await ensureLockedOfficialRaceSimulations(
    { ...calendar, editions: [edition] },
    now,
  );
  return directory[edition.id] ?? [];
}

export async function getOfficialRaceResults(
  calendar: SeasonRaceCalendar,
): Promise<OfficialRaceResultsDirectory> {
  const admin = createSupabaseAdminClient();
  const editionIds = calendar.editions.map((edition) => edition.id);
  const stageIds = calendar.editions.flatMap((edition) =>
    edition.stages.map((stage) => stage.id),
  );

  if (editionIds.length === 0 || stageIds.length === 0) return {};

  const [
    stageResultQuery,
    raceResultQuery,
    secondaryQuery,
    registrationQuery,
    attackParticipantQuery,
    combativityQuery,
  ] = await Promise.all([
    collectChunkedPaginatedRows<StageResultRow, { message: string }, string>({
      values: stageIds,
      fetchPage: async (chunk, from, to) => {
        const result = await admin
          .from("stage_results")
          .select(
            "stage_id, race_roster_id, status, rank, elapsed_time_ms, gap_to_winner_ms, mountain_points, sprint_points, time_bonus_seconds, time_penalty_seconds, abandonment_reason, injury_id, equipment_snapshot, tour_wear, tour_wear_limit",
          )
          .in("stage_id", chunk)
          .order("stage_id", { ascending: true })
          .order("race_roster_id", { ascending: true })
          .range(from, to)
          .returns<StageResultRow[]>();
        return { data: result.data, error: result.error };
      },
    }),
    collectChunkedPaginatedRows<RaceResultRow, { message: string }, string>({
      values: editionIds,
      fetchPage: async (chunk, from, to) => {
        const result = await admin
          .from("race_results")
          .select(
            "race_edition_id, race_roster_id, status, final_rank, total_time_ms, gap_to_winner_ms, abandonment_reason",
          )
          .in("race_edition_id", chunk)
          .order("race_edition_id", { ascending: true })
          .order("race_roster_id", { ascending: true })
          .range(from, to)
          .returns<RaceResultRow[]>();
        return { data: result.data, error: result.error };
      },
    }),
    collectChunkedPaginatedRows<
      SecondaryResultRow,
      { message: string },
      string
    >({
      values: editionIds,
      fetchPage: async (chunk, from, to) => {
        const result = await admin
          .from("race_secondary_results")
          .select(
            "race_edition_id, classification_type, race_roster_id, team_season_id, historical_team_name, rank, points, total_time_ms",
          )
          .in("race_edition_id", chunk)
          .order("race_edition_id", { ascending: true })
          .order("classification_type", { ascending: true })
          .order("rank", { ascending: true })
          .range(from, to)
          .returns<SecondaryResultRow[]>();
        return { data: result.data, error: result.error };
      },
    }),
    collectChunkedPaginatedRows<
      RaceRegistrationRow,
      { message: string },
      string
    >({
      values: editionIds,
      fetchPage: async (chunk, from, to) => {
        const result = await admin
          .from("race_registrations")
          .select(
            "id, race_edition_id, team_season_id, historical_team_name, detection_team_number",
          )
          .in("race_edition_id", chunk)
          .order("id", { ascending: true })
          .range(from, to)
          .returns<RaceRegistrationRow[]>();
        return { data: result.data, error: result.error };
      },
    }),
    collectChunkedPaginatedRows<
      StageAttackParticipantRow,
      { message: string },
      string
    >({
      values: stageIds,
      fetchPage: async (chunk, from, to) => {
        const result = await admin
          .from("stage_attack_participants")
          .select(
            "stage_id, race_roster_id, participation_type, first_segment_number",
          )
          .in("stage_id", chunk)
          .order("stage_id", { ascending: true })
          .order("race_roster_id", { ascending: true })
          .range(from, to)
          .returns<StageAttackParticipantRow[]>();
        return { data: result.data, error: result.error };
      },
    }),
    collectChunkedPaginatedRows<
      RaceCombativityAwardRow,
      { message: string },
      string
    >({
      values: editionIds,
      fetchPage: async (chunk, from, to) => {
        const result = await admin
          .from("race_combativity_awards")
          .select(
            "race_edition_id, stage_id, race_roster_id, award_scope, combativity_score, score_breakdown, cash_prize, experience_points",
          )
          .in("race_edition_id", chunk)
          .order("race_edition_id", { ascending: true })
          .order("stage_id", { ascending: true, nullsFirst: false })
          .range(from, to)
          .returns<RaceCombativityAwardRow[]>();
        return { data: result.data, error: result.error };
      },
    }),
  ]);

  assertQuery(stageResultQuery.error, "les résultats d’étapes");
  assertQuery(raceResultQuery.error, "les classements généraux");
  assertQuery(secondaryQuery.error, "les classements annexes");
  assertQuery(registrationQuery.error, "les inscriptions historiques");
  assertQuery(attackParticipantQuery.error, "les attaquants de course");
  assertQuery(combativityQuery.error, "les prix de la combativité");

  const registrations = registrationQuery.data ?? [];
  const registrationIds = registrations.map((row) => row.id);
  const teamSeasonIds = [
    ...new Set(
      registrations
        .map((row) => row.team_season_id)
        .filter(
          (teamSeasonId): teamSeasonId is string => teamSeasonId !== null,
        ),
    ),
  ];
  const [rosterQuery, teamSeasonQuery] = await Promise.all([
    collectChunkedPaginatedRows<RaceRosterRow, { message: string }, string>({
      values: registrationIds,
      fetchPage: async (chunk, from, to) => {
        const result = await admin
          .from("race_rosters")
          .select("id, race_registration_id, rider_id")
          .in("race_registration_id", chunk)
          .order("id", { ascending: true })
          .range(from, to)
          .returns<RaceRosterRow[]>();
        return { data: result.data, error: result.error };
      },
    }),
    collectChunkedPaginatedRows<TeamSeasonRow, { message: string }, string>({
      values: teamSeasonIds,
      fetchPage: async (chunk, from, to) => {
        const result = await admin
          .from("team_seasons")
          .select("id, team_id, display_name")
          .in("id", chunk)
          .order("id", { ascending: true })
          .range(from, to)
          .returns<TeamSeasonRow[]>();
        return { data: result.data, error: result.error };
      },
    }),
  ]);

  assertQuery(rosterQuery.error, "les startlists historiques");
  assertQuery(teamSeasonQuery.error, "les équipes historiques");

  const rosterRows = rosterQuery.data ?? [];
  const riderIds = [...new Set(rosterRows.map((row) => row.rider_id))];
  const riderQuery =
    riderIds.length > 0
      ? await admin
          .from("riders")
          .select("id, first_name, last_name")
          .in("id", riderIds)
          .returns<OfficialResultRiderRow[]>()
      : { data: [] as OfficialResultRiderRow[], error: null };
  assertQuery(riderQuery.error, "les coureurs des résultats historiques");

  const registrationById = new Map(registrations.map((row) => [row.id, row]));
  const rosterById = new Map(rosterRows.map((row) => [row.id, row]));
  const teamSeasonById = new Map(
    (teamSeasonQuery.data ?? []).map((row) => [row.id, row]),
  );
  const riderById = new Map(
    (riderQuery.data ?? []).map((rider) => [
      rider.id,
      {
        id: rider.id,
        name: `${rider.first_name} ${rider.last_name}`,
      },
    ]),
  );
  const directory: OfficialRaceResultsDirectory = {};

  for (const edition of calendar.editions) {
    const stageClassifications = [...edition.stages]
      .sort((first, second) => first.stageNumber - second.stageNumber)
      .map((stage) => {
        const results = normalizeOfficialResultGapsToLeader(
          (stageResultQuery.data ?? [])
            .filter((row) => row.stage_id === stage.id)
            .map((row) =>
              toOfficialStageRiderResult({
                row,
                editionId: edition.id,
                rosterById,
                registrationById,
                teamSeasonById,
                riderById,
              }),
            )
            .filter((row): row is OfficialRiderResult => row !== null)
            .sort(compareOfficialResults),
        );

        return {
          stageId: stage.id,
          stageNumber: stage.stageNumber,
          stageName: stage.name,
          results,
        };
      })
      .filter((stage) => stage.results.length > 0);

    if (stageClassifications.length === 0) continue;

    const persistedGeneral = normalizeOfficialResultGapsToLeader(
      (raceResultQuery.data ?? [])
        .filter((row) => row.race_edition_id === edition.id)
        .map((row) =>
          toOfficialRaceRiderResult({
            row,
            editionId: edition.id,
            rosterById,
            registrationById,
            teamSeasonById,
            riderById,
          }),
        )
        .filter((row): row is OfficialRiderResult => row !== null)
        .sort(compareOfficialResults),
    );
    const general =
      persistedGeneral.length > 0
        ? persistedGeneral
        : buildPersistedGeneralClassification(
            stageClassifications.map((stage) =>
              stage.results.map(toPersistedGeneralInput),
            ),
          );
    if (edition.raceFormat === "stage_race") {
      const latestWearByRiderId = new Map<string, TourWear>();
      for (const stage of stageClassifications) {
        for (const result of stage.results) {
          if (result.tourWear) latestWearByRiderId.set(result.riderId, result.tourWear);
        }
      }
      for (const result of general) {
        const tourWear = latestWearByRiderId.get(result.riderId);
        if (tourWear) result.tourWear = tourWear;
      }
    }
    const secondary = buildOfficialSecondaryClassifications({
      rows: (secondaryQuery.data ?? []).filter(
        (row) => row.race_edition_id === edition.id,
      ),
      editionId: edition.id,
      rosterById,
      registrationById,
      teamSeasonById,
      riderById,
    }).map((classification) =>
      filterInactiveTeamsFromOfficialClassification(classification, general),
    );
    const attackParticipants = buildOfficialAttackParticipants({
      rows: attackParticipantQuery.data ?? [],
      edition,
      rosterById,
      registrationById,
      teamSeasonById,
      riderById,
    });
    const combativityAwards = buildOfficialCombativityAwards({
      rows: (combativityQuery.data ?? []).filter(
        (row) => row.race_edition_id === edition.id,
      ),
      edition,
      rosterById,
      registrationById,
      teamSeasonById,
      riderById,
    });

    directory[edition.id] = {
      editionId: edition.id,
      isComplete: persistedGeneral.length > 0,
      stages: stageClassifications,
      general,
      generalIsProvisional:
        edition.raceFormat === "stage_race" && persistedGeneral.length === 0,
      secondary,
      attackParticipants,
      combativityAwards,
    } satisfies OfficialRaceEditionResults;
  }

  return directory;
}

async function loadRosterContext(admin: AdminClient, editionId: string) {
  const { data: registrations, error: registrationError } =
    await collectPaginatedRows<RaceRegistrationRow, { message: string }>({
      fetchPage: async (from, to) => {
        const result = await admin
          .from("race_registrations")
          .select(
            "id, race_edition_id, team_season_id, historical_team_name, detection_team_number",
          )
          .eq("race_edition_id", editionId)
          .eq("status", "accepted")
          .order("id", { ascending: true })
          .range(from, to)
          .returns<RaceRegistrationRow[]>();
        return { data: result.data, error: result.error };
      },
    });
  assertQuery(registrationError, "les inscriptions officielles");

  const registrationById = new Map(
    (registrations ?? []).map((row) => [row.id, row]),
  );
  const registrationIds = [...registrationById.keys()];
  if (registrationIds.length === 0) return new Map<string, RosterContext>();

  const { data: rosters, error: rosterError } =
    await collectChunkedPaginatedRows<
      RaceRosterRow,
      { message: string },
      string
    >({
      values: registrationIds,
      fetchPage: async (chunk, from, to) => {
        const result = await admin
          .from("race_rosters")
          .select("id, race_registration_id, rider_id, status")
          .in("race_registration_id", chunk)
          .in("status", ["selected", "confirmed", "withdrawn"])
          .order("id", { ascending: true })
          .range(from, to)
          .returns<RaceRosterRow[]>();
        return { data: result.data, error: result.error };
      },
    });
  assertQuery(rosterError, "la startlist officielle");

  const withdrawnRosterIds = (rosters ?? [])
    .filter((roster) => roster.status === "withdrawn")
    .map((roster) => roster.id);
  const historicalRosterIds = new Set<string>();
  if (withdrawnRosterIds.length > 0) {
    const { data: historicalResultRows, error: historicalResultError } =
      await collectChunkedPaginatedRows<
        { race_roster_id: string },
        { message: string },
        string
      >({
        values: withdrawnRosterIds,
        fetchPage: async (chunk, from, to) => {
          const result = await admin
            .from("stage_results")
            .select("race_roster_id")
            .in("race_roster_id", chunk)
            .order("race_roster_id", { ascending: true })
            .range(from, to)
            .returns<Array<{ race_roster_id: string }>>();
          return { data: result.data, error: result.error };
        },
      });
    assertQuery(historicalResultError, "l’historique sportif de la startlist");
    for (const row of historicalResultRows ?? []) {
      historicalRosterIds.add(row.race_roster_id);
    }
  }

  const resultRosters = (rosters ?? []).filter(
    (roster) =>
      shouldKeepRaceRosterInResultContext({
        status: roster.status,
        hasPersistedStageResult: historicalRosterIds.has(roster.id),
      }),
  );

  return new Map(
    resultRosters.flatMap((roster) => {
      const registration = registrationById.get(roster.race_registration_id);
      if (
        !registration ||
        (!registration.team_season_id && !registration.historical_team_name)
      ) {
        return [];
      }

      return [
        [
          roster.rider_id,
          {
            rosterId: roster.id,
            riderId: roster.rider_id,
            teamSeasonId: registration.team_season_id,
            historicalTeamName: registration.historical_team_name,
            detectionTeamNumber: registration.detection_team_number,
          },
        ] as const,
      ];
    }),
  );
}

async function loadPersistedStageResultRows(
  admin: AdminClient,
  stageIds: string[],
) {
  if (stageIds.length === 0) return [] as StageResultRow[];

  const { data, error } = await collectChunkedPaginatedRows<
    StageResultRow,
    { message: string },
    string
  >({
    values: stageIds,
    fetchPage: async (chunk, from, to) => {
      const result = await admin
        .from("stage_results")
        .select(
          "stage_id, race_roster_id, status, rank, elapsed_time_ms, gap_to_winner_ms, mountain_points, sprint_points, time_bonus_seconds, time_penalty_seconds, abandonment_reason, injury_id",
        )
        .in("stage_id", chunk)
        .order("stage_id", { ascending: true })
        .order("race_roster_id", { ascending: true })
        .range(from, to)
        .returns<StageResultRow[]>();
      return { data: result.data, error: result.error };
    },
  });
  assertQuery(error, "les résultats d'étapes déjà enregistrés");
  return data ?? [];
}

async function hasAnyPersistedStageResults(
  admin: AdminClient,
  stageIds: string[],
) {
  if (stageIds.length === 0) return false;

  const { count, error } = await admin
    .from("stage_results")
    .select("id", { count: "exact", head: true })
    .in("stage_id", stageIds);
  assertQuery(error, "le verrouillage des résultats d'étapes homologués");
  return (count ?? 0) > 0;
}

async function hasCompleteRaceClassification(
  admin: AdminClient,
  editionId: string,
  expectedRiderCount: number,
) {
  const { count, error } = await admin
    .from("race_results")
    .select("id", { count: "exact", head: true })
    .eq("race_edition_id", editionId);
  assertQuery(error, "le contrôle du classement général existant");
  return count === expectedRiderCount;
}

function buildPersistedStageClassification({
  rows,
  edition,
  rosterByRiderId,
}: {
  rows: StageResultRow[];
  edition: RaceCalendarEdition;
  rosterByRiderId: Map<string, RosterContext>;
}) {
  const riderById = new Map(
    edition.engagedRiders.map((rider) => [rider.id, rider]),
  );

  return normalizeOfficialResultGapsToLeader(
    rows
      .flatMap((row) => {
        const riderId = findRiderIdByRosterId(
          rosterByRiderId,
          row.race_roster_id,
        );
        const rider = riderId ? riderById.get(riderId) : null;
        return rider
          ? [
              {
                riderId: rider.id,
                riderName: rider.name,
                teamId: rider.teamId,
                teamName: rider.teamName,
                rank: row.rank,
                status: row.status,
                elapsedTimeMs: row.elapsed_time_ms,
                gapToWinnerMs: row.gap_to_winner_ms,
                mountainPoints: row.mountain_points,
                sprintPoints: row.sprint_points,
                timeBonusSeconds: row.time_bonus_seconds,
                timePenaltySeconds: row.time_penalty_seconds,
                abandonmentReason: row.abandonment_reason,
              } satisfies OfficialRiderResult,
            ]
          : [];
      })
      .sort(compareOfficialResults),
  );
}

function findRiderIdByRosterId(
  rosterByRiderId: Map<string, RosterContext>,
  rosterId: string,
) {
  for (const [riderId, context] of rosterByRiderId) {
    if (context.rosterId === rosterId) return riderId;
  }
  return null;
}

async function persistStageResult({
  admin,
  edition,
  stage,
  simulation,
  unavailableRiderIds,
  editionRosterRiderIds,
  resultsOnly,
  rosterByRiderId,
}: {
  admin: AdminClient;
  edition: RaceCalendarEdition;
  stage: RaceCalendarStage;
  simulation: StageSimulationResult;
  unavailableRiderIds: readonly string[];
  editionRosterRiderIds: ReadonlySet<string>;
  resultsOnly: boolean;
  rosterByRiderId: Map<string, RosterContext>;
}) {
  const injuryIdByRiderId = new Map<string, string>();
  const timeBonusByRiderId = calculateStageRaceTimeBonuses({
    raceFormat: edition.raceFormat,
    stageType: stage.stageType,
    simulation,
  });
  const winnerElapsedTimeSeconds = Math.min(
    ...simulation.results
      .filter((result) => result.status === "finished")
      .map((result) => result.elapsedTimeSeconds),
  );

  for (const result of simulation.results) {
    if (!result.injury) continue;
    const existing = await admin
      .from("rider_injuries")
      .select("id")
      .eq("rider_id", result.riderId)
      .eq("source_stage_id", stage.id)
      .maybeSingle<{ id: string }>();
    assertQuery(existing.error, "la blessure de course existante");

    if (existing.data) {
      injuryIdByRiderId.set(result.riderId, existing.data.id);
      continue;
    }

    const departureTimestamp = stage.departureAt
      ? new Date(stage.departureAt).getTime()
      : Number.NaN;
    const recordedAtTimestamp = Number.isFinite(departureTimestamp)
      ? Math.min(
          Date.now(),
          departureTimestamp + Math.max(0, result.elapsedTimeSeconds) * 1_000,
        )
      : Date.now();
    const startedAt = new Date(recordedAtTimestamp);
    const expectedRecoveryAt = new Date(
      startedAt.getTime() + result.injury.recoveryHours * 3_600_000,
    );
    let inserted = await admin
      .from("rider_injuries")
      .insert({
        rider_id: result.riderId,
        source_stage_id: stage.id,
        injury_type: result.injury.type,
        diagnosis_code: result.injury.diagnosisCode,
        severity: result.injury.severity,
        recovery_days: result.injury.recoveryDays,
        recovery_hours: result.injury.recoveryHours,
        started_at: startedAt.toISOString(),
        base_expected_recovery_at: expectedRecoveryAt.toISOString(),
        expected_recovery_at: expectedRecoveryAt.toISOString(),
      })
      .select("id")
      .single<{ id: string }>();
    if (inserted.error?.code === "23505") {
      inserted = await admin
        .from("rider_injuries")
        .select("id")
        .eq("rider_id", result.riderId)
        .eq("source_stage_id", stage.id)
        .single<{ id: string }>();
    }
    assertQuery(inserted.error, "l’enregistrement d’une blessure de course");
    injuryIdByRiderId.set(result.riderId, inserted.data!.id);
  }

  // Une blessure déjà homologuée appartient à l'historique de la course.
  // Elle ne doit jamais disparaître parce qu'un recalcul ultérieur produit un
  // tirage différent. Sa fin de validité est gérée par `recovered_at`, pas par
  // la réécriture du scénario de l'étape source.

  const equipmentSnapshotByRiderId = new Map(
    simulation.resolvedRiders.map((rider) => [rider.id, rider.stageEquipmentSnapshot]),
  );
  const rows = simulation.results.map((result) => {
    const roster = requireRoster(rosterByRiderId, result.riderId);
    const finished = result.status === "finished";
    const hasElapsedTime = finished || result.status === "outside_time_limit";
    return {
      stage_id: stage.id,
      race_roster_id: roster.rosterId,
      status: result.status,
      rank: finished ? result.rank : null,
      elapsed_time_ms: hasElapsedTime
        ? result.elapsedTimeSeconds * 1_000
        : null,
      gap_to_winner_ms:
        hasElapsedTime && Number.isFinite(winnerElapsedTimeSeconds)
          ? Math.max(0, result.elapsedTimeSeconds - winnerElapsedTimeSeconds) *
            1_000
          : null,
      mountain_points: simulation.mountainPoints[result.riderId] ?? 0,
      sprint_points: simulation.sprintPoints[result.riderId] ?? 0,
      time_bonus_seconds: timeBonusByRiderId[result.riderId] ?? 0,
      time_penalty_seconds: 0,
      abandonment_reason: result.abandonment?.reason === "tour_wear"
        ? "tour_wear"
        : result.abandonment ? "crash" : null,
      injury_id: injuryIdByRiderId.get(result.riderId) ?? null,
      equipment_snapshot: equipmentSnapshotByRiderId.get(result.riderId) ?? null,
      tour_wear: result.tourWear?.value ?? null,
      tour_wear_limit: result.tourWear?.limit ?? null,
      updated_at: new Date().toISOString(),
    };
  });

  // The completed locked scenario already proves these sporting exits.
  // Record them before homologation: if this write fails, a retry still sees
  // an unclassified stage; if homologation fails next, this upsert is a no-op.
  const immutableUnavailabilityRows = buildStageSportingUnavailabilityRows({
    stageId: stage.id, raceEditionId: edition.id, results: simulation.results,
    unavailableRiderIds, editionRosterRiderIds, injuryIdByRiderId,
  });
  if (immutableUnavailabilityRows.length > 0) {
    const { error: unavailabilityError } = await admin
      .from("stage_rider_unavailabilities")
      .upsert(immutableUnavailabilityRows, {
        onConflict: "stage_id,rider_id",
        ignoreDuplicates: true,
      });
    assertQuery(
      unavailabilityError,
      `le registre sportif des non-partants de ${stage.name}`,
    );
  }

  // Le remplacement est transactionnel côté base : tous les anciens rangs
  // disparaissent avant l'insertion du nouveau classement, et une erreur
  // restaure automatiquement l'état précédent.
  const { error } = await admin.rpc("replace_official_stage_results", {
    p_stage_id: stage.id,
    p_rows: rows,
  });
  assertQuery(error, `l’enregistrement du classement de ${stage.name}`);

  if (!resultsOnly) {
    const { error: conditionSettlementError } = await admin.rpc(
      "settle_finished_stage_conditions",
      { p_stage_id: stage.id },
    );
    assertQuery(
      conditionSettlementError,
      `condition settlement before HT withdrawal for ${stage.name}`,
    );
    await settleStagePersonalityTeamMorale(admin, stage, simulation);
  }

  if (edition.raceFormat === "stage_race") {
    const outsideTimeLimitRosterIds = rows
      .filter((row) => row.status === "outside_time_limit")
      .map((row) => row.race_roster_id);
    if (outsideTimeLimitRosterIds.length > 0) {
      const { error: withdrawalError } = await admin
        .from("race_rosters")
        .update({ status: "withdrawn" })
        .in("id", outsideTimeLimitRosterIds);
      assertQuery(
        withdrawalError,
        `outside-time-limit withdrawal for ${stage.name}`,
      );
    }
  }

  if (!resultsOnly) {
    await persistStageAttackParticipants({
      admin,
      stage,
      simulation,
      rosterByRiderId,
    });

    try {
      await persistPostRaceNewsEvents({
        admin,
        edition,
        stage,
        simulation,
      });
    } catch (error) {
      // La Gazette est un enrichissement secondaire : une référence éditoriale
      // périmée ne doit jamais annuler résultats, récompenses et classement.
      console.error("post_race_news_persistence_failed", {
        raceEditionId: edition.id,
        stageId: stage.id,
        error,
      });
    }
  }

  const { error: stageError } = await admin
    .from("stages")
    .update({ status: "completed" })
    .eq("id", stage.id);
  assertQuery(stageError, `la clôture de ${stage.name}`);
}

async function settleStagePersonalityTeamMorale(
  admin: AdminClient,
  stage: RaceCalendarStage,
  simulation: StageSimulationResult,
) {
  const hasRelevantRider = simulation.resolvedRiders.some(({ personalityKey }) =>
    personalityKey === "mentor" || personalityKey === "collectif" ||
    personalityKey === "globe_trotteur" || personalityKey === "meticuleux",
  );
  if (!hasRelevantRider) return;
  const { error } = await admin.rpc("settle_stage_personality_team_morale", { p_stage_id: stage.id });
  assertQuery(error, `le moral lié au caractère après ${stage.name}`);
}

async function persistStageAttackParticipants({
  admin,
  stage,
  simulation,
  rosterByRiderId,
}: {
  admin: AdminClient;
  stage: RaceCalendarStage;
  simulation: StageSimulationResult;
  rosterByRiderId: Map<string, RosterContext>;
}) {
  const participants = getStageAttackParticipants(simulation);
  const rows = participants.map((participant) => ({
    stage_id: stage.id,
    race_roster_id: requireRoster(rosterByRiderId, participant.riderId)
      .rosterId,
    participation_type: participant.participationType,
    first_segment_number: participant.firstSegmentNumber,
  }));

  if (rows.length > 0) {
    const { error } = await admin
      .from("stage_attack_participants")
      .upsert(rows, { onConflict: "stage_id,race_roster_id" });
    assertQuery(error, `les attaquants de ${stage.name}`);
  }

  const { data: persistedRows, error: persistedError } = await admin
    .from("stage_attack_participants")
    .select("race_roster_id")
    .eq("stage_id", stage.id)
    .returns<Array<{ race_roster_id: string }>>();
  assertQuery(
    persistedError,
    `la vérification des attaquants de ${stage.name}`,
  );

  const currentRosterIds = new Set(rows.map((row) => row.race_roster_id));
  const staleRosterIds = (persistedRows ?? [])
    .map((row) => row.race_roster_id)
    .filter((rosterId) => !currentRosterIds.has(rosterId));
  if (staleRosterIds.length > 0) {
    const { error: staleError } = await admin
      .from("stage_attack_participants")
      .delete()
      .eq("stage_id", stage.id)
      .in("race_roster_id", staleRosterIds);
    assertQuery(staleError, `le nettoyage des attaquants de ${stage.name}`);
  }
}

async function persistStageCombativityAward({
  admin,
  edition,
  stage,
  simulation,
  rosterByRiderId,
}: {
  admin: AdminClient;
  edition: RaceCalendarEdition;
  stage: RaceCalendarStage;
  simulation: StageSimulationResult;
  rosterByRiderId: Map<string, RosterContext>;
}) {
  const winner = calculateStageCombativityRanking(simulation)[0];
  if (!winner) return;

  const roster = requireRoster(rosterByRiderId, winner.riderId);
  const reward = calculateCombativityReward({
    tier: edition.categoryCode,
    scope: "stage",
  });
  const { error } = await admin.from("race_combativity_awards").upsert(
    {
      award_key: `stage:${stage.id}`,
      race_edition_id: edition.id,
      stage_id: stage.id,
      race_roster_id: roster.rosterId,
      award_scope: "stage",
      combativity_score: winner.score,
      score_breakdown: winner.breakdown,
      cash_prize: reward.cashPrize,
      experience_points: reward.experience,
    },
    { onConflict: "award_key", ignoreDuplicates: true },
  );
  assertQuery(error, `le prix de la combativité de ${stage.name}`);
}

async function persistSecondaryClassifications({
  admin,
  edition,
  standings,
  rosterByRiderId,
}: {
  admin: AdminClient;
  edition: RaceCalendarEdition;
  standings: PersistedStageRaceStandings;
  rosterByRiderId: Map<string, RosterContext>;
}) {
  const teamIdentityByTeamId = new Map<
    string,
    { teamSeasonId: string | null; historicalTeamName: string | null }
  >();
  for (const rider of edition.engagedRiders) {
    const context = rosterByRiderId.get(rider.id);
    if (context?.teamSeasonId) {
      teamIdentityByTeamId.set(rider.teamId, {
        teamSeasonId: context.teamSeasonId,
        historicalTeamName: null,
      });
    } else if (context && context.detectionTeamNumber !== null) {
      teamIdentityByTeamId.set(rider.teamId, {
        teamSeasonId: null,
        historicalTeamName: context.historicalTeamName,
      });
    }
  }

  const rows = [
    ...standings.mountain.map((entry, index) => ({
      race_edition_id: edition.id,
      classification_type: "mountain",
      race_roster_id: requireRoster(rosterByRiderId, entry.riderId).rosterId,
      team_season_id: null,
      historical_team_name: null,
      rank: index + 1,
      points: entry.points,
      total_time_ms: null,
    })),
    ...standings.sprint.map((entry, index) => ({
      race_edition_id: edition.id,
      classification_type: "sprint",
      race_roster_id: requireRoster(rosterByRiderId, entry.riderId).rosterId,
      team_season_id: null,
      historical_team_name: null,
      rank: index + 1,
      points: entry.points,
      total_time_ms: null,
    })),
    ...standings.youth.map((entry, index) => ({
      race_edition_id: edition.id,
      classification_type: "youth",
      race_roster_id: requireRoster(rosterByRiderId, entry.riderId).rosterId,
      team_season_id: null,
      historical_team_name: null,
      rank: index + 1,
      points: null,
      total_time_ms: entry.elapsedTimeSeconds * 1_000,
    })),
    ...standings.teams.flatMap((entry, index) => {
      const teamIdentity = teamIdentityByTeamId.get(entry.teamId);
      return teamIdentity
        ? [
            {
              race_edition_id: edition.id,
              classification_type: "team",
              race_roster_id: null,
              team_season_id: teamIdentity.teamSeasonId,
              historical_team_name: teamIdentity.historicalTeamName,
              rank: index + 1,
              points: null,
              total_time_ms: entry.elapsedTimeSeconds * 1_000,
            },
          ]
        : [];
    }),
  ];

  for (const classificationType of [
    "mountain",
    "sprint",
    "youth",
    "team",
  ] as const) {
    const classificationRows = rows.filter(
      (row) => row.classification_type === classificationType,
    );
    if (classificationRows.length > 0) {
      const { error } = await admin
        .from("race_secondary_results")
        .upsert(classificationRows, {
          onConflict: "race_edition_id,classification_type,rank",
        });
      assertQuery(
        error,
        `le classement ${classificationType} de ${edition.name}`,
      );
    }

    let staleRowsQuery = admin
      .from("race_secondary_results")
      .delete()
      .eq("race_edition_id", edition.id)
      .eq("classification_type", classificationType);
    if (classificationRows.length > 0) {
      staleRowsQuery = staleRowsQuery.gt("rank", classificationRows.length);
    }
    const { error: staleRowsError } = await staleRowsQuery;
    assertQuery(
      staleRowsError,
      `le nettoyage du classement ${classificationType} de ${edition.name}`,
    );
  }
}

async function persistRaceClassification({
  admin,
  gameYear,
  edition,
  finalStage,
  general,
  simulations,
  standings,
  stageClassifications,
  rosterByRiderId,
}: {
  admin: AdminClient;
  gameYear: number;
  edition: RaceCalendarEdition;
  finalStage: RaceCalendarStage;
  general: OfficialRiderResult[];
  simulations: StageSimulationResult[];
  standings: PersistedStageRaceStandings | null;
  stageClassifications: Array<{
    stage: RaceCalendarStage;
    results: OfficialRiderResult[];
  }>;
  rosterByRiderId: Map<string, RosterContext>;
}) {
  const nowIso = new Date().toISOString();
  const isGamesEdition = isQuadrennialGamesEdition(edition);
  const rows = general.map((result) => ({
    race_edition_id: edition.id,
    race_roster_id: requireRoster(rosterByRiderId, result.riderId).rosterId,
    status: result.status === "finished" ? "classified" : result.status,
    final_rank: result.status === "finished" ? result.rank : null,
    total_time_ms: result.status === "finished" ? result.elapsedTimeMs : null,
    gap_to_winner_ms:
      result.status === "finished" ? result.gapToWinnerMs : null,
    abandonment_reason: result.abandonmentReason,
    updated_at: nowIso,
  }));
  const { error } = await admin
    .from("race_results")
    .upsert(rows, { onConflict: "race_edition_id,race_roster_id" });
  assertQuery(error, `le classement final de ${edition.name}`);

  if (edition.raceFormat === "stage_race") {
    await persistStageRewards({
      admin,
      gameYear,
      edition,
      finalStage,
      stageClassifications,
      rosterByRiderId,
    });
  }

  if (edition.competitionType === "standard") {
    await persistCombativityAwardsAndRewards({
      admin,
      edition,
      finalStage,
      general,
      simulations,
      rosterByRiderId,
    });
  }

  const secondaryWinners = standings
    ? new Map<string, Array<"mountain" | "sprint" | "youth" | "team">>(
        general.map((result) => [result.riderId, []]),
      )
    : new Map<string, Array<"mountain" | "sprint" | "youth" | "team">>();
  if (standings?.mountain[0]) {
    secondaryWinners.get(standings.mountain[0].riderId)?.push("mountain");
  }
  if (standings?.sprint[0]) {
    secondaryWinners.get(standings.sprint[0].riderId)?.push("sprint");
  }
  if (standings?.youth[0]) {
    secondaryWinners.get(standings.youth[0].riderId)?.push("youth");
  }
  if (standings?.teams[0]) {
    const teamPrizeRecipient = general.find(
      (result) => result.teamId === standings.teams[0].teamId,
    );
    if (teamPrizeRecipient) {
      secondaryWinners.get(teamPrizeRecipient.riderId)?.push("team");
    }
  }

  for (const result of general) {
    // National registrations have no club team_season_id. The dedicated,
    // atomic Games settlement resolves clubs from the selection snapshots.
    if (isGamesEdition || usesFederationClubRewards(edition, gameYear)) continue;
    const mountainPrimesWon = countPrimeWins(
      simulations,
      result.riderId,
      "mountain",
    );
    const intermediateSprintsWon = countPrimeWins(
      simulations,
      result.riderId,
      "intermediate_sprint",
    );
    const rewardBreakdown =
      edition.competitionType === "standard"
        ? calculateRaceRewardBreakdown({
            gameYear,
            tier: edition.categoryCode,
            scope: getRewardScope(edition),
            finalRank: result.rank,
            secondaryClassifications:
              secondaryWinners.get(result.riderId) ?? [],
            mountainPrimesWon,
            intermediateSprintsWon,
          })
        : null;
    const reward =
      rewardBreakdown?.total ??
      (edition.competitionType === "continental_championship" ||
      edition.competitionType === "world_championship"
        ? calculateInternationalChampionshipReward({
            gameYear,
            competitionType: edition.competitionType,
            finalRank: result.rank,
          })
        : calculateNationalChampionshipReward({
            gameYear,
            finalRank: result.rank,
          }));
    const roster = requireRoster(rosterByRiderId, result.riderId);
    if (roster.detectionTeamNumber !== null) {
      const individualUciPoints = rewardBreakdown
        ? rewardBreakdown.components.reduce(
            (total, component) =>
              component.type === "team_classification"
                ? total
                : total + component.uciPoints,
            0,
          )
        : reward.uciPoints;
      if (individualUciPoints === 0 && result.rank !== 1) continue;

      const { error: detectionRewardError } = await admin.rpc(
        "apply_detection_rider_competition_reward",
        {
          p_source_reference: `official-race:${edition.id}:detection-rider:${result.riderId}:v1`,
          p_source_type: "race_result",
          p_race_roster_id: roster.rosterId,
          p_stage_id: finalStage.id,
          p_uci_points: individualUciPoints,
          p_is_victory: result.rank === 1,
          p_description: `${edition.name} — ${result.riderName} · ${result.rank === 1 ? "Victoire" : `${result.rank}e place`} · équipe de détection`,
        },
      );
      assertQuery(
        detectionRewardError,
        `le palmarès libre de ${result.riderName}`,
      );
      continue;
    }

    if (
      reward.reputation === 0 &&
      reward.experience === 0 &&
      reward.cashPrize === 0 &&
      reward.uciPoints === 0 &&
      result.rank !== 1
    ) {
      continue;
    }

    if (!roster.teamSeasonId) {
      continue;
    }

    const placement =
      result.rank === 1
        ? "Victoire"
        : result.rank
          ? `${result.rank}e place`
          : "Primes et classements annexes";
    const cashBreakdown = rewardBreakdown
      ? describeCashRewardBreakdown(rewardBreakdown)
      : null;
    const settlementDetail =
      edition.raceFormat === "stage_race"
        ? `${result.riderName} · ${placement}${cashBreakdown ? ` · ${cashBreakdown}` : ""} · règlement de fin de tour`
        : `${result.riderName} · ${placement}`;
    const { error: rewardError } = await admin.rpc(
      "apply_race_roster_competition_reward",
      {
        p_source_reference: `official-race:${edition.id}:rider:${result.riderId}:v1`,
        p_source_type: "race_result",
        p_race_roster_id: roster.rosterId,
        p_stage_id: finalStage.id,
        p_reputation_points: reward.reputation,
        p_experience_points: reward.experience,
        p_cash_prize: reward.cashPrize,
        p_uci_points: reward.uciPoints,
        p_is_victory: result.rank === 1,
        p_description: `${edition.name} — ${settlementDetail}`,
      },
    );
    assertQuery(rewardError, `les gains de ${result.riderName}`);
  }

  // An all-DNF field still closes normally; no winner means no cash to settle.
  if (isGamesEdition && hasClassifiedGamesRiders(general)) {
    const { error: gamesRewardError } = await admin.rpc(
      "settle_quadrennial_games_cash_prizes",
      { p_race_edition_id: edition.id },
    );
    assertQuery(gamesRewardError, `les primes des Jeux de ${edition.name}`);
  }

  // Includes all-DNF races: the atomic resolver closes them with zero awards.
  // A failed payout prevents closing the edition, so the existing cron retries.
  await settleFederationRaceClubRewards(admin, edition, gameYear);

  // Les récompenses ordinaires sont appliquées une à une de façon
  // idempotente, mais le classement UCI est une agrégation globale coûteuse.
  // Le rafraîchir une seule fois par édition évite les timeouts des gros
  // pelotons et couvre aussi les éventuelles équipes de détection.
  const { error: rankingRefreshError } = await admin.rpc(
    "refresh_race_edition_uci_rankings",
    { p_race_edition_id: edition.id },
  );
  assertQuery(
    rankingRefreshError,
    `le classement UCI après ${edition.name}`,
  );

  const attackParticipantsByStage = simulations.map((simulation) => ({
    stageId: simulation.stageId,
    participants: getStageAttackParticipants(simulation),
  }));
  const attackedRiderIds = new Set(attackParticipantsByStage
    .flatMap(({ participants }) => participants.map(({ riderId }) => riderId)));
  const winnerRiderId = general.find((result) => result.rank === 1)?.riderId;
  const riderById = new Map(
    simulations.flatMap((simulation) =>
      simulation.resolvedRiders.map((rider) => [rider.id, rider] as const),
    ),
  );

  if (edition.competitionType === "standard") {
    const roadStageIds = new Set(edition.stages.filter(({ stageType }) => stageType === "road").map(({ id }) => id));
    const reasons = getCharismaticReputationReasons({
      personalityByRiderId: new Map([...riderById].map(([id, rider]) => [id, rider.personalityKey])),
      breakawayParticipants: attackParticipantsByStage
        .filter(({ stageId }) => roadStageIds.has(stageId))
        .flatMap(({ participants }) => participants),
      overallWinnerId: edition.raceFormat === "stage_race" || finalStage.stageType !== "team_time_trial" ? winnerRiderId : undefined,
      stageWinnerIds: stageClassifications.flatMap(({ stage, results }) => {
        if (stage.stageType === "team_time_trial") return [];
        const winner = results.find(({ rank, status }) => rank === 1 && status === "finished");
        return winner ? [winner.riderId] : [];
      }),
    });
    for (const [riderId, reason] of reasons) {
      const roster = requireRoster(rosterByRiderId, riderId);
      if (!roster.teamSeasonId) continue;
      const riderName = riderById.get(riderId)!.name;
      const { error: personalityRewardError } = await admin.rpc(
        "apply_race_roster_reputation_bonus",
        {
          p_source_reference: `personality:charismatique:edition:${edition.id}:rider:${riderId}`,
          p_race_roster_id: roster.rosterId,
          p_stage_id: finalStage.id,
          p_reputation_points: 1,
          p_description: `${edition.name} — Charismatique · ${riderName} · ${reason}`,
        },
      );
      assertQuery(personalityRewardError, `le bonus Charismatique de ${riderName}`);
    }
  }

  for (const [riderId, rider] of riderById) {
    if (!hasSpecialAbility(rider, "sandwich_man")) continue;
    const attacked = attackedRiderIds.has(riderId);
    const won = winnerRiderId === riderId;
    if (!attacked && !won) continue;

    const roster = requireRoster(rosterByRiderId, riderId);
    if (!roster.teamSeasonId) continue;

    const reason =
      attacked && won
        ? "échappée et victoire"
        : attacked
          ? "échappée"
          : "victoire";
    const { error: sandwichRewardError } = await admin.rpc(
      "apply_race_roster_reputation_bonus",
      {
        p_source_reference: `special-ability:sandwich-man:edition:${edition.id}:rider:${riderId}:v1`,
        p_race_roster_id: roster.rosterId,
        p_stage_id: finalStage.id,
        p_reputation_points: 0.5,
        p_description: `${edition.name} — Homme Sandwich : ${reason}`,
      },
    );
    assertQuery(
      sandwichRewardError,
      `le bonus Homme Sandwich de ${rider.name}`,
    );
  }
}

async function persistCombativityAwardsAndRewards({
  admin,
  edition,
  finalStage,
  general,
  simulations,
  rosterByRiderId,
}: {
  admin: AdminClient;
  edition: RaceCalendarEdition;
  finalStage: RaceCalendarStage;
  general: OfficialRiderResult[];
  simulations: StageSimulationResult[];
  rosterByRiderId: Map<string, RosterContext>;
}) {
  if (edition.raceFormat === "stage_race") {
    const roadStageIds = new Set(
      edition.stages
        .filter((stage) => stage.stageType === "road")
        .map((stage) => stage.id),
    );
    const eligibleRiderIds = new Set(
      general
        .filter((result) => result.status === "finished")
        .map((result) => result.riderId),
    );
    const overallWinner = calculateTourCombativityRanking({
      simulations: simulations.filter((simulation) =>
        roadStageIds.has(simulation.stageId),
      ),
      eligibleRiderIds,
    })[0];

    if (overallWinner) {
      const reward = calculateCombativityReward({
        tier: edition.categoryCode,
        scope: "tour",
      });
      const { error } = await admin.from("race_combativity_awards").upsert(
        {
          award_key: `race:${edition.id}`,
          race_edition_id: edition.id,
          stage_id: null,
          race_roster_id: requireRoster(
            rosterByRiderId,
            overallWinner.riderId,
          ).rosterId,
          award_scope: "race",
          combativity_score: overallWinner.score,
          score_breakdown: overallWinner.breakdown,
          cash_prize: reward.cashPrize,
          experience_points: reward.experience,
        },
        { onConflict: "award_key", ignoreDuplicates: true },
      );
      assertQuery(error, `le super-combatif de ${edition.name}`);
    }
  }

  const { data: awards, error: awardsError } = await admin
    .from("race_combativity_awards")
    .select(
      "race_edition_id, stage_id, race_roster_id, award_scope, combativity_score, score_breakdown, cash_prize, experience_points",
    )
    .eq("race_edition_id", edition.id)
    .returns<RaceCombativityAwardRow[]>();
  assertQuery(awardsError, `les trophées de combativité de ${edition.name}`);

  for (const award of awards ?? []) {
    const riderId = findRiderIdByRosterId(
      rosterByRiderId,
      award.race_roster_id,
    );
    if (!riderId) continue;
    const roster = requireRoster(rosterByRiderId, riderId);
    // Les équipes de détection n'ont pas de finances ni de progression
    // d'équipe à créditer. Leur trophée demeure néanmoins visible.
    if (roster.detectionTeamNumber !== null || !roster.teamSeasonId) continue;

    const riderName =
      edition.engagedRiders.find((rider) => rider.id === riderId)?.name ??
      "Coureur";
    const stage = award.stage_id
      ? edition.stages.find((candidate) => candidate.id === award.stage_id)
      : null;
    const isStageAward = award.award_scope === "stage";
    const description = isStageAward
      ? `${edition.name} — Étape ${stage?.stageNumber ?? "?"} : ${stage?.name ?? "Course"} — ${riderName} · Prix de la combativité${edition.raceFormat === "stage_race" ? " · règlement de fin de tour" : ""}`
      : `${edition.name} — ${riderName} · Super-combatif du tour`;
    const { error: rewardError } = await admin.rpc(
      "apply_race_roster_competition_reward",
      {
        p_source_reference: isStageAward
          ? `official-combativity:${edition.id}:stage:${award.stage_id}:rider:${riderId}:v1`
          : `official-combativity:${edition.id}:overall:rider:${riderId}:v1`,
        p_source_type: isStageAward ? "stage_result" : "race_result",
        p_race_roster_id: roster.rosterId,
        p_stage_id: finalStage.id,
        p_reputation_points: 0,
        p_experience_points: award.experience_points,
        p_cash_prize: award.cash_prize,
        p_uci_points: 0,
        p_is_victory: false,
        p_description: description,
      },
    );
    assertQuery(rewardError, `la prime de combativité de ${riderName}`);
  }
}

async function persistStageRewards({
  admin,
  gameYear,
  edition,
  finalStage,
  stageClassifications,
  rosterByRiderId,
}: {
  admin: AdminClient;
  gameYear: number;
  edition: RaceCalendarEdition;
  finalStage: RaceCalendarStage;
  stageClassifications: Array<{
    stage: RaceCalendarStage;
    results: OfficialRiderResult[];
  }>;
  rosterByRiderId: Map<string, RosterContext>;
}) {
  let detectionRewardsApplied = false;

  for (const { stage, results } of stageClassifications) {
    if (
      stage.stageType === "team_time_trial" &&
      shouldRewardTeamTimeTrialByTeam(stage.departureAt)
    ) {
      await persistTeamTimeTrialStageRewards({
        admin,
        gameYear,
        edition,
        stage,
        finalStage,
        results,
        rosterByRiderId,
      });
      continue;
    }

    for (const result of results) {
      if (result.status !== "finished") continue;

      const reward = calculateStageReward({
        gameYear,
        tier: edition.categoryCode,
        finalRank: result.rank ?? 0,
      });
      if (
        reward.experience === 0 &&
        reward.cashPrize === 0 &&
        reward.uciPoints === 0
      ) {
        continue;
      }

      const roster = requireRoster(rosterByRiderId, result.riderId);
      const placement =
        result.rank === 1 ? "Victoire d'étape" : `${result.rank}e place`;
      const description = `${edition.name} — Étape ${stage.stageNumber} : ${stage.name} — ${result.riderName} · ${placement} · règlement de fin de tour`;

      if (roster.detectionTeamNumber !== null) {
        if (reward.uciPoints > 0 || result.rank === 1) {
          const { error: detectionRewardError } = await admin.rpc(
            "apply_detection_rider_competition_reward",
            {
              p_source_reference: `official-stage-sporting:${edition.id}:stage:${stage.id}:detection-rider:${result.riderId}:rank:${result.rank}:v1`,
              p_source_type: "stage_result",
              p_race_roster_id: roster.rosterId,
              p_stage_id: stage.id,
              p_uci_points: reward.uciPoints,
              p_is_victory: result.rank === 1,
              p_description: `${description} · équipe de détection`,
            },
          );
          assertQuery(
            detectionRewardError,
            `le palmarès libre de ${result.riderName} sur ${stage.name}`,
          );
          detectionRewardsApplied = true;
        }
        continue;
      }

      if (!roster.teamSeasonId) continue;

      if (reward.cashPrize > 0) {
        const { error: prizeError } = await admin.rpc(
          "apply_race_roster_competition_reward",
          {
            p_source_reference: `official-stage-prize:${edition.id}:stage:${stage.id}:rider:${result.riderId}:v1`,
            p_source_type: "stage_result",
            p_race_roster_id: roster.rosterId,
            // Toutes les primes sont comptabilisées au jour de la dernière étape.
            p_stage_id: finalStage.id,
            p_reputation_points: 0,
            p_experience_points: 0,
            p_cash_prize: reward.cashPrize,
            p_uci_points: 0,
            p_is_victory: false,
            p_description: description,
          },
        );
        assertQuery(
          prizeError,
          `la prime d'étape de ${stage.name} pour ${result.riderId}`,
        );
      }

      if (reward.experience > 0 || reward.uciPoints > 0) {
        const { error: sportingError } = await admin.rpc(
          "apply_race_roster_competition_reward",
          {
            p_source_reference: `official-stage-sporting:${edition.id}:stage:${stage.id}:rider:${result.riderId}:rank:${result.rank}:v1`,
            p_source_type: "stage_result",
            p_race_roster_id: roster.rosterId,
            p_stage_id: stage.id,
            p_reputation_points: 0,
            p_experience_points: reward.experience,
            p_cash_prize: 0,
            p_uci_points: reward.uciPoints,
            p_is_victory: result.rank === 1,
            p_description: description,
          },
        );
        assertQuery(
          sportingError,
          `les points d'étape de ${stage.name} pour ${result.riderId}`,
        );
      }
    }
  }

  return detectionRewardsApplied;
}

async function persistTeamTimeTrialStageRewards({
  admin,
  gameYear,
  edition,
  stage,
  finalStage,
  results,
  rosterByRiderId,
}: {
  admin: AdminClient;
  gameYear: number;
  edition: RaceCalendarEdition;
  stage: RaceCalendarStage;
  finalStage: RaceCalendarStage;
  results: OfficialRiderResult[];
  rosterByRiderId: Map<string, RosterContext>;
}) {
  const teamClassification = buildTeamTimeTrialStageClassification(results);

  for (const team of teamClassification) {
    const teamSeasonIds = new Set(
      team.riderIds
        .map((riderId) => requireRoster(rosterByRiderId, riderId).teamSeasonId)
        .filter((teamSeasonId): teamSeasonId is string => teamSeasonId !== null),
    );

    // Les équipes de détection n'ont pas de saison d'équipe à créditer.
    if (teamSeasonIds.size === 0) continue;
    if (teamSeasonIds.size !== 1) {
      throw new Error(
        `Le classement TTT de ${stage.name} mélange plusieurs équipes de saison pour ${team.teamName}.`,
      );
    }

    const teamSeasonId = [...teamSeasonIds][0];
    const reward = calculateStageReward({
      gameYear,
      tier: edition.categoryCode,
      finalRank: team.rank,
    });
    if (
      reward.reputation === 0 &&
      reward.experience === 0 &&
      reward.cashPrize === 0 &&
      reward.uciPoints === 0
    ) {
      continue;
    }

    const placement = team.rank === 1 ? "Victoire" : `${team.rank}e place`;
    const description = `${edition.name} — Étape ${stage.stageNumber} : ${stage.name} — ${team.teamName} · ${placement} du CLM par équipes · règlement de fin de tour`;
    const { error } = await admin.rpc(
      "apply_team_time_trial_stage_reward",
      {
        p_source_reference: `official-ttt-stage:${edition.id}:stage:${stage.id}:team-season:${teamSeasonId}:v1`,
        p_team_season_id: teamSeasonId,
        p_stage_id: stage.id,
        // Comme les autres primes d'étape, le versement est comptabilisé au
        // jour de la dernière étape du tour.
        p_finance_stage_id: finalStage.id,
        p_reputation_points: reward.reputation,
        p_experience_points: reward.experience,
        p_cash_prize: reward.cashPrize,
        p_uci_points: reward.uciPoints,
        p_description: description,
      },
    );
    assertQuery(error, `les gains collectifs de ${team.teamName} sur ${stage.name}`);
  }
}

function toOfficialStageRiderResult({
  row,
  editionId,
  rosterById,
  registrationById,
  teamSeasonById,
  riderById,
}: {
  row: StageResultRow;
  editionId: string;
  rosterById: Map<string, RaceRosterRow>;
  registrationById: Map<string, RaceRegistrationRow>;
  teamSeasonById: Map<string, TeamSeasonRow>;
  riderById: Map<string, OfficialResultRiderIdentity>;
}): OfficialRiderResult | null {
  const identity = resolveResultIdentity({
    rosterId: row.race_roster_id,
    editionId,
    rosterById,
    registrationById,
    teamSeasonById,
    riderById,
  });
  return identity
    ? {
        ...identity,
        rank: row.rank,
        status: row.status,
        elapsedTimeMs: row.elapsed_time_ms,
        gapToWinnerMs: row.gap_to_winner_ms,
        mountainPoints: row.mountain_points,
        sprintPoints: row.sprint_points,
        timeBonusSeconds: row.time_bonus_seconds,
        timePenaltySeconds: row.time_penalty_seconds,
        abandonmentReason: row.abandonment_reason,
        stageEquipmentSnapshot: row.equipment_snapshot ?? null,
        ...(row.tour_wear != null && row.tour_wear_limit != null
          ? { tourWear: { value: row.tour_wear, limit: row.tour_wear_limit } }
          : {}),
      }
    : null;
}

function toOfficialRaceRiderResult({
  row,
  editionId,
  rosterById,
  registrationById,
  teamSeasonById,
  riderById,
}: {
  row: RaceResultRow;
  editionId: string;
  rosterById: Map<string, RaceRosterRow>;
  registrationById: Map<string, RaceRegistrationRow>;
  teamSeasonById: Map<string, TeamSeasonRow>;
  riderById: Map<string, OfficialResultRiderIdentity>;
}): OfficialRiderResult | null {
  const identity = resolveResultIdentity({
    rosterId: row.race_roster_id,
    editionId,
    rosterById,
    registrationById,
    teamSeasonById,
    riderById,
  });
  return identity
    ? {
        ...identity,
        rank: row.final_rank,
        status: row.status === "classified" ? "finished" : row.status,
        elapsedTimeMs: row.total_time_ms,
        gapToWinnerMs: row.gap_to_winner_ms,
        mountainPoints: 0,
        sprintPoints: 0,
        abandonmentReason: row.abandonment_reason,
      }
    : null;
}

function resolveResultIdentity({
  rosterId,
  editionId,
  rosterById,
  registrationById,
  teamSeasonById,
  riderById,
}: {
  rosterId: string;
  editionId: string;
  rosterById: Map<string, RaceRosterRow>;
  registrationById: Map<string, RaceRegistrationRow>;
  teamSeasonById: Map<string, TeamSeasonRow>;
  riderById: Map<string, OfficialResultRiderIdentity>;
}) {
  const roster = rosterById.get(rosterId);
  const registration = roster
    ? registrationById.get(roster.race_registration_id)
    : null;
  if (!roster || !registration || registration.race_edition_id !== editionId) {
    return null;
  }
  const rider = riderById.get(roster.rider_id);
  const teamSeason = registration.team_season_id
    ? teamSeasonById.get(registration.team_season_id)
    : null;
  const historicalTeamName = registration.historical_team_name?.trim() || null;
  if (!rider || (!teamSeason && !historicalTeamName)) return null;

  return {
    riderId: rider.id,
    riderName: rider.name,
    teamId: teamSeason?.team_id ?? registration.id,
    teamProfileId: teamSeason?.team_id ?? null,
    teamName: teamSeason?.display_name ?? historicalTeamName!,
  };
}

function buildOfficialAttackParticipants({
  rows,
  edition,
  rosterById,
  registrationById,
  teamSeasonById,
  riderById,
}: {
  rows: StageAttackParticipantRow[];
  edition: RaceCalendarEdition;
  rosterById: Map<string, RaceRosterRow>;
  registrationById: Map<string, RaceRegistrationRow>;
  teamSeasonById: Map<string, TeamSeasonRow>;
  riderById: Map<string, OfficialResultRiderIdentity>;
}): OfficialAttackParticipant[] {
  const stageNumberById = new Map(
    edition.stages.map((stage) => [stage.id, stage.stageNumber]),
  );
  const participantByRiderId = new Map<string, OfficialAttackParticipant>();

  for (const row of rows) {
    const stageNumber = stageNumberById.get(row.stage_id);
    if (stageNumber === undefined) continue;
    const identity = resolveResultIdentity({
      rosterId: row.race_roster_id,
      editionId: edition.id,
      rosterById,
      registrationById,
      teamSeasonById,
      riderById,
    });
    if (!identity) continue;

    const existing = participantByRiderId.get(identity.riderId);
    participantByRiderId.set(identity.riderId, {
      ...identity,
      participationType:
        existing?.participationType === "breakaway" ||
        row.participation_type === "breakaway"
          ? "breakaway"
          : "chase",
      stageNumbers: [
        ...new Set([...(existing?.stageNumbers ?? []), stageNumber]),
      ].sort((left, right) => left - right),
    });
  }

  return [...participantByRiderId.values()].sort(
    (left, right) =>
      (left.stageNumbers[0] ?? 0) - (right.stageNumbers[0] ?? 0) ||
      left.riderName.localeCompare(right.riderName, "fr"),
  );
}

function buildOfficialCombativityAwards({
  rows,
  edition,
  rosterById,
  registrationById,
  teamSeasonById,
  riderById,
}: {
  rows: RaceCombativityAwardRow[];
  edition: RaceCalendarEdition;
  rosterById: Map<string, RaceRosterRow>;
  registrationById: Map<string, RaceRegistrationRow>;
  teamSeasonById: Map<string, TeamSeasonRow>;
  riderById: Map<string, OfficialResultRiderIdentity>;
}): OfficialCombativityAward[] {
  const stageNumberById = new Map(
    edition.stages.map((stage) => [stage.id, stage.stageNumber]),
  );
  const asNumber = (value: unknown) => {
    const number = Number(value);
    return Number.isFinite(number) ? number : 0;
  };

  return rows
    .flatMap((row) => {
      const identity = resolveResultIdentity({
        rosterId: row.race_roster_id,
        editionId: edition.id,
        rosterById,
        registrationById,
        teamSeasonById,
        riderById,
      });
      if (!identity) return [];
      const breakdown = row.score_breakdown ?? {};
      return [
        {
          ...identity,
          scope: row.award_scope,
          stageId: row.stage_id,
          stageNumber: row.stage_id
            ? (stageNumberById.get(row.stage_id) ?? null)
            : null,
          score: asNumber(row.combativity_score),
          distanceAtFrontKm: asNumber(breakdown.distanceAtFrontKm),
          activeRelayDistanceKm: asNumber(
            breakdown.activeRelayDistanceKm,
          ),
          chaseDistanceKm: asNumber(breakdown.chaseDistanceKm),
          attacks: asNumber(breakdown.attacks),
          maxAdvantageSeconds: asNumber(breakdown.maxAdvantageSeconds),
          cashPrize: row.cash_prize,
          experiencePoints: row.experience_points,
        } satisfies OfficialCombativityAward,
      ];
    })
    .sort(
      (left, right) =>
        (left.scope === "race" ? 1 : 0) -
          (right.scope === "race" ? 1 : 0) ||
        (left.stageNumber ?? Number.MAX_SAFE_INTEGER) -
          (right.stageNumber ?? Number.MAX_SAFE_INTEGER),
    );
}

function buildOfficialSecondaryClassifications({
  rows,
  editionId,
  rosterById,
  registrationById,
  teamSeasonById,
  riderById,
}: {
  rows: SecondaryResultRow[];
  editionId: string;
  rosterById: Map<string, RaceRosterRow>;
  registrationById: Map<string, RaceRegistrationRow>;
  teamSeasonById: Map<string, TeamSeasonRow>;
  riderById: Map<string, OfficialResultRiderIdentity>;
}): OfficialSecondaryClassification[] {
  const classifications: OfficialSecondaryClassification[] = [];

  for (const type of ["mountain", "sprint", "youth", "team"] as const) {
    const classificationRows = rows
      .filter((row) => row.classification_type === type)
      .sort((first, second) => first.rank - second.rank);
    if (classificationRows.length === 0) continue;

    if (type === "team") {
      classifications.push({
        type,
        riders: [],
        teams: classificationRows.flatMap((row) => {
          const team = row.team_season_id
            ? teamSeasonById.get(row.team_season_id)
            : null;
          const historicalTeamName = row.historical_team_name?.trim() || null;
          if (row.total_time_ms === null || (!team && !historicalTeamName)) {
            return [];
          }

          return [
            {
              teamId:
                team?.team_id ??
                `history-${row.race_edition_id}-team-${row.rank}`,
              teamProfileId: team?.team_id ?? null,
              teamName: team?.display_name ?? historicalTeamName!,
              rank: row.rank,
              totalTimeMs: row.total_time_ms,
            },
          ];
        }),
      });
      continue;
    }

    const winnerTime = classificationRows[0]?.total_time_ms ?? 0;
    classifications.push({
      type,
      teams: [],
      riders: classificationRows.flatMap((row) => {
        if (!row.race_roster_id) return [];
        const identity = resolveResultIdentity({
          rosterId: row.race_roster_id,
          editionId,
          rosterById,
          registrationById,
          teamSeasonById,
          riderById,
        });
        if (!identity) return [];
        return [
          {
            ...identity,
            rank: row.rank,
            status: "finished" as const,
            elapsedTimeMs: row.total_time_ms,
            gapToWinnerMs:
              row.total_time_ms === null
                ? null
                : Math.max(0, row.total_time_ms - winnerTime),
            mountainPoints: type === "mountain" ? (row.points ?? 0) : 0,
            sprintPoints: type === "sprint" ? (row.points ?? 0) : 0,
            abandonmentReason: null,
          },
        ];
      }),
    });
  }

  return classifications;
}

function toPersistedGeneralInput(
  result: OfficialRiderResult,
): PersistedStageResultForGeneral {
  return {
    riderId: result.riderId,
    riderName: result.riderName,
    teamId: result.teamId,
    teamProfileId: result.teamProfileId,
    teamName: result.teamName,
    rank: result.rank,
    status: result.status,
    elapsedTimeMs: result.elapsedTimeMs,
    timeBonusSeconds: result.timeBonusSeconds,
    timePenaltySeconds: result.timePenaltySeconds,
    abandonmentReason: result.abandonmentReason,
  };
}

function countPrimeWins(
  simulations: StageSimulationResult[],
  riderId: string,
  primeType: "mountain" | "intermediate_sprint",
) {
  return simulations.reduce(
    (total, simulation) =>
      total +
      simulation.primes.filter(
        (prime) =>
          prime.prime.type === primeType &&
          prime.classification[0]?.riderId === riderId,
      ).length,
    0,
  );
}

function describeCashRewardBreakdown(
  breakdown: ReturnType<typeof calculateRaceRewardBreakdown>,
) {
  const labels = {
    general: "classement général",
    mountain_classification: "classement montagne",
    sprint_classification: "classement par points",
    youth_classification: "classement des jeunes",
    team_classification: "classement par équipes",
    mountain_prime: "prime GPM",
    intermediate_sprint: "sprint intermédiaire",
  } as const;

  const details = breakdown.components
    .filter((component) => component.cashPrize > 0)
    .map((component) => {
      const count = component.count > 1 ? `${component.count} × ` : "";
      return `${count}${labels[component.type]} : ${component.cashPrize.toLocaleString("fr-FR")} €`;
    });

  return details.length > 0 ? `détail ${details.join(" + ")}` : null;
}

function getRewardScope(edition: RaceCalendarEdition): RaceRewardScope {
  if (edition.raceFormat === "one_day") return "one_day";
  return edition.categoryCode === "elite" && edition.stages.length >= 7
    ? "grand_tour"
    : "tour";
}

function requireRoster(
  rosterByRiderId: Map<string, RosterContext>,
  riderId: string,
) {
  const roster = rosterByRiderId.get(riderId);
  if (!roster) {
    throw new Error(
      `Le coureur ${riderId} est absent de la startlist officielle.`,
    );
  }
  return roster;
}

function compareOfficialResults(
  first: OfficialRiderResult,
  second: OfficialRiderResult,
) {
  if (first.rank === null && second.rank !== null) return 1;
  if (first.rank !== null && second.rank === null) return -1;
  return (
    (first.rank ?? Number.MAX_SAFE_INTEGER) -
      (second.rank ?? Number.MAX_SAFE_INTEGER) ||
    first.riderName.localeCompare(second.riderName, "fr")
  );
}

function assertQuery(error: { message: string } | null, context: string) {
  if (error)
    throw new Error(`Impossible de charger ${context} : ${error.message}`);
}
