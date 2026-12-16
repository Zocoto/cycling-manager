"use server";

import { revalidatePath } from "next/cache";
import {
  normalizeEquipmentRndRewardTargets, parseEquipmentRndRewardRequest, readEquipmentRndRewardReceipt,
  type EquipmentRndRewardResult, type EquipmentRndRewardTargetsResult,
} from "@/lib/game/equipment-rnd-rewards";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const UNCERTAIN_MESSAGE = "L’accélération n’a pas pu être confirmée. Réessayez sans modifier votre sélection.";

export async function loadEquipmentRndRewardTargetsAction(): Promise<EquipmentRndRewardTargetsResult> {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { status: "error", message: "Chargement indisponible. Reconnectez-vous puis réessayez." };
  const { data, error } = await supabase.rpc("get_current_equipment_rnd_reward_targets");
  if (error) return { status: "error", message: "Impossible de charger les recherches. Réessayez." };
  return { status: "ready", projects: normalizeEquipmentRndRewardTargets(data) };
}

export async function redeemEquipmentRndTimeRewardAction(form: FormData): Promise<EquipmentRndRewardResult> {
  const request = parseEquipmentRndRewardRequest(form);
  if (!request) return { status: "error", message: "Choisissez une recherche et une quantité entière valide." };
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { status: "error", message: "Chargement indisponible. Reconnectez-vous puis réessayez." };
  const { data, error } = await supabase.rpc("redeem_equipment_rnd_time_reward", {
    p_reward_key: request.rewardKey,
    p_project_id: request.projectId,
    p_quantity: request.quantity,
    p_request_id: request.requestId,
  });
  if (error) {
    const uncertain = !/^[0-9A-Z]{5}$/.test(error.code ?? "") || (error.code ?? "").startsWith("08");
    return { status: "error", uncertain, message: uncertain ? UNCERTAIN_MESSAGE : error.message.slice(0, 300) };
  }
  const receipt = readEquipmentRndRewardReceipt(data, request);
  if (!receipt) return { status: "error", uncertain: true, message: UNCERTAIN_MESSAGE };
  for (const path of ["/jeu", "/jeu/inventaire", "/jeu/objectifs", "/jeu/materiel", "/jeu/materiel/laboratoire"]) revalidatePath(path);
  return { status: "success", ...receipt,
    message: receipt.alreadyApplied
      ? "Cette accélération a déjà été appliquée. Aucun objet supplémentaire n’a été consommé."
      : "La recherche R&D a été accélérée. Il reste au moins un jour d’essais." };
}
