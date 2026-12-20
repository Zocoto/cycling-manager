import "server-only";

import type { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  getViewerRiderIdsByEdition,
  resolveRaceViewerTeamId,
  type CalendarRiderOwnership,
} from "@/lib/game/race-viewer-riders";

type SupabaseServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

/** Optional view metadata only: never block the race if this lookup fails. */
export async function loadViewerNationalRaceRiderIds(
  supabase: SupabaseServerClient,
  viewerTeamId: string | null,
  engagedRiderIds: readonly string[],
): Promise<ReadonlySet<string>> {
  if (!viewerTeamId || engagedRiderIds.length === 0) return new Set();

  try {
    const signal = AbortSignal.timeout(1_000);
    const result = await supabase
      .rpc("get_my_active_race_rider_ids", { p_team_id: viewerTeamId })
      .select("rider_id")
      .abortSignal(signal)
      .returns<Array<{ rider_id: string }>>();
    signal.throwIfAborted();
    if (result.error) throw result.error;
    if (!Array.isArray(result.data)) throw new TypeError("Invalid club roster response");
    const engaged = new Set(engagedRiderIds);
    return new Set(result.data.map((row) => row.rider_id).filter((id) => engaged.has(id)));
  } catch {
    console.warn("Optional federation rider ownership unavailable; keeping the default list order.");
    return new Set();
  }
}

/** Starts while the calendar loads other enrichments; never changes simulation data. */
export async function loadViewerRaceRiderIdsByEdition(
  supabase: SupabaseServerClient,
  viewerTeamId: string | null | Promise<string | null>,
  rows: readonly CalendarRiderOwnership[],
  nationalEditionIds: ReadonlySet<string>,
): Promise<Map<string, string[]> | null> {
  const teamId = await resolveRaceViewerTeamId(viewerTeamId);
  if (!teamId) return null;

  const nationalRiderIds = await loadViewerNationalRaceRiderIds(
    supabase,
    teamId,
    rows.filter((row) => nationalEditionIds.has(row.race_edition_id))
      .map((row) => row.rider_id)
      .filter(Boolean),
  );
  return getViewerRiderIdsByEdition(rows, teamId, {
    editionIds: nationalEditionIds,
    riderIds: nationalRiderIds,
  });
}
