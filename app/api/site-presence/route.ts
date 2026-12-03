import { NextRequest, NextResponse } from "next/server";
import { hashPublicActivityClient } from "@/lib/security/public-activity-client";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
const COOKIE = "cs-online-browser";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin !== request.nextUrl.origin) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }
  if (/bot|crawler|spider|headless/i.test(request.headers.get("user-agent") ?? "")) {
    return new NextResponse(null, { status: 204 });
  }
  const storedId = request.cookies.get(COOKIE)?.value;
  const browserId = storedId && UUID.test(storedId) ? storedId : crypto.randomUUID();
  const supabase = await createSupabaseServerClient();
  const { data: claims, error: claimsError } = await supabase.auth.getClaims();
  const userId = claims?.claims.sub;
  const { data, error } = await createSupabaseAdminClient().rpc("record_protected_site_browser_presence", {
    p_browser_id: browserId,
    p_auth_user_id: !claimsError && userId && UUID.test(userId) ? userId : null,
    p_client_hash: hashPublicActivityClient(request.headers, "presence"),
  }).abortSignal(AbortSignal.timeout(3_000));
  if (error) {
    return NextResponse.json({ error: "Presence unavailable" }, {
      status: 503, headers: { "Cache-Control": "no-store" },
    });
  }
  if (data === null) {
    return NextResponse.json({ error: "Presence rate limit reached" }, {
      status: 429, headers: { "Cache-Control": "no-store", "Retry-After": "60" },
    });
  }
  const response = NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  if (browserId !== storedId) {
    response.cookies.set(COOKIE, browserId, {
      httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:",
      path: "/", maxAge: 86400,
    });
  }
  return response;
}
