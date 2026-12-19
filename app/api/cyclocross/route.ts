import { canAccessCyclocross } from "@/lib/game/cyclocross-access";
import { getAuthenticatedUser } from "@/lib/supabase/authenticated-user";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { CxError, getCxPilot, parseCxRequest } from "@/services/cyclocross";

function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store, max-age=0" } });
}

async function handle(request?: Request) {
  try {
    const { data: { user }, error } = await getAuthenticatedUser(await createSupabaseServerClient());
    if (error || !user || !canAccessCyclocross(user.id)) return reply({ error: "Introuvable." }, 404);
    if (!request) return reply(await getCxPilot(user.id));
    if (request.headers.get("origin") !== new URL(request.url).origin ||
        request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
      return reply({ error: "Requête refusée." }, 403);
    }
    if (Number(request.headers.get("content-length")) > 2048) return reply({ error: "Requête trop longue." }, 413);
    const intent = parseCxRequest(await request.json().catch(() => null));
    return reply(await getCxPilot(user.id, intent));
  } catch (error) {
    if (error instanceof CxError) return reply({ error: error.message }, error.status);
    console.error("[CX] Échec du chargement", error instanceof Error ? error.message : "unknown");
    return reply({ error: "Le cyclocross est momentanément indisponible." }, 503);
  }
}

export function GET() { return handle(); }
export function POST(request: Request) { return handle(request); }
