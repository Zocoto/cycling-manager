import "flag-icons/css/flag-icons.min.css";
import "./mobile.css";

import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { after, connection } from "next/server";

import { GameHeaderIndicatorsProvider } from "@/components/game/game-header-indicators-provider";
import { FinancialRiskWarningProvider } from "@/components/game/financial-risk-warning-provider";
import { GamePresenceHeartbeat } from "@/components/game/game-presence-heartbeat";
import { GameRouteLoading } from "@/components/game/game-route-loading";
import {
  TutorialProvider,
  type TutorialProviderBootstrap,
} from "@/components/tutorial/tutorial-provider";
import { TutorialCenterLauncher } from "@/components/tutorial/tutorial-center-launcher";
import { canAccessCyclocross } from "@/lib/game/cyclocross-access";
import type { PrivateRaceLink } from "@/lib/game/game-navigation";
import { getAuthenticatedUser } from "@/lib/supabase/authenticated-user";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  ONBOARDING_TUTORIAL_KEY,
  shouldAutoStartOnboarding,
} from "@/lib/tutorial/onboarding";
import { getAuthenticatedTutorialOnboardingState } from "@/lib/tutorial/onboarding-state";
import { listAuthenticatedTutorialProgress } from "@/lib/tutorial/progress";

type SupabaseServerClient = Awaited<
  ReturnType<typeof createSupabaseServerClient>
>;

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
    googleBot: {
      index: false,
      follow: false,
    },
  },
};

async function settleGameEntryStaffReputation(
  supabase: SupabaseServerClient,
): Promise<void> {
  const dailyReputation = await supabase.rpc("settle_current_team_staff_daily_reputation");

  if (dailyReputation.error) {
    console.error(
      "Impossible d’actualiser la réputation quotidienne du staff.",
      dailyReputation.error,
    );
  }
}

async function recordGameEntryAttendance(supabasePromise: Promise<SupabaseServerClient>) {
  try {
    const supabase = await supabasePromise;
    const { error } = await supabase.rpc("record_current_sporting_director_attendance");
    if (error) throw error;
  } catch (error) {
    console.error(
      "Impossible d’enregistrer la présence quotidienne du Directeur Sportif.",
      error,
    );
  }
}

async function loadTutorialBootstrap(supabasePromise: Promise<SupabaseServerClient>): Promise<TutorialProviderBootstrap> {
  try {
    const supabase = await supabasePromise;

    after(() => settleGameEntryStaffReputation(supabase));

    const [progress, onboardingState] = await Promise.all([
      listAuthenticatedTutorialProgress(supabase),
      getAuthenticatedTutorialOnboardingState(supabase),
    ]);

    const onboardingProgress =
      progress.find(
        (row) => row.tutorial_key === ONBOARDING_TUTORIAL_KEY,
      ) ?? null;

    return {
      progress,
      autoStartTutorialKeys: shouldAutoStartOnboarding({
        state: onboardingState,
        progress: onboardingProgress,
      })
        ? [ONBOARDING_TUTORIAL_KEY]
        : [],
    };
  } catch (error) {
    console.error(
      "Impossible de charger le démarrage des didacticiels.",
      error,
    );

    return {
      progress: [],
      autoStartTutorialKeys: [],
    };
  }
}

async function loadPrivateRaceLink(supabasePromise: Promise<SupabaseServerClient>): Promise<PrivateRaceLink | null> {
  try {
    const { data: { user }, error } = await getAuthenticatedUser(await supabasePromise);
    if (error || !canAccessCyclocross(user?.id)) return null;
    return { href: "/jeu/cyclocross", fr: "Cyclocross · Test privé", en: "Cyclocross · Private test" };
  } catch {
    return null;
  }
}

async function GameRuntime({ children }: { children: ReactNode }) {
  await connection();
  const supabasePromise = createSupabaseServerClient();
  const attendanceReady = recordGameEntryAttendance(supabasePromise);
  const tutorialBootstrapPromise = loadTutorialBootstrap(supabasePromise);

  return (
    <TutorialProvider bootstrapPromise={tutorialBootstrapPromise}>
      <GameHeaderIndicatorsProvider attendanceReady={attendanceReady} privateRace={loadPrivateRaceLink(supabasePromise)}>
        <FinancialRiskWarningProvider>
          <GamePresenceHeartbeat />
          <div className="game-shell">
            {children}
            <TutorialCenterLauncher />
          </div>
        </FinancialRiskWarningProvider>
      </GameHeaderIndicatorsProvider>
    </TutorialProvider>
  );
}

export default function GameLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <Suspense fallback={<GameRouteLoading />}>
        <GameRuntime>{children}</GameRuntime>
      </Suspense>
    </>
  );
}
