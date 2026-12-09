import "server-only";

import { getCyclogazetteIssueNumber } from "@/lib/game/cyclogazette";
import { gameSeasonDayCount } from "@/lib/game/season-clock";
import {
  getParisDateKey,
  getParisHour,
  getCyclingHollowTeaserStory,
  includeCyclingHollowTeaserStory,
  type CyclogazetteArchiveSeason,
  type CyclogazetteCommunity,
  type CyclogazetteContent,
  type CyclogazetteEdition,
  type CyclogazetteMediaArticle,
  type CyclogazettePreRacePressConference,
  type CyclogazetteReaction,
  type CyclogazetteTourSummary,
  formatCyclogazetteStageLabel,
  repairCyclogazetteText,
  repairCyclogazetteValue,
  selectLatestCyclogazetteEveningStages,
  selectLatestCyclogazetteTourSummaries,
  sortCyclogazetteStoriesByPrestige,
} from "@/lib/game/cyclogazette";
import { parseMediaCenterArticleBlocks } from "@/lib/game/media-center-article";
import {
  isPreRaceAmbition,
  isPreRaceIntent,
  type PreRaceAmbition,
  type PreRaceIntent,
} from "@/lib/game/pre-race-press";
import {
  isCyclogazetteInterviewReactionEmoji,
  type CyclogazetteAnswerReactionSummary,
  type CyclogazetteInterviewReactionStates,
} from "@/lib/game/cyclogazette-interview-reactions";
import type {
  PostRaceInterviewAnswer,
  PostRaceInterviewContext,
} from "@/lib/game/post-race-interview";
import type { PublicGameNewsItem } from "@/lib/game/public-game-news";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  loadCyclogazetteFeatureStories,
  loadCyclogazetteNationsCupSpecial,
} from "@/services/cyclogazette-editorial";
import { loadCyclogazetteHostingStories } from "@/services/cyclogazette-hosting";
import { getCyclogazetteNewsItems } from "@/services/public-game-news";
import { loadCyclogazetteJerseyStories } from "@/services/cyclogazette-jerseys";
import { loadCyclogazetteHumanRaceEditionIds } from "@/services/cyclogazette-participation";
import { hydrateCyclogazetteSecondarySponsors } from "@/services/cyclogazette-secondary-sponsors";
import { hydrateCyclogazetteRiderJerseys } from "@/services/cyclogazette-rider-jerseys";

type SeasonRow = {
  id: string;
  name: string;
  game_year: number;
  current_day_number: number | null;
};

type SeasonDayRow = {
  id: string;
  day_number: number;
  calendar_date: string;
};

type InterviewRow = {
  id: string;
  sporting_director_id: string;
  context: unknown;
  answers: unknown;
  closing_note: string | null;
  submitted_at: string | null;
};

type PreRaceStageRow = { race_edition_id: string };
type PreRacePressRow = {
  achievement_level: "full" | "partial" | "missed" | null;
  achievement_percent: number;
  id: string;
  race_edition_id: string;
  team_id: string;
  sporting_director_id: string;
  leader_rider_id: string;
  race_name: string;
  team_name: string;
  director_name: string;
  leader_name: string;
  ambition: string;
  race_intent: string;
  public_statement: string;
  status: "published" | "settled" | "cancelled";
  target_met: boolean | null;
  leader_final_rank: number | null;
  reputation_delta: number | null;
};
type PreRaceDirectorRow = { id: string; avatar_key: string | null };

type MediaArticleRow = {
  id: string;
  title: string;
  body: string;
  content_blocks: unknown;
  team_name: string;
  sponsor_name: string | null;
  building_level: number;
};

type TourStageRow = {
  id: string;
  race_edition_id: string;
  stage_number: number;
  day_slot: "early" | "late";
  name: string;
  race_editions: {
    display_name: string;
    races: { slug: string; race_format: string } | null;
  } | null;
};
type TourResultRow = {
  race_edition_id: string;
  race_roster_id: string;
  final_rank: number | null;
};
type TourSecondaryRow = {
  race_edition_id: string;
  classification_type: "mountain" | "sprint" | "youth" | "team";
  race_roster_id: string | null;
  rank: number;
};
type TourRosterRow = { id: string; rider_id: string };
type TourRiderRow = { id: string; first_name: string; last_name: string };
type CommunityCommentRow = {
  id: string;
  sporting_director_id: string;
  message: string;
  created_at: string;
};
type CommunityDirectorRow = { id: string; display_name: string };
type InterviewAuthorRow = {
  id: string;
  sporting_director_id: string;
  status: string;
};
type InterviewAnswerReactionRow = {
  interview_id: string;
  question_id: string;
  sporting_director_id: string;
  emoji: string;
};

type GazetteRow = {
  id: string;
  season_id: string;
  issue_number: number;
  title: string;
  subtitle: string;
  issue_date: string;
  content: unknown;
  published_at: string;
  season_days: { day_number: number } | null;
};

type GazetteArchiveRow = {
  id: string;
  season_id: string;
  issue_number: number;
  subtitle: string;
  issue_date: string;
  published_at: string;
  season_days: { day_number: number } | null;
};

type ArchiveSeasonRow = Pick<SeasonRow, "id" | "name" | "game_year">;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type CyclogazettePublicationResult = {
  status: "published" | "already-published" | "skipped";
  reason?: string;
  edition: CyclogazetteEdition | null;
};

export async function publishCyclogazetteEdition(
  now = new Date(),
  options: { force?: boolean } = {},
): Promise<CyclogazettePublicationResult> {
  if (!options.force && getParisHour(now) !== 20) {
    return {
      status: "skipped",
      reason: "La rédaction publie uniquement à 20 h, heure de Paris.",
      edition: null,
    };
  }

  const admin = createSupabaseAdminClient();
  const seasonResult = await admin
    .from("seasons")
    .select("id, name, game_year, current_day_number")
    .eq("status", "active")
    .maybeSingle<SeasonRow>();

  if (seasonResult.error || !seasonResult.data) {
    return {
      status: "skipped",
      reason: "Aucune saison active.",
      edition: null,
    };
  }

  const season = seasonResult.data;
  const dayNumber = season.current_day_number ?? 1;
  const dayResult = await admin
    .from("season_days")
    .select("id, day_number, calendar_date")
    .eq("season_id", season.id)
    .eq("day_number", dayNumber)
    .maybeSingle<SeasonDayRow>();

  if (dayResult.error || !dayResult.data) {
    return {
      status: "skipped",
      reason: "Journée de saison introuvable.",
      edition: null,
    };
  }
  const seasonDay = dayResult.data;
  const isSeasonFinale = dayNumber === gameSeasonDayCount(season.game_year);
  const isSeasonTwoGala = season.game_year === 2 && isSeasonFinale;
  if (isSeasonFinale) {
    const preparationResult = await admin.rpc(
      "prepare_cyclogazette_season_gala",
      { p_season_id: season.id },
    );
    if (preparationResult.error) {
      throw new Error(`Impossible de préparer les awards de fin de saison : ${preparationResult.error.message}`);
    }
    const preparation = preparationResult.data && typeof preparationResult.data === "object"
      ? preparationResult.data as { ready?: unknown; reason?: unknown; pendingStages?: unknown; pendingEditions?: unknown }
      : {};
    if (preparation.ready !== true) {
      return {
        status: "skipped",
        reason: `Palmarès de fin de saison différé (${String(preparation.reason ?? "préparation incomplète")}; ${Number(preparation.pendingStages) || 0} étape(s), ${Number(preparation.pendingEditions) || 0} course(s) en attente).`,
        edition: null,
      };
    }
  }

  const existing = await admin
    .from("cyclogazette_editions")
    .select(
      "id, season_id, issue_number, title, subtitle, issue_date, content, published_at, season_days(day_number)",
    )
    .eq("season_day_id", seasonDay.id)
    .maybeSingle<GazetteRow>();

  if (existing.error) {
    throw new Error(
      `Impossible de consulter La Cyclogazette : ${existing.error.message}`,
    );
  }
  if (existing.data) {
    const existingEdition = mapGazetteEdition(existing.data, season.name);
    const existingFeatureStories = existingEdition.content.featureStories ?? [];
    const enrichedFeatureStories = includeCyclingHollowTeaserStory(
      existingFeatureStories,
      seasonDay.calendar_date,
    );
    const teaserStory = getCyclingHollowTeaserStory(seasonDay.calendar_date);
    const teaserWasAdded =
      teaserStory !== null &&
      !existingFeatureStories.some(
        (story) => story.id === teaserStory.id,
      )
      && enrichedFeatureStories.some(
        (story) => story.id === teaserStory.id,
      );
    let content: CyclogazetteContent = teaserWasAdded
      ? {
          ...existingEdition.content,
          featureStories: enrichedFeatureStories,
        }
      : existingEdition.content;
    let title = existingEdition.title;
    let subtitle = existingEdition.subtitle;
    let shouldUpdate = teaserWasAdded;

    if (dayNumber === 24 && !existingEdition.content.nationsCupSpecial) {
      const nationsCupSpecial = await loadCyclogazetteNationsCupSpecial(admin, {
        seasonId: season.id,
        dayNumber,
        calendarDate: seasonDay.calendar_date,
      });
      if (nationsCupSpecial) {
        content = {
          ...content,
          nationsCupSpecial,
        };
        title = "La Cyclogazette — Spéciale Nations Cup";
        subtitle = `${nationsCupSpecial.winner.countryName} remporte la Division 1`;
        shouldUpdate = true;
      }
    }

    if (shouldUpdate) {
      const updated = await admin
        .from("cyclogazette_editions")
        .update({
          title,
          subtitle,
          content,
          updated_at: now.toISOString(),
        })
        .eq("id", existing.data.id);
      if (!updated.error) {
        return {
          status: "already-published",
          edition: {
            ...existingEdition,
            title,
            subtitle,
            content,
          },
        };
      }
      console.error(
        "Impossible d’enrichir l’édition déjà publiée :",
        updated.error,
      );
    }

    return {
      status: "already-published",
      edition: existingEdition,
    };
  }

  const humanRaceEditionIds = await loadCyclogazetteHumanRaceEditionIds(admin, seasonDay.id);
  const [
    allNews,
    submittedReactions,
    preRacePressConferences,
    tourSummaries,
    mediaArticlesResult,
    featureStories,
    nationsCupSpecial,
    jerseyStories,
    hostingStories,
  ] = await Promise.all([
      getCyclogazetteNewsItems(humanRaceEditionIds),
      loadDailyReactions(seasonDay.calendar_date),
      loadDailyPreRacePress(admin, seasonDay.id, humanRaceEditionIds),
      loadDailyTourSummaries(admin, seasonDay.id, humanRaceEditionIds),
      admin
        .from("media_center_articles")
        .select("id,title,body,content_blocks,team_name,sponsor_name,building_level")
        .eq("season_id", season.id)
        .eq("status", "queued")
        .lte("day_number", dayNumber)
        .order("created_at", { ascending: true })
        .limit(8)
        .returns<MediaArticleRow[]>(),
      loadCyclogazetteFeatureStories(admin, {
        seasonId: season.id,
        dayNumber,
        calendarDate: seasonDay.calendar_date,
      }),
      loadCyclogazetteNationsCupSpecial(admin, {
        seasonId: season.id,
        dayNumber,
        calendarDate: seasonDay.calendar_date,
      }),
      loadCyclogazetteJerseyStories(admin, seasonDay.calendar_date, now),
      loadCyclogazetteHostingStories(admin, {
        gameYear: season.game_year,
        dayNumber,
        calendarDate: seasonDay.calendar_date,
        now,
      }),
    ]);
  if (mediaArticlesResult.error) {
    throw new Error(
      `Impossible de charger les tribunes du Média Center : ${mediaArticlesResult.error.message}`,
    );
  }
  const mediaArticles = (mediaArticlesResult.data ?? []).map((article): CyclogazetteMediaArticle => ({
    id: article.id,
    title: article.title,
    body: article.body,
    blocks: parseMediaCenterArticleBlocks(article.content_blocks) ?? undefined,
    teamName: article.team_name,
    sponsorName: article.sponsor_name,
    buildingLevel: Number(article.building_level),
  }));
  const dailyNews = allNews.filter(
    (item) => getParisDateKey(item.happenedAt) === seasonDay.calendar_date,
  );
  const victories = sortCyclogazetteStoriesByPrestige(
    deduplicateStories(
      dailyNews.filter((item) => item.kind === "victory"),
    ),
  ).slice(0, 6);
  const raceNews = sortCyclogazetteStoriesByPrestige(
    deduplicateStories(
      dailyNews.filter((item) => item.kind === "race_recap"),
    ),
  ).slice(0, 12);
  const raceHighlights = raceNews
    .filter(
      (item) =>
        item.raceEventKind === "breakaway" || item.raceEventKind === "incident",
    )
    .slice(0, 2);
  const raceClassifications = raceNews.filter(
    (item) => !raceHighlights.some((highlight) => highlight.id === item.id),
  );
  const mercatoStories = dailyNews
    .filter(
      (item) =>
        item.kind !== "race_recap" &&
        item.kind !== "victory" &&
        item.kind !== "staff",
    )
    .slice(0, 8);
  const reactions = submittedReactions;
  const lead =
    victories[0] ??
    raceClassifications[0] ??
    raceHighlights[0] ??
    mercatoStories[0] ??
    null;
  const eveningFeatureStories = includeCyclingHollowTeaserStory(
    [...hostingStories, ...featureStories, ...jerseyStories],
    seasonDay.calendar_date,
  );
  const content: CyclogazetteContent = {
    lead,
    raceStories: [...victories.slice(1), ...raceClassifications].filter(
      (item) => item.id !== lead?.id,
    ),
    raceHighlights: raceHighlights.filter((item) => item.id !== lead?.id),
    mercatoStories: mercatoStories.filter((item) => item.id !== lead?.id),
    reactions,
    preRacePressConferences,
    tourSummaries,
    mediaArticles,
    featureStories: eveningFeatureStories,
    ...(nationsCupSpecial ? { nationsCupSpecial } : {}),
  };
  const publishedAt = now.toISOString();
  const issueNumber = getCyclogazetteIssueNumber(season.game_year, dayNumber);
  const subtitle = isSeasonTwoGala
    ? "Les lauréats de la saison 2 sous les projecteurs — et 100 000 € à décrocher dans le grand quiz"
    : isSeasonFinale
      ? `Les lauréats de la saison ${season.game_year} sous les projecteurs`
    : nationsCupSpecial
      ? `${nationsCupSpecial.winner.countryName} remporte la Division 1`
    : createSubtitle(content, dayNumber);

  const inserted = await admin
    .from("cyclogazette_editions")
    .insert({
      season_id: season.id,
      season_day_id: seasonDay.id,
      issue_number: issueNumber,
      title: isSeasonTwoGala
        ? "La Cyclogazette — Soirée de gala"
        : isSeasonFinale
          ? "La Cyclogazette — Awards de fin de saison"
        : nationsCupSpecial
          ? "La Cyclogazette — Spéciale Nations Cup"
        : "La Cyclogazette",
      subtitle,
      issue_date: seasonDay.calendar_date,
      content,
      published_at: publishedAt,
      updated_at: publishedAt,
    })
    .select(
      "id, season_id, issue_number, title, subtitle, issue_date, content, published_at, season_days(day_number)",
    )
    .single<GazetteRow>();

  if (inserted.error || !inserted.data) {
    throw new Error(
      `Impossible de publier La Cyclogazette : ${inserted.error?.message ?? "erreur inconnue"}`,
    );
  }

  return {
    status: "published",
    edition: mapGazetteEdition(inserted.data, season.name),
  };
}

/** Late final-day retries are independent of readers and never republish other days. */
export async function recoverCyclogazetteSeasonFinale(now = new Date()): Promise<CyclogazettePublicationResult> {
  if (getParisHour(now) <= 20 || getParisHour(now) > 23) {
    return { status: "skipped", reason: "La reprise des awards est réservée à la soirée du dernier jour.", edition: null };
  }
  const admin = createSupabaseAdminClient();
  const result = await admin.from("seasons").select("game_year, current_day_number").eq("status", "active")
    .maybeSingle<Pick<SeasonRow, "game_year" | "current_day_number">>();
  if (result.error) throw new Error(`Impossible de vérifier la reprise des awards : ${result.error.message}`);
  if (!result.data || result.data.current_day_number !== gameSeasonDayCount(result.data.game_year))
    return { status: "skipped", reason: "Aucune fin de saison à publier.", edition: null };
  return publishCyclogazetteEdition(now, { force: true });
}

export async function getLatestCyclogazetteEdition(
  now = new Date(),
): Promise<CyclogazetteEdition | null> {
  if (getParisHour(now) >= 20) {
    await publishCyclogazetteEdition(now, { force: true }).catch(
      (error: unknown) => {
        console.error(
          "Publication de rattrapage de La Cyclogazette impossible :",
          error,
        );
      },
    );
  }

  const admin = createSupabaseAdminClient();
  const result = await admin
    .from("cyclogazette_editions")
    .select(
      "id, season_id, issue_number, title, subtitle, issue_date, content, published_at, season_days(day_number)",
    )
    .order("published_at", { ascending: false })
    .limit(1)
    .maybeSingle<GazetteRow>();

  if (result.error || !result.data) return null;
  const seasonResult = await admin
    .from("seasons")
    .select("name")
    .eq("id", result.data.season_id)
    .maybeSingle<{ name: string }>();
  return hydrateCyclogazetteRiderJerseys(await hydrateCyclogazetteSecondarySponsors(
    mapGazetteEdition(result.data, seasonResult.data?.name ?? "Saison en cours"),
    result.data.season_id,
  ));
}

export async function getCyclogazetteEditionById(
  editionId: string,
): Promise<CyclogazetteEdition | null> {
  if (!UUID_PATTERN.test(editionId)) return null;

  const admin = createSupabaseAdminClient();
  const result = await admin
    .from("cyclogazette_editions")
    .select(
      "id, season_id, issue_number, title, subtitle, issue_date, content, published_at, season_days(day_number)",
    )
    .eq("id", editionId)
    .maybeSingle<GazetteRow>();

  if (result.error || !result.data) return null;
  const seasonResult = await admin
    .from("seasons")
    .select("name")
    .eq("id", result.data.season_id)
    .maybeSingle<{ name: string }>();

  return hydrateCyclogazetteRiderJerseys(await hydrateCyclogazetteSecondarySponsors(
    mapGazetteEdition(result.data, seasonResult.data?.name ?? "Saison archivée"),
    result.data.season_id,
  ));
}

export async function getCyclogazetteArchive(): Promise<
  CyclogazetteArchiveSeason[]
> {
  const admin = createSupabaseAdminClient();
  const editionsResult = await admin
    .from("cyclogazette_editions")
    .select(
      "id, season_id, issue_number, subtitle, issue_date, published_at, season_days(day_number)",
    )
    .order("published_at", { ascending: false })
    .returns<GazetteArchiveRow[]>();

  if (editionsResult.error || !editionsResult.data?.length) return [];

  const seasonIds = [
    ...new Set(editionsResult.data.map((edition) => edition.season_id)),
  ];
  const seasonsResult = await admin
    .from("seasons")
    .select("id, name, game_year")
    .in("id", seasonIds)
    .returns<ArchiveSeasonRow[]>();
  const seasonById = new Map(
    (seasonsResult.data ?? []).map((season) => [season.id, season]),
  );
  const archiveBySeasonId = new Map<string, CyclogazetteArchiveSeason>();

  for (const edition of editionsResult.data) {
    const season = seasonById.get(edition.season_id);
    const archiveSeason = archiveBySeasonId.get(edition.season_id) ?? {
      seasonId: edition.season_id,
      seasonName: season?.name ?? "Saison archivée",
      gameYear: season?.game_year ?? 0,
      editions: [],
    };
    archiveSeason.editions.push({
      id: edition.id,
      issueNumber: edition.issue_number,
      seasonName: archiveSeason.seasonName,
      dayNumber: edition.season_days?.day_number ?? 1,
      issueDate: edition.issue_date,
      subtitle: repairCyclogazetteText(edition.subtitle),
      publishedAt: edition.published_at,
    });
    archiveBySeasonId.set(edition.season_id, archiveSeason);
  }

  return [...archiveBySeasonId.values()].sort(
    (first, second) =>
      second.gameYear - first.gameYear ||
      second.seasonName.localeCompare(first.seasonName, "fr"),
  );
}

async function loadDailyReactions(
  issueDate: string,
): Promise<CyclogazetteReaction[]> {
  const admin = createSupabaseAdminClient();
  const result = await admin
    .from("post_race_interviews")
    .select(
      "id, sporting_director_id, context, answers, closing_note, submitted_at",
    )
    .eq("status", "submitted")
    .order("submitted_at", { ascending: false })
    .limit(120)
    .returns<InterviewRow[]>();

  if (result.error) return [];
  const reactions: CyclogazetteReaction[] = [];
  const representedDirectors = new Set<string>();

  for (const row of result.data ?? []) {
    if (
      !row.submitted_at ||
      getParisDateKey(row.submitted_at) !== issueDate ||
      representedDirectors.has(row.sporting_director_id)
    ) {
      continue;
    }

    const context = row.context as PostRaceInterviewContext;
    const event = context?.zoneMixteEvent;
    const coachingQuestionId = event?.riderName ? `event:${event.id}` : null;
    const answers = (row.answers as PostRaceInterviewAnswer[]).filter(
      (answer) => Boolean(answer?.answer?.trim()) && answer.questionId !== coachingQuestionId,
    );
    const excerpt = selectReactionExcerpt(answers);
    if (!context || !excerpt) continue;

    representedDirectors.add(row.sporting_director_id);
    reactions.push({
      interviewId: row.id,
      directorName: context.directorName,
      directorAvatarKey: context.directorAvatarKey,
      teamId: context.teamId,
      teamName: context.teamName,
      raceName: context.raceName,
      stageName: formatCyclogazetteStageLabel(
        context.raceName,
        context.stageName,
      ),
      question: excerpt.question,
      answer: excerpt.answer,
      excerptQuestionId: excerpt.questionId,
      closingNote: row.closing_note,
      answers,
    });
  }

  return reactions;
}

async function loadDailyPreRacePress(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  seasonDayId: string,
  humanRaceEditionIds: readonly string[],
): Promise<CyclogazettePreRacePressConference[]> {
  if (humanRaceEditionIds.length === 0) return [];
  const stagesResult = await admin
    .from("stages")
    .select("race_edition_id")
    .eq("season_day_id", seasonDayId)
    .in("race_edition_id", humanRaceEditionIds)
    .eq("stage_number", 1)
    .returns<PreRaceStageRow[]>();
  if (stagesResult.error) {
    console.error(
      "Conférences d’avant-course indisponibles pour La Cyclogazette :",
      stagesResult.error,
    );
    return [];
  }

  const editionIds = [
    ...new Set((stagesResult.data ?? []).map((stage) => stage.race_edition_id)),
  ];
  if (editionIds.length === 0) return [];

  const conferencesResult = await admin
    .from("pre_race_press_conferences")
    .select(
      "id,race_edition_id,team_id,sporting_director_id,leader_rider_id,race_name,team_name,director_name,leader_name,ambition,race_intent,public_statement,status,target_met,leader_final_rank,reputation_delta,achievement_level,achievement_percent",
    )
    .in("race_edition_id", editionIds)
    .neq("status", "cancelled")
    .order("submitted_at", { ascending: true })
    .returns<PreRacePressRow[]>();
  if (conferencesResult.error) {
    console.error(
      "Conférences d’avant-course non chargées dans La Cyclogazette :",
      conferencesResult.error,
    );
    return [];
  }

  const rows = (conferencesResult.data ?? []).filter(
    (
      conference,
    ): conference is PreRacePressRow & {
      ambition: PreRaceAmbition;
      race_intent: PreRaceIntent;
      status: "published" | "settled";
    } =>
      isPreRaceAmbition(conference.ambition) &&
      isPreRaceIntent(conference.race_intent) &&
      conference.status !== "cancelled",
  );
  const directorIds = [
    ...new Set(rows.map((conference) => conference.sporting_director_id)),
  ];
  const directorsResult = directorIds.length
    ? await admin
        .from("sporting_directors")
        .select("id,avatar_key")
        .in("id", directorIds)
        .returns<PreRaceDirectorRow[]>()
    : { data: [] as PreRaceDirectorRow[] };
  const avatarByDirectorId = new Map(
    (directorsResult.data ?? []).map((director) => [
      director.id,
      director.avatar_key,
    ]),
  );

  return rows.map((conference) => ({
    conferenceId: conference.id,
    achievementLevel: conference.achievement_level ?? null,
    achievementPercent: Number(conference.achievement_percent ?? 0),
    directorName: conference.director_name,
    directorAvatarKey:
      avatarByDirectorId.get(conference.sporting_director_id) ?? null,
    teamId: conference.team_id,
    teamName: conference.team_name,
    raceName: conference.race_name,
    leaderRiderId: conference.leader_rider_id,
    leaderName: conference.leader_name,
    ambition: conference.ambition,
    raceIntent: conference.race_intent,
    publicStatement: conference.public_statement,
    status: conference.status,
    targetMet: conference.target_met,
    leaderFinalRank: conference.leader_final_rank,
    reputationDelta: conference.reputation_delta,
  }));
}

async function loadDailyTourSummaries(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  seasonDayId: string,
  humanRaceEditionIds: readonly string[],
): Promise<CyclogazetteTourSummary[]> {
  if (humanRaceEditionIds.length === 0) return [];
  const stagesResult = await admin
    .from("stages")
    .select(
      "id, race_edition_id, stage_number, day_slot, name, race_editions(display_name, races(slug, race_format))",
    )
    .eq("season_day_id", seasonDayId)
    .in("race_edition_id", humanRaceEditionIds)
    .eq("day_slot", "late")
    .returns<TourStageRow[]>();
  const stageCandidates = (stagesResult.data ?? [])
    .filter((stage) => stage.race_editions?.races?.race_format === "stage_race")
    .map((stage) => ({
      ...stage,
      raceEditionId: stage.race_edition_id,
      stageNumber: stage.stage_number,
      daySlot: stage.day_slot,
    }));
  const stages = selectLatestCyclogazetteEveningStages(stageCandidates);
  const editionIds = [...new Set(stages.map((stage) => stage.race_edition_id))];
  if (editionIds.length === 0) return [];

  const [resultsResult, secondaryResult] = await Promise.all([
    admin
      .from("race_results")
      .select("race_edition_id, race_roster_id, final_rank")
      .in("race_edition_id", editionIds)
      .eq("final_rank", 1)
      .returns<TourResultRow[]>(),
    admin
      .from("race_secondary_results")
      .select("race_edition_id, classification_type, race_roster_id, rank")
      .in("race_edition_id", editionIds)
      .eq("rank", 1)
      .returns<TourSecondaryRow[]>(),
  ]);
  const rosterIds = [
    ...new Set([
      ...(resultsResult.data ?? []).map((row) => row.race_roster_id),
      ...(secondaryResult.data ?? []).flatMap((row) =>
        row.race_roster_id ? [row.race_roster_id] : [],
      ),
    ]),
  ];
  if (rosterIds.length === 0) return [];

  const rostersResult = await admin
    .from("race_rosters")
    .select("id, rider_id")
    .in("id", rosterIds)
    .returns<TourRosterRow[]>();
  const riderIds = (rostersResult.data ?? []).map((row) => row.rider_id);
  const ridersResult = riderIds.length
    ? await admin
        .from("riders")
        .select("id, first_name, last_name")
        .in("id", riderIds)
        .returns<TourRiderRow[]>()
    : { data: [] as TourRiderRow[] };
  const riderByRoster = new Map(
    (rostersResult.data ?? []).map((roster) => [
      roster.id,
      (ridersResult.data ?? []).find((rider) => rider.id === roster.rider_id),
    ]),
  );
  const riderName = (rosterId: string | null) => {
    const rider = rosterId ? riderByRoster.get(rosterId) : null;
    return rider ? `${rider.first_name} ${rider.last_name}` : null;
  };
  const riderId = (rosterId: string | null) =>
    (rosterId ? riderByRoster.get(rosterId)?.id : null) ?? null;
  const labels = {
    mountain: "Maillot à pois",
    sprint: "Maillot vert",
    youth: "Maillot blanc",
    team: "Classement équipes",
  } as const;

  return stages.map((stage) => {
    const leaderRosterId = (resultsResult.data ?? []).find(
      (row) => row.race_edition_id === stage.race_edition_id,
    )?.race_roster_id ?? null;
    return {
      raceName: stage.race_editions!.display_name,
      stageLabel: formatCyclogazetteStageLabel(
        stage.race_editions!.display_name,
        stage.name,
      ),
      href: `/jeu/resultats/${stage.race_editions!.races!.slug}/${stage.stage_number}`,
      generalLeader: riderName(leaderRosterId),
      generalLeaderRiderId: riderId(leaderRosterId),
      jerseys: (secondaryResult.data ?? [])
        .filter(
          (row) =>
            row.race_edition_id === stage.race_edition_id && row.race_roster_id,
        )
        .flatMap((row) => {
          const holder = riderName(row.race_roster_id);
          return holder
            ? [{ label: labels[row.classification_type], holder, riderId: riderId(row.race_roster_id) ?? undefined }]
            : [];
        }),
    };
  });
}

export async function getCyclogazetteCommunity(
  editionId: string,
  authUserId: string,
  interviews: readonly CyclogazetteReaction[] = [],
): Promise<CyclogazetteCommunity> {
  const admin = createSupabaseAdminClient();
  const interviewIds = [
    ...new Set(
      interviews
        .map((interview) => interview.interviewId)
        .filter(isUuid),
    ),
  ];
  const [
    directorResult,
    likeCountResult,
    commentsResult,
    interviewAuthorsResult,
    interviewAnswerReactionsResult,
  ] = await Promise.all([
    admin
      .from("sporting_directors")
      .select("id")
      .eq("auth_user_id", authUserId)
      .eq("status", "active")
      .maybeSingle<{ id: string }>(),
    admin
      .from("cyclogazette_likes")
      .select("edition_id", { count: "exact", head: true })
      .eq("edition_id", editionId),
    admin
      .from("cyclogazette_comments")
      .select("id, sporting_director_id, message, created_at")
      .eq("edition_id", editionId)
      .order("created_at", { ascending: false })
      .limit(8)
      .returns<CommunityCommentRow[]>(),
    interviewIds.length
      ? admin
          .from("post_race_interviews")
          .select("id, sporting_director_id, status")
          .in("id", interviewIds)
          .returns<InterviewAuthorRow[]>()
      : Promise.resolve({ data: [] as InterviewAuthorRow[], error: null }),
    interviewIds.length
      ? admin
          .from("post_race_interview_answer_reactions")
          .select(
            "interview_id, question_id, sporting_director_id, emoji",
          )
          .in("interview_id", interviewIds)
          .returns<InterviewAnswerReactionRow[]>()
      : Promise.resolve({
          data: [] as InterviewAnswerReactionRow[],
          error: null,
        }),
  ]);
  const comments = commentsResult.data ?? [];
  const directorsResult = comments.length
    ? await admin
        .from("sporting_directors")
        .select("id, display_name")
        .in("id", [
          ...new Set(comments.map((comment) => comment.sporting_director_id)),
        ])
        .returns<CommunityDirectorRow[]>()
    : { data: [] as CommunityDirectorRow[] };
  const names = new Map(
    (directorsResult.data ?? []).map((director) => [
      director.id,
      director.display_name,
    ]),
  );
  const directorId = directorResult.data?.id ?? null;
  const interviewReactions = mapInterviewReactionStates({
    interviewIds,
    viewerDirectorId: directorId,
    authors: interviewAuthorsResult.data ?? [],
    reactions: interviewAnswerReactionsResult.error
      ? []
      : (interviewAnswerReactionsResult.data ?? []),
  });
  const likedResult = directorId
    ? await admin
        .from("cyclogazette_likes")
        .select("edition_id")
        .eq("edition_id", editionId)
        .eq("sporting_director_id", directorId)
        .maybeSingle()
    : { data: null };
  return {
    likeCount: likeCountResult.count ?? 0,
    likedByViewer: Boolean(likedResult.data),
    interviewReactions,
    comments: comments.map((comment) => ({
      id: comment.id,
      directorName:
        names.get(comment.sporting_director_id) ?? "Directeur Sportif",
      message: comment.message,
      createdAt: comment.created_at,
    })),
  };
}

function mapInterviewReactionStates({
  interviewIds,
  viewerDirectorId,
  authors,
  reactions,
}: {
  interviewIds: string[];
  viewerDirectorId: string | null;
  authors: InterviewAuthorRow[];
  reactions: InterviewAnswerReactionRow[];
}): CyclogazetteInterviewReactionStates {
  const authorByInterviewId = new Map(
    authors.map((interview) => [interview.id, interview]),
  );
  const states: CyclogazetteInterviewReactionStates = {};

  for (const interviewId of interviewIds) {
    const interview = authorByInterviewId.get(interviewId);
    if (!interview) continue;
    states[interviewId] = {
      canReact: Boolean(
        viewerDirectorId &&
          interview.status === "submitted" &&
          interview.sporting_director_id !== viewerDirectorId,
      ),
      answers: {},
    };
  }

  for (const row of reactions) {
    const state = states[row.interview_id];
    if (!state || !isCyclogazetteInterviewReactionEmoji(row.emoji)) continue;
    const summaries = state.answers[row.question_id] ?? [];
    const existing = summaries.find((summary) => summary.emoji === row.emoji);
    if (existing) {
      existing.count += 1;
      existing.reactedByViewer ||=
        row.sporting_director_id === viewerDirectorId;
      continue;
    }
    const summary: CyclogazetteAnswerReactionSummary = {
      emoji: row.emoji,
      count: 1,
      reactedByViewer: row.sporting_director_id === viewerDirectorId,
    };
    summaries.push(summary);
    state.answers[row.question_id] = summaries;
  }

  return states;
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(
    value,
  );
}

function deduplicateStories(items: PublicGameNewsItem[]) {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key =
      item.kind === "race_recap"
        ? item.id
        : `${item.href ?? item.title}:${item.kind}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function createSubtitle(content: CyclogazetteContent, dayNumber: number) {
  if (content.lead?.kind === "victory" || content.lead?.kind === "race_recap") {
    return content.lead.title;
  }
  if (content.mercatoStories.length > 0) return "Le mercato anime le peloton";
  if ((content.preRacePressConferences?.length ?? 0) > 0)
    return "Les directeurs sportifs annoncent la couleur";
  if (content.reactions.length > 0)
    return "Les directeurs sportifs prennent la parole";
  if (content.featureStories?.[0]) return content.featureStories[0].title;
  return `L’essentiel du peloton au jour ${dayNumber}`;
}

function selectReactionExcerpt(answers: PostRaceInterviewAnswer[]) {
  return (
    answers.find(
      (answer) =>
        answer.questionId.startsWith("rebound-") ||
        answer.questionId.startsWith("rivalry-"),
    ) ?? answers[0]
  );
}

function mapGazetteEdition(
  row: GazetteRow,
  seasonName: string,
): CyclogazetteEdition {
  return {
    id: row.id,
    issueNumber: row.issue_number,
    seasonName,
    dayNumber: row.season_days?.day_number ?? 1,
    issueDate: row.issue_date,
    title: repairCyclogazetteText(row.title),
    subtitle: repairCyclogazetteText(row.subtitle),
    publishedAt: row.published_at,
    content: normalizeGazetteContent(row.content, row.issue_date),
  };
}

function normalizeGazetteContent(
  value: unknown,
  issueDate: string,
): CyclogazetteContent {
  const content = repairCyclogazetteValue(
    value ?? {},
  ) as Partial<CyclogazetteContent>;
  const raceStories = Array.isArray(content.raceStories)
    ? content.raceStories
    : [];
  const raceHighlights = Array.isArray(content.raceHighlights)
    ? content.raceHighlights
    : [];
  const reactions = Array.isArray(content.reactions)
    ? content.reactions
      .filter((reaction) => !reaction.isEditorial)
      .map((reaction) => ({
        ...reaction,
        answers:
          Array.isArray(reaction.answers) && reaction.answers.length > 0
            ? reaction.answers
            : [
                {
                  questionId: `archive:${reaction.interviewId}`,
                  question: reaction.question,
                  answer: reaction.answer,
                },
              ],
      }))
    : [];
  const tourSummaries = Array.isArray(content.tourSummaries)
    ? selectLatestCyclogazetteTourSummaries(content.tourSummaries)
    : [];
  const mediaArticles = Array.isArray(content.mediaArticles)
    ? content.mediaArticles.map((article) => ({
        ...article,
        blocks: parseMediaCenterArticleBlocks(article.blocks) ?? undefined,
      }))
    : [];
  const featureStories = includeCyclingHollowTeaserStory(
    Array.isArray(content.featureStories) ? content.featureStories : [],
    issueDate,
    { includeScheduled: false },
  );
  const preRacePressConferences = Array.isArray(
    content.preRacePressConferences,
  )
    ? content.preRacePressConferences
    : [];

  return {
    lead: content.lead ?? null,
    raceStories,
    raceHighlights,
    mercatoStories: Array.isArray(content.mercatoStories)
      ? content.mercatoStories
      : [],
    reactions,
    preRacePressConferences,
    tourSummaries,
    mediaArticles,
    featureStories,
    nationsCupSpecial: content.nationsCupSpecial,
  };
}
