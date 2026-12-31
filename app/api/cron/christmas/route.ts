import { isAuthorizedCronRequest } from "@/lib/security/cron-authorization";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { CHRISTMAS_ENDS_AT } from "@/lib/game/christmas-event";

export const maxDuration = 30;

// The first transaction freezes the ranking. The following ones each settle
// at most 50 contributors. Commit separately so retries resume at the next lot.
const MAX_TRANSACTIONS = 4;
const GRACE_END = Date.parse(CHRISTMAS_ENDS_AT) + 5 * 60_000;

export async function GET(request: Request) {
  if (!isAuthorizedCronRequest(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  if ((process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production") || Date.now() < GRACE_END) {
    return Response.json({ skipped: true });
  }

  const admin = createSupabaseAdminClient();
  const deadline = Date.now() + 20_000;
  let processed = 0;
  let failed = 0;
  let snapshotFrozen = false;
  let retryAfterSeconds: number | null = null;
  for (let attempt = 1; ; attempt++) {
    const { data, error } = await admin.rpc("settle_christmas_event");
    if (error || !data) {
      console.error("Christmas settlement failed", error);
      return Response.json({ error: "Settlement unavailable", processed, failed }, { status: 500 });
    }

    snapshotFrozen ||= data.snapshotFrozen === true;
    processed += data.processed ?? 0;
    failed += data.failed ?? 0;
    retryAfterSeconds = data.retryAfterSeconds ?? retryAfterSeconds;
    // Busy, already complete, or only locked / cooling-down recipients remain.
    // Let the next cron retry instead of repeatedly calling an idle database.
    const progress = data.snapshotFrozen || data.processed > 0;
    if (data.finalSettled || !progress || attempt === MAX_TRANSACTIONS || Date.now() >= deadline) {
      if (failed) console.warn("Christmas rewards awaiting retry", { failed, retryAfterSeconds });
      return Response.json({ ...data, snapshotFrozen, processed, failed, retryAfterSeconds });
    }
  }
}
