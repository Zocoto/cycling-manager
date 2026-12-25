import { QuadrennialChampionPrize } from "@/components/game/quadrennial-champion-jersey";
import { isQuadrennialGamesEdition } from "@/lib/game/quadrennial-games";
import Link from "@/components/ui/app-link";
import { notFound, redirect } from "next/navigation";
import type { ComponentProps } from "react";

import {
  completeUnderfilledRaceRosterAction,
  registerRaceRosterAction,
  updateRaceRosterAction,
  withdrawEliteWildcardRequestAction,
  withdrawRaceRosterAction,
} from "./actions";

import { GameHeader } from "@/components/game/game-header";
import { RaceFavoritesPanel } from "@/components/game/race-favorites-panel";
import { PreRacePressConferencePanel } from "@/components/game/pre-race-press-conference-panel";
import { RaceRewardDetails } from "@/components/game/race-reward-details";
import { RaceRecordsSummary } from "@/components/game/race-records-summary";
import { RaceRosterSelector } from "@/components/game/race-roster-selector";
import { RaceStageProfile } from "@/components/game/race-stage-profile";
import { RaceWithdrawButton } from "@/components/game/race-withdraw-button";
import { RiderAvatar } from "@/components/game/rider-avatar";
import { NationalFederationJersey } from "@/components/game/national-federation-jersey";
import { loadNationalFederationJerseyDesignsByCountryCode } from "@/services/national-federation-jerseys";
import {
  RACE_CATEGORY_STYLE,
  RACE_DAY_SLOT_CONFIG,
  getRaceProfileLabel,
  RACE_STAGE_TYPE_LABELS,
  getEditionDayRange,
  getRaceRegistrationDeadline,
  getRegistrationAvailability,
  isFederationSelectionEdition,
  isInternationalChampionshipEdition,
  isUnderfilledRaceRosterCorrectionOpen,
  isBeforeRegistrationDeadline,
  type RaceCalendarEdition,
} from "@/lib/game/race-calendar";
import {
  createAmateurRiderJersey,
  createSponsoredRiderJersey,
  FREE_AGENT_RIDER_JERSEY,
  type RiderJerseyAppearance,
} from "@/lib/rider-jersey";
import {
  getRaceExperienceAvailability,
  getRaceResultsHref,
  getStageLiveState,
} from "@/lib/game/race-live";
import { getStageFormCostRange } from "@/lib/game/form-management";
import { getCurrentRiderGroups } from "@/lib/game/rider-groups.server";
import type { FanClubRaceBoost } from "@/lib/game/fan-club-race-boost";
import {
  getRaceStageWeatherSeed,
  getRaceWeather,
  type RaceWeather,
} from "@/lib/game/race-weather";
import { getAuthenticatedUser } from "@/lib/supabase/authenticated-user";
import {
  getInternationalChampionshipDirectoryHref,
  getInternationalSelectionsHref,
} from "@/lib/game/international-championship-navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getGameHeaderData } from "@/services/game-header-data";
import { getPreRacePressConferences } from "@/services/pre-race-press";
import type { PreRacePressConference } from "@/lib/game/pre-race-press";
import type { PreRaceRivalryPrompt } from "@/lib/game/pre-race-press";
import {
  isReputationFeatureEnabled,
  REPUTATION_FEATURE_THRESHOLDS,
  WILDCARD_REPUTATION_COMMITMENTS,
} from "@/lib/game/reputation";
import { canTeamAccessRaceCategory } from "@/lib/game/regional-races";
import {
  getActiveSeasonRaceCalendar,
  getCurrentTeamRaceAccessContext,
  getCurrentRaceUserContext,
  getCurrentTeamRaceRosterOptions,
  getRaceEngagedRiders,
  getRaceHistoricalRecords,
  getRacePastWinners,
  type CurrentRaceUserContext,
  type RaceEngagedRider,
  type RaceHistoricalRecord,
  type RacePastWinner,
  type RaceRosterOption,
} from "@/services/race-calendar";
import { getTeamAmateurIdentity } from "@/services/team-amateur-identity";
import { getActiveTeamSponsorIdentity } from "@/services/team-sponsor-identity";
import { getTeamSponsorProject } from "@/services/sponsor-project";
import { buildSponsorRaceBrief } from "@/lib/game/sponsor-project";
import { SponsorRaceBriefPanel } from "@/components/game/sponsor-project-panel";
import {
  getCurrentTeamWeatherCenterLevel,
  getWeatherForecastHorizon,
} from "@/services/team-weather-center";
import { getCurrentTeamRivalries, type TeamRivalry } from "@/services/team-rivalries";
import { getTeamFanClubRaceBoost } from "@/services/fan-club-race-boost";
import { ROSTER_ARBITRATION_HREF } from "@/lib/game/roster-arbitration";
import { getCurrentRosterArbitration } from "@/services/roster-arbitration";
import { getRiderChampionshipJerseyOverrides } from "@/services/rider-preview-championship-jersey";
import { redirectToDiscontinuedRaceArchive } from "../discontinued-race";

export type RaceProfilePageProps = {
  params: Promise<{
    slug: string;
  }>;
  searchParams: Promise<{
    inscription?: string | string[];
    presse?: string | string[];
    erreur?: string | string[];
  }>;
};

export async function RaceProfileContent({
  params,
  searchParams,
}: RaceProfilePageProps) {
  const [{ slug }, resolvedSearchParams] = await Promise.all([
    params,
    searchParams,
  ]);

  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    notFound();
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authenticationError,
  } = await getAuthenticatedUser(supabase);

  if (authenticationError || !user) {
    redirect("/connexion");
  }

  // Reuse the authenticated team resolution; portraits load alongside the
  // scoped calendar instead of resolving the director/team twice afterwards.
  const headerPromise = getGameHeaderData(supabase, user.id);
  const projectPromise = headerPromise.then(header => header.teamSponsorIdentity ? getTeamSponsorProject(header.teamId) : null);
  const sponsorPromise = headerPromise.then(header => header.teamId ? getActiveTeamSponsorIdentity(header.teamId) : null)
    .catch((error: unknown) => { console.error("Impossible de charger le maillot sponsor pour les portraits :", error); return null; });
  const amateurPromise = headerPromise.then(header => header.teamId ? getTeamAmateurIdentity(header.teamId) : null)
    .catch((error: unknown) => { console.error("Impossible de charger le maillot amateur pour les portraits :", error); return null; });
  const [headerData, calendar, weatherCenterLevel, raceAccessContext, teamSponsorIdentity, teamAmateurIdentity, sponsorProject] =
    await Promise.all([
      headerPromise,
      getActiveSeasonRaceCalendar(supabase, new Date(), {
        raceSlug: slug,
        includeIneligibleRegionalRaces: true,
      }),
      getCurrentTeamWeatherCenterLevel(user.id),
      getCurrentTeamRaceAccessContext(supabase),
      sponsorPromise,
      amateurPromise,
      projectPromise,
    ]);
  const edition = calendar?.editions.find(
    (candidate) => candidate.slug === slug,
  );

  if (!calendar || !edition) {
    return redirectToDiscontinuedRaceArchive(supabase, slug);
  }

  const restrictedAccessDenied = canTeamAccessRaceCategory({
    categoryCode: edition.categoryCode,
    raceCountryCode: edition.countryCode,
    raceContinentCode: edition.continentCode ?? null,
    context: raceAccessContext,
  })
    ? null
    : edition.categoryCode === "local" || edition.categoryCode === "regional"
      ? edition.categoryCode
      : null;

  const isInternationalChampionship =
    isInternationalChampionshipEdition(edition);
  const isFederationSelection = isFederationSelectionEdition(edition);

  const riderJersey = teamSponsorIdentity
    ? createSponsoredRiderJersey({
        colors: teamSponsorIdentity.sponsor.colors,
        style: teamSponsorIdentity.selectedJersey.style,
        imagePath: teamSponsorIdentity.selectedJersey.imagePath,
      })
    : teamAmateurIdentity
      ? createAmateurRiderJersey(teamAmateurIdentity.jersey)
      : FREE_AGENT_RIDER_JERSEY;

  let raceUserContext: CurrentRaceUserContext = {
    divisionCode: "amateur",
    reputationPoints: 0,
    registration: null,
  };
  let contextError: string | null = null;
  let pastWinners: RacePastWinner[] = [];
  let historicalRecords: RaceHistoricalRecord[] = [];
  let rosterOptions: RaceRosterOption[] = [];
  let engagedRiders: RaceEngagedRider[] = [];
  let pressConferences: PreRacePressConference[] = [];
  let teamRivalries: TeamRivalry[] = [];
  let winnersError = false;
  let recordsError = false;
  let rosterError: string | null = null;
  let engagedRidersError = false;
  let pressConferencesError = false;

  const [
    contextResult,
    winnersResult,
    recordsResult,
    rosterResult,
    engagedRidersResult,
    pressResult,
    rivalriesResult,
    fanClubRaceBoostResult,
    rosterArbitration,
  ] =
    await Promise.all([
      getCurrentRaceUserContext(supabase, user.id, edition.id)
        .then((context) => ({
          context,
          error: null,
        }))
        .catch((error: unknown) => ({
          context: null,
          error,
        })),
      getRacePastWinners(supabase, edition.raceId)
        .then((winners) => ({
          winners,
          error: null,
        }))
        .catch((error: unknown) => ({
          winners: [] as RacePastWinner[],
          error,
        })),
      getRaceHistoricalRecords(supabase, edition.raceId)
        .then((records) => ({
          records,
          error: null,
        }))
        .catch((error: unknown) => ({
          records: [] as RaceHistoricalRecord[],
          error,
        })),
      isFederationSelection
        ? Promise.resolve({ riders: [] as RaceRosterOption[], error: null })
        : getCurrentTeamRaceRosterOptions(supabase, edition.id)
            .then((riders) => ({ riders, error: null }))
            .catch((error: unknown) => ({
              riders: [] as RaceRosterOption[],
              error,
            })),
      isFederationSelection
        ? Promise.resolve({ riders: [] as RaceEngagedRider[], error: null })
        : getRaceEngagedRiders(supabase, edition.id)
            .then((riders) => ({ riders, error: null }))
            .catch((error: unknown) => ({
              riders: [] as RaceEngagedRider[],
              error,
            })),
      isFederationSelection
        ? Promise.resolve({ conferences: [] as PreRacePressConference[], error: null })
        : getPreRacePressConferences(supabase, edition.id)
            .then((conferences) => ({ conferences, error: null }))
            .catch((error: unknown) => ({
              conferences: [] as PreRacePressConference[],
              error,
            })),
      isFederationSelection
        ? Promise.resolve({ rivalries: [] as TeamRivalry[], error: null })
        : getCurrentTeamRivalries(supabase)
            .then((rivalries) => ({ rivalries, error: null }))
            .catch((error: unknown) => ({
              rivalries: [] as TeamRivalry[],
              error,
            })),
      !isFederationSelection && headerData.teamId
        ? getTeamFanClubRaceBoost({
            raceEditionId: edition.id,
            teamId: headerData.teamId,
          })
            .then((boost) => ({ boost, error: null }))
            .catch((error: unknown) => ({
              boost: null as FanClubRaceBoost | null,
              error,
            }))
        : Promise.resolve({
            boost: null as FanClubRaceBoost | null,
            error: null,
          }),
      calendar.gameYear >= 6 && edition.competitionType === "standard" &&
        edition.stages.some((stage) => getStageLiveState(stage).status === "scheduled")
        ? getCurrentRosterArbitration(supabase)
        : null,
    ]);

  if (contextResult.context) {
    raceUserContext = contextResult.context;
  }

  if (contextResult.error) {
    console.error(
      "Impossible de charger le contexte d'inscription de la course :",
      contextResult.error,
    );
    contextError = "Votre situation d’inscription n’a pas pu être vérifiée.";
  }

  pastWinners = winnersResult.winners;

  if (winnersResult.error) {
    console.error(
      "Impossible de charger le palmarès de la course :",
      winnersResult.error,
    );
    winnersError = true;
  }

  historicalRecords = recordsResult.records;
  if (recordsResult.error) {
    console.error(
      "Impossible de charger les records historiques de la course :",
      recordsResult.error,
    );
    recordsError = true;
  }

  rosterOptions = rosterResult.riders;
  if (edition.competitionType !== "standard") {
    rosterOptions = rosterOptions.filter(
      (rider) => rider.countryCode === edition.countryCode,
    );
  }
  if (rosterResult.error) {
    console.error(
      "Impossible de charger l'effectif pour l'inscription :",
      rosterResult.error,
    );
    rosterError = "Votre effectif n’a pas pu être chargé pour le moment.";
  }
  const hasCurrentStage = edition.stages.some((stage) => !["finished", "cancelled"].includes(getStageLiveState(stage).status));
  const championshipJerseys = isFederationSelection || !hasCurrentStage
    ? {}
    : await getRiderChampionshipJerseyOverrides(rosterOptions.map((rider) => rider.riderId)).catch(() => ({} as Record<string, RiderJerseyAppearance>));

  engagedRiders = isFederationSelection
    ? edition.engagedRiders.map((rider) => ({
        teamId: rider.teamId,
        teamName: rider.teamName,
        teamShortName: null,
        teamCountryCode: rider.countryCode ?? edition.countryCode,
        riderId: rider.id,
        riderName: rider.name,
        countryCode: rider.countryCode ?? edition.countryCode,
      }))
    : engagedRidersResult.riders;
  if (engagedRidersResult.error) {
    console.error(
      "Impossible de charger les coureurs engagés :",
      engagedRidersResult.error,
    );
    engagedRidersError = true;
  }

  pressConferences = pressResult.conferences;
  if (pressResult.error) {
    console.error(
      "Impossible de charger les conférences d’avant-course :",
      pressResult.error,
    );
    pressConferencesError = true;
  }

  teamRivalries = rivalriesResult.rivalries;
  if (rivalriesResult.error) {
    console.error(
      "Impossible de charger la rivalité pour la conférence d’avant-course :",
      rivalriesResult.error,
    );
  }
  if (fanClubRaceBoostResult.error) {
    console.error(
      "Impossible de charger la mobilisation des supporters pour la course :",
      fanClubRaceBoostResult.error,
    );
  }

  const raceRivalry = teamRivalries.find((rivalry) => {
    if (rivalry.status !== "active") return false;
    const opponentId = rivalry.ownTeamId === rivalry.teamA.id
      ? rivalry.teamB.id
      : rivalry.teamA.id;
    return engagedRiders.some((rider) => rider.teamId === opponentId);
  });
  const preRaceRivalryPrompt: PreRaceRivalryPrompt | null = raceRivalry
    ? (() => {
        const ownIsA = raceRivalry.ownTeamId === raceRivalry.teamA.id;
        const own = ownIsA ? raceRivalry.teamA : raceRivalry.teamB;
        const opponent = ownIsA ? raceRivalry.teamB : raceRivalry.teamA;
        return {
          rivalTeamName: opponent.name,
          rivalDirectorName: opponent.directorName,
          ownScore: own.wins,
          rivalScore: opponent.wins,
          pairingReason: raceRivalry.pairingReason,
        };
      })()
    : null;

  const successMessage = readSingleSearchParam(
    resolvedSearchParams.inscription,
  );
  const pressSuccess = readSingleSearchParam(resolvedSearchParams.presse);
  const errorMessage = readSingleSearchParam(resolvedSearchParams.erreur);
  const style = RACE_CATEGORY_STYLE[edition.categoryCode];
  const { startDay, endDay } = getEditionDayRange(edition);
  const startDate = calendar.days.find(
    (day) => day.dayNumber === startDay,
  )?.calendarDate;
  const endDate = calendar.days.find(
    (day) => day.dayNumber === endDay,
  )?.calendarDate;
  const totalDistance = edition.stages.reduce(
    (total, stage) => total + stage.distanceKm,
    0,
  );

  return (
    <main className="min-h-screen bg-[#EAF5F3] text-[#082A2A]">
      <GameHeader
        simulatorEmail={user.email}
        displayName={headerData.displayName}
        sponsor={headerData.teamSponsorVisual}
        maxWidth="wide"
      />

      <section className="mx-auto max-w-[1500px] px-5 py-8 sm:px-8 sm:py-12">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href={
              isInternationalChampionship
                ? getInternationalChampionshipDirectoryHref(edition.slug)
                : edition.competitionType === "nations_cup"
                  ? "/jeu/nations-cup"
                  : "/jeu/calendrier"
            }
            className="inline-flex items-center gap-2 text-sm font-extrabold text-[#176951] transition hover:text-[#0B302B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#176951]"
          >
            <span aria-hidden="true">←</span>
            {isInternationalChampionship
              ? "Retour aux CC & CM"
              : edition.competitionType === "nations_cup"
                ? "Retour à la Nations Cup"
                : "Retour au calendrier"}
          </Link>
          {isFederationSelection ? (
            <Link
              href={getInternationalSelectionsHref({ raceEditionId: edition.id })}
              className="inline-flex min-h-10 items-center justify-center rounded-xl border border-[#176951]/25 bg-white px-4 text-xs font-black uppercase tracking-[0.1em] text-[#176951] transition hover:bg-[#EEF8F4]"
            >
              Voir mes convocations
            </Link>
          ) : null}
        </div>

        <article className="mt-5 overflow-hidden rounded-[2rem] border border-[#315B3E]/15 bg-white/90 shadow-[0_24px_70px_rgba(19,60,46,0.12)]">
          <header
            className="relative overflow-hidden px-6 py-8 text-white sm:px-10 sm:py-10"
            style={{
              background: `linear-gradient(135deg, ${style.border}, ${style.background})`,
            }}
          >
            {isFederationSelection ? (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 top-0 z-10 h-1.5 bg-[linear-gradient(90deg,#0085C7_0_20%,#E31837_20%_40%,#111827_40%_60%,#FFD100_60%_80%,#009B3A_80%_100%)]"
              />
            ) : null}
            <div
              aria-hidden="true"
              className="absolute -right-16 -top-24 h-72 w-72 rounded-full border-[42px] border-white/10"
            />

            <div className="relative flex flex-wrap items-start justify-between gap-7">
              <div className="flex min-w-0 items-start gap-5">
                {!edition.isNeutralHost ? (
                  <span
                    className={`fi fi-${edition.countryCode.toLowerCase()} mt-1 shrink-0 rounded shadow-lg`}
                    style={{ fontSize: "3.25rem", lineHeight: 1 }}
                    role="img"
                    aria-label={`Drapeau ${edition.countryName}`}
                  />
                ) : null}

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full border border-white/25 bg-black/15 px-3 py-1 text-[10px] font-black uppercase tracking-[0.18em]">
                      {style.label}
                    </span>
                    <span className="rounded-full border border-white/25 bg-white/10 px-3 py-1 text-[10px] font-black uppercase tracking-[0.18em]">
                      {edition.raceFormat === "stage_race"
                        ? "Course à étapes"
                        : "Course d’un jour"}
                    </span>
                  </div>

                  <h1 className="mt-4 text-3xl font-black tracking-tight sm:text-5xl">
                    {edition.name}
                  </h1>
                  <p className="mt-3 text-sm font-bold text-white/80 sm:text-base">
                    {edition.isNeutralHost ? "Terrain neutre" : edition.countryName} · J{startDay}
                    {endDay > startDay ? ` à J${endDay}` : ""}
                  </p>
                </div>
              </div>

              <div className="grid min-w-56 grid-cols-2 gap-3 rounded-2xl border border-white/20 bg-black/15 p-4 backdrop-blur">
                <RaceHeroStat
                  label="Étapes"
                  value={String(edition.stages.length)}
                />
                <RaceHeroStat
                  label="Distance"
                  value={`${formatDistance(totalDistance)} km`}
                />
              </div>
            </div>
          </header>

          <div className="p-5 sm:p-8 lg:p-10">
            {isQuadrennialGamesEdition(edition) ? <QuadrennialChampionPrize compact championshipType={edition.stages[0]?.stageType === "individual_time_trial" ? "time_trial" : "road"} /> : null}
            {successMessage === "confirmee" ? (
              <div className="mb-6 rounded-xl border border-emerald-300 bg-emerald-50 px-5 py-4 text-sm font-bold text-emerald-900">
                Votre équipe est bien inscrite à cette course.
              </div>
            ) : null}

            {successMessage === "modifiee" ? (
              <div className="mb-6 rounded-xl border border-emerald-300 bg-emerald-50 px-5 py-4 text-sm font-bold text-emerald-900">
                La composition a été mise à jour sans annuler l’inscription.
              </div>
            ) : null}

            {successMessage === "roles-mis-a-jour" ? (
              <div className="mb-6 rounded-xl border border-emerald-300 bg-emerald-50 px-5 py-4 text-sm font-bold text-emerald-900">
                Les rôles de cette étape ont bien été mis à jour.
              </div>
            ) : null}

            {pressSuccess === "publiee" ? (
              <div className="mb-6 rounded-xl border border-emerald-300 bg-emerald-50 px-5 py-4 text-sm font-bold text-emerald-900">
                Votre conférence d’avant-course est publiée. Votre objectif engage désormais votre réputation.
              </div>
            ) : null}

            {errorMessage ? (
              <div className="mb-6 rounded-xl border border-red-300 bg-red-50 px-5 py-4 text-sm font-bold text-red-900">
                {errorMessage.slice(0, 300)}
              </div>
            ) : null}

            <div className="grid gap-8 xl:grid-cols-[minmax(0,1.5fr)_minmax(330px,0.65fr)]">
              <div>
                <section>
                  <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#176951]">
                    Parcours
                  </p>
                  <h2 className="mt-2 text-2xl font-black text-[#0B302B]">
                    {edition.raceFormat === "stage_race"
                      ? `${edition.stages.length} étapes au programme`
                      : "Le profil de la course"}
                  </h2>

                  <div className="mt-5 space-y-3">
                    {edition.stages.map((stage) => (
                      <StageCard
                        key={stage.id}
                        stage={stage}
                        showStageNumber={edition.raceFormat === "stage_race"}
                        weather={
                          stage.dayNumber - calendar.currentDayNumber <=
                          getWeatherForecastHorizon(weatherCenterLevel)
                            ? getRaceWeather(
                                getRaceStageWeatherSeed({
                                  seasonGameYear: calendar.gameYear,
                                  raceEditionId: edition.id,
                                  stageId: stage.id,
                                }),
                                {
                                  countryCode: edition.countryCode,
                                  profileType: stage.profileType,
                                },
                              )
                            : null
                        }
                        forecastAvailableInDays={Math.max(
                          0,
                          stage.dayNumber -
                            calendar.currentDayNumber -
                            getWeatherForecastHorizon(weatherCenterLevel),
                        )}
                        weatherCenterLevel={weatherCenterLevel}
                      />
                    ))}
                  </div>
                </section>

                <EngagedRidersSection
                  edition={edition}
                  riders={engagedRiders}
                  hasError={engagedRidersError}
                />

                <section className="mt-8 rounded-2xl border border-[#315B3E]/15 bg-[#F6FAF7] p-6">
                  <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#176951]">
                    Palmarès
                  </p>
                  <h2 className="mt-2 text-xl font-black text-[#0B302B]">
                    Records de l’épreuve
                  </h2>
                  <RaceRecordsSummary
                    records={historicalRecords}
                    isStageRace={edition.raceFormat === "stage_race"}
                    hasError={recordsError}
                  />
                  <h3 className="mt-6 text-sm font-black uppercase tracking-[0.12em] text-[#315B3E]">
                    Podiums par saison
                  </h3>
                  {pastWinners.length > 0 ? (
                    <div className="mt-3 max-h-80 overflow-y-auto rounded-xl border border-[#315B3E]/15 bg-white">
                      {groupRacePastWinners(pastWinners).map((podium) => (
                        <section
                          key={podium.gameYear}
                          className="border-b border-[#315B3E]/10 px-5 py-4 last:border-none"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <p className="text-sm font-black text-[#0B302B]">
                                Saison {podium.gameYear}
                              </p>
                              <p className="mt-0.5 text-xs font-semibold text-[#789087]">
                                {podium.seasonName}
                              </p>
                            </div>
                            <Link
                              href={`/jeu/courses/${edition.slug}/historique/${podium.gameYear}`}
                              className="inline-flex min-h-9 items-center rounded-lg bg-[#D7EEE8] px-3 text-xs font-black text-[#176951] transition hover:bg-[#C5E6DC]"
                            >
                              Classement complet →
                            </Link>
                          </div>
                          <ol className="mt-3 space-y-2">
                            {podium.winners.map((winner) => (
                              <li
                                key={`${winner.finalRank}-${winner.riderId}`}
                                className="flex min-w-0 items-center gap-3"
                              >
                                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#0B302B] text-[10px] font-black text-white">
                                  {winner.finalRank}
                                </span>
                                <span className="min-w-0">
                                  <Link
                                    href={`/jeu/coureurs/${winner.riderId}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="block truncate text-sm font-black text-[#0B302B] transition hover:text-[#176951]"
                                  >
                                    {winner.riderName}
                                  </Link>
                                  <span className="block truncate text-xs font-semibold text-[#688176]">
                                    {winner.teamName}
                                  </span>
                                </span>
                              </li>
                            ))}
                          </ol>
                        </section>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-4 rounded-xl border border-dashed border-[#315B3E]/25 bg-white px-5 py-5 text-sm font-semibold leading-6 text-[#688176]">
                      {winnersError
                        ? "Le palmarès est momentanément indisponible."
                        : "Aucun podium précédent : cette édition inaugure l’histoire de la course. Les saisons terminées alimenteront automatiquement ce palmarès."}
                    </p>
                  )}
                </section>
              </div>

              <aside className="space-y-5">
                <div id="inscription" className="scroll-mt-24">
                  {sponsorProject?.seasonId === calendar.seasonId ? <SponsorRaceBriefPanel brief={buildSponsorRaceBrief(sponsorProject, edition)} /> : null}
                  <RegistrationPanel
                    edition={edition}
                    currentDayNumber={calendar.currentDayNumber}
                    gameYear={calendar.gameYear}
                    context={raceUserContext}
                    contextError={contextError}
                    riders={rosterOptions}
                    rosterError={rosterError}
                    rosterOverflow={Boolean(rosterArbitration)}
                    riderJersey={riderJersey}
                    championshipJerseys={championshipJerseys}
                    restrictedAccessDenied={restrictedAccessDenied}
                    publishedLeaderRiderIds={pressConferences
                      .filter((conference) => conference.isOwn && conference.status === "published")
                      .map((conference) => conference.leaderRiderId)}
                  />
                  {!isFederationSelection && raceUserContext.registration?.status === "accepted" ? (
                    <div className="mt-3">
                      <PreRacePressConferencePanel
                        editionId={edition.id}
                        raceSlug={edition.slug}
                        selectedRiders={rosterOptions.filter((rider) => rider.isSelected)}
                        conferences={pressConferences}
                        canPublish={
                          raceUserContext.registration.rosterCount >= edition.minimumRosterSize &&
                          !["in_progress", "completed", "cancelled"].includes(edition.status ?? "planned")
                        }
                        loadError={pressConferencesError}
                        rivalryPrompt={preRaceRivalryPrompt}
                        gameYear={calendar.gameYear}
                        reputationPoints={raceUserContext.reputationPoints}
                      />
                    </div>
                  ) : null}
                  <RaceRewardDetails
                    edition={edition}
                    gameYear={calendar.gameYear}
                    className="mt-3"
                  />
                  {!isFederationSelection &&
                  raceUserContext.registration?.status === "accepted" ? (
                    <FanClubRaceBoostCard
                      boost={fanClubRaceBoostResult.boost}
                    />
                  ) : null}
                </div>

                <section className="rounded-2xl border border-[#315B3E]/15 bg-white p-6 shadow-sm">
                  <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#176951]">
                    Informations
                  </p>
                  <dl className="mt-5 space-y-4">
                    <DefinitionRow
                      label="Dates"
                      value={formatDateRange(startDate, endDate)}
                    />
                    <DefinitionRow
                      label="Première étape"
                      value={formatDeparture(edition.stages[0]?.departureAt)}
                    />
                    <DefinitionRow
                      label="Créneau"
                      value={`${RACE_DAY_SLOT_CONFIG[edition.stages[0]?.daySlot ?? "late"].label} · ${RACE_DAY_SLOT_CONFIG[edition.stages[0]?.daySlot ?? "late"].registrationCutoffLabel}`}
                    />
                    <DefinitionRow
                      label="Clôture"
                      value={formatDeparture(
                        getRaceRegistrationDeadline({
                          edition,
                          divisionCode: raceUserContext.divisionCode,
                        }),
                      )}
                    />
                    <DefinitionRow
                      label="Retrait possible jusqu’au"
                      value={formatDeparture(edition.withdrawalClosesAt)}
                    />
                    <DefinitionRow
                      label="Réputation minimale"
                      value={
                        edition.minimumReputation === null
                          ? "À définir"
                          : `${edition.minimumReputation} pts`
                      }
                    />
                  </dl>
                </section>

                {edition.raceFormat === "stage_race" ? (
                  <SecondaryClassifications edition={edition} />
                ) : null}
              </aside>
            </div>
          </div>
        </article>
      </section>
    </main>
  );
}

function groupRacePastWinners(winners: RacePastWinner[]) {
  const podiums = new Map<
    number,
    {
      gameYear: number;
      seasonName: string;
      winners: RacePastWinner[];
    }
  >();

  for (const winner of winners) {
    const podium = podiums.get(winner.gameYear) ?? {
      gameYear: winner.gameYear,
      seasonName: winner.seasonName,
      winners: [],
    };
    podium.winners.push(winner);
    podiums.set(winner.gameYear, podium);
  }

  return [...podiums.values()]
    .sort((first, second) => second.gameYear - first.gameYear)
    .map((podium) => ({
      ...podium,
      winners: podium.winners.sort(
        (first, second) => first.finalRank - second.finalRank,
      ),
    }));
}

async function EntryRosterSelector({
  competitionType,
  ...props
}: ComponentProps<typeof RaceRosterSelector> & {
  competitionType: RaceCalendarEdition["competitionType"];
}) {
  const riderGroups = competitionType === "standard"
    ? await getCurrentRiderGroups().catch(() => undefined)
    : undefined;
  return <RaceRosterSelector {...props} riderGroups={riderGroups} />;
}

function RegistrationPanel({
  edition,
  currentDayNumber,
  gameYear,
  context,
  contextError,
  riders,
  rosterError,
  rosterOverflow,
  riderJersey,
  championshipJerseys,
  restrictedAccessDenied,
  publishedLeaderRiderIds,
}: {
  edition: RaceCalendarEdition;
  currentDayNumber: number;
  gameYear: number;
  context: CurrentRaceUserContext;
  contextError: string | null;
  riders: RaceRosterOption[];
  rosterError: string | null;
  rosterOverflow: boolean;
  riderJersey: RiderJerseyAppearance;
  championshipJerseys: Record<string, RiderJerseyAppearance>;
  restrictedAccessDenied: "local" | "regional" | null;
  publishedLeaderRiderIds: string[];
}) {
  const registration = context.registration;
  const isEliteRace =
    edition.competitionType === "standard" && edition.categoryCode === "elite";
  const isEliteTeam = context.divisionCode === "elite";
  const isWildcardRequest = isEliteRace && !isEliteTeam;
  const registrationDeadline = getRaceRegistrationDeadline({
    edition,
    divisionCode: context.divisionCode,
  });
  const raceStageStatuses = edition.stages.map(
    (stage) => getStageLiveState(stage).status,
  );
  const hasScheduledStage = raceStageStatuses.includes("scheduled");
  const isRaceFinished = raceStageStatuses.every(
    (status) => status === "finished" || status === "cancelled",
  );
  const needsRosterCompletion =
    edition.competitionType === "standard" &&
    registration?.status === "accepted" &&
    registration.rosterCount < edition.minimumRosterSize &&
    isUnderfilledRaceRosterCorrectionOpen({ edition, currentDayNumber });
  const hasConfirmedRoster =
    registration?.status === "accepted" &&
    registration.rosterCount >= edition.minimumRosterSize;
  const withdrawalClosesAt =
    registration?.withdrawalClosesAt ?? edition.withdrawalClosesAt;
  const canWithdraw =
    hasConfirmedRoster && isBeforeRegistrationDeadline(withdrawalClosesAt);
  const canEditRoster =
    edition.competitionType === "standard" &&
    hasConfirmedRoster &&
    edition.status === "registration_open" &&
    edition.registrationPolicy === "open" &&
    isBeforeRegistrationDeadline(edition.registrationClosesAt) &&
    canWithdraw &&
    raceStageStatuses.every((status) => status === "scheduled");
  const canReactivate =
    registration?.status !== "withdrawn" ||
    isBeforeRegistrationDeadline(withdrawalClosesAt);
  const availability = getRegistrationAvailability({
    policy: edition.registrationPolicy,
    closesAt: registrationDeadline,
    minimumReputation: edition.minimumReputation,
    reputationPoints: context.reputationPoints,
  });
  const missingReputation = Math.max(
    (edition.minimumReputation ?? 0) - context.reputationPoints,
    0,
  );
  const raceExperience = getRaceExperienceAvailability(edition.stages);

  if (isRaceFinished) {
    return (
      <section className="rounded-2xl border border-[#315B3E]/15 bg-white p-6 shadow-sm">
        <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#66877C]">
          Inscription archivée
        </p>
        <h2 className="mt-3 text-xl font-black text-[#0B302B]">
          Course terminée
        </h2>
        <p className="mt-3 text-sm font-semibold leading-6 text-[#66877C]">
          Cette inscription n’est plus active et aucune modification de la
          composition ou de la préparation n’est possible.
        </p>
        {raceExperience ? (
          <RaceExperienceLink
            slug={edition.slug}
            availability={raceExperience}
          />
        ) : null}
      </section>
    );
  }

  if (isFederationSelectionEdition(edition)) {
    return (
      <section className="rounded-2xl border border-[#315B3E]/15 bg-[#0B302B] p-6 text-white shadow-[0_18px_45px_rgba(7,26,23,0.2)]">
        <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#9BE0BC]">
          Sélections nationales
        </p>
        <h2 className="mt-3 text-xl font-black">
          Inscription gérée par les fédérations
        </h2>
        <p className="mt-3 text-sm font-semibold leading-6 text-[#D6DFD2]">
          Les équipes sont les nations. La startlist ci-contre est actualisée
          à partir des choix du président et des confirmations données par les
          DS ; aucune inscription individuelle n’est possible sur cette fiche.
        </p>
        <span className="mt-5 inline-flex rounded-full bg-emerald-400/15 px-3 py-1.5 text-xs font-black uppercase tracking-wider text-[#9BE0BC]">
          {edition.engagedRiderCount} coureur
          {edition.engagedRiderCount > 1 ? "s" : ""} confirmé
          {edition.engagedRiderCount > 1 ? "s" : ""}
        </span>
        {hasScheduledStage ? (
          <p className="mt-4 text-xs font-semibold leading-5 text-[#A9C6BB]">
            Les favoris se recalculent automatiquement à chaque mise à jour de
            la sélection officielle.
          </p>
        ) : null}
        {raceExperience ? (
          <RaceExperienceLink
            slug={edition.slug}
            availability={raceExperience}
          />
        ) : null}
      </section>
    );
  }

  if (restrictedAccessDenied) {
    return (
      <section className="rounded-2xl border border-[#F2C94C]/35 bg-[#0B302B] p-6 text-white shadow-[0_18px_45px_rgba(7,26,23,0.2)]">
        <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#F7DA72]">
          {restrictedAccessDenied === "local"
            ? "Course locale"
            : "Course régionale"}
        </p>
        <h2 className="mt-3 text-xl font-black">Inscription non accessible</h2>
        <p className="mt-3 text-sm font-semibold leading-6 text-[#D6DFD2]">
          {restrictedAccessDenied === "local"
            ? `Cette course est réservée aux équipes enregistrées en ${edition.countryName}.`
            : "Cette course est réservée aux équipes amateures de son continent."}{" "}
          Vous pouvez consulter son parcours, sa startlist et ses résultats,
          mais votre équipe ne peut pas s’y inscrire.
        </p>
        {raceExperience ? (
          <RaceExperienceLink slug={edition.slug} availability={raceExperience} />
        ) : null}
      </section>
    );
  }

  if (needsRosterCompletion) {
    return (
      <section className="rounded-2xl border border-[#EF5B65]/60 bg-[#351D20] p-6 text-white shadow-[0_18px_45px_rgba(66,20,25,0.24)]">
        <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#FF9EA6]">
          Réinscription requise
        </p>
        <h2 className="mt-3 text-xl font-black">
          Votre start-list est incomplète
        </h2>
        <p className="mt-3 text-sm leading-6 text-[#F4D7D9]">
          Un ou plusieurs coureurs ne sont plus disponibles pour cette course
          (blessure, transfert ou conflit prioritaire). Il reste{" "}
          {registration.rosterCount} engagé
          {registration.rosterCount > 1 ? "s" : ""}, alors que cette course en
          exige au moins {edition.minimumRosterSize}. Les coureurs toujours
          engagés restent verrouillés ; complétez la composition avant le
          départ.
        </p>

        {rosterOverflow ? (
          <RosterArbitrationRegistrationNotice />
        ) : contextError ? (
          <RegistrationNotice tone="error">{contextError}</RegistrationNotice>
        ) : rosterError ? (
          <RegistrationNotice tone="error">{rosterError}</RegistrationNotice>
        ) : riders.length > 0 ? (
          <form action={completeUnderfilledRaceRosterAction} className="mt-5">
            <input type="hidden" name="editionId" value={edition.id} />
            <input type="hidden" name="slug" value={edition.slug} />
            <EntryRosterSelector
              competitionType={edition.competitionType}
              gameYear={gameYear}
              riders={riders}
              minimum={edition.minimumRosterSize}
              maximum={edition.maximumRosterSize}
              jersey={riderJersey}
              championshipJerseys={championshipJerseys}
              isStageRace={edition.raceFormat === "stage_race"}
              lockInitiallySelected
              submitLabel="Réinscrire les coureurs"
            />
          </form>
        ) : (
          <RegistrationNotice tone="warning">
            Aucun coureur supplémentaire n’est actuellement disponible dans
            votre effectif.
          </RegistrationNotice>
        )}
      </section>
    );
  }

  if (hasConfirmedRoster) {
    const selectedRiders = riders.filter((rider) => rider.isSelected);

    return (
      <section className="rounded-2xl border border-emerald-400/35 bg-[#0B302B] p-6 text-white shadow-[0_18px_45px_rgba(7,26,23,0.2)]">
        <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#9BE0BC]">
          Inscription
        </p>
        <h2 className="mt-3 text-xl font-black">Équipe inscrite</h2>
        <p className="mt-3 text-sm leading-6 text-[#D6DFD2]">
          Votre participation est acceptée avec {registration.rosterCount}{" "}
          coureur{registration.rosterCount > 1 ? "s" : ""}.{" "}
          {canEditRoster
            ? "Vous pouvez encore ajuster cet effectif sans annuler votre inscription."
            : "La composition est désormais verrouillée."}
        </p>
        <span className="mt-5 inline-flex rounded-full bg-emerald-400/15 px-3 py-1.5 text-xs font-black uppercase tracking-wider text-[#9BE0BC]">
          Acceptée · {registration.rosterCount} engagé
          {registration.rosterCount > 1 ? "s" : ""}
        </span>

        {selectedRiders.length > 0 ? (
          <details className="group mt-4 rounded-xl border border-white/10 bg-white/5">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-xs font-black text-[#D6DFD2]">
              <span>Composition actuelle</span>
              <span className="rounded-full bg-white/10 px-2 py-1 text-[10px] text-[#9BE0BC]">
                {selectedRiders.length} coureurs
              </span>
            </summary>
            <ul className="space-y-2 border-t border-white/10 px-4 py-3 text-xs font-bold text-[#D6DFD2]">
              {selectedRiders.map((rider) => (
                <li key={rider.riderId} className="flex items-center">
                  <Link
                    href={`/jeu/coureurs/${rider.riderId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-3 rounded-lg transition hover:text-[#9BE0BC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9BE0BC]"
                  >
                    <RiderAvatar
                      profileKey={rider.avatarProfileKey}
                      seed={rider.avatarSeed}
                      riderId={rider.riderId}
                      age={rider.age}
                      jersey={championshipJerseys[rider.riderId] ?? riderJersey}
                      label={`Portrait généré de ${rider.firstName} ${rider.lastName}`}
                      className="h-9 w-9"
                    />
                    <span>
                      {rider.firstName} {rider.lastName}{" "}
                      <span aria-hidden="true">↗</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </details>
        ) : null}

        {canEditRoster && rosterOverflow ? <RosterArbitrationRegistrationNotice /> : null}

        {canEditRoster && !contextError && !rosterError &&
        selectedRiders.length === registration.rosterCount ? (
          <details className="group mt-4 rounded-xl border border-emerald-300/25 bg-white/5">
            <summary className="cursor-pointer px-4 py-3 text-sm font-black text-[#9BE0BC]">
              Modifier les coureurs engagés
            </summary>
            <div className="border-t border-white/10 px-4 pb-5 pt-2">
              <p className="text-xs font-semibold leading-5 text-[#D6DFD2]">
                Ajoutez ou retirez des coureurs et réattribuez leurs rôles avant
                le gel de la startlist. Les réglages propres à chaque étape
                restent inchangés.
              </p>
              <form action={updateRaceRosterAction}>
                <input type="hidden" name="editionId" value={edition.id} />
                <input type="hidden" name="slug" value={edition.slug} />
                {selectedRiders.map((rider) => (
                  <span key={rider.riderId} className="hidden">
                    <input
                      type="hidden"
                      name="expectedRiderIds"
                      value={rider.riderId}
                    />
                    <input
                      type="hidden"
                      name="expectedRiderRoles"
                      value={`${rider.riderId}:${rider.currentRole}`}
                    />
                  </span>
                ))}
                <EntryRosterSelector
                  competitionType={edition.competitionType}
                  gameYear={gameYear}
                  riders={rosterOverflow ? selectedRiders : riders}
                  minimum={edition.minimumRosterSize}
                  maximum={edition.maximumRosterSize}
                  jersey={riderJersey}
                  championshipJerseys={championshipJerseys}
                  isStageRace={edition.raceFormat === "stage_race"}
                  selectionOnly
                  allowRoleEditing
                  lockedRiderIds={publishedLeaderRiderIds}
                  submitLabel="Enregistrer la composition et les rôles"
                />
              </form>
            </div>
          </details>
        ) : null}

        {hasScheduledStage ? (
          <Link
            href={`/jeu/preparation-course?course=${edition.slug}`}
            className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-[#F2C94C]/35 bg-[#F2C94C]/12 px-4 py-3 text-xs font-black text-[#F7DA73] transition hover:border-[#F2C94C] hover:bg-[#F2C94C]/20"
          >
            <span>Préparer les rôles, la stratégie et le matériel</span>
            <span aria-hidden="true">→</span>
          </Link>
        ) : null}

        {raceExperience ? (
          <RaceExperienceLink
            slug={edition.slug}
            availability={raceExperience}
          />
        ) : null}

        {canWithdraw ? (
          <form action={withdrawRaceRosterAction}>
            <input type="hidden" name="editionId" value={edition.id} />
            <input type="hidden" name="slug" value={edition.slug} />
            <RaceWithdrawButton />
          </form>
        ) : (
          <p className="mt-4 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-xs font-semibold leading-5 text-[#D6DFD2]">
            La startlist est figée : cette inscription ne peut plus être
            retirée.
          </p>
        )}
      </section>
    );
  }

  if (registration?.status === "pending") {
    const selectedRiders = riders.filter((rider) => rider.isSelected);
    const canWithdrawRequest = isBeforeRegistrationDeadline(
      edition.wildcardClosesAt,
    );

    return (
      <section className="rounded-2xl border border-[#F2C94C]/45 bg-[#2F321F] p-6 text-white shadow-[0_18px_45px_rgba(45,42,19,0.2)]">
        <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#F7DA72]">
          Invitation
        </p>
        <h2 className="mt-3 text-xl font-black">
          Demande d’invitation transmise
        </h2>
        <p className="mt-3 text-sm leading-6 text-[#E7E1C8]">
          Les {registration.rosterCount} coureurs propos&eacute;s sont
          r&eacute;serv&eacute;s dans leur agenda jusqu&apos;&agrave; la
          d&eacute;cision de l&apos;organisateur, 24 heures avant le
          d&eacute;part.
        </p>
        <span className="mt-5 inline-flex rounded-full bg-[#F2C94C]/15 px-3 py-1.5 text-xs font-black uppercase tracking-wider text-[#F7DA72]">
          En attente &middot; {registration.rosterCount} coureurs
        </span>

        {selectedRiders.length > 0 ? (
          <ul className="mt-4 space-y-2 rounded-xl border border-white/10 bg-white/5 p-4 text-xs font-bold text-[#E7E1C8]">
            {selectedRiders.map((rider) => (
              <li key={rider.riderId} className="flex items-center">
                <Link
                  href={`/jeu/coureurs/${rider.riderId}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-3 rounded-lg transition hover:text-[#F7DA72] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F7DA72]"
                >
                  <RiderAvatar
                    profileKey={rider.avatarProfileKey}
                    seed={rider.avatarSeed}
                    riderId={rider.riderId}
                    age={rider.age}
                    jersey={championshipJerseys[rider.riderId] ?? riderJersey}
                    label={`Portrait de ${rider.firstName} ${rider.lastName}`}
                    className="h-9 w-9"
                  />
                  <span>
                    {rider.firstName} {rider.lastName}{" "}
                    <span aria-hidden="true">&#8599;</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : null}

        {selectedRiders.length > 0 && hasScheduledStage ? (
          <Link
            href={`/jeu/preparation-course?course=${edition.slug}`}
            className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-[#F2C94C]/35 bg-[#F2C94C]/12 px-4 py-3 text-xs font-black text-[#F7DA73] transition hover:border-[#F2C94C] hover:bg-[#F2C94C]/20"
          >
            <span>Préparer la course avant la réponse WildCard</span>
            <span aria-hidden="true">→</span>
          </Link>
        ) : null}
        <p className="mt-3 text-xs font-semibold leading-5 text-[#E7E1C8]">
          Vous pouvez aussi programmer une reconnaissance depuis les{" "}
          <Link href="/jeu/entrainement?onglet=reconnaissance" className="underline underline-offset-2">
            stages de reconnaissance
          </Link>
          . En cas de refus, elle est annulée sans remboursement des frais.
        </p>

        {canWithdrawRequest ? (
          <form action={withdrawEliteWildcardRequestAction}>
            <input type="hidden" name="editionId" value={edition.id} />
            <input type="hidden" name="slug" value={edition.slug} />
            <button
              type="submit"
              className="mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-red-200/30 bg-red-300/10 px-4 py-2.5 text-sm font-black text-red-100 transition hover:bg-red-300/20"
            >
              Retirer la demande
            </button>
          </form>
        ) : (
          <p className="mt-4 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-xs font-semibold leading-5 text-[#E7E1C8]">
            La demande est en cours d&apos;arbitrage.
          </p>
        )}
      </section>
    );
  }

  if (registration?.status === "rejected") {
    return (
      <section className="rounded-2xl border border-[#EF5B65]/55 bg-[#351D20] p-6 text-white shadow-[0_18px_45px_rgba(66,20,25,0.22)]">
        <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#FF9EA6]">
          Invitation
        </p>
        <h2 className="mt-3 text-xl font-black">Invitation refus&eacute;e</h2>
        <p className="mt-3 text-sm leading-6 text-[#F4D7D9]">
          L&apos;organisateur n&apos;a pas retenu votre candidature. Les
          cr&eacute;neaux des coureurs propos&eacute;s ont &eacute;t&eacute;
          lib&eacute;r&eacute;s dans leur agenda.
        </p>
        <span className="mt-5 inline-flex rounded-full bg-[#EF5B65]/15 px-3 py-1.5 text-xs font-black uppercase tracking-wider text-[#FF9EA6]">
          Refus&eacute;e
        </span>
      </section>
    );
  }

  if (isWildcardRequest) {
    return (
      <section className="rounded-2xl border border-[#F2C94C]/30 bg-[#0B302B] p-6 text-white shadow-[0_18px_45px_rgba(7,26,23,0.2)]">
        <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#F7DA72]">
          Course Elite
        </p>
        <h2 className="mt-3 text-xl font-black">Demander une invitation</h2>
        <p className="mt-3 text-sm leading-6 text-[#D6DFD2]">
          Proposez {edition.minimumRosterSize} &agrave;{" "}
          {edition.maximumRosterSize} coureurs. Leur agenda sera bloqu&eacute;
          jusqu&apos;&agrave; l&apos;arbitrage &agrave; J-1.
        </p>

        <div className="mt-5 flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-4 py-3">
          <span className="text-xs font-bold text-[#BFD1C6]">
            Votre r&eacute;putation
          </span>
          <span className="font-black text-[#F2C94C]">
            {context.reputationPoints} pts
          </span>
        </div>

        {contextError ? (
          <RegistrationNotice tone="error">{contextError}</RegistrationNotice>
        ) : rosterError ? (
          <RegistrationNotice tone="error">{rosterError}</RegistrationNotice>
        ) : !canReactivate ? (
          <RegistrationNotice tone="warning">
            Cette demande retir&eacute;e ne peut plus &ecirc;tre
            r&eacute;activ&eacute;e apr&egrave;s la cl&ocirc;ture.
          </RegistrationNotice>
        ) : availability === "open" && rosterOverflow ? (
          <RosterArbitrationRegistrationNotice />
        ) : availability === "open" ? (
          <form action={registerRaceRosterAction} className="mt-5">
            <input type="hidden" name="editionId" value={edition.id} />
            <input type="hidden" name="slug" value={edition.slug} />
            {isReputationFeatureEnabled(gameYear) ? (
              <fieldset className="mb-4 rounded-xl border border-[#F2C94C]/25 bg-white/5 p-3">
                <legend className="px-1 text-xs font-black uppercase tracking-[0.14em] text-[#F7DA72]">
                  Appui de la candidature
                </legend>
                <p className="mt-1 text-[10px] font-semibold leading-4 text-[#D6DFD2]">
                  Les points sont réservés jusqu’à la décision. L’appui renforce le dossier sans garantir la Wild Card.
                </p>
                <div className="mt-3 grid gap-2">
                  {WILDCARD_REPUTATION_COMMITMENTS.map((option) => {
                    const locked = option.amount > 0 && (
                      context.reputationPoints < REPUTATION_FEATURE_THRESHOLDS.wildcardSupport ||
                      context.reputationPoints < option.amount
                    );
                    return (
                      <label key={option.amount} className={`flex items-start gap-2 rounded-lg border px-3 py-2 ${locked ? "cursor-not-allowed border-white/10 opacity-55" : "cursor-pointer border-white/15 bg-black/10"}`}>
                        <input
                          type="radio"
                          name="wildcardCommitmentAmount"
                          value={option.amount}
                          defaultChecked={option.amount === 0}
                          disabled={locked}
                          className="mt-0.5 accent-[#F2C94C]"
                        />
                        <span>
                          <span className="block text-xs font-black text-white">{option.label}</span>
                          <span className="mt-0.5 block text-[10px] font-semibold leading-4 text-[#D6DFD2]">{option.description}</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
                {context.reputationPoints < REPUTATION_FEATURE_THRESHOLDS.wildcardSupport ? (
                  <p className="mt-2 text-[10px] font-bold text-[#F7DA72]">
                    Appui disponible à {REPUTATION_FEATURE_THRESHOLDS.wildcardSupport} points de réputation.
                  </p>
                ) : null}
              </fieldset>
            ) : null}
            {riders.length > 0 ? (
              <EntryRosterSelector
                competitionType={edition.competitionType}
                gameYear={gameYear}
                riders={riders}
                minimum={edition.minimumRosterSize}
                maximum={edition.maximumRosterSize}
                jersey={riderJersey}
                championshipJerseys={championshipJerseys}
                isStageRace={edition.raceFormat === "stage_race"}
                submitLabel="Demander une invitation"
              />
            ) : (
              <RegistrationNotice tone="warning">
                Aucun coureur actif n&apos;est disponible dans votre effectif.
              </RegistrationNotice>
            )}
          </form>
        ) : (
          <RegistrationNotice tone="warning">
            Les demandes d’invitation ferment 24 heures avant le d&eacute;part
            afin de permettre l&apos;arbitrage.
          </RegistrationNotice>
        )}
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-white/10 bg-[#0B302B] p-6 text-white shadow-[0_18px_45px_rgba(7,26,23,0.2)]">
      <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#9BE0BC]">
        Inscription
      </p>
      <h2 className="mt-3 text-xl font-black">
        {registration?.status === "withdrawn"
          ? "Réinscrire votre équipe"
          : registration?.status === "accepted"
            ? "Finaliser la composition"
            : "Engager votre équipe"}
      </h2>

      {edition.competitionType === "standard" ? null : (
        <p className="mt-3 text-sm leading-6 text-[#D6DFD2]">
          Seuls les coureurs de nationalité {edition.countryName} peuvent
          participer. Le championnat accepte au maximum 200 coureurs.
        </p>
      )}

      {raceExperience ? (
        <RaceExperienceLink slug={edition.slug} availability={raceExperience} />
      ) : null}

      <div className="mt-5 flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-4 py-3">
        <span className="text-xs font-bold text-[#BFD1C6]">
          Votre réputation
        </span>
        <span className="font-black text-[#F2C94C]">
          {context.reputationPoints} pts
        </span>
      </div>

      {contextError ? (
        <RegistrationNotice tone="error">{contextError}</RegistrationNotice>
      ) : rosterError ? (
        <RegistrationNotice tone="error">{rosterError}</RegistrationNotice>
      ) : !canReactivate ? (
        <RegistrationNotice tone="warning">
          Votre retrait est définitif pour cette course : la startlist du
          créneau est déjà figée.
        </RegistrationNotice>
      ) : availability === "open" && rosterOverflow ? (
        <RosterArbitrationRegistrationNotice />
      ) : availability === "open" ? (
        <form action={registerRaceRosterAction} className="mt-5">
          <input type="hidden" name="editionId" value={edition.id} />
          <input type="hidden" name="slug" value={edition.slug} />
          {riders.length > 0 ? (
            <EntryRosterSelector
              competitionType={edition.competitionType}
              gameYear={gameYear}
              riders={riders}
              minimum={edition.minimumRosterSize}
              maximum={edition.maximumRosterSize}
              jersey={riderJersey}
              championshipJerseys={championshipJerseys}
              isStageRace={edition.raceFormat === "stage_race"}
            />
          ) : (
            <RegistrationNotice tone="warning">
              Aucun coureur actif n’est disponible dans votre effectif.
            </RegistrationNotice>
          )}
        </form>
      ) : availability === "closed" ? (
        <RegistrationNotice tone="warning">
          Les inscriptions sont fermées : le gel du créneau (
          {
            RACE_DAY_SLOT_CONFIG[edition.stages[0]?.daySlot ?? "late"]
              .registrationCutoffHour
          }{" "}
          h) est dépassé.
        </RegistrationNotice>
      ) : availability === "reputation_locked" ? (
        <RegistrationNotice tone="warning">
          Cette course {edition.categoryName} nécessite au minimum{" "}
          <strong>{edition.minimumReputation} points de réputation</strong>.
          Vous en avez {context.reputationPoints} : il vous manque encore{" "}
          {missingReputation} point{missingReputation > 1 ? "s" : ""}.
        </RegistrationNotice>
      ) : (
        <RegistrationNotice tone="neutral">
          Les paliers de réputation de cette catégorie seront bientôt annoncés.
          L’inscription reste verrouillée jusque-là.
        </RegistrationNotice>
      )}
    </section>
  );
}

function RosterArbitrationRegistrationNotice() {
  return (
    <RegistrationNotice tone="warning">
      <span className="block">Votre effectif dépasse le plafond autorisé. Libérez les coureurs en trop avant d’engager votre équipe.</span>
      <Link href={ROSTER_ARBITRATION_HREF} className="mt-2 inline-flex font-black underline underline-offset-2">
        Régulariser l’effectif
      </Link>
    </RegistrationNotice>
  );
}

function RaceExperienceLink({
  slug,
  availability,
}: {
  slug: string;
  availability: "live" | "replay";
}) {
  return (
    <Link
      href={getRaceResultsHref(slug)}
      className="mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#F2C94C] px-4 text-center text-xs font-black uppercase tracking-[0.12em] text-[#183F37] transition hover:-translate-y-0.5 hover:bg-[#FFDB63] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2C94C] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B302B]"
    >
      <span aria-hidden="true">{availability === "live" ? "●" : "▶"}</span>
      {availability === "live"
        ? "Suivre la course en direct"
        : "Voir le replay et les résultats"}
    </Link>
  );
}

async function EngagedRidersSection({
  edition,
  riders,
  hasError,
}: {
  edition: RaceCalendarEdition;
  riders: RaceEngagedRider[];
  hasError: boolean;
}) {
  const isFederationSelection = isFederationSelectionEdition(edition);
  const teams = new Map<
    string,
    {
      teamName: string;
      teamShortName: string | null;
      teamCountryCode: string;
      riders: RaceEngagedRider[];
    }
  >();

  for (const rider of riders) {
    const team = teams.get(rider.teamId) ?? {
      teamName: rider.teamName,
      teamShortName: rider.teamShortName,
      teamCountryCode: rider.teamCountryCode,
      riders: [],
    };
    team.riders.push(rider);
    teams.set(rider.teamId, team);
  }

  const standardTeamLimit =
    edition.fieldLimit ??
    (edition.categoryCode === "national" ||
    edition.categoryCode === "continental"
      ? 30
      : 24);
  const nationJerseys = isFederationSelection
    ? await loadNationalFederationJerseyDesignsByCountryCode([...teams.values()].map((team) => team.teamCountryCode))
    : new Map();

  return (
    <section
      id="peloton"
      className="mt-8 scroll-mt-24 rounded-2xl border border-[#315B3E]/15 bg-white p-6"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#176951]">
            {isFederationSelection ? "Sélections nationales" : "Peloton"}
          </p>
          <h2 className="mt-2 text-xl font-black text-[#0B302B]">
            {isFederationSelection
              ? "Startlist officielle"
              : "Coureurs engagés"}
          </h2>
          {isFederationSelection ? (
            <p className="mt-2 text-xs font-semibold text-[#688176]">
              Mise à jour selon les confirmations des DS.
            </p>
          ) : null}
        </div>
        <span className="rounded-full bg-[#D7EEE8] px-3 py-1.5 text-xs font-black text-[#176951]">
          {isFederationSelection
            ? `${teams.size} nations · ${riders.length} coureurs`
            : edition.competitionType === "standard"
            ? `${teams.size} / ${standardTeamLimit} équipes · ${riders.length} coureurs`
            : `${riders.length} / 200 coureurs · ${teams.size} équipes`}
        </span>
      </div>

      <RaceFavoritesPanel
        edition={edition}
        riders={edition.engagedRiders}
        className="mt-5"
      />

      {riders.length > 0 ? (
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {[...teams.entries()].map(([teamId, team]) => (
            <article
              key={teamId}
              className="rounded-xl border border-[#315B3E]/15 bg-[#F6FAF7] p-4"
            >
              <div className="flex items-center gap-2">
                {isFederationSelection ? <NationalFederationJersey countryCode={team.teamCountryCode} countryName={team.teamName}
                  design={nationJerseys.get(team.teamCountryCode.toUpperCase())} className="mr-1 h-16 w-14 shrink-0 drop-shadow-md" /> : null}
                <span
                  className={`fi fi-${team.teamCountryCode.toLowerCase()} shrink-0 rounded shadow-sm`}
                  role="img"
                  aria-label={`Drapeau de l’équipe ${team.teamName}`}
                />
                <Link
                  href={
                    isFederationSelection
                      ? `/jeu/nations/${team.teamCountryCode.toLowerCase()}`
                      : `/jeu/equipes/${teamId}`
                  }
                  className="font-black text-[#0B302B] underline decoration-[#176951]/30 underline-offset-4 transition hover:text-[#176951]"
                >
                  {team.teamName}
                </Link>
              </div>
              <ul className="mt-3 space-y-2">
                {team.riders.map((rider) => (
                  <li
                    key={rider.riderId}
                    className="text-sm font-semibold text-[#557064]"
                  >
                    <Link
                      href={`/jeu/coureurs/${rider.riderId}`}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-2 rounded transition hover:text-[#176951] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#176951]"
                    >
                      <span
                        className={`fi fi-${rider.countryCode.toLowerCase()} shrink-0 rounded`}
                        role="img"
                        aria-label={`Drapeau ${rider.countryCode}`}
                      />
                      {rider.riderName}
                      <span aria-hidden="true">↗</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      ) : (
        <p className="mt-4 rounded-xl border border-dashed border-[#315B3E]/25 bg-[#F6FAF7] px-5 py-5 text-sm font-semibold leading-6 text-[#688176]">
          {hasError
            ? "La liste des engagés est momentanément indisponible."
            : isFederationSelection
              ? "Aucun coureur n’est encore confirmé. La startlist apparaîtra au fil des validations des DS."
              : "Aucun coureur n’est encore engagé. La liste sera mise à jour immédiatement après chaque inscription."}
        </p>
      )}
    </section>
  );
}

function RegistrationNotice({
  children,
  tone,
}: {
  children: React.ReactNode;
  tone: "warning" | "neutral" | "error";
}) {
  const className =
    tone === "warning"
      ? "border-amber-300/35 bg-amber-300/10 text-amber-100"
      : tone === "error"
        ? "border-red-300/35 bg-red-300/10 text-red-100"
        : "border-white/15 bg-white/5 text-[#D6DFD2]";

  return (
    <p
      className={`mt-5 rounded-xl border px-4 py-3 text-sm font-semibold leading-6 ${className}`}
    >
      {children}
    </p>
  );
}

function StageCard({
  stage,
  showStageNumber,
  weather,
  forecastAvailableInDays,
  weatherCenterLevel,
}: {
  stage: RaceCalendarEdition["stages"][number];
  showStageNumber: boolean;
  weather: RaceWeather | null;
  forecastAvailableInDays: number;
  weatherCenterLevel: number;
}) {
  const formCost = getStageFormCostRange(stage);

  return (
    <article className="grid gap-4 rounded-2xl border border-[#315B3E]/15 bg-white p-4 shadow-sm sm:grid-cols-[90px_minmax(0,0.85fr)_minmax(240px,1.15fr)] sm:items-center sm:p-5">
      <div>
        <p className="text-xs font-extrabold uppercase tracking-wider text-[#688176]">
          J{stage.dayNumber} · {RACE_DAY_SLOT_CONFIG[stage.daySlot].shortLabel}
        </p>
        <p className="mt-1 font-black text-[#0B302B]">
          {showStageNumber ? `Étape ${stage.stageNumber}` : "Classique"}
        </p>
      </div>

      <div className="min-w-0">
        <h3 className="truncate font-black text-[#0B302B]">{stage.name}</h3>
        <p className="mt-1 text-sm font-semibold text-[#688176]">
          {RACE_STAGE_TYPE_LABELS[stage.stageType]} ·{" "}
          {getRaceProfileLabel(stage)} ·{" "}
          {formatDistance(stage.distanceKm)} km
        </p>
        {weather ? (
          <p className="mt-2 inline-flex rounded-full bg-[#EAF5F3] px-3 py-1 text-[10px] font-black uppercase tracking-wide text-[#176951]">
            {weatherLabel(weather)} · {weather.temperatureC} °C · vent{" "}
            {weather.windSpeedKph} km/h
          </p>
        ) : weatherCenterLevel > 0 ? (
          <p className="mt-2 text-[10px] font-bold text-[#688176]">
            Prévision disponible dans {forecastAvailableInDays} jour(s)
          </p>
        ) : (
          <p className="mt-2 text-[10px] font-bold text-[#82918C]">
            Centre météo requis pour anticiper les conditions
          </p>
        )}
        <p
          className="mt-1 text-[11px] font-bold text-[#8A6A20]"
          title="Le coût exact dépend de la récupération du coureur."
        >
          Forme estimée −{formatFormCost(formCost.minimum)} à −
          {formatFormCost(formCost.maximum)}
        </p>
      </div>

      <div>
        <RaceStageProfile
          segments={stage.segments}
          compact
          weather={weather}
          weatherUnavailableLabel={
            weather
              ? null
              : weatherCenterLevel > 0
                ? `Prévision disponible dans ${forecastAvailableInDays} jour(s)`
                : "Centre météo requis pour anticiper les conditions"
          }
        />
        <p className="mt-1 text-[10px] font-bold uppercase tracking-wide text-[#789087]">
          {stage.segments.some((segment) => segment.prime)
            ? `${stage.segments.filter((segment) => segment.prime?.type === "mountain").length} GPM · ${stage.segments.filter((segment) => segment.prime?.type === "intermediate_sprint").length} SI`
            : "Aucun GPM/SI programmé"}
        </p>
      </div>
    </article>
  );
}

function weatherLabel(weather: RaceWeather) {
  return {
    clear: "Soleil",
    cloudy: "Nuageux",
    wind: "Venteux",
    rain: "Pluie",
    storm: "Orage",
    snow: "Neige",
  }[weather.condition];
}

function formatFormCost(value: number) {
  return value.toLocaleString("fr-FR", { maximumFractionDigits: 1 });
}

function FanClubRaceBoostCard({
  boost,
}: {
  boost: FanClubRaceBoost | null;
}) {
  return (
    <section className="mt-3 overflow-hidden rounded-2xl border border-[#315B3E]/15 bg-[linear-gradient(145deg,#0B302B,#176951)] p-5 text-white shadow-sm">
      <p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#F2C94C]">
        Mobilisation des supporters
      </p>
      {boost ? (
        <>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-2xl font-black">
                +{formatRaceRating(boost.ratingBoost)}
              </p>
              <p className="text-xs font-bold text-white/70">
                sur la note principale du profil
              </p>
            </div>
            <p className="rounded-xl bg-white/10 px-3 py-2 text-sm font-black text-[#F2C94C]">
              70 MO → {formatRaceRating(boost.projectedMountainRatingAt70)} MO
            </p>
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-white/10 pt-4 text-xs">
            <DefinitionRowDark
              label="Supporters présents"
              value={boost.mobilizedSupporters.toLocaleString("fr-FR")}
            />
            <DefinitionRowDark
              label="Cars mobilisés"
              value={String(boost.carCount)}
            />
            <DefinitionRowDark
              label="Ferveur"
              value={`${formatRaceRating(boost.fervor)} / 100`}
            />
            <DefinitionRowDark
              label="Multiplicateur"
              value={`× ${formatRaceRating(boost.fervorMultiplier)}`}
            />
          </dl>
          <p className="mt-4 text-[11px] font-semibold leading-5 text-white/65">
            Bonus = min(3 ; √(supporters ÷ 100)) × (ferveur ÷ 100). ACC, END
            et RES reçoivent la moitié de cette valeur ; les autres notes
            restent inchangées.
          </p>
        </>
      ) : (
        <>
          <p className="mt-3 text-sm font-semibold leading-6 text-white/75">
            Aucun car n’est encore affecté à cette course. Sans supporters
            mobilisés, aucun bonus de note n’est appliqué.
          </p>
          <Link
            href="/jeu/fan-club?onglet=travel"
            className="mt-4 inline-flex min-h-10 items-center rounded-xl bg-[#F2C94C] px-4 text-xs font-black text-[#0B302B]"
          >
            Organiser un déplacement →
          </Link>
        </>
      )}
    </section>
  );
}

function DefinitionRowDark({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div>
      <dt className="font-bold text-white/60">{label}</dt>
      <dd className="mt-1 font-black text-white">{value}</dd>
    </div>
  );
}

function formatRaceRating(value: number) {
  return value.toLocaleString("fr-FR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function SecondaryClassifications({
  edition,
}: {
  edition: RaceCalendarEdition;
}) {
  const hasMountain =
    edition.raceFormat === "stage_race" &&
    edition.stages.some((stage) =>
      stage.segments.some((segment) => segment.prime?.type === "mountain"),
    );
  const hasSprint =
    edition.raceFormat === "stage_race" &&
    edition.stages.some((stage) =>
      stage.segments.some(
        (segment) => segment.prime?.type === "intermediate_sprint",
      ),
    );

  return (
    <section className="rounded-2xl border border-[#315B3E]/15 bg-[#F6FAF7] p-6">
      <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#176951]">
        Classements annexes
      </p>
      <div className="mt-4 space-y-3">
        <ClassificationRow
          label="Grand Prix de la montagne"
          isPresent={hasMountain}
        />
        <ClassificationRow label="Grand Prix du sprint" isPresent={hasSprint} />
      </div>
      <p className="mt-4 text-xs font-semibold leading-5 text-[#688176]">
        Les barèmes et résultats détaillés seront activés avec le moteur de
        simulation.
      </p>
    </section>
  );
}

function ClassificationRow({
  label,
  isPresent,
}: {
  label: string;
  isPresent: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-[#315B3E]/10 bg-white px-4 py-3">
      <span className="text-sm font-bold text-[#315B3E]">{label}</span>
      <span
        className={`rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wider ${
          isPresent
            ? "bg-[#D7EEE8] text-[#176951]"
            : "bg-[#EDF2EF] text-[#688176]"
        }`}
      >
        {isPresent ? "Prévu" : "Non prévu"}
      </span>
    </div>
  );
}

function DefinitionRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-[#315B3E]/10 pb-4 last:border-none last:pb-0">
      <dt className="text-sm font-semibold text-[#688176]">{label}</dt>
      <dd className="text-right text-sm font-black text-[#0B302B]">{value}</dd>
    </div>
  );
}

function RaceHeroStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[10px] font-extrabold uppercase tracking-wider text-white/65">
        {label}
      </p>
      <p className="mt-1 text-lg font-black">{value}</p>
    </div>
  );
}

function formatDistance(value: number) {
  return value.toLocaleString("fr-FR", {
    maximumFractionDigits: 0,
  });
}

function formatDateRange(
  startDate: string | undefined,
  endDate: string | undefined,
) {
  if (!startDate) {
    return "Non renseignées";
  }

  const formatter = new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  const formattedStart = formatter.format(new Date(`${startDate}T00:00:00Z`));

  if (!endDate || endDate === startDate) {
    return formattedStart;
  }

  return `${formattedStart} – ${formatter.format(
    new Date(`${endDate}T00:00:00Z`),
  )}`;
}

function formatDeparture(value: string | null | undefined) {
  if (!value) {
    return "Non renseignée";
  }

  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Paris",
  }).format(new Date(value));
}

function readSingleSearchParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
}
