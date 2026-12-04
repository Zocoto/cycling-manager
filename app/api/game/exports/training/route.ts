import { NextResponse } from "next/server";
import { getRequestLocale } from "@/lib/i18n/server";
import { getAuthenticatedUser } from "@/lib/supabase/authenticated-user";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getTeamTrainingExport } from "@/services/team-training-export";

const headers = { "Cache-Control": "private, no-store" };

export async function GET() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await getAuthenticatedUser(supabase);
  if (error || !user) return NextResponse.json({ error: "unauthenticated" }, { status: 401, headers });

  try {
    const locale = await getRequestLocale();
    const data = await getTeamTrainingExport(user.id, locale);
    if (!data) return NextResponse.json({ error: "team_unavailable" }, { status: 403, headers });

    return NextResponse.json(data, { headers });
  } catch {
    return NextResponse.json({ error: "export_unavailable" }, { status: 503, headers });
  }
}
