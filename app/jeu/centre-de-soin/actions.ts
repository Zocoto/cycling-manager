"use server";

import { FIVE_WEEK_SEASON_DAY_COUNT } from "@/lib/game/season-clock";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  FORM_CAMP_TYPES,
  MEDICAL_PROTOCOLS,
  NUTRITION_INTERVENTIONS,
  type FormCampType,
  type MedicalProtocolCode,
  type NutritionInterventionCode,
} from "@/lib/game/health-center";
import { getHealthCenterErrorMessage } from "@/lib/game/health-center-errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function applyInjuryProtocolAction(formData: FormData) {
  const injuryId = readValue(formData, "injuryId");
  const protocolCode = readValue(formData, "protocolCode");

  if (!isUuid(injuryId) || !isMedicalProtocol(protocolCode)) {
    redirectWithError("blessures", "Le protocole médical demandé est invalide.");
  }

  const supabase = await requireAuthenticatedClient();
  const { error } = await supabase.rpc(
    "apply_current_team_injury_protocol",
    {
      p_injury_id: injuryId,
      p_protocol_code: protocolCode,
    }
  );

  if (error) {
    redirectWithError("blessures", getHealthCenterErrorMessage(error.message));
  }

  revalidateHealthPaths();
  redirect("/jeu/centre-de-soin?onglet=blessures&soin=confirme");
}

export async function bookFormCampsAction(formData: FormData) {
  const riderIds = [
    ...new Set(
      formData
        .getAll("riderIds")
        .filter((value): value is string => typeof value === "string")
        .map((value) => value.trim()),
    ),
  ];
  const campType = readValue(formData, "campType");
  const startDayNumber = Number(readValue(formData, "startDayNumber"));
  const endDayNumber = Number(readValue(formData, "endDayNumber"));
  const durationDays = endDayNumber - startDayNumber + 1;

  if (
    riderIds.length < 1 ||
    riderIds.length > 50 ||
    riderIds.some((riderId) => !isUuid(riderId)) ||
    !isFormCampType(campType) ||
    !Number.isInteger(startDayNumber) ||
    !Number.isInteger(endDayNumber) ||
    startDayNumber < 1 ||
    endDayNumber > FIVE_WEEK_SEASON_DAY_COUNT ||
    durationDays < 1 ||
    durationDays > 3
  ) {
    redirectWithError("forme", "La sélection de stages est invalide.");
  }

  const supabase = await requireAuthenticatedClient();
  const { error } = await supabase.rpc("book_current_team_form_camps", {
    p_rider_ids: riderIds,
    p_camp_type: campType,
    p_start_day_number: startDayNumber,
    p_end_day_number: endDayNumber,
  });

  if (error) {
    redirectWithError("forme", getHealthCenterErrorMessage(error.message));
  }

  revalidateHealthPaths();
  revalidatePath("/jeu/coureurs/[identifiant]", "page");
  redirect(
    `/jeu/centre-de-soin?onglet=forme&stage=confirme&nombre=${riderIds.length}`,
  );
}

export async function requestFormCampInterruptionAction(formData: FormData) {
  const campId = readValue(formData, "campId");
  if (!isUuid(campId)) {
    redirectWithError("forme", "Le stage à interrompre est invalide.");
  }

  const supabase = await requireAuthenticatedClient();
  const { data, error } = await supabase.rpc(
    "request_current_team_form_camp_interruption",
    { p_camp_id: campId },
  );

  if (error) {
    redirectWithError("forme", getHealthCenterErrorMessage(error.message));
  }

  const effectiveDayNumber = Number(data);
  revalidateHealthPaths();
  revalidatePath("/jeu/coureurs/[identifiant]", "page");
  redirect(
    `/jeu/centre-de-soin?onglet=forme&interruption=confirmee&effet=${effectiveDayNumber}`,
  );
}

export async function cancelPlannedFormCampAction(formData: FormData) {
  const campId = readValue(formData, "campId");
  if (!isUuid(campId)) {
    redirectWithError("forme", "Le stage à annuler est invalide.");
  }

  const supabase = await requireAuthenticatedClient();
  const { error } = await supabase.rpc(
    "cancel_current_team_planned_form_camp",
    { p_camp_id: campId },
  );

  if (error) {
    redirectWithError("forme", getHealthCenterErrorMessage(error.message));
  }

  revalidateHealthPaths();
  revalidatePath("/jeu/coureurs/[identifiant]", "page");
  redirect("/jeu/centre-de-soin?onglet=forme&annulation=confirmee");
}

export async function assignPhysiotherapistAction(formData: FormData) {
  const staffContractId = readValue(formData, "staffContractId");
  const riderIds = formData
    .getAll("riderIds")
    .filter((value): value is string => typeof value === "string")
    .map((value) => value.trim());

  if (
    !isUuid(staffContractId) ||
    riderIds.length > 50 ||
    riderIds.some((riderId) => !isUuid(riderId))
  ) {
    redirectWithError("kines", "L’affectation du kiné est invalide.");
  }

  const supabase = await requireAuthenticatedClient();
  const { error } = await supabase.rpc(
    "assign_current_team_physiotherapist",
    {
      p_staff_contract_id: staffContractId,
      p_rider_ids: riderIds,
    },
  );

  if (error) {
    redirectWithError("kines", getHealthCenterErrorMessage(error.message));
  }

  revalidateHealthPaths();
  revalidatePath("/jeu/staff");
  redirect("/jeu/centre-de-soin?onglet=kines&affectation=confirmee");
}

export async function assignPhysiotherapistMatrixAction(formData: FormData) {
  const rawAssignments = readValue(formData, "assignments");
  let payload: unknown;

  try {
    payload = JSON.parse(rawAssignments);
  } catch {
    redirectWithError("kines", "Les affectations des kinés sont invalides.");
  }

  if (!Array.isArray(payload) || payload.length > 50) {
    redirectWithError("kines", "Les affectations des kinés sont invalides.");
  }

  const assignments = payload.map((entry) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      redirectWithError("kines", "Une affectation de kiné est invalide.");
    }

    const candidate = entry as Record<string, unknown>;
    const riderId = candidate.riderId;
    const staffContractId = candidate.staffContractId;

    if (
      typeof riderId !== "string" ||
      !isUuid(riderId) ||
      typeof staffContractId !== "string" ||
      !isUuid(staffContractId)
    ) {
      redirectWithError("kines", "Une affectation de kiné est invalide.");
    }

    return {
      rider_id: riderId,
      staff_contract_id: staffContractId,
    };
  });

  if (
    new Set(assignments.map((assignment) => assignment.rider_id)).size !==
    assignments.length
  ) {
    redirectWithError(
      "kines",
      "Un coureur ne peut être suivi que par un seul kiné.",
    );
  }

  const supabase = await requireAuthenticatedClient();
  const { error } = await supabase.rpc(
    "assign_current_team_physiotherapist_matrix",
    { p_assignments: assignments },
  );

  if (error) {
    redirectWithError("kines", getHealthCenterErrorMessage(error.message));
  }

  revalidateHealthPaths();
  revalidatePath("/jeu/staff");
  redirect("/jeu/centre-de-soin?onglet=kines&affectation=confirmee");
}

export async function applyNutritionInterventionsAction(formData: FormData) {
  const rawInterventions = readValue(formData, "interventions");
  let payload: unknown;

  try {
    payload = JSON.parse(rawInterventions);
  } catch {
    redirectWithError("nutrition", "Les compléments sélectionnés sont invalides.");
  }

  if (!Array.isArray(payload) || payload.length < 1 || payload.length > 35) {
    redirectWithError(
      "nutrition",
      "Sélectionnez entre 1 et 35 compléments à appliquer.",
    );
  }

  const interventions = payload.map((entry) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      redirectWithError(
        "nutrition",
        "Une intervention nutritionnelle est invalide.",
      );
    }

    const candidate = entry as Record<string, unknown>;
    const riderId = candidate.riderId;
    const nutritionistContractId = candidate.nutritionistContractId;
    const interventionCode = candidate.interventionCode;

    if (
      typeof riderId !== "string" ||
      !isUuid(riderId) ||
      typeof nutritionistContractId !== "string" ||
      !isUuid(nutritionistContractId) ||
      typeof interventionCode !== "string" ||
      !isNutritionIntervention(interventionCode)
    ) {
      redirectWithError(
        "nutrition",
        "Une intervention nutritionnelle est invalide.",
      );
    }

    return { riderId, nutritionistContractId, interventionCode };
  });

  if (
    new Set(interventions.map((intervention) => intervention.riderId)).size !==
    interventions.length
  ) {
    redirectWithError(
      "nutrition",
      "Un coureur ne peut recevoir qu’un complément par jour.",
    );
  }

  const supabase = await requireAuthenticatedClient();
  const startedAt = Date.now();
  const { error } = await supabase.rpc(
    "apply_current_team_nutrition_interventions",
    {
      p_interventions: interventions,
    },
  );

  console.info("nutrition_batch_action", {
    count: interventions.length,
    durationMs: Date.now() - startedAt,
    status: error ? "error" : "success",
    errorCode: error?.code ?? null,
  });

  if (error) {
    redirectWithError("nutrition", getHealthCenterErrorMessage(error.message));
  }

  revalidatePath("/jeu/centre-de-soin");
  redirect(
    `/jeu/centre-de-soin?onglet=nutrition&nutrition=confirmee&nombre=${interventions.length}`,
  );
}

export async function applyNutritionInterventionAction(formData: FormData) {
  const riderId = readValue(formData, "riderId");
  const nutritionistContractId = readValue(
    formData,
    "nutritionistContractId",
  );
  const interventionCode = readValue(formData, "interventionCode");

  if (
    !isUuid(riderId) ||
    !isUuid(nutritionistContractId) ||
    !isNutritionIntervention(interventionCode)
  ) {
    redirectWithError("nutrition", "L’intervention nutritionnelle est invalide.");
  }

  const supabase = await requireAuthenticatedClient();
  const { error } = await supabase.rpc(
    "apply_current_team_nutrition_intervention",
    {
      p_rider_id: riderId,
      p_nutritionist_contract_id: nutritionistContractId,
      p_intervention_code: interventionCode,
    },
  );

  if (error) {
    redirectWithError("nutrition", getHealthCenterErrorMessage(error.message));
  }

  revalidateHealthPaths();
  revalidatePath("/jeu/entrainement");
  redirect("/jeu/centre-de-soin?onglet=nutrition&nutrition=confirmee");
}

export async function applyWeightCutAction(formData: FormData) {
  const riderId = readValue(formData, "riderId");
  const weightLossKg = Number(readValue(formData, "weightLossKg"));
  const allowedLosses = new Set([0.2, 0.4, 0.6, 0.8, 1]);

  if (!isUuid(riderId) || !allowedLosses.has(weightLossKg)) {
    redirectWithError("nutrition", "Le programme d’affûtage est invalide.");
  }

  const supabase = await requireAuthenticatedClient();
  const { error } = await supabase.rpc("apply_current_team_weight_cut", {
    p_rider_id: riderId,
    p_weight_loss_kg: weightLossKg,
  });

  if (error) {
    redirectWithError("nutrition", getHealthCenterErrorMessage(error.message));
  }

  revalidateHealthPaths();
  revalidatePath("/jeu/coureurs/[identifiant]", "page");
  redirect("/jeu/centre-de-soin?onglet=nutrition&affutage=confirme");
}

export async function applyNutritionPlanAction(formData: FormData) {
  let interventions: unknown;
  let programs: unknown;
  try {
    interventions = JSON.parse(readValue(formData, "interventions") || "[]");
    programs = JSON.parse(readValue(formData, "weightPrograms") || "[]");
  } catch { redirectWithError("nutrition", "La sélection nutritionnelle est invalide."); }
  if (!Array.isArray(interventions) || !Array.isArray(programs) ||
    interventions.length > 35 || programs.length > 35 || interventions.length + programs.length === 0) {
    redirectWithError("nutrition", "Sélectionnez au moins un complément ou un programme de poids (35 coureurs maximum).");
  }
  for (const entry of interventions) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry) ||
      typeof entry.riderId !== "string" || !isUuid(entry.riderId) ||
      typeof entry.nutritionistContractId !== "string" || !isUuid(entry.nutritionistContractId) ||
      typeof entry.interventionCode !== "string" || !isNutritionIntervention(entry.interventionCode)) {
      redirectWithError("nutrition", "Une intervention nutritionnelle est invalide.");
    }
  }
  for (const entry of programs) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry) ||
      typeof entry.riderId !== "string" || !isUuid(entry.riderId) ||
      typeof entry.weightDeltaKg !== "number" || ![0.2,0.4,0.6,0.8,1].includes(Math.abs(entry.weightDeltaKg))) {
      redirectWithError("nutrition", "Un programme de poids est invalide.");
    }
  }
  if (new Set(interventions.map(entry => entry.riderId)).size !== interventions.length ||
      new Set(programs.map(entry => entry.riderId)).size !== programs.length) {
    redirectWithError("nutrition", "Un seul complément et un seul programme de poids par coureur.");
  }
  // Keep the proven fast supplement path for the everyday use case.
  if (programs.length === 0) return applyNutritionInterventionsAction(formData);
  const supabase = await requireAuthenticatedClient();
  const { error } = await supabase.rpc("apply_current_team_nutrition_plan", {
    p_interventions: interventions, p_weight_programs: programs,
  });
  if (error) redirectWithError("nutrition", getHealthCenterErrorMessage(error.message));
  revalidateHealthPaths();
  revalidatePath("/jeu/coureurs/[identifiant]", "page");
  revalidatePath("/jeu/effectif");
  redirect("/jeu/centre-de-soin?onglet=nutrition&plan=confirme");
}

async function requireAuthenticatedClient() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) redirect("/connexion");
  return supabase;
}

function revalidateHealthPaths() {
  revalidatePath("/jeu/centre-de-soin");
  revalidatePath("/jeu");
}

function redirectWithError(tab: string, message: string): never {
  redirect(
    `/jeu/centre-de-soin?onglet=${tab}&erreur=${encodeURIComponent(
      message.slice(0, 300)
    )}`
  );
}

function readValue(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value
  );
}

function isMedicalProtocol(value: string): value is MedicalProtocolCode {
  return value in MEDICAL_PROTOCOLS;
}

function isFormCampType(value: string): value is FormCampType {
  return value in FORM_CAMP_TYPES;
}

function isNutritionIntervention(
  value: string,
): value is NutritionInterventionCode {
  return value in NUTRITION_INTERVENTIONS;
}
