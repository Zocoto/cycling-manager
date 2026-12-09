import "server-only";

import { collectChunkedPaginatedRows } from "@/lib/supabase/pagination";
import type { createSupabaseServerClient } from "@/lib/supabase/server";

type SupabaseServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

type EligibleChampionshipJersey = {
  rider_id: string;
  country_id: string | null;
  championship_type: string;
};

export function getEligibleChampionshipJerseyRows(
  supabase: SupabaseServerClient,
  riderIds: readonly string[],
  championshipTypes: readonly string[],
) {
  const uniqueRiderIds = [...new Set(riderIds.filter(Boolean))];
  const requestedTypes = [...championshipTypes];

  return collectChunkedPaginatedRows<EligibleChampionshipJersey, { message: string }, string>({
    values: uniqueRiderIds,
    chunkSize: 100,
    maxConcurrency: 4,
    fetchPage: async (riderIdChunk, from, to) => {
      const { data, error } = await supabase.rpc("get_active_rider_championship_jerseys", {
        p_rider_ids: riderIdChunk,
        p_championship_types: requestedTypes,
      }).range(from, to);
      return { data, error };
    },
  });
}
