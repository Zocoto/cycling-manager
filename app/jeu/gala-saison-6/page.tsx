import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { SeasonSixGalaPreview } from "@/components/game/season-six-gala-preview";
import { SeasonSixGalaPublicStartlists } from "@/components/game/season-six-gala-public-startlists";
import { SeasonSixGalaRegistration } from "@/components/game/season-six-gala-registration";
import { SEASON_SIX_GALA } from "@/lib/game/season-six-gala";
import type { SeasonSixGalaContext } from "@/lib/game/season-six-gala-registration";
import { getAuthenticatedUser } from "@/lib/supabase/authenticated-user";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSeasonSixGalaPublicStartlists } from "@/services/season-six-gala-public-startlists";
import { getCurrentSeasonSixGalaContext } from "@/services/season-six-gala-registration";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: SEASON_SIX_GALA.name,
  description: "Six courses sur Pro Cycling Manager 2026 en direct avec Gouille le 1er janvier à 18 h. Inscriptions jusqu’au 31 décembre à 18 h, heure de Paris.",
  robots: { index: false, follow: false },
};

export default async function SeasonSixGalaPage() {
  const client = await createSupabaseServerClient();
  const auth = await getAuthenticatedUser(client).catch(() => null);
  if (!auth || auth.error || !auth.data.user) {
    redirect(`/connexion?returnTo=${encodeURIComponent(SEASON_SIX_GALA.route)}`);
  }

  const [context, startlists] = await Promise.all([
    getCurrentSeasonSixGalaContext(client).catch((): SeasonSixGalaContext => ({
      unavailable: true, isOpen: false, closesAt: SEASON_SIX_GALA.registrationClosesAt,
      team: null, program: null, selections: {}, riders: [],
    })),
    getSeasonSixGalaPublicStartlists(client).catch(() => null),
  ]);

  const action = context.unavailable ? "program" : !context.isOpen ? "closed"
    : !context.team ? "program" : context.program ? "registered" : "open";

  return (
    <main>
      <div className="min-h-screen bg-[#f4f6f3] px-3 py-5 sm:p-8">
        <SeasonSixGalaPreview
          action={action}
          registration={<SeasonSixGalaRegistration key={context.team?.id} context={context} />}
          startlists={<SeasonSixGalaPublicStartlists startlists={startlists} />}
        />
      </div>
    </main>
  );
}
