import "server-only";

import { notFound, redirect } from "next/navigation";

import type { createSupabaseServerClient } from "@/lib/supabase/server";

type Client = Awaited<ReturnType<typeof createSupabaseServerClient>>;

// Only run for a missing current edition or an already identified retired race.
// The stage constraint keeps invalid stage links from opening unrelated results.
export async function getDiscontinuedRaceYears(supabase: Client, slug: string, stageNumber?: number) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return [];
  if (stageNumber !== undefined && (!Number.isSafeInteger(stageNumber) || stageNumber < 1)) return [];
  let query = supabase
    .from("race_editions")
    .select("race:races!inner(slug,status), season:seasons!inner(game_year)" +
      (stageNumber === undefined ? "" : ", stages!inner(stage_number)"))
    .eq("race.slug", slug)
    .eq("race.status", "discontinued")
    .eq("status", "completed");
  if (stageNumber !== undefined) query = query.eq("stages.stage_number", stageNumber);
  const { data, error } = await query.returns<{ season: { game_year: number } }[]>();
  if (error) throw new Error(`Impossible de charger les éditions archivées : ${error.message}`);
  return (data ?? []).map(({ season }) => season.game_year).sort((a, b) => b - a);
}

export async function redirectToDiscontinuedRaceArchive(
  supabase: Client, slug: string, stageNumber?: number,
): Promise<never> {
  const [year] = await getDiscontinuedRaceYears(supabase, slug, stageNumber);
  if (!year) notFound();
  redirect(`/jeu/courses/${slug}/historique/${year}`);
}
