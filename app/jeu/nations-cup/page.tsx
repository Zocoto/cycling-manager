import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { BackToOfficeLink } from "@/components/game/back-to-office-link";
import { GameHeader } from "@/components/game/game-header";
import { NationsCupAutoRefresh } from "@/components/game/nations-cup-auto-refresh";
import { NationsCupEventTabs } from "@/components/game/nations-cup-event-tabs";
import { NationsCupStandings } from "@/components/game/nations-cup-standings";
import { NationsCupRaceTracker } from "@/components/game/nations-cup-race-tracker";
import { OlympicNations } from "@/components/game/olympic-nations";
import { QuadrennialGamesBanner } from "@/components/game/quadrennial-games-banner";
import Link from "@/components/ui/app-link";
import { isOlympicSeason } from "@/lib/game/federation-olympic-programme";
import { INTERNATIONAL_SELECTIONS_HREF } from "@/lib/game/international-championship-navigation";
import { getAuthenticatedUser } from "@/lib/supabase/authenticated-user";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getGameHeaderData } from "@/services/game-header-data";
import { getNationsCupOverview } from "@/services/nations-cup";

export const metadata: Metadata = {
  title: "Classement Nations Cup",
  description:
    "Nations Cup par division et groupe, ou course mondiale des Jeux quadriennaux.",
};

export default async function NationsCupPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await getAuthenticatedUser(supabase);
  if (error || !user) redirect("/connexion");

  const headerData = await getGameHeaderData(supabase, user.id);
  const overview = await getNationsCupOverview({ teamId: headerData.teamId });
  const olympic = isOlympicSeason(overview?.gameYear ?? 0);
  const nowIso = new Date().toISOString();

  return (
    <main className="min-h-screen bg-[#EAF5F3] text-[#082A2A]">
      <GameHeader
        simulatorEmail={user.email}
        displayName={headerData.displayName}
        sponsor={headerData.teamSponsorVisual}
        maxWidth="wide"
      />
      <section className="mx-auto max-w-[1500px] px-5 py-9 sm:px-8 sm:py-12">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <BackToOfficeLink />
          <Link
            href={INTERNATIONAL_SELECTIONS_HREF}
            className="inline-flex min-h-10 items-center justify-center rounded-xl border border-[#176951]/25 bg-white px-4 text-sm font-black text-[#176951] transition hover:bg-[#EEF8F4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#176951]"
          >
            Voir mes convocations
          </Link>
        </div>
        {olympic ? <QuadrennialGamesBanner seasonName={overview?.seasonName ?? "Saison active"} /> : <header className="relative mt-5 overflow-hidden rounded-[2rem] bg-[linear-gradient(135deg,#071A17,#176951)] px-6 py-8 text-white shadow-[0_24px_70px_rgba(19,60,46,0.18)] sm:px-10 sm:py-10">
          <div className="relative">
            <p className="text-xs font-black uppercase tracking-[0.2em] text-[#F2C94C]">
              {overview?.seasonName ?? "Saison active"} · rendez-vous J24
            </p>
            <h1 className="mt-3 text-3xl font-black sm:text-5xl">
              {olympic ? "Jeux quadriennaux · Course en ligne" : "Nations Cup professionnelle"}
            </h1>
            <p className="mt-4 max-w-4xl text-sm font-semibold leading-6 text-[#D6DFD2] sm:text-base">
              {olympic ? "Un seul peloton mondial, jusqu’à 220 coureurs : montagne, vallons, pavés et final plat. Chaque nation invitée dispose d’un quota de places." : "Cinq coureurs différents par nation, cinq terrains et un seul classement cumulé. Les places donnent de 50 à 1 point au top 16."}
            </p>
          </div>
        </header>}

        {!overview || overview.gameYear < 3 ? (
          <section className="mt-7 rounded-[2rem] border border-[#315B3E]/12 bg-white p-8 shadow-[0_16px_45px_rgba(19,60,46,0.07)]">
            <h2 className="text-2xl font-black text-[#183F37]">Première édition en Saison 3</h2>
            <p className="mt-3 text-sm font-semibold leading-6 text-[#60756E]">
              La page publiera automatiquement les divisions, groupes et résultats dès l’ouverture de la S3, puis se mettra à jour après chaque arrivée.
            </p>
          </section>
        ) : (
          <>
            <NationsCupAutoRefresh
              enabled={
                overview.currentDayNumber >= 24
                && overview.events.some((event) => event.status !== "completed" && event.status !== "cancelled")
              }
            />
            {!olympic ? <NationsCupRaceTracker key={overview.gameYear} events={overview.events} standings={overview.standings}
              viewerFederation={overview.viewerFederation} gameYear={overview.gameYear} nowIso={nowIso} /> : null}
            <NationsCupEventTabs key={overview.gameYear} events={overview.events} olympic={olympic} nowIso={nowIso} />
            {olympic && overview.olympics ? <OlympicNations overview={overview.olympics} gameYear={overview.gameYear} /> : <NationsCupStandings
              events={overview.events}
              olympic={olympic}
              initialDivision={overview.viewerFederation?.division}
              initialGroup={overview.viewerFederation?.groupCode}
              standings={overview.standings}
              viewerCountryId={overview.viewerFederation?.countryId}
            />}
          </>
        )}
      </section>
    </main>
  );
}
