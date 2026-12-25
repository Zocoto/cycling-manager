import { QuadrennialChampionPrize } from "@/components/game/quadrennial-champion-jersey";
import { isQuadrennialGamesEdition } from "@/lib/game/quadrennial-games";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { redirectToDiscontinuedRaceArchive } from "@/app/jeu/courses/discontinued-race";
import { after } from "next/server";

import { recordNewcomerReplayStartAction } from "@/app/jeu/welcome-journey-actions";
import { FederationHostingResultViewMarker } from "@/components/game/federation-hosting-result-view-marker";
import { GameHeader } from "@/components/game/game-header";
import { NationalChampionshipStageResults } from "@/components/game/national-championship-stage-results";
import { RaceStageExperience } from "@/components/game/race-stage-experience";
import { RaceStageNavigation } from "@/components/game/race-stage-navigation";
import Link from "@/components/ui/app-link";
import {
  shouldUseNationalChampionshipResultsOnly,
} from "@/lib/game/national-championship-results-only";
import type { LockedOfficialRaceSimulationDirectory } from "@/lib/game/official-race-simulation";
import { canTrackFederationHostedProResult } from "@/lib/game/federation-hosting-result-view";
import { getStageLiveState } from "@/lib/game/race-live";
import { buildRaceCourseJournal } from "@/lib/game/race-course-journal";
import { buildTeamStageReport } from "@/lib/game/race-team-stage-report";
import { getTeamSponsorProject } from "@/services/sponsor-project";
import { buildSponsorRaceBrief, isSponsorRaceReportFinal } from "@/lib/game/sponsor-project";
import { getRaceWeatherLabel } from "@/lib/game/race-weather";
import { getRaceResultsWeather } from "@/lib/game/race-results-weather";
import { getAuthenticatedUser } from "@/lib/supabase/authenticated-user";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getGameHeaderData } from "@/services/game-header-data";
import {
  getCurrentTeamNationalChampionshipCountries,
  getNationalChampionshipDiscipline,
} from "@/services/national-championships";
import { getActiveSeasonRaceCalendar } from "@/services/race-calendar";
import { getRaceLiveMessages } from "@/services/race-live-chat";
import { getOfficialRaceResults } from "@/services/race-results";
import { settleDueStandardRaceResults } from "@/services/race-settlement-runner";
import { getLockedOfficialRaceSimulations } from "@/services/official-race-simulations";
import { buildRaceResultIdentityDirectory } from "@/lib/game/race-result-identity";
import { getOrCreatePostRaceInterview } from "@/services/post-race-interviews";
import { precomputeRequestedOfficialRaceReplay } from "@/services/race-simulation-runner";

export const metadata: Metadata = {
  title: "Résultats de course",
  description:
    "Consultez une course, ses résultats et, hors CN, son direct ou son replay.",
};
export const maxDuration = 300;

type RaceLivePageProps = {
  params: Promise<{
    slug: string;
    stageNumber: string;
  }>;
  searchParams: Promise<{
    classement?: string;
    replay?: string;
  }>;
};

type DirectorRow = {
  id: string;
};

export default async function RaceLivePage({
  params,
  searchParams,
}: RaceLivePageProps) {
  const [{ slug, stageNumber }, resolvedSearchParams] = await Promise.all([
    params,
    searchParams,
  ]);
  const parsedStageNumber = Number.parseInt(stageNumber, 10);
  if (!Number.isInteger(parsedStageNumber)) notFound();

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authenticationError,
  } = await getAuthenticatedUser(supabase);
  if (authenticationError || !user) redirect("/connexion");

  const now = new Date();
  const headerDataPromise = getGameHeaderData(supabase, user.id);
  const [headerData, calendar] = await Promise.all([
    headerDataPromise,
    getActiveSeasonRaceCalendar(supabase, now, {
      raceSlug: slug,
      includeEngagedRiders: true,
      includeIneligibleRegionalRaces: true,
      includeCurrentRaceForm: true,
      viewerTeamId: headerDataPromise.then((header) => header.teamId),
    }),
  ]);
  const edition = calendar?.editions.find(
    (candidate) => candidate.slug === slug,
  );
  const stage = edition?.stages.find(
    (candidate) => candidate.stageNumber === parsedStageNumber,
  );
  if (!calendar || !edition) {
    return redirectToDiscontinuedRaceArchive(supabase, slug, parsedStageNumber);
  }
  if (!stage) notFound();

  const nationalDiscipline = getNationalChampionshipDiscipline(
    edition.competitionType,
  );
  const isNationalChampionship = nationalDiscipline !== null;
  const resultsOnlyNationalChampionship =
    shouldUseNationalChampionshipResultsOnly({
      gameYear: calendar.gameYear,
      competitionType: edition.competitionType,
    });
  if (nationalDiscipline) {
    const enteredCountries =
      await getCurrentTeamNationalChampionshipCountries({
        authUserId: user.id,
        calendar,
        discipline: nationalDiscipline,
      });
    if (!enteredCountries.some((country) => country.edition.id === edition.id)) {
      redirect(`/jeu/resultats/championnats-nationaux/${nationalDiscipline}`);
    }
  }

  const state = getStageLiveState(stage, now);
  if (state.status === "live") {
    const { error: welcomeJourneyLiveError } = await supabase.rpc(
      "record_current_newcomer_live_visit",
      { p_stage_id: stage.id },
    );
    if (welcomeJourneyLiveError) {
      console.error(
        "Impossible de valider le live dans le parcours de bienvenue :",
        welcomeJourneyLiveError.message,
      );
    }
  }
  const replayRequested = resolvedSearchParams.replay === "1";
  const officialResultsPromise =
    state.status !== "finished"
      ? Promise.resolve(null)
      : getOfficialRaceResults(calendar)
          .then((directory) => directory[edition.id] ?? null)
          .catch((error: unknown) => {
            console.error(
              "Impossible de charger les résultats de cette course :",
              error,
            );
            return null;
          });
  const shouldLoadLockedSimulation =
    !resultsOnlyNationalChampionship &&
    (state.status === "live" || state.status === "finished");
  const lockedSimulationPromise: Promise<LockedOfficialRaceSimulationDirectory> =
    shouldLoadLockedSimulation
      ? getLockedOfficialRaceSimulations(calendar, [stage.id]).catch(
          (error: unknown) => {
            console.error(
              "Impossible de charger le scénario officiel :",
              error,
            );
            return {};
          },
        )
      : Promise.resolve({});
  const [officialResults, lockedSimulationDirectory] = await Promise.all([
    officialResultsPromise,
    lockedSimulationPromise,
  ]);
  const lockedSimulations = lockedSimulationDirectory[edition.id] ?? [];
  const selectedLockedSimulation = lockedSimulations.find(
    (simulation) => simulation.stageId === stage.id,
  );
  const selectedSimulationAvailable = Boolean(selectedLockedSimulation);
  const noStageStarters = Boolean(
    selectedLockedSimulation?.input.tourWearEnabled &&
    selectedLockedSimulation.simulation.resolvedRiders.length === 0,
  );
  const selectedStageResultAvailable = Boolean(
    officialResults?.stages.some(
      (candidate) => candidate.stageId === stage.id,
    ),
  );
  if (
    !isNationalChampionship &&
    state.status === "finished" &&
    !selectedStageResultAvailable &&
    !(noStageStarters && stage.status === "completed")
  ) {
    // La page reste rapide et en lecture seule pendant son rendu. Si un
    // résultat manque après l'arrivée, une reprise ciblée et idempotente est
    // néanmoins lancée après la réponse : l'utilisateur n'attend plus le
    // prochain créneau global du cron.
    after(async () => {
      try {
        await settleDueStandardRaceResults({
          now: new Date(),
          raceSlug: edition.slug,
        });
      } catch (error) {
        console.error("targeted_race_settlement_recovery_failed", {
          raceSlug: edition.slug,
          stageId: stage.id,
          error,
        });
      }
    });
  }
  const shouldLoadReplay =
    !resultsOnlyNationalChampionship && !noStageStarters &&
    (state.status === "live" ||
      (state.status === "finished" &&
        selectedStageResultAvailable &&
        replayRequested));
  const resultWeather = getRaceResultsWeather({
    raceEditionId: edition.id,
    stageId: stage.id,
    lockedSimulation: selectedLockedSimulation,
  });
  const courseJournal =
    state.status === "finished" &&
    selectedStageResultAvailable &&
    selectedLockedSimulation
    ? buildRaceCourseJournal({
        simulation: selectedLockedSimulation.simulation,
      })
    : [];
  const experienceLockedSimulations = shouldLoadReplay
    ? lockedSimulations
    : [];
  const teamStageReport = state.status === "finished" && officialResults
    ? buildTeamStageReport({
        teamId: headerData.teamId,
        stageId: stage.id,
        results: officialResults.stages.find((result) => result.stageId === stage.id)?.results ?? [],
        simulation: selectedLockedSimulation?.simulation,
        courseJournal,
      })
    : null;
  const sponsorProject = teamStageReport && isSponsorRaceReportFinal(edition, officialResults, stage.id) && headerData.teamSponsorIdentity
    ? await getTeamSponsorProject(headerData.teamId) : null;
  const sponsorRaceBrief = sponsorProject?.seasonId === calendar.seasonId ? buildSponsorRaceBrief(sponsorProject, edition) : null;
  if (shouldLoadReplay && !selectedSimulationAvailable) {
    after(async () => {
      try {
        await precomputeRequestedOfficialRaceReplay({
          calendar,
          raceEditionId: edition.id,
          targetStageNumber: stage.stageNumber,
          now,
        });
      } catch (error) {
        console.error(
          "Impossible de préparer le replay demandé en arrière-plan :",
          error,
        );
      }
    });
  }

  const directorResult = isNationalChampionship
    ? { data: null as DirectorRow | null, error: null }
    : await supabase
        .from("sporting_directors")
        .select("id")
        .eq("auth_user_id", user.id)
        .single<DirectorRow>();
  if (
    !isNationalChampionship &&
    (directorResult.error || !directorResult.data)
  ) {
    redirect("/jeu/directeur-sportif");
  }

  const initialMessages =
    isNationalChampionship || state.status === "scheduled"
      ? []
      : await getRaceLiveMessages(supabase, edition.id).catch(
          (error: unknown) => {
            console.error(
              "Impossible de charger le chat de cette course :",
              error,
            );
            return [];
          },
        );

  const postRaceInterview =
    !isNationalChampionship && state.status === "finished" && officialResults
      ? await getOrCreatePostRaceInterview({
          authUserId: user.id,
          teamId: headerData.teamId,
          editionId: edition.id,
          raceName: edition.name,
          raceFormat: edition.raceFormat,
          stageId: stage.id,
          stageNumber: stage.stageNumber,
          stageName:
            edition.raceFormat === "stage_race"
              ? `Étape ${stage.stageNumber} · ${stage.name}`
              : edition.name,
          stageType: stage.stageType,
          stageProfileType: stage.profileType,
          weatherLabel: resultWeather ? getRaceWeatherLabel(resultWeather) : "",
          sponsorName: headerData.teamSponsorIdentity?.sponsor.name ?? null,
          raceCountryCode: edition.countryCode,
          officialResults,
          simulation: selectedLockedSimulation?.simulation,
          courseJournal,
        }).catch((error: unknown) => {
          console.error(
            "Impossible de préparer l’interview après-course :",
            error,
          );
          return null;
        })
      : null;

  const backHref = nationalDiscipline
    ? `/jeu/resultats/championnats-nationaux/${nationalDiscipline}`
    : "/jeu/resultats";

  // The result tab displays this stage and the already computed overall
  // standings. The replay has a separate route and rebuilds splits from
  // previous stages. Keep the complete history for that route and for the
  // server-side interview/report above, never serialize it for a simple read.
  const displayedResults = officialResults && !replayRequested && selectedStageResultAvailable
    ? {
        ...officialResults,
        stages: officialResults.stages.filter((result) => result.stageId === stage.id),
      }
    : officialResults;

  return (
    <main className="min-h-screen bg-[#EAF5F3] text-[#082A2A]">
      {state.status === "finished" && selectedStageResultAvailable && !replayRequested &&
      canTrackFederationHostedProResult(calendar.gameYear, edition) ? (
        <FederationHostingResultViewMarker editionId={edition.id} />
      ) : null}
      <GameHeader
        simulatorEmail={user.email}
        displayName={headerData.displayName}
        sponsor={headerData.teamSponsorVisual}
        maxWidth="wide"
      />

      <div className="mx-auto max-w-[1800px] px-2 py-5 sm:px-4 sm:py-8 xl:px-8">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#278B70]">
              {isNationalChampionship
                ? "Classement du championnat national"
                : "Espace course dédié"}
            </p>
            <h1 className="mt-1 text-xl font-black tracking-tight sm:text-2xl">
              {edition.name}
              {edition.raceFormat === "stage_race"
                ? ` · Étape ${stage.stageNumber}`
                : ""}
            </h1>
          </div>
          <Link
            href={backHref}
            className="inline-flex min-h-10 items-center rounded-xl border border-[#176951]/20 bg-white px-4 text-xs font-black text-[#176951] shadow-sm"
          >
            ←{" "}
            {isNationalChampionship ? "Championnats de la discipline" : "Toutes les courses"}
          </Link>
        </div>

        {isQuadrennialGamesEdition(edition) ? <QuadrennialChampionPrize compact championshipType={edition.stages[0]?.stageType === "individual_time_trial" ? "time_trial" : "road"} /> : null}
        {!isNationalChampionship ? (
          <RaceStageNavigation
            edition={edition}
            currentStageNumber={stage.stageNumber}
            currentDayNumber={calendar.currentDayNumber}
            replayRequested={replayRequested}
          />
        ) : null}

        {edition.isNeutralHost ? (
          <p className="mb-4 inline-flex rounded-full bg-[#E5F4ED] px-3 py-1 text-xs font-black text-[#315B3E]">
            Terrain neutre
          </p>
        ) : null}

        {isNationalChampionship ? (
          <NationalChampionshipStageResults
            edition={edition}
            gameYear={calendar.gameYear}
            stage={stage}
            nowIso={now.toISOString()}
            officialResults={displayedResults}
            weather={resultWeather}
          />
        ) : (
          <RaceStageExperience
            key={replayRequested ? "replay" : "results"}
            entry={{ edition, stage }}
            gameYear={calendar.gameYear}
            nowIso={now.toISOString()}
            officialResults={displayedResults}
            noStageStarters={noStageStarters}
            resultIdentity={officialResults && selectedLockedSimulation && !shouldLoadReplay
              ? buildRaceResultIdentityDirectory({ riders: selectedLockedSimulation.simulation.resolvedRiders })
              : undefined}
            resultWeather={resultWeather}
            currentDirectorId={directorResult.data!.id}
            initialMessages={initialMessages}
            lockedSimulations={experienceLockedSimulations}
            courseJournal={courseJournal}
            teamStageReport={teamStageReport}
            sponsorRaceBrief={sponsorRaceBrief}
            postRaceInterview={postRaceInterview}
            replayRequested={replayRequested}
            onReplayStartAction={recordNewcomerReplayStartAction.bind(null, stage.id)}
            initialClassification={
              resolvedSearchParams.classement === "general"
                ? "general"
                : undefined
            }
          />
        )}
      </div>
    </main>
  );
}
