import "server-only";

import type { createSupabaseServerClient } from "@/lib/supabase/server";

type RosterArbitrationState = {
  overflowCount: number;
  eligibleRiderIds: string[];
};

export async function getCurrentRosterArbitration(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  signal = AbortSignal.timeout(3000),
): Promise<RosterArbitrationState | null> {
  try {
    const { data, error } = await supabase
      .rpc("get_current_team_roster_arbitration")
      .abortSignal(signal);
    if (error) {
      console.warn("roster_arbitration_unavailable", { code: error.code });
      return null;
    }

    const state = data as Partial<RosterArbitrationState> | null;
    if (
      typeof state?.overflowCount !== "number" ||
      !Number.isSafeInteger(state.overflowCount) ||
      state.overflowCount <= 0 ||
      !Array.isArray(state.eligibleRiderIds)
    ) return null;

    return {
      overflowCount: state.overflowCount,
      eligibleRiderIds: state.eligibleRiderIds.filter((id) => typeof id === "string"),
    };
  } catch {
    console.warn("roster_arbitration_unavailable");
    return null;
  }
}
