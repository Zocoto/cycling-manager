import type { Metadata } from "next";
import { gameSeasonDayCount } from "@/lib/game/season-clock";
import { AcademyRiderCard } from "@/components/game/academy-rider-card";
import Link from "@/components/ui/app-link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SponsorProjectSlot } from "@/components/game/sponsor-project-slot";

import {
  markYouthScoutingReportViewedAction,
  recallYouthScoutingMissionAction,
} from "@/app/jeu/centre-de-formation/actions";
import { BackToOfficeLink } from "@/components/game/back-to-office-link";
import { BonusBreakdownPopover } from "@/components/game/bonus-breakdown-popover";
import {
  DevelopmentTeamPanel,
  type DevelopmentTeamView,
} from "@/components/game/development-team-panel";
import { GameHeader } from "@/components/game/game-header";
import {
  GameSectionTabLink,
  GameSectionTabs,
} from "@/components/game/game-section-tabs";
import { TutorialLaunchButton } from "@/components/tutorial/tutorial-launch-button";
import { TutorialRouteResume } from "@/components/tutorial/tutorial-route-resume";
import { RiderAvatar } from "@/components/game/rider-avatar";
import { RiderPersonalityBadge } from "@/components/game/rider-personality";
import { SpecialAbilityMedallion } from "@/components/game/special-ability-medallion";
import { StaffAdditionalSkills } from "@/components/game/staff-skills";
import { TransferScoutingReportPanel } from "@/components/game/transfer-scouting-report";
import { YouthTrainingMiniGame } from "@/components/game/youth-training-mini-game";
import { YouthScoutingMap } from "@/components/game/youth-scouting-map";
import { YouthScoutRoster } from "@/components/game/youth-scout-roster";
import { YouthScoutingRecallButton } from "@/components/game/youth-scouting-recall-button";
import { YouthCandidateRecruitment } from "@/components/game/youth-candidate-recruitment";
import {
  YouthTrainingBulkEditor,
  YouthTrainingRosterFilter,
} from "@/components/game/youth-training-bulk-editor";
import { TRAINING_DOMAIN_LABELS } from "@/lib/game/training";
import type { TransferScoutingReport } from "@/lib/game/transfer-scouting";
import {
  getYouthScoutingRepeatPlans,
  isYouthScoutingCandidateReviewed,
  isYouthScoutingMissionArchived,
} from "@/lib/game/youth-scouting-history";
import {
  YOUTH_TRAINING_GAME_LABELS,
  type YouthTrainingGameType,
} from "@/lib/game/youth-training";
import { getAuthenticatedUser } from "@/lib/supabase/authenticated-user";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getAuthenticatedTutorialProgress } from "@/lib/tutorial/progress";
import {
  YOUTH_DEVELOPMENT_ACADEMY_ROUTE,
  YOUTH_DEVELOPMENT_SCOUTING_ROUTE,
  YOUTH_DEVELOPMENT_TUTORIAL_DEMO_VALUE,
  YOUTH_DEVELOPMENT_TUTORIAL_KEY,
} from "@/lib/tutorial/youth-development";
import { getGameHeaderData } from "@/services/game-header-data";
import {
  getDevelopmentTeamOverview,
  type DevelopmentTeamOverview,
} from "@/services/development-team";
import {
  getYouthDevelopmentOverview,
  type AcademyYouth,
  type YouthCandidate,
  type YouthDevelopmentOverview,
  type YouthMission,
} from "@/services/youth-development";

export const metadata: Metadata = {
  title: "Centre de formation",
  description:
    "Détectez, formez et préparez les futurs coureurs de votre équipe.",
};

export const maxDuration = 300;

type Tab = "scouting" | "ecole" | "development";
type AcademyFilter = "all" | "final_year";
type PageProps = {
  searchParams: Promise<{
    onglet?: string;
    age?: string;
    succes?: string;
    erreur?: string;
    didacticiel?: string;
    rapports?: string;
    dev?: string;
    semaine?: string;
    course?: string;
  }>;
};

export default async function YouthDevelopmentPage({
  searchParams,
}: PageProps) {
  const query = await searchParams;
  const initialWeek = typeof query.semaine === "string" && /^[1-5]$/.test(query.semaine)
    ? Number(query.semaine)
    : undefined;
  const initialRaceSlug = typeof query.course === "string" ? query.course : undefined;
  const activeTab: Tab =
    query.onglet === "ecole" || query.onglet === "development"
      ? query.onglet
      : "scouting";
  const activeDevelopmentView: DevelopmentTeamView =
    query.dev === "calendrier" ||
    query.dev === "resultats" ||
    query.dev === "maillot"
      ? query.dev
      : "effectif";
  const academyFilter: AcademyFilter =
    query.age === "18" ? "final_year" : "all";
  const tutorialDemo =
    query.didacticiel === YOUTH_DEVELOPMENT_TUTORIAL_DEMO_VALUE;
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await getAuthenticatedUser(supabase);
  if (error || !user) redirect("/connexion");

  let overview: YouthDevelopmentOverview | null = null;
  let developmentOverview: DevelopmentTeamOverview | null = null;
  let loadingError: string | null = null;
  const headerPromise = getGameHeaderData(supabase, user.id);
  const tutorialProgressPromise = getAuthenticatedTutorialProgress(
    supabase,
    YOUTH_DEVELOPMENT_TUTORIAL_KEY,
  ).catch((tutorialError: unknown) => {
    console.error(
      "Impossible de reprendre le didacticiel du centre de formation :",
      tutorialError,
    );
    return null;
  });
  if (activeTab !== "development") {
    try {
      overview = await getYouthDevelopmentOverview(supabase, user.id);
    } catch (overviewError) {
      console.error(
        "Impossible de charger le centre de formation :",
        overviewError,
      );
      loadingError =
        overviewError instanceof Error
          ? overviewError.message
          : "Le centre de formation ne peut pas être chargé.";
    }
  }
  if (activeTab === "development") {
    try {
      developmentOverview = await getDevelopmentTeamOverview(
        user.id,
        activeDevelopmentView,
        initialRaceSlug,
      );
    } catch (developmentError) {
      console.error(
        "Impossible de charger l’équipe de développement :",
        developmentError,
      );
      loadingError =
        developmentError instanceof Error
          ? developmentError.message
          : "L’équipe de développement ne peut pas être chargée.";
    }
  }
  const compactDevelopment = Boolean(developmentOverview?.team) &&
    (activeDevelopmentView === "calendrier" || activeDevelopmentView === "resultats");
  const [headerData, youthDevelopmentTutorialProgress] = await Promise.all([
    headerPromise,
    tutorialProgressPromise,
  ]);
  const currentTutorialRoute = tutorialDemo
    ? activeTab === "ecole"
      ? YOUTH_DEVELOPMENT_ACADEMY_ROUTE
      : YOUTH_DEVELOPMENT_SCOUTING_ROUTE
    : null;

  return (
    <main className="min-h-screen bg-[#EAF5F3] text-[#082A2A]">
      {youthDevelopmentTutorialProgress?.status === "in_progress" &&
      youthDevelopmentTutorialProgress.current_route === currentTutorialRoute &&
      youthDevelopmentTutorialProgress.current_step_key ? (
        <TutorialRouteResume
          tutorialKey={YOUTH_DEVELOPMENT_TUTORIAL_KEY}
          currentStepKey={youthDevelopmentTutorialProgress.current_step_key}
        />
      ) : null}
      <GameHeader
        simulatorEmail={user.email}
        displayName={headerData.displayName}
        sponsor={headerData.teamSponsorVisual}
        maxWidth="wide"
      />
      <section className={compactDevelopment ? "mx-auto max-w-[1500px] px-3 py-4 sm:px-8 sm:py-6" : "mx-auto max-w-[1500px] px-5 py-8 sm:px-8 sm:py-11"}>
        <BackToOfficeLink />

        {compactDevelopment ? (
          <header data-tutorial-id="youth-development-overview" className="mt-3 flex items-center gap-3">
            <h1 className="text-xl font-black tracking-tight text-[#0B302B] sm:text-2xl">Centre de formation</h1>
            <TutorialLaunchButton tutorialKey={YOUTH_DEVELOPMENT_TUTORIAL_KEY} iconOnly />
          </header>
        ) : (
          <header
            data-tutorial-id="youth-development-overview"
            className="relative mt-5 overflow-hidden rounded-[2rem] bg-[linear-gradient(130deg,#071A17_0%,#0B302B_52%,#176951_100%)] p-7 text-white shadow-[0_24px_70px_rgba(19,60,46,0.22)] sm:p-10"
          >
            <div
              aria-hidden="true"
              className="absolute -right-20 -top-28 h-80 w-80 rounded-full border-[48px] border-[#F2C94C]/8"
            />
            <div className="relative grid gap-7 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-end">
              <div>
                <div className="flex flex-wrap items-center gap-3">
                  <p className="text-xs font-black uppercase tracking-[0.21em] text-[#9BE0CA]">
                    Détection · apprentissage · relève
                  </p>
                  {overview?.unreadCount ? (
                    <span className="rounded-full bg-[#C63F3F] px-3 py-1 text-[10px] font-black uppercase tracking-[0.14em] text-white">
                      {overview.unreadCount} nouveauté
                      {overview.unreadCount > 1 ? "s" : ""}
                    </span>
                  ) : null}
                </div>
                <div className="mt-4 flex items-center gap-3">
                  <h1 className="text-4xl font-black tracking-[-0.045em] sm:text-6xl">
                    Centre de formation
                  </h1>
                  <TutorialLaunchButton
                    tutorialKey={YOUTH_DEVELOPMENT_TUTORIAL_KEY}
                    iconOnly
                  />
                </div>
                <p className="mt-4 max-w-3xl text-sm font-semibold leading-7 text-[#D6DFD2] sm:text-base">
                  Construisez un réseau mondial, repérez des profils bruts puis
                  façonnez-les chaque jour avant leur passage chez les
                  professionnels.
                </p>
              </div>
              {overview ? (
                <div className="grid grid-cols-3 gap-2 sm:gap-3">
                  <HeroMetric
                    label="Scouts"
                    value={String(overview.scouts.length)}
                  />
                  <HeroMetric
                    label="Jeunes"
                    value={String(overview.academy.length)}
                  />
                  <HeroMetric
                    label="Jour"
                    value={`${overview.currentDayNumber}/${gameSeasonDayCount(overview.gameYear)}`}
                  />
                </div>
              ) : null}
            </div>
          </header>
        )}

        {headerData.teamSponsorIdentity ? <Suspense fallback={null}><SponsorProjectSlot teamId={headerData.teamId} scope="youth" /></Suspense> : null}

        <GameSectionTabs
          ariaLabel="Rubriques du centre de formation"
          columns={3}
          className={compactDevelopment ? "mt-3 grid-cols-3 items-stretch p-1 [&>a]:items-center [&>a]:justify-center [&>a]:px-1 [&>a]:py-2 [&>a]:text-center [&>a>span>span:first-child]:break-words [&>a>span>span:first-child]:text-[10px] min-[390px]:[&>a>span>span:first-child]:text-xs [&>a>span>span:nth-child(2)]:hidden" : "mt-6"}
          data-tutorial-id="youth-development-tabs"
        >
          <TabLink
            tab="scouting"
            activeTab={activeTab}
            label="Scouting"
            detail="Carte & rapports"
            count={
              overview?.missions.filter((mission) =>
                mission.status === "completed" && !isYouthScoutingMissionArchived(mission),
              ).length
            }
            tutorialDemo={tutorialDemo}
          />
          <TabLink
            tab="ecole"
            activeTab={activeTab}
            label="École de cyclisme"
            detail="Effectif & entraînement"
            tutorialDemo={tutorialDemo}
          />
          <TabLink
            tab="development"
            activeTab={activeTab}
            label="Équipe de développement"
            detail="Effectif & courses juniors"
            tutorialDemo={tutorialDemo}
          />
        </GameSectionTabs>

        <div className="mt-5 space-y-4">
          {query.succes ? <Alert tone="success">{query.succes}</Alert> : null}
          {query.erreur ? <Alert tone="error">{query.erreur}</Alert> : null}
          {loadingError ? <Alert tone="error">{loadingError}</Alert> : null}
        </div>

        {overview && activeTab === "scouting" ? (
          <ScoutingTab
            overview={overview}
            defaultCountryId={
              overview.countries.find(
                (country) =>
                  country.code ===
                  headerData.teamSponsorIdentity?.sponsor.countryCode,
              )?.id ?? overview.teamCountryId
            }
            tutorialDemo={tutorialDemo}
            showReportHistory={!tutorialDemo && query.rapports === "historique"}
            errorMessage={query.erreur}
          />
        ) : null}
        {overview && activeTab === "ecole" ? (
          <AcademyTab
            overview={overview}
            tutorialDemo={tutorialDemo}
            activeFilter={academyFilter}
          />
        ) : null}
        {activeTab === "development" && developmentOverview ? (
          <DevelopmentTeamPanel
            overview={developmentOverview}
            activeView={activeDevelopmentView}
            initialWeek={initialWeek}
            initialRaceSlug={initialRaceSlug}
          />
        ) : null}
      </section>
    </main>
  );
}

function ScoutingTab({
  overview,
  defaultCountryId,
  tutorialDemo,
  showReportHistory,
  errorMessage,
}: {
  overview: YouthDevelopmentOverview;
  defaultCountryId: string;
  tutorialDemo: boolean;
  showReportHistory: boolean;
  errorMessage?: string;
}) {
  const activeMissions = overview.missions.filter(
    (mission) => mission.status === "active",
  );
  const completedMissions = overview.missions.filter(
    (mission) => mission.status === "completed",
  );
  const archivedMissions = completedMissions.filter((mission) =>
    isYouthScoutingMissionArchived(mission),
  );
  const recentMissions = completedMissions.filter(
    (mission) => !isYouthScoutingMissionArchived(mission),
  );
  const displayedMissions = showReportHistory
    ? archivedMissions
    : recentMissions;
  const seasonLength = gameSeasonDayCount(overview.gameYear);
  const currentByContract = new Map(activeMissions.map((mission) => [
    mission.scoutContractId,
    {
      countryName: mission.countryName,
      countryCode: mission.countryCode,
      durationDays: mission.durationDays,
      reportDay: mission.completesDayNumber,
      supervision: mission.supervisionBonusPercentage,
    },
  ]));
  const repeatPlans = tutorialDemo ? null : getYouthScoutingRepeatPlans(
    overview.scouts,
    completedMissions,
    overview.currentDayNumber,
    seasonLength,
    overview.scoutingSupervision,
  );
  return (
    <div className="mt-7 space-y-8">
      {overview.scoutingRevealActiveUntil ? (
        <div className="rounded-2xl border border-[#42B99A]/30 bg-white px-5 py-4 shadow-sm">
          <p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#278B70]">
            Loupe du recruteur active
          </p>
          <p className="mt-1 text-sm font-black text-[#183F37]">
            Les notes et le potentiel des juniors repérés sont entièrement
            visibles jusqu’au{" "}
            {formatScoutingRevealEnd(overview.scoutingRevealActiveUntil)}.
          </p>
        </div>
      ) : null}
      <section aria-labelledby="scouts-title">
        <SectionHeading
          eyebrow="Cellule de recrutement"
          title="Vos scouts"
          id="scouts-title"
          description="Un scout ne peut couvrir qu’une zone à la fois. Son niveau améliore le potentiel et les statistiques initiales des jeunes détectés ; une nationalité commune avec le pays ciblé ajoute 15 % d’efficacité."
        />
        {overview.scouts.length ? (
          <YouthScoutRoster
            key={tutorialDemo ? "tutorial" : "roster"}
            cards={overview.scouts.map((scout) => ({
              contractId: scout.contractId,
              name: `${scout.firstName} ${scout.lastName}`,
              active: Boolean(scout.activeMissionId),
              current: tutorialDemo ? undefined : currentByContract.get(scout.contractId),
              plan: repeatPlans?.get(scout.contractId) ?? null,
              profile: (
                <>
                  <div className="flex items-center justify-between gap-3">
                    <span
                      className={`fi fi-${scout.countryCode.toLowerCase()} h-5 w-7 rounded shadow-sm`}
                    />
                    <span
                      className={`rounded-full px-2 py-1 text-[9px] font-black uppercase tracking-[0.12em] ${scout.activeMissionId ? "bg-[#F2C94C]/20 text-[#8A6B16]" : "bg-[#72D4B7]/15 text-[#176951]"}`}
                    >
                      {scout.activeMissionId ? "En mission" : "Disponible"}
                    </span>
                  </div>
                  <h3 className="mt-3 font-black text-[#071A17]">
                    {scout.firstName} {scout.lastName}
                  </h3>
                  <p className="mt-1 text-xs font-bold text-[#60756E]">
                    {scout.countryName} · Niveau {scout.level}
                  </p>
                  <StaffAdditionalSkills talents={scout.talents ?? []} heading="Spécialités du scout" emptyLabel="Aucune spécialité supplémentaire." />
                </>
              ),
            }))}
          />
        ) : (
          <EmptyState
            title="Aucun scout dans votre staff"
            text="Recrutez au moins un scout depuis la rubrique Staff pour lancer une mission."
          />
        )}
      </section>

      <section aria-label="Carte de scouting">
        <YouthScoutingMap
          countries={overview.countries}
          scouts={overview.scouts}
          currentDayNumber={overview.currentDayNumber}
          seasonLength={seasonLength}
          scoutingSupervision={overview.scoutingSupervision}
          defaultCountryId={defaultCountryId}
          errorMessage={errorMessage}
          tutorialMode={tutorialDemo}
        />
      </section>

      {tutorialDemo ? (
        <>
          <TutorialScoutingDeadlines />
          <TutorialScoutingReport currency={overview.currency} />
        </>
      ) : null}

      {!tutorialDemo && activeMissions.length ? (
        <section>
          <SectionHeading eyebrow="Sur le terrain" title="Missions en cours" />
          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            {activeMissions.map((mission) => (
              <ActiveMissionCard
                key={mission.id}
                mission={mission}
                currentDay={overview.currentDayNumber}
              />
            ))}
          </div>
        </section>
      ) : null}

      {!tutorialDemo ? <section>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <SectionHeading
            eyebrow="Rapports de détection"
            title={
              showReportHistory
                ? "Rapports consultés"
                : "Rapports à traiter"
            }
            description={
              showReportHistory
                ? "Retrouvez vos décisions pour chaque junior."
                : "Traitez les profils un par un ou marquez le rapport comme consulté pour l’archiver."
            }
          />
          <details key={showReportHistory ? "history" : "pending"} className="relative text-sm text-[#176951]">
            <summary className="min-h-11 cursor-pointer rounded-xl border border-[#176951]/25 bg-white px-4 py-3 font-bold">
              {showReportHistory ? "Rapports consultés" : "Rapports à traiter"}
            </summary>
            <div className="absolute end-0 z-10 mt-1 w-max rounded-xl border border-[#176951]/25 bg-white p-1 shadow-md">
              <Link href="/jeu/centre-de-formation?onglet=scouting" aria-current={!showReportHistory ? "page" : undefined} className="block rounded-lg px-3 py-2 hover:bg-[#EAF5F3]">
                Rapports à traiter
              </Link>
              <Link href="/jeu/centre-de-formation?onglet=scouting&rapports=historique" aria-current={showReportHistory ? "page" : undefined} className="block rounded-lg px-3 py-2 hover:bg-[#EAF5F3]">
                Rapports consultés <span className="ms-1 font-bold">{archivedMissions.length}</span>
              </Link>
            </div>
          </details>
        </div>
        {displayedMissions.length ? (
          <div className="mt-4 space-y-5">
            {displayedMissions.map((mission) => (
              <MissionReport
                key={mission.id}
                mission={mission}
                currency={overview.currency}
                balance={overview.balance}
              />
            ))}
          </div>
        ) : (
          <EmptyState
            title={
              showReportHistory
                ? "Aucun rapport dans l’historique"
                : "Aucun rapport à traiter"
            }
            text={
              showReportHistory
                ? "Les rapports terminés apparaîtront ici."
                : "Lancez une mission de 3 à 7 jours : un rapport contiendra entre 1 et 4 jeunes."
            }
          />
        )}
      </section> : null}
    </div>
  );
}

function formatScoutingRevealEnd(value: string) {
  return new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Europe/Paris",
  }).format(new Date(value));
}

const TUTORIAL_SCOUTING_REPORT: TransferScoutingReport = {
  overall: { kind: "range", minimum: 52, maximum: 56 },
  potential: { kind: "range", minimumSteps: 6, maximumSteps: 8 },
  ratings: {
    mountain: { kind: "range", minimum: 58, maximum: 64 },
    hills: { kind: "exact", value: 61 },
    flat: { kind: "range", minimum: 47, maximum: 53 },
    timeTrial: { kind: "unknown" },
    cobbles: { kind: "range", minimum: 42, maximum: 48 },
    sprint: { kind: "exact", value: 46 },
    acceleration: { kind: "range", minimum: 56, maximum: 61 },
    downhill: { kind: "unknown" },
    endurance: { kind: "range", minimum: 57, maximum: 63 },
    resistance: { kind: "exact", value: 60 },
    recovery: { kind: "range", minimum: 50, maximum: 56 },
    breakaway: { kind: "range", minimum: 54, maximum: 60 },
    prologue: { kind: "unknown" },
  },
};

function TutorialScoutingDeadlines() {
  return (
    <section
      data-tutorial-id="youth-tutorial-deadlines"
      className="overflow-hidden rounded-[1.75rem] border border-[#F2C94C]/45 bg-[#0B302B] p-5 text-white shadow-sm sm:p-6"
    >
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[#F2C94C]">
            Exemple fictif · mission de trois jours
          </p>
          <h2 className="mt-2 text-2xl font-black">Départ J12 · rapport J15</h2>
          <p className="mt-3 max-w-3xl text-sm font-semibold leading-6 text-[#D6DFD2]">
            Le scout reste indisponible pendant toute la mission. Une mission
            réelle dure de 3 à 7 jours, doit se terminer avant la fin de la saison et révèle
            entre 1 et 4 candidats.
          </p>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          <TutorialMetric label="Départ" value="J12" />
          <TutorialMetric label="Durée" value="3 j" />
          <TutorialMetric label="Retour" value="J15" />
        </div>
      </div>
    </section>
  );
}

function TutorialScoutingReport({ currency }: { currency: string }) {
  return (
    <section
      data-tutorial-id="youth-tutorial-report"
      className="rounded-[1.75rem] border border-[#C63F3F]/25 bg-white p-5 shadow-sm ring-2 ring-[#C63F3F]/5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[#278B70]">
            Rapport de démonstration · Belgique
          </p>
          <h2 className="mt-2 text-2xl font-black text-[#071A17]">
            Un talent fictif à analyser
          </h2>
        </div>
        <span className="rounded-full bg-[#FFF5D6] px-3 py-2 text-[9px] font-black uppercase tracking-[0.12em] text-[#806114]">
          Aucune donnée réelle
        </span>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(230px,0.55fr)_minmax(0,1.45fr)]">
        <div className="rounded-2xl border border-[#315B3E]/12 bg-[#FFFDF4] p-4">
          <div className="flex items-center gap-4">
            <RiderAvatar
              profileKey="tutorial-youth-climber"
              seed="centre-formation-tutorial"
              riderId="11111111-1111-4111-8111-111111111111"
              age={16}
              className="h-20 w-20"
            />
            <div>
              <p className="text-[9px] font-black uppercase tracking-[0.13em] text-[#60756E]">
                16 ans · Grimpeur / Puncheur
              </p>
              <h3 className="mt-1 text-xl font-black text-[#071A17]">
                Noah Vermeulen
              </h3>
              <p className="mt-1 text-xs font-bold text-[#278B70]">
                Profil prometteur, informations incomplètes
              </p>
            </div>
          </div>
          <dl className="mt-5 grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-[#EAF5F3] p-3">
              <dt className="text-[9px] font-black uppercase text-[#60756E]">
                Prime d’accueil
              </dt>
              <dd className="mt-1 font-black text-[#071A17]">
                {formatCurrency(18_000, currency)}
              </dd>
            </div>
            <div className="rounded-xl bg-[#EAF5F3] p-3">
              <dt className="text-[9px] font-black uppercase text-[#60756E]">
                Scolarité
              </dt>
              <dd className="mt-1 font-black text-[#071A17]">
                {formatCurrency(7_500, currency)} / saison
              </dd>
            </div>
          </dl>
        </div>

        <div>
          <TransferScoutingReportPanel
            report={TUTORIAL_SCOUTING_REPORT}
            compact
          />
          <div
            data-tutorial-id="youth-tutorial-signing"
            className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#F2C94C]/45 bg-[#FFF9E7] p-4"
          >
            <p className="max-w-xl text-xs font-bold leading-5 text-[#756B48]">
              La vraie signature débite la prime immédiatement puis ajoute les
              frais de scolarité. Ici, le passage vers l’école reste simulé.
            </p>
            <button
              type="button"
              disabled
              className="rounded-xl bg-[#F2C94C] px-4 py-3 text-[10px] font-black uppercase tracking-[0.12em] text-[#071A17] opacity-80"
            >
              Signer · simulation
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

function AcademyTab({
  overview,
  tutorialDemo,
  activeFilter,
}: {
  overview: YouthDevelopmentOverview;
  tutorialDemo: boolean;
  activeFilter: AcademyFilter;
}) {
  const tutorialReferenceRider = overview.academy[0] ?? null;
  const tutorialGameType =
    tutorialReferenceRider?.manualTraining.gameType ?? "rhythm";
  const tutorialPriorityLabel = tutorialReferenceRider
    ? tutorialReferenceRider.trainingPriority === "rouleur"
      ? "CLM / Rouleur"
      : TRAINING_DOMAIN_LABELS[tutorialReferenceRider.trainingPriority]
    : "Grimpeur";
  const tutorialRiderName = tutorialReferenceRider
    ? `${tutorialReferenceRider.firstName} ${tutorialReferenceRider.lastName}`
    : "Noah Vermeulen";
  const nextSeasonPromotions = overview.academy.filter(
    (rider) =>
      rider.status === "recruited" &&
      rider.promotionGameYear === overview.gameYear + 1,
  );
  const finalYearRiders = overview.academy.filter((rider) => rider.age === 18);
  const trainableRiders = overview.academy.filter(
    (rider) => rider.status !== "release_pending",
  );
  const trainingEditorKey = trainableRiders
    .map(
      (rider) =>
        `${rider.id}:${rider.trainingPriority}:${rider.trainingModePreference}`,
    )
    .join("|");
  const visibleRiders =
    activeFilter === "final_year" ? finalYearRiders : overview.academy;

  return (
    <div className="mt-7 space-y-8">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
        <SectionHeading
          eyebrow="Formation quotidienne"
          title="École de cyclisme"
          description="Choisissez à tout moment le mode des prochaines séances : automatique chaque matin à 8 h, ou deux minijeux manuels de minuit à midi et de midi à minuit. Le talent est déterminant, la progression reste continue et deux bonnes séances manuelles sont environ 40 % plus efficaces."
        />
        <div className="flex flex-wrap items-center justify-end gap-3">
          <Link
            href="/jeu/centre-de-formation/rapport-entrainement"
            className="rounded-2xl border border-[#176951]/20 bg-white px-4 py-3 text-xs font-black text-[#176951] shadow-sm transition hover:bg-[#EAF5F3]"
          >
            Rapport du jour →
          </Link>
          <div className="rounded-2xl border border-[#315B3E]/12 bg-white px-5 py-4 text-right">
            <p className="text-[10px] font-black uppercase tracking-[0.15em] text-[#60756E]">
              Frais annuels récurrents
            </p>
            <p className="mt-1 text-2xl font-black text-[#071A17]">
              {formatCurrency(overview.totalTuitionPerSeason, overview.currency)}
            </p>
          </div>
        </div>
      </div>
      <YouthCoachCard coach={overview.youthCoach} />
      {!tutorialDemo && nextSeasonPromotions.length ? (
        <NextSeasonPromotions
          riders={nextSeasonPromotions}
          gameYear={overview.gameYear + 1}
        />
      ) : null}
      {tutorialDemo ? (
        <TutorialAcademyDemo
          gameType={tutorialGameType}
          priorityLabel={tutorialPriorityLabel}
          riderName={tutorialRiderName}
          automaticSelected={
            tutorialReferenceRider?.trainingModePreference === "automatic"
          }
        />
      ) : null}
      {!tutorialDemo && !overview.canScheduleYouthPromotion ? (
        <Alert tone="error">
          Effectif de la saison prochaine complet :{" "}
          {overview.nextSeasonRosterCommitments} / {overview.rosterLimit} places
          sont déjà engagées. Libérez une place avant de programmer une nouvelle
          promotion.
        </Alert>
      ) : null}
      {!tutorialDemo ? overview.academy.length ? (
        <>
          {!tutorialDemo ? (
            <section className="rounded-2xl border border-[#315B3E]/12 bg-white p-4 shadow-sm sm:flex sm:items-center sm:justify-between sm:gap-5">
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.14em] text-[#278B70]">
                  Décisions de fin de cycle
                </p>
                <p className="mt-1 text-xs font-semibold leading-5 text-[#60756E]">
                  Les juniors de 18 ans vivent leur dernière saison à l’école :
                  programmez leur passage professionnel ou leur départ.
                </p>
              </div>
              <nav
                aria-label="Filtrer les juniors par âge"
                className="mt-3 grid shrink-0 grid-cols-2 gap-2 sm:mt-0"
              >
                <Link
                  href="/jeu/centre-de-formation?onglet=ecole"
                  aria-current={activeFilter === "all" ? "page" : undefined}
                  className={`rounded-xl px-3 py-2.5 text-center text-[10px] font-black uppercase tracking-[0.09em] transition ${
                    activeFilter === "all"
                      ? "bg-[#0B302B] text-white"
                      : "bg-[#EAF5F3] text-[#176951] hover:bg-[#DCEFEA]"
                  }`}
                >
                  Tous · {overview.academy.length}
                </Link>
                <Link
                  href="/jeu/centre-de-formation?onglet=ecole&age=18"
                  aria-current={
                    activeFilter === "final_year" ? "page" : undefined
                  }
                  className={`rounded-xl px-3 py-2.5 text-center text-[10px] font-black uppercase tracking-[0.09em] transition ${
                    activeFilter === "final_year"
                      ? "bg-[#B9821E] text-white"
                      : "bg-[#FFF3D5] text-[#806114] hover:bg-[#FBE8B8]"
                  }`}
                >
                  18 ans · {finalYearRiders.length}
                </Link>
              </nav>
            </section>
          ) : null}
          {visibleRiders.length ? (
            <YouthTrainingBulkEditor
              key={trainingEditorKey}
              preserveFinalYearFilter={activeFilter === "final_year"}
              initialSettings={trainableRiders.map((rider) => ({
                academyRiderId: rider.id,
                trainingPriority: rider.trainingPriority,
                trainingMode: rider.trainingModePreference,
              }))}
            >
              <YouthTrainingRosterFilter riders={visibleRiders.map((rider) => ({
                id: rider.id,
                trainingMode: rider.status === "release_pending" ? null : rider.trainingMode,
              }))}>
                {visibleRiders.map((rider) => (
                  <AcademyRiderCard
                    key={`${rider.id}:${overview.gameYear}:${overview.currentDayNumber}:${rider.manualTraining.currentSlot}`}
                    rider={rider}
                    gameYear={overview.gameYear}
                    currency={overview.currency}
                    canSchedulePromotion={overview.canScheduleYouthPromotion}
                    rosterLimit={overview.rosterLimit}
                    preserveFinalYearFilter={activeFilter === "final_year"}
                  />
                ))}
              </YouthTrainingRosterFilter>
            </YouthTrainingBulkEditor>
          ) : (
            <EmptyState
              title="Aucun junior de 18 ans"
              text="Aucune décision de fin de cycle n’est nécessaire pour le moment."
            />
          )}
        </>
      ) : (
        <EmptyState
          title="Votre école est encore vide"
          text="Signez un jeune depuis un rapport de scouting pour commencer sa formation."
        />
      ) : null}
    </div>
  );
}

function YouthCoachCard({
  coach,
}: {
  coach: YouthDevelopmentOverview["youthCoach"];
}) {
  if (!coach) {
    return (
      <section className="flex flex-col gap-4 rounded-[1.5rem] border border-dashed border-[#278B70]/35 bg-[#F2F8F5] p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#278B70]">
            Encadrement de l’école
          </p>
          <h2 className="mt-1 text-lg font-black text-[#183F37]">
            Aucun responsable de formation
          </h2>
          <p className="mt-2 max-w-3xl text-xs font-semibold leading-5 text-[#60756E]">
            Ce spécialiste facultatif encadre tous les juniors, sans
            affectation individuelle. Son bonus reste ciblé sur ses domaines
            et une équipe ne peut en employer qu’un seul.
          </p>
        </div>
        <Link
          href="/jeu/staff?onglet=marche&metier=youth_coach"
          className="shrink-0 rounded-xl bg-[#176951] px-4 py-3 text-center text-[10px] font-black uppercase tracking-[0.1em] text-white transition hover:bg-[#0B302B]"
        >
          Voir les profils
        </Link>
      </section>
    );
  }

  return (
    <section className="overflow-hidden rounded-[1.5rem] border border-[#278B70]/25 bg-white shadow-sm">
      <div className="grid gap-4 bg-[linear-gradient(135deg,#0B302B,#176951)] p-5 text-white lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
        <div className="flex items-start gap-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/12 text-xl font-black ring-1 ring-white/15">
            RF
          </span>
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[#9BE0CA]">
              Responsable de formation · niveau {coach.level}
            </p>
            <h2 className="mt-1 text-xl font-black">
              {coach.firstName} {coach.lastName}
            </h2>
            <p className="mt-1 text-xs font-bold text-[#D6E7DF]">
              <span
                className={`fi fi-${coach.countryCode.toLowerCase()} mr-2 inline-block h-3.5 w-5 rounded-sm`}
                aria-hidden="true"
              />
              {coach.countryName} · spécialité {coach.specialtyLabel}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-3">
          <YouthCoachMetric
            label="Spécialité"
            value={`+${coach.specialtyBonusPercentage} %`}
          />
          <YouthCoachMetric
            label="Même nation"
            value={`+${coach.nationalityBonusPercentage} %`}
          />
          <YouthCoachMetric
            label="Portée"
            value="Toute l’école"
            wide
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <p className="text-xs font-semibold leading-5 text-[#60756E]">
          Affixes secondaires :{" "}
          <strong className="text-[#183F37]">
            {coach.talentSpecialtyLabels.length > 0
              ? coach.talentSpecialtyLabels.join(" · ")
              : "aucun domaine supplémentaire"}
          </strong>
          {coach.talentSpecialtyLabels.length > 0
            ? ` · +${coach.talentBonusPercentage} % par domaine compatible`
            : ""}
        </p>
        <Link
          href="/jeu/staff?onglet=equipe"
          className="text-xs font-black text-[#176951] hover:text-[#0B302B]"
        >
          Gérer le staff →
        </Link>
      </div>
    </section>
  );
}

function YouthCoachMetric({
  label,
  value,
  wide = false,
}: {
  label: string;
  value: string;
  wide?: boolean;
}) {
  return (
    <div
      className={`rounded-xl border border-white/15 bg-white/10 px-3 py-2.5 ${wide ? "col-span-2 sm:col-span-1" : ""}`}
    >
      <span className="block text-[8px] font-black uppercase tracking-[0.12em] text-[#9BE0CA]">
        {label}
      </span>
      <strong className="mt-1 block text-xs text-white">{value}</strong>
    </div>
  );
}

function NextSeasonPromotions({
  riders,
  gameYear,
}: {
  riders: AcademyYouth[];
  gameYear: number;
}) {
  return (
    <section className="rounded-[1.5rem] border border-[#D6A93D]/30 bg-[#FFF9E5] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#806114]">
            Passage en équipe première
          </p>
          <h2 className="mt-1 text-lg font-black text-[#183F37]">
            Saison {gameYear}
          </h2>
        </div>
        <span className="rounded-full bg-[#F2C94C] px-3 py-1.5 text-[9px] font-black uppercase tracking-[0.1em] text-[#071A17]">
          {riders.length} futur{riders.length > 1 ? "s" : ""} pro
          {riders.length > 1 ? "s" : ""}
        </span>
      </div>
      <ul className="mt-4 flex flex-wrap gap-2">
        {riders.map((rider) => (
          <li
            key={rider.id}
            className="rounded-full border border-[#D6A93D]/25 bg-white px-3 py-2 text-xs font-black text-[#183F37]"
          >
            {rider.firstName} {rider.lastName}
          </li>
        ))}
      </ul>
    </section>
  );
}

function TutorialAcademyDemo({
  gameType,
  priorityLabel,
  riderName,
  automaticSelected,
}: {
  gameType: YouthTrainingGameType;
  priorityLabel: string;
  riderName: string;
  automaticSelected: boolean;
}) {
  return (
    <section
      data-tutorial-id="youth-tutorial-academy"
      className="overflow-hidden rounded-[1.75rem] border border-[#278B70]/25 bg-white shadow-sm"
    >
      <header className="flex flex-wrap items-center justify-between gap-4 bg-[#0B302B] px-5 py-5 text-white sm:px-6">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[#9BE0CA]">
            École de démonstration
          </p>
          <h2 className="mt-1 text-2xl font-black">{riderName}</h2>
          <p className="mt-1 text-xs font-bold text-[#D6DFD2]">
            Aperçu adapté au profil travaillé · {priorityLabel}
          </p>
        </div>
        <span className="rounded-full bg-[#F2C94C] px-3 py-2 text-[9px] font-black uppercase text-[#071A17]">
          Simulation sans sauvegarde
        </span>
      </header>

      <div className="grid gap-5 p-5 xl:grid-cols-[minmax(0,1fr)_minmax(320px,0.8fr)] sm:p-6">
        <div
          data-tutorial-id="youth-tutorial-training-settings"
          className="rounded-2xl bg-[#EAF5F3] p-4"
        >
          <p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#278B70]">
            Modes disponibles
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <TutorialTrainingMode
              active={automaticSelected}
              title="Automatique"
              detail="Tous les matins à 8 h · progression calculée automatiquement"
            />
            <TutorialTrainingMode
              active={!automaticSelected}
              title="Manuel"
              detail="Deux créneaux · minuit–midi et midi–minuit"
            />
          </div>
          <div className="mt-4 rounded-xl border border-[#315B3E]/12 bg-white p-4">
            <p className="text-[9px] font-black uppercase tracking-[0.14em] text-[#60756E]">
              Profil actuellement illustré
            </p>
            <p className="mt-1 font-black text-[#071A17]">{priorityLabel}</p>
            <p className="mt-2 text-xs font-semibold leading-5 text-[#60756E]">
              Ce profil détermine les statistiques travaillées et sélectionne
              automatiquement le type de minijeu manuel.
            </p>
          </div>
        </div>

        <div
          data-tutorial-id="youth-tutorial-minigame"
          className="rounded-2xl border border-[#F2C94C]/35 bg-[#FFFDF4] p-4"
        >
          <p className="mb-3 text-[10px] font-black uppercase tracking-[0.16em] text-[#806114]">
            {YOUTH_TRAINING_GAME_LABELS[gameType]} · aperçu interactif
          </p>
          <YouthTrainingMiniGame
            academyRiderId="11111111-1111-4111-8111-111111111111"
            riderName={riderName}
            trainingMode="manual"
            gameType={gameType}
            currentSlotLabel="Créneau de démonstration"
            currentSlotCompleted={false}
            completedSlotCount={0}
            demoMode
          />
        </div>
      </div>
    </section>
  );
}

function TutorialTrainingMode({
  active,
  title,
  detail,
}: {
  active: boolean;
  title: string;
  detail: string;
}) {
  return (
    <div
      className={`rounded-xl border p-4 ${
        active
          ? "border-[#176951]/35 bg-white ring-2 ring-[#176951]/10"
          : "border-[#315B3E]/10 bg-white/70"
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <strong className="text-sm text-[#071A17]">{title}</strong>
        {active ? (
          <span className="rounded-full bg-[#176951] px-2 py-1 text-[8px] font-black uppercase text-white">
            Réglage du DS
          </span>
        ) : null}
      </div>
      <p className="mt-2 text-xs font-semibold leading-5 text-[#60756E]">
        {detail}
      </p>
    </div>
  );
}

function TutorialMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-20 rounded-xl border border-white/15 bg-white/10 p-3">
      <span className="block text-[8px] font-black uppercase tracking-[0.12em] text-[#9BE0CA]">
        {label}
      </span>
      <strong className="mt-1 block text-lg text-white">{value}</strong>
    </div>
  );
}

function MissionReport({
  mission,
  currency,
  balance,
}: {
  mission: YouthMission;
  currency: string;
  balance: number;
}) {
  const reviewedCount = mission.candidates.filter(({ status }) => isYouthScoutingCandidateReviewed(status)).length;

  return (
    <article
      className={`rounded-[1.75rem] border bg-white p-5 shadow-sm sm:p-6 ${mission.unread ? "border-[#C63F3F]/45 ring-2 ring-[#C63F3F]/8" : "border-[#315B3E]/12"}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <span
            className={`fi fi-${mission.countryCode.toLowerCase()} h-7 w-10 rounded shadow-sm`}
          />
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.15em] text-[#278B70]">
              {mission.countryName} · {mission.durationDays} jour
              {mission.durationDays > 1 ? "s" : ""}
            </p>
            <h3 className="mt-1 text-xl font-black text-[#071A17]">
              Rapport de {mission.scoutName}
            </h3>
          </div>
        </div>
        {isYouthScoutingMissionArchived(mission) ? (
          <span className="rounded-full bg-[#EAF5F3] px-3 py-1.5 text-[9px] font-black uppercase tracking-[0.12em] text-[#176951]">
            Consulté
          </span>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF5D6] px-3 py-1.5 text-[9px] font-black uppercase tracking-[0.12em] text-[#806114]">
              <span>{reviewedCount}/{mission.candidates.length}</span>
              <span>Profils traités</span>
            </span>
            <form action={markYouthScoutingReportViewedAction}>
              <input type="hidden" name="missionId" value={mission.id} />
              <button type="submit" className="min-h-11 rounded-xl border border-[#176951]/25 bg-white px-3 py-2 text-[10px] font-black uppercase tracking-[0.12em] text-[#176951] hover:bg-[#EAF5F3]">
                Marquer comme consulté
              </button>
            </form>
          </div>
        )}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <BonusBreakdownPopover
          breakdown={mission.scoutingQualityBonusBreakdown}
          label="Qualité globale"
          compact
        />
        {mission.localKnowledgeBonusPercentage > 0 ? (
          <span className="rounded-full bg-[#EAF5F3] px-2.5 py-1 text-[9px] font-black text-[#176951]">
            Connaissance locale +{mission.localKnowledgeBonusPercentage} %
          </span>
        ) : null}
        {mission.reportPrecisionBonusPercentage > 0 ? (
          <span className="rounded-full bg-[#EAF5F3] px-2.5 py-1 text-[9px] font-black text-[#176951]">
            Précision du rapport +{mission.reportPrecisionBonusPercentage} %
          </span>
        ) : null}
        {mission.potentialPrecisionBonusPercentage > 0 ? (
          <span className="rounded-full bg-[#EEF3FF] px-2.5 py-1 text-[9px] font-black text-[#3459A5]">
            Précision du potentiel +{mission.potentialPrecisionBonusPercentage} %
          </span>
        ) : null}
      </div>
      {mission.generationProfile ? (
        <YouthGenerationProfileSummary profile={mission.generationProfile} />
      ) : null}
      <div className="mt-5 grid gap-4 xl:grid-cols-2">
        {mission.candidates.map((candidate) => (
          <CandidateCard
            key={candidate.id}
            candidate={candidate}
            currency={currency}
            balance={balance}
          />
        ))}
      </div>
    </article>
  );
}

function YouthGenerationProfileSummary({
  profile,
}: {
  profile: NonNullable<YouthMission["generationProfile"]>;
}) {
  return (
    <aside className="mt-4 rounded-2xl border border-[#315B3E]/12 bg-[#F5F9F7] p-4">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <p className="text-[10px] font-black uppercase tracking-[0.13em] text-[#60756E]">
          Profil de génération du rapport
        </p>
        <p className="text-xs font-black text-[#183F37]">
          Style historique · {profile.historicalArchetypeLabel}
        </p>
        <p className="text-xs font-black text-[#176951]">
          Plan scolaire ·{" "}
          {profile.schoolPlanArchetypeLabel
            ? `${profile.schoolPlanArchetypeLabel} (+${profile.schoolPlanTransferPoints} pts)`
            : "aucun"}
        </p>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {profile.probabilities.map((probability) => (
          <span
            key={probability.archetype}
            className="rounded-full border border-[#176951]/15 bg-white px-2.5 py-1 text-[9px] font-black text-[#45655C]"
          >
            {probability.label} ·{" "}
            {Number.isInteger(probability.probabilityPercentage)
              ? probability.probabilityPercentage
              : probability.probabilityPercentage.toFixed(1).replace(".", ",")}
            %
          </span>
        ))}
      </div>
    </aside>
  );
}

function CandidateCard({
  candidate,
  currency,
  balance,
}: {
  candidate: YouthCandidate;
  currency: string;
  balance: number;
}) {
  return (
    <div id={`profil-${candidate.id}`} className="scroll-mt-28 rounded-2xl border border-[#315B3E]/12 bg-[#FFFDF4] p-4">
      <div className="flex items-start gap-4">
        <RiderAvatar
          profileKey={candidate.profileKey}
          seed={candidate.avatarSeed}
          riderId={candidate.id}
          age={candidate.age}
          className="h-16 w-16"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={
                "fi fi-" +
                candidate.countryCode.toLowerCase() +
                " h-4 w-6 rounded"
              }
            />
            <span className="text-[9px] font-black uppercase tracking-[0.13em] text-[#60756E]">
              {candidate.age} ans · {candidate.archetypeLabel}
            </span>
          </div>
          <h4 className="mt-1 text-lg font-black text-[#071A17]">
            {candidate.firstName} {candidate.lastName}
          </h4>
          <p className="mt-1 text-xs font-extrabold text-[#278B70]">
            {candidate.sportingProfile}
          </p>
          <div className="mt-1.5"><RiderPersonalityBadge personality={candidate.personalityKey} /></div>
          {candidate.heightCm !== null && candidate.weightKg !== null ? (
            <p className="mt-1 text-[10px] font-bold text-[#60756E]">
              {candidate.heightCm.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} cm · {candidate.weightKg.toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} kg
            </p>
          ) : null}
          {candidate.internationalCenterBonusPercentage > 0 ? (
            <p className="mt-2 inline-flex rounded-full bg-[#F2C94C]/20 px-2.5 py-1 text-[9px] font-black uppercase tracking-[0.1em] text-[#8A6714]">
              {candidate.internationalCenterBonusApplied
                ? "École internationale · bonus de potentiel +0,5 ★"
                : `École internationale · ${candidate.internationalCenterBonusPercentage} % de chance de potentiel`}
            </p>
          ) : null}
        </div>
      </div>

      {candidate.nativeSpecialAbility ? (
        <div className="mt-4 flex items-center gap-3 rounded-2xl border border-[#F2C94C]/45 bg-[#FFF8D8] p-3">
          <SpecialAbilityMedallion
            ability={candidate.nativeSpecialAbility}
            unlocked
          />
          <div className="min-w-0">
            <p className="text-[9px] font-black uppercase tracking-[0.13em] text-[#806114]">
              Capacité native rare
            </p>
            <p className="mt-0.5 text-sm font-black text-[#071A17]">
              {candidate.nativeSpecialAbility.name}
            </p>
            <p className="mt-1 text-[11px] font-semibold leading-4 text-[#60756E]">
              Son profil {candidate.archetypeLabel.toLocaleLowerCase("fr")} donne
              une première orientation pour son programme d’entraînement.
            </p>
          </div>
        </div>
      ) : null}

      <div className="mt-4">
        <TransferScoutingReportPanel
          report={candidate.scoutingReport}
          compact
        />
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#315B3E]/10 pt-4">
        <div>
          <p className="text-[9px] font-black uppercase tracking-[0.13em] text-[#60756E]">
            Prime d’accueil
          </p>
          <p className="font-black text-[#071A17]">
            {formatCurrency(candidate.signingFee, currency)}
          </p>
          <p className="text-[9px] font-bold text-[#60756E]">
            + {formatCurrency(candidate.tuitionPerSeason, currency)} / saison
          </p>
          <div className="mt-1.5">
            <BonusBreakdownPopover
              breakdown={candidate.tuitionDiscountBreakdown}
              label="Réduction globale"
              compact
            />
          </div>
        </div>
        <YouthCandidateRecruitment candidate={candidate} balance={balance} />
      </div>
    </div>
  );
}

function ActiveMissionCard({
  mission,
  currentDay,
}: {
  mission: YouthMission;
  currentDay: number;
}) {
  const progress = Math.min(
    100,
    Math.max(
      4,
      ((currentDay - mission.startDayNumber + 1) / mission.durationDays) * 100,
    ),
  );
  return (
    <article className="rounded-2xl border border-[#F2C94C]/45 bg-white p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.13em] text-[#8A6B16]">
            {mission.countryName}
          </p>
          <h3 className="mt-1 font-black text-[#071A17]">
            {mission.scoutName}
          </h3>
        </div>
        <span className="rounded-full bg-[#F2C94C]/20 px-3 py-1 text-[9px] font-black text-[#8A6B16]">
          Retour J{mission.completesDayNumber}
        </span>
      </div>
      <div className="mt-4 h-2 overflow-hidden rounded-full bg-[#315B3E]/10">
        <div
          className="h-full rounded-full bg-[#F2C94C]"
          style={{ width: `${progress}%` }}
        />
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <BonusBreakdownPopover
          breakdown={mission.scoutingQualityBonusBreakdown}
          label="Qualité globale"
        />
        {currentDay < mission.completesDayNumber ? (
          <form action={recallYouthScoutingMissionAction}>
            <input type="hidden" name="missionId" value={mission.id} />
            <YouthScoutingRecallButton />
          </form>
        ) : null}
      </div>
    </article>
  );
}

function TabLink({
  tab,
  activeTab,
  label,
  detail,
  count,
  tutorialDemo,
}: {
  tab: Tab;
  activeTab: Tab;
  label: string;
  detail: string;
  count?: number;
  tutorialDemo: boolean;
}) {
  const active = tab === activeTab;
  const href = tutorialDemo
    ? `/jeu/centre-de-formation?didacticiel=${YOUTH_DEVELOPMENT_TUTORIAL_DEMO_VALUE}&onglet=${tab}`
    : `/jeu/centre-de-formation?onglet=${tab}`;

  return (
    <GameSectionTabLink
      href={href}
      active={active}
      label={label}
      description={detail}
      badge={count || undefined}
    />
  );
}

function HeroMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-20 rounded-2xl border border-white/15 bg-white/10 p-3 text-center backdrop-blur-sm">
      <span className="block text-[9px] font-black uppercase tracking-[0.15em] text-[#9BE0CA]">
        {label}
      </span>
      <strong className="mt-1 block text-xl text-white">{value}</strong>
    </div>
  );
}
function SectionHeading({
  eyebrow,
  title,
  description,
  id,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  id?: string;
}) {
  return (
    <div>
      <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#278B70]">
        {eyebrow}
      </p>
      <h2
        id={id}
        className="mt-1 text-2xl font-black tracking-[-0.025em] text-[#071A17]"
      >
        {title}
      </h2>
      {description ? (
        <p className="mt-2 max-w-3xl text-sm font-semibold leading-6 text-[#60756E]">
          {description}
        </p>
      ) : null}
    </div>
  );
}
function EmptyState({ title, text }: { title: string; text: string }) {
  return (
    <div className="mt-4 rounded-2xl border border-dashed border-[#315B3E]/25 bg-white/60 p-7 text-center">
      <p className="font-black text-[#071A17]">{title}</p>
      <p className="mt-2 text-sm font-semibold text-[#60756E]">{text}</p>
    </div>
  );
}
function Alert({
  tone,
  children,
}: {
  tone: "success" | "error";
  children: React.ReactNode;
}) {
  return (
    <div
      className={`rounded-2xl border px-4 py-3 text-sm font-bold ${tone === "success" ? "border-[#278B70]/30 bg-[#DDF2E9] text-[#176951]" : "border-[#C63F3F]/30 bg-[#FFF0ED] text-[#A32F2F]"}`}
    >
      {children}
    </div>
  );
}
function formatCurrency(value: number, currency: string) {
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(value);
}
