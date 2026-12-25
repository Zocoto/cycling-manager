import "server-only";

import type { NameDrawContext } from "@/lib/rider-names/generate-rider-identities";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

type RecentName = { country_id: string; first_name: string; last_name: string };

/** Generation must still work when the optional history read is unavailable. */
export async function loadNameDrawContexts(
  countries: readonly { id: string; iso_alpha2: string }[],
  admin?: ReturnType<typeof createSupabaseAdminClient>,
) {
  const contexts = new Map<string, NameDrawContext>();
  for (const country of countries) {
    contexts.set(country.id, { countryCode: country.iso_alpha2, recent: [] });
  }
  if (!contexts.size) return contexts;
  try {
    const result = await (admin ?? createSupabaseAdminClient())
      .rpc("get_recent_generated_names", { p_country_ids: [...contexts.keys()] })
      .abortSignal(AbortSignal.timeout(1800))
      .returns<RecentName[]>();
    if (result.error) throw result.error;
    if (!Array.isArray(result.data)) throw new Error("Invalid name history");
    for (const row of result.data) contexts.get(row.country_id)?.recent.push(row);
  } catch {
    console.warn("recent_generated_names_unavailable");
  }
  return contexts;
}
