import "server-only";

import type { SeasonAwardKey } from "@/lib/game/season-awards";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type SupabaseServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

type SeasonAwardRow = {
  id: string;
  season_id: string;
  award_key: SeasonAward["key"];
  title: string;
  description: string;
  recipient_type: SeasonAward["recipientType"];
  rider_id: string | null;
  academy_rider_id: string | null;
  team_id: string | null;
  sporting_director_id: string | null;
  recipient_name: string;
  team_name: string | null;
  stat_value: number | string | null;
  stat_label: string | null;
  metadata?: unknown;
  awarded_at: string;
  seasons: { name: string; game_year: number } | null;
};

type SeasonAwardCommentContextRow = {
  award_id: string;
  winner_comment: string | null;
  can_comment: boolean;
};

export type SeasonAward = {
  id: string;
  seasonId: string;
  seasonName: string;
  gameYear: number;
  key: SeasonAwardKey;
  title: string;
  description: string;
  recipientType: "rider" | "junior_rider" | "team" | "director";
  riderId: string | null;
  academyRiderId: string | null;
  teamId: string | null;
  sportingDirectorId: string | null;
  recipientName: string;
  teamName: string | null;
  statValue: number | null;
  statLabel: string | null;
  metadata?: SeasonAwardMetadata;
  awardedAt: string;
  winnerComment?: string | null;
  canViewerComment?: boolean;
};

export type SeasonAwardMetadata = {
  detail?: string;
  article?: { id: string; title: string; editionId: string };
  podium?: Array<{
    rank: 2 | 3;
    recipientName: string;
    statValue: number;
    detail?: string;
  }>;
};

export async function getSeasonAwards(
  supabase: SupabaseServerClient,
): Promise<SeasonAward[]> {
  const [{ data, error }, commentContextResult] = await Promise.all([
    supabase
      .from("season_awards")
      .select("id, season_id, award_key, title, description, recipient_type, rider_id, academy_rider_id, team_id, sporting_director_id, recipient_name, team_name, stat_value, stat_label, awarded_at, seasons (name, game_year), metadata")
      .order("awarded_at", { ascending: false })
      .returns<SeasonAwardRow[]>(),
    supabase
      .rpc("get_season_award_comment_context"),
  ]);
  if (error) throw new Error(`Impossible de charger les awards : ${error.message}`);
  if (commentContextResult.error) {
    throw new Error(
      `Impossible de charger les commentaires des awards : ${commentContextResult.error.message}`,
    );
  }
  const commentContexts =
    (commentContextResult.data as unknown as SeasonAwardCommentContextRow[] | null)
    ?? [];
  const contextByAwardId = new Map(
    commentContexts.map((context) => [
      context.award_id,
      context,
    ]),
  );
  return (data ?? []).map((row) => {
    const context = contextByAwardId.get(row.id);
    return {
      ...mapSeasonAwardRow(row),
      winnerComment: context?.winner_comment ?? null,
      canViewerComment: context?.can_comment ?? false,
    };
  });
}

export async function getSportingDirectorSeasonAwards(
  supabase: SupabaseServerClient,
  sportingDirectorId: string,
): Promise<SeasonAward[]> {
  const { data, error } = await supabase
    .from("season_awards")
    .select("id, season_id, award_key, title, description, recipient_type, rider_id, academy_rider_id, team_id, sporting_director_id, recipient_name, team_name, stat_value, stat_label, awarded_at, seasons (name, game_year), metadata")
    .eq("sporting_director_id", sportingDirectorId)
    .order("awarded_at", { ascending: false })
    .returns<SeasonAwardRow[]>();

  if (error) {
    throw new Error(`Impossible de charger les awards du Directeur Sportif : ${error.message}`);
  }

  return (data ?? []).map(mapSeasonAwardRow);
}

function mapSeasonAwardRow(row: SeasonAwardRow): SeasonAward {
  return {
    id: row.id,
    seasonId: row.season_id,
    seasonName: row.seasons?.name ?? "Saison",
    gameYear: row.seasons?.game_year ?? 0,
    key: row.award_key,
    title: row.title,
    description: row.description,
    recipientType: row.recipient_type,
    riderId: row.rider_id,
    academyRiderId: row.academy_rider_id,
    teamId: row.team_id,
    sportingDirectorId: row.sporting_director_id,
    recipientName: row.recipient_name,
    teamName: row.team_name,
    statValue: row.stat_value === null ? null : Number(row.stat_value),
    statLabel: row.stat_label,
    metadata: readSeasonAwardMetadata(row.metadata),
    awardedAt: row.awarded_at,
  };
}

function readSeasonAwardMetadata(value: unknown): SeasonAwardMetadata | undefined {
  if (!isRecord(value)) return;
  const { article, detail, podium } = value;
  const places = Array.isArray(podium)
    ? podium.filter(isPodiumPlace).sort((left, right) => left.rank - right.rank)
    : [];

  return {
    detail: typeof detail === "string" ? detail : undefined,
    article:
      isRecord(article) &&
      typeof article.id === "string" &&
      typeof article.title === "string" &&
      typeof article.editionId === "string"
        ? { id: article.id, title: article.title, editionId: article.editionId }
        : undefined,
    podium: places.length > 0 ? places : undefined,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPodiumPlace(
  place: unknown,
): place is NonNullable<SeasonAwardMetadata["podium"]>[number] {
  return (
    isRecord(place) &&
    (place.rank === 2 || place.rank === 3) &&
    typeof place.recipientName === "string" &&
    typeof place.statValue === "number" &&
    Number.isFinite(place.statValue) &&
    (place.detail === undefined || typeof place.detail === "string")
  );
}
