"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { authLogFields } from "@/lib/auth/log-fields";

import { createSupabaseServerClient } from "../../../lib/supabase/server";
import type { PasswordUpdateState } from "./password-update-state";

const passwordUpdateSchema = z
  .object({
    password: z
      .string()
      .min(
        12,
        "Le mot de passe doit contenir au moins 12 caractères."
      )
      .max(
        72,
        "Le mot de passe ne peut pas dépasser 72 caractères."
      ),

    passwordConfirmation: z.string(),
  })
  .refine(
    ({ password, passwordConfirmation }) =>
      password === passwordConfirmation,
    {
      message: "Les deux mots de passe ne correspondent pas.",
      path: ["passwordConfirmation"],
    }
  );

export async function updatePassword(
  _previousState: PasswordUpdateState,
  formData: FormData
): Promise<PasswordUpdateState> {
  const password = getFormValue(formData, "password");

  const passwordConfirmation = getFormValue(
    formData,
    "passwordConfirmation"
  );

  const validationResult = passwordUpdateSchema.safeParse({
    password,
    passwordConfirmation,
  });

  if (!validationResult.success) {
    return {
      status: "error",
      message: "Certains champs doivent être corrigés.",
      fieldErrors: validationResult.error.flatten().fieldErrors,
    };
  }

  const supabase = await createSupabaseServerClient();

  const { data: claimsData, error: claimsError } =
    await supabase.auth.getClaims();

  if (claimsError || !claimsData?.claims?.sub) {
    return {
      status: "error",
      message:
        "Le lien de récupération est invalide ou a expiré. Demande un nouveau lien.",
      fieldErrors: {},
    };
  }

  const { error: updateError } =
    await supabase.auth.updateUser({
      password: validationResult.data.password,
    });

  if (updateError) {
    if (updateError.code === "weak_password") {
      return {
        status: "error",
        message:
          "Le nouveau mot de passe n’est pas suffisamment sécurisé.",
        fieldErrors: {
          password: [
            "Choisis un mot de passe plus difficile à deviner.",
          ],
        },
      };
    }

    if (updateError.code === "same_password") {
      return {
        status: "error",
        message:
          "Le nouveau mot de passe doit être différent de l’ancien.",
        fieldErrors: {
          password: [
            "Choisis un mot de passe différent de celui utilisé actuellement.",
          ],
        },
      };
    }

    if (updateError.code === "session_not_found") {
      return {
        status: "error",
        message:
          "La session de récupération a expiré. Demande un nouveau lien.",
        fieldErrors: {},
      };
    }

    console.error(
      "Échec de la modification du mot de passe Supabase :",
      authLogFields(updateError)
    );

    return {
      status: "error",
      message:
        "Le mot de passe n’a pas pu être modifié. Réessaie dans quelques instants.",
      fieldErrors: {},
    };
  }

  // Revoke refresh tokens on all devices after recovery. If that request fails,
  // still ask the SDK to clear this browser's temporary recovery session.
  for (const scope of ["global", "local"] as const) {
    let failure: unknown;
    try {
      const { error } = await supabase.auth.signOut({ scope });
      if (!error) break;
      failure = error;
    } catch (error) {
      failure = error;
    }
    console.error(`[password-reset] sign-out ${scope} failed`, authLogFields(failure));
  }

  redirect("/connexion?status=password-updated");
}

function getFormValue(
  formData: FormData,
  fieldName: string
): string {
  const value = formData.get(fieldName);

  return typeof value === "string" ? value : "";
}
