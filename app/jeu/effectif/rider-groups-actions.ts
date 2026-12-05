"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { MAX_RIDER_GROUPS, RIDER_GROUP_NAME_MAX_LENGTH, type RiderGroup } from "@/lib/game/rider-groups";
import { getRequestLocale } from "@/lib/i18n/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const riderGroupSchema = z.strictObject({
  id: z.uuid().optional(),
  name: z.string().max(200).transform((name) => name.trim().replace(/\s+/gu, " "))
    .pipe(z.string().min(1).max(RIDER_GROUP_NAME_MAX_LENGTH)),
  riderIds: z.array(z.uuid()).max(200),
});

async function groupError(code: string): Promise<{ ok: false; error: string }> {
  const locale = await getRequestLocale();
  const messages: Record<string, readonly [string, string]> = {
    rider_group_invalid: ["Vérifiez le nom et les coureurs du groupe.", "Check the group name and riders."],
    rider_group_no_team: ["Reconnectez-vous pour gérer vos groupes.", "Sign in again to manage your groups."],
    rider_group_invalid_roster: ["L’effectif a changé. Rechargez la page et réessayez.", "Your squad has changed. Reload the page and try again."],
    rider_group_not_found: ["Ce groupe n’existe plus.", "This group no longer exists."],
    rider_group_duplicate: ["Un groupe porte déjà ce nom.", "A group already has this name."],
    rider_group_limit: [`Vous pouvez créer jusqu’à ${MAX_RIDER_GROUPS} groupes.`, `You can create up to ${MAX_RIDER_GROUPS} groups.`],
  };
  const message = Object.hasOwn(messages, code) ? messages[code]
    : ["Impossible d’enregistrer le changement. Réessayez dans un instant.", "Could not save your change. Please try again shortly."];
  return { ok: false, error: message[locale === "en" ? 1 : 0] };
}

function revalidateRiderGroups() {
  revalidatePath("/jeu/effectif");
  revalidatePath("/jeu/courses/[slug]", "page");
}

export async function saveRiderGroupAction(input: { id?: string; name: string; riderIds: string[] }):
Promise<{ ok: true; group: RiderGroup } | { ok: false; error: string }> {
  const parsed = riderGroupSchema.safeParse(input);
  if (!parsed.success) return groupError("rider_group_invalid");

  // The RPC resolves the team from the authenticated session and verifies every rider.
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("save_current_team_rider_group", {
    p_group_id: parsed.data.id ?? null,
    p_name: parsed.data.name,
    p_rider_ids: parsed.data.riderIds,
  });
  if (error || !data) return groupError(error?.message ?? "");

  revalidateRiderGroups();
  return { ok: true, group: data as RiderGroup };
}

export async function deleteRiderGroupAction(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return groupError("rider_group_invalid");

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("delete_current_team_rider_group", { p_group_id: parsed.data });
  if (error) return groupError(error.message);
  if (data !== true) return groupError("rider_group_not_found");

  revalidateRiderGroups();
  return { ok: true };
}
