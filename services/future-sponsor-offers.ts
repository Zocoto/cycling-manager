import "server-only";

import { gameSeasonDayCount, getSeasonNegotiationStartDay } from "@/lib/game/season-clock";
import { SPONSORS } from "@/data/sponsors";
import {
  isFutureSponsoringWindowOpen,
  isSponsoringUnlocked,
} from "@/lib/gameplay-rules";
import type { TeamSponsorCountryAffinity } from "@/lib/game/sponsor-nationality-affinity";
import {
  getSponsorNegotiationBudgetCeiling,
  isSponsorObjectiveDifficulty,
  type SponsorObjectiveDifficulty,
} from "@/lib/game/sponsor-negotiation";
import { calculateSponsorRenewalBudget } from "@/lib/game/sponsor-renewal-budget";
import {
  readSponsorRenewalAssessment,
  type SponsorRenewalAssessment,
} from "@/lib/game/sponsor-renewal-assessment";
import {
  resolveSponsorSportingPhilosophy,
  type SponsorSportingPhilosophy,
} from "@/lib/game/sponsor-philosophy";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  ensureAndLoadSponsorObjectives,
  RIDER_RECRUITMENT_OBJECTIVE_OFFER_GENERATION_VERSION,
  type SponsorOfferObjectiveContext,
} from "@/services/persisted-sponsor-objectives";
import type {
  PersistedSponsorOffer,
  SponsorOfferStatus,
} from "@/services/persisted-sponsor-offers";
import {
  generateSponsorProposals,
  isSponsorEligibleForTeamAffinity,
} from "@/services/sponsor-proposals";
import { loadTeamSponsorCountryAffinity } from "@/services/sponsor-team-affinity";
import type { Sponsor } from "@/types/sponsor";


const DEFAULT_PROPOSAL_COUNT = 3;
const SPONSOR_OFFER_GENERATION_VERSION = 6;
const PREFERRED_SPONSOR_OFFER_GENERATION_VERSION = 7;
const INTERNATIONAL_SCHOOL_OFFER_GENERATION_VERSION = 9;
const DIRECTOR_COUNTRY_OFFER_GENERATION_VERSION = 10;

export type FutureSponsorOfferMode =
  | "renewal"
  | "replacement"
  | "first-contract";

export type FutureSponsorSeason = {
  id: string;
  name: string;
  gameYear: number;
};

export type FutureSponsorOfferPackage = {
  mode: FutureSponsorOfferMode;
  season: FutureSponsorSeason;
  offers: PersistedSponsorOffer[];
  renewalAssessment?: SponsorRenewalAssessment;
};

export type FutureSponsorOfferRequest = {
  authUserId: string;
  teamId: string;
  activeSeason: {
    id: string;
    name: string;
    gameYear: number;
    currentDayNumber: number;
    startsOn: string;
    endsOn: string;
  };
  mode: FutureSponsorOfferMode;
  currentContractId?: string | null;
  currentSponsorCatalogKey: string | null;
  currentSponsorSportingPhilosophy?: SponsorSportingPhilosophy | null;
  currentSponsorBudget: number | null;
  currentSponsorSatisfactionScore: number | null;
  excludedSponsorCatalogKey: string | null;
};

type SupabaseAdminClient = ReturnType<
  typeof createSupabaseAdminClient
>;

type SportingDirectorRow = {
  id: string;
  reputation_points: number;
  country_id: string | null;
};

type SeasonRow = {
  id: string;
  game_year: number;
  name: string;
  starts_on: string;
  ends_on: string;
  status: "planned" | "active" | "completed" | "cancelled";
  current_day_number: number | null;
};

type TeamSeasonRow = {
  registration_country_id: string;
  display_name: string;
  short_name: string | null;
  currency_code: string;
};

type SponsorRegistryRow = {
  id: string;
  catalog_key: string;
};

type SponsorOfferRow = {
  id: string;
  sponsor_id: string;
  budget_per_season: number | string;
  base_budget_per_season: number | string;
  negotiation_budget_ceiling: number | string;
  objective_difficulty: SponsorObjectiveDifficulty;
  contract_duration_seasons: number;
  status: SponsorOfferStatus;
  generation_version: number;
};

type SponsorContractRow = {
  sponsor_id: string;
  start_season_id: string;
  contract_duration_seasons: number;
  status: "planned" | "active";
};

type ContractStartSeasonRow = {
  id: string;
  game_year: number;
};

type GeneratedFutureProposal = {
  sponsor: Sponsor;
  proposedBudget: number;
  contractDurationSeasons: number;
  isRenewal: boolean;
};

type ReservedSponsorOfferRow = {
  sponsor_id: string;
};

export async function getOrCreateFutureSponsorOffersForAuthUser(
  request: FutureSponsorOfferRequest,
  attempt = 0,
): Promise<FutureSponsorOfferPackage> {
  const {
    authUserId,
    teamId,
    activeSeason,
    mode,
    currentContractId,
    currentSponsorCatalogKey,
    currentSponsorSportingPhilosophy,
    currentSponsorBudget,
    currentSponsorSatisfactionScore,
    excludedSponsorCatalogKey,
  } = request;
  const normalizedAuthUserId = authUserId.trim();
  const normalizedTeamId = teamId.trim();

  if (!normalizedAuthUserId) {
    throw new Error(
      "L’identifiant du joueur authentifié est obligatoire."
    );
  }

  if (!normalizedTeamId) {
    throw new Error(
      "L’identifiant de l’équipe est obligatoire."
    );
  }

  if (!isFutureSponsoringWindowOpen(activeSeason.currentDayNumber, activeSeason.gameYear)) {
    throw new Error(
      `Les offres pour la saison suivante ouvrent au jour ${getSeasonNegotiationStartDay(activeSeason.gameYear)}.`
    );
  }

  const supabase = createSupabaseAdminClient();

  const {
    data: sportingDirector,
    error: sportingDirectorError,
  } = await supabase
    .from("sporting_directors")
    .select("id, reputation_points, country_id")
    .eq("auth_user_id", normalizedAuthUserId)
    .eq("status", "active")
    .maybeSingle<SportingDirectorRow>();

  if (sportingDirectorError || !sportingDirector) {
    throw new Error(
      "Impossible de retrouver le profil du Directeur Sportif."
    );
  }

  if (!isSponsoringUnlocked(sportingDirector.reputation_points)) {
    throw new Error(
      "Votre réputation ne permet pas encore d’accéder à de nouvelles offres de sponsoring."
    );
  }

  const targetSeason = await ensureNextSeason({
    supabase,
    activeSeason,
  });

  await ensureTeamSeason({
    supabase,
    teamId: normalizedTeamId,
    activeSeasonId: activeSeason.id,
    targetSeasonId: targetSeason.id,
  });

  let renewalAssessment: SponsorRenewalAssessment | undefined;
  if (mode === "renewal") {
    if (!currentContractId) throw new Error("Le contrat à renouveler est introuvable.");
    const { data, error } = await supabase.rpc("get_sponsor_renewal_assessment", {
      p_contract_id: currentContractId,
      p_sporting_director_id: sportingDirector.id,
      p_target_season_id: targetSeason.id,
    });
    if (error) throw new Error(`Impossible de vérifier la reconduction : ${error.message}`);
    renewalAssessment = readSponsorRenewalAssessment(data);
  }

  const { data: existingOfferRows, error: existingOffersError } =
    await supabase
      .from("sponsor_offers")
      .select(
        `
          id,
          sponsor_id,
          budget_per_season,
          base_budget_per_season,
          negotiation_budget_ceiling,
          objective_difficulty,
          contract_duration_seasons,
          status,
          generation_version
        `
      )
      .eq("sporting_director_id", sportingDirector.id)
      .eq("season_id", targetSeason.id)
      .in("status", ["draft", "open"])
      .order("created_at", { ascending: true })
      .returns<SponsorOfferRow[]>();

  if (existingOffersError) {
    throw new Error(
      `Impossible de récupérer les offres de la saison suivante : ${existingOffersError.message}`
    );
  }

  const unavailableSponsorCatalogKeys =
    await getUnavailableSponsorCatalogKeysForGameYear({
      supabase,
      targetGameYear: targetSeason.gameYear,
      targetSeasonId: targetSeason.id,
      sportingDirectorId: sportingDirector.id,
    });
  const unavailableSponsorCatalogKeySet = new Set(
    unavailableSponsorCatalogKeys
  );
  const countryAffinity = await loadTeamSponsorCountryAffinity({
    supabase,
    teamId: normalizedTeamId,
    seasonId: activeSeason.id,
    directorCountryId: sportingDirector.country_id,
  });
  const baseGenerationVersion =
    countryAffinity.internationalSchoolAffinities.length > 0
      ? INTERNATIONAL_SCHOOL_OFFER_GENERATION_VERSION
      : countryAffinity.preferredSponsorIds.length > 0
      ? PREFERRED_SPONSOR_OFFER_GENERATION_VERSION
      : SPONSOR_OFFER_GENERATION_VERSION;
  const generationVersion = Math.max(
    baseGenerationVersion,
    countryAffinity.directorCountryCode &&
      countryAffinity.directorCountryCode !== countryAffinity.teamCountryCode
      ? DIRECTOR_COUNTRY_OFFER_GENERATION_VERSION
      : 0,
  );

  const existingOffers = await hydrateFutureSponsorOffers({
    supabase,
    offerRows: existingOfferRows ?? [],
    renewalSponsorCatalogKey: mode === "renewal" ? currentSponsorCatalogKey : null,
    renewalSportingPhilosophy: currentSponsorSportingPhilosophy,
  });
  const rowById = new Map((existingOfferRows ?? []).map((row) => [row.id, row]));
  const retainedOffers = existingOffers.filter((offer) =>
    (rowById.get(offer.id)?.generation_version ?? 0) >= generationVersion &&
    !(offer.isRenewal && renewalAssessment?.refused) &&
    isSponsorEligibleForTeamAffinity({
      sponsor: offer.sponsor,
      reputationPoints: sportingDirector.reputation_points,
      teamCountryCode: countryAffinity.teamCountryCode,
      rosterMajorityCountryCode: countryAffinity.rosterMajorityCountryCode,
    }) &&
    (!unavailableSponsorCatalogKeySet.has(offer.sponsor.id) || offer.isRenewal)
  );
  const retainedIds = new Set(retainedOffers.map((offer) => offer.id));
  const discardedIds = (existingOfferRows ?? []).filter((row) => !retainedIds.has(row.id)).map((row) => row.id);

  if (discardedIds.length > 0) {
    const { error: withdrawIncompleteOffersError } = await supabase
      .from("sponsor_offers")
      .update({ status: "withdrawn" })
      .in("id", discardedIds)
      .in("status", ["draft", "open"]);

    if (withdrawIncompleteOffersError) {
      throw new Error(
        `Impossible d’actualiser les offres disponibles : ${withdrawIncompleteOffersError.message}`
      );
    }
  }

  const generatedProposals = createFutureProposals({
    mode,
    directorReputation: sportingDirector.reputation_points,
    unavailableSponsorCatalogKeys,
    currentSponsorCatalogKey,
    currentSponsorBudget,
    currentSponsorSatisfactionScore,
    excludedSponsorCatalogKey,
    countryAffinity,
    renewalAllowed: !renewalAssessment?.refused,
    retainedSponsorKeys: retainedOffers.map((offer) => offer.sponsor.id),
    // Concurrent visits choose the same missing slots; uniqueness then permits a bounded retry.
    random: createOfferRandom(`${sportingDirector.id}:${targetSeason.id}:${retainedOffers.map((offer) => offer.sponsor.id).sort().join(",")}`),
  });

  // A refused renewal must not hide one or two usable alternatives when the market is scarce.
  if (mode !== "renewal" && generatedProposals.length + retainedOffers.length < DEFAULT_PROPOSAL_COUNT) {
    throw new Error(
      `Le catalogue ne contient que ${generatedProposals.length + retainedOffers.length} sponsor(s) éligible(s), alors que ${DEFAULT_PROPOSAL_COUNT} offres sont nécessaires.`
    );
  }

  const retainedRows = (existingOfferRows ?? []).filter((row) => retainedIds.has(row.id));
  if (generatedProposals.length === 0) {
    return {
      mode, season: targetSeason, renewalAssessment,
      offers: await hydrateFutureSponsorOffersWithObjectives({
        supabase, seasonId: targetSeason.id, teamId: normalizedTeamId,
        teamReputationPoints: sportingDirector.reputation_points,
        offerRows: retainedRows, hydratedOffers: retainedOffers,
        renewalSponsorCatalogKey: mode === "renewal" ? currentSponsorCatalogKey : null,
        renewalSportingPhilosophy: currentSponsorSportingPhilosophy,
      }),
    };
  }

  const proposedCatalogKeys = generatedProposals.map(
    (proposal) => proposal.sponsor.id
  );

  const {
    data: sponsorRegistryRows,
    error: sponsorRegistryError,
  } = await supabase
    .from("sponsors")
    .select("id, catalog_key")
    .in("catalog_key", proposedCatalogKeys)
    .eq("status", "active")
    .returns<SponsorRegistryRow[]>();

  if (sponsorRegistryError) {
    throw new Error(
      `Impossible de retrouver le registre des sponsors : ${sponsorRegistryError.message}`
    );
  }

  const sponsorRegistryByCatalogKey = new Map(
    (sponsorRegistryRows ?? []).map((sponsor) => [
      sponsor.catalog_key,
      sponsor.id,
    ])
  );

  const missingCatalogKeys = proposedCatalogKeys.filter(
    (catalogKey) => !sponsorRegistryByCatalogKey.has(catalogKey)
  );

  if (missingCatalogKeys.length > 0) {
    throw new Error(
      `Sponsors absents du registre Supabase : ${missingCatalogKeys.join(
        ", "
      )}. Lance npm run sponsors:sync.`
    );
  }

  const availableFrom = new Date().toISOString();

  const offerRowsToInsert = generatedProposals.map((proposal) => {
    const sponsorRegistryId = sponsorRegistryByCatalogKey.get(
      proposal.sponsor.id
    );

    if (!sponsorRegistryId) {
      throw new Error(
        `Identifiant Supabase introuvable pour ${proposal.sponsor.id}.`
      );
    }

    return {
      sponsor_id: sponsorRegistryId,
      season_id: targetSeason.id,
      sporting_director_id: sportingDirector.id,
      title: proposal.isRenewal
        ? `Renouvellement avec ${proposal.sponsor.name}`
        : `Proposition de ${proposal.sponsor.name}`,
      description: proposal.sponsor.description,
      budget_per_season: proposal.proposedBudget,
      base_budget_per_season: proposal.proposedBudget,
      negotiation_budget_ceiling: getSponsorNegotiationBudgetCeiling({
        baseBudget: proposal.proposedBudget,
        sponsorMaximumBudget: proposal.sponsor.budgetRange.max,
      }),
      objective_difficulty: "balanced",
      currency_code: "EUR",
      contract_duration_seasons:
        proposal.contractDurationSeasons,
      available_from: availableFrom,
      available_until: null,
      status: "open",
      generation_version: Math.max(
        generationVersion,
        RIDER_RECRUITMENT_OBJECTIVE_OFFER_GENERATION_VERSION,
      ),
    };
  });

  const {
    data: insertedOfferRows,
    error: insertOffersError,
  } = await supabase
    .from("sponsor_offers")
    .insert(offerRowsToInsert)
    .select(
      `
        id,
        sponsor_id,
        budget_per_season,
        base_budget_per_season,
        negotiation_budget_ceiling,
        objective_difficulty,
        contract_duration_seasons,
        status,
        generation_version
      `
    )
    .returns<SponsorOfferRow[]>();

  if (insertOffersError) {
    if (insertOffersError.code === "23505" && attempt < 1) {
      return getOrCreateFutureSponsorOffersForAuthUser(request, attempt + 1);
    }
    throw new Error(
      `Impossible d’enregistrer les offres de la saison suivante : ${insertOffersError.message}`
    );
  }

  return {
    mode,
    season: targetSeason,
    renewalAssessment,
    offers: await hydrateFutureSponsorOffersWithObjectives({
      supabase,
      seasonId: targetSeason.id,
      teamReputationPoints: sportingDirector.reputation_points,
      teamId: normalizedTeamId,
      offerRows: [...retainedRows, ...(insertedOfferRows ?? [])],
      renewalSponsorCatalogKey:
        mode === "renewal"
          ? currentSponsorCatalogKey
          : null,
      renewalSportingPhilosophy: currentSponsorSportingPhilosophy,
    }),
  };
}

function createFutureProposals({
  mode,
  directorReputation,
  unavailableSponsorCatalogKeys,
  currentSponsorCatalogKey,
  currentSponsorBudget,
  currentSponsorSatisfactionScore,
  excludedSponsorCatalogKey,
  countryAffinity,
  renewalAllowed,
  retainedSponsorKeys,
  random,
}: {
  mode: FutureSponsorOfferMode;
  directorReputation: number;
  unavailableSponsorCatalogKeys: readonly string[];
  currentSponsorCatalogKey: string | null;
  currentSponsorBudget: number | null;
  currentSponsorSatisfactionScore: number | null;
  excludedSponsorCatalogKey: string | null;
  countryAffinity: TeamSponsorCountryAffinity;
  renewalAllowed: boolean;
  retainedSponsorKeys: readonly string[];
  random: () => number;
}): GeneratedFutureProposal[] {
  const unavailableSponsorIds = new Set(
    [...unavailableSponsorCatalogKeys, ...retainedSponsorKeys]
  );

  if (excludedSponsorCatalogKey) {
    unavailableSponsorIds.add(excludedSponsorCatalogKey);
  }

  if (mode === "renewal") {
    if (!currentSponsorCatalogKey) {
      throw new Error(
        "Le sponsor à renouveler est introuvable."
      );
    }

    if (
      currentSponsorBudget === null ||
      currentSponsorSatisfactionScore === null
    ) {
      throw new Error(
        "Le budget et la satisfaction du sponsor à renouveler sont introuvables."
      );
    }

    const currentSponsor = SPONSORS.find(
      (sponsor) => sponsor.id === currentSponsorCatalogKey
    );

    if (!currentSponsor) {
      throw new Error(
        `Le sponsor "${currentSponsorCatalogKey}" est absent du catalogue TypeScript.`
      );
    }

    unavailableSponsorIds.add(currentSponsorCatalogKey);
    const renewalIsEligible = renewalAllowed && isSponsorEligibleForTeamAffinity({
      sponsor: currentSponsor,
      reputationPoints: directorReputation,
      teamCountryCode: countryAffinity.teamCountryCode,
      rosterMajorityCountryCode: countryAffinity.rosterMajorityCountryCode,
    });
    const includeRenewal = renewalIsEligible && !retainedSponsorKeys.includes(currentSponsorCatalogKey);
    const alternativeCount = Math.max(0, DEFAULT_PROPOSAL_COUNT - retainedSponsorKeys.length - (includeRenewal ? 1 : 0));

    const alternativeProposals = alternativeCount === 0 ? [] : generateSponsorProposals({
      directorCountryCode: countryAffinity.directorCountryCode,
      teamCountryCode: countryAffinity.teamCountryCode,
      leaderCountryCodes: countryAffinity.leaderCountryCodes,
      rosterMajorityCountryCode:
        countryAffinity.rosterMajorityCountryCode,
      preferredSponsorIds: countryAffinity.preferredSponsorIds,
      internationalSchoolAffinities:
        countryAffinity.internationalSchoolAffinities,
      directorReputation,
      unavailableSponsorIds: [...unavailableSponsorIds],
      proposalCount: alternativeCount,
      random,
    });

    return [
      ...(includeRenewal
        ? [
            createRenewalProposal(
              currentSponsor,
              currentSponsorBudget,
              currentSponsorSatisfactionScore,
              random,
            ),
          ]
        : []),
      ...alternativeProposals.map((proposal) => ({
        sponsor: proposal.sponsor,
        proposedBudget: proposal.proposedBudget,
        contractDurationSeasons:
          proposal.contractDurationSeasons,
        isRenewal: false,
      })),
    ];
  }

  const missingCount = Math.max(0, DEFAULT_PROPOSAL_COUNT - retainedSponsorKeys.length);
  const replacementProposals = missingCount === 0 ? [] : generateSponsorProposals({
    directorCountryCode: countryAffinity.directorCountryCode,
    teamCountryCode: countryAffinity.teamCountryCode,
    leaderCountryCodes: countryAffinity.leaderCountryCodes,
    rosterMajorityCountryCode:
      countryAffinity.rosterMajorityCountryCode,
    preferredSponsorIds: countryAffinity.preferredSponsorIds,
    internationalSchoolAffinities:
      countryAffinity.internationalSchoolAffinities,
    directorReputation,
    unavailableSponsorIds: [...unavailableSponsorIds],
    proposalCount: missingCount,
    random,
  });

  return replacementProposals.map((proposal) => ({
    sponsor: proposal.sponsor,
    proposedBudget: proposal.proposedBudget,
    contractDurationSeasons:
      proposal.contractDurationSeasons,
    isRenewal: false,
  }));
}

function createRenewalProposal(
  sponsor: Sponsor,
  currentBudget: number,
  satisfactionScore: number,
  random: () => number,
): GeneratedFutureProposal {
  return {
    sponsor,
    proposedBudget: calculateSponsorRenewalBudget({
      currentBudget,
      satisfactionScore,
    }),
    contractDurationSeasons: sponsor.contractDurationRange.min + Math.floor(random() *
      (sponsor.contractDurationRange.max - sponsor.contractDurationRange.min + 1)),
    isRenewal: true,
  };
}

async function ensureNextSeason({
  supabase,
  activeSeason,
}: {
  supabase: SupabaseAdminClient;
  activeSeason: FutureSponsorOfferRequest["activeSeason"];
}): Promise<FutureSponsorSeason> {
  const targetGameYear = activeSeason.gameYear + 1;

  const { data: existingSeason, error: existingSeasonError } =
    await supabase
      .from("seasons")
      .select(
        "id, game_year, name, starts_on, ends_on, status, current_day_number"
      )
      .eq("game_year", targetGameYear)
      .maybeSingle<SeasonRow>();

  if (existingSeasonError) {
    throw new Error(
      `Impossible de rechercher la saison suivante : ${existingSeasonError.message}`
    );
  }

  let season = existingSeason;

  if (!season) {
    const startsOn = addDays(activeSeason.endsOn, 1);
    const endsOn = addDays(startsOn, gameSeasonDayCount(targetGameYear) - 1);

    const { data: insertedSeason, error: insertSeasonError } =
      await supabase
        .from("seasons")
        .insert({
          game_year: targetGameYear,
          name: `Saison ${targetGameYear}`,
          starts_on: startsOn,
          ends_on: endsOn,
          status: "planned",
          current_day_number: null,
        })
        .select(
          "id, game_year, name, starts_on, ends_on, status, current_day_number"
        )
        .maybeSingle<SeasonRow>();

    if (insertSeasonError) {
      if (insertSeasonError.code !== "23505") {
        throw new Error(
          `Impossible de créer la saison suivante : ${insertSeasonError.message}`
        );
      }

      const { data: concurrentSeason, error: concurrentSeasonError } =
        await supabase
          .from("seasons")
          .select(
            "id, game_year, name, starts_on, ends_on, status, current_day_number"
          )
          .eq("game_year", targetGameYear)
          .maybeSingle<SeasonRow>();

      if (concurrentSeasonError || !concurrentSeason) {
        throw new Error(
          "La saison suivante a été créée simultanément mais ne peut pas être rechargée."
        );
      }

      season = concurrentSeason;
    } else {
      season = insertedSeason;
    }
  }

  if (!season) {
    throw new Error(
      "La saison suivante n’a pas pu être préparée."
    );
  }

  if (season.status !== "planned") {
    throw new Error(
      "La saison suivante existe mais n’est pas dans l’état prévu pour les signatures anticipées."
    );
  }

  await ensureSeasonDays({
    supabase,
    season,
  });

  return {
    id: season.id,
    name: season.name,
    gameYear: season.game_year,
  };
}

async function ensureSeasonDays({
  supabase,
  season,
}: {
  supabase: SupabaseAdminClient;
  season: SeasonRow;
}): Promise<void> {
  const rows = Array.from({ length: gameSeasonDayCount(season.game_year) }, (_, index) => ({
    season_id: season.id,
    day_number: index + 1,
    calendar_date: addDays(season.starts_on, index),
    label: `Jour ${index + 1}`,
  }));

  const { error } = await supabase
    .from("season_days")
    .upsert(rows, {
      onConflict: "season_id,day_number",
      ignoreDuplicates: true,
    });

  if (error) {
    throw new Error(
      `Impossible de préparer les journées de la saison suivante : ${error.message}`
    );
  }
}

async function ensureTeamSeason({
  supabase,
  teamId,
  activeSeasonId,
  targetSeasonId,
}: {
  supabase: SupabaseAdminClient;
  teamId: string;
  activeSeasonId: string;
  targetSeasonId: string;
}): Promise<void> {
  const { data: existingTeamSeason, error: existingTeamSeasonError } =
    await supabase
      .from("team_seasons")
      .select("team_id")
      .eq("team_id", teamId)
      .eq("season_id", targetSeasonId)
      .maybeSingle<{ team_id: string }>();

  if (existingTeamSeasonError) {
    throw new Error(
      `Impossible de rechercher l’inscription future de l’équipe : ${existingTeamSeasonError.message}`
    );
  }

  if (existingTeamSeason) {
    return;
  }

  const { data: currentTeamSeason, error: currentTeamSeasonError } =
    await supabase
      .from("team_seasons")
      .select(
        `
          registration_country_id,
          display_name,
          short_name,
          currency_code
        `
      )
      .eq("team_id", teamId)
      .eq("season_id", activeSeasonId)
      .maybeSingle<TeamSeasonRow>();

  if (currentTeamSeasonError || !currentTeamSeason) {
    throw new Error(
      "Impossible de préparer l’inscription de l’équipe pour la saison suivante."
    );
  }

  const { error: insertTeamSeasonError } = await supabase
    .from("team_seasons")
    .insert({
      team_id: teamId,
      season_id: targetSeasonId,
      division_id: null,
      registration_country_id:
        currentTeamSeason.registration_country_id,
      display_name: currentTeamSeason.display_name,
      short_name: currentTeamSeason.short_name,
      points: 0,
      final_rank: null,
      operating_budget: 0,
      spent_budget: 0,
      currency_code: currentTeamSeason.currency_code,
      status: "planned",
    });

  if (
    insertTeamSeasonError &&
    insertTeamSeasonError.code !== "23505"
  ) {
    throw new Error(
      `Impossible d’inscrire l’équipe dans la saison suivante : ${insertTeamSeasonError.message}`
    );
  }
}

async function getUnavailableSponsorCatalogKeysForGameYear({
  supabase,
  targetGameYear,
  targetSeasonId,
  sportingDirectorId,
}: {
  supabase: SupabaseAdminClient;
  targetGameYear: number;
  targetSeasonId: string;
  sportingDirectorId: string;
}): Promise<string[]> {
  const [contractsResult, offersResult] = await Promise.all([
    supabase
      .from("team_sponsor_contracts")
      .select(
        `
          sponsor_id,
          start_season_id,
          contract_duration_seasons,
          status
        `
      )
      .eq("role", "principal")
      .in("status", ["planned", "active"])
      .returns<SponsorContractRow[]>(),
    supabase
      .from("sponsor_offers")
      .select("sponsor_id")
      .eq("season_id", targetSeasonId)
      .neq("sporting_director_id", sportingDirectorId)
      .in("status", ["draft", "open"])
      .returns<ReservedSponsorOfferRow[]>(),
  ]);

  const contractRows = contractsResult.data;
  const contractError = contractsResult.error;

  if (contractError) {
    throw new Error(
      `Impossible de vérifier la disponibilité des sponsors : ${contractError.message}`
    );
  }

  if (offersResult.error) {
    throw new Error(
      `Impossible de vérifier les offres sponsor réservées : ${offersResult.error.message}`
    );
  }

  const reservedSponsorRegistryIds = (offersResult.data ?? []).map(
    (offer) => offer.sponsor_id
  );

  if (!contractRows || contractRows.length === 0) {
    return loadSponsorCatalogKeys({
      supabase,
      sponsorRegistryIds: reservedSponsorRegistryIds,
    });
  }

  const startSeasonIds = [
    ...new Set(
      contractRows.map((contract) => contract.start_season_id)
    ),
  ];

  const { data: startSeasonRows, error: startSeasonError } =
    await supabase
      .from("seasons")
      .select("id, game_year")
      .in("id", startSeasonIds)
      .returns<ContractStartSeasonRow[]>();

  if (startSeasonError) {
    throw new Error(
      `Impossible de vérifier les saisons des contrats : ${startSeasonError.message}`
    );
  }

  const startGameYearBySeasonId = new Map(
    (startSeasonRows ?? []).map((season) => [
      season.id,
      season.game_year,
    ])
  );

  const unavailableSponsorRegistryIds = contractRows
    .filter((contract) => {
      const startGameYear = startGameYearBySeasonId.get(
        contract.start_season_id
      );

      if (startGameYear === undefined) {
        return false;
      }

      const endGameYear =
        startGameYear + contract.contract_duration_seasons - 1;

      return contract.status === "active" || (
        startGameYear <= targetGameYear && endGameYear >= targetGameYear
      );
    })
    .map((contract) => contract.sponsor_id);

  unavailableSponsorRegistryIds.push(...reservedSponsorRegistryIds);

  if (unavailableSponsorRegistryIds.length === 0) {
    return [];
  }

  return loadSponsorCatalogKeys({
    supabase,
    sponsorRegistryIds: unavailableSponsorRegistryIds,
  });
}

async function loadSponsorCatalogKeys({
  supabase,
  sponsorRegistryIds,
}: {
  supabase: SupabaseAdminClient;
  sponsorRegistryIds: readonly string[];
}): Promise<string[]> {
  const uniqueSponsorRegistryIds = [...new Set(sponsorRegistryIds)];

  if (uniqueSponsorRegistryIds.length === 0) return [];

  const { data: sponsorRows, error: sponsorError } =
    await supabase
      .from("sponsors")
      .select("id, catalog_key")
      .in("id", uniqueSponsorRegistryIds)
      .returns<SponsorRegistryRow[]>();

  if (sponsorError) {
    throw new Error(
      `Impossible de retrouver les sponsors indisponibles : ${sponsorError.message}`
    );
  }

  return (sponsorRows ?? []).map(
    (sponsor) => sponsor.catalog_key
  );
}

async function hydrateFutureSponsorOffersWithObjectives({
  supabase,
  seasonId,
  teamReputationPoints,
  teamId,
  offerRows,
  renewalSponsorCatalogKey,
  renewalSportingPhilosophy,
  hydratedOffers: suppliedOffers,
}: {
  supabase: SupabaseAdminClient;
  seasonId: string;
  teamReputationPoints: number;
  teamId: string;
  offerRows: readonly SponsorOfferRow[];
  renewalSponsorCatalogKey: string | null;
  renewalSportingPhilosophy?: SponsorSportingPhilosophy | null;
  hydratedOffers?: Omit<PersistedSponsorOffer, "objectives">[];
}): Promise<PersistedSponsorOffer[]> {
  const hydratedOffers = suppliedOffers ?? await hydrateFutureSponsorOffers({
    supabase,
    offerRows,
    renewalSponsorCatalogKey,
    renewalSportingPhilosophy,
  });

  const objectiveContexts: SponsorOfferObjectiveContext[] =
    hydratedOffers.map((offer) => ({
      offerId: offer.id,
      sponsor: offer.sponsor,
      sportingPhilosophy: offer.isRenewal ? offer.sportingPhilosophy : undefined,
      proposedBudget: offer.baseBudget,
      mainObjectiveAnnualBudget: offer.proposedBudget,
      relationshipYear: offer.isRenewal ? 2 : 1,
      objectiveDifficulty: offer.objectiveDifficulty,
      includeRiderRecruitmentObjective:
        (offerRows.find((row) => row.id === offer.id)?.generation_version ?? 0) >=
        RIDER_RECRUITMENT_OBJECTIVE_OFFER_GENERATION_VERSION,
    }));

  const objectivesByOfferId =
    await ensureAndLoadSponsorObjectives({
      supabase,
      seasonId,
      teamReputationPoints,
      teamId,
      offers: objectiveContexts,
    });

  return hydratedOffers.map((offer) => {
    const objectives = objectivesByOfferId.get(offer.id);

    if (!objectives) {
      throw new Error(
        `Les objectifs de l’offre ${offer.id} sont introuvables.`
      );
    }

    return {
      ...offer,
      sportingPhilosophy:
        objectives.find(
          (objective) => objective.targetDetails.sportingPhilosophy,
        )?.targetDetails.sportingPhilosophy ?? offer.sportingPhilosophy,
      objectives,
    };
  });
}

async function hydrateFutureSponsorOffers({
  supabase,
  offerRows,
  renewalSponsorCatalogKey,
  renewalSportingPhilosophy,
}: {
  supabase: SupabaseAdminClient;
  offerRows: readonly SponsorOfferRow[];
  renewalSponsorCatalogKey: string | null;
  renewalSportingPhilosophy?: SponsorSportingPhilosophy | null;
}): Promise<Omit<PersistedSponsorOffer, "objectives">[]> {
  if (offerRows.length === 0) {
    return [];
  }

  const sponsorRegistryIds = [
    ...new Set(offerRows.map((offer) => offer.sponsor_id)),
  ];

  const { data: sponsorRegistryRows, error: sponsorRegistryError } =
    await supabase
      .from("sponsors")
      .select("id, catalog_key")
      .in("id", sponsorRegistryIds)
      .returns<SponsorRegistryRow[]>();

  if (sponsorRegistryError) {
    throw new Error(
      `Impossible de charger les sponsors des offres : ${sponsorRegistryError.message}`
    );
  }

  const catalogKeyBySponsorRegistryId = new Map(
    (sponsorRegistryRows ?? []).map((sponsor) => [
      sponsor.id,
      sponsor.catalog_key,
    ])
  );

  const sponsorByCatalogKey = new Map(
    SPONSORS.map((sponsor) => [sponsor.id, sponsor])
  );

  return offerRows.map((offerRow) => {
    const catalogKey = catalogKeyBySponsorRegistryId.get(
      offerRow.sponsor_id
    );

    if (!catalogKey) {
      throw new Error(
        `Clé catalogue introuvable pour le sponsor Supabase ${offerRow.sponsor_id}.`
      );
    }

    const sponsor = sponsorByCatalogKey.get(catalogKey);

    if (!sponsor) {
      throw new Error(
        `Le sponsor "${catalogKey}" existe dans Supabase mais pas dans le catalogue TypeScript.`
      );
    }

    const proposedBudget = Number(offerRow.budget_per_season);
    const baseBudget = Number(offerRow.base_budget_per_season);
    const storedBudgetCeiling = Number(
      offerRow.negotiation_budget_ceiling,
    );

    if (!Number.isFinite(proposedBudget)) {
      throw new Error(
        `Budget invalide pour l’offre ${offerRow.id}.`
      );
    }

    if (!Number.isFinite(baseBudget) || !Number.isFinite(storedBudgetCeiling)) {
      throw new Error(
        `Paramètres de négociation invalides pour l’offre ${offerRow.id}.`,
      );
    }

    if (!isSponsorObjectiveDifficulty(offerRow.objective_difficulty)) {
      throw new Error(
        `Difficulté d’objectifs invalide pour l’offre ${offerRow.id}.`,
      );
    }

    const isRenewal = renewalSponsorCatalogKey === sponsor.id;
    return {
      id: offerRow.id,
      sponsor,
      sportingPhilosophy: (isRenewal ? renewalSportingPhilosophy : null)
        ?? resolveSponsorSportingPhilosophy(sponsor.id, { includeVisibility: !isRenewal }),
      objectiveDifficulty: offerRow.objective_difficulty,
      baseBudget,
      negotiationBudgetCeiling: Math.max(
        storedBudgetCeiling,
        getSponsorNegotiationBudgetCeiling({
          baseBudget,
          sponsorMaximumBudget: sponsor.budgetRange.max,
        }),
      ),
      proposedBudget,
      contractDurationSeasons:
        offerRow.contract_duration_seasons,
      status: offerRow.status,
      isRenewal,
    };
  });
}

function addDays(value: string, dayCount: number): string {
  const date = new Date(`${value}T00:00:00.000Z`);

  if (Number.isNaN(date.getTime())) {
    throw new Error(
      `La date de saison "${value}" est invalide.`
    );
  }

  date.setUTCDate(date.getUTCDate() + dayCount);
  return date.toISOString().slice(0, 10);
}

function createOfferRandom(seed: string): () => number {
  let state = 2166136261;
  for (const character of seed) state = Math.imul(state ^ character.charCodeAt(0), 16777619);
  return () => {
    state = Math.imul(state ^ (state >>> 16), 2246822507);
    state = Math.imul(state ^ (state >>> 13), 3266489909);
    state ^= state >>> 16;
    return (state >>> 0) / 4294967296;
  };
}
