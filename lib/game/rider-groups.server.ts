import "server-only";

import { cache } from "react";
import type { RiderGroup } from "@/lib/game/rider-groups";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type RiderGroupRow = { id: string; name: string; rider_ids: string[] };

export const getCurrentRiderGroups = cache(async (): Promise<RiderGroup[]> => {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("get_current_team_rider_groups");

  if (error) {
    console.error("Could not load team rider groups", error.code);
    throw new Error("Could not load team rider groups");
  }

  return ((data ?? []) as RiderGroupRow[]).map(({ id, name, rider_ids }) => ({ id, name, riderIds: rider_ids }));
});
