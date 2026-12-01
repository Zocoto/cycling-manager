import type { SupabaseClient } from "@supabase/supabase-js";
import { collectChunkedPaginatedRows } from "@/lib/supabase/pagination";

/** Load the requested elapsed days completely, including large end-of-season rosters. */
export function loadRiderConditionHistory<T>(
  admin: SupabaseClient,
  riderIds: string[],
  seasonDayIds: string[],
): Promise<{ data: T[]; error: { message: string } | null }> {
  const days = [...new Set(seasonDayIds)];
  if (riderIds.length === 0 || days.length === 0) {
    return Promise.resolve({ data: [], error: null });
  }

  return collectChunkedPaginatedRows<T, { message: string }, string>({
    values: [...new Set(riderIds)],
    chunkSize: 100,
    pageSize: 1_000,
    maxConcurrency: 2,
    fetchPage: async (chunk, from, to) => admin
      .from("rider_condition_states")
      .select("rider_id, season_day_id, form, fatigue, morale, updated_at")
      .in("rider_id", chunk)
      .in("season_day_id", days)
      // The rider/day pair is unique and stable while form values are updated.
      .order("rider_id")
      .order("season_day_id")
      .range(from, to)
      .returns<T[]>(),
  });
}
