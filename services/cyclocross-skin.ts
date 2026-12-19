import "server-only";

import type { CxPilotData, CxSkin } from "@/lib/game/cyclocross-types";
import { compactDataCache } from "@/lib/performance/compact-data-cache";
import { createRiderAvatarDesign } from "@/lib/rider-avatar";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

type Avatar = {
  id: string;
  avatar_profile_key: string | null;
  avatar_seed: number | string | null;
  ratings?: { age: number }[];
};

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

const cachedSkin = compactDataCache(async (seasonId: string | null, ids: string[]) => {
  // The left join preserves the portrait even when this season's age is missing.
  const fields = "id, avatar_profile_key, avatar_seed";
  const query = createSupabaseAdminClient().from("riders")
    .select(seasonId ? fields + ", ratings:rider_season_ratings(age)" : fields)
    .in("id", ids);
  if (seasonId) query.eq("ratings.season_id", seasonId);
  const { data, error } = await query.returns<Avatar[]>();
  if (error) throw error;

  const colors: Record<string, CxSkin> = {};
  for (const row of data ?? []) {
    if (!ids.includes(row.id)) continue;
    const { skinTone, skinShadow } = createRiderAvatarDesign({
      profileKey: row.avatar_profile_key,
      seed: row.avatar_seed,
      fallbackKey: row.id,
      age: row.ratings?.[0]?.age,
    });
    colors[row.id] = { skinTone, skinShadow };
  }
  return colors;
}, ["cyclocross-skin-v1"], { revalidate: 180 });

/** Use only the authorised session's squad (practice) and registered riders. */
export async function loadCxSkin(pilot: CxPilotData): Promise<Record<string, CxSkin>> {
  const riders = new Set(pilot.roster.map(rider => rider.id));
  for (const race of pilot.races) for (const rider of race.riders) riders.add(rider.id);
  const ids = [...riders].filter(id => uuid.test(id)).sort();
  if (!ids.length) return {};
  const season = pilot.races[0]?.id.slice(0, 36);
  return cachedSkin(season && uuid.test(season) ? season : null, ids).catch(() => ({}));
}
