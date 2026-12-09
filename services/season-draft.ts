import "server-only";
import type { SeasonDraftView } from "@/lib/game/season-draft";
import type { createSupabaseServerClient } from "@/lib/supabase/server";
import { getRiderChampionshipJerseyOverrides } from "@/services/rider-preview-championship-jersey";

export async function getSeasonDraftView(supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>, full = true) {
  const { data, error } = await supabase.rpc("get_season_draft_view", { p_full: full }).abortSignal(AbortSignal.timeout(4000));
  if (error) throw new Error("Impossible de charger la draft : " + error.message);
  const view = data as SeasonDraftView;
  // The lightweight live-status poll carries no portraits and does no title work.
  if (!full || !view?.riders?.length) return view;
  const jerseys = await getRiderChampionshipJerseyOverrides(view.riders.map((rider) => rider.id)).catch(() => null);
  return jerseys ? { ...view, riders: view.riders.map((rider) => ({ ...rider, championshipJersey: jerseys[rider.id] ?? null })) } : view;
}
