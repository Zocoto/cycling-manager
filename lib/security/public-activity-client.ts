import "server-only";

import { createHmac } from "node:crypto";
import { isIP } from "node:net";

export function hashPublicActivityClient(
  headers: Headers,
  purpose: "presence" | "web-vitals",
): string {
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!secret) throw new Error("Missing public activity HMAC key.");

  const vercelIp = process.env.VERCEL === "1"
    ? (headers.get("x-vercel-forwarded-for") ?? headers.get("x-forwarded-for"))?.trim()
    : undefined;
  // Missing or malformed trusted metadata shares a single budget.
  const client = vercelIp && isIP(vercelIp) ? vercelIp.toLowerCase() : "unidentified";

  return createHmac("sha256", secret)
    .update(`cyclostratege:public-activity:${purpose}\0${client}`)
    .digest("hex");
}
