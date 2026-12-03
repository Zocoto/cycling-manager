import { getAuthenticatedUser } from "@/lib/supabase/authenticated-user";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { hasPrivateOwnerAccess } from "@/services/game-staff-access";

export async function GET(request: Request) {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await getAuthenticatedUser(supabase);
  if (error || !user) return new Response(null, { status: 401 });
  try {
    if (!(await hasPrivateOwnerAccess(supabase, user.email))) return new Response(null, { status: 404 });
  } catch {
    return new Response(null, { status: 503 });
  }
  const requestedDays = Number(new URL(request.url).searchParams.get("days") ?? 7);
  const days = Number.isFinite(requestedDays) ? Math.max(1, Math.min(14, Math.floor(requestedDays))) : 7;
  const result = await createSupabaseAdminClient().rpc("get_performance_summary", { p_days: days });
  if (result.error) return Response.json({ error: "Mesures indisponibles." }, { status: 503 });
  return Response.json({ days, samples: result.data }, { headers: { "Cache-Control": "private, no-store" } });
}
