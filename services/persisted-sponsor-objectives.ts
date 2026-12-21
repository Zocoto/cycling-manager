import "server-only";

import type { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  loadSponsorObjectiveSportingContext,
  type SponsorObjectiveTeamSportingSnapshot,
} from "@/services/sponsor-objective-sporting-context";
import {
  generateProvisionalSponsorObjectives,
  isSponsorObjectiveRaceCandidateEligible,
  selectSponsorObjectiveRaces,
  SPONSOR_OBJECTIVE_PRESTIGE_CATEGORY_POLICY_START_GAME_YEAR,
  shouldSponsorRequestRiderRecruitment,
  type SponsorObjectiveRaceCandidate,
  type SponsorObjectiveRiderCandidate,
  type SponsorObjectiveTeamRiderCandidate,
} from "@/services/sponsor-objectives";
import {
  getRiderSportingProfile,
  type RiderRatings,
} from "@/lib/game/rider-profile";
import { calculateNationRiderOverall } from "@/lib/game/nation-rider-ranking";
import {
  assertSponsorObjectivePlanConsistency,
  haveOverlappingSponsorObjectiveRequirements,
} from "@/lib/game/sponsor-objective-consistency";
import {
  resolveSponsorSportingPhilosophy,
  SPONSOR_SPORTING_PHILOSOPHIES,
  type SponsorSportingPhilosophy,
} from "@/lib/game/sponsor-philosophy";
import type { Sponsor } from "@/types/sponsor";
import type { SponsorObjectiveDifficulty } from "@/lib/game/sponsor-negotiation";
import {
  calculateSponsorMainObjectiveTerms,
  getSponsorMainObjectiveCandidateScore,
  selectSponsorMainObjectiveOfferId,
  SPONSOR_MAIN_OBJECTIVE_START_GAME_YEAR,
  type SponsorMainObjectiveTerms,
} from "@/lib/game/sponsor-main-objective";
import type {
  RaceCategoryCode,
  RaceProfileType,
} from "@/lib/game/race-calendar";
import type {
  PersistedSponsorObjective,
  SponsorObjectivePriority,
  SponsorObjectiveStatus,
  SponsorObjectiveTargetDetails,
  SponsorObjectiveType,
} from "@/types/sponsor-objective";

import {
  isSponsorRaceAvailable,
  SPONSOR_UNIQUE_RACE_DAYS_START_GAME_YEAR,
} from "@/lib/game/sponsor-race-days";

const OBJECTIVE_COUNT_PER_OFFER = 10;
const OBJECTIVE_COMPLETION_ATTEMPTS = 8;
const OBJECTIVE_COMPLETION_RETRY_DELAY_MS = 125;
const SPONSOR_OBJECTIVE_RELATION_BATCH_SIZE = 75;

export const RIDER_RECRUITMENT_OBJECTIVE_OFFER_GENERATION_VERSION = 8;

type SupabaseAdminClient = ReturnType<
  typeof createSupabaseAdminClient
>;

export type SponsorOfferObjectiveContext = {
  offerId: string;
  sponsor: Sponsor;
  proposedBudget: number;
  mainObjectiveAnnualBudget: number;
  relationshipYear?: number;
  sportingPhilosophy?: SponsorSportingPhilosophy;
  objectiveDifficulty?: SponsorObjectiveDifficulty;
  neutralizeMissingObjectives?: boolean;
  includeRiderRecruitmentObjective?: boolean;
};

type SponsorObjectiveRow = {
  id: string;
  sponsor_offer_id: string;
  name: string;
  description: string | null;
  objective_type: SponsorObjectiveType;
  priority: SponsorObjectivePriority;
  evaluation_timing: string;
  evaluation_day_number: number | null;
  status: SponsorObjectiveStatus;
  display_order: number;
  renewal_bonus_percent: number | string;
  satisfaction_points: number;
  is_provisional: boolean;
  target_details: SponsorObjectiveTargetDetails;
};

type SponsorObjectiveInsertRow = {
  sponsor_offer_id: string;
  season_id: string;
  name: string;
  description: string;
  objective_type: SponsorObjectiveType;
  priority: SponsorObjectivePriority;
  evaluation_timing: "season_end";
  evaluation_day_number: null;
  status: "draft" | "cancelled";
  display_order: number;
  renewal_bonus_percent: number;
  satisfaction_points: number;
  is_provisional: true;
  target_details: SponsorObjectiveTargetDetails;
};

type SponsorMainObjectiveTermRow = {
  sponsor_objective_id: string;
  cash_reward: number | string;
  currency_code: string;
  reputation_penalty: number | string;
  race_category_code: RaceCategoryCode;
  settlement_status: SponsorMainObjectiveTerms["settlementStatus"];
};

type RaceEditionRow = {
  id: string;
  race_id: string;
  season_id: string;
  race_category_id: string;
  display_name: string;
  status: string;
  registration_policy: "open" | "criteria_pending" | "closed";
  minimum_reputation: number | null;
};

type RaceRow = {
  id: string;
  country_id: string;
  slug: string;
  race_format: "one_day" | "stage_race";
  competition_type: string;
  is_monument: boolean;
  is_grand_tour: boolean;
  status: string;
};

type CountryRow = {
  id: string;
  iso_alpha2: string;
  continent_code: string | null;
};

type RaceCategoryRow = {
  id: string;
  code: RaceCategoryCode;
};

type RaceStageRow = {
  race_edition_id: string;
  season_day_id?: string;
  profile_type: RaceProfileType;
  stage_type: string;
  status: string;
};

type SponsorObjectiveRaceCatalog = {
  raceCandidates: SponsorObjectiveRaceCandidate[];
  continentCodeByCountryCode: Map<string, string | null>;
};

type SeasonReferenceRow = {
  id: string;
  game_year?: number;
};

type SponsorOfferIdentityRow = {
  id: string;
  sponsor_id: string;
  sporting_director_id: string;
  season_id: string;
};

type SponsorObjectiveHistoryRow = {
  sponsor_offer_id: string;
  target_details: SponsorObjectiveTargetDetails;
};

type RiderRow = {
  id: string;
  country_id: string;
  first_name: string;
  last_name: string;
};

type RiderSeasonRatingRow = {
  rider_id: string;
  mountain: number;
  hills: number;
  flat: number;
  time_trial: number;
  cobbles: number;
  sprint: number;
  acceleration: number;
  downhill: number;
  endurance: number;
  resistance: number;
  recovery: number;
  breakaway: number;
  prologue: number;
};

type RiderContractAvailabilityRow = {
  rider_id: string;
  team_id: string;
  status: "planned" | "active";
};

type TeamRiderContractRow = {
  rider_id: string;
  start_season_id: string;
  end_season_id: string;
  status: "planned" | "active";
};

export async function loadSignedSponsorObjectives({
  supabase,
  seasonId,
  offerId,
}: {
  supabase: SupabaseAdminClient;
  seasonId: string;
  offerId: string;
}): Promise<PersistedSponsorObjective[]> {
  // A signed contract is a snapshot, including its weights and rewards.
  // Reading it must never generate, repair or complete its requirements.
  const rows = await loadSponsorObjectiveRows(supabase, [offerId], seasonId);
  const terms = await loadSponsorMainObjectiveTerms({
    supabase,
    objectiveIds: rows.map((objective) => objective.id),
  });
  return rows
    .map((objective) =>
      hydrateSponsorObjective(objective, terms.get(objective.id) ?? null),
    )
    .sort((first, second) => first.displayOrder - second.displayOrder);
}

export async function ensureAndLoadSponsorObjectives({
  supabase,
  seasonId,
  teamReputationPoints,
  teamId,
  offers,
}: {
  supabase: SupabaseAdminClient;
  seasonId: string;
  teamReputationPoints: number;
  teamId?: string;
  offers: readonly SponsorOfferObjectiveContext[];
}): Promise<Map<string, PersistedSponsorObjective[]>> {
  if (offers.length === 0) {
    return new Map();
  }

  const targetSeasonGameYear = await loadTargetSeasonGameYear({
    supabase,
    seasonId,
  });

  const offerIds = offers.map((offer) => offer.offerId);
  const existingObjectiveRows = await loadSponsorObjectiveRows(supabase, offerIds, seasonId);
  const existingRowsByOfferId = groupRowsByOfferId(existingObjectiveRows);
  const sportingContextEnabled = targetSeasonGameYear >= 5;
  // Once a complete S5+ plan has been proposed, later visits retain that
  // snapshot rather than adapting it to every transfer or ranking change.
  const generationOffers = sportingContextEnabled
    ? offers.filter((offer) => (existingRowsByOfferId.get(offer.offerId)?.length ?? 0) < OBJECTIVE_COUNT_PER_OFFER)
    : offers;
  const archivesToCheck = targetSeasonGameYear >= 6
    ? generationOffers.filter((offer) =>
        !offer.sportingPhilosophy
        && !existingRowsByOfferId.has(offer.offerId)
        && resolveSponsorSportingPhilosophy(offer.sponsor.id) === "visibility",
      ).map((offer) => offer.offerId)
    : [];
  const requireDistinctDays = targetSeasonGameYear >= SPONSOR_UNIQUE_RACE_DAYS_START_GAME_YEAR;
  const [
    { raceCandidates, continentCodeByCountryCode },
    archivedPhilosophies,
    secondaryEditions,
  ] = await Promise.all([
    loadSponsorObjectiveRaceCandidates({ supabase, seasonId, requireDistinctDays }),
    loadArchivedSponsorOfferPhilosophies(supabase, archivesToCheck),
    requireDistinctDays && teamId && generationOffers.length > 0
      ? loadReservedSecondaryEditions(supabase, teamId, seasonId)
      : new Set<string>(),
  ]);
  const reservedSecondaryDays = raceCandidates.flatMap(race =>
    race.raceEditionId && secondaryEditions.has(race.raceEditionId) ? race.seasonDayIds ?? [] : [],
  );
  function getSportingPhilosophy(offer: SponsorOfferObjectiveContext) {
    const rows = existingRowsByOfferId.get(offer.offerId) ?? [];
    return rows.find((row) => row.target_details.sportingPhilosophy)?.target_details.sportingPhilosophy
      ?? archivedPhilosophies.get(offer.offerId)
      ?? offer.sportingPhilosophy
      ?? resolveSponsorSportingPhilosophy(offer.sponsor.id, {
        includeVisibility: targetSeasonGameYear >= 6 && rows.length === 0,
      });
  }
  const riderRecruitmentOffers = generationOffers.filter(
    (offer) =>
      offer.includeRiderRecruitmentObjective === true &&
      shouldSponsorRequestRiderRecruitment({
        sponsorCatalogKey: offer.sponsor.id,
        sportingPhilosophy: getSportingPhilosophy(offer),
      }),
  );
  const riderRecruitmentRequested = riderRecruitmentOffers.length > 0;

  if (riderRecruitmentRequested && !teamId?.trim()) {
    throw new Error(
      "L’équipe destinataire est obligatoire pour générer un objectif de recrutement sponsor.",
    );
  }

  const riderCandidates = riderRecruitmentRequested
    ? await loadSponsorObjectiveRiderCandidates({
        supabase,
        seasonId,
        teamId: teamId!.trim(),
        sponsorCountryCodes: riderRecruitmentOffers.map(
          (offer) => offer.sponsor.countryCode,
        ),
      })
    : [];

  const [objectiveHistoryByOfferId, teamSportingSnapshot]: [
    Map<string, SponsorObjectiveTargetDetails[]>, SponsorObjectiveTeamSportingSnapshot,
  ] = await Promise.all([
    loadPreviousSponsorObjectivesByOffer({
      supabase,
      seasonId,
      offerIds: generationOffers.map((offer) => offer.offerId),
    }),
    sportingContextEnabled
      ? generationOffers.length > 0
        ? loadSponsorObjectiveSportingContext({ supabase, seasonId, targetSeasonGameYear, teamId })
        : Promise.resolve({ teamRiderCandidates: [] })
      : teamId?.trim()
        ? loadSponsorObjectiveTeamRiderCandidates({ supabase, seasonId, teamId: teamId.trim() })
            .then((teamRiderCandidates) => ({ teamRiderCandidates }))
        : Promise.resolve({ teamRiderCandidates: [] }),
  ]);
  const { teamRiderCandidates, teamSportingContext } = teamSportingSnapshot;

  const rowsToInsert: SponsorObjectiveInsertRow[] = [];
  const preservedLegacyObjectiveIds = new Set<string>();
  const newlyGeneratedFutureOffers = new Set<string>();
  if (targetSeasonGameYear >= 6) {
    for (const row of existingObjectiveRows) preservedLegacyObjectiveIds.add(row.id);
  }

  for (const offer of offers) {
    const existingRows =
      existingRowsByOfferId.get(offer.offerId) ?? [];

    if (sportingContextEnabled && existingRows.length >= OBJECTIVE_COUNT_PER_OFFER) continue;
    if (targetSeasonGameYear >= 6 && existingRows.length === 0) newlyGeneratedFutureOffers.add(offer.offerId);
    const preserveLegacyPartialFuturePlan = targetSeasonGameYear >= 6
      && existingRows.length > 0 && existingRows.length < OBJECTIVE_COUNT_PER_OFFER
      && existingRows.every(row => row.status === "draft" && row.is_provisional)
      && (requireDistinctDays || existingRows.some(row => (row.target_details.generationVersion ?? 0) < 13));
    if (preserveLegacyPartialFuturePlan) {
      for (const row of existingRows) preservedLegacyObjectiveIds.add(row.id);
    }

    const modernizeLegacyObjectiveSet =
      !offer.neutralizeMissingObjectives &&
      existingRows.length > 0 &&
      existingRows.length < OBJECTIVE_COUNT_PER_OFFER &&
      existingRows.every((objective) => objective.status === "draft");


    const existingDisplayOrders = new Set(
      existingRows.map(
        (objective) => objective.display_order
      )
    );

    const reservedDays = new Set(reservedSecondaryDays);
    if (requireDistinctDays && existingRows.length > 0) {
      for (const { target_details: target } of existingRows) {
        if (target.kind !== "race_result") continue;
        const race = raceCandidates.find(candidate => candidate.raceId === target.raceId);
        for (const day of race?.seasonDayIds ?? []) reservedDays.add(day);
      }
    }
    const generationOptions = {
        sponsorCountryCode:
          offer.sponsor.countryCode,
        sponsorPrestige:
          offer.sponsor.prestige,
        proposedBudget:
          offer.proposedBudget,
        sponsorCatalogKey:
          offer.sponsor.id,
        sponsorSector:
          offer.sponsor.sector,
        sponsorContinentCode:
          continentCodeByCountryCode.get(
            offer.sponsor.countryCode.trim().toUpperCase(),
          ) ?? null,
        relationshipYear: offer.relationshipYear ?? 1,
        sportingPhilosophy: getSportingPhilosophy(offer),
        objectiveDifficulty: offer.objectiveDifficulty ?? "balanced",
        riderCandidates,
        teamRiderCandidates,
        teamSportingContext,
        previousObjectives:
          objectiveHistoryByOfferId.get(offer.offerId) ?? [],
        includeRiderRecruitmentObjective:
          offer.includeRiderRecruitmentObjective === true,
        targetSeasonGameYear,
        teamReputationPoints,
        raceCandidates: requireDistinctDays
          ? raceCandidates.filter(race => isSponsorRaceAvailable(race, reservedDays))
          : raceCandidates,
        random: createSeededRandom(
          `${offer.offerId}:${offer.sponsor.id}`
        ),
      };
    const generatedObjectives = generateProvisionalSponsorObjectives({
      ...generationOptions,
      preserveLegacyRequirements: preserveLegacyPartialFuturePlan && !requireDistinctDays,
    });

    // The new consistency policy starts with entirely new S6+ portfolios.
    // Existing proposals and all S5 commitments retain their original behavior.
    if (targetSeasonGameYear >= 6 && existingRows.length === 0) {
      assertSponsorObjectivePlanConsistency(generatedObjectives);
    }

    if (modernizeLegacyObjectiveSet && !sportingContextEnabled) {
      await modernizeLegacyObjectiveWeights({
        supabase,
        existingRows,
        generatedObjectives,
      });
    }

    if (sportingContextEnabled && !preserveLegacyPartialFuturePlan) {
      // Complete a partially persisted S5 plan from the same calibrated draw.
      // Repair first so the missing-slot deduplication sees the actual targets.
      await repairLegacyRaceObjectives({
        supabase,
        objectiveRows: existingRows,
        sponsorCountryCode: offer.sponsor.countryCode,
        sponsorPrestige: offer.sponsor.prestige,
        targetSeasonGameYear,
        teamReputationPoints,
        raceCandidates,
        generatedObjectives,
        random: createSeededRandom(`${offer.offerId}:${offer.sponsor.id}:race-repair`),
      });
    }

    const missingDisplayOrders = Array.from(
      { length: OBJECTIVE_COUNT_PER_OFFER },
      (_, index) => index + 1
    ).filter((displayOrder) => !existingDisplayOrders.has(displayOrder));
    const existingSignatures = new Set(
      existingRows.map((objective) =>
        getObjectiveSignature(objective.target_details)
      )
    );
    const existingFamilyCounts = countObjectiveFamilies(
      existingRows.map((objective) => objective.target_details),
    );
    const generatedFamilyCounts = countObjectiveFamilies(
      generatedObjectives.map((objective) => objective.targetDetails),
    );
    const missingFamilyCounts = new Map(
      [...generatedFamilyCounts].map(([family, desiredCount]) => [
        family,
        Math.max(0, desiredCount - (existingFamilyCounts.get(family) ?? 0)),
      ]),
    );
    let objectivesToInsert =
      existingRows.length === 0
        ? generatedObjectives
        : generatedObjectives
            .filter((objective) => {
              const signature = getObjectiveSignature(objective.targetDetails);
              const family = getObjectiveFamily(objective.targetDetails);
              const remainingCount = missingFamilyCounts.get(family) ?? 0;

              if (existingSignatures.has(signature) || remainingCount <= 0) {
                return false;
              }

              existingSignatures.add(signature);
              missingFamilyCounts.set(family, remainingCount - 1);
              return true;
            })
            .slice(0, missingDisplayOrders.length)
            .map((objective, index) => ({
              ...objective,
              displayOrder: missingDisplayOrders[index],
            }));

    if (preserveLegacyPartialFuturePlan) {
      const selectedTargets = existingRows.map(row => row.target_details);
      objectivesToInsert = [];
      const addComplementary = (candidates: typeof generatedObjectives) => {
        for (const candidate of candidates) {
          if (objectivesToInsert.length >= missingDisplayOrders.length) break;
          if (selectedTargets.some(target => haveOverlappingSponsorObjectiveRequirements(target,candidate.targetDetails))) continue;
          if (requireDistinctDays && candidate.targetDetails.kind === "race_result") {
            const { raceId } = candidate.targetDetails;
            const race = raceCandidates.find(entry => entry.raceId === raceId);
            if (!race || !isSponsorRaceAvailable(race, reservedDays)) continue;
            for (const day of race.seasonDayIds ?? []) reservedDays.add(day);
          }
          selectedTargets.push(candidate.targetDetails);
          objectivesToInsert.push({...candidate,displayOrder:missingDisplayOrders[objectivesToInsert.length]});
        }
      };
      addComplementary(generatedObjectives);
      if (objectivesToInsert.length < missingDisplayOrders.length) {
        addComplementary(generateProvisionalSponsorObjectives(generationOptions));
      }
      if (!offer.neutralizeMissingObjectives) {
        const remaining = 100 - existingRows.reduce((total,row) => total + Number(row.satisfaction_points),0);
        if (!Number.isInteger(remaining) || remaining < objectivesToInsert.length) {
          throw new Error("Impossible de compléter ce programme sans modifier les engagements déjà proposés.");
        }
        const totalWeight = objectivesToInsert.reduce((total,row) => total + row.satisfactionPoints,0);
        const allocations = objectivesToInsert.map((objective,index) => {
          const exact = objective.satisfactionPoints/totalWeight*(remaining-objectivesToInsert.length);
          return {objective,index,points:1+Math.floor(exact),fraction:exact%1};
        });
        let remainder = remaining - allocations.reduce((total,row) => total + row.points,0);
        for (const allocation of [...allocations].sort((a,b) => b.fraction-a.fraction || a.index-b.index)) {
          if (remainder-- <= 0) break;
          allocation.points++;
        }
        objectivesToInsert = allocations.map(({objective,points}) => ({...objective,satisfactionPoints:points,
          priority:points>=17?"mandatory":points>=11?"important":points>=6?"standard":"optional"}));
      }
    }

    if (objectivesToInsert.length !== missingDisplayOrders.length) {
      throw new Error(
        `Impossible de compléter l’offre ${offer.offerId} avec dix objectifs distincts.`
      );
    }


    if (!sportingContextEnabled) {
      await repairLegacyRaceObjectives({
        supabase,
        objectiveRows: existingRows,
        sponsorCountryCode: offer.sponsor.countryCode,
        sponsorPrestige: offer.sponsor.prestige,
        targetSeasonGameYear,
        teamReputationPoints,
        raceCandidates,
        random: createSeededRandom(`${offer.offerId}:${offer.sponsor.id}:race-repair`),
      });
    }

    for (const objective of objectivesToInsert) {
      if (
        existingDisplayOrders.has(
          objective.displayOrder
        )
      ) {
        continue;
      }

      rowsToInsert.push({
        sponsor_offer_id: offer.offerId,
        season_id: seasonId,
        name: objective.name,
        description: objective.description,
        objective_type:
          objective.objectiveType,
        priority: objective.priority,
        evaluation_timing:
          objective.evaluationTiming,
        evaluation_day_number:
          objective.evaluationDayNumber,
        status: offer.neutralizeMissingObjectives ? "cancelled" : "draft",
        display_order:
          objective.displayOrder,
        renewal_bonus_percent:
          offer.neutralizeMissingObjectives ? 0 : objective.renewalBonusPercent,
        satisfaction_points:
          offer.neutralizeMissingObjectives ? 0 : objective.satisfactionPoints,
        is_provisional:
          objective.isProvisional,
        target_details:
          objective.targetDetails,
      });
    }
  }

  if (rowsToInsert.length > 0) {
    const { data: insertedRows, error: upsertError } = await supabase
      .from("sponsor_objectives")
      .upsert(rowsToInsert, {
        onConflict: "sponsor_offer_id,display_order",
        ignoreDuplicates: true,
      })
      .select(
        `
          id,
          sponsor_offer_id,
          name,
          description,
          objective_type,
          priority,
          evaluation_timing,
          evaluation_day_number,
          status,
          display_order,
          renewal_bonus_percent,
          is_provisional,
          satisfaction_points,
          target_details
        `
      )
      .returns<SponsorObjectiveRow[]>();

    if (upsertError) {
      throw new Error(
        `Impossible d’enregistrer les objectifs des offres : ${upsertError.message}`
      );
    }

    existingObjectiveRows.push(...(insertedRows ?? []));
  }

  let completeObjectiveRows = mergeObjectiveRows(
    existingObjectiveRows,
    await loadSponsorObjectiveRows(
      supabase,
      offerIds,
      seasonId
    )
  );

  for (
    let attempt = 0;
    attempt < OBJECTIVE_COMPLETION_ATTEMPTS;
    attempt += 1
  ) {
    const rowsByOfferId = groupRowsByOfferId(completeObjectiveRows);
    const everyOfferIsComplete = offerIds.every(
      (offerId) =>
        (rowsByOfferId.get(offerId)?.length ?? 0) ===
        OBJECTIVE_COUNT_PER_OFFER
    );

    if (everyOfferIsComplete) break;
    if (attempt + 1 >= OBJECTIVE_COMPLETION_ATTEMPTS) break;

    await new Promise((resolve) =>
      setTimeout(resolve, OBJECTIVE_COMPLETION_RETRY_DELAY_MS)
    );
    const refreshedRows = mergeObjectiveRows(
      completeObjectiveRows,
      await loadSponsorObjectiveRows(
        supabase,
        offerIds,
        seasonId
      )
    );
    completeObjectiveRows.splice(
      0,
      completeObjectiveRows.length,
      ...refreshedRows
    );
  }

  await normalizeObjectiveSatisfactionWeights(
    supabase,
    completeObjectiveRows.filter(row => targetSeasonGameYear < 6 || newlyGeneratedFutureOffers.has(row.sponsor_offer_id))
  );

  completeObjectiveRows = mergeObjectiveRows(
    completeObjectiveRows,
    await loadSponsorObjectiveRows(
      supabase,
      offerIds,
      seasonId
    )
  );
  // A creation attempt or automatic rollover may persist the version-13
  // requirements before their derived links/terms. Those records can be
  // completed idempotently without changing the proposed portfolio itself.
  const recoverableFutureOffers = new Set(newlyGeneratedFutureOffers);
  if (targetSeasonGameYear >= 6) {
    for (const [offerId, rows] of groupRowsByOfferId(completeObjectiveRows)) {
      if (rows.length === OBJECTIVE_COUNT_PER_OFFER
        && rows.every(row => (row.target_details.generationVersion ?? 0) >= 13)) {
        recoverableFutureOffers.add(offerId);
      }
    }
  }
  await syncRaceResultObjectiveLinks(
    supabase,
    completeObjectiveRows.filter(row => !preservedLegacyObjectiveIds.has(row.id)
      || recoverableFutureOffers.has(row.sponsor_offer_id)),
    targetSeasonGameYear >= 6,
  );

  await ensureSponsorMainObjectiveTerms({
    supabase,
    seasonId,
    targetSeasonGameYear,
    offers: offers.filter(offer => targetSeasonGameYear < 6 || recoverableFutureOffers.has(offer.offerId)),
    objectiveRows: completeObjectiveRows,
    raceCandidates,
  });

  const mainObjectiveTermsByObjectiveId =
    await loadSponsorMainObjectiveTerms({
      supabase,
      objectiveIds: completeObjectiveRows.map((objective) => objective.id),
    });

  const completeRowsByOfferId = groupRowsByOfferId(
    completeObjectiveRows
  );

  const objectivesByOfferId = new Map<
    string,
    PersistedSponsorObjective[]
  >();

  for (const offer of offers) {
    const offerObjectiveRows =
      completeRowsByOfferId.get(offer.offerId) ?? [];

    if (
      offerObjectiveRows.length !==
      OBJECTIVE_COUNT_PER_OFFER
    ) {
      throw new Error(
        `L’offre ${offer.offerId} contient ${offerObjectiveRows.length} objectif(s), alors que ${OBJECTIVE_COUNT_PER_OFFER} sont requis.`
      );
    }

    objectivesByOfferId.set(
      offer.offerId,
      offerObjectiveRows
        .map((objective) =>
          hydrateSponsorObjective(
            objective,
            mainObjectiveTermsByObjectiveId.get(objective.id) ?? null,
          ),
        )
        .sort(
          (firstObjective, secondObjective) =>
            firstObjective.displayOrder -
            secondObjective.displayOrder
        )
    );
  }

  return objectivesByOfferId;
}

async function modernizeLegacyObjectiveWeights({
  supabase,
  existingRows,
  generatedObjectives,
}: {
  supabase: SupabaseAdminClient;
  existingRows: readonly SponsorObjectiveRow[];
  generatedObjectives: Readonly<
    ReturnType<typeof generateProvisionalSponsorObjectives>
  >;
}): Promise<void> {
  const availableObjectives = [...generatedObjectives];

  for (const existingRow of existingRows) {
    const existingSignature = getObjectiveSignature(
      existingRow.target_details
    );
    const existingFamily = getObjectiveFamily(
      existingRow.target_details
    );
    let matchIndex = availableObjectives.findIndex(
      (objective) =>
        getObjectiveSignature(objective.targetDetails) === existingSignature
    );

    if (matchIndex < 0) {
      matchIndex = availableObjectives.findIndex(
        (objective) =>
          getObjectiveFamily(objective.targetDetails) === existingFamily
      );
    }

    const matchedObjective =
      matchIndex >= 0
        ? availableObjectives.splice(matchIndex, 1)[0]
        : undefined;

    if (!matchedObjective) continue;

    const { error } = await supabase
      .from("sponsor_objectives")
      .update({
        priority: matchedObjective.priority,
        renewal_bonus_percent: matchedObjective.renewalBonusPercent,
        satisfaction_points: matchedObjective.satisfactionPoints,
      })
      .eq("id", existingRow.id)
      .eq("status", "draft");

    if (error) {
      throw new Error(
        `Impossible de pondérer l’objectif ${existingRow.id} selon la philosophie du sponsor : ${error.message}`
      );
    }
  }
}

async function loadSponsorObjectiveRows(
  supabase: SupabaseAdminClient,
  offerIds: readonly string[],
  seasonId: string
): Promise<SponsorObjectiveRow[]> {
  const {
    data: objectiveRows,
    error: objectivesError,
  } = await supabase
    .from("sponsor_objectives")
    .select(
      `
        id,
        sponsor_offer_id,
        name,
        description,
        objective_type,
        priority,
        evaluation_timing,
        evaluation_day_number,
        status,
        display_order,
        renewal_bonus_percent,
        is_provisional,
        satisfaction_points,
        target_details
      `
    )
    .in("sponsor_offer_id", [...offerIds])
    .eq("season_id", seasonId)
    .order("display_order", {
      ascending: true,
    })
    .returns<SponsorObjectiveRow[]>();

  if (objectivesError) {
    throw new Error(
      `Impossible de récupérer les objectifs des offres : ${objectivesError.message}`
    );
  }

  return objectiveRows ?? [];
}

function groupRowsByOfferId(
  objectiveRows: readonly SponsorObjectiveRow[]
): Map<string, SponsorObjectiveRow[]> {
  const rowsByOfferId = new Map<
    string,
    SponsorObjectiveRow[]
  >();

  for (const objectiveRow of objectiveRows) {
    const currentRows =
      rowsByOfferId.get(
        objectiveRow.sponsor_offer_id
      ) ?? [];

    currentRows.push(objectiveRow);

    rowsByOfferId.set(
      objectiveRow.sponsor_offer_id,
      currentRows
    );
  }

  return rowsByOfferId;
}

function mergeObjectiveRows(
  ...rowGroups: readonly SponsorObjectiveRow[][]
): SponsorObjectiveRow[] {
  const rowsByOfferAndOrder = new Map<string, SponsorObjectiveRow>();

  for (const rows of rowGroups) {
    for (const row of rows) {
      rowsByOfferAndOrder.set(
        `${row.sponsor_offer_id}:${row.display_order}`,
        row
      );
    }
  }

  return [...rowsByOfferAndOrder.values()];
}



async function normalizeObjectiveSatisfactionWeights(
  supabase: SupabaseAdminClient,
  objectiveRows: readonly SponsorObjectiveRow[]
): Promise<void> {
  const rowsByOfferId = groupRowsByOfferId(objectiveRows);

  for (const rows of rowsByOfferId.values()) {
    if (rows.length !== OBJECTIVE_COUNT_PER_OFFER) continue;
    if (rows.some((row) => row.status !== "draft")) continue;

    const weightedRows = rows.filter(
      (row) =>
        row.status !== "cancelled" &&
        Number(row.satisfaction_points) > 0
    );

    if (weightedRows.length === 0) continue;

    const rawTotal = weightedRows.reduce(
      (total, row) => total + Number(row.satisfaction_points),
      0
    );
    const allocations = weightedRows.map((row) => {
      const exact =
        (Number(row.satisfaction_points) * 100) / rawTotal;

      return {
        row,
        points: Math.max(1, Math.floor(exact)),
        fraction: exact - Math.floor(exact),
      };
    });
    let remaining =
      100 -
      allocations.reduce((total, allocation) => total + allocation.points, 0);

    for (const allocation of [...allocations].sort(
      (first, second) =>
        second.fraction - first.fraction ||
        first.row.display_order - second.row.display_order
    )) {
      if (remaining <= 0) break;
      allocation.points += 1;
      remaining -= 1;
    }

    for (const allocation of allocations) {
      const renewalBonusPercent = 0;
      const priority: SponsorObjectivePriority =
        allocation.points >= 17
          ? "mandatory"
          : allocation.points >= 11
            ? "important"
            : allocation.points >= 6
              ? "standard"
              : "optional";

      if (
        Number(allocation.row.satisfaction_points) === allocation.points &&
        Number(allocation.row.renewal_bonus_percent) === renewalBonusPercent &&
        allocation.row.priority === priority
      ) {
        continue;
      }

      const { error } = await supabase
        .from("sponsor_objectives")
        .update({
          satisfaction_points: allocation.points,
          renewal_bonus_percent: renewalBonusPercent,
          priority,
        })
        .eq("id", allocation.row.id)
        .eq("status", "draft");

      if (error) {
        throw new Error(
          `Impossible de normaliser la satisfaction de l’objectif ${allocation.row.id} : ${error.message}`
        );
      }
    }
  }
}


async function loadArchivedSponsorOfferPhilosophies(
  supabase: SupabaseAdminClient,
  offerIds: string[],
): Promise<Map<string, SponsorSportingPhilosophy>> {
  const philosophies = new Map<string, SponsorSportingPhilosophy>();
  if (!offerIds.length) return philosophies;

  const { data, error } = await supabase.rpc("get_archived_sponsor_offer_philosophies", {
    p_offer_ids: offerIds,
  }).overrideTypes<{ sponsor_offer_id: string; sporting_philosophy: string }[], { merge: false }>();
  if (error) throw new Error(`Impossible de charger les objectifs sponsor : ${error.message}`);
  if (!Array.isArray(data)) throw new Error("Impossible de charger les objectifs sponsor.");
  for (const row of data) {
    const known = SPONSOR_SPORTING_PHILOSOPHIES.find((entry) => entry === row.sporting_philosophy);
    if (known) philosophies.set(row.sponsor_offer_id, known);
  }
  return philosophies;
}

function getObjectiveSignature(
  details: SponsorObjectiveTargetDetails
): string {
  if (details.kind === "race_result") {
    return `race_result:${details.raceId}`;
  }

  if (details.kind === "season_wins") {
    return `season_wins:${details.winScope}`;
  }

  if (details.kind === "youth_development") {
    return `youth_development:${details.metric}`;
  }

  if (details.kind === "race_visibility") {
    return `race_visibility:${details.metric}`;
  }

  if (details.kind === "rider_recruitment") {
    return `rider_recruitment:${details.riderId}`;
  }

  return details.kind;
}

function hydrateSponsorObjective(
  objectiveRow: SponsorObjectiveRow,
  mainObjectiveTerms: SponsorMainObjectiveTerms | null,
): PersistedSponsorObjective {
  if (
    objectiveRow.evaluation_timing !==
    "season_end"
  ) {
    throw new Error(
      `Période d’évaluation non prise en charge pour l’objectif ${objectiveRow.id}.`
    );
  }

  if (
    objectiveRow.evaluation_day_number !== null
  ) {
    throw new Error(
      `Jour d’évaluation inattendu pour l’objectif ${objectiveRow.id}.`
    );
  }

  // `is_provisional` describes the objective's lifecycle, not whether it can
  // be displayed by the sponsoring page. Annual rollover promotes the
  // current season's objectives to active/non-provisional rows before the
  // DS opens the page. Rejecting those rows here made the whole sponsorship
  // space unavailable after a season switch (notably for continuing deals).

  const renewalBonusPercent = Number(
    objectiveRow.renewal_bonus_percent
  );

  if (!Number.isFinite(renewalBonusPercent)) {
    throw new Error(
      `Bonus de renouvellement invalide pour l’objectif ${objectiveRow.id}.`
    );
  }

  const satisfactionPoints = Number(
    objectiveRow.satisfaction_points
  );

  const minimumSatisfactionPoints =
    objectiveRow.status === "cancelled" ? 0 : 1;

  if (
    !Number.isInteger(satisfactionPoints) ||
    satisfactionPoints < minimumSatisfactionPoints
  ) {
    throw new Error(
      `Poids de satisfaction invalide pour l’objectif ${objectiveRow.id}.`
    );
  }

  return {
    id: objectiveRow.id,
    displayOrder: objectiveRow.display_order,
    name: objectiveRow.name,
    description:
      objectiveRow.description ?? "",
    objectiveType:
      objectiveRow.objective_type,
    priority: objectiveRow.priority,
    evaluationTiming: "season_end",
    evaluationDayNumber: null,
    renewalBonusPercent,
    satisfactionPoints,
    isProvisional: objectiveRow.is_provisional,
    targetDetails:
      objectiveRow.target_details,
    status: objectiveRow.status,
    mainObjectiveTerms,
  };
}

async function ensureSponsorMainObjectiveTerms({
  supabase,
  seasonId,
  targetSeasonGameYear,
  offers,
  objectiveRows,
  raceCandidates,
}: {
  supabase: SupabaseAdminClient;
  seasonId: string;
  targetSeasonGameYear: number;
  offers: readonly SponsorOfferObjectiveContext[];
  objectiveRows: readonly SponsorObjectiveRow[];
  raceCandidates: readonly SponsorObjectiveRaceCandidate[];
}): Promise<void> {
  if (targetSeasonGameYear < SPONSOR_MAIN_OBJECTIVE_START_GAME_YEAR) return;

  const eligibleOffers = offers.filter(
    (offer) =>
      offer.neutralizeMissingObjectives !== true &&
      !objectiveRows.some(
        (objective) =>
          objective.sponsor_offer_id === offer.offerId &&
          objective.status !== "draft",
      ),
  );
  const selectedOfferId = selectSponsorMainObjectiveOfferId(
    eligibleOffers.map((offer) => offer.offerId),
    seasonId,
  );

  if (!selectedOfferId) return;

  const selectedOffer = eligibleOffers.find(
    (offer) => offer.offerId === selectedOfferId,
  );
  if (!selectedOffer) return;

  const raceById = new Map(
    raceCandidates.map((candidate) => [candidate.raceId, candidate]),
  );
  const candidates = objectiveRows
    .filter(
      (objective) =>
        objective.sponsor_offer_id === selectedOfferId &&
        objective.status !== "cancelled" &&
        objective.target_details.kind === "race_result",
    )
    .flatMap((objective) => {
      if (objective.target_details.kind !== "race_result") return [];
      const race = raceById.get(objective.target_details.raceId);
      if (!race?.categoryCode) return [];
      const targetRank =
        objective.target_details.achievementType === "win"
          ? 1
          : (objective.target_details.targetRank ?? 10);

      return [
        {
          objective,
          categoryCode: race.categoryCode,
          targetRank,
          score: getSponsorMainObjectiveCandidateScore({
            raceCategoryCode: race.categoryCode,
            targetRank,
          }),
        },
      ];
    })
    .sort(
      (first, second) =>
        second.score - first.score ||
        first.objective.display_order - second.objective.display_order,
    );
  const selectedObjective = candidates[0];
  if (!selectedObjective) return;

  const terms = calculateSponsorMainObjectiveTerms({
    sponsorPrestige: selectedOffer.sponsor.prestige,
    raceCategoryCode: selectedObjective.categoryCode,
    targetRank: selectedObjective.targetRank,
    targetSeasonGameYear,
    annualSponsorBudget: selectedOffer.mainObjectiveAnnualBudget,
  });
  const { error } = await supabase.from("sponsor_main_objective_terms").upsert(
    {
      sponsor_objective_id: selectedObjective.objective.id,
      cash_reward: terms.cashReward,
      currency_code: "EUR",
      reputation_penalty: terms.reputationPenalty,
      race_category_code: selectedObjective.categoryCode,
    },
    { onConflict: "sponsor_objective_id", ignoreDuplicates: true },
  );

  if (error) {
    throw new Error(
      `Impossible d’enregistrer l’objectif principal du sponsor : ${error.message}`,
    );
  }
}

async function loadSponsorMainObjectiveTerms({
  supabase,
  objectiveIds,
}: {
  supabase: SupabaseAdminClient;
  objectiveIds: readonly string[];
}): Promise<Map<string, SponsorMainObjectiveTerms>> {
  if (objectiveIds.length === 0) return new Map();

  const { data, error } = await supabase
    .from("sponsor_main_objective_terms")
    .select(
      "sponsor_objective_id, cash_reward, currency_code, reputation_penalty, race_category_code, settlement_status",
    )
    .in("sponsor_objective_id", [...objectiveIds])
    .returns<SponsorMainObjectiveTermRow[]>();

  if (error) {
    throw new Error(
      `Impossible de charger les conditions des objectifs principaux : ${error.message}`,
    );
  }

  return new Map(
    (data ?? []).map((row) => [
      row.sponsor_objective_id,
      {
        cashReward: Number(row.cash_reward),
        currencyCode: row.currency_code,
        reputationPenalty: Number(row.reputation_penalty),
        raceCategoryCode: row.race_category_code,
        settlementStatus: row.settlement_status,
      },
    ]),
  );
}

function createSeededRandom(
  seedValue: string
): () => number {
  let seed = 2_166_136_261;

  for (
    let index = 0;
    index < seedValue.length;
    index += 1
  ) {
    seed ^= seedValue.charCodeAt(index);
    seed = Math.imul(seed, 16_777_619);
  }

  let state = seed >>> 0;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;

    let value = state;

    value = Math.imul(
      value ^ (value >>> 15),
      value | 1
    );

    value ^=
      value +
      Math.imul(
        value ^ (value >>> 7),
        value | 61
      );

    return (
      ((value ^ (value >>> 14)) >>> 0) /
      4_294_967_296
    );
  };
}

// Switching the ambition of a continuing contract can create a fresh principal
// plan after secondary offers have already been proposed or signed.
async function loadReservedSecondaryEditions(
  supabase: SupabaseAdminClient,
  teamId: string,
  seasonId: string,
): Promise<Set<string>> {
  const { data, error } = await supabase.from("secondary_sponsor_offers")
    .select("secondary_sponsor_objectives(race_edition_id)")
    .eq("team_id", teamId)
    .eq("target_season_id", seasonId)
    .in("status", ["open", "accepted"])
    .returns<{ secondary_sponsor_objectives: { race_edition_id: string | null }[] }[]>();
  if (error) throw new Error(`Impossible de vérifier les courses des partenaires : ${error.message}`);
  return new Set((data ?? []).flatMap(offer =>
    offer.secondary_sponsor_objectives.flatMap(goal => goal.race_edition_id ? [goal.race_edition_id] : []),
  ));
}

async function loadSponsorObjectiveRaceCandidates({
  supabase,
  seasonId,
  requireDistinctDays,
}: {
  supabase: SupabaseAdminClient;
  seasonId: string;
  requireDistinctDays: boolean;
}): Promise<SponsorObjectiveRaceCatalog> {
  const targetSeasonRows = await loadRaceEditionRows(
    supabase,
    seasonId
  );
  let sourceRows = targetSeasonRows;

  if (!requireDistinctDays && targetSeasonRows.length < 3) {
    const { data: activeSeasonRows, error: activeSeasonError } =
      await supabase
        .from("seasons")
        .select("id")
        .eq("status", "active")
        .neq("id", seasonId)
        .limit(1)
        .returns<SeasonReferenceRow[]>();

    if (activeSeasonError) {
      throw new Error(
        `Impossible de rechercher le calendrier de référence des objectifs sponsor : ${activeSeasonError.message}`
      );
    }

    const fallbackSeasonId = activeSeasonRows?.[0]?.id;

    if (fallbackSeasonId) {
      sourceRows = [
        ...targetSeasonRows,
        ...(await loadRaceEditionRows(supabase, fallbackSeasonId)),
      ];
    }
  }

  const raceIds = [...new Set(sourceRows.map((row) => row.race_id))];

  if (raceIds.length === 0) {
    if (requireDistinctDays) return { raceCandidates: [], continentCodeByCountryCode: new Map() };
    throw new Error(
      "Aucune course existante n’est disponible pour générer les objectifs sponsor."
    );
  }

  const raceRows: RaceRow[] = [];

  for (const raceIdBatch of splitIntoBatches(
    raceIds,
    SPONSOR_OBJECTIVE_RELATION_BATCH_SIZE,
  )) {
    const { data, error } = await supabase
      .from("races")
      .select("id, country_id, slug, status, race_format, competition_type, is_monument, is_grand_tour")
      .in("id", raceIdBatch)
      .eq("status", "active")
      .returns<RaceRow[]>();

    if (error) {
      throw new Error(
        `Impossible de charger les courses des objectifs sponsor : ${error.message}`
      );
    }

    raceRows.push(...(data ?? []));
  }

  const { data: countryRows, error: countryError } = await supabase
    .from("countries")
    .select("id, iso_alpha2, continent_code")
    .returns<CountryRow[]>();

  if (countryError) {
    throw new Error(
      `Impossible de charger les pays des courses sponsor : ${countryError.message}`
    );
  }

  const raceCategoryIds = [
    ...new Set(sourceRows.map((edition) => edition.race_category_id)),
  ];
  const { data: categoryRows, error: categoryError } = await supabase
    .from("race_categories")
    .select("id, code")
    .in("id", raceCategoryIds)
    .returns<RaceCategoryRow[]>();

  if (categoryError) {
    throw new Error(
      `Impossible de charger les catégories des courses sponsor : ${categoryError.message}`
    );
  }

  const editionIds = [...new Set(sourceRows.map((edition) => edition.id))];
  const stageRows: RaceStageRow[] = [];

  for (const editionIdBatch of splitIntoBatches(
    editionIds,
    SPONSOR_OBJECTIVE_RELATION_BATCH_SIZE,
  )) {
    const { data, error } = await supabase
      .from("stages")
      .select(requireDistinctDays
        ? "race_edition_id, season_day_id, profile_type, stage_type, status"
        : "race_edition_id, profile_type, stage_type, status")
      .in("race_edition_id", editionIdBatch)
      .returns<RaceStageRow[]>();

    if (error) {
      throw new Error(
        `Impossible de charger les profils des courses sponsor : ${error.message}`
      );
    }

    stageRows.push(...(data ?? []));
  }

  const raceById = new Map(raceRows.map((race) => [race.id, race]));
  const countryCodeById = new Map(
    (countryRows ?? []).map((country) => [country.id, country.iso_alpha2])
  );
  const continentCodeByCountryCode = new Map(
    (countryRows ?? []).map((country) => [
      country.iso_alpha2.trim().toUpperCase(),
      country.continent_code,
    ]),
  );
  const categoryCodeById = new Map(
    (categoryRows ?? []).map((category) => [category.id, category.code]),
  );
  const profileTypesByEditionId = new Map<string, Set<RaceProfileType>>();
  const roadStageCountByEditionId = new Map<string, number>();

  const daysByEdition = new Map<string, Set<string>>();
  for (const stage of stageRows) {
    if (requireDistinctDays) {
      if (stage.status === "cancelled") continue;
      const days = daysByEdition.get(stage.race_edition_id) ?? new Set<string>();
      // An undated stage leaves the whole edition unsafe to propose.
      days.add(stage.season_day_id ?? "");
      daysByEdition.set(stage.race_edition_id, days);
    }
    const profiles =
      profileTypesByEditionId.get(stage.race_edition_id) ??
      new Set<RaceProfileType>();
    profiles.add(stage.profile_type);
    profileTypesByEditionId.set(stage.race_edition_id, profiles);
    if (stage.stage_type === "road" && stage.status !== "cancelled") {
      roadStageCountByEditionId.set(
        stage.race_edition_id,
        (roadStageCountByEditionId.get(stage.race_edition_id) ?? 0) + 1,
      );
    }
  }
  const candidatesByRaceId = new Map<
    string,
    SponsorObjectiveRaceCandidate
  >();

  for (const edition of sourceRows) {
    if (edition.status === "cancelled") {
      continue;
    }

    const race = raceById.get(edition.race_id);
    const countryCode = race
      ? countryCodeById.get(race.country_id)
      : undefined;

    if (!race || !countryCode) {
      continue;
    }

    const candidate: SponsorObjectiveRaceCandidate = {
      raceId: race.id,
      raceEditionId: edition.season_id === seasonId ? edition.id : null,
      ...(requireDistinctDays ? { seasonDayIds: [...(daysByEdition.get(edition.id) ?? [])] } : {}),
      raceSlug: race.slug,
      raceLabel: edition.display_name,
      countryCode,
      continentCode:
        continentCodeByCountryCode.get(countryCode.trim().toUpperCase()) ??
        null,
      registrationPolicy: edition.registration_policy,
      minimumReputation: edition.minimum_reputation,
      categoryCode: categoryCodeById.get(edition.race_category_id),
      raceFormat: race.race_format,
      profileTypes: [
        ...(profileTypesByEditionId.get(edition.id) ?? []),
      ],
      roadStageCount: roadStageCountByEditionId.get(edition.id) ?? 0,
      competitionType: race.competition_type,
      isMonument: race.is_monument,
      isGrandTour: race.is_grand_tour,
    };
    const existingCandidate = candidatesByRaceId.get(race.id);

    if (!existingCandidate || candidate.raceEditionId !== null) {
      candidatesByRaceId.set(race.id, candidate);
    }
  }

  return {
    raceCandidates: [...candidatesByRaceId.values()],
    continentCodeByCountryCode,
  };
}

async function loadTargetSeasonGameYear({
  supabase,
  seasonId,
}: {
  supabase: SupabaseAdminClient;
  seasonId: string;
}): Promise<number> {
  const { data, error } = await supabase
    .from("seasons")
    .select("id, game_year")
    .eq("id", seasonId)
    .maybeSingle<SeasonReferenceRow>();

  if (error) {
    throw new Error(
      `Impossible de dater la saison des objectifs sponsor : ${error.message}`,
    );
  }

  if (!data || !Number.isFinite(data.game_year)) {
    throw new Error("La saison des objectifs sponsor est introuvable.");
  }

  return Math.floor(data.game_year!);
}

async function loadPreviousSponsorObjectivesByOffer({
  supabase,
  seasonId,
  offerIds,
}: {
  supabase: SupabaseAdminClient;
  seasonId: string;
  offerIds: readonly string[];
}): Promise<Map<string, SponsorObjectiveTargetDetails[]>> {
  const historyByOfferId = new Map<string, SponsorObjectiveTargetDetails[]>();
  if (offerIds.length === 0) return historyByOfferId;

  const { data: currentOfferRows, error: currentOffersError } = await supabase
    .from("sponsor_offers")
    .select("id, sponsor_id, sporting_director_id, season_id")
    .in("id", [...offerIds])
    .returns<SponsorOfferIdentityRow[]>();

  if (currentOffersError) {
    throw new Error(
      `Impossible de charger l’identité des offres sponsor : ${currentOffersError.message}`,
    );
  }

  const currentOffers = currentOfferRows ?? [];
  if (currentOffers.length === 0) return historyByOfferId;

  const { data: historicalOfferRows, error: historicalOffersError } =
    await supabase
      .from("sponsor_offers")
      .select("id, sponsor_id, sporting_director_id, season_id")
      .in("sponsor_id", [
        ...new Set(currentOffers.map((offer) => offer.sponsor_id)),
      ])
      .in("sporting_director_id", [
        ...new Set(currentOffers.map((offer) => offer.sporting_director_id)),
      ])
      .neq("season_id", seasonId)
      .returns<SponsorOfferIdentityRow[]>();

  if (historicalOffersError) {
    throw new Error(
      `Impossible de charger l’historique des offres sponsor : ${historicalOffersError.message}`,
    );
  }

  const historicalOffers = historicalOfferRows ?? [];
  if (historicalOffers.length === 0) return historyByOfferId;

  const { data: historicalSeasonRows, error: historicalSeasonsError } =
    await supabase
      .from("seasons")
      .select("id, game_year")
      .in("id", [
        ...new Set(historicalOffers.map((offer) => offer.season_id)),
      ])
      .returns<SeasonReferenceRow[]>();

  if (historicalSeasonsError) {
    throw new Error(
      `Impossible de dater l’historique des objectifs sponsor : ${historicalSeasonsError.message}`,
    );
  }

  const yearBySeasonId = new Map(
    (historicalSeasonRows ?? []).map((season) => [
      season.id,
      Number(season.game_year),
    ]),
  );
  const latestHistoricalOfferIdsByCurrentOfferId = new Map<string, string[]>();

  for (const currentOffer of currentOffers) {
    const matchingOffers = historicalOffers.filter(
      (historicalOffer) =>
        historicalOffer.sponsor_id === currentOffer.sponsor_id &&
        historicalOffer.sporting_director_id ===
          currentOffer.sporting_director_id,
    );
    const latestYear = matchingOffers.reduce(
      (latest, historicalOffer) =>
        Math.max(
          latest,
          yearBySeasonId.get(historicalOffer.season_id) ??
            Number.NEGATIVE_INFINITY,
        ),
      Number.NEGATIVE_INFINITY,
    );
    latestHistoricalOfferIdsByCurrentOfferId.set(
      currentOffer.id,
      matchingOffers
        .filter(
          (historicalOffer) =>
            yearBySeasonId.get(historicalOffer.season_id) === latestYear,
        )
        .map((historicalOffer) => historicalOffer.id),
    );
  }

  const historicalOfferIds = [
    ...new Set([...latestHistoricalOfferIdsByCurrentOfferId.values()].flat()),
  ];
  if (historicalOfferIds.length === 0) return historyByOfferId;

  const objectiveRows: SponsorObjectiveHistoryRow[] = [];

  for (const offerIdBatch of splitIntoBatches(
    historicalOfferIds,
    SPONSOR_OBJECTIVE_RELATION_BATCH_SIZE,
  )) {
    const { data, error } = await supabase
      .from("sponsor_objectives")
      .select("sponsor_offer_id, target_details")
      .in("sponsor_offer_id", offerIdBatch)
      .returns<SponsorObjectiveHistoryRow[]>();

    if (error) {
      throw new Error(
        `Impossible de charger l’historique des objectifs sponsor : ${error.message}`,
      );
    }

    objectiveRows.push(...(data ?? []));
  }

  const objectivesByHistoricalOfferId = new Map<
    string,
    SponsorObjectiveTargetDetails[]
  >();

  for (const objective of objectiveRows) {
    const objectives =
      objectivesByHistoricalOfferId.get(objective.sponsor_offer_id) ?? [];
    objectives.push(objective.target_details);
    objectivesByHistoricalOfferId.set(objective.sponsor_offer_id, objectives);
  }

  for (const currentOffer of currentOffers) {
    const matchingHistoricalOfferIds =
      latestHistoricalOfferIdsByCurrentOfferId.get(currentOffer.id) ?? [];
    historyByOfferId.set(
      currentOffer.id,
      matchingHistoricalOfferIds.flatMap(
        (historicalOfferId) =>
          objectivesByHistoricalOfferId.get(historicalOfferId) ?? [],
      ),
    );
  }

  return historyByOfferId;
}

async function loadSponsorObjectiveTeamRiderCandidates({
  supabase,
  seasonId,
  teamId,
}: {
  supabase: SupabaseAdminClient;
  seasonId: string;
  teamId: string;
}): Promise<SponsorObjectiveTeamRiderCandidate[]> {
  const [targetSeasonResult, contractResult] = await Promise.all([
    supabase
      .from("seasons")
      .select("id, game_year")
      .eq("id", seasonId)
      .maybeSingle<SeasonReferenceRow>(),
    supabase
      .from("rider_contracts")
      .select("rider_id, start_season_id, end_season_id, status")
      .eq("team_id", teamId)
      .in("status", ["active", "planned"])
      .returns<TeamRiderContractRow[]>(),
  ]);

  if (targetSeasonResult.error) {
    throw new Error(
      `Impossible de charger la saison des leaders sponsor : ${targetSeasonResult.error.message}`,
    );
  }
  if (contractResult.error) {
    throw new Error(
      `Impossible de charger l’effectif des leaders sponsor : ${contractResult.error.message}`,
    );
  }

  const targetSeason = targetSeasonResult.data;
  const targetGameYear = Number(targetSeason?.game_year);
  const contracts = contractResult.data ?? [];
  if (!targetSeason || !Number.isFinite(targetGameYear) || contracts.length === 0) {
    return [];
  }

  const referencedSeasonIds = [
    ...new Set(
      contracts.flatMap((contract) => [
        contract.start_season_id,
        contract.end_season_id,
      ]),
    ),
  ];
  const { data: seasonRows, error: seasonsError } = await supabase
    .from("seasons")
    .select("id, game_year")
    .in("id", referencedSeasonIds)
    .returns<SeasonReferenceRow[]>();

  if (seasonsError) {
    throw new Error(
      `Impossible de dater les contrats des leaders sponsor : ${seasonsError.message}`,
    );
  }

  const yearBySeasonId = new Map(
    (seasonRows ?? []).map((season) => [season.id, Number(season.game_year)]),
  );
  const coveredContracts = contracts.filter((contract) => {
    const startYear = yearBySeasonId.get(contract.start_season_id);
    const endYear = yearBySeasonId.get(contract.end_season_id);
    return startYear !== undefined && endYear !== undefined &&
      startYear <= targetGameYear && targetGameYear <= endYear;
  });
  const riderIds = [...new Set(coveredContracts.map((contract) => contract.rider_id))];
  if (riderIds.length === 0) return [];

  const { data: riderRows, error: riderError } = await supabase
    .from("riders")
    .select("id, country_id, first_name, last_name")
    .in("id", riderIds)
    .returns<RiderRow[]>();

  if (riderError) {
    throw new Error(
      `Impossible de charger les leaders potentiels du sponsor : ${riderError.message}`,
    );
  }

  const riders = riderRows ?? [];
  if (riders.length === 0) return [];

  const countryIds = [...new Set(riders.map((rider) => rider.country_id))];
  const [countryResult, targetRatings, activeSeasonResult] = await Promise.all([
    supabase
      .from("countries")
      .select("id, iso_alpha2, continent_code")
      .in("id", countryIds)
      .returns<CountryRow[]>(),
    loadRiderSeasonRatingRows({ supabase, seasonId, riderIds }),
    supabase
      .from("seasons")
      .select("id")
      .eq("status", "active")
      .limit(1)
      .returns<SeasonReferenceRow[]>(),
  ]);

  if (countryResult.error) {
    throw new Error(
      `Impossible de charger les nationalités des leaders sponsor : ${countryResult.error.message}`,
    );
  }
  if (activeSeasonResult.error) {
    throw new Error(
      `Impossible de charger la saison de référence des leaders sponsor : ${activeSeasonResult.error.message}`,
    );
  }

  const ratingsByRiderId = new Map(
    targetRatings.map((ratings) => [ratings.rider_id, ratings]),
  );
  const activeSeasonId = activeSeasonResult.data?.[0]?.id;
  const missingRiderIds = riderIds.filter(
    (riderId) => !ratingsByRiderId.has(riderId),
  );

  if (missingRiderIds.length > 0 && activeSeasonId && activeSeasonId !== seasonId) {
    const fallbackRatings = await loadRiderSeasonRatingRows({
      supabase,
      seasonId: activeSeasonId,
      riderIds: missingRiderIds,
    });
    for (const ratings of fallbackRatings) {
      ratingsByRiderId.set(ratings.rider_id, ratings);
    }
  }

  const countryCodeById = new Map(
    (countryResult.data ?? []).map((country) => [
      country.id,
      country.iso_alpha2.trim().toUpperCase(),
    ]),
  );
  const contractByRiderId = new Map(
    coveredContracts.map((contract) => [contract.rider_id, contract]),
  );

  return riders.flatMap((rider) => {
    const ratingRow = ratingsByRiderId.get(rider.id);
    const countryCode = countryCodeById.get(rider.country_id);
    const contract = contractByRiderId.get(rider.id);
    if (!ratingRow || !countryCode || !contract) return [];

    const ratings = toRiderRatings(ratingRow);
    return [{
      riderId: rider.id,
      riderName: `${rider.first_name} ${rider.last_name}`.trim(),
      countryCode,
      sportingProfile: getRiderSportingProfile(ratings),
      overallRating: calculateNationRiderOverall(ratings),
      ratings,
      joinedForTargetSeason:
        yearBySeasonId.get(contract.start_season_id) === targetGameYear,
    }];
  });
}

async function loadSponsorObjectiveRiderCandidates({
  supabase,
  seasonId,
  teamId,
  sponsorCountryCodes,
}: {
  supabase: SupabaseAdminClient;
  seasonId: string;
  teamId: string;
  sponsorCountryCodes: readonly string[];
}): Promise<SponsorObjectiveRiderCandidate[]> {
  const normalizedCountryCodes = [
    ...new Set(
      sponsorCountryCodes
        .map((countryCode) => countryCode.trim().toUpperCase())
        .filter(Boolean),
    ),
  ];

  if (normalizedCountryCodes.length === 0) return [];

  const { data: countryRows, error: countryError } = await supabase
    .from("countries")
    .select("id, iso_alpha2, continent_code")
    .in("iso_alpha2", normalizedCountryCodes)
    .returns<CountryRow[]>();

  if (countryError) {
    throw new Error(
      `Impossible de charger les pays des cibles de recrutement sponsor : ${countryError.message}`,
    );
  }

  const countries = countryRows ?? [];
  const countryIds = countries.map((country) => country.id);
  if (countryIds.length === 0) return [];

  const { data: riderRows, error: riderError } = await supabase
    .from("riders")
    .select("id, country_id, first_name, last_name")
    .in("country_id", countryIds)
    .in("status", ["active", "free_agent"])
    .returns<RiderRow[]>();

  if (riderError) {
    throw new Error(
      `Impossible de charger les coureurs ciblables par les sponsors : ${riderError.message}`,
    );
  }

  const riders = riderRows ?? [];
  const riderIds = riders.map((rider) => rider.id);
  if (riderIds.length === 0) return [];

  const [targetSeasonRatings, activeSeasonResult, contractRows] =
    await Promise.all([
      loadRiderSeasonRatingRows({ supabase, seasonId, riderIds }),
      supabase
        .from("seasons")
        .select("id")
        .eq("status", "active")
        .limit(1)
        .returns<SeasonReferenceRow[]>(),
      loadRiderContractAvailabilityRows({ supabase, riderIds }),
    ]);

  if (activeSeasonResult.error) {
    throw new Error(
      `Impossible de charger la saison de référence des cibles sponsor : ${activeSeasonResult.error.message}`,
    );
  }

  const ratingsByRiderId = new Map(
    targetSeasonRatings.map((ratings) => [ratings.rider_id, ratings]),
  );
  const missingRiderIds = riderIds.filter(
    (riderId) => !ratingsByRiderId.has(riderId),
  );
  const activeSeasonId = activeSeasonResult.data?.[0]?.id;

  if (
    missingRiderIds.length > 0 &&
    activeSeasonId &&
    activeSeasonId !== seasonId
  ) {
    const fallbackRatings = await loadRiderSeasonRatingRows({
      supabase,
      seasonId: activeSeasonId,
      riderIds: missingRiderIds,
    });

    for (const ratings of fallbackRatings) {
      ratingsByRiderId.set(ratings.rider_id, ratings);
    }
  }

  const unavailableRiderIds = new Set(
    contractRows
      .filter(
        (contract) =>
          contract.status === "planned" || contract.team_id === teamId,
      )
      .map((contract) => contract.rider_id),
  );
  const countryCodeById = new Map(
    countries.map((country) => [
      country.id,
      country.iso_alpha2.trim().toUpperCase(),
    ]),
  );

  return riders.flatMap((rider) => {
    if (unavailableRiderIds.has(rider.id)) return [];

    const ratingRow = ratingsByRiderId.get(rider.id);
    const countryCode = countryCodeById.get(rider.country_id);
    if (!ratingRow || !countryCode) return [];

    const ratings = toRiderRatings(ratingRow);

    return [{
      riderId: rider.id,
      riderName: `${rider.first_name} ${rider.last_name}`.trim(),
      countryCode,
      sportingProfile: getRiderSportingProfile(ratings),
      overallRating: calculateNationRiderOverall(ratings),
      ratings,
    }];
  });
}

async function loadRiderSeasonRatingRows({
  supabase,
  seasonId,
  riderIds,
}: {
  supabase: SupabaseAdminClient;
  seasonId: string;
  riderIds: readonly string[];
}): Promise<RiderSeasonRatingRow[]> {
  const rows: RiderSeasonRatingRow[] = [];

  for (const riderIdBatch of splitIntoBatches(
    riderIds,
    SPONSOR_OBJECTIVE_RELATION_BATCH_SIZE,
  )) {
    const { data, error } = await supabase
      .from("rider_season_ratings")
      .select(
        "rider_id, mountain, hills, flat, time_trial, cobbles, sprint, acceleration, downhill, endurance, resistance, recovery, breakaway, prologue",
      )
      .eq("season_id", seasonId)
      .in("rider_id", riderIdBatch)
      .returns<RiderSeasonRatingRow[]>();

    if (error) {
      throw new Error(
        `Impossible de charger le niveau des cibles de recrutement sponsor : ${error.message}`,
      );
    }

    rows.push(...(data ?? []));
  }

  return rows;
}

async function loadRiderContractAvailabilityRows({
  supabase,
  riderIds,
}: {
  supabase: SupabaseAdminClient;
  riderIds: readonly string[];
}): Promise<RiderContractAvailabilityRow[]> {
  const rows: RiderContractAvailabilityRow[] = [];

  for (const riderIdBatch of splitIntoBatches(
    riderIds,
    SPONSOR_OBJECTIVE_RELATION_BATCH_SIZE,
  )) {
    const { data, error } = await supabase
      .from("rider_contracts")
      .select("rider_id, team_id, status")
      .in("rider_id", riderIdBatch)
      .in("status", ["planned", "active"])
      .returns<RiderContractAvailabilityRow[]>();

    if (error) {
      throw new Error(
        `Impossible de vérifier la disponibilité des cibles sponsor : ${error.message}`,
      );
    }

    rows.push(...(data ?? []));
  }

  return rows;
}

function toRiderRatings(row: RiderSeasonRatingRow): RiderRatings {
  return {
    mountain: row.mountain,
    hills: row.hills,
    flat: row.flat,
    timeTrial: row.time_trial,
    cobbles: row.cobbles,
    sprint: row.sprint,
    acceleration: row.acceleration,
    downhill: row.downhill,
    endurance: row.endurance,
    resistance: row.resistance,
    recovery: row.recovery,
    breakaway: row.breakaway,
    prologue: row.prologue,
  };
}

function splitIntoBatches<T>(
  values: readonly T[],
  batchSize: number,
): T[][] {
  if (batchSize <= 0) {
    throw new Error("La taille d'un lot doit être strictement positive.");
  }

  const batches: T[][] = [];

  for (let index = 0; index < values.length; index += batchSize) {
    batches.push(values.slice(index, index + batchSize));
  }

  return batches;
}

async function loadRaceEditionRows(
  supabase: SupabaseAdminClient,
  seasonId: string
): Promise<RaceEditionRow[]> {
  const { data, error } = await supabase
    .from("race_editions")
    .select(
      "id, race_id, season_id, race_category_id, display_name, status, registration_policy, minimum_reputation"
    )
    .eq("season_id", seasonId)
    .neq("status", "cancelled")
    .order("id")
    .returns<RaceEditionRow[]>();

  if (error) {
    throw new Error(
      `Impossible de charger le calendrier des objectifs sponsor : ${error.message}`
    );
  }

  return data ?? [];
}

export async function repairLegacyRaceObjectives({
  supabase,
  objectiveRows,
  sponsorCountryCode,
  sponsorPrestige,
  targetSeasonGameYear,
  teamReputationPoints,
  raceCandidates,
  generatedObjectives,
  random,
}: {
  supabase: SupabaseAdminClient;
  objectiveRows: readonly SponsorObjectiveRow[];
  sponsorCountryCode: string;
  sponsorPrestige: Sponsor["prestige"];
  targetSeasonGameYear: number;
  teamReputationPoints: number;
  raceCandidates: readonly SponsorObjectiveRaceCandidate[];
  generatedObjectives?: Readonly<ReturnType<typeof generateProvisionalSponsorObjectives>>;
  random: () => number;
}): Promise<void> {
  if (targetSeasonGameYear >= 5) {
    const provisionalRows = objectiveRows.filter((objective) => objective.status === "draft" && objective.is_provisional);
    if (provisionalRows.length === 0) return;
    if (!generatedObjectives) {
      throw new Error("Le plan sportif calibré est obligatoire pour compléter les objectifs sponsor.");
    }
    await repairCalibratedDraftObjectives({ supabase, objectiveRows: provisionalRows, generatedObjectives });
    return;
  }

  const raceObjectiveRows = objectiveRows.filter(
    // Une offre peut être réparée avant signature. Un contrat signé conserve
    // ses courses, même si un nouveau tirage ou la réputation a changé.
    (objective) => objective.objective_type === "race_result" && objective.status === "draft"
  );

  if (raceObjectiveRows.length === 0) {
    return;
  }

  const selectedRaces = selectSponsorObjectiveRaces({
    sponsorCountryCode,
    sponsorPrestige,
    targetSeasonGameYear,
    teamReputationPoints,
    raceCandidates,
    count: raceObjectiveRows.length,
    random,
  });
  const prestigeCategoryPolicyEnabled =
    targetSeasonGameYear >=
      SPONSOR_OBJECTIVE_PRESTIGE_CATEGORY_POLICY_START_GAME_YEAR;
  const eligibleCandidateByRaceId = new Map(
    (prestigeCategoryPolicyEnabled
      ? selectedRaces
      : raceCandidates.filter((candidate) =>
          isSponsorObjectiveRaceCandidateEligible(
            candidate,
            teamReputationPoints,
          )
        )
    ).map((candidate) => [candidate.raceId, candidate])
  );
  const retainedRaceIds = new Set(
    raceObjectiveRows.flatMap((objective) => {
      const details = objective.target_details;

      return details.kind === "race_result" &&
        eligibleCandidateByRaceId.has(details.raceId)
        ? [details.raceId]
        : [];
    })
  );
  const replacementRaces = selectedRaces.filter(
    (race) => !retainedRaceIds.has(race.raceId)
  );
  let replacementIndex = 0;

  for (const objective of raceObjectiveRows) {
    const details = objective.target_details;
    const isAlreadyLinked =
      details.kind === "race_result" &&
      eligibleCandidateByRaceId.has(details.raceId);

    if (isAlreadyLinked) {
      continue;
    }

    const replacement = replacementRaces[replacementIndex];
    replacementIndex += 1;

    if (!replacement) {
      throw new Error(
        `Aucune course de remplacement n’est disponible pour l’objectif ${objective.id}.`
      );
    }

    const achievementType =
      details.kind === "race_result" && details.achievementType === "win"
        ? "win"
        : "top_n";
    const targetRank =
      achievementType === "top_n" &&
      details.kind === "race_result" &&
      typeof details.targetRank === "number" &&
      details.targetRank > 0
        ? details.targetRank
        : achievementType === "top_n"
          ? 10
          : null;
    const requiredCount =
      details.kind === "race_result" && details.requiredCount > 0
        ? details.requiredCount
        : 1;
    const name =
      achievementType === "win"
        ? `Remporter ${replacement.raceLabel}`
        : `Top ${targetRank} sur ${replacement.raceLabel}`;
    const description =
      achievementType === "win"
        ? `Obtenir la victoire sur ${replacement.raceLabel} pendant la saison.`
        : `Placer au moins un coureur parmi les ${targetRank} premiers de ${replacement.raceLabel}.`;
    const { error } = await supabase
      .from("sponsor_objectives")
      .update({
        name,
        description,
        target_details: {
          kind: "race_result",
          raceId: replacement.raceId,
          raceEditionId: replacement.raceEditionId,
          raceSlug: replacement.raceSlug,
          raceLabel: replacement.raceLabel,
          countryCode: replacement.countryCode,
          achievementType,
          targetRank,
          requiredCount,
        },
      })
      .eq("id", objective.id)
      .eq("status", "draft");

    if (error) {
      throw new Error(
        `Impossible de relier l’objectif ${objective.id} à une course existante : ${error.message}`
      );
    }
  }
}

async function repairCalibratedDraftObjectives({
  supabase,
  objectiveRows,
  generatedObjectives,
}: {
  supabase: SupabaseAdminClient;
  objectiveRows: readonly SponsorObjectiveRow[];
  generatedObjectives: Readonly<ReturnType<typeof generateProvisionalSponsorObjectives>>;
}): Promise<void> {
  const generatedByOrder = new Map(generatedObjectives.map((objective) => [objective.displayOrder, objective]));
  for (const row of [...objectiveRows].sort((left, right) => left.display_order - right.display_order)) {
    if (row.status !== "draft" || !row.is_provisional) continue;
    // Reconcile the incomplete snapshot by slot, not by the number of old race
    // targets. A sparse suitable calendar may legitimately replace an old race
    // slot with another coherent objective family from the same generated plan.
    const replacement = generatedByOrder.get(row.display_order);
    if (!replacement) throw new Error("Le plan sportif calibré est obligatoire pour compléter les objectifs sponsor.");
    if (row.name === replacement.name && row.description === replacement.description
      && row.objective_type === replacement.objectiveType && row.priority === replacement.priority
      && row.evaluation_timing === replacement.evaluationTiming
      && row.evaluation_day_number === replacement.evaluationDayNumber
      && Number(row.renewal_bonus_percent) === replacement.renewalBonusPercent
      && Number(row.satisfaction_points) === replacement.satisfactionPoints
      && JSON.stringify(row.target_details) === JSON.stringify(replacement.targetDetails)) continue;
    const update = {
      name: replacement.name,
      description: replacement.description,
      objective_type: replacement.objectiveType,
      priority: replacement.priority,
      evaluation_timing: replacement.evaluationTiming,
      evaluation_day_number: replacement.evaluationDayNumber,
      renewal_bonus_percent: replacement.renewalBonusPercent,
      satisfaction_points: replacement.satisfactionPoints,
      target_details: replacement.targetDetails,
    };
    const removesRaceTarget = row.target_details.kind === "race_result" && replacement.targetDetails.kind !== "race_result";
    const clearsRaceLink = row.target_details.kind === "race_result"
      && (replacement.targetDetails.kind !== "race_result" || !replacement.targetDetails.raceEditionId);
    const { error } = await supabase.from("sponsor_objectives").update(update)
      .eq("id", row.id).eq("status", "draft").eq("is_provisional", true);
    if (error) throw new Error(`Impossible de relier l’objectif ${row.id} à une course existante : ${error.message}`);
    if (clearsRaceLink) {
      const { error: linkError } = await supabase.from("race_result_objectives").delete().eq("objective_id", row.id);
      if (linkError) throw new Error(`Impossible de synchroniser la course de l’objectif ${row.id} : ${linkError.message}`);
    }
    if (removesRaceTarget) {
      const { error: termsError } = await supabase.from("sponsor_main_objective_terms").delete()
        .eq("sponsor_objective_id", row.id).eq("settlement_status", "pending");
      if (termsError) throw new Error(`Impossible de retirer les anciennes conditions de l’objectif ${row.id} : ${termsError.message}`);
    }
    Object.assign(row, update);
  }
}

async function syncRaceResultObjectiveLinks(
  supabase: SupabaseAdminClient,
  objectiveRows: readonly SponsorObjectiveRow[],
  preserveExistingLinks = false,
): Promise<void> {
  for (const objective of objectiveRows) {
    if (
      objective.objective_type !== "race_result" ||
      objective.target_details.kind !== "race_result"
    ) {
      continue;
    }

    const details = objective.target_details;

    if (!details.raceEditionId) {
      continue;
    }

    const { error } = await supabase
      .from("race_result_objectives")
      .upsert(
        {
          objective_id: objective.id,
          race_edition_id: details.raceEditionId,
          stage_id: null,
          target_scope: "race_final",
          achievement_type: details.achievementType,
          target_rank: details.targetRank,
          required_count: details.requiredCount,
        },
        { onConflict: "objective_id", ...(preserveExistingLinks ? { ignoreDuplicates: true } : {}) }
      );

    if (error) {
      throw new Error(
        `Impossible de synchroniser la course de l’objectif ${objective.id} : ${error.message}`
      );
    }
  }
}
function getObjectiveFamily(
  details: SponsorObjectiveTargetDetails,
): string {
  if (details.kind === "race_result") {
    return "race_result";
  }

  return getObjectiveSignature(details);
}

function countObjectiveFamilies(
  detailsList: readonly SponsorObjectiveTargetDetails[],
): Map<string, number> {
  const counts = new Map<string, number>();

  for (const details of detailsList) {
    const family = getObjectiveFamily(details);
    counts.set(family, (counts.get(family) ?? 0) + 1);
  }

  return counts;
}
