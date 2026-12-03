import { isAllowedWebPushEndpoint } from "@/lib/security/web-push-endpoint";
import { getAuthenticatedUser } from "@/lib/supabase/authenticated-user";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type PushSubscriptionRequest = {
  endpoint?: unknown;
  keys?: {
    p256dh?: unknown;
    auth?: unknown;
  };
};

export async function POST(request: Request) {
  if (!hasTrustedOrigin(request)) {
    return Response.json({ error: "Origine de la requête refusée." }, { status: 403 });
  }
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } =
    await getAuthenticatedUser(supabase);
  if (authError || !user) {
    return Response.json({ error: "Authentification requise." }, { status: 401 });
  }

  const payload = await readJson(request);
  const subscription = parseSubscription(payload);
  if (!subscription) {
    return Response.json({ error: "Abonnement push invalide." }, { status: 400 });
  }

  const result = await supabase.rpc("upsert_current_push_subscription", {
    p_endpoint: subscription.endpoint,
    p_p256dh: subscription.p256dh,
    p_auth: subscription.auth,
    p_user_agent: request.headers.get("user-agent"),
  });
  if (result.error) {
    if (result.error.code === "PT429") {
      return Response.json({ error: "Limite de 12 appareils actifs atteinte pour les notifications." }, { status: 429 });
    }
    return Response.json({ error: "Abonnement push invalide." }, { status: 400 });
  }

  return Response.json({ enabled: true });
}

export async function DELETE(request: Request) {
  if (!hasTrustedOrigin(request)) {
    return Response.json({ error: "Origine de la requête refusée." }, { status: 403 });
  }
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } =
    await getAuthenticatedUser(supabase);
  if (authError || !user) {
    return Response.json({ error: "Authentification requise." }, { status: 401 });
  }

  const payload = await readJson(request);
  const endpoint =
    payload && typeof payload === "object" && "endpoint" in payload
      ? (payload as { endpoint?: unknown }).endpoint
      : null;
  if (
    typeof endpoint !== "string"
    || !endpoint.startsWith("https://")
    || endpoint.length > 2048
  ) {
    return Response.json({ error: "Abonnement push invalide." }, { status: 400 });
  }

  const result = await supabase.rpc("disable_current_push_subscription", {
    p_endpoint: endpoint,
  });
  if (result.error) {
    return Response.json({ error: "Abonnement push invalide." }, { status: 400 });
  }

  return Response.json({ enabled: false });
}

async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

function hasTrustedOrigin(request: Request) {
  return request.headers.get("origin") === new URL(request.url).origin &&
    request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() === "application/json";
}

function parseSubscription(payload: unknown) {
  if (!payload || typeof payload !== "object") return null;
  const candidate = payload as PushSubscriptionRequest;
  if (
    !isAllowedWebPushEndpoint(candidate.endpoint)
    || !candidate.keys
    || typeof candidate.keys.p256dh !== "string"
    || candidate.keys.p256dh.length > 512
    || typeof candidate.keys.auth !== "string"
    || candidate.keys.auth.length > 256
  ) {
    return null;
  }

  return {
    endpoint: candidate.endpoint,
    p256dh: candidate.keys.p256dh,
    auth: candidate.keys.auth,
  };
}
