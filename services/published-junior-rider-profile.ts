import "server-only";

import type { createSupabaseServerClient } from "@/lib/supabase/server";

type SupabaseServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

type PublishedJuniorResultRow = {
  id: string;
  race_edition_id: string;
  rider_name: string;
  team_name: string;
  country_code: string;
  result_scope: "general" | "stage";
  rank: number;
  elapsed_time_seconds: number;
  gap_to_winner_seconds: number;
  edition: { name: string; status: string; race_format: "one_day" | "stage_race"; season: { name: string } };
  stage: { name: string } | null;
};

export type PublishedJuniorRiderProfile = {
  riderName: string;
  countryCode: string;
  teamName: string;
  results: {
    id: string;
    raceName: string;
    seasonName: string;
    scope: PublishedJuniorResultRow["result_scope"];
    stageName: string | null;
    rank: number;
    elapsedTimeSeconds: number;
    gapToWinnerSeconds: number;
  }[];
};

/** Use published snapshots only. A junior with results may never have joined a DevTeam. */
export async function getPublishedJuniorRiderProfile(
  supabase: SupabaseServerClient,
  academyRiderId: string,
): Promise<PublishedJuniorRiderProfile | null> {
  const { data: rows, error } = await supabase
    .from("development_race_results")
    .select(`
      id, race_edition_id, rider_name, team_name, country_code, result_scope, rank,
      elapsed_time_seconds, gap_to_winner_seconds,
      edition:development_race_editions!inner(name, status, race_format, season:seasons!inner(name)),
      stage:development_race_stages(name)
    `)
    .eq("academy_rider_id", academyRiderId)
    .in("edition.status", ["planned", "completed"])
    .in("edition.season.status", ["active", "completed"])
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(100)
    .returns<PublishedJuniorResultRow[]>();
  if (error) throw new Error(`Impossible de charger le palmarès junior : ${error.message}`);

  // Like the results panel, a persisted stage result marks a published stage,
  // including when the overall classification of its tour is still pending.
  const publishedRows = (rows ?? []).filter((row) => row.result_scope === "stage"
    ? row.stage !== null
    : row.edition.status === "completed");
  const completedOneDayEditions = new Set(publishedRows.flatMap((row) =>
    row.result_scope === "general" && row.edition.race_format === "one_day" ? [row.race_edition_id] : [],
  ));
  const displayedRows = publishedRows.filter((row) =>
    row.result_scope === "general" || !completedOneDayEditions.has(row.race_edition_id),
  );
  const newest = displayedRows[0];
  if (!newest) return null;

  return {
    riderName: newest.rider_name,
    countryCode: newest.country_code,
    teamName: newest.team_name,
    results: displayedRows.map((row) => ({
      id: row.id,
      raceName: row.edition.name,
      seasonName: row.edition.season.name,
      scope: row.result_scope,
      stageName: row.stage?.name ?? null,
      rank: row.rank,
      elapsedTimeSeconds: row.elapsed_time_seconds,
      gapToWinnerSeconds: row.gap_to_winner_seconds,
    })),
  };
}
