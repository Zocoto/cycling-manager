"use server";

import { revalidatePath } from "next/cache";
import {
  normalizeContractReleaseTargets,
  parseContractReleaseRequest,
  type ContractReleaseResult,
  type ContractReleaseTargetsResult,
} from "@/lib/game/contract-release";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function loadContractReleaseTargetsAction(): Promise<ContractReleaseTargetsResult> {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return { status: "error", message: "Chargement indisponible. Reconnectez-vous puis réessayez." };
  }
  const { data, error } = await supabase.rpc("get_current_contract_release_targets");
  if (error) return { status: "error", message: "Impossible de charger les personnes. Réessayez." };
  return { status: "ready", targets: normalizeContractReleaseTargets(data) };
}

export async function redeemContractReleaseAction(form: FormData): Promise<ContractReleaseResult> {
  const request = parseContractReleaseRequest(form);
  if (!request) {
    return { status: "error", message: "Confirmez le licenciement définitif d’une seule personne." };
  }
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return { status: "error", message: "Chargement indisponible. Reconnectez-vous puis réessayez." };
  }
  const { data, error } = await supabase.rpc("redeem_current_contract_release", {
    p_target_type: request.targetType,
    p_target_id: request.targetId,
    p_request_id: request.requestId,
  });
  if (error) {
    const uncertain = !/^[0-9A-Z]{5}$/.test(error.code ?? "") || (error.code ?? "").startsWith("08");
    return {
      status: "error",
      message: uncertain
        ? "Le licenciement n’a pas pu être confirmé. Réessayez sans modifier votre sélection."
        : error.message.slice(0, 300),
      uncertain,
    };
  }
  const result = data && typeof data === "object" ? data as Record<string, unknown> : null;
  if (!result || result.targetType !== request.targetType || result.targetId !== request.targetId) {
    return { status: "error", uncertain: true, message: "Le licenciement n’a pas pu être confirmé. Réessayez sans modifier votre sélection." };
  }
  for (const path of [
    "/jeu", "/jeu/inventaire", "/jeu/objectifs", "/jeu/staff", "/jeu/finances",
    "/jeu/effectif", "/jeu/transferts", "/jeu/entrainement", "/jeu/preparation-course",
    "/jeu/calendrier", "/jeu/centre-de-formation", "/jeu/centre-de-soin",
    "/jeu/infrastructures", "/jeu/scouting", "/jeu/messagerie", "/jeu/materiel/equiper",
  ]) revalidatePath(path);
  revalidatePath("/jeu/coureurs/[identifiant]", "page");
  if (request.targetType === "rider") revalidatePath(`/jeu/coureurs/${request.targetId}`);
  return {
    status: "success",
    message: result.alreadyApplied === true
      ? "Personne déjà licenciée. Aucun objet supplémentaire n’a été consommé."
      : typeof result.message === "string" && result.message.trim()
        ? result.message.slice(0, 300)
        : "Le contrat a été rompu sans frais. Un Bon de sortie a été consommé.",
  };
}
