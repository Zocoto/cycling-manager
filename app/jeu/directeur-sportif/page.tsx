import { createClient } from "@supabase/supabase-js";
import type { Metadata } from "next";
import Link from "@/components/ui/app-link";
import { redirect } from "next/navigation";

import { getAuthenticatedUser } from "@/lib/supabase/authenticated-user";
import { GALA_GOLD_TROPHY_KEYS, GALA_MC_TROPHY_KEY } from "@/lib/game/season-five-gala-awards";
import {
  AMBULANCIER_TROPHY_KEY,
  EMERGENCY_DOCTOR_TROPHY_KEY,
} from "@/lib/game/medical-trophies";

import { BackToOfficeLink } from "@/components/game/back-to-office-link";
import {
  DirectorSeasonAwardShelf,
  type DirectorSeasonAward,
} from "@/components/game/director-season-award-shelf";
import { GameHeader } from "../../../components/game/game-header";
import { AmateurTeamCreationForm } from "../../../components/game/amateur-team-creation-form";
import { DeleteSportingDirectorAccount } from "../../../components/game/delete-sporting-director-account";
import { SponsorLogo } from "../../../components/game/sponsor-logo";
import { SportingDirectorAvatar } from "../../../components/game/sporting-director-avatar";
import {
  EL_PRESIDENTE_TROPHY_KEY,
  INVETERATE_PLAYER_TROPHY_KEY,
  NIGHT_AUCTION_TROPHY_KEY,
} from "@/lib/game/achievement-trophies";
import type { CountryOption } from "../../../components/game/country-select";
import { PATRIOT_TROPHY_KEY } from "@/lib/game/patriot-achievement";
import { SportingDirectorProfileForm } from "../../../components/game/sporting-director-profile-form";
import { SportingDirectorReputation } from "../../../components/game/sporting-director-reputation";
import { TeamJerseyPreview } from "../../../components/game/team-jersey-preview";
import { DEFAULT_AMATEUR_JERSEY } from "../../../lib/amateur-team";
import { getPublicSiteUrl } from "../../../lib/auth/public-site-url";
import { createSupabaseServerClient } from "../../../lib/supabase/server";
import { getCurrentReferralOverview } from "../../../services/referrals";
import { getOnboardingCountryDirectorCounts } from "@/services/onboarding-country-counts";
import { getChristmasAvatarWardrobe } from "@/services/christmas-avatar-wardrobe";
import { getHalloweenAvatarWardrobe } from "@/services/halloween-avatar-wardrobe";
import { getSportingDirectorSeasonAwards } from "../../../services/season-awards";
import { getSportingDirectorReputationBreakdown } from "../../../services/sporting-director-reputation";
import {
  getTeamAmateurIdentityForAuthUser,
  type TeamAmateurIdentity,
} from "../../../services/team-amateur-identity";
import {
  getActiveTeamSponsorIdentityForAuthUser,
  type TeamSponsorIdentity,
} from "../../../services/team-sponsor-identity";

export const metadata: Metadata = {
  title: "Profil du Directeur Sportif",
  description:
    "Complétez votre profil de Directeur Sportif dans Cyclostratège.",
};

type SportingDirectorProfile = {
  id: string;
  username: string;
  display_name: string;
  country_id: string | null;
  avatar_key: string | null;
  avatar_frame_key: "alpha_tester" | null;
  reputation_points: number;
  is_email_visible: boolean;
  created_at: string;
};

type CountryRow = {
  id: string;
  name: string;
  iso_alpha2: string;
};

export default async function SportingDirectorProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ editer?: string | string[] }>;
}) {
  const openAvatarEditor = (await searchParams).editer === "avatar";
  const supabase =
    await createSupabaseServerClient();

  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL;

  const supabasePublishableKey =
    process.env
      .NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (
    !supabaseUrl ||
    !supabasePublishableKey
  ) {
    throw new Error(
      "Les variables Supabase nécessaires sont manquantes."
    );
  }

  const publicSupabase = createClient(
    supabaseUrl,
    supabasePublishableKey,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    }
  );

  const {
    data: { user },
    error: authenticationError,
  } = await getAuthenticatedUser(supabase);

  if (authenticationError || !user) {
    redirect("/connexion");
  }

  const [profileResult, countriesResult, referralOverview, halloweenWardrobe, christmasWardrobe] =
    await Promise.all([
      supabase
        .from("sporting_directors")
        .select(
          `
            id,
            username,
            display_name,
            country_id,
            avatar_key,
            avatar_frame_key,
            reputation_points,
            is_email_visible,
            created_at
          `
        )
        .eq("auth_user_id", user.id)
        .maybeSingle<SportingDirectorProfile>(),

      publicSupabase
        .from("countries")
        .select(
          `
            id,
            name,
            iso_alpha2
          `
        )
        .eq("is_active", true)
        .order("name", {
          ascending: true,
        }),
      getCurrentReferralOverview(supabase, getPublicSiteUrl() ?? "").catch(
        () => null,
      ),
      getHalloweenAvatarWardrobe(user.id),
      getChristmasAvatarWardrobe(user.id),
    ]);

  let teamSponsorIdentity:
    TeamSponsorIdentity | null = null;

  let teamSponsorIdentityError:
    string | null = null;

  try {
    teamSponsorIdentity =
      await getActiveTeamSponsorIdentityForAuthUser(
        user.id
      );
  } catch (error) {
    console.error(
      "Impossible de récupérer l’identité commerciale de l’équipe :",
      error
    );

    teamSponsorIdentityError =
      getErrorMessage(error);
  }

  let teamAmateurIdentity: TeamAmateurIdentity | null = null;

  try {
    teamAmateurIdentity =
      await getTeamAmateurIdentityForAuthUser(user.id);
  } catch (error) {
    console.error(
      "Impossible de récupérer l’identité amateur de l’équipe :",
      error
    );
  }

  const sportingDirector =
    profileResult.data;
  const reputationBreakdown = sportingDirector
    ? await getSportingDirectorReputationBreakdown(
        supabase,
        sportingDirector.id,
        sportingDirector.reputation_points,
      ).catch((error: unknown) => {
        console.error("Impossible de charger le détail de réputation :", error);
        return null;
      })
    : null;

  const [
    careerTrophiesResult,
    assiduTrophyResult,
    sponsorAmbassadorTrophyResult,
  ] = sportingDirector
    ? await Promise.all([
        supabase
          .from("sporting_director_trophies")
          .select("trophy_key")
          .eq("sporting_director_id", sportingDirector.id)
          .in("trophy_key", [
            "alpha_tester",
            "journey_shopkeeper",
            "journey_mentor",
            "journey_homegrown",
            PATRIOT_TROPHY_KEY,
            "virage_cache",
            AMBULANCIER_TROPHY_KEY,
            EMERGENCY_DOCTOR_TROPHY_KEY,
            INVETERATE_PLAYER_TROPHY_KEY,
            NIGHT_AUCTION_TROPHY_KEY,
            EL_PRESIDENTE_TROPHY_KEY,
            GALA_MC_TROPHY_KEY,
            ...GALA_GOLD_TROPHY_KEYS,
          ])
          .not("claimed_at", "is", null)
          .returns<Array<{ trophy_key: string }>>(),
        supabase
          .from("sporting_director_attendance_trophies")
          .select("id")
          .eq("sporting_director_id", sportingDirector.id)
          .limit(1)
          .maybeSingle<{ id: string }>(),
        supabase
          .from("sporting_director_sponsor_trophies")
          .select("id")
          .eq("sporting_director_id", sportingDirector.id)
          .limit(1)
          .maybeSingle<{ id: string }>(),
      ])
    : [
        { data: [], error: null },
        { data: null, error: null },
        { data: null, error: null },
      ];

  if (careerTrophiesResult.error) {
    console.error(
      "Impossible de vérifier les trophées de carrière :",
      careerTrophiesResult.error,
    );
  }

  if (assiduTrophyResult.error) {
    console.error(
      "Impossible de vérifier le trophée Assidu :",
      assiduTrophyResult.error,
    );
  }

  if (sponsorAmbassadorTrophyResult.error) {
    console.error(
      "Impossible de vérifier le trophée Ambassadeur exemplaire :",
      sponsorAmbassadorTrophyResult.error,
    );
  }

  const careerTrophyKeys = new Set(
    (careerTrophiesResult.data ?? []).map((trophy) => trophy.trophy_key),
  );
  const hasAlphaTesterTrophy = careerTrophyKeys.has("alpha_tester");
  const hasAssiduTrophy = Boolean(assiduTrophyResult.data);
  const hasHiddenSwitchbackTrophy = careerTrophyKeys.has("virage_cache");
  const hasAmbulancierTrophy = careerTrophyKeys.has(AMBULANCIER_TROPHY_KEY);
  const hasEmergencyDoctorTrophy = careerTrophyKeys.has(
    EMERGENCY_DOCTOR_TROPHY_KEY,
  );
  const hasInveteratePlayerTrophy = careerTrophyKeys.has(
    INVETERATE_PLAYER_TROPHY_KEY,
  );
  const hasNightAuctionTrophy = careerTrophyKeys.has(
    NIGHT_AUCTION_TROPHY_KEY,
  );
  const hasElPresidenteTrophy = careerTrophyKeys.has(
    EL_PRESIDENTE_TROPHY_KEY,
  );
  const hasSponsorAmbassadorTrophy = Boolean(
    sponsorAmbassadorTrophyResult.data,
  );

  const directorSeasonAwards = sportingDirector
    ? await getSportingDirectorSeasonAwards(supabase, sportingDirector.id).catch(
        (error) => {
          console.error(
            "Impossible de charger les awards de fin de saison :",
            error,
          );
          return [];
        },
      )
    : [];

  if (
    profileResult.error ||
    !sportingDirector
  ) {
    console.error(
      "Impossible de récupérer le profil du Directeur Sportif :",
      profileResult.error
    );
  }

  if (countriesResult.error) {
    console.error(
      "Impossible de récupérer le référentiel des pays :",
      countriesResult.error
    );
  }

  const directorCounts = sportingDirector &&
    (!sportingDirector.country_id || !teamAmateurIdentity?.isConfigured)
    ? await getOnboardingCountryDirectorCounts()
    : null;

  const countries: CountryOption[] = (
    (countriesResult.data ?? []) as CountryRow[]
  ).map((country) => ({
    id: country.id,
    name: country.name,
    isoAlpha2: country.iso_alpha2,
    directorCount: directorCounts?.[country.id],
  }));

  const selectedCountry =
    countries.find(
      (country) =>
        country.id ===
        sportingDirector?.country_id
    ) ?? null;

  const displayName =
    sportingDirector?.display_name ??
    sportingDirector?.username ??
    "Directeur Sportif";

  const isProfileComplete = Boolean(
    sportingDirector?.country_id && sportingDirector?.avatar_key
  );

  return (
    <main className="min-h-screen text-[#082A2A]">
      <GameHeader
        simulatorEmail={user.email}
        displayName={displayName}
        sponsor={teamSponsorIdentity?.sponsor ?? null}
      />

      <section className="relative overflow-hidden">
        <div className="relative mx-auto max-w-7xl px-5 py-10 sm:px-8 sm:py-14">
          <BackToOfficeLink />

          <header
            data-tutorial-id="profile-page-introduction"
            className="mt-8 max-w-3xl"
          >
            <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#278B70]">
              Directeur Sportif
            </p>

            <h1 className="mt-4 text-4xl font-black tracking-[-0.04em] sm:text-5xl">
              Gérer votre profil
            </h1>

            <p className="mt-5 max-w-2xl text-lg leading-8 text-[#48665F]">
              Définissez votre identité de Directeur
              Sportif et consultez votre progression
              dans l’univers de Cyclostratège.
            </p>
          </header>

          {teamSponsorIdentityError ? (
            <TeamSponsorIdentityWarning
              message={teamSponsorIdentityError}
            />
          ) : null}

          {!sportingDirector ? (
            <ProfileUnavailableMessage />
          ) : (
            <div className="mt-10 space-y-6">
              <article
                data-tutorial-id="profile-form-section"
                className="rounded-2xl border border-[#315B3E]/20 bg-white p-6 shadow-[0_18px_45px_rgba(19,60,46,0.1)] sm:p-8"
              >
                <div className="border-b border-[#315B3E]/10 pb-4">
                  <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#278B70]">
                    Votre identité
                  </p>
                </div>

                <section className="mt-7 rounded-xl border border-[#315B3E]/15 bg-[#F5F9F7] p-5 sm:p-6">
                  <SportingDirectorReputation
                    reputationPoints={
                      sportingDirector.reputation_points
                    }
                    breakdown={reputationBreakdown}
                  />
                </section>

                <div className="mt-8">
                  <SportingDirectorProfileForm
                    openAvatarEditor={openAvatarEditor}
                    halloweenWardrobe={halloweenWardrobe}
                    christmasWardrobe={christmasWardrobe}
                    countries={countries}
                    initialDisplayName={
                      sportingDirector.display_name
                    }
                    initialCountryId={
                      sportingDirector.country_id
                    }
                    initialAvatarKey={
                      sportingDirector.avatar_key
                    }
                    initialAvatarFrameKey={
                      sportingDirector.avatar_frame_key
                    }
                    hasAlphaTesterTrophy={hasAlphaTesterTrophy}
                    hasAssiduTrophy={hasAssiduTrophy}
                    hasHiddenSwitchbackTrophy={hasHiddenSwitchbackTrophy}
                    initialIsEmailVisible={
                      sportingDirector.is_email_visible
                    }
                    patronOutfitUnlocked={
                      referralOverview?.patronOutfitUnlocked ?? false
                    }
                    patronHatUnlocked={
                      referralOverview?.patronHatUnlocked ?? false
                    }
                    sponsorAmbassadorOutfitUnlocked={
                      hasSponsorAmbassadorTrophy
                    }
                    ambulancierOutfitUnlocked={hasAmbulancierTrophy}
                    emergencyDoctorOutfitUnlocked={hasEmergencyDoctorTrophy}
                    inveteratePlayerOutfitUnlocked={
                      hasInveteratePlayerTrophy
                    }
                    nightAuctionSkinUnlocked={hasNightAuctionTrophy}
                    elPresidenteOutfitUnlocked={hasElPresidenteTrophy}
                    galaFrameUnlocked={GALA_GOLD_TROPHY_KEYS.some(key => careerTrophyKeys.has(key))}
                    galaMicrophoneUnlocked={careerTrophyKeys.has(GALA_MC_TROPHY_KEY)}
                    nationalFlagCountryCode={careerTrophyKeys.has(PATRIOT_TROPHY_KEY) ? selectedCountry?.isoAlpha2 : null}
                    unlockedCareerOutfits={[
                      ...(careerTrophyKeys.has("journey_shopkeeper") ? ["career-shopkeeper"] : []),
                      ...(careerTrophyKeys.has("journey_mentor") ? ["career-mentor"] : []),
                      ...(careerTrophyKeys.has("journey_homegrown") ? ["career-homegrown"] : []),
                    ]}
                  />
                </div>
              </article>

              <div
                data-tutorial-id="team-foundation-area"
                className="space-y-6"
              >
                {isProfileComplete &&
                !teamAmateurIdentity?.isConfigured ? (
                  <article className="rounded-2xl border border-[#315B3E]/20 bg-white p-6 shadow-[0_18px_45px_rgba(19,60,46,0.1)] sm:p-8">
                    <div
                      data-tutorial-id="team-foundation-mobile"
                      className="border-b border-[#315B3E]/10 pb-6"
                    >
                      <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#278B70]">
                        Étape 2 · Fondation
                      </p>
                      <h2 className="mt-2 text-2xl font-black">
                        Créer votre équipe amateur
                      </h2>
                      <p className="mt-3 max-w-3xl leading-7 text-[#60756E]">
                        Choisissez une identité propre à l’équipe. Son pays
                        peut être différent de votre nationalité et servira à
                        générer vos sept premiers coureurs.
                      </p>
                    </div>

                    <div className="mt-8">
                      <AmateurTeamCreationForm
                        countries={countries}
                        initialCountryId={
                          teamAmateurIdentity?.homeCountryId ?? null
                        }
                        initialTeamName={
                          teamAmateurIdentity?.amateurName ?? null
                        }
                        existingTeam={Boolean(teamAmateurIdentity)}
                      />
                    </div>
                  </article>
                ) : null}

                <ProfileSummaryCard
                  displayName={displayName}
                  username={
                    sportingDirector.username
                  }
                  email={user.email ?? null}
                  isEmailVisible={
                    Boolean(sportingDirector.country_id) &&
                    sportingDirector.is_email_visible
                  }
                  selectedCountry={
                    selectedCountry
                  }
                  avatarKey={
                    sportingDirector.avatar_key
                  }
                  avatarFrameKey={
                    sportingDirector.avatar_frame_key
                  }
                  reputationPoints={
                    sportingDirector.reputation_points
                  }
                  teamSponsorIdentity={
                    teamSponsorIdentity
                  }
                  teamAmateurIdentity={teamAmateurIdentity}
                  seasonAwards={directorSeasonAwards}
                />
              </div>

              <DeleteSportingDirectorAccount
                displayName={displayName}
                teamName={
                  teamSponsorIdentity?.teamName ??
                  teamAmateurIdentity?.amateurName ??
                  "Votre équipe amateur"
                }
              />
            </div>
          )}
        </div>
      </section>
    </main>
  );
}

function ProfileSummaryCard({
  displayName,
  username,
  email,
  isEmailVisible,
  selectedCountry,
  avatarKey,
  avatarFrameKey,
  reputationPoints,
  teamSponsorIdentity,
  teamAmateurIdentity,
  seasonAwards,
}: {
  displayName: string;
  username: string;
  email: string | null;
  isEmailVisible: boolean;
  selectedCountry: CountryOption | null;
  avatarKey: string | null;
  avatarFrameKey: "alpha_tester" | null;
  reputationPoints: number;
  teamSponsorIdentity:
    TeamSponsorIdentity | null;
  teamAmateurIdentity:
    TeamAmateurIdentity | null;
  seasonAwards: DirectorSeasonAward[];
}) {
  return (
    <article className="rounded-2xl border border-[#315B3E]/20 bg-[#0B302B] p-6 text-[#FFFDF4] shadow-[0_20px_50px_rgba(7,26,23,0.18)] sm:p-8">
      <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#7CCF9C]">
        Aperçu du profil
      </p>

      <div className="mt-5 hidden md:grid md:grid-cols-[minmax(0,1fr)_150px_330px] md:items-center md:gap-7">
        <SportingDirectorIdentity
          displayName={displayName}
          username={username}
          email={email}
          isEmailVisible={isEmailVisible}
          selectedCountry={selectedCountry}
          avatarKey={avatarKey}
          avatarFrameKey={avatarFrameKey}
          seasonAwards={seasonAwards}
        />

        <div className="flex flex-col items-center justify-center gap-3">
          <TeamJerseyPreview
            amateurJersey={
              teamAmateurIdentity?.jersey ?? DEFAULT_AMATEUR_JERSEY
            }
            amateurTeamName={teamAmateurIdentity?.amateurName}
            sponsor={teamSponsorIdentity?.sponsor}
            sponsorJersey={teamSponsorIdentity?.selectedJersey}
            secondarySponsor={teamSponsorIdentity?.secondarySponsor}
            secondaryLogoPlacement={teamSponsorIdentity?.secondaryLogoPlacement}
            className="h-36 w-32 drop-shadow-xl"
          />

          {teamAmateurIdentity?.isConfigured ? (
            <JerseyEditorLink />
          ) : null}
        </div>

        <TeamCommercialIdentity
          identity={teamSponsorIdentity}
          amateurIdentity={teamAmateurIdentity}
        />
      </div>

      <div className="mt-5 space-y-6 md:hidden">
        <SportingDirectorIdentity
          displayName={displayName}
          username={username}
          email={email}
          isEmailVisible={isEmailVisible}
          selectedCountry={selectedCountry}
          avatarKey={avatarKey}
          avatarFrameKey={avatarFrameKey}
          seasonAwards={seasonAwards}
        />

        <div className="rounded-xl border border-white/10 bg-white/5 p-4">
          <div className="flex items-center justify-center gap-5">
            <TeamJerseyPreview
              amateurJersey={
                teamAmateurIdentity?.jersey ?? DEFAULT_AMATEUR_JERSEY
              }
              amateurTeamName={teamAmateurIdentity?.amateurName}
              sponsor={teamSponsorIdentity?.sponsor}
              sponsorJersey={teamSponsorIdentity?.selectedJersey}
              secondarySponsor={teamSponsorIdentity?.secondarySponsor}
              secondaryLogoPlacement={teamSponsorIdentity?.secondaryLogoPlacement}
              className="h-32 w-28 shrink-0 drop-shadow-xl"
            />

            <TeamCommercialIdentity
              identity={teamSponsorIdentity}
              amateurIdentity={teamAmateurIdentity}
              compact
            />
          </div>

          {teamAmateurIdentity?.isConfigured ? (
            <div className="mt-4 flex justify-center border-t border-white/10 pt-4">
              <JerseyEditorLink />
            </div>
          ) : null}
        </div>
      </div>

      <div className="mt-6 border-t border-white/10 pt-5">
        <SportingDirectorReputation
          reputationPoints={reputationPoints}
          compact
        />
      </div>
    </article>
  );
}

function JerseyEditorLink() {
  return (
    <Link
      href="/jeu/maillot"
      className="inline-flex min-h-10 items-center justify-center rounded-xl border border-[#7CCF9C]/35 bg-[#7CCF9C]/10 px-4 text-xs font-black text-[#A7E4BE] transition hover:-translate-y-0.5 hover:border-[#7CCF9C]/60 hover:bg-[#7CCF9C]/20 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7CCF9C]"
    >
      Modifier le maillot amateur
      <span className="ml-2" aria-hidden="true">
        →
      </span>
    </Link>
  );
}

function SportingDirectorIdentity({
  displayName,
  username,
  email,
  isEmailVisible,
  selectedCountry,
  avatarKey,
  avatarFrameKey,
  seasonAwards,
}: {
  displayName: string;
  username: string;
  email: string | null;
  isEmailVisible: boolean;
  selectedCountry: CountryOption | null;
  avatarKey: string | null;
  avatarFrameKey: "alpha_tester" | null;
  seasonAwards: DirectorSeasonAward[];
}) {
  return (
    <div className="flex min-w-0 items-center gap-5">
      {avatarKey ? (
        <SportingDirectorAvatar
          avatarKey={avatarKey}
          frameKey={avatarFrameKey}
          size="large"
          label={`Avatar de ${displayName}`}
        />
      ) : (
        <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-full bg-[#42B99A] text-2xl font-black text-[#07302A]">
          {getInitials(displayName)}
        </div>
      )}

      <div className="min-w-0">
        <h2 className="truncate text-2xl font-black">
          {displayName}
        </h2>

        <p className="mt-1 text-sm font-semibold text-[#BFD1C6]">
          @{username}
        </p>

        <div className="mt-3 flex items-center gap-3">
          {selectedCountry ? (
            <>
              <CountryFlag
                isoAlpha2={
                  selectedCountry.isoAlpha2
                }
                countryName={
                  selectedCountry.name
                }
              />

              <span className="font-semibold text-[#FFFDF4]">
                {selectedCountry.name}
              </span>
            </>
          ) : (
            <span className="text-sm font-semibold text-[#BFD1C6]">
              Nationalité à compléter
            </span>
          )}
        </div>

        <div className="mt-3 flex items-center gap-2 text-xs font-semibold text-[#9FB5A8]">
          {!isEmailVisible ? (
            <>
              <PrivacyIcon />
              <span>
                Adresse e-mail masquée
              </span>
            </>
          ) : (
            <span className="break-all">
              {email ??
                "Adresse e-mail non disponible"}
            </span>
          )}
        </div>

        <DirectorSeasonAwardShelf awards={seasonAwards} />
      </div>
    </div>
  );
}

function TeamCommercialIdentity({
  identity,
  amateurIdentity,
  compact = false,
}: {
  identity: TeamSponsorIdentity | null;
  amateurIdentity: TeamAmateurIdentity | null;
  compact?: boolean;
}) {
  if (!identity) {
    return (
      <div>
        <p
          className={[
            "font-black text-[#FFFDF4]",
            compact
              ? "text-lg"
              : "text-xl",
          ].join(" ")}
        >
          {amateurIdentity?.amateurName ?? "Équipe amateur à fonder"}
        </p>

        <p className="mt-2 text-sm font-semibold text-[#9FB5A8]">
          {amateurIdentity
            ? `Équipe amateur · ${amateurIdentity.homeCountryName}`
            : "Aucun sponsor actif"}
        </p>
      </div>
    );
  }

  const sponsor = identity.sponsor;

  return (
    <div className="min-w-0">
      <div
        className="flex h-16 w-full max-w-48 items-center justify-center overflow-hidden rounded-xl border bg-white px-4 py-2"
        style={{
          borderColor: `${sponsor.colors.accent}66`,
          backgroundColor:
            sponsor.colors.background,
        }}
      >
        <SponsorLogo
          src={sponsor.logoPath}
          alt={`Logo de ${sponsor.name}`}
          sponsorName={sponsor.name}
          primaryColor={
            sponsor.colors.primary
          }
          backgroundColor={
            sponsor.colors.background
          }
          textColor={sponsor.colors.text}
        />
      </div>

      <p
        className={[
          "mt-4 font-black text-[#FFFDF4]",
          compact
            ? "text-lg"
            : "text-xl",
        ].join(" ")}
      >
        {identity.teamName}
      </p>

      <p className="mt-1 text-sm font-semibold text-[#BFD1C6]">
        Sponsor principal : {sponsor.name}
      </p>

      <p className="mt-2 text-xs font-semibold text-[#9FB5A8]">
        {formatMoney(
          identity.budgetPerSeason,
          identity.currencyCode
        )}{" "}
        par saison ·{" "}
        {formatDuration(
          identity.contractDurationSeasons
        )}
      </p>
    </div>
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

function CountryFlag({
  isoAlpha2,
  countryName,
}: {
  isoAlpha2: string;
  countryName: string;
}) {
  const normalizedCode = isoAlpha2
    .trim()
    .toLowerCase();

  if (!/^[a-z]{2}$/.test(normalizedCode)) {
    return (
      <span
        role="img"
        aria-label={`Drapeau : ${countryName}`}
      >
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

function ProfileUnavailableMessage() {
  return (
    <div className="mt-10 rounded-xl border border-red-300 bg-red-50 px-5 py-4 text-sm font-semibold text-red-800">
      Votre compte est connecté, mais votre profil de
      Directeur Sportif n’a pas pu être récupéré.
    </div>
  );
}

function TeamSponsorIdentityWarning({
  message,
}: {
  message: string;
}) {
  return (
    <div className="mt-8 rounded-xl border border-amber-300 bg-amber-50 px-5 py-4 text-sm font-semibold text-amber-900">
      L’identité commerciale de l’équipe n’a pas pu
      être chargée. Le reste du profil reste
      disponible.
      <span className="mt-1 block text-xs font-medium">
        {message}
      </span>
    </div>
  );
}

function getInitials(value: string): string {
  const initials = value
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) =>
      part.charAt(0).toUpperCase()
    )
    .join("");

  return initials || "DS";
}

function getErrorMessage(
  error: unknown
): string {
  if (error instanceof Error) {
    return error.message;
  }

  return "Une erreur inattendue est survenue.";
}

function formatMoney(
  value: number,
  currencyCode: string
): string {
  try {
    return new Intl.NumberFormat("fr-FR", {
      style: "currency",
      currency: currencyCode,
      maximumFractionDigits: 0,
    }).format(value);
  } catch {
    return `${value.toLocaleString(
      "fr-FR"
    )} ${currencyCode}`;
  }
}

function formatDuration(
  value: number
): string {
  return `${value} saison${value === 1 ? "" : "s"}`;
}
