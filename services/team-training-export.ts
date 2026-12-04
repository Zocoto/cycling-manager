import "server-only";

import type { GameExportData } from "@/lib/game/game-export";
import { RIDER_RATING_AXES } from "@/lib/game/rider-profile";
import { isTrainerSpecialty, TRAINER_SPECIALTY_LABELS, type TrainerSpecialty } from "@/lib/game/staff";
import {
  isTrainingDomain,
  TRAINING_DOMAIN_LABELS,
  type TrainingDomain,
  type TrainingSessionStatus,
} from "@/lib/game/training";
import type { AppLocale } from "@/lib/i18n/config";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { collectPaginatedRows } from "@/lib/supabase/pagination";
import { loadRiderConditionHistory } from "@/services/rider-condition-history";
import { loadTeamTrainingContext } from "@/services/team-training";
import { loadTeamTrainingHistory } from "@/services/team-training-history";

type TrainingDay = { id: string; day_number: number; calendar_date: string };
type TrainingContract = {
  rider_id: string;
  rider: { first_name: string; last_name: string };
};
type RiderCondition = {
  rider_id: string;
  season_day_id: string;
  form: number | string | null;
  fatigue: number | null;
  morale: number | string | null;
};

const englishDomains: Record<TrainingDomain, string> = {
  climber: "Climber",
  puncheur: "Puncheur",
  stage_racer: "Stage racer",
  northern_classics: "Northern classics · Cobblestones",
  rouleur: "Rouleur",
  breakaway: "Breakaway specialist",
  sprinter: "Sprinter",
};

const englishSpecialties: Record<TrainerSpecialty, string> = {
  mountain: "Mountain",
  hills: "Hills",
  flat: "Flat",
  sprint: "Sprint",
  time_trial: "Time trial & prologue",
  cobbles: "Cobblestones",
  endurance: "Stamina & recovery",
};

const sessionStatuses: Record<TrainingSessionStatus, Record<AppLocale, string>> = {
  completed: { fr: "Séance réalisée", en: "Session completed" },
  skipped_low_form: { fr: "Repos · forme basse", en: "Rest · low form" },
  skipped_injury: { fr: "Absence · blessure", en: "Absent · injury" },
  skipped_form_camp: { fr: "Absence · stage de forme", en: "Absent · fitness camp" },
  skipped_reconnaissance: { fr: "Absence · reconnaissance", en: "Absent · reconnaissance" },
};

const copy = {
  fr: {
    name: "Séances",
    title: "Historique d’entraînement",
    filename: "entrainement",
    dayPrefix: "J",
    identity: ["Coureur", "Jour", "Date"],
    session: [
      "Statut", "Programme", "Intensité (%)", "Seuil de forme", "Forme avant séance",
      "Écart de forme", "Forme après séance", "Forme relevée", "Fatigue relevée", "Moral relevé",
      "Niveau entraîneur", "Spécialité entraîneur", "Affinité nationale entraîneur",
      "Niveau kiné", "Bonus de personnalité (%)", "Séance traitée le (UTC)",
    ],
    change: "Variation",
    progress: "Progression",
    decline: "Déclin",
    id: "Identifiant coureur",
    print: ["Programme de la séance", "Forme après", "Fatigue", "Moral", "Variations de notes", "Progression", "Déclin"],
    affirmative: "Oui",
    negative: "Non",
  },
  en: {
    name: "Sessions",
    title: "Training history",
    filename: "training",
    dayPrefix: "D",
    identity: ["Rider", "Day", "Date"],
    session: [
      "Status", "Program", "Intensity (%)", "Form threshold", "Form before session",
      "Form change", "Form after session", "Recorded form", "Recorded fatigue", "Recorded morale",
      "Trainer level", "Trainer speciality", "Trainer national affinity",
      "Physiotherapist level", "Personality bonus (%)", "Session processed at (UTC)",
    ],
    change: "Change",
    progress: "Progress",
    decline: "Decline",
    id: "Rider ID",
    print: ["Session program", "Form after", "Fatigue", "Morale", "Rating changes", "Progress", "Decline"],
    affirmative: "Yes",
    negative: "No",
  },
} as const;

const statAxes = RIDER_RATING_AXES.map((axis) => ({
  ...axis,
  trainingKey: axis.key === "timeTrial" ? "time_trial" : axis.key,
}));

function exportNumber(value: number | string | null | undefined): number | null {
  if (value == null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export async function getTeamTrainingExport(
  authUserId: string,
  locale: AppLocale,
): Promise<GameExportData | null> {
  const admin = createSupabaseAdminClient();
  const context = await loadTeamTrainingContext(admin, authUserId);
  if (!context) return null;

  const { season, teamSeason } = context;
  const teamId = teamSeason.team_id;
  const currentDay = season.current_day_number ?? 1;
  const [daysResult, contractsResult] = await Promise.all([
    admin
      .from("season_days")
      .select("id, day_number, calendar_date")
      .eq("season_id", season.id)
      .gte("day_number", 1)
      .lte("day_number", currentDay)
      .order("day_number")
      .returns<TrainingDay[]>(),
    collectPaginatedRows<TrainingContract, { message: string }>({
      fetchPage: async (from, to) => admin
        .from("rider_contracts")
        .select("rider_id, rider:riders!rider_contracts_rider_id_fkey(first_name, last_name)")
        .eq("team_id", teamId)
        .eq("status", "active")
        .order("rider_id")
        .order("id")
        .range(from, to)
        .returns<TrainingContract[]>(),
    }),
  ]);
  if (daysResult.error || contractsResult.error) throw new Error("Training export scope unavailable");

  const daysById = new Map((daysResult.data ?? []).map((day) => [day.id, day]));
  const ridersById = new Map(contractsResult.data.map(({ rider_id, rider }) => [
    rider_id, `${rider.first_name} ${rider.last_name}`,
  ]));
  const sessionsResult = await loadTeamTrainingHistory(admin, season.id, [...ridersById.keys()], teamId);
  if (sessionsResult.error) throw new Error("Training export sessions unavailable");

  const sessions = sessionsResult.data.flatMap((session) => {
    const day = daysById.get(session.season_day_id);
    const rider = ridersById.get(session.rider_id);
    return day && rider ? [{ day, rider, session }] : [];
  }).sort((a, b) => a.day.day_number - b.day.day_number
    || a.rider.localeCompare(b.rider, locale)
    || a.session.rider_id.localeCompare(b.session.rider_id));

  const conditionsResult = await loadRiderConditionHistory<RiderCondition>(
    admin,
    sessions.map(({ session }) => session.rider_id),
    sessions.map(({ day }) => day.id),
  );
  if (conditionsResult.error) throw new Error("Training export conditions unavailable");
  const conditions = new Map(conditionsResult.data.map((condition) => [
    `${condition.rider_id}:${condition.season_day_id}`, condition,
  ]));

  const labels = copy[locale];
  const domainLabels = locale === "fr" ? TRAINING_DOMAIN_LABELS : englishDomains;
  const specialtyLabels = locale === "fr" ? TRAINER_SPECIALTY_LABELS : englishSpecialties;
  const statLabels = statAxes.map((axis) => locale === "fr" ? axis.shortLabel : axis.shortLabelEn);
  const progressNumber = new Intl.NumberFormat(locale, { maximumFractionDigits: 3, signDisplay: "exceptZero" });
  const summarizeProgress = (values: number[]) => values.flatMap((value, index) =>
    value ? [`${statLabels[index]} ${progressNumber.format(value)}`] : []).join(", ") || null;
  const detailedRows = [];
  const printableRows = [];

  for (const { day, rider, session } of sessions) {
    const condition = conditions.get(`${session.rider_id}:${day.id}`);
    const identity = [rider, day.day_number, day.calendar_date];
    const domain = isTrainingDomain(session.domain) ? domainLabels[session.domain] : session.domain;
    const status = sessionStatuses[session.status]?.[locale] ?? session.status;
    const { trainer_specialty: specialty } = session;
    const trainerSpecialty = specialty && isTrainerSpecialty(specialty)
      ? specialtyLabels[specialty]
      : specialty;
    const ratingChanges = statAxes.map(({ trainingKey }) => session.rating_changes[trainingKey] ?? 0);
    const progress = statAxes.map(({ trainingKey }) => (session.progress_milli[trainingKey] ?? 0) / 1000);
    const decline = statAxes.map(({ trainingKey }) => (session.decline_milli[trainingKey] ?? 0) / 1000);
    const fatigue = condition?.fatigue ?? null;
    const morale = exportNumber(condition?.morale);

    detailedRows.push([
      ...identity, status, domain, session.intensity, session.minimum_form,
      session.form_before, session.form_delta, session.form_after,
      exportNumber(condition?.form), fatigue, morale,
      session.trainer_level, trainerSpecialty,
      session.trainer_country_match ? labels.affirmative : labels.negative,
      session.physiotherapist_level, exportNumber(session.personality_bonus_percentage),
      session.processed_at,
      ...ratingChanges,
      ...progress,
      ...decline,
      session.rider_id,
    ]);

    const changedRatings = ratingChanges.flatMap((change, index) => change
      ? [`${statLabels[index]} ${change > 0 ? "+" : ""}${change}`]
      : []);
    printableRows.push([
      rider, `${labels.dayPrefix}${day.day_number}`, day.calendar_date,
      session.status === "completed" ? `${domain} · ${session.intensity} %` : status,
      session.form_after, fatigue, morale,
      changedRatings.length ? changedRatings.join(", ") : null,
      summarizeProgress(progress), summarizeProgress(decline.map((value) => -Math.abs(value))),
    ]);
  }

  return {
    title: `${labels.title} · ${teamSeason.display_name} · ${season.name}`,
    filename: `${labels.filename}-${season.name}-${labels.dayPrefix.toLowerCase()}${currentDay}`,
    sheets: [{
      name: labels.name,
      repeatColumns: 3,
      columns: [
        ...labels.identity, ...labels.session,
        ...statLabels.map((stat) => `${labels.change} ${stat}`),
        ...statLabels.map((stat) => `${labels.progress} ${stat}`),
        ...statLabels.map((stat) => `${labels.decline} ${stat}`),
        labels.id,
      ],
      rows: detailedRows,
    }],
    printSheets: [{
      name: labels.name,
      columns: [...labels.identity, ...labels.print],
      rows: printableRows,
    }],
  };
}
