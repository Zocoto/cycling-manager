import "server-only";

import type { EquipmentSlot } from "@/lib/game/equipment";
import {
  isRaceEquipmentStageEditable,
  type RaceEquipmentReservations,
} from "@/lib/game/race-equipment-planning";
import type { RaceCalendarEdition } from "@/lib/game/race-calendar";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  getCurrentTeamEquipmentOverview,
  type TeamEquipmentCatalogItem,
  type TeamEquipmentOverview,
} from "@/services/team-equipment";

type SupabaseServerClient = Awaited<
  ReturnType<typeof createSupabaseServerClient>
>;

type PlannedAssignmentRow = {
  stage_id: string;
  rider_id: string;
  slot_type: EquipmentSlot;
  equipment_item_id: string | null;
};

type EquipmentReservationRow = {
  stage_id: string;
  equipment_item_id: string;
  reserved_quantity: number;
};

const RESERVATION_BATCH_SIZE = 128;

export type RaceEquipmentPlannerItem = Pick<
  TeamEquipmentCatalogItem,
  | "id"
  | "name"
  | "slot"
  | "supplierName"
  | "effectSummary"
  | "ownedQuantity"
> & {
  isUnlimited: boolean;
};

export type RaceEquipmentPlanningData = {
  teamSeasonId: string;
  canSwapWheelSlots: boolean;
  stages: Array<{
    id: string;
    stageNumber: number;
    name: string;
    profileType: RaceCalendarEdition["stages"][number]["profileType"];
    profileVariant?: RaceCalendarEdition["stages"][number]["profileVariant"];
    departureAt: string | null;
    isEditable: boolean;
    reservations: RaceEquipmentReservations;
  }>;
  catalog: RaceEquipmentPlannerItem[];
  permanentAssignments: Array<{
    riderId: string;
    slot: EquipmentSlot;
    equipmentItemId: string;
  }>;
  plannedAssignments: Array<{
    stageId: string;
    riderId: string;
    slot: EquipmentSlot;
    equipmentItemId: string | null;
  }>;
};

export async function getRaceEquipmentPlanningData({
  authUserId,
  edition,
  riderIds,
  authenticatedClient,
  now = new Date(),
}: {
  authUserId: string;
  edition: RaceCalendarEdition;
  riderIds: readonly string[];
  authenticatedClient: SupabaseServerClient;
  now?: Date;
}): Promise<RaceEquipmentPlanningData | null> {
  const planningByEditionId = await getRaceEquipmentPlanningDataBatch({
    authUserId,
    entries: [{ edition, riderIds }],
    authenticatedClient,
    now,
  });

  return planningByEditionId.get(edition.id) ?? null;
}

export async function getRaceEquipmentPlanningDataBatch({
  authUserId,
  entries,
  authenticatedClient,
  now = new Date(),
}: {
  authUserId: string;
  entries: readonly {
    edition: RaceCalendarEdition;
    riderIds: readonly string[];
  }[];
  authenticatedClient: SupabaseServerClient;
  now?: Date;
}): Promise<Map<string, RaceEquipmentPlanningData | null>> {
  if (entries.length === 0) return new Map();

  const equipment = await getCurrentTeamEquipmentOverview(
    authUserId,
    authenticatedClient,
  );
  if (!equipment) {
    return new Map(entries.map(({ edition }) => [edition.id, null]));
  }

  const stageIds = [...new Set(entries.flatMap(({ edition }) =>
    edition.stages.map((stage) => stage.id),
  ))];
  const editionIds = entries.map(({ edition }) => edition.id);
  const admin = createSupabaseAdminClient();
  const reservationRequests = [];
  for (let offset = 0; offset < stageIds.length; offset += RESERVATION_BATCH_SIZE) {
    reservationRequests.push(authenticatedClient.rpc("get_current_team_race_equipment_reservations", {
      p_stage_ids: stageIds.slice(offset, offset + RESERVATION_BATCH_SIZE),
    }));
  }
  const [plannedResult, reservationResults] = await Promise.all([
    stageIds.length > 0
      ? admin
          .from("race_stage_equipment_assignments")
          .select("stage_id, rider_id, slot_type, equipment_item_id")
          .eq("team_season_id", equipment.teamSeasonId)
          .in("race_edition_id", editionIds)
          .in("stage_id", stageIds)
          .returns<PlannedAssignmentRow[]>()
      : { data: [] as PlannedAssignmentRow[], error: null },
    Promise.all(reservationRequests),
  ]);

  const loadError = plannedResult.error ?? reservationResults.find((result) => result.error)?.error;
  if (loadError) {
    throw new Error(
      `Impossible de charger les montages de course : ${loadError.message}`,
    );
  }
  const reservationsByStageId = new Map<string, Record<string, number>>();
  for (const reservationResult of reservationResults) {
    for (const row of (reservationResult.data ?? []) as EquipmentReservationRow[]) {
      const reservations = reservationsByStageId.get(row.stage_id) ?? {};
      reservations[row.equipment_item_id] = row.reserved_quantity;
      reservationsByStageId.set(row.stage_id, reservations);
    }
  }

  return new Map(
    entries.map(({ edition, riderIds }) => [
      edition.id,
      buildRaceEquipmentPlanningData({
        edition,
        riderIds,
        equipment,
        plannedRows: plannedResult.data ?? [],
        reservationsByStageId,
        now,
      }),
    ]),
  );
}

function buildRaceEquipmentPlanningData({
  edition,
  riderIds,
  equipment,
  plannedRows,
  reservationsByStageId,
  now,
}: {
  edition: RaceCalendarEdition;
  riderIds: readonly string[];
  equipment: TeamEquipmentOverview;
  plannedRows: PlannedAssignmentRow[];
  reservationsByStageId: ReadonlyMap<string, RaceEquipmentReservations>;
  now: Date;
}): RaceEquipmentPlanningData {
  const normalizedRiderIds = new Set(riderIds);
  const stageIds = new Set(edition.stages.map((stage) => stage.id));
  const plannedAssignments = plannedRows
    .filter((assignment) => stageIds.has(assignment.stage_id))
    .filter((assignment) => normalizedRiderIds.has(assignment.rider_id))
    .map((assignment) => ({
      stageId: assignment.stage_id,
      riderId: assignment.rider_id,
      slot: assignment.slot_type,
      equipmentItemId: assignment.equipment_item_id,
    }));
  const referencedItemIds = new Set([
    ...equipment.assignments
      .filter((assignment) => normalizedRiderIds.has(assignment.riderId))
      .map((assignment) => assignment.equipmentItemId),
    ...plannedAssignments.flatMap((assignment) =>
      assignment.equipmentItemId ? [assignment.equipmentItemId] : [],
    ),
  ]);

  return {
    teamSeasonId: equipment.teamSeasonId,
    canSwapWheelSlots: equipment.canSwapWheelSlots,
    stages: [...edition.stages]
      .sort((left, right) => left.stageNumber - right.stageNumber)
      .map((stage) => ({
        id: stage.id,
        stageNumber: stage.stageNumber,
        name: stage.name,
        profileType: stage.profileType,
        profileVariant: stage.profileVariant ?? null,
        departureAt: stage.departureAt,
        reservations: reservationsByStageId.get(stage.id) ?? {},
        isEditable:
          stage.status !== "completed" &&
          stage.status !== "cancelled" &&
          isRaceEquipmentStageEditable({
            departureAt: stage.departureAt,
            now,
          }),
      })),
    catalog: equipment.catalog
      .filter(
        (item) =>
          item.isUnlimited ||
          item.ownedQuantity > 0 ||
          referencedItemIds.has(item.id),
      )
      .map((item) => ({
        id: item.id,
        name: item.name,
        slot: item.slot,
        supplierName: item.supplierName,
        effectSummary: item.effectSummary,
        ownedQuantity: item.ownedQuantity,
        isUnlimited: item.isUnlimited,
      })),
    permanentAssignments: equipment.assignments.filter((assignment) =>
      normalizedRiderIds.has(assignment.riderId),
    ),
    plannedAssignments,
  };
}
