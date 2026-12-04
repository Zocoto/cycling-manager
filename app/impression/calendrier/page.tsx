import "flag-icons/css/flag-icons.min.css";

import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { CalendarPrintDocument } from "@/components/game/calendar-print-document";
import { buildCalendarExportModel, parseCalendarPrintFilters, type CalendarExportModel } from "@/lib/game/calendar-export";
import { annotateSponsorCalendar } from "@/lib/game/sponsor-project";
import { getRequestLocale } from "@/lib/i18n/server";
import { getAuthenticatedUser } from "@/lib/supabase/authenticated-user";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getGameHeaderData } from "@/services/game-header-data";
import { getActiveSeasonRaceCalendar } from "@/services/race-calendar";
import { getTeamSponsorProject } from "@/services/sponsor-project";

export const metadata: Metadata = {
  title: "Calendrier – Impression",
  robots: { index: false, follow: false },
};

export default async function CalendarPrintPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await getAuthenticatedUser(supabase);
  if (error || !user) redirect("/connexion");

  const [locale, params] = await Promise.all([getRequestLocale(), searchParams]);
  const filters = parseCalendarPrintFilters(params);
  const now = new Date();
  let model: CalendarExportModel;

  try {
    const [calendar, sponsorProject, reputation] = await Promise.all([
      getActiveSeasonRaceCalendar(supabase, now, {
        includeEngagedRiders: false,
        includeJuniorChampionships: false,
        includeSimulationEnhancements: false,
        includeStageSegments: false,
        includeSecondarySponsorObjectives: true,
      }),
      getGameHeaderData(supabase, user.id).then((header) =>
        header.teamSponsorIdentity ? getTeamSponsorProject(header.teamId) : null),
      filters.scope === "team"
        ? supabase.from("sporting_directors").select("reputation_points")
          .eq("auth_user_id", user.id).maybeSingle<{ reputation_points: number | null }>()
        : Promise.resolve(null),
    ]);
    if (!calendar) throw new Error("Active season calendar unavailable");
    if (reputation?.error) throw reputation.error;

    model = buildCalendarExportModel({
      calendar: annotateSponsorCalendar(calendar, sponsorProject),
      filters, locale, now,
      reputationPoints: reputation?.data?.reputation_points ?? 0,
    });
  } catch (calendarError) {
    console.error("Impossible de préparer l’impression du calendrier.", calendarError);
    return (
      <main className="mx-auto max-w-3xl p-8 text-[#082A2A]">
        <h1 className="text-xl font-black">
          {locale === "fr" ? "Le calendrier n’a pas pu être chargé." : "The calendar could not be loaded."}
        </h1>
        <Link href="/jeu/calendrier" className="mt-4 inline-block underline">
          {locale === "fr" ? "Retour au calendrier" : "Back to calendar"}
        </Link>
      </main>
    );
  }

  return <CalendarPrintDocument model={model} />;
}
