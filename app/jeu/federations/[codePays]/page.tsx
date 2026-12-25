import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { BackToOfficeLink } from "@/components/game/back-to-office-link";
import { GameHeader } from "@/components/game/game-header";
import { NationalFederationView } from "@/components/game/national-federation-view";
import Link from "@/components/ui/app-link";
import { buildFederationObjectives } from "@/lib/game/federation-objectives";
import {
  FEDERATION_MANAGEMENT_START_GAME_YEAR,
  canAccessNationalFederationManagement,
  parseNationalFederationTab,
} from "@/lib/game/national-federations";
import { getAuthenticatedUser } from "@/lib/supabase/authenticated-user";
import { getStageLiveState } from "@/lib/game/race-live";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getGameHeaderData } from "@/services/game-header-data";
import { getAmateurTeamAffiliationState } from "@/services/amateur-team-affiliation";
import { getFederationChatOverview } from "@/services/federation-chat";
import { getFederationRaceManagement } from "@/services/federation-race-management";
import { getFederationCoursesState, getFederationRenown } from "@/services/federation-courses";
import { getFederationFinanceBaseline } from "@/services/federation-finances";
import { getFederationEquipmentState } from "@/services/federation-equipment";
import { getCurrentFederationRacePreparation } from "@/services/federation-race-preparation";
import { getFederationObjectiveMetrics } from "@/services/federation-objectives";
import { getFederationRaceCreationState } from "@/services/federation-race-creation";
import { getFederationGovernanceOverview } from "@/services/federation-governance";
import { getFederationInternationalResults } from "@/services/federation-international-results";
import { getFederationInfrastructureState } from "@/services/federation-infrastructures";
import { getFederationSelectionPool } from "@/services/federation-selection-pool";
import { getFederationSelectionState } from "@/services/federation-selections";
import { getFederationSponsorCoverage } from "@/services/federation-sponsors";
import { getFederationTreasuryState } from "@/services/federation-treasury";
import { getFederationTeamJerseyArtworks } from "@/services/federation-team-jerseys";
import { getNationalFederationJersey } from "@/services/national-federation-jerseys";
import { getNationalChampionshipRouteChoice } from "@/services/national-championship-route-choice";
import {
  getCurrentTeamFederationCountryCode,
  getNationalFederationSnapshot,
} from "@/services/national-federations";
import { getPublicCountryDirectory } from "@/services/public-directory";
import { getUciRankings } from "@/services/uci-rankings";
import { getRacePreparationCalendar } from "@/services/race-calendar";
import type { RacePreparationWorkspaceEdition } from "@/components/game/race-preparation-workspace";

export const metadata: Metadata = {
  title: "Fédération nationale",
  description:
    "Découvrez la fédération nationale, ses équipes affiliées, ses champions et ses futurs outils collectifs.",
};

type FederationPageProps = {
  params: Promise<{ codePays: string }>;
  searchParams: Promise<{
    onglet?: string | string[];
    volet?: string | string[];
    course?: string | string[];
    erreur?: string | string[];
    enregistrement?: string | string[];
    choix?: string | string[];
  }>;
};

export default async function FederationPage({
  params,
  searchParams,
}: FederationPageProps) {
  const [{ codePays }, query] = await Promise.all([params, searchParams]);
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authenticationError,
  } = await getAuthenticatedUser(supabase);

  if (authenticationError || !user) redirect("/connexion");

  const selectedTab = parseNationalFederationTab(query.onglet);
  const needsMemberDirectory =
    selectedTab === "overview" ||
    selectedTab === "finances";
  const [directory, headerData] = await Promise.all([
    getPublicCountryDirectory(supabase, codePays, {
      includeMembers: needsMemberDirectory,
      // The management snapshot already loads the presidency used on this page.
      includePresident: false,
    }),
    getGameHeaderData(supabase, user.id),
  ]);

  if (!directory) notFound();

  const country = directory.country;
  const viewerFederationCountryCode = headerData.teamId
    ? await getCurrentTeamFederationCountryCode(headerData.teamId)
    : null;

  if (
    !canAccessNationalFederationManagement(
      viewerFederationCountryCode,
      country.country_code,
    )
  ) {
    redirect(`/jeu/nations/${country.country_code.toLowerCase()}`);
  }

  const equipmentView =
    readSingleSearchParam(query.volet) === "preparation"
      ? "preparation"
      : "equipment";
  const now = new Date();
  const [uciRankings, snapshot] = await Promise.all([
    getUciRankings(),
    getNationalFederationSnapshot({
      countryId: country.entity_id,
      countryCode: country.country_code,
      viewerTeamId: headerData.teamId,
      includeChampions: selectedTab === "overview",
      includeAcademies:
        selectedTab === "overview" || selectedTab === "infrastructures",
    }),
  ]);
  const nationRanking = uciRankings?.nations.find(
    (entry) => entry.countryCode === country.country_code.trim().toUpperCase(),
  ) ?? null;
  const [
    publishedJersey,
    publishedChampionJersey,
    federationChat,
    financeBaseline,
    selectionRiders,
    internationalResults,
    governanceOverview,
    coursesState,
    management,
    renown,
    federationRaceCreationState,
    nationalChampionshipRouteChoice,
    selectionState,
    treasuryState,
    infrastructureState,
    objectiveMetrics,
    memberTeamJerseys,
    sponsorCoverage,
    amateurAffiliationState,
  ] = await Promise.all([
    getNationalFederationJersey(supabase, country.entity_id),
    selectedTab === "governance" ? getNationalFederationJersey(supabase, country.entity_id, "national_champion") : Promise.resolve(null),
    selectedTab === "lounge" && snapshot.viewer.isAffiliated
      ? getFederationChatOverview(supabase, country.entity_id)
      : Promise.resolve(null),
    selectedTab === "finances"
      ? getFederationFinanceBaseline({
          countryId: country.entity_id,
          season: snapshot.season,
          teams: directory.members.teams.map((team) => ({
            id: team.entity_id,
            name: team.display_name,
          })),
        })
      : Promise.resolve(null),
    selectedTab === "selections"
      ? getFederationSelectionPool({
          countryId: country.entity_id,
          seasonId: snapshot.season.id,
          gameYear: snapshot.season.gameYear,
        }).catch((error) => {
          console.error(
            "Impossible de charger le vivier de sélection fédérale :",
            error,
          );
          return [];
        })
      : Promise.resolve([]),
    selectedTab === "overview" ||
    selectedTab === "finances"
      ? getFederationInternationalResults(country.entity_id)
      : Promise.resolve(null),
    selectedTab === "governance"
      ? getFederationGovernanceOverview({
          countryId: country.entity_id,
          season: snapshot.season,
          viewerTeamId: snapshot.viewer.isAffiliated
            ? snapshot.viewer.teamId
            : null,
        })
      : Promise.resolve(null),
    selectedTab === "races" || selectedTab === "hosting"
      ? getFederationCoursesState({
          section: selectedTab,
          countryId: country.entity_id,
          seasonId: snapshot.season.id,
          gameYear: snapshot.season.gameYear,
          currentDayNumber: snapshot.season.currentDayNumber,
          viewerTeamId: snapshot.viewer.isAffiliated
            ? snapshot.viewer.teamId
            : null,
        })
      : Promise.resolve(null),
    selectedTab === "races"
      ? getFederationRaceManagement({
          countryId: country.entity_id,
          seasonId: snapshot.season.id,
          viewerTeamId: snapshot.viewer.isAffiliated ? snapshot.viewer.teamId : null,
        })
      : Promise.resolve(null),
    selectedTab === "overview"
      ? getFederationRenown(country.entity_id, snapshot.season.gameYear)
      : Promise.resolve(null),
    selectedTab === "races"
      ? getFederationRaceCreationState({
          countryId: country.entity_id,
          seasonId: snapshot.season.id,
          gameYear: snapshot.season.gameYear,
          viewerTeamId: snapshot.viewer.isAffiliated ? snapshot.viewer.teamId : null,
        })
      : Promise.resolve(null),
    selectedTab === "races"
      ? getNationalChampionshipRouteChoice(supabase, country.country_code)
      : Promise.resolve(null),
    selectedTab === "selections"
      ? getFederationSelectionState({
          countryId: country.entity_id,
          seasonId: snapshot.season.id,
          gameYear: snapshot.season.gameYear,
          currentDayNumber: snapshot.season.currentDayNumber,
          viewerTeamId: snapshot.viewer.teamId,
        })
      : Promise.resolve(null),
    selectedTab === "finances"
      ? getFederationTreasuryState({
          countryId: country.entity_id,
          seasonId: snapshot.season.id,
          gameYear: snapshot.season.gameYear,
          viewerTeamId: snapshot.viewer.teamId,
        })
      : Promise.resolve(null),
    selectedTab === "infrastructures"
      ? getFederationInfrastructureState({
          countryId: country.entity_id,
          seasonId: snapshot.season.id,
          gameYear: snapshot.season.gameYear,
          currentDayNumber: snapshot.season.currentDayNumber,
          viewerTeamId: snapshot.viewer.isAffiliated
            ? snapshot.viewer.teamId
            : null,
        })
      : Promise.resolve(null),
    selectedTab === "overview" ||
    selectedTab === "finances"
      ? getFederationObjectiveMetrics({
          countryId: country.entity_id,
          seasonId: snapshot.season.id,
          gameYear: snapshot.season.gameYear,
          currentMemberTeamCount: country.team_count ?? 0,
          countryCode: country.country_code,
          memberTeamIds: directory.members.teams.map((team) => team.entity_id),
          uciRankings,
        })
      : Promise.resolve(null),
    selectedTab === "overview"
      ? getFederationTeamJerseyArtworks(
          directory.members.teams.map((team) => team.entity_id),
        ).catch((error) => {
          console.error("Impossible de charger les maillots affiliés :", error);
          return {};
        })
      : Promise.resolve({}),
    selectedTab === "overview"
      ? getFederationSponsorCoverage({
          countryCode: country.country_code,
          teamIds: directory.members.teams.map((team) => team.entity_id),
        }).catch((error) => {
          console.error(
            "Impossible de charger les sponsors de la fédération :",
            error,
          );
          return null;
        })
      : Promise.resolve(null),
    selectedTab === "overview" && snapshot.viewer.isAffiliated
      ? getAmateurTeamAffiliationState(headerData.teamId).catch((error) => {
          console.error(
            "Impossible de charger le changement de nationalité :",
            error,
          );
          return null;
        })
      : Promise.resolve(null),
  ]);

  const completedFederationObjectiveCount = objectiveMetrics
      ? buildFederationObjectives({
        countryId: country.entity_id,
        gameYear: Math.max(
          FEDERATION_MANAGEMENT_START_GAME_YEAR,
          snapshot.season.gameYear,
        ),
        nationRank: nationRanking?.rank ?? null,
        referenceMemberTeamCount: objectiveMetrics.referenceMemberTeamCount,
        currentMemberTeamCount: country.team_count ?? 0,
        naturalizationCount: objectiveMetrics.naturalizationCount,
        manuallySubmittedSelectionCount:
          objectiveMetrics.manuallySubmittedSelectionCount,
        nationsCupRank: objectiveMetrics.nationsCupRank,
        nationsCupOverallRank: objectiveMetrics.nationsCupOverallRank,
        nationsCupDivision: objectiveMetrics.nationsCupDivision,
        nationsCupGroup: objectiveMetrics.nationsCupGroup,
        nationsCupPoolSize: objectiveMetrics.nationsCupPoolSize,
        worldRank: internationalResults?.world?.rank ?? null,
        worldGameYear: internationalResults?.world?.gameYear ?? null,
        continentalRank: internationalResults?.continental?.rank ?? null,
        continentalGameYear: internationalResults?.continental?.gameYear ?? null,
        juniorChampionshipRank: objectiveMetrics.juniorChampionshipRank,
        cyclingSchoolCount: objectiveMetrics.cyclingSchoolCount,
        teamUciRank: objectiveMetrics.teamUciRank,
        riderUciRank: objectiveMetrics.riderUciRank,
      }).filter((objective) => objective.completed).length
    : 0;

  const equipmentState =
    selectedTab === "equipment"
      ? await getFederationEquipmentState({
          countryId: country.entity_id,
          seasonId: snapshot.season.id,
          gameYear: snapshot.season.gameYear,
          viewerTeamId: snapshot.viewer.teamId,
        }).catch((error) => {
          console.error(
            "Impossible de charger les offres équipementier fédérales :",
            error,
          );
          return null;
        })
      : null;

  let federationPreparationEditions: RacePreparationWorkspaceEdition[] = [];
  if (selectedTab === "equipment" && equipmentView === "preparation") {
    const preparationResult = await getCurrentFederationRacePreparation(
      supabase,
      country.country_code,
    ).catch((error) => {
      console.error(
        "Impossible de charger les plans nationaux :",
        error,
      );
      return [];
    });
    const calendarResult = await getRacePreparationCalendar(supabase, now, preparationResult)
      .catch((error) => {
        console.error("Impossible de charger le calendrier des sélections :", error);
        return null;
      });
    const planByEditionId = new Map(
      preparationResult.map((plan) => [plan.editionId, plan]),
    );
    federationPreparationEditions =
      calendarResult?.editions.flatMap((edition) => {
        const plan = planByEditionId.get(edition.id);
        if (!plan) return [];
        const stages = edition.stages.filter(
          (stage) =>
            Boolean(plan.stages[stage.id]) &&
            getStageLiveState(stage, now).status === "scheduled",
        );
        if (stages.length === 0) return [];
        return [{
          id: edition.id,
          slug: edition.slug,
          name: edition.name,
          shortName: edition.shortName,
          countryCode: edition.countryCode,
          categoryCode: edition.categoryCode,
          categoryName: edition.categoryName,
          raceFormat: edition.raceFormat,
          competitionType: edition.competitionType,
          pendingWildcard: false,
          stages,
          plan,
          equipmentPlanning: null,
        }];
      }) ?? [];
  }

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
          <BackToOfficeLink />
          <Link
            href={`/jeu/nations/${country.country_code.toLowerCase()}`}
            className="inline-flex min-h-10 items-center rounded-xl border border-[#176951]/20 bg-white/85 px-4 text-xs font-black text-[#176951] shadow-sm transition hover:-translate-y-0.5 hover:bg-white hover:shadow-md"
          >
            Voir la fiche de la nation
          </Link>
        </div>

        <NationalFederationView
          country={{
            id: country.entity_id,
            code: country.country_code,
            name: country.country_name,
          }}
          snapshot={snapshot}
          nationRanking={nationRanking}
          memberTeams={directory.members.teams}
          memberTeamCount={country.team_count ?? 0}
          selectedTab={selectedTab}
          publishedJersey={publishedJersey}
          publishedChampionJersey={publishedChampionJersey}
          federationChat={federationChat}
          financeBaseline={financeBaseline}
          selectionRiders={selectionRiders}
          internationalResults={internationalResults}
          governanceOverview={governanceOverview}
          coursesState={coursesState}
          nationalChampionshipRouteChoice={nationalChampionshipRouteChoice}
          management={management}
          renown={renown}
          raceCreationState={federationRaceCreationState}
          selectionState={selectionState}
          treasuryState={treasuryState}
          infrastructureState={infrastructureState}
          objectiveMetrics={objectiveMetrics}
          completedObjectiveCount={completedFederationObjectiveCount}
          memberTeamJerseys={memberTeamJerseys}
          sponsorCoverage={sponsorCoverage}
          amateurAffiliationState={amateurAffiliationState}
          equipmentState={equipmentState}
          federationPreparationEditions={federationPreparationEditions}
          equipmentView={equipmentView}
          equipmentErrorMessage={readSingleSearchParam(query.erreur)}
          equipmentPreparationSaved={
            readSingleSearchParam(query.enregistrement) === "confirme"
          }
          equipmentChoiceConfirmed={
            readSingleSearchParam(query.choix) === "confirme"
          }
          equipmentInitialSlug={readSingleSearchParam(query.course)}
          nowIso={now.toISOString()}
        />
      </section>
    </main>
  );
}

function readSingleSearchParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}
