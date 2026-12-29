"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { isAccountDeletionConfirmed } from "../../../lib/account-deletion";
import {
  AMATEUR_JERSEY_PATTERNS,
  hasDistinctJerseyColors,
  normalizeHexColor,
  type AmateurJerseyConfig,
} from "../../../lib/amateur-team";
import { generateInitialRiderIdentities } from "../../../lib/rider-names/generate-rider-identities";
import { loadNameDrawContexts } from "@/services/recent-generated-names";
import { ALPHA_TESTER_TROPHY_KEY } from "../../../lib/game/trophy-gallery";
import { getCareerOutfitObjective } from "@/lib/game/prospective-achievements";
import { GALA_GOLD_TROPHY_KEYS, GALA_MC_TROPHY_KEY } from "@/lib/game/season-five-gala-awards";
import {
  EL_PRESIDENTE_TROPHY_KEY,
  NIGHT_AUCTION_TROPHY_KEY,
} from "../../../lib/game/achievement-trophies";
import {
  AMBULANCIER_TROPHY_KEY,
  EMERGENCY_DOCTOR_TROPHY_KEY,
} from "../../../lib/game/medical-trophies";
import {
  AMBULANCIER_AVATAR_OUTFIT_KEY,
  ASSIDU_AVATAR_GLASSES_KEY,
  decodeCustomSportingDirectorAvatar,
  EMERGENCY_DOCTOR_AVATAR_OUTFIT_KEY,
  EL_PRESIDENTE_AVATAR_OUTFIT_KEY,
  GALA_MC_AVATAR_OUTFIT_KEY,
  HIDDEN_SWITCHBACK_AVATAR_GLASSES_KEY,
  isSportingDirectorAvatarKey,
  NIGHT_AUCTION_AVATAR_CHEEK_KEY,
  PATRON_HAT_AVATAR_OUTFIT_KEY,
  SPONSOR_AMBASSADOR_AVATAR_OUTFIT_KEY,
} from "../../../lib/sporting-director-avatar";
import { createSupabaseAdminClient } from "../../../lib/supabase/admin";
import { parseChristmasAvatarSelection } from "@/lib/game/christmas-avatar";
import { originalHalloweenAvatarKey, parseHalloweenAvatarSelection } from "@/lib/game/halloween-avatar";
import { createSupabaseServerClient } from "../../../lib/supabase/server";
import type { AmateurTeamCreationState } from "./amateur-team-state";
import type { SportingDirectorProfileState } from "./profile-state";
import {
  setTutorialStepAction,
} from "../tutorial-actions";
import { ONBOARDING_TUTORIAL_KEY } from "@/lib/tutorial/onboarding";
import {
  ROMAN_ALPHABET_NAME_ERROR,
  usesRomanAlphabet,
} from "@/lib/roman-alphabet";

const sportingDirectorProfileSchema = z.object({
  displayName: z
    .string()
    .min(3, "Le nom doit contenir au moins 3 caractères.")
    .max(30, "Le nom ne peut pas dépasser 30 caractères.")
    .regex(
      /^[\p{L}\p{M}\p{N} .'-]+$/u,
      "Utilise uniquement des lettres, chiffres, espaces, apostrophes, points ou traits d’union."
    ),

  countryId: z
    .string()
    .uuid("Sélectionne une nationalité valide."),

  avatarKey: z
    .string()
    .max(512, "La configuration de l’avatar est trop longue.")
    .refine(isSportingDirectorAvatarKey, {
      message:
        "La configuration de l’avatar est invalide. Ouvre l’éditeur pour la recréer.",
    }),

  hideEmail: z.boolean(),
  alphaTesterFrameEnabled: z.boolean(),
});

type CurrentSportingDirectorProfile = {
  id: string;
  display_name: string;
  is_email_visible: boolean;
  country_id: string | null;
  avatar_key: string | null;
};

type AmateurTeamDirectorProfile = {
  country_id: string | null;
  avatar_key: string | null;
};

type RiderGenerationProfile = {
  name_profile_code: string;
  avatar_profile_key: string;
};

type CareerGenerationResult = {
  status?:
    | "created"
    | "configured_existing"
    | "already_created";
  team_id?: string;
  season_id?: string;
  rider_count?: number;
  generation_version?: number;
};

const amateurTeamSchema = z
  .object({
    teamName: z
      .string()
      .min(3, "Le nom doit contenir au moins 3 caractères.")
      .max(40, "Le nom ne peut pas dépasser 40 caractères.")
      .regex(
        /^[\p{L}\p{M}\p{N} .&'’-]+$/u,
        "Utilise uniquement des lettres, chiffres, espaces et signes simples."
      )
      .refine(usesRomanAlphabet, ROMAN_ALPHABET_NAME_ERROR),
    countryId: z.string().uuid("Sélectionne un pays valide."),
    jerseyPattern: z.enum(AMATEUR_JERSEY_PATTERNS),
    primaryColor: z.string().regex(/^#[0-9A-F]{6}$/),
    secondaryColor: z.string().regex(/^#[0-9A-F]{6}$/),
    accentColor: z.string().regex(/^#[0-9A-F]{6}$/),
  })
  .superRefine((value, context) => {
    if (!hasDistinctJerseyColors(toJerseyConfig(value))) {
      context.addIssue({
        code: "custom",
        path: ["secondaryColor"],
        message: "Choisis au moins deux couleurs différentes.",
      });
    }
  });

export type AccountDeletionState = {
  status: "idle" | "error";
  message: string | null;
};

export async function updateSportingDirectorProfile(
  _previousState: SportingDirectorProfileState,
  formData: FormData
): Promise<SportingDirectorProfileState> {
  const avatarOnly = formData.get("avatarOnly") === "true";

  const avatarKey = originalHalloweenAvatarKey(getFormValue(
    formData,
    "avatarKey"
  ).trim()) ?? "";

  let halloweenCosmetics;
  let christmasCosmetics;
  try {
    christmasCosmetics = parseChristmasAvatarSelection(formData.get("christmasCosmetics"));
    halloweenCosmetics = parseHalloweenAvatarSelection(formData.get("halloweenCosmetics"));
  } catch {
    return { status: "error", message: "Vérifiez vos accessoires dans l’éditeur d’avatar.",
      fieldErrors: { avatarKey: ["La sélection d’accessoires est invalide."] } };
  }

  const alphaTesterFrameEnabled =
    getFormValue(formData, "alphaTesterFrameEnabled") === "true";

  const supabase = await createSupabaseServerClient();

  const {
    data: { user },
    error: authenticationError,
  } = await supabase.auth.getUser();

  if (authenticationError || !user) {
    return {
      status: "error",
      message:
        "Votre session a expiré. Reconnectez-vous avant de modifier votre profil.",
      fieldErrors: {},
    };
  }

  const {
    data: currentProfile,
    error: currentProfileError,
  } = await supabase
    .from("sporting_directors")
    .select("id, country_id, avatar_key, display_name, is_email_visible")
    .eq("auth_user_id", user.id)
    .maybeSingle<CurrentSportingDirectorProfile>();

  if (currentProfileError || !currentProfile) {
    console.error(
      "Impossible de récupérer le profil du Directeur Sportif :",
      currentProfileError
    );

    return {
      status: "error",
      message:
        "Votre profil de Directeur Sportif est actuellement indisponible.",
      fieldErrors: {},
    };
  }

  // The shortcut edits only the portrait. Preserve the current profile, including
  // email privacy, even if another tab changed it since the editor opened.
  const validationResult = sportingDirectorProfileSchema.safeParse({
    displayName: avatarOnly ? currentProfile.display_name : normalizeDisplayName(getFormValue(formData, "displayName")),
    countryId: avatarOnly ? currentProfile.country_id : getFormValue(formData, "countryId").trim(),
    hideEmail: avatarOnly ? !currentProfile.is_email_visible : getFormValue(formData, "hideEmail") === "true",
    avatarKey,
    alphaTesterFrameEnabled,
  });

  if (!validationResult.success) {
    return {
      status: "error",
      message: "Certains champs doivent être corrigés.",
      fieldErrors: validationResult.error.flatten().fieldErrors,
    };
  }

  if (
    currentProfile.country_id &&
    currentProfile.country_id !==
      validationResult.data.countryId
  ) {
    return {
      status: "error",
      message:
        "La nationalité ne peut plus être modifiée après la création de votre carrière.",
      fieldErrors: {
        countryId: [
          "Votre nationalité a déjà été validée définitivement.",
        ],
      },
    };
  }

  const selectedAvatar = decodeCustomSportingDirectorAvatar(
    validationResult.data.avatarKey,
  );
  const careerOutfitObjective = selectedAvatar ? getCareerOutfitObjective(selectedAvatar.outfit) : null;
  if (careerOutfitObjective) {
    const { data: claim, error } = await supabase.from("game_objective_claims")
      .select("id").eq("sporting_director_id", currentProfile.id)
      .eq("objective_key", careerOutfitObjective).maybeSingle<{ id: string }>();
    if (error || !claim) return {
      status: "error", message: "Cette tenue nécessite le palier Or du succès correspondant.",
      fieldErrors: { avatarKey: ["Récupérez d’abord la récompense du palier Or."] },
    };
  }

  const referralOutfitRequirement =
    selectedAvatar?.outfit === "patron"
      ? {
          count: 5,
          name: "La tenue du Parrain",
          lockedMessage:
            "Terminez le palier « Le Parrain » avant de choisir cette tenue.",
        }
      : selectedAvatar?.outfit === PATRON_HAT_AVATAR_OUTFIT_KEY
        ? {
            count: 25,
            name: "Le costume et le fedora du Don",
            lockedMessage:
              "Atteignez le palier « Don du peloton » avant de choisir ce fedora.",
          }
        : null;

  if (referralOutfitRequirement) {
    const referralCountResult = await supabase
      .from("sporting_director_referrals")
      .select("id", { count: "exact", head: true })
      .eq("referrer_director_id", currentProfile.id)
      .eq("status", "qualified");

    if (referralCountResult.error) {
      return {
        status: "error",
        message: "Le déblocage de cette tenue n’a pas pu être vérifié.",
        fieldErrors: {},
      };
    }

    if (
      (referralCountResult.count ?? 0) < referralOutfitRequirement.count
    ) {
      return {
        status: "error",
        message: `${referralOutfitRequirement.name} nécessite ${referralOutfitRequirement.count} filleuls qualifiés.`,
        fieldErrors: {
          avatarKey: [referralOutfitRequirement.lockedMessage],
        },
      };
    }
  }

  if (selectedAvatar?.outfit === SPONSOR_AMBASSADOR_AVATAR_OUTFIT_KEY) {
    const { data: sponsorTrophy, error: sponsorTrophyError } = await supabase
      .from("sporting_director_sponsor_trophies")
      .select("id")
      .eq("sporting_director_id", currentProfile.id)
      .limit(1)
      .maybeSingle<{ id: string }>();

    if (sponsorTrophyError || !sponsorTrophy) {
      return {
        status: "error",
        message: "Le Maillot d’Or des Ambassadeurs n’est pas encore disponible.",
        fieldErrors: {
          avatarKey: [
            "Terminez une saison à 100 % de satisfaction sponsor pour débloquer cette tenue.",
          ],
        },
      };
    }
  }

  if (selectedAvatar?.outfit === EL_PRESIDENTE_AVATAR_OUTFIT_KEY) {
    const { data: presidentTrophy, error: presidentTrophyError } = await supabase
      .from("sporting_director_trophies")
      .select("id")
      .eq("sporting_director_id", currentProfile.id)
      .eq("trophy_key", EL_PRESIDENTE_TROPHY_KEY)
      .not("claimed_at", "is", null)
      .maybeSingle<{ id: string }>();

    if (presidentTrophyError || !presidentTrophy) {
      return {
        status: "error",
        message: "La tenue El Presidente n’est pas encore disponible.",
        fieldErrors: {
          avatarKey: [
            "Devenez président d’une fédération pour débloquer cette tenue.",
          ],
        },
      };
    }
  }

  const galaMicrophoneSelected = selectedAvatar?.outfit === GALA_MC_AVATAR_OUTFIT_KEY;
  if (galaMicrophoneSelected || selectedAvatar?.galaFrame) {
    const galaKeys = [
      ...(galaMicrophoneSelected ? [GALA_MC_TROPHY_KEY] : []),
      ...(selectedAvatar?.galaFrame ? GALA_GOLD_TROPHY_KEYS : []),
    ];
    const { data: galaTrophies, error: galaTrophiesError } = await supabase
      .from("sporting_director_trophies")
      .select("trophy_key")
      .eq("sporting_director_id", currentProfile.id)
      .in("trophy_key", galaKeys)
      .not("claimed_at", "is", null)
      .returns<Array<{ trophy_key: string }>>();
    const owned = new Set(galaTrophies?.map(trophy => trophy.trophy_key));
    if (galaTrophiesError || (galaMicrophoneSelected && !owned.has(GALA_MC_TROPHY_KEY)) ||
        (selectedAvatar?.galaFrame && !GALA_GOLD_TROPHY_KEYS.some(key => owned.has(key)))) {
      const message = "Cette distinction du Gala des Lumières n’est pas disponible pour votre avatar.";
      return { status: "error", message, fieldErrors: { avatarKey: [message] } };
    }
  }

  const selectedMedicalOutfit =
    selectedAvatar?.outfit === AMBULANCIER_AVATAR_OUTFIT_KEY
      ? {
          trophyKey: AMBULANCIER_TROPHY_KEY,
          rewardName: "Le chapeau d’infirmière",
          requirement: "Obtenez d’abord le trophée Ambulancier avec 5 blessés simultanés.",
        }
      : selectedAvatar?.outfit === EMERGENCY_DOCTOR_AVATAR_OUTFIT_KEY
        ? {
            trophyKey: EMERGENCY_DOCTOR_TROPHY_KEY,
            rewardName: "La tenue de Médecin urgentiste",
            requirement: "Obtenez d’abord le trophée Médecin urgentiste avec 10 blessés simultanés.",
          }
        : null;

  if (selectedMedicalOutfit) {
    const { data: medicalTrophy, error: medicalTrophyError } = await supabase
      .from("sporting_director_trophies")
      .select("id")
      .eq("sporting_director_id", currentProfile.id)
      .eq("trophy_key", selectedMedicalOutfit.trophyKey)
      .not("claimed_at", "is", null)
      .maybeSingle<{ id: string }>();

    if (medicalTrophyError || !medicalTrophy) {
      return {
        status: "error",
        message: `${selectedMedicalOutfit.rewardName} n’est pas encore disponible.`,
        fieldErrors: {
          avatarKey: [selectedMedicalOutfit.requirement],
        },
      };
    }
  }

  if (selectedAvatar?.cheekStyle === NIGHT_AUCTION_AVATAR_CHEEK_KEY) {
    const { data: nightAuctionTrophy, error: nightAuctionTrophyError } =
      await supabase
        .from("sporting_director_trophies")
        .select("id")
        .eq("sporting_director_id", currentProfile.id)
        .eq("trophy_key", NIGHT_AUCTION_TROPHY_KEY)
        .not("claimed_at", "is", null)
        .maybeSingle<{ id: string }>();

    if (nightAuctionTrophyError || !nightAuctionTrophy) {
      return {
        status: "error",
        message: "Le skin Cernes n’est pas encore disponible.",
        fieldErrors: {
          avatarKey: [
            "Participez à une enchère quotidienne prolongée jusqu’à 22 h pour débloquer ce skin.",
          ],
        },
      };
    }
  }

  const { data: selectedCountry, error: countryError } =
    await supabase
      .from("countries")
      .select("id")
      .eq("id", validationResult.data.countryId)
      .eq("is_active", true)
      .maybeSingle<{ id: string }>();

  if (countryError || !selectedCountry) {
    return {
      status: "error",
      message: "La nationalité sélectionnée est invalide.",
      fieldErrors: {
        countryId: [
          "Sélectionne un pays disponible dans la liste.",
        ],
      },
    };
  }

  const avatarConfig = decodeCustomSportingDirectorAvatar(
    validationResult.data.avatarKey,
  );

  if (avatarConfig?.glasses === ASSIDU_AVATAR_GLASSES_KEY) {
    const { data: assiduTrophy, error: assiduTrophyError } = await supabase
      .from("sporting_director_attendance_trophies")
      .select("id")
      .eq("sporting_director_id", currentProfile.id)
      .limit(1)
      .maybeSingle<{ id: string }>();

    if (assiduTrophyError || !assiduTrophy) {
      return {
        status: "error",
        message: "Les lunettes Premier de la classe ne sont pas encore disponibles.",
        fieldErrors: {
          avatarKey: [
            "Terminez une saison en vous connectant chaque jour pour débloquer cet accessoire.",
          ],
        },
      };
    }
  }

  if (avatarConfig?.glasses === HIDDEN_SWITCHBACK_AVATAR_GLASSES_KEY) {
    const { data: hiddenSwitchbackTrophy, error: hiddenSwitchbackTrophyError } =
      await supabase
        .from("sporting_director_trophies")
        .select("id")
        .eq("sporting_director_id", currentProfile.id)
        .eq("trophy_key", "virage_cache")
        .not("claimed_at", "is", null)
        .maybeSingle<{ id: string }>();

    if (hiddenSwitchbackTrophyError || !hiddenSwitchbackTrophy) {
      return {
        status: "error",
        message: "Les lunettes d’espion ne sont pas encore disponibles.",
        fieldErrors: {
          avatarKey: [
            "Trouvez d’abord le Virage caché pour débloquer cet accessoire.",
          ],
        },
      };
    }
  }

  if (validationResult.data.alphaTesterFrameEnabled) {
    const { data: alphaTesterTrophy, error: alphaTesterTrophyError } =
      await supabase
        .from("sporting_director_trophies")
        .select("id")
        .eq("sporting_director_id", currentProfile.id)
        .eq("trophy_key", ALPHA_TESTER_TROPHY_KEY)
        .not("claimed_at", "is", null)
        .maybeSingle<{ id: string }>();

    if (alphaTesterTrophyError || !alphaTesterTrophy) {
      return {
        status: "error",
        message: "Le liseré Alphatesteur n’est pas encore disponible.",
        fieldErrors: {
          alphaTesterFrameEnabled: [
            "Ouvrez d’abord le trophée Alphatesteur dans votre galerie.",
          ],
        },
      };
    }
  }

  const { error: updateError } = christmasCosmetics !== null ? await createSupabaseAdminClient().rpc("save_sporting_director_seasonal_cosmetics", {
      p_user: user.id, p_display_name: validationResult.data.displayName, p_country: validationResult.data.countryId,
      p_avatar: validationResult.data.avatarKey, p_frame: validationResult.data.alphaTesterFrameEnabled ? "alpha_tester" : null,
      p_email_visible: !validationResult.data.hideEmail, p_halloween_items: halloweenCosmetics, p_christmas_items: christmasCosmetics,
    }) : halloweenCosmetics === null ? await supabase
    .from("sporting_directors")
    .update({
      display_name: validationResult.data.displayName,
      country_id: validationResult.data.countryId,
      avatar_key: validationResult.data.avatarKey,
      avatar_frame_key: validationResult.data.alphaTesterFrameEnabled
        ? "alpha_tester"
        : null,
      is_email_visible:
        !validationResult.data.hideEmail,
    })
    .eq("auth_user_id", user.id) : await createSupabaseAdminClient().rpc("save_sporting_director_avatar_cosmetics", {
      p_user: user.id,
      p_display_name: validationResult.data.displayName,
      p_country: validationResult.data.countryId,
      p_avatar: validationResult.data.avatarKey,
      p_frame: validationResult.data.alphaTesterFrameEnabled ? "alpha_tester" : null,
      p_email_visible: !validationResult.data.hideEmail,
      p_items: halloweenCosmetics,
    });

  if (updateError) {
    const avatarError = updateError.code === "PFP01"
      ? "Récupérez la récompense du succès Le Patriote pour utiliser ce fond."
      : updateError.code === "PFP02" ? "Choisissez le drapeau de votre nationalité." : null;
    if (avatarError) return { status: "error", message: avatarError, fieldErrors: { avatarKey: [avatarError] } };

    console.error(
      "Échec de la mise à jour du Directeur Sportif :",
      {
        code: updateError.code,
        message: updateError.message,
      }
    );

    return {
      status: "error",
      message:
        "Impossible d’enregistrer votre profil. Réessayez dans quelques instants.",
      fieldErrors: {},
    };
  }

  revalidateSportingDirectorPages();

  const wasProfileComplete =
    Boolean(
      currentProfile.country_id &&
        currentProfile.avatar_key,
    );

  if (!wasProfileComplete) {
    const result = await setTutorialStepAction({
      tutorialKey: ONBOARDING_TUTORIAL_KEY,
      stepKey: "team-foundation",
      route: "/jeu/directeur-sportif",
    });

    if (!result.ok) {
      // Ignorer silencieusement : le didacticiel peut
      // ne pas être démarré pour ce compte.
    }
  }

  return {
    status: "success",
    message:
      currentProfile.country_id
        ? "Votre profil de Directeur Sportif a bien été enregistré."
        : "Votre profil est enregistré. Vous pouvez maintenant fonder votre équipe amateur.",
    fieldErrors: {},
  };
}

export async function createAmateurTeam(
  _previousState: AmateurTeamCreationState,
  formData: FormData
): Promise<AmateurTeamCreationState> {
  const teamName = normalizeDisplayName(
    getFormValue(formData, "teamName")
  );
  const countryId = getFormValue(formData, "countryId").trim();
  const jerseyPattern = getFormValue(
    formData,
    "jerseyPattern"
  ).trim();
  const primaryColor = normalizeHexColor(
    getFormValue(formData, "primaryColor")
  );
  const secondaryColor = normalizeHexColor(
    getFormValue(formData, "secondaryColor")
  );
  const accentColor = normalizeHexColor(
    getFormValue(formData, "accentColor")
  );

  const validationResult = amateurTeamSchema.safeParse({
    teamName,
    countryId,
    jerseyPattern,
    primaryColor: primaryColor ?? "",
    secondaryColor: secondaryColor ?? "",
    accentColor: accentColor ?? "",
  });

  if (!validationResult.success) {
    return {
      status: "error",
      message: "Certains éléments de l’équipe doivent être corrigés.",
      fieldErrors: validationResult.error.flatten().fieldErrors,
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authenticationError,
  } = await supabase.auth.getUser();

  if (authenticationError || !user) {
    return {
      status: "error",
      message:
        "Votre session a expiré. Reconnectez-vous avant de fonder votre équipe.",
      fieldErrors: {},
    };
  }

  const { data: director, error: directorError } = await supabase
    .from("sporting_directors")
    .select("country_id, avatar_key")
    .eq("auth_user_id", user.id)
    .eq("status", "active")
    .maybeSingle<AmateurTeamDirectorProfile>();

  if (directorError || !director) {
    return {
      status: "error",
      message: "Votre profil de Directeur Sportif est indisponible.",
      fieldErrors: {},
    };
  }

  if (!director.country_id || !director.avatar_key) {
    return {
      status: "error",
      message:
        "Validez d’abord la nationalité et l’avatar de votre Directeur Sportif.",
      fieldErrors: {},
    };
  }

  const { data: selectedCountry, error: countryError } = await supabase
    .from("countries")
    .select("id, iso_alpha2")
    .eq("id", validationResult.data.countryId)
    .eq("is_active", true)
    .maybeSingle<{ id: string; iso_alpha2: string }>();

  if (countryError || !selectedCountry) {
    return {
      status: "error",
      message: "Le pays d’affiliation sélectionné est invalide.",
      fieldErrors: {
        countryId: ["Sélectionne un pays disponible dans la liste."],
      },
    };
  }

  const { data: generationProfile, error: generationProfileError } =
    await supabase
      .rpc("get_rider_generation_profile_for_country", {
        p_country_id: validationResult.data.countryId,
      })
      .maybeSingle<RiderGenerationProfile>();

  if (generationProfileError || !generationProfile) {
    console.error(
      "Impossible de récupérer le profil de génération du pays de l’équipe :",
      generationProfileError
    );

    return {
      status: "error",
      message:
        "Ce pays ne dispose pas encore d’un profil de génération de coureurs.",
      fieldErrors: { countryId: ["Choisis un autre pays pour le moment."] },
    };
  }

  let riderIdentities;

  try {
    riderIdentities = generateInitialRiderIdentities(
      generationProfile.name_profile_code,
      (await loadNameDrawContexts([selectedCountry])).get(selectedCountry.id),
    );
  } catch (error) {
    console.error(
      "Impossible de générer les identités des coureurs :",
      error
    );

    return {
      status: "error",
      message:
        "Les identités des coureurs n’ont pas pu être préparées. Réessayez dans quelques instants.",
      fieldErrors: {},
    };
  }

  const { data: careerGenerationData, error: careerGenerationError } =
    await supabase.rpc("initialize_sporting_director_career_v2", {
      p_rider_identities: riderIdentities,
      p_team_name: validationResult.data.teamName,
      p_team_country_id: validationResult.data.countryId,
      p_jersey_pattern: validationResult.data.jerseyPattern,
      p_jersey_primary_color: validationResult.data.primaryColor,
      p_jersey_secondary_color: validationResult.data.secondaryColor,
      p_jersey_accent_color: validationResult.data.accentColor,
    });

  if (careerGenerationError) {
    console.error("Échec de la fondation de l’équipe amateur :", {
      code: careerGenerationError.code,
      message: careerGenerationError.message,
      details: careerGenerationError.details,
      hint: careerGenerationError.hint,
    });

    return {
      status: "error",
      message:
        careerGenerationError.message ||
        "Votre équipe n’a pas pu être créée. Réessayez dans quelques instants.",
      fieldErrors: {},
    };
  }

  const result = careerGenerationData as CareerGenerationResult | null;

  revalidateSportingDirectorPages();
  revalidatePath("/jeu/effectif");
  revalidatePath("/jeu/sponsoring");

  return {
    status: "success",
    message:
      result?.status === "configured_existing"
        ? "L’identité fondatrice de votre équipe a bien été enregistrée."
        : result?.status === "already_created"
          ? "L’identité amateur de votre équipe était déjà configurée."
          : "Votre équipe amateur et ses 7 premiers coureurs ont bien été créés.",
    fieldErrors: {},
  };
}

function getFormValue(
  formData: FormData,
  fieldName: string
): string {
  const value = formData.get(fieldName);

  return typeof value === "string" ? value : "";
}

function normalizeDisplayName(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

function toJerseyConfig(value: {
  jerseyPattern: (typeof AMATEUR_JERSEY_PATTERNS)[number];
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
}): AmateurJerseyConfig {
  return {
    pattern: value.jerseyPattern,
    primaryColor: value.primaryColor,
    secondaryColor: value.secondaryColor,
    accentColor: value.accentColor,
  };
}

function revalidateSportingDirectorPages(): void {
  revalidatePath("/jeu");
  revalidatePath("/jeu/directeur-sportif");
  revalidatePath("/jeu/recherche");
  revalidatePath("/jeu/nations/[codePays]", "page");
  revalidatePath("/jeu/directeurs-sportifs/[identifiantPublic]", "page");
}

export async function deleteSportingDirectorAccount(
  _previousState: AccountDeletionState,
  formData: FormData
): Promise<AccountDeletionState> {
  const confirmation = getFormValue(
    formData,
    "confirmation"
  );

  if (!isAccountDeletionConfirmed(confirmation)) {
    return {
      status: "error",
      message:
        "Saisissez exactement SUPPRIMER pour confirmer cette action définitive.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authenticationError,
  } = await supabase.auth.getUser();

  if (authenticationError || !user) {
    return {
      status: "error",
      message:
        "Votre session a expiré. Reconnectez-vous avant de supprimer votre compte.",
    };
  }

  const { error: careerDeletionError } =
    await supabase.rpc(
      "delete_current_sporting_director_account"
    );

  if (careerDeletionError) {
    console.error(
      "Échec de la suppression de la carrière du Directeur Sportif :",
      {
        code: careerDeletionError.code,
        message: careerDeletionError.message,
      }
    );

    return {
      status: "error",
      message:
        careerDeletionError.message.includes(
          "résultats officiels"
        )
          ? careerDeletionError.message
          : "La carrière n’a pas pu être supprimée. Aucune suppression partielle n’a été effectuée.",
    };
  }

  const adminSupabase = createSupabaseAdminClient();
  const { error: authDeletionError } =
    await adminSupabase.auth.admin.deleteUser(user.id);

  if (authDeletionError) {
    console.error(
      "La carrière a été supprimée mais le compte Auth doit être supprimé de nouveau :",
      {
        code: authDeletionError.code,
        message: authDeletionError.message,
      }
    );

    return {
      status: "error",
      message:
        "La carrière a été supprimée, mais la fermeture du compte de connexion doit être relancée. Cliquez de nouveau sur Supprimer mon compte.",
    };
  }

  const { error: signOutError } =
    await supabase.auth.signOut({ scope: "local" });

  if (signOutError) {
    console.warn(
      "Le compte a été supprimé mais la session locale n’a pas pu être révoquée explicitement :",
      signOutError.message
    );
  }

  redirect("/connexion?status=account-deleted");
}
