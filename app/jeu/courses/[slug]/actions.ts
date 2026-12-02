"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  RACE_EQUIPMENT_EMPTY,
  RACE_EQUIPMENT_INHERIT,
  parseRaceEquipmentPlanEntry,
} from "@/lib/game/race-equipment-planning";
import { RACE_ROLES, type RaceRole } from "@/lib/game/race-simulation";
import {
  isPreRaceAmbition,
  isPreRaceIntent,
} from "@/lib/game/pre-race-press";
import {
  getPressReputationCommitment,
  getWildcardReputationCommitment,
} from "@/lib/game/reputation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ROSTER_ARBITRATION_HREF, ROSTER_OVERFLOW_RACE_ERROR_CODE } from "@/lib/game/roster-arbitration";

export async function submitPreRacePressConferenceAction(formData: FormData) {
  const editionId = readFormValue(formData, "editionId");
  const slug = readFormValue(formData, "slug");
  const leaderRiderId = readFormValue(formData, "leaderRiderId");
  const ambition = readFormValue(formData, "ambition");
  const raceIntent = readFormValue(formData, "raceIntent");
  const publicStatement = readFormValue(formData, "publicStatement");
  const commitmentAmount = Number(readFormValue(formData, "commitmentAmount") || 0);

  if (
    !isUuid(editionId) ||
    !isUuid(leaderRiderId) ||
    !isSlug(slug) ||
    !isPreRaceAmbition(ambition) ||
    !isPreRaceIntent(raceIntent) ||
    !getPressReputationCommitment(commitmentAmount) ||
    publicStatement.length < 10 ||
    publicStatement.length > 500
  ) {
    redirectWithError(
      isSlug(slug) ? `/jeu/courses/${slug}#conference-presse` : "/jeu/calendrier",
      "La déclaration d’avant-course est invalide.",
    );
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authenticationError,
  } = await supabase.auth.getUser();
  if (authenticationError || !user) redirect("/connexion");

  const { error } = await supabase.rpc(
    "submit_current_team_pre_race_press_conference",
    {
      p_race_edition_id: editionId,
      p_leader_rider_id: leaderRiderId,
      p_ambition: ambition,
      p_race_intent: raceIntent,
      p_public_statement: publicStatement,
      p_commitment_amount: commitmentAmount,
    },
  );
  if (error) {
    redirectWithError(`/jeu/courses/${slug}#conference-presse`, error.message);
  }

  revalidateRacePaths(slug);
  revalidatePath("/jeu/boite-mail");
  redirect(`/jeu/courses/${slug}?presse=publiee#conference-presse`);
}

export async function registerRaceRosterAction(
  formData: FormData
) {
  const editionId = readFormValue(
    formData,
    "editionId"
  );
  const slug = readFormValue(formData, "slug");
  const wildcardCommitmentAmount = Number(
    readFormValue(formData, "wildcardCommitmentAmount") || 0,
  );
  const riderIds = formData
    .getAll("riderIds")
    .filter(
      (value): value is string =>
        typeof value === "string" && isUuid(value)
    );
  const submittedRoles = readSubmittedRoles(formData);
  const roster = riderIds.map((riderId) => ({
    riderId,
    role: submittedRoles.get(riderId) ?? "auto",
  }));

  if (
    !isUuid(editionId) ||
    !isSlug(slug) ||
    !getWildcardReputationCommitment(wildcardCommitmentAmount)
  ) {
    redirectWithError(
      "/jeu/calendrier",
      "La course sélectionnée est invalide."
    );
  }

  const supabase =
    await createSupabaseServerClient();
  const {
    data: { user },
    error: authenticationError,
  } = await supabase.auth.getUser();

  if (authenticationError || !user) {
    redirect("/connexion");
  }

  const { data, error } = await supabase.rpc(
    "save_current_team_competition_roster_with_roles",
    {
      p_race_edition_id: editionId,
      p_roster: roster,
      p_commitment_amount: wildcardCommitmentAmount,
    }
  );

  if (error) {
    redirectWithError(`/jeu/courses/${slug}`, error.message, error.code);
  }

  const registrationStatus = Array.isArray(data)
    ? (data[0] as { registration_status?: string } | undefined)
        ?.registration_status
    : null;

  revalidateRacePaths(slug);
  redirect(
    registrationStatus === "pending"
      ? `/jeu/calendrier?wildcard=demandee&course=${encodeURIComponent(slug)}`
      : `/jeu/courses/${slug}?inscription=confirmee#peloton`
  );
}

export async function updateRaceRosterAction(formData: FormData) {
  const editionId = readFormValue(formData, "editionId");
  const slug = readFormValue(formData, "slug");
  const riderIds = formData.getAll("riderIds");
  const expectedRiderIds = formData.getAll("expectedRiderIds");
  const validRiderIds = riderIds.every(
    (value): value is string => typeof value === "string" && isUuid(value),
  );
  const validExpectedIds = expectedRiderIds.every(
    (value): value is string => typeof value === "string" && isUuid(value),
  );
  const submittedRoles = readSubmittedRoles(formData);
  const expectedRoles = readSubmittedRoles(formData, "expectedRiderRoles");
  const roster = validRiderIds
    ? riderIds.map((riderId) => ({
        riderId,
        role: submittedRoles.get(riderId),
      }))
    : [];
  const expectedRoster = validExpectedIds
    ? expectedRiderIds.map((riderId) => ({
        riderId,
        role: expectedRoles.get(riderId),
      }))
    : [];

  if (
    !isUuid(editionId) ||
    !isSlug(slug) ||
    !validRiderIds ||
    !validExpectedIds ||
    roster.some((entry) => !entry.role) ||
    expectedRoster.some((entry) => !entry.role)
  ) {
    redirectWithError(
      isSlug(slug) ? `/jeu/courses/${slug}#inscription` : "/jeu/calendrier",
      "La composition transmise est invalide.",
    );
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authenticationError,
  } = await supabase.auth.getUser();
  if (authenticationError || !user) redirect("/connexion");

  const { error } = await supabase.rpc(
    "update_current_team_race_roster_with_roles",
    {
      p_race_edition_id: editionId,
      p_roster: roster,
      p_expected_roster: expectedRoster,
    },
  );

  if (error) {
    redirectWithError(`/jeu/courses/${slug}#inscription`, error.message, error.code);
  }

  revalidateRacePaths(slug);
  revalidatePath("/jeu/preparation-course");
  redirect(`/jeu/courses/${slug}?inscription=modifiee#inscription`);
}

export async function saveRaceStageRolePlanAction(
  formData: FormData
) {
  const editionId = readFormValue(formData, "editionId");
  const stageId = readFormValue(formData, "stageId");
  const slug = readFormValue(formData, "slug");
  const submittedRoles = readSubmittedRoles(formData, "stageRoles");
  const roles = [...submittedRoles].map(([riderId, role]) => ({
    riderId,
    role,
  }));

  if (
    !isUuid(editionId) ||
    !isUuid(stageId) ||
    !isSlug(slug) ||
    roles.length === 0
  ) {
    redirectWithError(
      isSlug(slug) ? `/jeu/courses/${slug}` : "/jeu/calendrier",
      "Le plan de rôles transmis est invalide."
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

  const { error } = await supabase.rpc(
    "save_current_team_stage_role_plan",
    {
      p_race_edition_id: editionId,
      p_stage_id: stageId,
      p_roles: roles,
    }
  );

  if (error) {
    redirectWithError(`/jeu/courses/${slug}`, error.message);
  }

  revalidateRacePaths(slug);
  redirect(
    `/jeu/courses/${slug}?inscription=roles-mis-a-jour#roles-etapes`
  );
}

export async function withdrawEliteWildcardRequestAction(
  formData: FormData
) {
  const editionId = readFormValue(formData, "editionId");
  const slug = readFormValue(formData, "slug");

  if (!isUuid(editionId) || !isSlug(slug)) {
    redirectWithError(
      "/jeu/calendrier",
      "La course s\u00e9lectionn\u00e9e est invalide."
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

  const { error } = await supabase.rpc(
    "withdraw_current_team_elite_wildcard_request",
    { p_race_edition_id: editionId }
  );

  if (error) {
    redirectWithError(`/jeu/courses/${slug}`, error.message);
  }

  revalidateRacePaths(slug);
  redirect(
    `/jeu/calendrier?wildcard=retiree&course=${encodeURIComponent(slug)}`
  );
}

export async function withdrawRaceRosterAction(
  formData: FormData
) {
  const editionId = readFormValue(
    formData,
    "editionId"
  );
  const slug = readFormValue(formData, "slug");

  if (!isUuid(editionId) || !isSlug(slug)) {
    redirectWithError(
      "/jeu/calendrier",
      "La course sélectionnée est invalide."
    );
  }

  const supabase =
    await createSupabaseServerClient();
  const {
    data: { user },
    error: authenticationError,
  } = await supabase.auth.getUser();

  if (authenticationError || !user) {
    redirect("/connexion");
  }

  const { error } = await supabase.rpc(
    "withdraw_current_team_from_race",
    { p_race_edition_id: editionId }
  );

  if (error) {
    redirectWithError(`/jeu/courses/${slug}`, error.message);
  }

  revalidateRacePaths(slug);
  redirect(
    `/jeu/calendrier?desinscription=confirmee&course=${encodeURIComponent(
      slug
    )}`
  );
}

export async function saveRaceEquipmentPlanAction(formData: FormData) {
  const editionId = readFormValue(formData, "editionId");
  const stageId = readFormValue(formData, "stageId");
  const slug = readFormValue(formData, "slug");
  const applyToTour = readFormValue(formData, "applyToTour") === "true";
  const entries = formData
    .getAll("loadouts")
    .map(parseRaceEquipmentPlanEntry);

  if (
    !isUuid(editionId) ||
    !isUuid(stageId) ||
    !isSlug(slug) ||
    entries.length === 0 ||
    entries.some((entry) => entry === null)
  ) {
    redirectWithError(
      `/jeu/courses/${slug || ""}`,
      "Le montage de course envoyé est invalide.",
    );
  }

  const loadouts = entries.map((entry) => {
    if (!entry) throw new Error("Entrée de matériel invalide.");
    if (entry.selection === RACE_EQUIPMENT_INHERIT) {
      return { riderId: entry.riderId, slot: entry.slot, mode: "inherit" };
    }
    if (entry.selection === RACE_EQUIPMENT_EMPTY) {
      return { riderId: entry.riderId, slot: entry.slot, mode: "empty" };
    }
    return {
      riderId: entry.riderId,
      slot: entry.slot,
      mode: "item",
      equipmentItemId: entry.selection,
    };
  });

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authenticationError,
  } = await supabase.auth.getUser();

  if (authenticationError || !user) redirect("/connexion");

  const { error } = await supabase.rpc(
    "save_current_team_race_equipment_plan",
    {
      p_race_edition_id: editionId,
      p_stage_id: stageId,
      p_loadouts: loadouts,
      p_apply_to_tour: applyToTour,
    },
  );

  if (error) {
    redirectWithError(
      `/jeu/courses/${slug}?materiel=erreur&stage=${stageId}`,
      error.message,
    );
  }

  revalidateRacePaths(slug);
  redirect(
    `/jeu/courses/${slug}?materiel=${applyToTour ? "tour" : "enregistre"}&stage=${stageId}#preparation`,
  );
}

function revalidateRacePaths(slug: string) {
  revalidatePath("/jeu/calendrier");
  revalidatePath(`/jeu/courses/${slug}`);
  revalidatePath("/jeu/resultats");
  revalidatePath(`/jeu/resultats/${slug}`);
  revalidatePath("/jeu");
}

export async function completeUnderfilledRaceRosterAction(
  formData: FormData
) {
  const editionId = readFormValue(formData, "editionId");
  const slug = readFormValue(formData, "slug");
  const riderIds = formData
    .getAll("riderIds")
    .filter(
      (value): value is string =>
        typeof value === "string" && isUuid(value)
    );
  const submittedRoles = readSubmittedRoles(formData);
  const roster = riderIds.map((riderId) => ({
    riderId,
    role: submittedRoles.get(riderId) ?? "auto",
  }));

  if (!isUuid(editionId) || !isSlug(slug)) {
    redirectWithError(
      "/jeu/calendrier",
      "La course sélectionnée est invalide."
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

  const { error } = await supabase.rpc(
    "complete_current_team_underfilled_race_roster",
    {
      p_race_edition_id: editionId,
      p_roster: roster,
    }
  );

  if (error) {
    redirectWithError(`/jeu/courses/${slug}`, error.message, error.code);
  }

  revalidateRacePaths(slug);
  redirect(`/jeu/courses/${slug}?reinscription=confirmee`);
}

function redirectWithError(path: string, message: string, code?: string): never {
  if (code === ROSTER_OVERFLOW_RACE_ERROR_CODE) {
    redirect(ROSTER_ARBITRATION_HREF);
  }
  const hashIndex = path.indexOf("#");
  const basePath = hashIndex >= 0 ? path.slice(0, hashIndex) : path;
  const fragment = hashIndex >= 0 ? path.slice(hashIndex) : "";
  const separator = basePath.includes("?") ? "&" : "?";
  redirect(
    `${basePath}${separator}erreur=${encodeURIComponent(
      message.slice(0, 300)
    )}${fragment}`
  );
}

function readFormValue(
  formData: FormData,
  key: string
) {
  const value = formData.get(key);
  return typeof value === "string"
    ? value.trim()
    : "";
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value
  );
}

function isSlug(value: string) {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(
    value
  );
}

function readSubmittedRoles(
  formData: FormData,
  fieldName = "riderRoles"
) {
  const roles = new Map<string, RaceRole>();

  for (const value of formData.getAll(fieldName)) {
    if (typeof value !== "string") continue;
    const separatorIndex = value.indexOf(":");
    if (separatorIndex === -1) continue;
    const riderId = value.slice(0, separatorIndex);
    const role = value.slice(separatorIndex + 1);

    if (isUuid(riderId) && RACE_ROLES.includes(role as RaceRole)) {
      roles.set(riderId, role as RaceRole);
    }
  }

  return roles;
}
