import "server-only";

import { getFederationSelectionDay } from "@/lib/game/federation-selection-weather";
import { FIRST_FIVE_WEEK_SEASON, getSeasonNegotiationStartDay } from "@/lib/game/season-clock";
import {
  RIDER_INJURY_DIAGNOSES,
  type RiderInjuryDiagnosisCode,
} from "@/lib/game/health-center";
import {
  buildContractRenewalReminderEvents,
  type DashboardContractReminderRider,
  type DashboardEvent,
} from "@/lib/game/dashboard-events";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  getCurrentDirectorInternationalSelections,
  type InternationalChampionshipSelection,
} from "@/services/international-championship-selections";
import { getYouthDevelopmentAlertCount } from "@/services/youth-development";
import { getPendingPreRacePressConferences } from "@/services/pre-race-press";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type InjuryRow = {
  id: string;
  rider_id: string;
  diagnosis_code: string;
  started_at: string;
  expected_recovery_at: string;
  source_stage_id: string | null;
  riders: {
    first_name: string;
    last_name: string;
  } | null;
  stages: {
    race_editions: {
      display_name: string;
      races: { slug: string } | null;
    } | null;
  } | null;
};

type TrainingSessionRow = {
  status:
    | "completed"
    | "skipped_low_form"
    | "skipped_injury"
    | "skipped_form_camp";
  processed_at: string;
  season_days: { day_number: number } | null;
};

type ScoutingMissionRow = {
  id: string;
  report_ready_at: string | null;
  countries: { name: string } | null;
};

type SeasonContractEventRow = {
  id: string;
  game_year: number;
};

type RiderContractEventRow = {
  rider_id: string;
  start_season_id: string;
  end_season_id: string;
  status: "active" | "planned";
  riders: {
    first_name: string;
    last_name: string;
  } | null;
};

export type DashboardOperationalEvents = {
  events: DashboardEvent[];
  youthDevelopmentAlertCount: number;
};

export async function getCurrentDashboardOperationalEvents({
  authUserId,
  teamId,
  seasonId,
  currentDayNumber,
  riderIds,
  gameYear: currentGameYear,
}: {
  authUserId: string;
  teamId: string;
  seasonId: string;
  currentDayNumber: number;
  riderIds: string[];
  gameYear?: number;
}): Promise<DashboardOperationalEvents> {
  const admin = createSupabaseAdminClient();
  const gameYear = currentGameYear ?? (await admin.from("seasons").select("game_year")
    .eq("id", seasonId).maybeSingle<{ game_year: number }>()).data?.game_year ?? 6;
  const renewalReminderDay = getSeasonNegotiationStartDay(gameYear);
  const isSelectionDay = gameYear >= FIRST_FIVE_WEEK_SEASON
    ? [
        { day: getFederationSelectionDay(gameYear, "continental_championship", 23), leadDays: 3 },
        { day: getFederationSelectionDay(gameYear, "nations_cup", 24), leadDays: 3 },
        { day: getFederationSelectionDay(gameYear, "world_championship", 28), leadDays: 4 },
      ].some(({ day, leadDays }) => currentDayNumber >= day - leadDays && currentDayNumber <= day)
    : [21, 22, 25, 26].includes(currentDayNumber);
  const [
    youthDevelopmentAlertCount,
    internationalSelections,
    pendingPressConferences,
  ] = await Promise.all([
    getYouthDevelopmentAlertCount(authUserId),
    isSelectionDay
      ? getCurrentDirectorInternationalSelections({
          authUserId,
          processDue: false,
        })
      : Promise.resolve([] as InternationalChampionshipSelection[]),
    createSupabaseServerClient()
      .then((supabase) => getPendingPreRacePressConferences(supabase))
      .catch((error: unknown) => {
        console.error("Impossible de charger les conférences de presse à préparer :", error);
        return [];
      }),
  ]);

  const [
    injuriesResult,
    trainingResult,
    scoutingResult,
    contractSeasonsResult,
    riderContractsResult,
  ] = await Promise.all([
    riderIds.length > 0
      ? admin
          .from("rider_injuries")
          .select(
            `
              id,
              rider_id,
              diagnosis_code,
              started_at,
              expected_recovery_at,
              source_stage_id,
              riders (first_name, last_name),
              stages (
                race_editions (
                  display_name,
                  races (slug)
                )
              )
            `
          )
          .in("rider_id", riderIds)
          .eq("status", "active")
          .gt("expected_recovery_at", new Date().toISOString())
          .order("expected_recovery_at")
          .returns<InjuryRow[]>()
      : Promise.resolve({ data: [] as InjuryRow[], error: null }),
    admin
      .from("rider_training_sessions")
      .select(
        `
          status,
          processed_at,
          season_days!inner (day_number)
        `
      )
      .eq("team_id", teamId)
      .eq("season_id", seasonId)
      .eq("is_contract_eligible", true)
      .eq("season_days.day_number", currentDayNumber)
      .order("processed_at", { ascending: false })
      .returns<TrainingSessionRow[]>(),
    admin
      .from("youth_scouting_missions")
      .select("id, report_ready_at, countries (name)")
      .eq("team_id", teamId)
      .eq("status", "completed")
      .is("report_viewed_at", null)
      .order("report_ready_at", { ascending: false })
      .returns<ScoutingMissionRow[]>(),
    currentDayNumber >= renewalReminderDay
      ? admin
          .from("seasons")
          .select("id, game_year")
          .returns<SeasonContractEventRow[]>()
      : Promise.resolve({
          data: [] as SeasonContractEventRow[],
          error: null,
        }),
    currentDayNumber >= renewalReminderDay && riderIds.length > 0
      ? admin
          .from("rider_contracts")
          .select(
            "rider_id, start_season_id, end_season_id, status, riders (first_name, last_name)"
          )
          .in("rider_id", riderIds)
          .in("status", ["active", "planned"])
          .returns<RiderContractEventRow[]>()
      : Promise.resolve({
          data: [] as RiderContractEventRow[],
          error: null,
        }),
  ]);

  assertQuery(injuriesResult.error, "les blessures du bureau");
  assertQuery(trainingResult.error, "la séance d’entraînement du jour");
  assertQuery(scoutingResult.error, "les rapports de scouting");
  assertQuery(contractSeasonsResult.error, "les saisons des contrats");
  assertQuery(riderContractsResult.error, "les contrats de l’effectif");



  const contractReminderRiders = buildContractReminderRiders({
    riderIds,
    currentSeasonId: seasonId,
    seasons: contractSeasonsResult.data ?? [],
    contracts: riderContractsResult.data ?? [],
  });

  return {
    events: [
      ...pendingPressConferences.map((conference) => ({
        id: `pre-race-press:${conference.raceEditionId}`,
        category: "race" as const,
        priority: "action" as const,
        title: `Conférence de presse · ${conference.raceName}`,
        description:
          "Votre startlist est validée. Annoncez votre leader et vos objectifs avant le départ pour engager la réputation de l’équipe.",
        href: `/jeu/courses/${conference.raceSlug}#conference-presse`,
        actionLabel: "Prendre la parole",
        badgeLabel: "Événement RP",
        dayNumber: conference.startDayNumber,
        happenedAt: null,
      })),
      ...buildInternationalSelectionEvents(internationalSelections),
      ...buildInjuryEvents(injuriesResult.data ?? [], currentDayNumber),
      ...buildTrainingEvents(trainingResult.data ?? [], currentDayNumber, seasonId),
      ...(scoutingResult.data ?? []).map((mission) => ({
        id: `scouting:${mission.id}`,
        category: "scouting" as const,
        priority: "action" as const,
        title: "Rapport de scouting disponible",
        description: `La mission${
          mission.countries?.name ? ` en ${mission.countries.name}` : ""
        } est terminée. Les jeunes détectés attendent votre analyse.`,
        href: "/jeu/centre-de-formation",
        actionLabel: "Ouvrir le rapport",
        dayNumber: currentDayNumber,
        happenedAt: mission.report_ready_at,
      })),
      ...buildContractRenewalReminderEvents({
        currentDayNumber,
        riders: contractReminderRiders,
        gameYear,
      }),
    ],
    youthDevelopmentAlertCount,
  };
}

function buildInternationalSelectionEvents(
  selections: InternationalChampionshipSelection[]
): DashboardEvent[] {
  return selections
    .filter((selection) => selection.canRespond)
    .map((selection) => ({
      id: `international-selection:${selection.candidateId}`,
      category: "race",
      priority: "critical",
      title: `${selection.riderName} appelé en sélection`,
      description: `${selection.championshipName} · ${selection.countryName}. Sans refus avant le départ, sa participation sera automatique. Une validation donne la priorité au championnat sur ses autres engagements.`,
      href: `/jeu/selections-internationales#selection-${selection.candidateId}`,
      actionLabel: "Décider",
      badgeLabel: "Sélection",
      dayNumber: selection.dayNumber,
      happenedAt: null,
    }));
}

function buildContractReminderRiders({
  riderIds,
  currentSeasonId,
  seasons,
  contracts,
}: {
  riderIds: string[];
  currentSeasonId: string;
  seasons: SeasonContractEventRow[];
  contracts: RiderContractEventRow[];
}): DashboardContractReminderRider[] {
  const currentSeason = seasons.find((season) => season.id === currentSeasonId);
  if (!currentSeason) return [];

  const seasonYearById = new Map(
    seasons.map((season) => [season.id, season.game_year])
  );
  const nextGameYear = currentSeason.game_year + 1;

  return [...new Set(riderIds)].flatMap((riderId) => {
    const riderContracts = contracts.filter(
      (contract) => contract.rider_id === riderId
    );
    const identity = riderContracts.find((contract) => contract.riders)?.riders;
    if (!identity) return [];

    const hasNextSeasonContract = riderContracts.some((contract) => {
      const startYear = seasonYearById.get(contract.start_season_id);
      const endYear = seasonYearById.get(contract.end_season_id);

      return (
        startYear !== undefined &&
        endYear !== undefined &&
        startYear <= nextGameYear &&
        endYear >= nextGameYear
      );
    });

    return [
      {
        riderId,
        firstName: identity.first_name,
        lastName: identity.last_name,
        hasNextSeasonContract,
      },
    ];
  });
}

function buildInjuryEvents(
  rows: InjuryRow[],
  currentDayNumber: number
): DashboardEvent[] {
  return rows.map((injury) => {
    const riderName = injury.riders
      ? `${injury.riders.first_name} ${injury.riders.last_name}`
      : "Un coureur";
    const diagnosis = isDiagnosisCode(injury.diagnosis_code)
      ? RIDER_INJURY_DIAGNOSES[injury.diagnosis_code]
      : null;
    const raceName = injury.stages?.race_editions?.display_name;
    const origin =
      injury.diagnosis_code === "fatigue_exhaustion"
        ? "à la suite d’un épuisement lié à sa forme"
        : raceName
          ? `après une chute sur ${raceName}`
          : "après une chute en course";

    return {
      id: `injury:${injury.id}`,
      category: "health",
      priority: "critical",
      title: `${riderName} est blessé`,
      description: `${diagnosis?.label ?? "Blessure"} ${origin}. Retour estimé ${formatRecoveryDate(
        injury.expected_recovery_at
      )}.`,
      href: `/jeu/coureurs/${injury.rider_id}`,
      actionLabel: "Voir le coureur",
      dayNumber: currentDayNumber,
      happenedAt: injury.started_at,
    };
  });
}

function buildTrainingEvents(
  sessions: TrainingSessionRow[],
  currentDayNumber: number,
  seasonId: string
): DashboardEvent[] {
  if (sessions.length === 0) return [];

  const completedCount = sessions.filter(
    (session) => session.status === "completed"
  ).length;
  const skippedCount = sessions.length - completedCount;
  const details = [
    `${completedCount} coureur${completedCount > 1 ? "s" : ""} entraîné${
      completedCount > 1 ? "s" : ""
    }`,
    skippedCount > 0
      ? `${skippedCount} séance${skippedCount > 1 ? "s" : ""} non réalisée${
          skippedCount > 1 ? "s" : ""
        }`
      : null,
  ].filter(Boolean);

  return [
    {
      id: `training:${seasonId}:${currentDayNumber}`,
      category: "training",
      priority: "update",
      title: `Entraînement de J${currentDayNumber} terminé`,
      description: `${details.join(" · ")}. Les rapports individuels sont disponibles.`,
      href: "/jeu/entrainement",
      actionLabel: "Voir les rapports",
      dayNumber: currentDayNumber,
      happenedAt: sessions[0]?.processed_at ?? null,
    },
  ];
}

function isDiagnosisCode(value: string): value is RiderInjuryDiagnosisCode {
  return value in RIDER_INJURY_DIAGNOSES;
}

function formatRecoveryDate(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "prochainement";

  return new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Europe/Paris",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function assertQuery(
  error: { message: string } | null,
  label: string
): asserts error is null {
  if (error) {
    throw new Error(`Impossible de charger ${label} : ${error.message}`);
  }
}
