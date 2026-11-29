import "server-only";

import { compactDataCache } from "@/lib/performance/compact-data-cache";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { DashboardNationsCupProgressEvent } from "@/lib/game/dashboard-nations-cup";

export type DashboardNationsCupLeader = {
  countryCode: string;
  countryName: string;
};

type LeaderRow = { country_code: string; country_name: string };

// Public, season-scoped data shared by every DS. Do not load the full Nations
// Cup overview (heats, startlists and riders) for five small flags.
export const getDashboardNationsCupLeaders = compactDataCache(
  async (seasonId: string): Promise<DashboardNationsCupLeader[]> => {
    const startedAt = performance.now();
    const { data, error } = await createSupabaseAdminClient()
      .rpc("get_national_federation_nations_cup_standings", { p_season_id: seasonId })
      .select("country_code,country_name,division,division_rank")
      .eq("division", 1)
      .order("division_rank", { ascending: true })
      .limit(5)
      .abortSignal(AbortSignal.timeout(2500));
    if (error) throw error;

    if (!Array.isArray(data)) throw new Error("Invalid Nations Cup leaders response");
    const countries = data
      .filter((country: unknown): country is LeaderRow => country !== null
        && typeof country === "object"
        && "country_code" in country && typeof country.country_code === "string"
        && /^[a-z]{2}$/i.test(country.country_code)
        && "country_name" in country && typeof country.country_name === "string")
      .map((country: LeaderRow) => ({
        countryCode: country.country_code.toLowerCase(),
        countryName: country.country_name,
      }));
    console.info("[dashboard-nc-flags] loaded", {
      seasonId, count: countries.length, countries: countries.map((country) => country.countryCode),
      elapsedMs: Math.round(performance.now() - startedAt),
    });
    return countries;
  },
  ["dashboard-nations-cup-leaders-v2"],
  { revalidate: 120 },
);

// Five aggregate rows only, shared between all offices. This must never fetch
// startlists, rider identities or the complete Nations Cup overview.
export const getDashboardNationsCupProgress = compactDataCache(
  async (seasonId: string): Promise<DashboardNationsCupProgressEvent[]> => {
    const { data, error } = await createSupabaseAdminClient()
      .rpc("get_nations_cup_event_progress", { p_season_id: seasonId })
      .select("slot_key,departure_at,status")
      .abortSignal(AbortSignal.timeout(2500));
    if (error) throw error;
    if (!Array.isArray(data)) throw new Error("Invalid Nations Cup progress response");
    return data.map((event: { slot_key: string; departure_at: string | null; status: string }) => ({
      slotKey: event.slot_key, departureAt: event.departure_at, status: event.status,
    }));
  },
  ["dashboard-nations-cup-progress-v1"],
  { revalidate: 120, tags: ["nations-cup"] },
);
