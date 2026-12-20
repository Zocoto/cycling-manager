import "server-only";

import { parseSeasonSixGalaContext, type SeasonSixGalaContext } from "@/lib/game/season-six-gala-registration-schema";
import type { createSupabaseServerClient } from "@/lib/supabase/server";

type Client = Awaited<ReturnType<typeof createSupabaseServerClient>>;

export async function getCurrentSeasonSixGalaContext(client: Client): Promise<SeasonSixGalaContext> {
  const { data, error } = await client.rpc("get_current_season_six_gala_context")
    .abortSignal(AbortSignal.timeout(8000));
  const context = error ? null : parseSeasonSixGalaContext(data);
  if (!context) throw new Error("Les inscriptions du gala sont temporairement indisponibles.");
  return context;
}
