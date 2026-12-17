import "server-only";

import type {
  PostRaceInterviewAnswer,
  PostRaceInterviewContext,
  PostRaceInterviewEventResolution,
  PostRaceInterviewQuestion,
  PostRaceInterviewRaceFacts,
  PostRaceInterviewRivalryContext,
  PostRaceInterviewSnapshot,
} from "@/lib/game/post-race-interview";
import {
  concealZoneMixteEventOutcomes,
  selectPostRaceInterviewQuestions,
} from "@/lib/game/post-race-interview";
import { selectZoneMixteEvent, type ZoneMixtePersonalityRider } from "@/lib/game/post-race-interview-events";
import { extractDetailedRaceInterviewFacts } from "@/lib/game/post-race-interview-race-questions";
import type { RaceCalendarEdition, RaceCalendarStage } from "@/lib/game/race-calendar";
import type { RaceCourseJournalEntry } from "@/lib/game/race-course-journal";
import { isRaceLeaderRole, isRaceSprinterRole, type StageSimulationResult } from "@/lib/game/race-simulation";
import type { OfficialRaceEditionResults, OfficialRiderResult } from "@/lib/game/race-results";
import { isPostRaceInterviewWindowOpen } from "@/lib/game/post-race-interview-window";
import { normalizeRiderMorale } from "@/lib/game/rider-morale";
import { parseRiderPersonalityKey } from "@/lib/game/rider-personalities";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { loadPostRaceInterviewEditorialFacts } from "@/services/post-race-interview-season-facts";
import { getUciRankings } from "@/services/uci-rankings";

type DirectorRow = {
  id: string;
  display_name: string;
  avatar_key: string | null;
};

type SeasonRow = { id: string };

type AssignmentRow = { team_id: string };

type PostRaceInterviewRow = {
  id: string;
  stage_id: string;
  team_id?: string;
  sporting_director_id?: string;
  question_set: unknown;
  answers: unknown;
  closing_note: string | null;
  context: unknown;
  status: "pending" | "submitted" | "closed";
  submitted_at: string | null;
  event_choice_id: string | null;
  event_outcome: unknown;
};

type StageRow = { season_day_id: string };
type SeasonDayRow = { calendar_date: string };

type PostRaceNewsEventRow = {
  id: string;
  event_kind: "breakaway" | "incident" | "classification";
};

type RivalAssignmentRow = {
  team_id: string;
  sporting_director_id: string;
};

type SubmittedInterviewRow = PostRaceInterviewRow & {
  team_id: string;
  sporting_director_id: string;
};

type ActiveTeamRivalryRow = {
  team_a_id: string;
  team_a_name: string;
  team_a_director_name: string;
  team_a_wins: number;
  team_b_id: string;
  team_b_name: string;
  team_b_director_name: string;
  team_b_wins: number;
  pairing_reason: string;
};

type SupabaseAdminClient = ReturnType<typeof createSupabaseAdminClient>;

const INTERVIEW_SELECT =
  "id, stage_id, team_id, sporting_director_id, question_set, answers, closing_note, context, status, submitted_at, event_choice_id, event_outcome";

export async function getOrCreatePostRaceInterview({
  authUserId,
  teamId,
  editionId,
  raceName,
  raceFormat,
  stageId,
  stageNumber,
  stageName,
  stageType,
  stageProfileType,
  weatherLabel,
  sponsorName,
  raceCountryCode,
  officialResults,
  simulation,
  courseJournal,
}: {
  authUserId: string;
  teamId: string | null;
  editionId: string;
  raceName: string;
  raceFormat: RaceCalendarEdition["raceFormat"];
  stageId: string;
  stageNumber: number;
  stageName: string;
  stageType: NonNullable<PostRaceInterviewContext["stageType"]>;
  stageProfileType: RaceCalendarStage["profileType"];
  weatherLabel: string;
  sponsorName: string | null;
  raceCountryCode: string;
  officialResults: OfficialRaceEditionResults;
  simulation?: StageSimulationResult;
  courseJournal?: readonly RaceCourseJournalEntry[];
}): Promise<PostRaceInterviewSnapshot | null> {
  if (!teamId) return null;

  const stageResults = officialResults.stages.find(
    (classification) => classification.stageId === stageId,
  )?.results ?? [];
  const teamResults = stageResults.filter((result) =>
    result.teamId === teamId && result.status !== "did_not_start" && result.status !== "withdrawn",
  );
  if (teamResults.length === 0) return null;

  const admin = createSupabaseAdminClient();
  const seasonDayId = await getOpenInterviewSeasonDayId(admin, stageId);
  if (!seasonDayId) return null;

  const [directorResult, seasonResult] = await Promise.all([
    admin
      .from("sporting_directors")
      .select("id, display_name, avatar_key")
      .eq("auth_user_id", authUserId)
      .eq("status", "active")
      .maybeSingle<DirectorRow>(),
    admin
      .from("seasons")
      .select("id")
      .eq("status", "active")
      .maybeSingle<SeasonRow>(),
  ]);

  if (
    directorResult.error ||
    !directorResult.data ||
    seasonResult.error ||
    !seasonResult.data
  ) {
    return null;
  }

  const assignmentResult = await admin
    .from("team_manager_assignments")
    .select("team_id")
    .eq("sporting_director_id", directorResult.data.id)
    .eq("team_id", teamId)
    .eq("role", "general_manager")
    .eq("status", "active")
    .maybeSingle<AssignmentRow>();

  if (assignmentResult.error || !assignmentResult.data) return null;

  const existing = await admin
    .from("post_race_interviews")
    .select(INTERVIEW_SELECT)
    .eq("stage_id", stageId)
    .eq("team_id", teamId)
    .maybeSingle<PostRaceInterviewRow>();

  if (existing.error) {
    throw new Error(
      `Impossible de charger l’interview après-course : ${existing.error.message}`,
    );
  }
  // Keep the recorded question order stable while a director is answering.
  if (existing.data) return loadRecordedInterview(admin, existing.data);

  const [rankings, raceFacts, rivalry, priorQuestions, editorialFacts, personalityRiders] = await Promise.all([
    getUciRankings().catch(() => null),
    loadRaceFactContext(admin, stageId),
    loadRivalryContext(admin, {
      stageId,
      currentTeamId: teamId,
      stageResults: stageType === "team_time_trial" ? [] : stageResults,
    }),
    loadRecentInterviewQuestions(admin, seasonResult.data.id, directorResult.data.id),
    loadPostRaceInterviewEditorialFacts(admin, {
      teamId,
      seasonId: seasonResult.data.id,
      stageId,
      stageResults,
    }).catch(() => undefined),
    loadZoneMixtePersonalityRiders(
      admin,
      seasonDayId,
      teamResults,
      simulation?.stageId === stageId ? simulation : null,
      courseJournal,
    ),
  ]);
  const uciLeader = rankings?.riders[0] ?? null;
  const detailedRaceFacts = extractDetailedRaceInterviewFacts({
    teamId,
    stageId,
    stageType,
    stageResults,
    simulation,
    courseJournal,
    combativityAwards: officialResults.combativityAwards,
  });

  const bestResult =
    [...teamResults]
      .filter((result) => result.status === "finished" && result.rank !== null)
      .sort((first, second) => (first.rank ?? 999) - (second.rank ?? 999))[0] ??
    teamResults[0];
  const teamRanking =
    rankings?.teams.find((team) => team.teamId === teamId) ?? null;
  const teamAttacks = officialResults.attackParticipants.filter(
    (participant) =>
      participant.teamId === teamId &&
      participant.stageNumbers.includes(stageNumber),
  );
  const context: PostRaceInterviewContext = {
    questionVersion: 5,
    stageType,
    isFlatTourStage: raceFormat === "stage_race" && (stageProfileType === "flat" || stageProfileType === "sprint"),
    weatherLabel,
    sponsorName,
    raceCountryCode,
    uciLeaderName: uciLeader?.riderName ?? null,
    uciLeaderTeamName: uciLeader?.teamName ?? null,
    raceFacts,
    detailedRaceFacts,
    editorialFacts,
    raceName,
    stageName,
    teamId,
    teamName: bestResult.teamName,
    directorName: directorResult.data.display_name,
    directorAvatarKey: directorResult.data.avatar_key,
    riderName: bestResult.riderName,
    riderId: bestResult.riderId,
    bestRank: stageType === "team_time_trial"
      ? detailedRaceFacts?.teamTimeTrial?.rank ?? null
      : bestResult.rank,
    gapLabel: formatGap(stageType === "team_time_trial"
      ? detailedRaceFacts?.teamTimeTrial?.gapMs ?? null
      : bestResult.gapToWinnerMs),
    uciRank: teamRanking?.rank ?? null,
    divisionLabel: teamRanking?.division ?? null,
    tookBreakaway: teamAttacks.some(
      ({ participationType }) => participationType === "breakaway",
    ),
    tookChase: teamAttacks.some(
      ({ participationType }) => participationType === "chase",
    ),
    rivalry,
    zoneMixteEvent: null,
  };
  const seed = [editionId, stageId, teamId].join(":");
  context.zoneMixteEvent = selectZoneMixteEvent({
    context,
    seed,
    personalityRiders,
    usedEventIds: priorQuestions.flat().flatMap(({ id }) =>
      id.startsWith("event:") ? [id.slice("event:".length)] : [],
    ),
  });
  const questions = selectPostRaceInterviewQuestions(
    context,
    seed,
    priorQuestions.slice(0, 12).flat(),
  );

  const inserted = await admin
    .from("post_race_interviews")
    .insert({
      race_edition_id: editionId,
      stage_id: stageId,
      team_id: teamId,
      sporting_director_id: directorResult.data.id,
      season_id: seasonResult.data.id,
      question_set: questions,
      context,
    })
    .select(INTERVIEW_SELECT)
    .single<PostRaceInterviewRow>();

  if (!inserted.error && inserted.data) return mapInterview(inserted.data);

  // Deux chargements simultanés peuvent tenter la même création. La contrainte
  // unique garde une seule interview et ce second accès relit simplement la ligne.
  const concurrent = await admin
    .from("post_race_interviews")
    .select(INTERVIEW_SELECT)
    .eq("stage_id", stageId)
    .eq("team_id", teamId)
    .maybeSingle<PostRaceInterviewRow>();

  if (concurrent.error || !concurrent.data) {
    throw new Error(
      `Impossible de préparer l’interview après-course : ${inserted.error?.message ?? "erreur inconnue"}`,
    );
  }
  return loadRecordedInterview(admin, concurrent.data);
}

async function loadZoneMixtePersonalityRiders(
  admin: SupabaseAdminClient,
  seasonDayId: string,
  teamResults: readonly OfficialRiderResult[],
  simulation: StageSimulationResult | null | undefined,
  courseJournal: readonly RaceCourseJournalEntry[] = [],
): Promise<ZoneMixtePersonalityRider[]> {
  const ridersById = new Map(simulation?.resolvedRiders.map((rider) => [rider.id, rider]));
  const riderIds = teamResults.map(({ riderId }) => riderId);
  const missingTraits = riderIds.filter((id) => !parseRiderPersonalityKey(ridersById.get(id)?.personalityKey));
  const [conditions, profiles] = await Promise.all([
    admin.from("rider_condition_states").select("rider_id, morale")
      .eq("season_day_id", seasonDayId).in("rider_id", riderIds)
      .abortSignal(AbortSignal.timeout(2000))
      .returns<{ rider_id: string; morale: number | string | null }[]>(),
    missingTraits.length
      ? admin.from("riders").select("id, personality_key").in("id", missingTraits)
          .abortSignal(AbortSignal.timeout(2000))
          .returns<{ id: string; personality_key: string | null }[]>()
      : null,
  ]);
  const moraleById = new Map((conditions.data ?? []).map(({ rider_id, morale }) => [rider_id, morale]));
  const traitsById = new Map((profiles?.data ?? []).map(({ id, personality_key }) => [id, parseRiderPersonalityKey(personality_key)]));
  const ridersWithSetback = new Set<string>();
  for (const frame of simulation?.timeline ?? []) {
    for (const incident of frame.incidents ?? []) {
      if (incident.type !== "crash_individual" && incident.type !== "crash_mass") continue;
      for (const riderId of incident.riderIds) ridersWithSetback.add(riderId);
    }
  }
  for (const entry of courseJournal) {
    if (entry.kind === "selection" && entry.title === "Perte de contact" && entry.riderIds?.length === 1) {
      ridersWithSetback.add(entry.riderIds[0]);
    }
  }

  return teamResults.flatMap((result) => {
    if (result.status !== "finished" && result.status !== "did_not_finish" && result.status !== "outside_time_limit") return [];
    const rider = ridersById.get(result.riderId);
    const morale = moraleById.get(result.riderId) ?? rider?.morale;

    return [{
      riderId: result.riderId,
      riderName: result.riderName,
      riderPersonalityKey: parseRiderPersonalityKey(rider?.personalityKey) ?? traitsById.get(result.riderId) ?? null,
      riderMorale: morale == null ? null : normalizeRiderMorale(Number(morale)),
      riderResultStatus: result.status,
      riderHadSetback: ridersWithSetback.has(result.riderId),
      bestRank: result.status === "finished" ? result.rank : null,
      wasTeamLeader: rider ? isRaceLeaderRole(rider.role) || isRaceSprinterRole(rider.role) : false,
      wasSprintLeader: rider ? isRaceSprinterRole(rider.role) : false,
      wasTeamSupport: rider?.role === "domestique" || rider?.role === "leadout",
    }];
  });
}

export async function submitPostRaceInterview({
  authUserId,
  interviewId,
  answers,
  closingNote,
  eventChoiceId,
}: {
  authUserId: string;
  interviewId: string;
  answers: string[];
  closingNote: string;
  eventChoiceId: string | null;
}): Promise<PostRaceInterviewSnapshot> {
  const admin = createSupabaseAdminClient();
  const directorResult = await admin
    .from("sporting_directors")
    .select("id")
    .eq("auth_user_id", authUserId)
    .eq("status", "active")
    .maybeSingle<{ id: string }>();

  if (directorResult.error || !directorResult.data) {
    throw new Error("Votre profil de Directeur Sportif est introuvable.");
  }

  const submitted = await admin.rpc("submit_post_race_interview_with_event", {
    p_auth_user_id: authUserId,
    p_interview_id: interviewId,
    p_answers: answers,
    p_closing_note: closingNote,
    p_event_choice_id: eventChoiceId,
  });
  if (submitted.error) {
    throw new Error(submitted.error.message);
  }

  const updated = await admin
    .from("post_race_interviews")
    .select(INTERVIEW_SELECT)
    .eq("id", interviewId)
    .eq("sporting_director_id", directorResult.data.id)
    .single<PostRaceInterviewRow>();

  if (updated.error || !updated.data) {
    throw new Error(
      `Impossible d’enregistrer l’interview : ${updated.error?.message ?? "erreur inconnue"}`,
    );
  }
  return loadRecordedInterview(admin, updated.data);
}

async function getOpenInterviewSeasonDayId(
  admin: SupabaseAdminClient,
  stageId: string,
): Promise<string | null> {
  const stage = await admin
    .from("stages")
    .select("season_day_id")
    .eq("id", stageId)
    .maybeSingle<StageRow>();
  if (stage.error || !stage.data) return null;

  const seasonDay = await admin
    .from("season_days")
    .select("calendar_date")
    .eq("id", stage.data.season_day_id)
    .maybeSingle<SeasonDayRow>();
  if (seasonDay.error || !seasonDay.data) return null;

  return isPostRaceInterviewWindowOpen(seasonDay.data.calendar_date) ? stage.data.season_day_id : null;
}

async function loadRaceFactContext(
  admin: SupabaseAdminClient,
  stageId: string,
): Promise<PostRaceInterviewRaceFacts> {
  const emptyFacts: PostRaceInterviewRaceFacts = {
    breakawayOccurred: false,
    crashOccurred: false,
    crosswindOccurred: false,
  };
  const events = await admin
    .from("post_race_news_events")
    .select("id, event_kind")
    .eq("stage_id", stageId)
    .returns<PostRaceNewsEventRow[]>();

  if (events.error) return emptyFacts;

  return (events.data ?? []).reduce<PostRaceInterviewRaceFacts>(
    (facts, event) => ({
      breakawayOccurred:
        facts.breakawayOccurred || event.event_kind === "breakaway",
      crashOccurred:
        facts.crashOccurred || event.id.endsWith(":crashes"),
      crosswindOccurred:
        facts.crosswindOccurred || event.id.endsWith(":crosswind"),
    }),
    emptyFacts,
  );
}

async function loadRivalryContext(
  admin: SupabaseAdminClient,

  {
    stageId,
    currentTeamId,
    stageResults,
  }: {
    stageId: string;
    currentTeamId: string;
    stageResults: NonNullable<
      OfficialRaceEditionResults["stages"][number]["results"]
    >;
  },
): Promise<PostRaceInterviewRivalryContext | null> {
  const submitted = await admin
    .from("post_race_interviews")
    .select(INTERVIEW_SELECT)
    .eq("stage_id", stageId)
    .eq("status", "submitted")
    .neq("team_id", currentTeamId)
    .order("submitted_at", { ascending: false })
    .limit(20)
    .returns<SubmittedInterviewRow[]>();

  if (!submitted.error) {
    for (const interview of submitted.data ?? []) {
      const questions = asQuestions(interview.question_set);
      const answers = asAnswers(interview.answers);
      const targeted = questions.find(
        (question) => question.category === "rivalry" && question.subjectTeamId === currentTeamId,
      );
      const answer = targeted
        ? answers.find((candidate) => candidate.questionId === targeted.id)
        : null;
      if (!targeted || !answer?.answer.trim()) continue;
      const sourceContext = interview.context as PostRaceInterviewContext;
      return {
        kind: "rebound",
        teamId: interview.team_id,
        teamName: sourceContext.teamName,
        directorName: sourceContext.directorName,
        quote: truncateQuote(answer.answer.trim()),
        sourceInterviewId: interview.id,
      };
    }
  }

  const activeRivalry = await admin
    .from("team_rivalries")
    .select(
      "team_a_id, team_a_name, team_a_director_name, team_a_wins, team_b_id, team_b_name, team_b_director_name, team_b_wins, pairing_reason",
    )
    .eq("status", "active")
    .or(`team_a_id.eq.${currentTeamId},team_b_id.eq.${currentTeamId}`)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle<ActiveTeamRivalryRow>();
  if (!activeRivalry.error && activeRivalry.data) {
    const ownIsA = activeRivalry.data.team_a_id === currentTeamId;
    const rivalTeamId = ownIsA
      ? activeRivalry.data.team_b_id
      : activeRivalry.data.team_a_id;
    const rivalResult = stageResults
      .filter(
        (result) =>
          result.teamId === rivalTeamId &&
          result.status === "finished" &&
          result.rank !== null,
      )
      .sort((first, second) => (first.rank ?? 999) - (second.rank ?? 999))[0];
    if (rivalResult?.rank) {
      return {
        kind: "season_rivalry",
        teamId: rivalTeamId,
        teamName: ownIsA
          ? activeRivalry.data.team_b_name
          : activeRivalry.data.team_a_name,
        directorName: ownIsA
          ? activeRivalry.data.team_b_director_name
          : activeRivalry.data.team_a_director_name,
        riderName: rivalResult.riderName,
        rivalRank: rivalResult.rank,
        ownScore: ownIsA
          ? activeRivalry.data.team_a_wins
          : activeRivalry.data.team_b_wins,
        rivalScore: ownIsA
          ? activeRivalry.data.team_b_wins
          : activeRivalry.data.team_a_wins,
        pairingReason: activeRivalry.data.pairing_reason,
      };
    }
  }

  const candidates = stageResults
    .filter(
      (result) =>
        result.teamId !== currentTeamId &&
        result.status === "finished" &&
        (result.rank === 1 || result.rank === 2),
    )
    .sort((first, second) => (first.rank ?? 999) - (second.rank ?? 999));
  const distinctCandidates = candidates.filter(
    (candidate, index) =>
      candidates.findIndex((other) => other.teamId === candidate.teamId) ===
      index,
  );
  if (distinctCandidates.length === 0) return null;

  const assignments = await admin
    .from("team_manager_assignments")
    .select("team_id, sporting_director_id")
    .in(
      "team_id",
      distinctCandidates.slice(0, 12).map((candidate) => candidate.teamId),
    )
    .eq("role", "general_manager")
    .eq("status", "active")
    .returns<RivalAssignmentRow[]>();
  if (assignments.error || !assignments.data?.length) return null;

  const assignmentByTeam = new Map(
    assignments.data.map((assignment) => [assignment.team_id, assignment]),
  );
  const rival = distinctCandidates.find((candidate) =>
    assignmentByTeam.has(candidate.teamId),
  );
  if (!rival) return null;
  const rivalAssignment = assignmentByTeam.get(rival.teamId)!;
  const director = await admin
    .from("sporting_directors")
    .select("display_name")
    .eq("id", rivalAssignment.sporting_director_id)
    .maybeSingle<{ display_name: string }>();
  if (director.error || !director.data) return null;

  return {
    kind: "opinion",
    teamId: rival.teamId,
    teamName: rival.teamName,
    directorName: director.data.display_name,
    riderName: rival.riderName,
    achievement: rival.rank === 1 ? "winner" : "runner_up",
  };
}

function asQuestions(value: unknown): PostRaceInterviewQuestion[] {
  return Array.isArray(value)
    ? value.filter(
        (question): question is PostRaceInterviewQuestion =>
          typeof question === "object" &&
          question !== null &&
          typeof (question as PostRaceInterviewQuestion).id === "string",
      )
    : [];
}

function asAnswers(value: unknown): PostRaceInterviewAnswer[] {
  return Array.isArray(value)
    ? value.filter(
        (answer): answer is PostRaceInterviewAnswer =>
          typeof answer === "object" &&
          answer !== null &&
          typeof (answer as PostRaceInterviewAnswer).questionId === "string" &&
          typeof (answer as PostRaceInterviewAnswer).answer === "string",
      )
    : [];
}

function truncateQuote(quote: string) {
  if (quote.length <= 260) return quote;
  return `${quote.slice(0, 257).trimEnd()}…`;
}

function mapInterview(row: PostRaceInterviewRow): PostRaceInterviewSnapshot {
  return {
    id: row.id,
    status: row.status,
    questions: row.question_set as PostRaceInterviewQuestion[],
    answers: row.answers as PostRaceInterviewAnswer[],
    closingNote: row.closing_note ?? "",
    context: concealZoneMixteEventOutcomes(
      row.context as PostRaceInterviewContext,
    ),
    submittedAt: row.submitted_at,
    eventResolution: asEventResolution(row.event_choice_id, row.event_outcome),
  };
}

async function loadRecordedInterview(admin: SupabaseAdminClient, row: PostRaceInterviewRow): Promise<PostRaceInterviewSnapshot> {
  const interview = mapInterview(row);
  const event = interview.context.zoneMixteEvent;
  const resolution = interview.eventResolution;
  const requestedDelta = resolution?.outcome.riderMoraleDelta;
  if (interview.status !== "submitted" || !event?.riderId || !event.riderName || !resolution || requestedDelta == null) {
    return interview;
  }

  if (requestedDelta === 0) {
    resolution.appliedRiderMoraleDelta = 0;
    return interview;
  }

  const ledger = await admin.from("rider_morale_events")
    .select("applied_delta")
    .eq("rider_id", event.riderId)
    .eq("source_type", "mixed_zone_interview")
    .eq("source_reference", row.id)
    .abortSignal(AbortSignal.timeout(2000))
    .maybeSingle<{ applied_delta: number | string }>();
  if (ledger.data) resolution.appliedRiderMoraleDelta = Number(ledger.data.applied_delta);
  return interview;
}

async function loadRecentInterviewQuestions(
  admin: SupabaseAdminClient,
  seasonId: string,
  directorId: string,
) {
  const previous = await admin
    .from("post_race_interviews")
    .select("question_set")
    .eq("season_id", seasonId)
    .eq("sporting_director_id", directorId)
    .order("created_at", { ascending: false })
    .limit(50)
    .returns<Array<{ question_set: unknown }>>();
  return (previous.data ?? []).map(({ question_set }) => asQuestions(question_set));
}

function asEventResolution(
  choiceId: string | null,
  value: unknown,
): PostRaceInterviewEventResolution | null {
  if (
    !choiceId ||
    typeof value !== "object" ||
    value === null ||
    typeof (value as PostRaceInterviewEventResolution).choiceLabel !== "string" ||
    typeof (value as PostRaceInterviewEventResolution).outcome !== "object"
  ) {
    return null;
  }
  return {
    ...(value as PostRaceInterviewEventResolution),
    choiceId,
  };
}

function formatGap(gapMs: number | null) {
  if (gapMs === null || gapMs <= 0) return null;
  const totalSeconds = Math.max(1, Math.round(gapMs / 1_000));
  if (totalSeconds < 60) return `à ${totalSeconds} s`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `à ${minutes} min ${String(seconds).padStart(2, "0")} s`;
}
