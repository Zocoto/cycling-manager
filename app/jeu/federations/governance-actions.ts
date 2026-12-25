"use server";

import { FIVE_WEEK_SEASON_DAY_COUNT } from "@/lib/game/season-clock";

import { refresh, revalidatePath } from "next/cache";
import { z } from "zod";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  ROMAN_ALPHABET_NAME_ERROR,
  usesRomanAlphabet,
} from "@/lib/roman-alphabet";

export type FederationGovernanceActionState = {
  status: "idle" | "success" | "error";
  message: string;
};

const countryCodeSchema = z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/);
const manifestoSchema = z.string().trim().min(40).max(800);
const candidateIdSchema = z.string().uuid();
const electionIdSchema = z.string().uuid();
const ballotChoiceSchema = z.tuple([z.union([candidateIdSchema, z.literal("blank")])]);
const hostingEventTypeSchema = z.enum([
  "world_championship_pro",
  "continental_championship_pro",
  "nations_cup_pro",
  "quadrennial_games_pro",
  "world_championship_junior",
  "continental_championship_junior",
]);
const raceNameSchema = z
  .string()
  .trim()
  .min(4)
  .max(80)
  .refine(usesRomanAlphabet, ROMAN_ALPHABET_NAME_ERROR);
const raceShortNameSchema = z
  .string()
  .trim()
  .min(2)
  .max(12)
  .regex(/^[\p{L}\p{N} -]+$/u)
  .refine(usesRomanAlphabet, ROMAN_ALPHABET_NAME_ERROR);
const federationRaceProjectIdSchema = z.string().uuid();
const federationRaceVoteChoiceSchema = z.enum(["approve", "reject"]);

const raceSegmentSchema = z
  .object({
    distanceKm: z.number().min(2).max(250),
    terrainType: z.enum(["flat", "climb", "descent"]),
    surfaceType: z.enum(["asphalt", "cobbles"]),
    averageGradientPct: z.number().min(-30).max(30),
  })
  .superRefine((segment, context) => {
    const validGradient =
      (segment.terrainType === "flat" && segment.averageGradientPct === 0) ||
      (segment.terrainType === "climb" && segment.averageGradientPct > 0) ||
      (segment.terrainType === "descent" && segment.averageGradientPct < 0);
    if (!validGradient) {
      context.addIssue({
        code: "custom",
        path: ["averageGradientPct"],
        message: "La pente doit correspondre au relief choisi.",
      });
    }
  });

const raceStageSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(3)
      .max(80)
      .refine(usesRomanAlphabet, ROMAN_ALPHABET_NAME_ERROR),
    stageType: z.enum([
      "road",
      "individual_time_trial",
      "team_time_trial",
      "prologue",
    ]),
    profileType: z.enum([
      "flat",
      "hilly",
      "mountain",
      "cobbles",
      "time_trial",
      "mixed",
    ]),
    segments: z.array(raceSegmentSchema).min(1).max(12),
  })
  .superRefine((stage, context) => {
    const distance = stage.segments.reduce(
      (total, segment) => total + segment.distanceKm,
      0,
    );
    if (distance < 5 || distance > 350) {
      context.addIssue({
        code: "custom",
        path: ["segments"],
        message: "Une étape doit mesurer entre 5 et 350 km.",
      });
    }
    const isTimed =
      stage.stageType === "individual_time_trial" ||
      stage.stageType === "team_time_trial" ||
      stage.stageType === "prologue";
    if (isTimed !== (stage.profileType === "time_trial")) {
      context.addIssue({
        code: "custom",
        path: ["profileType"],
        message: "Une épreuve chronométrée doit utiliser le profil chrono.",
      });
    }
    if (stage.stageType === "prologue" && distance > 30) {
      context.addIssue({
        code: "custom",
        path: ["segments"],
        message: "Un prologue ne peut pas dépasser 30 km.",
      });
    }
  });

const raceBlueprintSchema = z
  .object({
    raceFormat: z.enum(["one_day", "stage_race"]),
    categoryCode: z.enum(["continental", "national", "regional"]),
    startDay: z.number().int().min(2, "La J1 est réservée à la préparation de la saison.").max(FIVE_WEEK_SEASON_DAY_COUNT),
    startSlot: z.enum(["early", "late"]),
    stages: z.array(raceStageSchema).min(1).max(8),
  })
  .superRefine((blueprint, context) => {
    if (blueprint.raceFormat === "one_day" && blueprint.stages.length !== 1) {
      context.addIssue({
        code: "custom",
        path: ["stages"],
        message: "Une classique doit comporter une seule étape.",
      });
    }
    if (blueprint.raceFormat === "stage_race" && blueprint.stages.length < 2) {
      context.addIssue({
        code: "custom",
        path: ["stages"],
        message: "Un tour doit comporter au moins deux étapes.",
      });
    }
    const firstSlot =
      (blueprint.startDay - 1) * 2 + (blueprint.startSlot === "late" ? 1 : 0);
    if (firstSlot + blueprint.stages.length > FIVE_WEEK_SEASON_DAY_COUNT * 2) {
      context.addIssue({
        code: "custom",
        path: ["startDay"],
        message: "Le parcours dépasse la fin de la saison.",
      });
    }
  });

function refreshFederationElection(countryCode: string) {
  revalidatePath(`/jeu/federations/${countryCode.toLowerCase()}`);
  revalidatePath("/jeu");
  refresh();
}

export async function claimFederationPresidencyAction(
  _previousState: FederationGovernanceActionState,
  formData: FormData,
): Promise<FederationGovernanceActionState> {
  const countryCode = countryCodeSchema.safeParse(formData.get("countryCode"));
  const manifesto = manifestoSchema.safeParse(formData.get("manifesto"));
  if (!countryCode.success || !manifesto.success) {
    return { status: "error", message: "La profession de foi doit contenir entre 40 et 800 caractères." };
  }
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return { status: "error", message: "Votre session a expiré." };
  const result = await supabase.rpc("claim_national_federation_presidency", {
    p_country_code: countryCode.data,
    p_manifesto: manifesto.data.replace(/\s+/g, " "),
  });
  if (result.error) {
    console.error("Échec de revendication fédérale :", { code: result.error.code });
    if (result.error.code === "P0002") {
      revalidatePath(`/jeu/federations/${countryCode.data.toLowerCase()}`);
      refresh();
    }
    return { status: "error", message: result.error.message || "L’élection n’a pas pu être ouverte." };
  }
  revalidatePath(`/jeu/nations/${countryCode.data.toLowerCase()}`);
  refreshFederationElection(countryCode.data);
  return { status: "success", message: "Le scrutin est ouvert : 24 heures de candidatures, puis 48 heures de vote. Consultez les candidatures et pensez à voter." };
}

export async function submitFederationCandidacyAction(
  _previousState: FederationGovernanceActionState,
  formData: FormData,
): Promise<FederationGovernanceActionState> {
  const countryCode = countryCodeSchema.safeParse(formData.get("countryCode"));
  const manifesto = manifestoSchema.safeParse(formData.get("manifesto"));
  if (!countryCode.success || !manifesto.success) {
    return {
      status: "error",
      message: "La profession de foi doit contenir entre 40 et 800 caractères.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authenticationError,
  } = await supabase.auth.getUser();
  if (authenticationError || !user) {
    return { status: "error", message: "Votre session a expiré." };
  }

  const result = await supabase.rpc(
    "submit_national_federation_candidacy",
    {
      p_country_code: countryCode.data,
      p_manifesto: manifesto.data.replace(/\s+/g, " "),
    },
  );
  if (result.error) {
    console.error("Échec de candidature fédérale :", {
      code: result.error.code,
      message: result.error.message,
    });
    return {
      status: "error",
      message: result.error.message || "La candidature n’a pas été enregistrée.",
    };
  }

  refreshFederationElection(countryCode.data);
  return {
    status: "success",
    message:
      "Votre candidature est déposée et visible par tous les membres de la fédération.",
  };
}

export async function declineFederationCandidacyAction(
  _previousState: FederationGovernanceActionState,
  formData: FormData,
): Promise<FederationGovernanceActionState> {
  const countryCode = countryCodeSchema.safeParse(formData.get("countryCode"));
  const electionId = electionIdSchema.safeParse(formData.get("electionId"));
  if (!countryCode.success || !electionId.success) {
    return { status: "error", message: "Ce scrutin est invalide." };
  }
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return { status: "error", message: "Votre session a expiré." };

  const result = await supabase.rpc("decline_national_federation_candidacy", {
    p_election_id: electionId.data,
  });
  if (result.error) {
    return { status: "error", message: result.error.message || "Votre choix n’a pas été enregistré." };
  }
  refreshFederationElection(countryCode.data);
  return { status: "success", message: "Le rappel de candidature est désactivé pour ce scrutin." };
}

export async function voteFederationPresidentAction(
  _previousState: FederationGovernanceActionState,
  formData: FormData,
): Promise<FederationGovernanceActionState> {
  const countryCode = countryCodeSchema.safeParse(formData.get("countryCode"));
  const electionId = electionIdSchema.safeParse(formData.get("electionId"));
  const choice = ballotChoiceSchema.safeParse(formData.getAll("candidateId"));
  if (!countryCode.success || !electionId.success || !choice.success) {
    return { status: "error", message: "Choisissez un candidat ou le vote blanc." };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authenticationError,
  } = await supabase.auth.getUser();
  if (authenticationError || !user) {
    return { status: "error", message: "Votre session a expiré." };
  }

  const [candidate] = choice.data;
  const blank = candidate === "blank";
  const result = await supabase.rpc("cast_national_federation_ballot", {
    p_election_id: electionId.data,
    p_candidate_id: blank ? null : candidate,
    p_blank: blank,
  });
  if (result.error) {
    console.error("Échec de vote fédéral :", {
      code: result.error.code,
      message: result.error.message,
    });
    return {
      status: "error",
      message: result.error.message || "Votre vote n’a pas été enregistré.",
    };
  }

  refreshFederationElection(countryCode.data);
  return {
    status: "success",
    message: blank
      ? "Votre vote blanc est enregistré. Vous pouvez le modifier jusqu’à la clôture du scrutin."
      : "Votre voix est enregistrée. Vous pouvez la modifier jusqu’à la clôture du scrutin.",
  };
}

export async function saveFederationRaceDraftAction(
  _previousState: FederationGovernanceActionState,
  formData: FormData,
): Promise<FederationGovernanceActionState> {
  const countryCode = countryCodeSchema.safeParse(formData.get("countryCode"));
  const name = raceNameSchema.safeParse(formData.get("name"));
  const shortName = raceShortNameSchema.safeParse(formData.get("shortName"));
  const rawBlueprint = formData.get("blueprint");
  let decodedBlueprint: unknown = null;
  try {
    decodedBlueprint =
      typeof rawBlueprint === "string" && rawBlueprint.length <= 40_000
        ? JSON.parse(rawBlueprint)
        : null;
  } catch {
    decodedBlueprint = null;
  }
  const blueprint = raceBlueprintSchema.safeParse(decodedBlueprint);
  if (
    !countryCode.success ||
    !name.success ||
    !shortName.success ||
    !blueprint.success
  ) {
    return {
      status: "error",
      message:
        blueprint.error?.issues[0]?.message ??
        "Le dossier de course est incomplet ou contient une valeur invalide.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authenticationError,
  } = await supabase.auth.getUser();
  if (authenticationError || !user) {
    return { status: "error", message: "Votre session a expiré." };
  }

  const result = await supabase.rpc("save_national_federation_race_draft", {
    p_country_code: countryCode.data,
    p_name: name.data.replace(/\s+/g, " "),
    p_short_name: shortName.data.replace(/\s+/g, " ").toUpperCase(),
    p_race_format: blueprint.data.raceFormat,
    p_category_code: blueprint.data.categoryCode,
    p_start_day_number: blueprint.data.startDay,
    p_start_day_slot: blueprint.data.startSlot,
    p_stage_blueprint: blueprint.data.stages,
  });
  if (result.error) {
    console.error("Échec d’enregistrement du brouillon de course :", {
      code: result.error.code,
      message: result.error.message,
    });
    return {
      status: "error",
      message:
        result.error.message || "Le brouillon de course n’a pas été enregistré.",
    };
  }

  revalidatePath(`/jeu/federations/${countryCode.data.toLowerCase()}`);
  refresh();
  return {
    status: "success",
    message: "Le brouillon est enregistré. Il reste modifiable avant le vote.",
  };
}

export async function submitFederationRaceVoteAction(
  _previousState: FederationGovernanceActionState,
  formData: FormData,
): Promise<FederationGovernanceActionState> {
  return runFederationRaceProjectAction({
    formData,
    rpcName: "submit_national_federation_race_vote",
    pendingMessage: "Le projet a été soumis aux membres pour 24 heures.",
    errorFallback: "Le scrutin n’a pas pu être ouvert.",
  });
}

export async function castFederationRaceVoteAction(
  _previousState: FederationGovernanceActionState,
  formData: FormData,
): Promise<FederationGovernanceActionState> {
  const choice = federationRaceVoteChoiceSchema.safeParse(
    formData.get("choice"),
  );
  if (!choice.success) {
    return { status: "error", message: "Ce choix de vote est invalide." };
  }
  return runFederationRaceProjectAction({
    formData,
    rpcName: "vote_national_federation_race",
    extraParameters: { p_choice: choice.data },
    pendingMessage: "Votre vote est enregistré et reste modifiable jusqu’à la clôture.",
    errorFallback: "Votre vote n’a pas pu être enregistré.",
  });
}

async function runFederationRaceProjectAction({
  formData,
  rpcName,
  extraParameters = {},
  pendingMessage,
  errorFallback,
}: {
  formData: FormData;
  rpcName:
    | "submit_national_federation_race_vote"
    | "vote_national_federation_race";
  extraParameters?: Record<string, string>;
  pendingMessage: string;
  errorFallback: string;
}): Promise<FederationGovernanceActionState> {
  const countryCode = countryCodeSchema.safeParse(formData.get("countryCode"));
  const projectId = federationRaceProjectIdSchema.safeParse(
    formData.get("projectId"),
  );
  if (!countryCode.success || !projectId.success) {
    return { status: "error", message: "Ce projet de course est invalide." };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authenticationError,
  } = await supabase.auth.getUser();
  if (authenticationError || !user) {
    return { status: "error", message: "Votre session a expiré." };
  }

  const result = await supabase.rpc(rpcName, {
    p_country_code: countryCode.data,
    p_project_id: projectId.data,
    ...extraParameters,
  });
  if (result.error) {
    console.error(`Échec de l’action ${rpcName} :`, {
      code: result.error.code,
      message: result.error.message,
    });
    return { status: "error", message: result.error.message || errorFallback };
  }

  revalidatePath(`/jeu/federations/${countryCode.data.toLowerCase()}`);
  refresh();
  return { status: "success", message: pendingMessage };
}

export async function manageFederationHostingCandidacyAction(
  _previousState: FederationGovernanceActionState,
  formData: FormData,
): Promise<FederationGovernanceActionState> {
  const countryCode = countryCodeSchema.safeParse(formData.get("countryCode"));
  const withdraw = formData.get("intent") === "withdraw";
  if (withdraw) return withdrawFederationHostingCandidacyAction(_previousState, formData);
  const eventType = hostingEventTypeSchema.safeParse(formData.get("eventType"));
  if (!countryCode.success || !eventType.success) {
    return { status: "error", message: "Cette candidature d’accueil est invalide." };
  }

  // The RPC verifies the session and the current elected mandate.
  const supabase = await createSupabaseServerClient();
  const result = await supabase.rpc(
    "submit_national_federation_hosting_candidacy",
    {
      p_country_code: countryCode.data,
      p_event_type: eventType.data,
    },
  );
  if (result.error) {
    console.error("Échec de la candidature d’accueil fédérale :", {
      code: result.error.code,
      message: result.error.message,
    });
    return {
      status: "error",
      message: result.error.message || "La candidature d’accueil n’a pas été enregistrée.",
    };
  }

  revalidatePath(`/jeu/federations/${countryCode.data.toLowerCase()}`);
  refresh();
  return {
    status: "success",
    message:
      "La candidature est publique. Le coût ne sera débité que si le pays est retenu.",
  };
}

async function withdrawFederationHostingCandidacyAction(
  _previousState: FederationGovernanceActionState,
  formData: FormData,
): Promise<FederationGovernanceActionState> {
  const countryCode = countryCodeSchema.safeParse(formData.get("countryCode"));
  const candidacyId = candidateIdSchema.safeParse(formData.get("candidacyId"));
  if (!countryCode.success || !candidacyId.success) {
    return { status: "error", message: "Cette candidature d’accueil est invalide." };
  }

  const supabase = await createSupabaseServerClient();
  const result = await supabase.rpc("withdraw_national_federation_hosting_candidacy", {
    p_country_code: countryCode.data,
    p_candidacy_id: candidacyId.data,
  });
  if (result.error) {
    return { status: "error", message: result.error.message || "Le retrait de la candidature a échoué." };
  }

  revalidatePath(`/jeu/federations/${countryCode.data.toLowerCase()}`);
  refresh();
  return { status: "success", message: "La candidature est retirée. La garantie est de nouveau disponible." };
}

const raceDecisionSchema = z.discriminatedUnion("intent", [
  z.object({
    intent: z.literal("propose"), countryCode: countryCodeSchema,
    raceId: z.string().uuid(), action: z.enum(["promote", "demote", "retire"]),
  }),
  z.object({
    intent: z.literal("vote"), countryCode: countryCodeSchema,
    changeId: z.string().uuid(), choice: z.enum(["approve", "reject"]),
  }),
]);

export async function manageFederationCourseAction(
  _previous: FederationGovernanceActionState,
  formData: FormData,
): Promise<FederationGovernanceActionState> {
  const parsed = raceDecisionSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: "Décision de course invalide." };
  const input = parsed.data;
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return { status: "error", message: "Votre session a expiré." };

  const result = input.intent === "propose"
    ? await supabase.rpc("propose_national_federation_race_change", {
        p_country_code: input.countryCode, p_race_id: input.raceId, p_action: input.action,
      })
    : await supabase.rpc("vote_national_federation_race_change", {
        p_country_code: input.countryCode, p_change_id: input.changeId, p_choice: input.choice,
      });
  if (result.error) {
    console.error("Décision de course refusée", result.error.code);
    return {
      status: "error",
      message: result.error.code === "P0001" ? result.error.message : "La décision n’a pas pu être enregistrée. Actualisez la page.",
    };
  }
  revalidatePath("/jeu/federations/" + input.countryCode.toLowerCase());
  revalidatePath("/jeu/calendrier");
  refresh();
  return { status: "success", message: input.intent === "vote" ? "Vote enregistré." : "Le scrutin est ouvert pour 24 h." };
}
