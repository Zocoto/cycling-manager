import type { Metadata } from "next";
import Link from "@/components/ui/app-link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import {
  DashboardAssistant,
  DashboardAssistantSkeleton,
} from "../../components/game/dashboard-assistant";
import { DashboardAssistantBoundary } from "@/components/game/dashboard-assistant-boundary";
import { DeferredDashboardValue } from "@/components/game/deferred-dashboard-value";
import { DashboardEligibleRaces, getOpenEligibleDashboardRaces } from "../../components/game/dashboard-eligible-races";
import { DashboardInventoryShortcut } from "../../components/game/dashboard-inventory-shortcut";
import { DashboardCyclocrossShortcut } from "@/components/game/dashboard-cyclocross-shortcut";
import { CycloStickersShortcut } from "../../components/game/cyclo-stickers-shortcut";
import { DashboardHalloweenShortcut } from "@/components/game/dashboard-halloween-shortcut";
import { DashboardDraftShortcut } from "@/components/game/dashboard-draft-shortcut";
import { DashboardChristmasShortcut } from "@/components/game/dashboard-christmas-shortcut";
import { GalaDashboardShortcut } from "@/components/game/dashboard-gala-shortcut";
import { DashboardReferralInvite } from "../../components/game/dashboard-referral-invite";
import { DashboardNewsTickerLoader } from "@/components/game/dashboard-news-ticker-loader";
import { DashboardNewsTicker } from "@/components/game/dashboard-news-ticker";
import { DashboardNationsCupFlags } from "@/components/game/dashboard-nations-cup-flags";
import { DashboardNationsCupProgress } from "@/components/game/dashboard-nations-cup-progress";
import { DashboardSponsorCard } from "../../components/game/dashboard-sponsor-card";
import { GameHeader } from "../../components/game/game-header";
import { RankingBadge } from "../../components/game/ranking-badge";
import { RiderAvatar } from "../../components/game/rider-avatar";
import { SponsorLogoMark } from "../../components/game/sponsor-logo";
import { SportingDirectorAvatar } from "../../components/game/sporting-director-avatar";
import { SportingDirectorProgression } from "../../components/game/sporting-director-progression";
import { SportingDirectorReputation } from "../../components/game/sporting-director-reputation";
import { TeamJerseyPreview } from "../../components/game/team-jersey-preview";
import { TeamDivisionBadge } from "../../components/game/team-division-badge";
import { DEFAULT_AMATEUR_JERSEY } from "../../lib/amateur-team";
import { appConfig } from "@/lib/app-config";
import { getPublicSiteUrl } from "@/lib/auth/public-site-url";
import { isDashboardNationsCupVisible } from "@/lib/game/dashboard-nations-cup";
import { getFinancialMoralePenalty } from "@/lib/game/financial-morale";
import { buildReferralInviteUrl } from "@/lib/game/referrals";
import {
  GAMEPLAY_RULES,
  getSponsoringUnlockProgress,
  isSponsoringUnlocked,
} from "../../lib/gameplay-rules";
import type { SeasonRaceCalendar } from "../../lib/game/race-calendar";
import type { SportingDirectorReputationBreakdown } from "../../lib/game/reputation-breakdown";
import {
  createAmateurRiderJersey,
  createNationalChampionRiderJersey,
  createContinentalChampionRiderJersey,
  createWorldChampionRiderJersey,
  createQuadrennialChampionRiderJersey,
  createSponsoredRiderJersey,
  FREE_AGENT_RIDER_JERSEY,
  type RiderJerseyAppearance,
} from "../../lib/rider-jersey";
import { createSupabaseServerClient } from "../../lib/supabase/server";
import { getAuthenticatedUser } from "../../lib/supabase/authenticated-user";
import {
  getActiveChampionshipTitlesForRiders,
  type ActiveChampionshipTitlesForRiders,
} from "@/services/rider-championship-titles";
import {
  getTeamAmateurIdentity,
  type TeamAmateurIdentity,
} from "../../services/team-amateur-identity";
import {
  getActiveTeamSponsorIdentity,
  type TeamSponsorIdentity,
} from "../../services/team-sponsor-identity";
import type { TeamFinanceOverview } from "../../services/team-finances";
import type { TeamInventoryOverview } from "../../services/team-inventory";
import { getCurrentHalloweenInventory } from "@/services/halloween-inventory";
import { summarizeInventory, type TeamInventoryItem } from "@/lib/game/inventory";
import { getTeamSponsorProject } from "@/services/sponsor-project";
import { getSponsorDashboardFocus } from "@/lib/game/sponsor-project";
import { gameSeasonDayCount } from "@/lib/game/season-clock";
import { getSportingDirectorReputationBreakdown } from "../../services/sporting-director-reputation";
import {
  getCurrentDashboardFastSummary,
  getCurrentDashboardObjectiveSummary,
  type DashboardObjectiveSummary,
  type DashboardFastSummary,
} from "../../services/dashboard-fast-summary";
import { getCurrentDashboardAssistantSummaries, type getCurrentDashboardAssistantSummary } from "../../services/dashboard-assistant";
import { getDashboardOverweightRiders, getDashboardTeamRiders, type DashboardRider } from "@/services/dashboard-rider-weight";
import {
  getDashboardDirectorProfile,
  type DashboardDirectorProfile as SportingDirector,
  type DashboardDirectorCountry as CountryRow,
} from "@/services/dashboard-profile";
import {
  DASHBOARD_ASSISTANT_ENABLED,
  getDashboardLowReputationRegistrationAlerts,
  getDashboardRaceRosterAlerts,
  type DashboardRaceRosterAlert,
} from "../../lib/game/dashboard-assistant";
import {
  DashboardRaceRosterStatus,
  DashboardRaceRosterStatusPlaceholder,
} from "@/components/game/dashboard-race-roster-status";
import { getDashboardRaceCalendar } from "../../services/dashboard-race-calendar";
import {
  getTeamFanClubBuildings,
  type TeamFanClubBuildings,
} from "../../services/fan-club-buildings";

export const metadata: Metadata = {
  title: "Bureau du Directeur Sportif",
  description: "Pilotez votre carrière et votre équipe dans Cyclostratège.",
};

type CurrentTeamDashboardSummary = {
  team_id: string;
  team_name: string;
  rider_count: number;
  season_id: string;
  season_name: string;
  season_day_number: number;
};

const dashboardRatingKeys = [
  "mountain",
  "hills",
  "flat",
  "time_trial",
  "cobbles",
  "sprint",
  "acceleration",
  "downhill",
  "endurance",
  "resistance",
  "recovery",
  "breakaway",
  "prologue",
] as const satisfies ReadonlyArray<keyof DashboardRider>;

type ManagementModuleIcon =
  | "riders"
  | "sponsor"
  | "training"
  | "calendar"
  | "strategy"
  | "result"
  | "academy"
  | "medical"
  | "transfer"
  | "finance"
  | "ranking"
  | "equipment"
  | "jersey"
  | "staff"
  | "infrastructure"
  | "fanclub";

const DASHBOARD_WATERMARK = "/images/peloton-header.webp";

const MODULE_WATERMARKS: Partial<Record<ManagementModuleIcon, string>> = {
  equipment: DASHBOARD_WATERMARK,
  finance: DASHBOARD_WATERMARK,
  ranking: DASHBOARD_WATERMARK,
  sponsor: DASHBOARD_WATERMARK,
  training: DASHBOARD_WATERMARK,
  staff: DASHBOARD_WATERMARK,
  infrastructure: DASHBOARD_WATERMARK,
  academy: DASHBOARD_WATERMARK,
  medical: DASHBOARD_WATERMARK,
  transfer: DASHBOARD_WATERMARK,
};

const ROSTER_WATERMARK = DASHBOARD_WATERMARK;
const RACE_HUB_WATERMARK = DASHBOARD_WATERMARK;

/**
 * Calque photo fondu dans le vert foncé de la carte : désaturé, éclairci puis
 * mélangé en « screen », avec un masque radial qui le fait émerger d’un coin
 * et disparaître avant le texte.
 */
function CardWatermark({
  url,
  origin = "100% 100%",
}: {
  url: string;
  origin?: string;
}) {
  const mask = `radial-gradient(120% 110% at ${origin}, rgba(0,0,0,1) 0%, rgba(0,0,0,0.65) 42%, rgba(0,0,0,0) 78%)`;

  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 -z-10 bg-cover bg-center opacity-[0.14] mix-blend-screen transition-opacity duration-300 group-hover:opacity-[0.22]"
      style={{
        backgroundImage: `url("${url}")`,
        filter: "grayscale(1) brightness(1.35) contrast(1.1)",
        maskImage: mask,
        WebkitMaskImage: mask,
      }}
    />
  );
}

function DashboardFederationGateway({
  countryCode,
  seasonId,
  nationsCupDay,
  now,
}: {
  countryCode: string;
  seasonId: string | null;
  nationsCupDay: number | null;
  now: Date;
}) {
  const normalizedCountryCode = countryCode.toLowerCase();

  if (!isDashboardNationsCupVisible(nationsCupDay, now)) {
    return (
      <Link
        href={`/jeu/federations/${normalizedCountryCode}`}
        prefetchOnIntent
        data-dashboard-federation={normalizedCountryCode}
        data-site-action="dark"
        className="group relative mt-5 flex min-h-[96px] items-center gap-4 overflow-hidden rounded-2xl border border-[#D5AC18]/35 bg-[linear-gradient(105deg,#071A17_0%,#0B302B_62%,#176951_100%)] px-5 py-4 text-white shadow-[0_16px_42px_rgba(7,26,23,0.18)] transition hover:-translate-y-0.5 hover:border-[#F2C94C]/65 hover:shadow-[0_20px_48px_rgba(7,26,23,0.24)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2C94C] sm:min-h-[108px] sm:px-7 sm:py-5"
      >
        <span className="grid h-12 w-16 shrink-0 place-items-center overflow-hidden rounded-xl border border-white/15 bg-white/10 shadow-lg sm:h-14 sm:w-20">
          <span
            role="img"
            aria-label={`Drapeau ${countryCode}`}
            className={`fi fi-${normalizedCountryCode} text-4xl`}
          />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[10px] font-black uppercase tracking-[0.18em] text-[#F2C94C]">
            Espace national
          </span>
          <span className="mt-1 block text-lg font-black sm:text-xl">
            Fédération
          </span>
          <span className="mt-1 hidden text-xs font-semibold text-[#BFD1C6] sm:block">
            Retrouvez le salon, les sélections et les projets de votre fédération.
          </span>
        </span>
        <span
          aria-hidden="true"
          className="text-2xl font-black text-[#F2C94C] transition group-hover:translate-x-1"
        >
          →
        </span>
      </Link>
    );
  }

  const beforeRace = nationsCupDay !== null && nationsCupDay < 24;

  return (
    <section
      data-dashboard-federation={normalizedCountryCode}
      data-dashboard-nations-cup="true"
      aria-label="Fédération et Nations Cup"
      className="mt-5 grid min-h-[96px] grid-cols-2 overflow-hidden rounded-2xl border border-[#D5AC18]/35 bg-[#071A17] text-white shadow-[0_16px_42px_rgba(7,26,23,0.2)] sm:min-h-[108px]"
    >
      <Link
        href={`/jeu/federations/${normalizedCountryCode}`}
        prefetchOnIntent
        className="group flex min-w-0 items-center gap-3 bg-[linear-gradient(110deg,#071A17_0%,#0B302B_100%)] px-3 py-4 transition hover:bg-[#10483C] focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#F2C94C] sm:px-6 sm:py-5"
        data-site-action="dark"
      >
        <span className="grid h-10 w-12 shrink-0 place-items-center overflow-hidden rounded-lg border border-white/15 bg-white/10 shadow-lg sm:h-14 sm:w-20">
          <span
            role="img"
            aria-label={`Drapeau ${countryCode}`}
            className={`fi fi-${normalizedCountryCode} text-3xl sm:text-4xl`}
          />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[8px] font-black uppercase tracking-[0.14em] text-[#F2C94C] sm:text-[10px] sm:tracking-[0.18em]">
            Espace national
          </span>
          <span className="mt-1 block text-base font-black sm:text-xl">
            Fédération
          </span>
          <span className="mt-1 hidden text-xs font-semibold text-[#BFD1C6] lg:block">
            Salon, sélections et projets.
          </span>
        </span>
        <span
          aria-hidden="true"
          className="hidden text-2xl font-black text-[#F2C94C] transition group-hover:translate-x-1 sm:block"
        >
          →
        </span>
      </Link>

      <Link
        href={beforeRace ? "/jeu/nations-cup" : "/jeu/nations-cup#classement-de-ma-federation"}
        data-site-action="dark"
        prefetchOnIntent
        className="group relative flex min-w-0 items-center overflow-hidden border-l border-white/15 bg-[radial-gradient(circle_at_88%_15%,rgba(242,201,76,.2),transparent_28%),linear-gradient(115deg,#123B32_0%,#176951_58%,#A62F3B_145%)] px-3 py-4 transition hover:saturate-125 focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#F2C94C] sm:px-6 sm:py-5"
      >
        <span
          aria-hidden="true"
          className="absolute -right-5 -top-8 text-8xl font-black italic text-white/[0.045]"
        >
          {beforeRace ? 24 : nationsCupDay}
        </span>
        <span className="relative min-w-0 flex-1">
          <span className="flex h-4 items-center gap-1.5 overflow-hidden sm:h-5">
            {seasonId ? (
              <Suspense fallback={null}>
                <DashboardNationsCupFlags seasonId={seasonId} />
              </Suspense>
            ) : null}
          </span>
          <span className="mt-2 block text-[8px] font-black uppercase tracking-[0.14em] text-[#F2C94C] sm:text-[10px] sm:tracking-[0.18em]">
            {beforeRace ? "Sélections et programme" : nationsCupDay === 24 ? "Le fil de la journée" : "Résultats officiels"}
          </span>
          <span className="mt-1 block text-base font-black sm:text-xl">
            Nations Cup
          </span>
          <span className="mt-1 block min-h-7 text-[9px] font-semibold leading-4 text-[#D7E7DF] sm:text-xs">
            {seasonId ? <Suspense fallback={<>Programme et classements.</>}><DashboardNationsCupProgress seasonId={seasonId} seasonDay={nationsCupDay} nowIso={now.toISOString()} /></Suspense> : "Programme et classements."}
          </span>
        </span>
        <span
          aria-hidden="true"
          className="relative ml-2 hidden text-2xl font-black text-[#F2C94C] transition group-hover:translate-x-1 sm:block"
        >
          →
        </span>
      </Link>
    </section>
  );
}

function toTeamSummary(
  summary: DashboardFastSummary | null,
): CurrentTeamDashboardSummary | null {
  return summary
    ? {
        team_id: summary.teamId,
        team_name: summary.teamName,
        rider_count: summary.riderCount,
        season_id: summary.seasonId,
        season_name: summary.seasonName,
        season_day_number: summary.seasonDayNumber,
      }
    : null;
}

function toFinanceOverview(
  summary: DashboardFastSummary | null,
): TeamFinanceOverview | null {
  return summary
    ? {
        teamId: summary.teamId,
        teamName: summary.teamName,
        seasonName: summary.seasonName,
        currentDayNumber: summary.seasonDayNumber,
        currency: summary.currency,
        openingBalance: 0,
        balance: summary.balance,
        projectedBalance: summary.balance,
        totalIncome: 0,
        totalExpenses: 0,
        canSpend: summary.balance > 0,
        teamPoints: summary.teamPoints,
        teamRank: summary.teamRank,
        divisionCode: summary.divisionCode,
        divisionName: summary.divisionCode,
        chart: [],
        transactions: [],
        financialDirectorEffects: [],
        alerts: [],
      }
    : null;
}

function toInventoryOverview(
  summary: DashboardFastSummary | null,
  halloweenItems: TeamInventoryItem[] = [],
): TeamInventoryOverview | null {
  const halloweenSummary = summarizeInventory(halloweenItems);
  return summary
    ? {
        teamName: summary.teamName,
        seasonName: summary.seasonName,
        currency: summary.currency,
        scoutingRevealActiveUntil: null,
        items: halloweenItems,
        summary: {
          references: halloweenSummary.references,
          totalUnits: summary.inventoryTotalUnits + halloweenSummary.totalUnits,
          availableUnits: summary.inventoryAvailableUnits + halloweenSummary.availableUnits,
          equipmentUnits: 0,
        },
      }
    : null;
}

export default async function GamePage() {
  const supabase = await createSupabaseServerClient();

  const {
    data: { user },
    error: authenticationError,
  } = await getAuthenticatedUser(supabase);

  if (authenticationError || !user) {
    redirect("/connexion");
  }

  const fastSummaryPromise = loadDashboardValue(
    getCurrentDashboardFastSummary(supabase, { deferObjectives: true }),
    null as DashboardFastSummary | null,
    "Impossible de récupérer le résumé rapide du bureau :",
  );
  const dashboardProfilePromise = getDashboardDirectorProfile(supabase, user.id);
  const sponsorIdentityPromise: Promise<{
    identity: TeamSponsorIdentity | null;
    error: string | null;
  }> = fastSummaryPromise
    .then((summary) =>
      summary
        ? getActiveTeamSponsorIdentity(summary.teamId, { activeSeasonId: summary.seasonId })
        : null,
    )
    .then((identity) => ({ identity, error: null }))
    .catch((error: unknown) => {
      console.error(
        "Impossible de récupérer l’identité commerciale de l’équipe :",
        error,
      );

      return {
        identity: null,
        error: getErrorMessage(error),
      };
    });
  const teamAmateurIdentityPromise = loadDashboardValue(
    Promise.all([fastSummaryPromise, sponsorIdentityPromise]).then(([summary, { identity }]) =>
      summary && !identity ? getTeamAmateurIdentity(summary.teamId) : null,
    ),
    null as TeamAmateurIdentity | null,
    "Impossible de récupérer l’identité amateur de l’équipe :",
  );
  const teamBrandingPromise = Promise.all([sponsorIdentityPromise, teamAmateurIdentityPromise]);
  const objectiveSummaryPromise = loadDashboardValue(
    getCurrentDashboardObjectiveSummary(supabase),
    { totalCount: 0, readyCount: 0 },
    "Impossible de récupérer les compteurs d’objectifs :",
  );
  const teamRidersPromise = fastSummaryPromise.then(summary =>
    DASHBOARD_ASSISTANT_ENABLED && summary ? getDashboardTeamRiders(summary) : null,
  );
  const overweightRidersPromise = loadDashboardValue(
    Promise.all([fastSummaryPromise, teamRidersPromise]).then(([summary, riders]) =>
      riders?.overweightRiders ?? (DASHBOARD_ASSISTANT_ENABLED && summary
        ? getDashboardOverweightRiders(summary) : [])),
    [],
    "Impossible de récupérer les alertes de poids :",
  );
  const assistantSummaries = DASHBOARD_ASSISTANT_ENABLED
    ? getCurrentDashboardAssistantSummaries(supabase, user.id, fastSummaryPromise)
    : { initial: Promise.resolve(null), complete: Promise.resolve(null), construction: Promise.resolve(null) };
  const initialDashboardAssistantPromise = loadDashboardValue(
    assistantSummaries.initial, null,
    "Impossible de récupérer les alertes principales de l’assistant du DS :",
  );
  const dashboardAssistantPromise = DASHBOARD_ASSISTANT_ENABLED
    ? loadDashboardValue(
        assistantSummaries.complete,
        null,
        "Impossible de récupérer le point quotidien de l’assistant du DS :",
      )
    : Promise.resolve(null);
  const inventoryOverviewPromise = loadDashboardValue(
    Promise.all([fastSummaryPromise, getCurrentHalloweenInventory(user.id)
      .catch((error: unknown) => {
        console.error("Impossible de charger les objets Halloween du bureau :", error);
        return [] as TeamInventoryItem[];
      })]).then(([summary, halloweenItems]) => toInventoryOverview(summary, halloweenItems)),
    null as TeamInventoryOverview | null,
    "Impossible de récupérer l’inventaire de l’équipe :",
  );
  const raceCalendarPromise = loadDashboardValue(
    Promise.all([fastSummaryPromise, dashboardProfilePromise]).then(([summary, profile]) =>
      summary
        ? getDashboardRaceCalendar(supabase, {
            seasonId: summary.seasonId,
            seasonName: summary.seasonName,
            currentDayNumber: summary.seasonDayNumber,
            reputationPoints: profile.data?.reputation_points ?? 0,
          })
        : null,
    ),
    null as SeasonRaceCalendar | null,
    "Impossible de récupérer les prochaines courses du bureau :",
  );
  // Share the actionable compositions with the assistant and the calendar badge.
  // Historical medical notifications can outlive the race that created them.
  const raceRosterAlertsPromise = raceCalendarPromise.then((calendar) =>
    calendar ? getDashboardRaceRosterAlerts(calendar) : null,
  );

  const rosterPromise = loadDashboardValue(
    // Keep the existing roster available without an assistant, or when the
    // optional weight query is unavailable. Never retry the weight query on timeout.
    teamRidersPromise.catch(() => null).then<DashboardRider[]>((riders) => riders?.roster ?? supabase
      .rpc("get_current_team_roster")
      .select([
        "rider_id", "first_name", "last_name", "avatar_profile_key", "avatar_seed", "age", ...dashboardRatingKeys,
      ].join(","))
      .overrideTypes<DashboardRider[], { merge: false }>()
      .then((result) => {
        if (result.error) {
          throw new Error(
            `Impossible de récupérer l’effectif pour le bureau du Directeur Sportif : ${result.error.message}`,
          );
        }

        return result.data ?? [];
      })),
    [] as DashboardRider[],
    "Impossible de récupérer l’effectif pour le bureau du Directeur Sportif :",
  );

  const [profileResult, dashboardFastSummary] = await Promise.all([
    dashboardProfilePromise,
    fastSummaryPromise,
  ]);
  const sportingDirector = profileResult.data;
  const teamSummary = toTeamSummary(dashboardFastSummary);
  const financeOverview = toFinanceOverview(dashboardFastSummary);
  const dashboardTeamId = teamSummary?.team_id ?? null;

  // Replaces the former two-read summary, rather than adding another loader.
  const sponsorProjectPromise = sponsorIdentityPromise.then(({ identity }) =>
    identity ? getTeamSponsorProject(identity.teamId) : null);
  const featuredRidersPromise = rosterPromise.then((riders) => [...riders]
    .sort((left, right) => getDashboardRiderAverage(right) - getDashboardRiderAverage(left))
    .slice(0, 11));
  const activeChampionshipTitlesPromise = loadDashboardValue(
    featuredRidersPromise.then((riders) =>
      getActiveChampionshipTitlesForRiders(
        supabase,
        riders.map((rider) => rider.rider_id),
      ),
    ),
    emptyActiveChampionshipTitles(),
    "Impossible de récupérer les maillots de champions du bureau :",
  );
  const reputationBreakdownPromise = loadDashboardValue(
      sportingDirector
        ? getSportingDirectorReputationBreakdown(
            supabase,
            sportingDirector.id,
            sportingDirector.reputation_points,
          )
        : Promise.resolve(null),
      null as SportingDirectorReputationBreakdown | null,
      "Impossible de r\u00e9cup\u00e9rer le d\u00e9tail de la r\u00e9putation :",
    );
  const fanClubBuildingsPromise = loadDashboardValue(
      assistantSummaries.construction.then((context) => {
        if (!dashboardTeamId) return { headquartersLevel: 0, shopLevel: 0 };
        if (!context) return getTeamFanClubBuildings(supabase, dashboardTeamId);
        return {
          headquartersLevel: Math.min(5, context.levels.fan_club_headquarters ?? 0),
          shopLevel: Math.min(5, context.levels.club_shop ?? 0),
        };
      }),
      { headquartersLevel: 0, shopLevel: 0 } satisfies TeamFanClubBuildings,
      "Impossible de récupérer les bâtiments du Fan Club :",
    );
  const cashBalance = financeOverview?.balance ?? null;
  const professionalTeamForMoralePromise = getFinancialMoralePenalty(cashBalance, true) > 0
    ? sponsorIdentityPromise.then(({ identity }) => Boolean(identity))
    : Promise.resolve(false);
  const referralCode = sportingDirector?.referral_profile?.referral_code;
  const referralInviteUrl = referralCode
    ? buildReferralInviteUrl(getPublicSiteUrl() ?? appConfig.siteUrl, referralCode)
    : null;
  const dashboardGameYear = Number(dashboardFastSummary?.seasonName.match(/\d+/)?.[0] ?? 0);
  const showReferralBoosters = dashboardGameYear === 5;

  if (profileResult.error) {
    console.error("Impossible de récupérer le profil du Directeur Sportif :", {
      code: profileResult.error.code,
      message: profileResult.error.message,
    });
  }

  const selectedCountry = profileResult.country;

  const displayName =
    sportingDirector?.display_name ??
    sportingDirector?.username ??
    "Directeur Sportif";

  const isProfileComplete = Boolean(
    sportingDirector?.country_id && sportingDirector?.avatar_key,
  );

  const riderCount = teamSummary?.rider_count ?? 0;

  const reputationPoints = sportingDirector?.reputation_points ?? 0;
  const sponsoringUnlocked = isSponsoringUnlocked(reputationPoints);
  const sponsorObjectiveSummaryPromise = Promise.all([sponsorProjectPromise, raceCalendarPromise]).then(([project, calendar]) => {
    if (!project) return null;
    const eligibleEditions = calendar?.seasonId === project.seasonId ? getOpenEligibleDashboardRaces({
      calendar, reputationPoints, riderCount, divisionCode: financeOverview?.divisionCode, now: new Date(), horizonDays: gameSeasonDayCount(calendar.gameYear),
    }).map(race => race.edition) : [];
    const focus = getSponsorDashboardFocus(project, calendar, eligibleEditions);
    return { completed: project.objectives.filter(objective => objective.status === "completed").length,
      total: project.objectives.length, satisfactionScore: project.satisfactionScore,
      satisfactionMaximum: project.objectives.reduce((sum, objective) => sum + objective.satisfactionPoints, 0),
      project, focusObjective: focus ?? null };
  });
  const trophyRewardCount = dashboardFastSummary?.trophyRewardCount ?? 0;
  const unreadTrophyCount = dashboardFastSummary?.unreadTrophyCount ?? 0;
  const dailyRewardAvailable =
    dashboardFastSummary?.dailyRewardAvailable ?? false;
  const baseReadyRewardCount = trophyRewardCount + (dailyRewardAvailable ? 1 : 0);

  return (
    <main className="min-h-screen text-[#082A2A]">
      <DeferredDashboardValue promise={sponsorIdentityPromise} fallback={<DashboardHeaderPlaceholder />}>
        {({ identity }) => {
          const sponsor = identity?.sponsor;
          return (
            <GameHeader
              simulatorEmail={user.email}
              displayName={displayName}
              sponsor={sponsor ? {
                name: sponsor.name,
                shortName: sponsor.shortName,
                countryCode: sponsor.countryCode,
                logoPath: sponsor.logoPath,
                colors: sponsor.colors,
              } : null}
            />
          );
        }}
      </DeferredDashboardValue>

      <section className="relative overflow-hidden">
        <div className="relative mx-auto max-w-7xl px-4 py-5 sm:px-8 sm:py-8">
          <header
            data-tutorial-id="dashboard-overview"
            className="grid gap-4 sm:gap-6 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-start"
          >
            <div className="max-w-3xl">
              <div className="flex items-center justify-between gap-3 sm:justify-start">
                <p className="text-balance text-xs font-extrabold uppercase tracking-[0.2em] text-[#278B70]">
                  Bureau du Directeur Sportif
                </p>
                <DashboardCyclocrossShortcut userId={user.id} />
              </div>

              <h1 className="mt-2 text-3xl font-black tracking-[-0.04em] sm:mt-4 sm:text-5xl">
                Bonjour, {displayName}.
              </h1>
            </div>

            <div
              data-mobile-scroll-rail="true"
              className="-mx-1 flex w-[calc(100%+0.5rem)] flex-nowrap items-stretch gap-2 overflow-x-auto px-1 pb-1 sm:mx-0 sm:w-full sm:flex-wrap sm:gap-3 sm:overflow-visible sm:px-0 sm:pb-0 xl:w-auto xl:justify-self-end"
            >
              <CycloStickersShortcut />
              <DeferredDashboardValue promise={inventoryOverviewPromise} fallback={<DashboardInventoryShortcut totalUnits={dashboardFastSummary?.inventoryTotalUnits ?? 0} availableUnits={dashboardFastSummary?.inventoryAvailableUnits ?? 0} />}>
                {inventory => <DashboardInventoryShortcut totalUnits={inventory?.summary.totalUnits ?? 0} availableUnits={inventory?.summary.availableUnits ?? 0} />}
              </DeferredDashboardValue>
              <Suspense fallback={<ObjectivesShortcut
                pending
                totalCount={0}
                objectiveRewardCount={0}
                dailyRewardAvailable={dailyRewardAvailable}
                trophyRewardCount={trophyRewardCount}
                unreadTrophyCount={unreadTrophyCount}
              />}>
                <ObjectivesShortcutDeferred
                  summaryPromise={objectiveSummaryPromise}
                  dailyRewardAvailable={dailyRewardAvailable}
                  trophyRewardCount={trophyRewardCount}
                  unreadTrophyCount={unreadTrophyCount}
                />
              </Suspense>
              <DeferredDashboardValue promise={sponsorIdentityPromise} fallback={null}>
                {({ identity }) => identity ? null : <JerseyShortcut />}
              </DeferredDashboardValue>
            </div>
          </header>

          <div className="mt-4"><Suspense fallback={<DashboardNewsTicker items={[]} />}><DashboardNewsTickerLoader /></Suspense></div>

          <Suspense fallback={null}><DashboardDraftShortcut summaryPromise={fastSummaryPromise} /></Suspense>
          <GalaDashboardShortcut now={new Date().getTime()} />
          <DashboardChristmasShortcut />
          <Suspense fallback={null}><DashboardHalloweenShortcut /></Suspense>
          <DashboardReferralInvite inviteUrl={referralInviteUrl} showBoosters={showReferralBoosters} />

          {!sportingDirector ? <ProfileErrorMessage /> : null}

          <DeferredDashboardValue promise={teamBrandingPromise} fallback={null}>
            {([{ identity, error }, amateurIdentity]) => {
              const countryCode = (identity?.sponsor.countryCode ?? amateurIdentity?.homeCountryCode ?? "")
                .trim()
                .toUpperCase();
              return (
                <>
                  {error ? <TeamSponsorIdentityWarning message={error} /> : null}
                  {countryCode ? (
                    <DashboardFederationGateway
                      countryCode={countryCode}
                      seasonId={teamSummary?.season_id ?? null}
                      nationsCupDay={teamSummary?.season_day_number ?? null}
                      now={new Date()}
                    />
                  ) : null}
                </>
              );
            }}
          </DeferredDashboardValue>

          {DASHBOARD_ASSISTANT_ENABLED ? (
            <DeferredDashboardValue
              promise={professionalTeamForMoralePromise}
              fallback={<DashboardAssistantSkeleton />}
            >
              {isProfessionalTeam => (
                <DashboardAssistantBoundary ready={initialDashboardAssistantPromise} initial={
                  <DashboardAssistant
                    summaryPromise={initialDashboardAssistantPromise}
                    gameYear={dashboardGameYear}
                    raceRosterAlerts={[]}
                    raceRegistrationAlerts={[]}
                    rewardCount={baseReadyRewardCount}
                    cashBalance={cashBalance}
                    isProfessionalTeam={isProfessionalTeam}
                    hasTeam={Boolean(teamSummary)}
                  />
                }>
                  <DashboardAssistantDeferred
                    gameYear={dashboardGameYear}
                    summaryPromise={dashboardAssistantPromise}
                    overweightRidersPromise={overweightRidersPromise}
                    raceCalendarPromise={raceCalendarPromise}
                    raceRosterAlertsPromise={raceRosterAlertsPromise}
                    reputationPoints={reputationPoints}
                    rewardCount={baseReadyRewardCount}
                    objectiveSummaryPromise={objectiveSummaryPromise}
                    cashBalance={cashBalance}
                    isProfessionalTeam={isProfessionalTeam}
                    hasTeam={Boolean(teamSummary)}
                  />
                </DashboardAssistantBoundary>
              )}
            </DeferredDashboardValue>
          ) : null}

          <DeferredDashboardValue promise={teamBrandingPromise} fallback={<DashboardIdentityPlaceholder />}>
            {([{ identity: teamSponsorIdentity }, teamAmateurIdentity]) => {
              const commercialTeamName =
                teamSponsorIdentity?.teamName ??
                teamAmateurIdentity?.amateurName ??
                teamSummary?.team_name ??
                "Votre équipe";
              const riderJersey = teamSponsorIdentity
                ? createSponsoredRiderJersey({
                    colors: teamSponsorIdentity.sponsor.colors,
                    style: teamSponsorIdentity.selectedJersey.style,
                    imagePath: teamSponsorIdentity.selectedJersey.imagePath,
                  })
                : teamAmateurIdentity
                  ? createAmateurRiderJersey(teamAmateurIdentity.jersey)
                  : FREE_AGENT_RIDER_JERSEY;

              return (
                <section className={dashboardIdentityGridClassName}>
                  <DeferredDashboardValue promise={reputationBreakdownPromise} fallback={<DirectorProfileCard
                    sportingDirector={sportingDirector}
                    email={user.email ?? null}
                    selectedCountry={selectedCountry}
                    isProfileComplete={isProfileComplete}
                    teamSummary={teamSummary}
                    teamSponsorIdentity={teamSponsorIdentity}
                    teamAmateurIdentity={teamAmateurIdentity}
                    financeOverview={financeOverview}
                    reputationBreakdown={null}
                    calendarPromise={raceCalendarPromise}
                    riderCount={riderCount}
                  />}>
                  {reputationBreakdown => <DirectorProfileCard
                    sportingDirector={sportingDirector}
                    email={user.email ?? null}
                    selectedCountry={selectedCountry}
                    isProfileComplete={isProfileComplete}
                    teamSummary={teamSummary}
                    teamSponsorIdentity={teamSponsorIdentity}
                    teamAmateurIdentity={teamAmateurIdentity}
                    financeOverview={financeOverview}
                    reputationBreakdown={reputationBreakdown}
                    calendarPromise={raceCalendarPromise}
                    riderCount={riderCount}
                  />}
                  </DeferredDashboardValue>

                  <div className="grid gap-4 sm:gap-6 xl:h-full xl:grid-rows-[auto_1fr]">
                    {teamSponsorIdentity ? (
                      <DeferredDashboardValue promise={sponsorObjectiveSummaryPromise} fallback={<DashboardSponsorCard
                        sponsor={teamSponsorIdentity.sponsor}
                        jersey={teamSponsorIdentity.selectedJersey}
                        budgetLabel={formatDashboardCurrency(teamSponsorIdentity.budgetPerSeason,teamSponsorIdentity.currencyCode)}
                        secondarySponsor={teamSponsorIdentity.secondarySponsor}
                        secondaryLogoPlacement={teamSponsorIdentity.secondaryLogoPlacement}
                      />}>
                      {sponsorObjectiveSummary => <DashboardSponsorCard
                        sponsor={teamSponsorIdentity.sponsor}
                        jersey={teamSponsorIdentity.selectedJersey}
                        budgetLabel={formatDashboardCurrency(
                          teamSponsorIdentity.budgetPerSeason,
                          teamSponsorIdentity.currencyCode,
                        )}
                        secondarySponsor={teamSponsorIdentity.secondarySponsor}
                        secondaryLogoPlacement={teamSponsorIdentity.secondaryLogoPlacement}
                        objectiveSummary={sponsorObjectiveSummary}
                        project={sponsorObjectiveSummary?.project}
                        focusObjective={sponsorObjectiveSummary?.focusObjective}
                      />}
                      </DeferredDashboardValue>
                    ) : (
                      <ManagementModuleCard
                        href="/jeu/sponsoring"
                        icon="sponsor"
                        tutorialId="dashboard-sponsoring"
                        title="Sponsoring"
                        status={
                          sponsoringUnlocked
                            ? "Marché débloqué"
                            : `${reputationPoints} / ${GAMEPLAY_RULES.sponsoringUnlockReputation} réputation`
                        }
                        description={
                          sponsoringUnlocked
                            ? "Votre réputation permet désormais de comparer les offres, budgets et objectifs proposés."
                            : `Développez votre réputation pour débloquer le marché du sponsoring. Progression : ${getSponsoringUnlockProgress(reputationPoints)} %.`
                        }
                      />
                    )}

                    <Suspense
                      fallback={
                        <TeamRosterCard
                          status={getRosterStatus({
                            teamSummary,
                            isProfileComplete,
                            riderCount,
                          })}
                          description={getRosterDescription({
                            teamSummary,
                            isProfileComplete,
                            commercialTeamName,
                            riderCount,
                          })}
                          riders={[]}
                          jersey={riderJersey}
                          nationalChampionJerseyByRiderId={new Map()}
                        />
                      }
                    >
                      <TeamRosterCardDeferred
                        featuredRidersPromise={featuredRidersPromise}
                        activeChampionshipTitlesPromise={
                          activeChampionshipTitlesPromise
                        }
                        status={getRosterStatus({
                          teamSummary,
                          isProfileComplete,
                          riderCount,
                        })}
                        description={getRosterDescription({
                          teamSummary,
                          isProfileComplete,
                          commercialTeamName,
                          riderCount,
                        })}
                        jersey={riderJersey}
                      />
                    </Suspense>
                  </div>
                </section>
              );
            }}
          </DeferredDashboardValue>

          <RaceOperationsCard alertsPromise={raceRosterAlertsPromise} />

          <section className="mt-4 grid grid-cols-2 gap-3 sm:mt-5 sm:gap-4 md:grid-cols-3 xl:grid-cols-5">
            <ManagementModuleCard
              href="/jeu/entrainement"
              icon="training"
              title="Entraînements"
              status="Séance quotidienne · 8 h"
              description="Réglez l’intensité, le domaine et l’entraîneur de chaque coureur, puis consultez les gains de caractéristiques."
            />

            <ManagementModuleCard
              href="/jeu/staff"
              icon="staff"
              title="Staff"
              status="Marché ouvert"
              description="Recrutez entraîneurs, scouts, personnel médical et spécialistes, puis maîtrisez leur masse salariale."
            />

            <ManagementModuleCard
              href="/jeu/transferts"
              icon="transfer"
              title="Bureau des transferts"
              status="Marché ouvert"
              description="Enchérissez sur les talents du jour et recherchez des coureurs libres ou sous contrat."
            />

            <ManagementModuleCard
              href="/jeu/finances"
              icon="finance"
              title="Finances"
              status={
                financeOverview
                  ? formatDashboardCurrency(
                      financeOverview.balance,
                      financeOverview.currency,
                    )
                  : "À initialiser"
              }
              description="Suivez le solde réel, les quatre échéances sponsor et la projection de trésorerie jusqu’à la fin de saison."
            />

            <ManagementModuleCard
              href="/jeu/classements"
              icon="ranking"
              title="Classements UCI"
              status={
                financeOverview?.teamRank
                  ? `#${financeOverview.teamRank}`
                  : "Non classée"
              }
              description="Comparez toutes les équipes, les coureurs et les nations, avec les frontières de divisions clairement identifiées."
            />

            <ManagementModuleCard
              href="/jeu/materiel"
              icon="equipment"
              title="Matériel"
              status="Catalogue ouvert"
              description="Achetez casques, textiles, lunettes, chaussures, roues et cadres, puis attribuez-les à vos coureurs."
            />

            <ManagementModuleCard
              href="/jeu/centre-de-soin"
              icon="medical"
              title="Centre de soin"
              status="Infirmerie & forme"
              description="Suivez les blessures, appliquez des protocoles médicaux et programmez les stages de remise en forme."
            />

            <ManagementModuleCard
              href="/jeu/centre-de-formation"
              icon="academy"
              title="Centre de formation"
              status="Scouting mondial"
              description="Envoyez vos scouts, signez les jeunes talents et accompagnez leur progression quotidienne jusqu’aux professionnels."
            />

            <ManagementModuleCard
              href="/jeu/infrastructures"
              icon="infrastructure"
              title="Infrastructures"
              status="Débloquées au niveau 10"
              description="Investissez des fonds très importants dans des bâtiments capables de soutenir durablement les entraînements, les soins et la gestion de l’équipe."
            />

            <DeferredDashboardValue promise={fanClubBuildingsPromise} fallback={null}>
            {fanClubBuildings => fanClubBuildings.headquartersLevel > 0 ? (
              <ManagementModuleCard
                href="/jeu/fan-club"
                icon="fanclub"
                title="Fanclub / Boutique"
                status={`Actif · Siège niveau ${fanClubBuildings.headquartersLevel}`}
                description="Gérez la popularité des coureurs, les déplacements de supporters et, si elle est construite, la boutique officielle."
              />
            ) : null}
            </DeferredDashboardValue>
          </section>
        </div>
      </section>
    </main>
  );
}

const dashboardIdentityGridClassName =
  "mt-5 grid gap-4 sm:mt-6 sm:gap-5 xl:grid-cols-[minmax(0,1.08fr)_minmax(340px,0.92fr)]";

function DashboardIdentityPlaceholder() {
  return (
    <section aria-hidden="true" className={dashboardIdentityGridClassName}>
      <div className="min-h-72 rounded-3xl border border-[#315B3E]/10 bg-white/70" />
      <div className="hidden min-h-72 rounded-3xl border border-[#315B3E]/10 bg-white/70 xl:block" />
    </section>
  );
}

function DashboardHeaderPlaceholder() {
  return (
    <div
      aria-hidden="true"
      className="h-[86px] border-b border-[#78947D]/25 bg-[#071A17] sm:h-[185px] lg:h-[81px]"
    />
  );
}

async function DashboardAssistantDeferred({
  gameYear,
  summaryPromise,
  overweightRidersPromise,
  raceCalendarPromise,
  raceRosterAlertsPromise,
  reputationPoints,
  rewardCount,
  objectiveSummaryPromise,
  cashBalance,
  isProfessionalTeam,
  hasTeam,
}: {
  gameYear: number;
  summaryPromise: ReturnType<typeof getCurrentDashboardAssistantSummary>;
  overweightRidersPromise: ReturnType<typeof getDashboardOverweightRiders>;
  raceCalendarPromise: Promise<SeasonRaceCalendar | null>;
  raceRosterAlertsPromise: Promise<DashboardRaceRosterAlert[] | null>;
  reputationPoints: number;
  rewardCount: number;
  objectiveSummaryPromise: Promise<DashboardObjectiveSummary>;
  cashBalance: number | null;
  isProfessionalTeam: boolean;
  hasTeam: boolean;
}) {
  const [summary, calendar, raceRosterAlerts, objectives, overweightRiders] = await Promise.all([
    summaryPromise,
    raceCalendarPromise,
    raceRosterAlertsPromise,
    objectiveSummaryPromise,
    overweightRidersPromise,
  ]);

  return (
    <DashboardAssistant
      summaryPromise={Promise.resolve(summary ? { ...summary, overweightRiders } : null)}
      gameYear={calendar?.gameYear ?? gameYear}
      raceRosterAlerts={raceRosterAlerts ?? []}
      raceRegistrationAlerts={getDashboardLowReputationRegistrationAlerts(
        calendar,
        reputationPoints,
      )}
      rewardCount={rewardCount + objectives.readyCount}
      cashBalance={cashBalance}
      isProfessionalTeam={isProfessionalTeam}
      hasTeam={hasTeam}
    />
  );
}

async function DashboardEligibleRacesDeferred({
  calendarPromise,
  reputationPoints,
  riderCount,
  divisionCode,
}: {
  calendarPromise: Promise<SeasonRaceCalendar | null>;
  reputationPoints: number;
  riderCount: number;
  divisionCode?: string | null;
}) {
  return (
    <DashboardEligibleRaces
      calendar={await calendarPromise}
      reputationPoints={reputationPoints}
      riderCount={riderCount}
      divisionCode={divisionCode}
    />
  );
}

function DashboardEligibleRacesSkeleton() {
  return (
    <div
      aria-label="Chargement des prochaines courses"
      className="h-24 animate-pulse rounded-2xl border border-white/10 bg-white/5"
    />
  );
}

async function TeamRosterCardDeferred({
  featuredRidersPromise,
  activeChampionshipTitlesPromise,
  status,
  description,
  jersey,
}: {
  featuredRidersPromise: Promise<DashboardRider[]>;
  activeChampionshipTitlesPromise: Promise<ActiveChampionshipTitlesForRiders>;
  status: string;
  description: string;
  jersey: RiderJerseyAppearance;
}) {
  const [featuredRiders, activeChampionshipTitles] = await Promise.all([
    featuredRidersPromise,
    activeChampionshipTitlesPromise,
  ]);
  return (
    <TeamRosterCard
      status={status}
      description={description}
      riders={featuredRiders}
      jersey={jersey}
      nationalChampionJerseyByRiderId={buildChampionJerseyMap(
        activeChampionshipTitles,
      )}
    />
  );
}

function buildChampionJerseyMap(
  titles: ActiveChampionshipTitlesForRiders,
): Map<string, RiderJerseyAppearance> {
  const jerseys = new Map(
    [...titles.national].map(([riderId, title]) => [
      riderId,
      createNationalChampionRiderJersey({
        countryCode: title.countryCode,
        championshipType: title.championshipType,
        nationalDesign: title.nationalDesign,
      }),
    ]),
  );

  for (const [riderId, title] of titles.continental) {
    jerseys.set(
      riderId,
      createContinentalChampionRiderJersey({
        continentCode: title.continentCode,
        championshipType: title.championshipType,
      }),
    );
  }
  for (const [riderId, title] of titles.world) {
    jerseys.set(
      riderId,
      createWorldChampionRiderJersey({
        championshipType: title.championshipType,
      }),
    );
  }

  for (const [riderId, title] of titles.quadrennial) {
    jerseys.set(riderId, createQuadrennialChampionRiderJersey({ championshipType: title.championshipType }));
  }
  return jerseys;
}

function emptyActiveChampionshipTitles(): ActiveChampionshipTitlesForRiders {
  return {
    national: new Map(),
    continental: new Map(),
    world: new Map(),
    quadrennial: new Map(),
  };
}

function getRosterStatus({
  teamSummary,
  isProfileComplete,
  riderCount,
}: {
  teamSummary: CurrentTeamDashboardSummary | null;
  isProfileComplete: boolean;
  riderCount: number;
}) {
  return teamSummary
    ? formatRiderCount(riderCount)
    : isProfileComplete
      ? "Création en attente"
      : "En attente";
}

function getRosterDescription({
  teamSummary,
  isProfileComplete,
  commercialTeamName,
  riderCount,
}: {
  teamSummary: CurrentTeamDashboardSummary | null;
  isProfileComplete: boolean;
  commercialTeamName: string;
  riderCount: number;
}) {
  return teamSummary
    ? `${commercialTeamName} compte ${formatRiderCount(riderCount)} sous contrat pour ${teamSummary.season_name}.`
    : isProfileComplete
      ? "Votre profil est complet, mais votre équipe amateur n’a pas encore pu être récupérée."
      : "Complétez le profil de votre Directeur Sportif pour constituer votre premier effectif amateur.";
}

function DirectorProfileCard({
  sportingDirector,
  email,
  selectedCountry,
  isProfileComplete,
  teamSummary,
  teamSponsorIdentity,
  teamAmateurIdentity,
  financeOverview,
  reputationBreakdown,
  calendarPromise,
  riderCount,
}: {
  sportingDirector: SportingDirector | null;
  email: string | null;
  selectedCountry: CountryRow | null;
  isProfileComplete: boolean;
  teamSummary: CurrentTeamDashboardSummary | null;
  teamSponsorIdentity: TeamSponsorIdentity | null;
  teamAmateurIdentity: TeamAmateurIdentity | null;
  financeOverview: TeamFinanceOverview | null;
  reputationBreakdown: SportingDirectorReputationBreakdown | null;
  calendarPromise: Promise<SeasonRaceCalendar | null>;
  riderCount: number;
}) {
  const profileName =
    sportingDirector?.display_name ??
    sportingDirector?.username ??
    "Directeur Sportif";

  const experiencePoints = sportingDirector?.experience_points ?? 0;

  const reputationPoints = sportingDirector?.reputation_points ?? 0;

  return (
    <article
      data-tutorial-id="dashboard-director-profile"
      data-christmas-office-card
      className="rounded-[1.35rem] border border-[#315B3E]/20 bg-[#0B302B] p-4 text-[#FFFDF4] shadow-[0_20px_54px_rgba(7,26,23,0.2)] sm:rounded-[1.75rem] sm:p-6"
    >
      <div
        data-tutorial-id="dashboard-profile-summary"
        className="flex flex-wrap items-start justify-between gap-4"
      >
        <div>
          <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#7CCF9C]">
            Directeur Sportif
          </p>

          <h2 className="mt-1 text-lg font-black text-white">Vos repères</h2>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <span
            className={
              isProfileComplete
                ? "rounded-full bg-[#7CCF9C]/15 px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-widest text-[#9BE0BC]"
                : "rounded-full bg-[#F2C94C]/15 px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-widest text-[#F2C94C]"
            }
          >
            {isProfileComplete ? "Profil complété" : "Profil incomplet"}
          </span>
          <Link
            href="/jeu/directeur-sportif"
            className="inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-[#F2C94C]/40 bg-[#F2C94C]/10 px-3 py-2 text-[10px] font-extrabold uppercase tracking-widest text-[#F2C94C] transition hover:bg-[#F2C94C] hover:text-[#071A17] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2C94C]"
          >
            <EditIcon />
            Profil
          </Link>
        </div>
      </div>

      <div
        data-dashboard-director-overview="true"
        className="mt-4 grid gap-5 sm:mt-5 md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] md:items-center"
      >
        <DirectorIdentity
          sportingDirector={sportingDirector}
          profileName={profileName}
          email={email}
          selectedCountry={selectedCountry}
        />

        <div
          data-dashboard-director-team="true"
          className="flex min-w-0 items-start gap-3"
        >
          <TeamJerseyPreview
            amateurJersey={
              teamAmateurIdentity?.jersey ?? DEFAULT_AMATEUR_JERSEY
            }
            amateurTeamName={teamAmateurIdentity?.amateurName}
            sponsor={teamSponsorIdentity?.sponsor}
            sponsorJersey={teamSponsorIdentity?.selectedJersey}
            secondarySponsor={teamSponsorIdentity?.secondarySponsor}
            secondaryLogoPlacement={teamSponsorIdentity?.secondaryLogoPlacement}
            className="h-20 w-16 shrink-0 drop-shadow-lg sm:h-22 sm:w-18"
          />

          <div className="min-w-0 flex-1 pt-1">
            <TeamSponsorInformation
              teamSummary={teamSummary}
              teamSponsorIdentity={teamSponsorIdentity}
              teamAmateurIdentity={teamAmateurIdentity}
              calendarPromise={calendarPromise}
            />
            {financeOverview ? (
              <span className="mt-3 block">
                <TeamDivisionBadge
                  division={financeOverview.divisionCode}
                  isProfessional={Boolean(teamSponsorIdentity)}
                  dark
                  compact
                />
              </span>
            ) : null}
          </div>
        </div>
      </div>

      <div className="mt-3 grid gap-4 border-t border-white/10 pt-3 sm:mt-4 sm:gap-5 sm:pt-4">
        <div className="grid content-start gap-4">
          <div className="grid gap-4 sm:grid-cols-2 sm:items-center">
            <SportingDirectorProgression
              experiencePoints={experiencePoints}
              compact
            />
            <div
              className="sm:border-l sm:border-white/10 sm:pl-4"
              data-tutorial-id="dashboard-reputation"
            >
              <SportingDirectorReputation
                reputationPoints={reputationPoints}
                breakdown={reputationBreakdown}
                compact
              />
            </div>
          </div>

          {financeOverview ? (
            <div className="grid gap-3 border-t border-white/10 pt-4 sm:grid-cols-2">
              <Link
                href="/jeu/finances"
                className="rounded-xl border border-white/12 bg-white/7 px-4 py-3 transition hover:bg-white/12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2C94C]"
              >
                <span className="block text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#9BE0BC]">
                  Budget disponible
                </span>
                <span
                  className={`mt-1 block text-xl font-black ${
                    financeOverview.balance < 0
                      ? "text-[#FF9D8F]"
                      : "text-[#F2C94C]"
                  }`}
                >
                  {formatDashboardCurrency(
                    financeOverview.balance,
                    financeOverview.currency,
                  )}
                </span>
              </Link>

              <RankingBadge
                rank={financeOverview.teamRank}
                points={financeOverview.teamPoints}
                label="Classement en cours"
                dark
              />
            </div>
          ) : null}
        </div>

        <Suspense fallback={<DashboardEligibleRacesSkeleton />}>
          <DashboardEligibleRacesDeferred
            calendarPromise={calendarPromise}
            reputationPoints={reputationPoints}
            riderCount={riderCount}
            divisionCode={financeOverview?.divisionCode}
          />
        </Suspense>
      </div>
    </article>
  );
}

function DirectorIdentity({
  sportingDirector,
  profileName,
  email,
  selectedCountry,
}: {
  sportingDirector: SportingDirector | null;
  profileName: string;
  email: string | null;
  selectedCountry: CountryRow | null;
}) {
  return (
    <div
      data-dashboard-director-identity="true"
      className="flex min-w-0 items-center gap-4 sm:gap-5"
    >
      {sportingDirector?.avatar_key ? (
        <SportingDirectorAvatar
          avatarKey={sportingDirector.avatar_key}
          frameKey={sportingDirector.avatar_frame_key}
          size="dashboard"
          label={`Avatar de ${profileName}`}
        />
      ) : (
        <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-full bg-[#42B99A] text-3xl font-black text-[#07302A] sm:h-32 sm:w-32 sm:text-4xl">
          {getInitials(profileName)}
        </div>
      )}

      <div className="min-w-0 flex-1">
        <h3 className="break-words text-xl font-black leading-tight sm:text-2xl">
          {profileName}
        </h3>

        <p className="mt-1 break-words text-sm font-semibold text-[#BFD1C6]">
          {sportingDirector?.username
            ? `@${sportingDirector.username}`
            : "Identifiant indisponible"}
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5">
          {selectedCountry ? (
            <>
              <CountryFlag
                isoAlpha2={selectedCountry.iso_alpha2}
                countryName={selectedCountry.name}
              />

              <span className="min-w-0 break-words font-semibold text-[#FFFDF4]">
                {selectedCountry.name}
              </span>
            </>
          ) : (
            <span className="text-sm font-semibold text-[#BFD1C6]">
              Nationalité à compléter
            </span>
          )}
        </div>

        <div className="mt-3 flex items-start gap-2 text-xs font-semibold text-[#9FB5A8]">
          {sportingDirector?.is_email_visible ? (
            <span className="break-all">
              {email ?? "Adresse e-mail non disponible"}
            </span>
          ) : (
            <>
              <PrivacyIcon />
              <span>Adresse e-mail masquée</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function TeamSponsorInformation({
  teamSummary,
  teamSponsorIdentity,
  teamAmateurIdentity,
  calendarPromise,
}: {
  teamSummary: CurrentTeamDashboardSummary | null;
  teamSponsorIdentity: TeamSponsorIdentity | null;
  teamAmateurIdentity: TeamAmateurIdentity | null;
  calendarPromise: Promise<SeasonRaceCalendar | null>;
}) {
  const teamName =
    teamSponsorIdentity?.teamName ??
    teamAmateurIdentity?.amateurName ??
    teamSummary?.team_name ??
    "Équipe amateur à constituer";

  return (
    <div>
      {teamSponsorIdentity ? (
        <SponsorLogoMark
          src={teamSponsorIdentity.sponsor.logoPath}
          alt={`Logo de ${teamSponsorIdentity.sponsor.name}`}
          sponsorName={teamSponsorIdentity.sponsor.name}
          primaryColor={teamSponsorIdentity.sponsor.colors.primary}
          backgroundColor={teamSponsorIdentity.sponsor.colors.background}
          textColor={teamSponsorIdentity.sponsor.colors.text}
          className="mb-2 h-10 w-20 rounded-lg p-1"
        />
      ) : null}
      <p className="max-w-52 text-base font-black text-[#FFFDF4]">{teamName}</p>

      <p className="mt-2 text-sm font-semibold text-[#9FB5A8]">
        {teamSponsorIdentity
          ? `Sponsor principal : ${teamSponsorIdentity.sponsor.name}`
          : "Aucun sponsor actif"}
      </p>

      {teamSponsorIdentity ? (
        <p className="mt-2 text-xs font-semibold text-[#BFD1C6]">
          Maillot : {teamSponsorIdentity.selectedJersey.name}
        </p>
      ) : null}

      {teamSummary ? (
        <p className="mt-3 text-xs font-bold uppercase tracking-wide text-[#7CCF9C]">
          {teamSummary.season_name} · Jour {teamSummary.season_day_number}
          <DeferredDashboardValue promise={calendarPromise} fallback={null}>
            {(calendar) => calendar?.seasonId === teamSummary.season_id ? ` / ${gameSeasonDayCount(calendar.gameYear)}` : null}
          </DeferredDashboardValue>
        </p>
      ) : null}
    </div>
  );
}

function TeamRosterCard({
  status,
  description,
  riders,
  jersey,
  nationalChampionJerseyByRiderId,
}: {
  status: string;
  description: string;
  riders: DashboardRider[];
  jersey: RiderJerseyAppearance;
  nationalChampionJerseyByRiderId: ReadonlyMap<string, RiderJerseyAppearance>;
}) {
  const leadingRider = riders[0] ?? null;
  const supportingRiderRows = [riders.slice(1, 6), riders.slice(6, 11)].filter(
    (row) => row.length > 0,
  );

  return (
    <Link
      href="/jeu/effectif"
      prefetchOnIntent
      data-tutorial-id="dashboard-roster"
      data-christmas-office-card
      className="group relative isolate flex h-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0B302B] p-4 text-[#FFFDF4] shadow-[0_24px_60px_rgba(7,26,23,0.22)] transition hover:-translate-y-0.5 hover:shadow-[0_28px_66px_rgba(7,26,23,0.28)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#42B99A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#EAF5F3] sm:p-6"
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-20 bg-cover bg-center opacity-[0.4] transition-opacity duration-300 group-hover:opacity-[0.52]"
        style={{
          backgroundImage: `url("${ROSTER_WATERMARK}")`,
          filter: "grayscale(0.35) brightness(0.95) contrast(1.05)",
        }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(11,48,43,0.55)_0%,rgba(11,48,43,0.78)_55%,rgba(11,48,43,0.95)_100%)]"
        data-site-action-overlay
      />

      <div className="flex items-start justify-between gap-4">
        <span data-site-action-icon className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#42B99A]/15 text-[#9BE0BC] transition group-hover:bg-[#42B99A] group-hover:text-[#07302A] sm:h-12 sm:w-12">
          <ManagementModuleIcon icon="riders" />
        </span>

        <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-[#BFD1C6]">
          {status}
        </span>
      </div>

      <h2 className="mt-3 text-lg font-black text-white sm:mt-5 sm:text-xl">Effectif</h2>

      <div
        className="relative mt-3 sm:mt-6"
        aria-label={
          leadingRider
            ? `Photo d’équipe des ${riders.length} coureurs les mieux notés`
            : "Emplacement de la future photo d’équipe"
        }
      >
        {leadingRider ? (
          <div className="flex flex-col items-center">
            <span
              title={`${leadingRider.first_name} ${leadingRider.last_name} · Moyenne ${getDashboardRiderAverage(leadingRider)}`}
            >
              <RiderAvatar
                profileKey={leadingRider.avatar_profile_key}
                seed={leadingRider.avatar_seed}
                riderId={leadingRider.rider_id}
                age={leadingRider.age}
                jersey={
                  nationalChampionJerseyByRiderId.get(leadingRider.rider_id) ??
                  jersey
                }
                label={`Portrait de ${leadingRider.first_name} ${leadingRider.last_name}`}
                className="h-16 w-16 border-[3px] border-[#F2C94C]/80 shadow-2xl sm:h-24 sm:w-24"
              />
            </span>

            <span className="mt-3 max-w-full truncate text-center text-xs font-extrabold uppercase tracking-[0.12em] text-[#F2C94C]">
              {leadingRider.first_name} {leadingRider.last_name} · MOY{" "}
              {getDashboardRiderAverage(leadingRider)}
            </span>

            {supportingRiderRows.length > 0 ? (
              <div className="mt-3 flex w-full flex-col items-center gap-1.5 sm:mt-5 sm:gap-3">
                {supportingRiderRows.map((row, rowIndex) => (
                  <div
                    key={`supporting-riders-${rowIndex}`}
                    className="flex items-center justify-center gap-1.5 sm:gap-3"
                  >
                    {row.map((rider) => {
                      const riderName = `${rider.first_name} ${rider.last_name}`;

                      return (
                        <span
                          key={rider.rider_id}
                          title={`${riderName} · Moyenne ${getDashboardRiderAverage(rider)}`}
                        >
                          <RiderAvatar
                            profileKey={rider.avatar_profile_key}
                            seed={rider.avatar_seed}
                            riderId={rider.rider_id}
                            age={rider.age}
                            jersey={
                              nationalChampionJerseyByRiderId.get(
                                rider.rider_id,
                              ) ?? jersey
                            }
                            label={`Portrait de ${riderName}`}
                            className="h-8 w-8 border-2 border-[#9BE0BC]/40 shadow-lg sm:h-12 sm:w-12"
                          />
                        </span>
                      );
                    })}
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center px-6 py-8 text-center">
            <span className="flex h-16 w-16 items-center justify-center rounded-full border border-dashed border-[#9BE0BC]/40 bg-white/5 text-[#9BE0BC]">
              <ManagementModuleIcon icon="riders" />
            </span>
            <span className="mt-3 text-xs font-bold uppercase tracking-wider text-[#9FB5A8]">
              Équipe à constituer
            </span>
          </div>
        )}
      </div>

      <p className="mt-4 hidden leading-7 text-[#BFD1C6] sm:block">{description}</p>

      <span data-site-action-label className="mt-auto inline-flex items-center gap-2 pt-3 text-xs font-extrabold text-[#9BE0BC] sm:pt-5 sm:text-sm">
        Ouvrir
        <ArrowRightIcon />
      </span>
    </Link>
  );
}

function getDashboardRiderAverage(rider: DashboardRider): number {
  const ratingsTotal = dashboardRatingKeys.reduce(
    (total, ratingKey) => total + rider[ratingKey],
    0,
  );

  return Math.round(ratingsTotal / dashboardRatingKeys.length);
}

function RaceOperationsCard({ alertsPromise }: {
  alertsPromise: Promise<DashboardRaceRosterAlert[] | null>;
}) {
  const entries = [
    {
      href: "/jeu/calendrier",
      icon: "calendar" as const,
      eyebrow: "S’enregistrer",
      title: "Inscriptions & calendrier",
      description:
        "Choisissez vos courses, filtrez les catégories et composez les équipes engagées.",
      status: (
        <Suspense fallback={<DashboardRaceRosterStatusPlaceholder />}>
          <DashboardRaceRosterStatus alertsPromise={alertsPromise} />
        </Suspense>
      ),
    },
    {
      href: "/jeu/preparation-course",
      icon: "strategy" as const,
      eyebrow: "Préparer",
      title: "Préparation de course",
      description:
        "Ajustez le matériel et les rôles, confiez les missions et préparez les mouvements de vos coureurs.",
      status: "Plan figé au départ",
    },
    {
      href: "/jeu/resultats",
      icon: "result" as const,
      eyebrow: "Vivre",
      title: "Résultats & Live",
      description:
        "Rejoignez les directs de 14 h et 18 h, suivez les écarts et consultez les replays.",
      status: "Directs à 14 h / 18 h",
    },
  ];

  return (
    <section
      className="group relative isolate mt-4 overflow-hidden rounded-2xl border border-white/10 bg-[#0B302B] text-[#FFFDF4] shadow-[0_24px_60px_rgba(7,26,23,0.22)] sm:mt-6"
      aria-labelledby="race-hub-title"
    >
      <CardWatermark url={RACE_HUB_WATERMARK} origin="100% 50%" />
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-white/[0.035] px-4 py-3 sm:gap-3 sm:px-7 sm:py-4">
        <div>
          <p className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#7CCF9C]">
            Centre de course
          </p>
          <h2
            id="race-hub-title"
            className="mt-1 text-lg font-black text-[#FFFDF4] sm:text-xl"
          >
            Planifier puis vibrer
          </h2>
        </div>
        <Link
          href="/jeu/championnats-nationaux"
          prefetchOnIntent
          className="relative z-10 rounded-full border border-[#7CCF9C]/40 bg-[#7CCF9C]/10 px-3 py-1.5 text-[9px] font-black uppercase tracking-[0.1em] text-[#B9E9CD] transition hover:border-[#7CCF9C] hover:bg-[#7CCF9C] hover:text-[#07302A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7CCF9C] sm:px-4 sm:py-2 sm:text-xs sm:tracking-[0.14em]"
        >
          Championnats nationaux
        </Link>
      </header>

      <div className="grid md:grid-cols-3">
        {entries.map((entry, index) => (
          <Link
            key={entry.href}
            href={entry.href}
            prefetchOnIntent
            className={`group relative grid grid-cols-[auto_minmax(0,1fr)] gap-3 p-4 transition hover:bg-white/[0.045] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#42B99A] sm:gap-4 sm:p-5 ${
              index > 0
                ? "border-t border-white/10 md:border-l md:border-t-0"
                : ""
            }`}
          >
            {index > 0 ? (
              <span
                aria-hidden="true"
                className="absolute left-1/2 top-0 h-px w-20 -translate-x-1/2 bg-linear-to-r from-transparent via-[#F2C94C] to-transparent md:left-0 md:top-1/2 md:h-20 md:w-px md:-translate-y-1/2 md:translate-x-0 md:bg-linear-to-b"
              />
            ) : null}
            <span data-site-action-icon className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#42B99A]/15 text-[#9BE0BC] transition group-hover:bg-[#42B99A] group-hover:text-[#07302A] sm:h-12 sm:w-12">
              <ManagementModuleIcon icon={entry.icon} />
            </span>
            <span className="min-w-0">
              <span className="flex flex-wrap items-center justify-between gap-2">
                <span data-site-action-label className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#7CCF9C]">
                  {entry.eyebrow}
                </span>
                {index === 0 ? entry.status : (
                  <span className="rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-bold text-[#BFD1C6]">
                    {entry.status}
                  </span>
                )}
              </span>
              <span className="mt-2 block text-base font-black text-[#FFFDF4] sm:mt-3 sm:text-xl">
                {entry.title}
              </span>
              <span className="mt-2 hidden line-clamp-2 text-xs font-semibold leading-5 text-[#BFD1C6] sm:block">
                {entry.description}
              </span>
              <span data-site-action-label className="mt-2 inline-flex items-center gap-2 text-xs font-extrabold text-[#9BE0BC] sm:mt-3">
                Ouvrir <ArrowRightIcon />
              </span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

async function ObjectivesShortcutDeferred({ summaryPromise, ...props }: {
  summaryPromise: Promise<DashboardObjectiveSummary>;
  dailyRewardAvailable: boolean;
  trophyRewardCount: number;
  unreadTrophyCount: number;
}) {
  const summary = await summaryPromise;
  return <ObjectivesShortcut {...props} totalCount={summary.totalCount} objectiveRewardCount={summary.readyCount} />;
}

function ObjectivesShortcut({
  totalCount,
  objectiveRewardCount,
  dailyRewardAvailable,
  trophyRewardCount,
  unreadTrophyCount,
  pending = false,
}: {
  totalCount: number;
  objectiveRewardCount: number;
  dailyRewardAvailable: boolean;
  trophyRewardCount: number;
  unreadTrophyCount: number;
  pending?: boolean;
}) {
  const hasRewards = objectiveRewardCount > 0;
  const trophyNoticeCount = Math.max(
    trophyRewardCount,
    unreadTrophyCount,
  );
  const hasNewTrophies = trophyNoticeCount > 0;
  const rewardLabel = `${objectiveRewardCount} récompense${objectiveRewardCount > 1 ? "s" : ""} d’objectif à récupérer`;
  const dailyRewardLabel = dailyRewardAvailable
    ? "cadeau quotidien à récupérer"
    : "";
  const trophyLabel = `${trophyNoticeCount} nouveau${trophyNoticeCount > 1 ? "x" : ""} trophée${trophyNoticeCount > 1 ? "s" : ""}`;
  const notices = [
    hasRewards ? rewardLabel : null,
    dailyRewardAvailable ? dailyRewardLabel : null,
    hasNewTrophies ? trophyLabel : null,
  ].filter((notice): notice is string => Boolean(notice));

  return (
    <Link
      aria-busy={pending}
      href={
        pending
          ? "/jeu/objectifs"
          : hasNewTrophies
          ? "/jeu/objectifs?onglet=trophees"
          : trophyRewardCount > 0
          ? "/jeu/objectifs?onglet=trophees#trophee-alpha-tester"
          : dailyRewardAvailable && !hasRewards
            ? "/jeu/objectifs?onglet=quotidiennes"
          : "/jeu/objectifs"
      }
      title={
        notices.length > 0
          ? notices.join(" · ")
          : pending ? "Chargement des récompenses et trophées" : `Consulter les récompenses et trophées (${totalCount} objectifs suivis)`
      }
      className="group relative flex min-w-28 shrink-0 flex-col items-center justify-center gap-1 rounded-2xl border border-[#A67C00]/55 bg-[#F2C94C] px-3 py-2.5 text-[#183F37] shadow-[0_12px_30px_rgba(122,91,9,0.2)] transition hover:-translate-y-0.5 hover:bg-[#FFDB63] hover:shadow-[0_16px_34px_rgba(122,91,9,0.25)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#183F37] sm:min-w-32"
    >
      <span className="relative grid h-8 w-8 place-items-center rounded-lg bg-[#183F37] text-[#F2C94C] transition group-hover:bg-[#0B302B]">
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          className="h-5 w-5"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M8 4h8v5a4 4 0 0 1-8 0V4Z" />
          <path d="M8 6H5v2a4 4 0 0 0 4 4M16 6h3v2a4 4 0 0 1-4 4M12 13v4M9 20h6M10 17h4" />
        </svg>
        {hasRewards || dailyRewardAvailable || hasNewTrophies ? (
          <span className="absolute -right-2 -top-2 flex items-center gap-0.5">
            {hasRewards ? (
              <span className="grid h-5 min-w-5 place-items-center rounded-full border-2 border-[#F2C94C] bg-[#C72F5E] px-1 text-[9px] font-black leading-none text-white">
                {objectiveRewardCount > 9 ? "9+" : objectiveRewardCount}
              </span>
            ) : null}
            {dailyRewardAvailable ? (
              <span
                aria-label="Cadeau quotidien disponible"
                className="grid h-5 w-5 place-items-center rounded-md border-2 border-[#F2C94C] bg-[#7B4CC9] text-white"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 16 16"
                  fill="none"
                  className="h-3 w-3"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M2.5 6.5h11v7h-11zM1.5 4h13v2.5h-13zM8 4v9.5M8 4C6.8 4 5 3.4 5 2.2 5 1.4 5.7 1 6.4 1 7.5 1 8 2.3 8 4ZM8 4c1.2 0 3-.6 3-1.8 0-.8-.7-1.2-1.4-1.2C8.5 1 8 2.3 8 4Z" />
                </svg>
              </span>
            ) : null}
            {hasNewTrophies ? (
              <span className="grid h-5 min-w-5 place-items-center rounded-full border-2 border-[#F2C94C] bg-[#2F6EC7] px-1 text-[9px] font-black leading-none text-white">
                {trophyNoticeCount > 9 ? "9+" : trophyNoticeCount}
              </span>
            ) : null}
          </span>
        ) : null}
      </span>
      <span className="text-xs font-black text-[#183F37]">Récompenses</span>
      <span className="text-[9px] font-extrabold leading-none text-[#594408]">
        {notices.length > 1
          ? "Plusieurs nouveautés"
          : hasRewards
            ? "Objectif à récupérer"
            : dailyRewardAvailable
              ? "Cadeau quotidien"
              : hasNewTrophies
                ? "Nouveau trophée"
                : pending ? "Chargement…" : "Objectifs & trophées"}
      </span>
    </Link>
  );
}

function JerseyShortcut() {
  return (
    <Link
      href="/jeu/maillot"
      title="Modifier le maillot amateur"
      className="group flex min-w-20 shrink-0 flex-col items-center justify-center gap-1.5 rounded-2xl border border-[#315B3E]/15 bg-white/75 px-3 py-2.5 text-[#176951] shadow-[0_12px_30px_rgba(19,60,46,0.08)] backdrop-blur transition hover:-translate-y-0.5 hover:border-[#278B70]/35 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#278B70] sm:min-w-24"
    >
      <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#DDF3E7] transition group-hover:bg-[#176951] group-hover:text-white">
        <ManagementModuleIcon icon="jersey" />
      </span>
      <span className="text-xs font-black text-[#183F37]">Maillot</span>
    </Link>
  );
}

function ManagementModuleCard({
  href,
  icon,
  title,
  status,
  alertCount = 0,
  description,
  tutorialId,
}: {
  href?: string;
  icon: ManagementModuleIcon;
  title: string;
  status: string;
  alertCount?: number;
  description: string;
  tutorialId?: string;
}) {
  const className = `group relative isolate block min-w-0 overflow-hidden rounded-xl border bg-[#0B302B] p-3 text-[#FFFDF4] shadow-[0_16px_38px_rgba(7,26,23,0.16)] transition hover:-translate-y-0.5 hover:shadow-[0_20px_46px_rgba(7,26,23,0.22)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#42B99A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#EAF5F3] sm:rounded-2xl sm:p-4 ${
    alertCount > 0 ? "border-[#F06A62]/70" : "border-white/10"
  }`;

  const watermarkUrl = MODULE_WATERMARKS[icon];

  const content = (
    <>
      {watermarkUrl ? <CardWatermark url={watermarkUrl} /> : null}
      {alertCount > 0 ? (
        <span
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-1 bg-[#F06A62]"
        />
      ) : null}

      <div className="flex items-start justify-between gap-2 sm:gap-4">
        <span data-site-action-icon className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#42B99A]/15 text-[#9BE0BC] transition group-hover:bg-[#42B99A] group-hover:text-[#07302A] sm:h-10 sm:w-10 sm:rounded-xl">
          <ManagementModuleIcon icon={icon} />
        </span>

        <span
          className={`max-w-[6.5rem] truncate rounded-full px-2 py-1 text-[9px] font-bold sm:max-w-[8rem] sm:px-2.5 sm:text-[10px] ${
            alertCount > 0
              ? "bg-[#F06A62]/20 text-[#FFB1AA]"
              : "bg-white/10 text-[#BFD1C6]"
          }`}
        >
          {alertCount > 0
            ? `${alertCount > 9 ? "9+" : alertCount} rapport${alertCount > 1 ? "s" : ""}`
            : status}
        </span>
      </div>

      <h2 className="mt-3 text-sm font-black leading-5 text-white sm:text-base">{title}</h2>

      <p className="mt-2 hidden line-clamp-2 whitespace-pre-line text-xs font-semibold leading-5 text-[#BFD1C6] sm:block">
        {description}
      </p>

      {href ? (
        <span data-site-action-label className="mt-2 inline-flex items-center gap-1 text-[10px] font-extrabold text-[#9BE0BC] sm:mt-3 sm:gap-2 sm:text-xs">
          Ouvrir
          <ArrowRightIcon />
        </span>
      ) : null}
    </>
  );

  if (href) {
    return (
      <Link
        href={href}
        prefetchOnIntent
        data-tutorial-id={tutorialId}
        data-christmas-office-card
        className={className}
      >
        {content}
      </Link>
    );
  }

  return (
    <article data-tutorial-id={tutorialId} data-christmas-office-card className={className}>
      {content}
    </article>
  );
}

function ArrowRightIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 10h12" />
      <path d="m11 5 5 5-5 5" />
    </svg>
  );
}

function CountryFlag({
  isoAlpha2,
  countryName,
}: {
  isoAlpha2: string;
  countryName: string;
}) {
  const normalizedCode = isoAlpha2.trim().toLowerCase();

  if (!/^[a-z]{2}$/.test(normalizedCode)) {
    return (
      <span role="img" aria-label={`Drapeau : ${countryName}`}>
        🏳️
      </span>
    );
  }

  return (
    <span
      role="img"
      aria-label={`Drapeau : ${countryName}`}
      className={[
        "fi",
        `fi-${normalizedCode}`,
        "shrink-0 overflow-hidden rounded-sm text-2xl shadow-sm",
      ].join(" ")}
    />
  );
}

function PrivacyIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      className="h-4 w-4 shrink-0"
      stroke="currentColor"
      strokeWidth="1.8"
    >
      <rect x="4" y="8" width="12" height="9" rx="2" />

      <path d="M7 8V6a3 3 0 0 1 6 0v2" />
    </svg>
  );
}

function EditIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      className="h-4 w-4"
      stroke="currentColor"
      strokeWidth="1.8"
    >
      <path d="m13.5 3.5 3 3" />
      <path d="m4 13 9.5-9.5 3 3L7 16H4v-3Z" />
    </svg>
  );
}

function ProfileErrorMessage() {
  return (
    <div className="mt-8 rounded-xl border border-red-300 bg-red-50 px-5 py-4 text-sm font-semibold text-red-800">
      Votre compte est bien connecté, mais votre profil de Directeur Sportif n’a
      pas pu être récupéré.
    </div>
  );
}

function TeamSponsorIdentityWarning({ message }: { message: string }) {
  return (
    <div className="mt-8 rounded-xl border border-amber-300 bg-amber-50 px-5 py-4 text-sm font-semibold text-amber-900">
      Le bureau reste disponible, mais l’identité commerciale de l’équipe n’a
      pas pu être chargée.
      <span className="mt-1 block text-xs font-medium">{message}</span>
    </div>
  );
}

function ManagementModuleIcon({ icon }: { icon: ManagementModuleIcon }) {
  const paths: Record<ManagementModuleIcon, React.ReactNode> = {
    riders: (
      <>
        <circle cx="8" cy="8" r="3" />

        <circle cx="17" cy="9" r="2.5" />

        <path d="M2.5 20c.5-4.5 2.5-7 5.5-7s5 2.5 5.5 7" />

        <path d="M14 14c3.5-.3 5.5 1.7 6 5" />
      </>
    ),

    sponsor: (
      <>
        <path d="M4 7h16v12H4z" />
        <path d="M8 7V4h8v3" />
        <path d="M4 12h16" />
      </>
    ),

    training: (
      <>
        <path d="M5 7v10M19 7v10" />
        <path d="M2 9v6M22 9v6" />
        <path d="M5 12h14" />
      </>
    ),

    calendar: (
      <>
        <rect x="3" y="5" width="18" height="16" rx="2" />

        <path d="M7 3v4M17 3v4M3 10h18" />

        <path d="M8 14h3M13 14h3M8 17h3" />
      </>
    ),

    strategy: (
      <>
        <path d="M4 5h16M7 5v14M17 5v14M4 19h16" />
        <circle cx="7" cy="10" r="2" />
        <circle cx="17" cy="14" r="2" />
        <path d="M9 10h4l2 4" />
      </>
    ),

    result: (
      <>
        <path d="M5 20V10h4v10" />
        <path d="M10 20V4h4v16" />
        <path d="M15 20v-7h4v7" />
      </>
    ),

    academy: (
      <>
        <path d="m3 10 9-5 9 5-9 5-9-5Z" />

        <path d="M7 13v4c3 2 7 2 10 0v-4" />

        <path d="M21 10v6" />
      </>
    ),

    medical: (
      <path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6V3Z" />
    ),

    transfer: (
      <>
        <path d="M4 7h13" />
        <path d="m14 4 3 3-3 3" />
        <path d="M20 17H7" />
        <path d="m10 14-3 3 3 3" />
      </>
    ),

    finance: (
      <>
        <path d="M4 7h16M4 12h16M4 17h16" />
        <path d="M8 4v16M16 4v16" />
      </>
    ),

    ranking: (
      <>
        <path d="M5 20V10h4v10" />
        <path d="M10 20V4h4v16" />
        <path d="M15 20v-7h4v7" />
        <path d="M3 20h18" />
      </>
    ),

    equipment: (
      <>
        <circle cx="7" cy="17" r="3" />
        <circle cx="17" cy="17" r="3" />
        <path d="M7 17 11 8h4l2 9M9 13h7M11 8 9 5h4" />
      </>
    ),

    jersey: (
      <>
        <path d="m8 4-5 3 2 5 3-2v10h8V10l3 2 2-5-5-3-2 3h-4L8 4Z" />
        <path d="M10 7v13M14 7v13M8 13h8" />
      </>
    ),

    staff: (
      <>
        <circle cx="9" cy="8" r="3" />
        <circle cx="17" cy="9" r="2.5" />
        <path d="M3 20c.5-4.5 2.5-7 6-7s5.5 2.5 6 7" />
        <path d="M14 14c4-.3 6.5 1.7 7 5" />
        <path d="M19 3v4M17 5h4" />
      </>
    ),

    infrastructure: (
      <>
        <path d="M3 21h18M5 21V9l7-5 7 5v12" />
        <path d="M9 21v-6h6v6M8 11h2M14 11h2" />
      </>
    ),

    fanclub: (
      <>
        <path d="M4 14V6l12-3v14L4 14Z" />
        <path d="M8 15v4a2 2 0 0 1-4 0v-5" />
        <path d="M17 8.5c2 .8 3 2 3 3.5s-1 2.7-3 3.5" />
      </>
    ),
  };

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-6 w-6"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths[icon]}
    </svg>
  );
}

function formatRiderCount(value: number): string {
  return `${value} coureur${value === 1 ? "" : "s"}`;
}

function getInitials(value: string): string {
  const initials = value
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");

  return initials || "DS";
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return "Une erreur inattendue est survenue.";
}

async function loadDashboardValue<T>(
  promise: PromiseLike<T>,
  fallback: T,
  errorMessage: string,
): Promise<T> {
  try {
    return await promise;
  } catch (error) {
    console.error(errorMessage, error);
    return fallback;
  }
}

function formatDashboardCurrency(value: number, currency: string): string {
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(value);
}
