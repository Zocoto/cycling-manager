import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { CSSProperties } from "react";

import { BackToOfficeLink } from "@/components/game/back-to-office-link";
import { FanClub } from "@/components/game/fan-club";
import { GameHeader } from "@/components/game/game-header";
import { getFanClubLiveData } from "@/services/fan-club-data";
import { createTeamProfileTheme } from "@/lib/game/team-profile-theme";
import { getAuthenticatedUser } from "@/lib/supabase/authenticated-user";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getTeamFanClubBuildings } from "@/services/fan-club-buildings";
import { getFanClubInternationalTrips, getFanClubManagementState } from "@/services/fan-club-management";
import { getGameHeaderData } from "@/services/game-header-data";
import { isClubShopSpecializationCode } from "@/lib/game/club-shop-specialization";

export const metadata: Metadata = {
  title: "Fan Club",
  description: "Gérez les supporters, les déplacements et la boutique du club.",
};

export default async function FanClubPage({
  searchParams,
}: {
  searchParams: Promise<{ onglet?: string | string[] }>;
}) {
  const query = await searchParams;
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authenticationError,
  } = await getAuthenticatedUser(supabase);

  if (authenticationError || !user) {
    redirect("/connexion");
  }

  const headerData = await getGameHeaderData(supabase, user.id);
  if (!headerData.teamId) {
    redirect("/jeu");
  }

  const buildings = await getTeamFanClubBuildings(supabase, headerData.teamId);
  if (buildings.headquartersLevel < 1) {
    redirect("/jeu");
  }
  const shopSpecializationResult = await supabase.rpc(
    "get_team_infrastructure_specialization",
    {
      p_team_id: headerData.teamId,
      p_infrastructure_code: "club_shop",
    },
  );
  if (shopSpecializationResult.error) {
    throw new Error(
      `Impossible de charger l’orientation de la boutique : ${shopSpecializationResult.error.message}`,
    );
  }
  const shopSpecializationCode = isClubShopSpecializationCode(
    shopSpecializationResult.data,
  )
    ? shopSpecializationResult.data
    : null;
  const shopSpecialization = shopSpecializationCode
    ? {
        code: shopSpecializationCode,
        infrastructureLevel: buildings.shopLevel,
      }
    : null;
  const liveData = await getFanClubLiveData({
    supabase,
  });
  if (!liveData) {
    redirect("/jeu");
  }
  const [management, internationalTrips] = await Promise.all([
    getFanClubManagementState({ supabase, teamId: headerData.teamId, shopSpecialization }),
    query.onglet === "deplacements" && (liveData.gameYear ?? 0) >= 6
      ? getFanClubInternationalTrips(supabase)
      : undefined,
  ]);
  const theme = createTeamProfileTheme(
    headerData.teamSponsorIdentity?.sponsor.colors ?? {
      primary: "#176951",
      secondary: "#278B70",
      accent: "#F2C94C",
      background: "#F5FAF7",
      text: "#183F37",
    },
  );
  const themeStyle = {
    "--fan-primary": theme.primary,
    "--fan-secondary": theme.secondary,
    "--fan-accent": theme.accent,
    "--fan-surface": theme.surface,
    "--fan-soft": theme.soft,
    "--fan-ink": theme.ink,
    "--fan-muted": theme.muted,
    "--fan-line": theme.line,
    "--fan-shadow": theme.shadow,
    background: `radial-gradient(circle at 12% 0%, ${theme.soft} 0, transparent 34rem), ${theme.surface}`,
  } as CSSProperties;
  return (
    <main className="min-h-screen text-[var(--fan-ink)]" style={themeStyle}>
      <GameHeader
        simulatorEmail={user.email}
        displayName={headerData.displayName}
        sponsor={headerData.teamSponsorVisual}
        maxWidth="wide"
      />

      <section className="mx-auto max-w-[1500px] px-3 py-5 sm:px-8 sm:py-8">
        <BackToOfficeLink />
        <FanClub
          headquartersLevel={buildings.headquartersLevel}
          shopLevel={buildings.shopLevel}
          data={liveData}
          management={{ ...management, internationalTrips }}
          sponsorIdentity={headerData.teamSponsorIdentity}
          initialTab={
            query.onglet === "magasin" && buildings.shopLevel > 0
              ? "store"
              : query.onglet === "deplacements" ? "travel"
              : "overview"
          }
        />
      </section>
    </main>
  );
}
