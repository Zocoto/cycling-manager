"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  sanitizeInventoryReturnPath,
  sanitizeObjectivesReturnPath,
  withPageFeedback,
} from "@/lib/game/filtered-page-paths";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isStaffRole } from "@/lib/game/staff";
import { redeemCustomStaffRecruitmentReward } from "@/services/daily-reward-recruitment";
import type { ClaimAlphaTesterTrophyState } from "@/app/jeu/objectifs/alpha-tester-trophy-state";

const INJURY_CARE_RETURN_PATH = "/jeu/centre-de-soin?onglet=blessures";

export async function markTrophyNotificationsSeenAction() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authenticationError,
  } = await supabase.auth.getUser();

  if (authenticationError || !user) {
    return { updatedCount: 0 };
  }

  const { data, error } = await supabase.rpc(
    "mark_current_trophy_notifications_seen",
  );

  if (error) {
    console.error(
      "Impossible d’acquitter les notifications de trophées :",
      error,
    );
    return { updatedCount: 0 };
  }

  revalidatePath("/jeu");
  return { updatedCount: Math.max(0, Number(data ?? 0)) };
}

export async function claimGameObjectiveAction(formData: FormData) {
  const objectiveKey = readValue(formData, "objectiveKey");
  const returnPath = sanitizeObjectivesReturnPath(
    readValue(formData, "returnPath"),
  );

  if (!/^[a-z0-9_]{3,80}$/.test(objectiveKey)) {
    redirectWithMessage(
      returnPath,
      "erreur",
      "L’objectif transmis est invalide.",
    );
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authenticationError,
  } = await supabase.auth.getUser();

  if (authenticationError || !user) {
    redirect("/connexion");
  }

  const { error } = await supabase.rpc("claim_current_game_objective", {
    p_objective_key: objectiveKey,
  });

  if (error) {
    redirectWithMessage(returnPath, "erreur", error.message);
  }

  revalidatePath("/jeu/objectifs");
  revalidatePath("/jeu");
  revalidatePath("/jeu/finances");
  revalidatePath("/jeu/inventaire");
  revalidatePath("/jeu/materiel");
  revalidatePath("/jeu/directeur-sportif");


  redirectWithMessage(
    returnPath,
    "succes",
    "Récompense récupérée : les gains ont été ajoutés à votre carrière."
  );
}
export async function claimCycloStickersObjectiveAction(formData: FormData) {
  const editionId = readValue(formData, "editionId");
  const achievementId = readValue(formData, "achievementId");
  const returnPath = sanitizeObjectivesReturnPath(readValue(formData, "returnPath"));

  if (!/^[a-z0-9][a-z0-9_-]{2,100}$/.test(editionId) || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(achievementId)) {
    redirectWithMessage(returnPath, "erreur", "L’objectif transmis est invalide.");
  }

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authenticationError } = await supabase.auth.getUser();
  if (authenticationError || !user) redirect("/connexion");

  const { data, error } = await supabase.rpc("claim_current_cyclo_stickers_achievement", {
    p_edition: editionId,
    p_achievement_id: achievementId,
  });
  if (error) redirectWithMessage(returnPath, "erreur", error.message);

  revalidatePath("/jeu/objectifs");
  revalidatePath("/jeu/album");
  revalidatePath("/jeu");
  revalidatePath("/jeu/finances");
  revalidatePath("/jeu/directeur-sportif");

  redirectWithMessage(
    returnPath,
    "succes",
    data?.alreadyClaimed
      ? "Cette récompense a déjà été récupérée."
      : "Récompense récupérée : les gains ont été ajoutés à votre carrière.",
  );
}

export async function claimDailyRewardAction(formData: FormData) {
  const rewardKey = readValue(formData, "rewardKey");

  if (!/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/.test(rewardKey)) {
    redirectDailyRewardError(
      "/jeu/objectifs?onglet=quotidiennes",
      "Le cadeau sélectionné est invalide.",
    );
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authenticationError,
  } = await supabase.auth.getUser();

  if (authenticationError || !user) redirect("/connexion");

  const result = await supabase.rpc("claim_current_daily_reward", {
    p_reward_key: rewardKey,
  });

  if (result.error) {
    redirectDailyRewardError(
      "/jeu/objectifs?onglet=quotidiennes",
      result.error.message,
    );
  }

  const message = readRewardResultMessage(
    result.data,
    "Cadeau ouvert ! Il a rejoint votre inventaire.",
  );
  revalidateDailyRewardPaths();
  redirect(
    "/jeu/objectifs?onglet=quotidiennes&succes=" +
      encodeURIComponent(message),
  );
}

export async function redeemDailyRewardAction(formData: FormData) {
  const inventoryId = readValue(formData, "inventoryId");
  const quantity = readPositiveInteger(formData, "quantity");
  const riderId = readOptionalUuid(formData, "riderId");
  const raceEditionId = readOptionalUuid(formData, "raceEditionId");
  const ratingKey = readValue(formData, "ratingKey");
  const abilityCode = readValue(formData, "abilityCode");
  const effectKind = readValue(formData, "effectKind");
  const academyRiderId = readOptionalUuid(formData, "academyRiderId");
  const staffRole = readValue(formData, "staffRole");
  const countryId = readOptionalUuid(formData, "countryId");
  const constructionProjectId = readOptionalUuid(
    formData,
    "constructionProjectId",
  );
  const staffContractId = readOptionalUuid(formData, "staffContractId");
  const returnPath = readDailyRewardReturnPath(formData);
  const injuryId = effectKind === "injury_care" ? readOptionalUuid(formData, "injuryId") : null;
  const expectedRemaining = readPositiveInteger(formData, "expectedRemaining");

  if (!isUuid(inventoryId) || quantity === null) {
    redirectDailyRewardError(returnPath, "Ce cadeau n’est plus disponible.");
  }

  if (ratingKey && !/^[a-z_]+$/.test(ratingKey)) {
    redirectDailyRewardError(
      returnPath,
      "La statistique sélectionnée est invalide.",
    );
  }

  if (abilityCode && !/^[a-z0-9_]+$/.test(abilityCode)) {
    redirectDailyRewardError(
      returnPath,
      "La capacité sélectionnée est invalide.",
    );
  }

  if (
    effectKind === "instant_youth_promotion" &&
    academyRiderId === null
  ) {
    redirectDailyRewardError(returnPath, "Sélectionnez un junior éligible.");
  }

  if (
    effectKind === "custom_staff_recruitment" &&
    (!isStaffRole(staffRole) || countryId === null)
  ) {
    redirectDailyRewardError(
      returnPath,
      "Sélectionnez un métier et une nationalité valides.",
    );
  }

  if (
    effectKind === "construction_time_reduction" &&
    constructionProjectId === null
  ) {
    redirectDailyRewardError(returnPath, "Sélectionnez un chantier actif.");
  }

  if (effectKind === "staff_level_boost" && staffContractId === null) {
    redirectDailyRewardError(
      returnPath,
      "Sélectionnez un membre du staff pouvant encore progresser.",
    );
  }

  if (
    (effectKind === "construction_time_reduction" || effectKind === "staff_level_boost") &&
    (quantity > 1 || formData.has("expectedRemaining")) && expectedRemaining === null
  ) {
    redirectDailyRewardError(returnPath, "Actualisez la page et vérifiez votre sélection.");
  }

  if (effectKind === "personality_reroll" && (riderId === null || quantity !== 1)) {
    redirectDailyRewardError(returnPath, "Choisissez un coureur pour utiliser un seul Nouveau chapitre.");
  }

  if (effectKind === "injury_care") {
    if (
      riderId === null ||
      (formData.has("injuryId") && injuryId === null)
    ) {
      redirectDailyRewardError(
        returnPath,
        "Sélectionnez un coureur présentant une blessure compatible.",
      );
    }
    if (quantity > 30) {
      redirectDailyRewardError(
        returnPath,
        "Choisissez une quantité entière entre 1 et 30.",
      );
    }
    if (quantity > 1 && injuryId === null) {
      redirectDailyRewardError(
        returnPath,
        "Sélectionnez une blessure pour utiliser plusieurs soins.",
      );
    }
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authenticationError,
  } = await supabase.auth.getUser();

  if (authenticationError || !user) redirect("/connexion");

  let resultData: unknown;
  if (effectKind === "instant_youth_promotion") {
    const result = await supabase.rpc("redeem_instant_youth_promotion_reward", {
      p_inventory_id: inventoryId,
      p_academy_rider_id: academyRiderId,
    });
    if (result.error) {
      redirectDailyRewardError(returnPath, result.error.message);
    }
    resultData = result.data;
  } else if (effectKind === "custom_staff_recruitment") {
    const settlement = await supabase.rpc("settle_current_team_finances");
    if (settlement.error) {
      redirectDailyRewardError(returnPath, settlement.error.message);
    }
    try {
      resultData = await redeemCustomStaffRecruitmentReward({
        authUserId: user.id,
        inventoryId,
        role: staffRole,
        countryId: countryId!,
      });
    } catch (error) {
      redirectDailyRewardError(
        returnPath,
        error instanceof Error ? error.message : "Le recrutement a échoué.",
      );
    }
  } else if (effectKind === "construction_time_reduction") {
    const result = await supabase.rpc("redeem_construction_time_reward", {
      p_inventory_id: inventoryId,
      p_project_id: constructionProjectId,
      p_quantity: quantity,
      p_expected_remaining: expectedRemaining,
    });
    if (result.error) {
      redirectDailyRewardError(returnPath, result.error.message);
    }
    resultData = result.data;
  } else if (effectKind === "staff_level_boost") {
    const result = await supabase.rpc("redeem_staff_level_boost_reward", {
      p_inventory_id: inventoryId,
      p_staff_contract_id: staffContractId,
      p_quantity: quantity,
      p_expected_remaining: expectedRemaining,
    });
    if (result.error) {
      redirectDailyRewardError(returnPath, result.error.message);
    }
    resultData = result.data;
  } else if (effectKind === "injury_care") {
    const result = injuryId
      ? await supabase.rpc("redeem_injury_care_rewards", {
          p_inventory_id: inventoryId,
          p_rider_id: riderId,
          p_injury_id: injuryId,
          p_quantity: quantity,
        })
      : await supabase.rpc("redeem_injury_care_reward", {
          p_inventory_id: inventoryId,
          p_rider_id: riderId,
        });
    if (result.error) {
      redirectDailyRewardError(returnPath, result.error.message);
    }
    resultData = result.data;
  } else if (effectKind === "personality_reroll") {
    const result = await supabase.rpc("redeem_personality_reroll_reward", {
      p_inventory_id: inventoryId,
      p_rider_id: riderId,
    });
    if (result.error) {
      redirectDailyRewardError(returnPath, result.error.message);
    }
    resultData = result.data;
  } else if (effectKind === "scouting_visibility") {
    const result = await supabase.rpc("activate_scouting_visibility_reward", {
      p_inventory_id: inventoryId,
    });
    if (result.error) {
      redirectDailyRewardError(returnPath, result.error.message);
    }
    resultData = result.data;
  } else {
    const result = await supabase.rpc("redeem_current_daily_rewards", {
      p_inventory_id: inventoryId,
      p_quantity: quantity,
      p_rider_id: riderId,
      p_rating_key: ratingKey || null,
      p_ability_code: abilityCode || null,
      p_race_edition_id: raceEditionId,
    });
    if (result.error) {
      redirectDailyRewardError(returnPath, result.error.message);
    }
    resultData = result.data;
  }

  const message = readRewardResultMessage(
    resultData,
    "Le cadeau a bien été utilisé.",
  );
  revalidateDailyRewardPaths();
  redirect(withPageFeedback(returnPath, "succes", message));
}

function revalidateDailyRewardPaths() {
  revalidatePath("/jeu");
  revalidatePath("/jeu/objectifs");
  revalidatePath("/jeu/inventaire");
  revalidatePath("/jeu/entrainement");
  revalidatePath("/jeu/centre-de-formation");
  revalidatePath("/jeu/calendrier");
  revalidatePath("/jeu/materiel");
  revalidatePath("/jeu/effectif");
  revalidatePath("/jeu/staff");
  revalidatePath("/jeu/infrastructures");
  revalidatePath("/jeu/centre-de-soin");
  revalidatePath("/jeu/transferts");
  revalidatePath("/jeu/coureurs/[identifiant]", "page");
}

function redirectDailyRewardError(
  path: string,
  message: string,
): never {
  redirect(withPageFeedback(path, "erreur", message.slice(0, 300)));
}

function readDailyRewardReturnPath(formData: FormData) {
  const value = readValue(formData, "returnPath");
  if (value === INJURY_CARE_RETURN_PATH &&
    readValue(formData, "effectKind") === "injury_care") return value;
  return value.startsWith("/jeu/inventaire")
    ? sanitizeInventoryReturnPath(value)
    : "/jeu/objectifs?onglet=quotidiennes";
}

function readPositiveInteger(formData: FormData, key: string) {
  const parsed = Number(readValue(formData, key));
  return Number.isSafeInteger(parsed) && parsed >= 1 && parsed <= 1_000
    ? parsed
    : null;
}

function readRewardResultMessage(value: unknown, fallback: string) {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const message = (value as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) return message.trim();
  }

  return fallback;
}

function readOptionalUuid(formData: FormData, key: string) {
  const value = readValue(formData, key);
  return isUuid(value) ? value : null;
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}



export async function claimAlphaTesterTrophyAction(
  _previousState: ClaimAlphaTesterTrophyState,
  _formData: FormData
): Promise<ClaimAlphaTesterTrophyState> {
  void _previousState;
  void _formData;

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authenticationError,
  } = await supabase.auth.getUser();

  if (authenticationError || !user) {
    return {
      status: "error",
      message: "Votre session a expiré. Reconnectez-vous pour ouvrir ce cadeau.",
    };
  }

  const { error } = await supabase.rpc(
    "claim_current_sporting_director_trophy",
    { p_trophy_key: "alpha_tester" }
  );

  if (error) {
    return {
      status: "error",
      message: error.message,
    };
  }

  return {
    status: "success",
    message: "Le trophée Alphatesteur rejoint définitivement votre galerie.",
  };
}
function redirectWithMessage(
  path: string,
  key: "succes" | "erreur",
  message: string
): never {
  redirect(withPageFeedback(path, key, message));
}

function readValue(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}
