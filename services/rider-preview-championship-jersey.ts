import "server-only";

import { compactDataCache } from "@/lib/performance/compact-data-cache";
import { FREE_AGENT_RIDER_JERSEY, type RiderJerseyAppearance } from "@/lib/rider-jersey";
import { resolveRiderChampionshipJersey } from "@/lib/rider-championship-jersey";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getActiveChampionshipTitlesForRiders } from "@/services/rider-championship-titles";

const loadCachedChampionshipJerseys = compactDataCache(
  async (riderIds: string[]): Promise<Record<string, RiderJerseyAppearance>> => {
    const titles = await getActiveChampionshipTitlesForRiders(createSupabaseAdminClient(), riderIds);
    const jerseys: Record<string, RiderJerseyAppearance> = {};
    for (const riderId of riderIds) {
      const jersey = resolveRiderChampionshipJersey({
        fallbackJersey: FREE_AGENT_RIDER_JERSEY,
        nationalTitle: titles.national.get(riderId),
        continentalTitle: titles.continental.get(riderId),
        worldTitle: titles.world.get(riderId),
        quadrennialTitle: titles.quadrennial.get(riderId),
      });
      if (jersey.status !== "free-agent") jerseys[riderId] = jersey;
    }
    return jerseys;
  },
  ["rider-preview-championship-jerseys-v1"],
  { revalidate: 60, tags: ["national-federation-jerseys"] },
);

/** Public cosmetic metadata only: no viewer-specific scouting values enter this cache. */
export function getRiderChampionshipJerseyOverrides(riderIds: readonly string[]) {
  const ids = [...new Set(riderIds.filter(Boolean))].sort();
  return ids.length ? loadCachedChampionshipJerseys(ids) : Promise.resolve({} as Record<string, RiderJerseyAppearance>);
}
