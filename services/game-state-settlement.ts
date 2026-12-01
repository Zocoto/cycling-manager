import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { settleDueYouthAutomaticTrainingSessions } from "@/services/youth-development";
import { settleDueFreeAgentDetectionTeams } from "@/services/free-agent-detection";
import { isCycloStickersPublicationWindow } from "@/lib/game/cyclo-stickers-publication-window";

export const GAME_MAINTENANCE_TASKS = [
  "training",
  "health",
  "staff-academy",
  "infrastructure",
  "equipment",
  "elite-wildcards",
  "development",
] as const;

export type GameMaintenanceTask = (typeof GAME_MAINTENANCE_TASKS)[number];

type MaintenanceRunRow = {
  task_key: string;
  status: "idle" | "running" | "succeeded" | "failed";
  last_started_at: string | null;
  last_succeeded_at: string | null;
  last_failed_at: string | null;
  last_duration_ms: number | null;
  last_error: string | null;
};

export type GameMaintenanceHealth = {
  checkedAt: string;
  healthy: boolean;
  sitePerformance: {
    healthy: boolean;
    status: string;
    sampleCount: number;
    windowMinutes: number;
    breaches: unknown[];
    error: string | null;
  };
  nationalChampionships: {healthy:boolean;timeTrialOverdue:number;roadOverdue:number;error:string|null};
  seasonRollover: {
    healthy: boolean;
    activeSeasonCount: number;
    overdueSeasonCount: number;
    missingSettlementCount: number;
    scheduledJobCount: number;
    provisionalDivisionCount: number;
    error: string | null;
  };
  tasks: Array<{
    task: GameMaintenanceTask;
    status: MaintenanceRunRow["status"] | "missing";
    lastStartedAt: string | null;
    lastSucceededAt: string | null;
    lastFailedAt: string | null;
    durationMs: number | null;
    stale: boolean;
    error: string | null;
  }>;
};

const MAINTENANCE_STALE_AFTER_MS = 45 * 60 * 1_000;

export function isGameMaintenanceTask(value: string): value is GameMaintenanceTask {
  return (GAME_MAINTENANCE_TASKS as readonly string[]).includes(value);
}

export async function runGameMaintenanceTask(
  task: GameMaintenanceTask,
): Promise<unknown> {
  const admin = createSupabaseAdminClient();
  const startedAt = new Date();
  const startedIso = startedAt.toISOString();
  const started = await admin.from("game_maintenance_runs").upsert(
    {
      task_key: task,
      status: "running",
      last_started_at: startedIso,
      last_error: null,
      updated_at: startedIso,
    },
    { onConflict: "task_key" },
  );
  assertSettlement(started.error, `le suivi de maintenance « ${task} »`);

  const result = await admin.rpc("run_game_maintenance_task", {
    p_task_key: task,
  });

  if (result.error) {
    const finishedAt = new Date();
    const durationMs = finishedAt.getTime() - startedAt.getTime();
    await admin
      .from("game_maintenance_runs")
      .update({
        status: "failed",
        last_failed_at: finishedAt.toISOString(),
        last_duration_ms: durationMs,
        last_error: result.error.message.slice(0, 2_000),
        updated_at: finishedAt.toISOString(),
      })
      .eq("task_key", task);
    assertSettlement(result.error, `la maintenance « ${task} »`);
  }

  let resolvedResult: unknown = result.data;
  try {
    if (task === "training") {
      const youthTraining = await settleDueYouthAutomaticTrainingSessions();
      resolvedResult = {
        ...(isRecord(result.data) ? result.data : {}),
        youth_training: youthTraining,
      };
    } else if (task === "staff-academy") {
      // Reuse the existing 15-minute staff cadence: daily income must not
      // depend on a page visit or on the single nightly fallback (200/call).
      const financialIncome = await admin.rpc("settle_due_financial_director_income")
        .abortSignal(AbortSignal.timeout(6000));
      assertSettlement(financialIncome.error, "les recettes du Directeur financier");
      resolvedResult = {
        ...(isRecord(result.data) ? result.data : {}),
        financial_director_income: financialIncome.data,
      };
      if (isCycloStickersPublicationWindow(new Date())) {
        // Retry on the existing 15-minute cadence. Album errors cannot undo
        // staff work or income, and no player request performs publication.
        try {
          const { publishDueCycloStickersAlbum } = await import("@/services/cyclo-stickers-publication");
          const publication = await publishDueCycloStickersAlbum(admin);
          resolvedResult = { ...(isRecord(resolvedResult) ? resolvedResult : {}), cyclo_stickers_publication: publication };
        } catch (error) {
          console.error("cyclo_stickers_publication_failed", error instanceof Error ? error.message : "S4 publication unavailable");
        }
      }
    } else if (task === "health") {
      const rosterRotation = await admin.rpc(
        "settle_due_roster_rotation_recovery",
      );
      assertSettlement(
        rosterRotation.error,
        "la récupération du Pôle de gestion sportive",
      );
      // Reuse the health cadence; SQL takes one cash snapshot per day after 8h
      // and returns immediately before that time or after today's assessment.
      const financialMorale = await admin.rpc("settle_due_team_financial_morale");
      assertSettlement(financialMorale.error, "le moral lié à la trésorerie");
      resolvedResult = {
        ...(isRecord(result.data) ? result.data : {}),
        roster_rotation: rosterRotation.data,
        financial_morale: financialMorale.data,
      };
    } else if (task === "infrastructure") {
      // The infrastructure cadence runs every fifteen minutes. It provides a
      // dependable close-to-real-time clock for 24-hour federation votes and
      // annual race maintenance, independently from page visits.
      const [raceVotes, raceMaintenance] = await Promise.all([
        admin.rpc("settle_due_national_federation_race_votes"),
        admin.rpc("settle_due_national_federation_race_maintenance"),
      ]);
      assertSettlement(raceVotes.error, "les votes de courses fédérales");
      assertSettlement(raceMaintenance.error, "la maintenance des courses fédérales");
      resolvedResult = {
        ...(isRecord(result.data) ? result.data : {}),
        federation_race_votes: raceVotes.data,
        federation_race_maintenance: raceMaintenance.data,
      };
    } else if (task === "elite-wildcards") {
      // Ce traitement reste hors des parcours interactifs : il profite du
      // passage de maintenance déjà planifié après les clôtures d'inscription.
      const detectionTeams = await settleDueFreeAgentDetectionTeams(admin, new Date());
      if (detectionTeams.failedEditionIds.length > 0) {
        throw new Error(`Detection settlement failed for ${detectionTeams.failedEditionIds.length} edition(s)`);
      }
      resolvedResult = {
        ...(isRecord(result.data) ? result.data : {}),
        detection_teams: detectionTeams,
      };
    }
  } catch (error) {
    const finishedAt = new Date();
    const durationMs = finishedAt.getTime() - startedAt.getTime();
    const message = error instanceof Error ? error.message : String(error);
    await admin
      .from("game_maintenance_runs")
      .update({
        status: "failed",
        last_failed_at: finishedAt.toISOString(),
        last_duration_ms: durationMs,
        last_error: message.slice(0, 2_000),
        updated_at: finishedAt.toISOString(),
      })
      .eq("task_key", task);
    throw error;
  }

  const finishedAt = new Date();
  const durationMs = finishedAt.getTime() - startedAt.getTime();

  const completed = await admin
    .from("game_maintenance_runs")
    .update({
      status: "succeeded",
      last_succeeded_at: finishedAt.toISOString(),
      last_duration_ms: durationMs,
      last_error: null,
      updated_at: finishedAt.toISOString(),
    })
    .eq("task_key", task);
  assertSettlement(completed.error, `le suivi de maintenance « ${task} »`);

  return resolvedResult;
}

export async function getGameMaintenanceHealth(
  now = new Date(),
): Promise<GameMaintenanceHealth> {
  const admin = createSupabaseAdminClient();
  const result = await admin
    .from("game_maintenance_runs")
    .select(
      "task_key, status, last_started_at, last_succeeded_at, last_failed_at, last_duration_ms, last_error",
    )
    .in("task_key", [...GAME_MAINTENANCE_TASKS])
    .returns<MaintenanceRunRow[]>();
  assertSettlement(result.error, "l’état des maintenances");

  const rowsByTask = new Map(
    (result.data ?? []).map((row) => [row.task_key, row]),
  );
  // A maintenance HTTP 200 is not proof that J1 actually opened. Inspect the
  // authoritative season/settlement state and the independent database clock.
  const rollover = await admin.rpc("get_season_rollover_health");
  const rolloverData = isRecord(rollover.data) ? rollover.data : {};
  const seasonRollover: GameMaintenanceHealth["seasonRollover"] = {
    healthy: !rollover.error && rolloverData.healthy === true,
    activeSeasonCount: Number(rolloverData.activeSeasonCount ?? 0),
    overdueSeasonCount: Number(rolloverData.overdueSeasonCount ?? 0),
    missingSettlementCount: Number(rolloverData.missingSettlementCount ?? 0),
    scheduledJobCount: Number(rolloverData.scheduledJobCount ?? 0),
    provisionalDivisionCount: Number(rolloverData.provisionalDivisionCount ?? 0),
    error: rollover.error?.message ?? null,
  };
  const cnHealth = await admin.rpc("get_national_championship_settlement_health", {p_now:now.toISOString()});
  const cnData = isRecord(cnHealth.data) ? cnHealth.data : {};
  const nationalChampionships: GameMaintenanceHealth["nationalChampionships"] = {
    healthy:!cnHealth.error && cnData.healthy === true,
    timeTrialOverdue:Number(cnData.timeTrialOverdue ?? 0),
    roadOverdue:Number(cnData.roadOverdue ?? 0),
    error:cnHealth.error?.message ?? null,
  };
  // A successful HTTP response can still contain timed-out assistant sections.
  // Check recent real-user samples independently of job freshness.
  const performance = await admin.rpc("get_recent_site_performance_health");
  const performanceData = isRecord(performance.data) ? performance.data : {};
  const sitePerformance: GameMaintenanceHealth["sitePerformance"] = {
    healthy: !performance.error && performanceData.healthy === true,
    status: typeof performanceData.status === "string" ? performanceData.status : "unavailable",
    sampleCount: Number(performanceData.sampleCount ?? 0),
    windowMinutes: Number(performanceData.windowMinutes ?? 15),
    breaches: Array.isArray(performanceData.breaches) ? performanceData.breaches : [],
    error: performance.error?.message ?? null,
  };
  const tasks: GameMaintenanceHealth["tasks"] = GAME_MAINTENANCE_TASKS.map((task) => {
    const row = rowsByTask.get(task);
    const lastSucceededAt = row?.last_succeeded_at ?? null;
    const stale =
      !lastSucceededAt ||
      now.getTime() - new Date(lastSucceededAt).getTime() >
        MAINTENANCE_STALE_AFTER_MS;

    return {
      task,
      status: row?.status ?? "missing",
      lastStartedAt: row?.last_started_at ?? null,
      lastSucceededAt,
      lastFailedAt: row?.last_failed_at ?? null,
      durationMs: row?.last_duration_ms ?? null,
      stale,
      error: row?.last_error ?? null,
    };
  });

  return {
    checkedAt: now.toISOString(),
    healthy: sitePerformance.healthy && nationalChampionships.healthy && seasonRollover.healthy && tasks.every(
      (task) => task.status === "succeeded" && !task.stale,
    ),
    tasks,
    seasonRollover,
    nationalChampionships,
    sitePerformance,
  };
}

function assertSettlement(
  error: { message: string } | null,
  resource: string,
): asserts error is null {
  if (error) {
    throw new Error(`Impossible d’actualiser ${resource} : ${error.message}`);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
