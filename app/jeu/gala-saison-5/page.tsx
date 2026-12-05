import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { SeasonFiveGalaPreview } from "@/components/game/season-five-gala-preview";
import { SeasonFiveGalaResults } from "@/components/game/season-five-gala-results";
import { SEASON_FIVE_GALA } from "@/lib/game/season-five-gala";
import { getAuthenticatedUser } from "@/lib/supabase/authenticated-user";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentSeasonFiveGalaContext } from "@/services/season-five-gala-registration";
import { getSeasonFiveGalaPublicStartlists } from "@/services/season-five-gala-public-startlists";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Le Gala des Lumières · Résultats et replay",
  description: "Les classements des six épreuves du Gala des Lumières et le replay de Gouille.",
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
};

export default async function SeasonFiveGalaPage({ searchParams }: {
  searchParams?: Promise<{ vue?: string | string[] }>;
} = {}) {
  const showProgram = (await searchParams)?.vue === "programme";
  const session = await createSupabaseServerClient()
    .then(async client => ({ client, authentication: await getAuthenticatedUser(client) }))
    .catch(() => null);
  const authentication = session?.authentication;
  if (authentication?.error || !authentication?.data.user) {
    const returnTo = showProgram ? `${SEASON_FIVE_GALA.route}?vue=programme` : SEASON_FIVE_GALA.route;
    redirect(`/connexion?returnTo=${encodeURIComponent(returnTo)}`);
  }

  if (!showProgram) return <SeasonFiveGalaResults />;

  // Personal editing data and public saved lineups load independently in parallel.
  // Neither read mutates registrations or adds polling or per-team requests.
  const [context, startlists] = await Promise.all([
    getCurrentSeasonFiveGalaContext(session!.client).catch(() => ({
      unavailable: true, isOpen: false, closesAt: SEASON_FIVE_GALA.registrationClosesAt,
      team: null, program: null, selections: {}, riders: [],
    })),
    getSeasonFiveGalaPublicStartlists(session!.client).catch(() => null),
  ]);
  const revision = JSON.stringify([context.team?.id, context.program, context.selections, context.isOpen]);
  return <SeasonFiveGalaPreview key={revision} registrationContext={context} startlists={startlists} archived />;
}
