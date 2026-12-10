import "server-only";

import {
  hasMinimumRaceEditionField,
  isRaceEditionSettlementCandidate,
} from "@/lib/game/race-results";
import { getStageLiveState } from "@/lib/game/race-live";
import { normalizeNationsCupEditionScope } from "@/lib/game/nations-cup-schedule";
import {
  RACE_SETTLEMENT_EDITION_BATCH_SIZE,
  selectRaceJobPack,
  type RaceJobPack,
} from "@/lib/game/race-job-packs";
import {
  isSecondaryProfessionalNationsCupHeatSlug,
  PROFESSIONAL_NATIONS_CUP_HEAT_BATCH_SIZE,
} from "@/lib/game/nations-cup-heats";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  getActiveSeasonRaceCalendar,
  getDueRaceJobEditionIds,
} from "@/services/race-calendar";
import {
  loadIncompleteCompletedEditionIds,
  settleFinishedRaceResults,
} from "@/services/race-results";
import { settleNationsCupFederationPrizes } from "@/services/federation-race-club-rewards";

export async function settleDueStandardRaceResults({
  now = new Date(),
  raceSlug,
  packIndex = 0,
  packCount = 1,
  maxEditions = RACE_SETTLEMENT_EDITION_BATCH_SIZE,
  raceEditionIds,
}: {
  now?: Date;
  raceSlug?: string;
  packIndex?: RaceJobPack["packIndex"];
  packCount?: RaceJobPack["packCount"];
  maxEditions?: number;
  raceEditionIds?: string[];
} = {}) {
  const admin = createSupabaseAdminClient();
  const scopedEditionIds = normalizeNationsCupEditionScope(raceEditionIds);
  if (raceSlug && scopedEditionIds !== undefined) throw new Error("A Nations Cup scope cannot be combined with a race slug");
  const dueEditionIds = scopedEditionIds ?? (raceSlug
    ? undefined
    : await getDueRaceJobEditionIds(admin, now, "settlement"));
  const loadedCalendar = await getActiveSeasonRaceCalendar(admin, now, {
    includeEngagedCounts: true,
    includeEngagedRiders: false,
    includeIneligibleRegionalRaces: true,
    includeNationsCupHeats: true,
    raceSlug,
    raceEditionIds: dueEditionIds,
  });
  const discoveryCalendar = loadedCalendar && scopedEditionIds !== undefined
    ? { ...loadedCalendar, editions: loadedCalendar.editions.filter(edition => edition.competitionType === "nations_cup" && scopedEditionIds.includes(edition.id)) }
    : loadedCalendar;

  if (!discoveryCalendar) {
    return {
      calendar: null,
      targetedEditions: 0,
      eligibleEditions: 0,
      deferredEditions: 0,
      cancelledUnviableEditions: 0,
      skippedUnviableEditions: 0,
      pack: raceSlug ? 1 : packIndex + 1,
      packCount: raceSlug ? 1 : packCount,
      processedStages: 0,
      completedEditions: 0,
      failedEditions: 0,
    };
  }

  const repairableCompletedEditionIds =
    await loadIncompleteCompletedEditionIds({
      admin,
      calendar: discoveryCalendar,
    });
  const temporalCandidateEditions = discoveryCalendar.editions
    .filter(
      (edition) =>
        edition.competitionType !== "national_road" &&
        edition.competitionType !== "national_time_trial" &&
        isRaceEditionSettlementCandidate(
          edition,
          repairableCompletedEditionIds,
          now,
        ),
    );
  const unviableCandidateEditions = temporalCandidateEditions.filter(
    (edition) =>
      !repairableCompletedEditionIds.has(edition.id) &&
      !hasMinimumRaceEditionField(edition),
  );
  const cancelledUnviableEditions = await cancelUnviableRaceEditions({
    admin,
    editions: unviableCandidateEditions,
  });
  const knownNcEdition = discoveryCalendar.editions.find(edition => edition.competitionType === "nations_cup");
  // A cancelled last heat has no subsequent completion callback. Check only
  // after its writes have committed; the season-level RPC is idempotent.
  if (knownNcEdition) await settleNationsCupFederationPrizes(admin, knownNcEdition, discoveryCalendar.gameYear);
  const candidateEditions = temporalCandidateEditions.filter(
    (edition) =>
      repairableCompletedEditionIds.has(edition.id) ||
      hasMinimumRaceEditionField(edition),
  );
  const candidateEditionIds = candidateEditions.map((edition) => edition.id);
  const previousClaimAtByEditionId = new Map<string, number>();
  if (candidateEditionIds.length > 0) {
    const { data: previousClaimRows, error: previousClaimError } = await admin
      .from("race_edition_settlement_claims")
      .select("race_edition_id, claimed_at")
      .in("race_edition_id", candidateEditionIds)
      .returns<Array<{ race_edition_id: string; claimed_at: string }>>();
    if (previousClaimError) {
      throw new Error(
        `Impossible de prioriser la file des courses : ${previousClaimError.message}`,
      );
    }
    for (const row of previousClaimRows ?? []) {
      const claimedAt = Date.parse(row.claimed_at);
      if (Number.isFinite(claimedAt)) {
        previousClaimAtByEditionId.set(row.race_edition_id, claimedAt);
      }
    }
  }
  candidateEditions.sort((left, right) => {
    const leftClaimedAt = previousClaimAtByEditionId.get(left.id);
    const rightClaimedAt = previousClaimAtByEditionId.get(right.id);
    if (leftClaimedAt === undefined && rightClaimedAt !== undefined) return -1;
    if (leftClaimedAt !== undefined && rightClaimedAt === undefined) return 1;
    if (
      leftClaimedAt !== undefined &&
      rightClaimedAt !== undefined &&
      leftClaimedAt !== rightClaimedAt
    ) {
      return leftClaimedAt - rightClaimedAt;
    }
    const leftDeparture = getEditionQueueTimestamp(left, now);
    const rightDeparture = getEditionQueueTimestamp(right, now);
    return leftDeparture - rightDeparture || left.id.localeCompare(right.id);
  });
  const jobPack = raceSlug
    ? {
        packIndex: 0,
        packCount: 1,
        items: candidateEditions,
        eligibleItems: candidateEditions.length,
        deferredItems: 0,
      }
    : selectRaceJobPack({
        items: candidateEditions,
        getId: (edition) => edition.id,
        packIndex,
        packCount,
        limit: candidateEditions.some((edition) =>
          isSecondaryProfessionalNationsCupHeatSlug(edition.slug),
        )
          ? Math.max(maxEditions, PROFESSIONAL_NATIONS_CUP_HEAT_BATCH_SIZE)
          : maxEditions,
      });
  const targetEditionIds = jobPack.items.map((edition) => edition.id);
  const skippedUnviableEditions =
    unviableCandidateEditions.length - cancelledUnviableEditions;

  if (targetEditionIds.length === 0) {
    return {
      calendar: discoveryCalendar,
      targetedEditions: 0,
      eligibleEditions: jobPack.eligibleItems,
      deferredEditions: jobPack.deferredItems,
      cancelledUnviableEditions,
      skippedUnviableEditions,
      pack: raceSlug ? 1 : packIndex + 1,
      packCount: raceSlug ? 1 : packCount,
      processedStages: 0,
      completedEditions: 0,
      failedEditions: 0,
    };
  }

  // Une ouverture de page de résultats peut coïncider avec le cron ou avec
  // celle d'un autre spectateur. On réserve d'abord les éditions à traiter :
  // les autres requêtes s'arrêtent ici, avant de charger les startlists et les
  // lourds scénarios de course.
  const { data: claimedRows, error: claimError } = await admin.rpc(
    "claim_race_editions_for_settlement",
    { p_race_edition_ids: targetEditionIds },
  );
  if (claimError) {
    throw new Error(
      `Impossible de réserver les courses à homologuer : ${claimError.message}`,
    );
  }
  const claimedEditionIds = (
    (claimedRows as Array<{ race_edition_id: string }> | null) ?? []
  ).map((row) => row.race_edition_id);

  if (claimedEditionIds.length === 0) {
    return {
      calendar: discoveryCalendar,
      targetedEditions: 0,
      eligibleEditions: jobPack.eligibleItems,
      deferredEditions: jobPack.deferredItems,
      cancelledUnviableEditions,
      skippedUnviableEditions,
      pack: raceSlug ? 1 : packIndex + 1,
      packCount: raceSlug ? 1 : packCount,
      processedStages: 0,
      completedEditions: 0,
      failedEditions: 0,
    };
  }

  const settlementCalendar = await getActiveSeasonRaceCalendar(admin, now, {
    includeIneligibleRegionalRaces: true,
    includeNationsCupHeats: true,
    includeSimulationEnhancements: false,
    includeCurrentRaceForm: true,
    raceEditionIds: claimedEditionIds,
  });
  if (!settlementCalendar) {
    throw new Error("La saison active a disparu pendant le règlement.");
  }

  const settlement = await settleFinishedRaceResults(
    scopedEditionIds === undefined ? settlementCalendar : {
      ...settlementCalendar,
      editions: settlementCalendar.editions.filter(edition => edition.competitionType === "nations_cup" && scopedEditionIds.includes(edition.id)),
    },
    now,
    undefined,
    repairableCompletedEditionIds,
  );
  // The last completion can race with another pack cancelling its final heat.
  // A second post-commit check makes whichever path finishes last settle it.
  if (knownNcEdition) await settleNationsCupFederationPrizes(admin, knownNcEdition, discoveryCalendar.gameYear);
  return {
    calendar: discoveryCalendar,
    targetedEditions: claimedEditionIds.length,
    eligibleEditions: jobPack.eligibleItems,
    deferredEditions: jobPack.deferredItems,
    cancelledUnviableEditions,
    skippedUnviableEditions,
    pack: raceSlug ? 1 : packIndex + 1,
    packCount: raceSlug ? 1 : packCount,
    ...settlement,
  };
}

export async function cancelUnviableRaceEditions({
  admin,
  editions,
}: {
  admin: ReturnType<typeof createSupabaseAdminClient>;
  editions: NonNullable<
    Awaited<ReturnType<typeof getActiveSeasonRaceCalendar>>
  >["editions"];
}) {
  if (editions.length === 0) return 0;

  const editionIds = editions.map((edition) => edition.id);
  const unfinishedStageIds = editions.flatMap((edition) =>
    edition.stages
      .filter(
        (stage) =>
          stage.status !== "completed" && stage.status !== "cancelled",
      )
      .map((stage) => stage.id),
  );

  if (unfinishedStageIds.length > 0) {
    const stageUpdate = await admin
      .from("stages")
      .update({ status: "cancelled" })
      .in("id", unfinishedStageIds)
      .in("status", ["planned", "in_progress"]);
    if (stageUpdate.error) {
      throw new Error(
        `Impossible d’annuler les étapes sans partants : ${stageUpdate.error.message}`,
      );
    }
  }

  const editionUpdate = await admin
    .from("race_editions")
    .update({ status: "cancelled" })
    .in("id", editionIds)
    .in("status", [
      "planned",
      "registration_open",
      "registration_closed",
      "in_progress",
    ])
    .select("id")
    .returns<Array<{ id: string }>>();
  if (editionUpdate.error) {
    throw new Error(
      `Impossible d’annuler les courses sans partants : ${editionUpdate.error.message}`,
    );
  }

  const cancelledEditionIds = (editionUpdate.data ?? []).map((row) => row.id);
  if (cancelledEditionIds.length > 0) {
    console.info("unviable_race_editions_cancelled", {
      editionIds: cancelledEditionIds,
    });
  }
  return cancelledEditionIds.length;
}

function getEditionQueueTimestamp(
  edition: NonNullable<
    Awaited<ReturnType<typeof getActiveSeasonRaceCalendar>>
  >["editions"][number],
  now: Date,
) {
  const unsettledFinishedStages = edition.stages.filter(
    (stage) =>
      stage.status !== "completed" &&
      getStageLiveState(stage, now).status === "finished",
  );
  const queueStages =
    unsettledFinishedStages.length > 0
      ? unsettledFinishedStages
      : edition.stages.slice(-1);

  return queueStages.reduce((earliest, stage) => {
    const timestamp = stage.departureAt ? Date.parse(stage.departureAt) : NaN;
    return Number.isFinite(timestamp) ? Math.min(earliest, timestamp) : earliest;
  }, Number.POSITIVE_INFINITY);
}
