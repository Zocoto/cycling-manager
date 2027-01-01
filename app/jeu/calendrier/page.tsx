import { gameSeasonDayCount } from "@/lib/game/season-clock";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { BackToOfficeLink } from "@/components/game/back-to-office-link";
import { GameHeader } from "@/components/game/game-header";
import { SeasonCalendar } from "@/components/game/season-calendar";
import { TutorialRouteResume } from "@/components/tutorial/tutorial-route-resume";
import { RACE_CATEGORY_STYLE } from "@/lib/game/race-calendar";
import {
  CRITERIUM_DISCOVERY_KEY,
  CRITERIUM_DISCOVERY_REGISTRATION_STEP_KEY,
  appendCriteriumDiscoveryEdition,
  createCriteriumDiscoveryPreviewEdition,
  getCriteriumDiscoveryRunFromMetadata,
  shouldDisplayCriteriumDiscoveryInSeasonCalendar,
} from "@/lib/tutorial/criterium-discovery";
import { getAuthenticatedTutorialProgress } from "@/lib/tutorial/progress";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getAuthenticatedUser } from "@/lib/supabase/authenticated-user";
import { getGameHeaderData } from "@/services/game-header-data";
import { getActiveSeasonRaceCalendar } from "@/services/race-calendar";
import { getCurrentTeamDivisionForAuthUser } from "@/services/team-divisions";
import { getTeamSponsorProject } from "@/services/sponsor-project";
import { annotateSponsorCalendar } from "@/lib/game/sponsor-project";

export const metadata: Metadata = {
  title: "Calendrier des courses",
  description:
    "Consultez le calendrier de la saison et les courses accessibles dans Cyclostratège.",
};

type RaceCalendarPageProps = {
  searchParams: Promise<{
    inscription?: string | string[];
    desinscription?: string | string[];
    wildcard?: string | string[];
    erreur?: string | string[];
    formation?: string | string[];
  }>;
};

type SportingDirectorReputation = {
  reputation_points: number | null;
};

export default async function RaceCalendarPage({
  searchParams,
}: RaceCalendarPageProps) {
  const resolvedSearchParams = await searchParams;
  const supabase =
    await createSupabaseServerClient();
  const {
    data: { user },
    error: authenticationError,
  } = await getAuthenticatedUser(supabase);

  if (authenticationError || !user) {
    redirect("/connexion");
  }

  const headerPromise = getGameHeaderData(supabase, user.id);
  const projectPromise = headerPromise.then(header => header.teamSponsorIdentity ? getTeamSponsorProject(header.teamId) : null);
  const [
    headerData,
    calendarResult,
    reputationResult,
    teamDivision,
    criteriumProgress,
    sponsorProject,
  ] = await Promise.all([
      headerPromise,
      getActiveSeasonRaceCalendar(supabase, new Date(), {
        includeEngagedRiders: false,
        includeJuniorChampionships: false,
        includeSimulationEnhancements: false,
        includeStageSegments: false,
        includeSecondarySponsorObjectives: true,
      })
        .then((calendar) => ({
          calendar,
          error: null,
        }))
        .catch((error: unknown) => ({
          calendar: null,
          error,
        })),
      supabase
        .from("sporting_directors")
        .select("reputation_points")
        .eq("auth_user_id", user.id)
        .maybeSingle<SportingDirectorReputation>(),
      getCurrentTeamDivisionForAuthUser(user.id),
      getAuthenticatedTutorialProgress(
        supabase,
        CRITERIUM_DISCOVERY_KEY,
      ),
      projectPromise,
    ]);

  if (calendarResult.error) {
    console.error(
      "Impossible de charger le calendrier des courses :",
      calendarResult.error
    );
  }

  if (reputationResult.error) {
    console.error(
      "Impossible de charger la réputation pour filtrer les courses :",
      reputationResult.error
    );
  }

  const baseCalendar = calendarResult.calendar;
  const criteriumRun =
    getCriteriumDiscoveryRunFromMetadata(
      criteriumProgress?.metadata,
    );
  const criteriumRequested =
    readSingleSearchParam(
      resolvedSearchParams.formation,
    ) === "criterium";
  const shouldDisplayCriterium =
    shouldDisplayCriteriumDiscoveryInSeasonCalendar({
      progressStatus: criteriumProgress?.status,
      requested: criteriumRequested,
      hasRun: criteriumRun !== null,
    });
  const calendar =
    baseCalendar &&
    shouldDisplayCriterium
      ? {
          ...baseCalendar,
          editions:
            appendCriteriumDiscoveryEdition({
              editions: baseCalendar.editions,
              edition:
                criteriumRun?.edition ??
                createCriteriumDiscoveryPreviewEdition({
                  gameYear: baseCalendar.gameYear,
                  dayNumber:
                    baseCalendar.currentDayNumber,
                }),
            }),
        }
      : baseCalendar;

  return (
    <main className="min-h-screen bg-[#EAF5F3] text-[#082A2A]">
      {criteriumProgress?.status ===
        "in_progress" &&
      criteriumProgress.current_route ===
        "/jeu/calendrier" &&
      criteriumProgress.current_step_key ? (
        <TutorialRouteResume
          tutorialKey={
            CRITERIUM_DISCOVERY_KEY
          }
          currentStepKey={
            criteriumProgress.current_step_key
          }
        />
      ) : null}

      <GameHeader
        simulatorEmail={user.email}
        displayName={headerData.displayName}
        sponsor={headerData.teamSponsorVisual}
        maxWidth="wide"
      />

      <section className="mx-auto max-w-[1600px] px-4 py-8 sm:px-8 sm:py-12">
        <BackToOfficeLink />

        <div className="mt-5 overflow-hidden rounded-[2rem] border border-[#315B3E]/15 bg-white/90 shadow-[0_24px_70px_rgba(19,60,46,0.12)] backdrop-blur">
          <div
            data-tutorial-id="calendar-overview"
            className="relative overflow-hidden bg-[linear-gradient(135deg,#071A17,#176951)] px-6 py-8 text-[#FFFDF4] sm:px-10 sm:py-10"
          >
            <div
              aria-hidden="true"
              className="absolute -right-16 -top-20 h-64 w-64 rounded-full border-[36px] border-white/5"
            />

            <div className="relative flex flex-wrap items-end justify-between gap-6">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-[0.22em] text-[#A8DEC6]">
                  {calendar ? `Saison de ${gameSeasonDayCount(calendar.gameYear)} jours` : "Saison en cours"}
                </p>

                <h1 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">
                  Calendrier des courses
                </h1>

                <p className="mt-3 max-w-3xl text-sm leading-6 text-[#D6DFD2] sm:text-base">
                  Visualisez les épreuves qui se chevauchent, filtrez le circuit par niveau et ouvrez chaque fiche pour préparer votre programme sportif.
                </p>
              </div>

              {calendar ? (
                <div className="rounded-2xl border border-white/15 bg-white/10 px-5 py-4 text-right backdrop-blur">
                  <p className="text-xs font-extrabold uppercase tracking-widest text-[#A8DEC6]">
                    {calendar.seasonName}
                  </p>
                  <p className="mt-1 text-2xl font-black text-[#F2C94C]">
                    J{calendar.currentDayNumber} / {gameSeasonDayCount(calendar.gameYear)}
                  </p>
                </div>
              ) : null}
            </div>

            {calendar ? (
              <div className="relative mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:max-w-4xl">
                {Object.entries(
                  RACE_CATEGORY_STYLE
                ).map(([code, style]) => {
                  const count =
                    calendar.editions.filter(
                      (edition) =>
                        edition.competitionType === "standard" &&
                        edition.categoryCode === code
                    ).length;

                  return (
                    <div
                      key={code}
                      className="rounded-xl border border-white/10 bg-black/10 px-4 py-3"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 rounded-full"
                          style={{
                            backgroundColor:
                              style.background,
                          }}
                        />
                        <span className="text-xs font-extrabold uppercase tracking-wider text-[#D6DFD2]">
                          {style.label}
                        </span>
                      </div>
                      <p className="mt-2 text-xl font-black">
                        {count} épreuve
                        {count > 1 ? "s" : ""}
                      </p>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>

          <div className="p-5 sm:p-8 lg:p-10">
            {criteriumRequested && shouldDisplayCriterium ? (
              <div className="mb-6 rounded-xl border border-[#F2C94C]/55 bg-[#FFF4D6] px-5 py-4 text-sm font-bold leading-6 text-[#604B0F]">
                Le Critérium de la découverte a été ajouté à votre calendrier. Ouvrez sa fiche et inscrivez exactement cinq coureurs comme pour une épreuve officielle.
              </div>
            ) : null}
            {readSingleSearchParam(
              resolvedSearchParams.inscription
            ) === "confirmee" ||
            (criteriumRun !== null &&
              criteriumProgress?.status === "in_progress" &&
              criteriumProgress.current_step_key ===
                CRITERIUM_DISCOVERY_REGISTRATION_STEP_KEY) ? (
              <div
                data-tutorial-id="criterium-registration-confirmation"
                className="mb-6 rounded-xl border border-emerald-300 bg-emerald-50 px-5 py-4 text-sm font-bold text-emerald-900"
              >
                L’équipe et sa composition sont inscrites. Les coureurs apparaissent immédiatement sur la fiche de course.
              </div>
            ) : null}

            {readSingleSearchParam(
              resolvedSearchParams.wildcard
            ) === "demandee" ? (
              <div className="mb-6 rounded-xl border border-[#E6BE3F] bg-[#FFF4D6] px-5 py-4 text-sm font-bold leading-6 text-[#604B0F]">
                La demande d’invitation a &eacute;t&eacute; transmise. Les coureurs
                propos&eacute;s sont r&eacute;serv&eacute;s dans leur agenda jusqu&apos;&agrave;
                la d&eacute;cision de l&apos;organisateur &agrave; J-1.
              </div>
            ) : null}

            {readSingleSearchParam(
              resolvedSearchParams.wildcard
            ) === "retiree" ? (
              <div className="mb-6 rounded-xl border border-sky-300 bg-sky-50 px-5 py-4 text-sm font-bold leading-6 text-sky-900">
                La demande d’invitation a &eacute;t&eacute; retir&eacute;e. Les coureurs
                propos&eacute;s sont de nouveau disponibles.
              </div>
            ) : null}

            {readSingleSearchParam(
              resolvedSearchParams.desinscription
            ) === "confirmee" ? (
              <div className="mb-6 rounded-xl border border-sky-300 bg-sky-50 px-5 py-4 text-sm font-bold text-sky-900">
                Toute l’équipe a été désinscrite. La place et les coureurs sont de nouveau disponibles.
              </div>
            ) : null}

            {readSingleSearchParam(
              resolvedSearchParams.erreur
            ) ? (
              <div className="mb-6 rounded-xl border border-red-300 bg-red-50 px-5 py-4 text-sm font-bold text-red-900">
                {readSingleSearchParam(
                  resolvedSearchParams.erreur
                )?.slice(0, 300)}
              </div>
            ) : null}

            {calendar ? (
              <div data-tutorial-id="calendar-races">
                <SeasonCalendar
                  calendar={annotateSponsorCalendar(calendar, sponsorProject)}
                  reputationPoints={
                    reputationResult.data
                      ?.reputation_points ?? 0
                  }
                  nowIso={new Date().toISOString()}
                  divisionCode={teamDivision?.code ?? "amateur"}
                />
              </div>
            ) : (
              <CalendarUnavailable />
            )}
          </div>
        </div>
      </section>
    </main>
  );
}

function readSingleSearchParam(
  value: string | string[] | undefined
) {
  return Array.isArray(value) ? value[0] : value;
}

function CalendarUnavailable() {
  return (
    <div className="rounded-2xl border border-amber-300 bg-amber-50 px-6 py-8 text-amber-950">
      <p className="text-lg font-black">
        Le calendrier n’a pas pu être chargé.
      </p>
      <p className="mt-2 text-sm leading-6">
        La saison reste accessible, mais les données de course sont momentanément indisponibles. Réessayez dans quelques instants.
      </p>
    </div>
  );
}
