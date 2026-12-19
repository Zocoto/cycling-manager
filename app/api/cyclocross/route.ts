import { canAccessCyclocross } from "@/lib/game/cyclocross-access";
import { getAuthenticatedUser } from "@/lib/supabase/authenticated-user";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { acknowledgeCxOrders, CxError, getCxFrame, getCxPilot, parseCxRequest } from "@/services/cyclocross";
import { loadCxKits } from "@/services/cyclocross-kits";
import { loadCxSkin } from "@/services/cyclocross-skin";

function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store, max-age=0" } });
}

async function handle(request: Request, read: boolean) {
  try {
    const { data: { user }, error } = await getAuthenticatedUser(await createSupabaseServerClient());
    if (error || !user || !canAccessCyclocross(user.id)) return reply({ error: "Introuvable." }, 404);
    if (read) {
      const raceId = request.headers.get("X-CX-Race");
      if (raceId) return reply(await getCxFrame(user.id, raceId));
      const pilot = await getCxPilot(user.id);
      if (request.headers.get("X-CX-Kits") !== "1") return reply(pilot);
      const [kits, skins] = await Promise.all([loadCxKits(pilot), loadCxSkin(pilot)]);
      return reply({ ...pilot, kits, skins });
    }
    if (request.headers.get("origin") !== new URL(request.url).origin ||
        request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
      return reply({ error: "Requête refusée." }, 403);
    }
    if (Number(request.headers.get("content-length")) > 2048) return reply({ error: "Requête trop longue." }, 413);
    const intent = parseCxRequest(await request.json().catch(() => null));
    if (intent.kind === "orders" && request.headers.get("X-CX-Compact") === "1") {
      return reply(await acknowledgeCxOrders(user.id, intent));
    }
    return reply(await getCxPilot(user.id, intent));
  } catch (error) {
    if (error instanceof CxError) return reply({ error: error.message }, error.status);
    console.error("[CX] Échec du chargement", error instanceof Error ? error.message : "unknown");
    return reply({ error: "Le cyclocross est momentanément indisponible." }, 503);
  }
}

export function GET(request: Request) {
  return handle(request, true);
}
export function POST(request: Request) { return handle(request, false); }
