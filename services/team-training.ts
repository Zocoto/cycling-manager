import "server-only";
import type { RiderJerseyAppearance } from "@/lib/rider-jersey";

import { gameSeasonDayCount } from "@/lib/game/season-clock";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { collectPaginatedRows } from "@/lib/supabase/pagination";
import { loadTeamTrainingHistory } from "@/services/team-training-history";
import { loadRiderConditionHistory } from "@/services/rider-condition-history";
import {
  TRAINER_SPECIALTY_LABELS,
  isTrainerSpecialty,
  type TrainerSpecialty,
} from "@/lib/game/staff";
import {
  STAFF_TALENT_DEFINITIONS,
  describeStaffTalent,
  getTrainerTalentSpecialty,
  isStaffTalentForRole,
  type StaffTalentCode,
} from "@/lib/game/staff-talents";
import {
  buildRiderTrainingSeasonReport,
  getLongevityTier,
  getSeasonDeclinePoints,
  getTrainerRiderCapacity,
  indexLatestTrainingSessionsByRider,
  isTrainingDomain,
  TRAINING_STAT_CODES,
  type RiderTrainingReport,
  type RiderTrainingSeasonReport,
  type TrainingDomain,
  type TrainingSeasonStatProgressRow,
} from "@/lib/game/training";
import { buildTrainingBonusBreakdown } from "@/lib/game/training-bonus-breakdown";
import { getTrainingRewardMultiplierForDay } from "@/lib/game/training-reward-multiplier";
import { getTrainingPersonalityBonus } from "@/lib/game/training-personality-bonus";
import {
  parseSquadStatus,
  type SquadStatus,
} from "@/lib/game/squad-status";
import { isNationalPerformanceCenterSpecializationCode } from "@/lib/game/federation-infrastructure-effects";
import {
  getSkippedLowFormRecoveryGain,
  isTrainingCenterSpecializationCode,
} from "@/lib/game/training-center-specialization";

type DirectorRow = { id: string };
type AssignmentRow = { team_id: string };
type SeasonRow = {
  id: string;
  name: string;
  game_year: number;
  current_day_number: number | null;
};
type TeamSeasonRow = {
  team_id: string;
  display_name: string;
  registration_country_id: string;
};
type DayRow = { id: string; day_number: number; calendar_date: string };
type ContractRow = { rider_id: string; squad_status: string | null };
type RiderRow = {
  id: string;
  country_id: string;
  first_name: string;
  last_name: string;
  avatar_profile_key: string | null;
  avatar_seed: number | string | null;
  potential_steps: number;
  decline_resistance_multiplier: number | string;
  personality_key?: string | null;
};
type CountryRow = { id: string; name: string; iso_alpha2: string };
type SpecialAbilityRow = {
  rider_id: string;
  ability_code: "iron_health" | "first_in_class";
};
type TeamInfrastructureRow = {
  infrastructure_code: "training_center";
  level: number;
  efficiency_bonus_percentage: number | string;
};
type FederationInfrastructureRow = {
  infrastructure_code:
    | "national_performance_center"
    | "federal_staff_institute";
  level: number;
};
type TrainingRewardEffectRow = {
  effect_payload: Record<string, unknown>;
  starts_day_number: number;
  ends_day_number: number;
  consumed_day_number: number | null;
  status: "active" | "consumed";
};
type RatingRow = {
  rider_id: string;
  age: number;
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
type ConditionRow = {
  rider_id: string;
  season_day_id: string;
  form: number;
  morale: number | string;
  updated_at: string;
};
type PlanRow = {
  rider_id: string;
  intensity: number;
  domain: string;
  trainer_contract_id: string | null;
  effective_from_day_number: number;
  created_at: string;
};
type SettingRow = {
  minimum_form: number;
  effective_from_day_number: number;
  created_at: string;
};
type StaffContractRow = { id: string; staff_member_id: string };
type StaffMemberRow = {
  id: string;
  country_id: string;
  first_name: string;
  last_name: string;
  level: number;
  trainer_specialty: string | null;
};
type StaffTalentRow = {
  staff_member_id: string;
  slot_number: number;
  talent_code: string;
};
type StatProgressRow = TrainingSeasonStatProgressRow & {
  rider_id: string;
};

export type TeamTrainer = {
  contractId: string;
  countryId: string;
  countryName: string;
  countryCode: string;
  firstName: string;
  lastName: string;
  level: number;
  specialty: TrainerSpecialty;
  specialtyLabel: string;
  efficiencyBonus: number;
  talents: Array<{
    slot: number;
    code: StaffTalentCode;
    label: string;
    description: string;
    specialty: TrainerSpecialty;
    specialtyLabel: string;
    efficiencyBonus: number;
  }>;
  assignedRiderCount: number;
  riderCapacity: number;
};

export type TeamTrainingRider = {
  id: string;
  championshipJersey?: RiderJerseyAppearance;
  firstName: string;
  lastName: string;
  countryName: string;
  countryCode: string;
  avatarProfileKey: string | null;
  avatarSeed: number | string | null;
  age: number;
  potentialSteps: number;
  form: number;
  morale: number;
  squadStatus: SquadStatus | null;
  declineProfile: {
    seasonPointsBeforeTraining: number;
    naturalMultiplier: number;
    longevityTier: ReturnType<typeof getLongevityTier>;
    hasIronHealth: boolean;
  };
  ratings: Omit<RatingRow, "rider_id" | "age">;
  plan: {
    intensity: number;
    domain: TrainingDomain;
    trainerContractId: string | null;
    effectiveFromDayNumber: number;
    isPending: boolean;
  };
  latestReport: RiderTrainingReport | null;
  seasonReport: RiderTrainingSeasonReport | null;
};

export type TeamTrainingOverview = {
  teamId: string;
  teamName: string;
  seasonId: string;
  seasonName: string;
  currentDayNumber: number;
  seasonLength: number;
  minimumForm: number;
  minimumFormEffectiveFromDayNumber: number;
  minimumFormIsPending: boolean;
  lowFormRestGain: number;
  sessionCutoffPassed: boolean;
  trainers: TeamTrainer[];
  riders: TeamTrainingRider[];
};

export async function getCurrentTeamTrainingOverview(
  authUserId: string,
): Promise<TeamTrainingOverview | null> {
  const admin = createSupabaseAdminClient();

  const context = await loadTeamTrainingContext(admin, authUserId);
  if (!context) return null;

  const { teamSeason, season } = context;
  const [daysResult, contractsResult, settingsResult, staffContractsResult] =
    await Promise.all([
      admin
        .from("season_days")
        .select("id, day_number, calendar_date")
        .eq("season_id", season.id)
        .order("day_number")
        .returns<DayRow[]>(),
      admin
        .from("rider_contracts")
        .select("rider_id, squad_status")
        .eq("team_id", teamSeason.team_id)
        .eq("status", "active")
        .returns<ContractRow[]>(),
      admin
        .from("team_training_setting_versions")
        .select("minimum_form, effective_from_day_number, created_at")
        .eq("team_id", teamSeason.team_id)
        .eq("season_id", season.id)
        .order("effective_from_day_number", { ascending: false })
        .order("created_at", { ascending: false })
        .returns<SettingRow[]>(),
      admin
        .from("staff_contracts")
        .select("id, staff_member_id")
        .eq("team_id", teamSeason.team_id)
        .eq("status", "active")
        .returns<StaffContractRow[]>(),
    ]);

  assertQuery(daysResult.error, "les journées de saison");
  assertQuery(contractsResult.error, "les contrats des coureurs");
  assertQuery(settingsResult.error, "le seuil de forme");
  assertQuery(staffContractsResult.error, "les contrats des entraîneurs");

  const days = daysResult.data ?? [];
  const currentDayNumber = season.current_day_number ?? 1;
  const conditionDayIds = days
    .filter((day) => day.day_number <= currentDayNumber)
    .map((day) => day.id);
  const riderIds = (contractsResult.data ?? []).map((contract) => contract.rider_id);
  const staffContracts = staffContractsResult.data ?? [];
  const staffMemberIds = staffContracts.map((contract) => contract.staff_member_id);

  const [
    plansResult,
    ridersResult,
    ratingsResult,
    conditionsResult,
    sessionsResult,
    statProgressResult,
    staffMembersResult,
    staffTalentsResult,
    specialAbilitiesResult,
    teamInfrastructuresResult,
    trainingCenterSpecializationResult,
    federationInfrastructuresResult,
    federationPerformanceSpecializationResult,
    trainingRewardEffectsResult,
  ] =
    await Promise.all([
      riderIds.length
        ? collectPaginatedRows<PlanRow, { message: string }>({
            fetchPage: async (from, to) => admin
              .from("rider_training_plan_versions")
              .select("rider_id, intensity, domain, trainer_contract_id, effective_from_day_number, created_at")
              .eq("team_id", teamSeason.team_id)
              .eq("season_id", season.id)
              .in("rider_id", riderIds)
              .order("effective_from_day_number", { ascending: false })
              .order("created_at", { ascending: false })
              .order("id", { ascending: false })
              .range(from, to)
              .returns<PlanRow[]>(),
          })
        : Promise.resolve({ data: [] as PlanRow[], error: null }),
      riderIds.length
        ? admin
            .from("riders")
            .select(
              "id, country_id, first_name, last_name, avatar_profile_key, avatar_seed, potential_steps, decline_resistance_multiplier, personality_key",
            )
            .in("id", riderIds)
            .returns<RiderRow[]>()
        : Promise.resolve({ data: [] as RiderRow[], error: null }),
      riderIds.length
        ? admin
            .from("rider_season_ratings")
            .select(
              "rider_id, age, mountain, hills, flat, time_trial, cobbles, sprint, acceleration, downhill, endurance, resistance, recovery, breakaway, prologue",
            )
            .eq("season_id", season.id)
            .in("rider_id", riderIds)
            .returns<RatingRow[]>()
        : Promise.resolve({ data: [] as RatingRow[], error: null }),
      loadRiderConditionHistory<ConditionRow>(admin, riderIds, conditionDayIds),
      loadTeamTrainingHistory(admin, season.id, riderIds),
      riderIds.length
        ? admin
            .from("rider_training_stat_progress")
            .select(
              "rider_id, stat_code, initial_rating, balance_milli, total_training_milli, rating_gain, rating_loss",
            )
            .eq("season_id", season.id)
            .in("rider_id", riderIds)
            .returns<StatProgressRow[]>()
        : Promise.resolve({ data: [] as StatProgressRow[], error: null }),
      staffMemberIds.length
        ? admin
            .from("staff_members")
            .select("id, country_id, first_name, last_name, level, trainer_specialty")
            .eq("role", "trainer")
            .in("id", staffMemberIds)
            .returns<StaffMemberRow[]>()
        : Promise.resolve({ data: [] as StaffMemberRow[], error: null }),
      staffMemberIds.length
        ? admin
            .from("staff_member_talents")
            .select("staff_member_id, slot_number, talent_code")
            .in("staff_member_id", staffMemberIds)
            .order("slot_number", { ascending: true })
            .returns<StaffTalentRow[]>()
        : Promise.resolve({ data: [] as StaffTalentRow[], error: null }),
      riderIds.length
        ? admin
            .from("rider_special_abilities")
            .select("rider_id, ability_code")
            .in("ability_code", ["iron_health", "first_in_class"])
            .in("rider_id", riderIds)
            .returns<SpecialAbilityRow[]>()
        : Promise.resolve({ data: [] as SpecialAbilityRow[], error: null }),
      admin
        .from("team_infrastructures")
        .select("infrastructure_code, level, efficiency_bonus_percentage")
        .eq("team_id", teamSeason.team_id)
        .eq("infrastructure_code", "training_center")
        .returns<TeamInfrastructureRow[]>(),
      admin.rpc("get_team_infrastructure_specialization", {
        p_team_id: teamSeason.team_id,
        p_infrastructure_code: "training_center",
      }),
      admin
        .from("national_federation_infrastructures")
        .select("infrastructure_code, level")
        .eq("country_id", teamSeason.registration_country_id)
        .in("infrastructure_code", [
          "national_performance_center",
          "federal_staff_institute",
        ])
        .returns<FederationInfrastructureRow[]>(),
      admin.rpc("get_federation_infrastructure_specialization", {
        p_country_id: teamSeason.registration_country_id,
        p_infrastructure_code: "national_performance_center",
      }),
      admin
        .from("daily_reward_active_effects")
        .select(
          "effect_payload, starts_day_number, ends_day_number, consumed_day_number, status",
        )
        .eq("team_id", teamSeason.team_id)
        .eq("season_id", season.id)
        .eq("effect_kind", "training_multiplier")
        .in("status", ["active", "consumed"])
        .returns<TrainingRewardEffectRow[]>(),
    ]);

  assertQuery(plansResult.error, "les programmes d’entraînement");
  assertQuery(ridersResult.error, "les coureurs");
  assertQuery(ratingsResult.error, "les caractéristiques des coureurs");
  assertQuery(conditionsResult.error, "la forme des coureurs");
  assertQuery(sessionsResult.error, "les rapports d’entraînement");
  assertQuery(statProgressResult.error, "la progression saisonnière des coureurs");
  assertQuery(staffMembersResult.error, "les entraîneurs");
  assertQuery(staffTalentsResult.error, "les talents des entraîneurs");
  assertQuery(specialAbilitiesResult.error, "les capacités spéciales d’entraînement");
  assertQuery(teamInfrastructuresResult.error, "le Centre d’entraînement");
  assertQuery(
    trainingCenterSpecializationResult.error,
    "l’orientation du Centre d’entraînement",
  );
  assertQuery(
    federationInfrastructuresResult.error,
    "les infrastructures fédérales d’entraînement",
  );
  assertQuery(
    federationPerformanceSpecializationResult.error,
    "l’orientation du Centre national de performance",
  );
  assertQuery(trainingRewardEffectsResult.error, "les bonus quotidiens d’entraînement");

  const countryIds = [
    ...new Set([
      ...(ridersResult.data ?? []).map((rider) => rider.country_id),
      ...(staffMembersResult.data ?? []).map((member) => member.country_id),
    ]),
  ];
  const countriesResult = countryIds.length
    ? await admin
        .from("countries")
        .select("id, name, iso_alpha2")
        .in("id", countryIds)
        .returns<CountryRow[]>()
    : { data: [] as CountryRow[], error: null };
  assertQuery(countriesResult.error, "les pays des coureurs");

  const ironHealthRiderIds = new Set(
    (specialAbilitiesResult.data ?? [])
      .filter((ability) => ability.ability_code === "iron_health")
      .map((ability) => ability.rider_id),
  );
  const firstInClassRiderIds = new Set(
    (specialAbilitiesResult.data ?? [])
      .filter((ability) => ability.ability_code === "first_in_class")
      .map((ability) => ability.rider_id),
  );
  const dayById = new Map(days.map((day) => [day.id, day]));
  const dayNumberById = new Map(
    days.map((day) => [day.id, day.day_number]),
  );
  const sessionsByRiderId = groupByKey(
    sessionsResult.data ?? [],
    (session) => session.rider_id,
  );
  const statProgressByRiderId = groupByKey(
    statProgressResult.data ?? [],
    (progress) => progress.rider_id,
  );
  const countryById = new Map((countriesResult.data ?? []).map((country) => [country.id, country]));
  const ratingByRiderId = new Map((ratingsResult.data ?? []).map((rating) => [rating.rider_id, rating]));
  const plansByRiderId = firstByKey(plansResult.data ?? [], (plan) => plan.rider_id);
  const planVersionsByRiderId = groupByKey(
    plansResult.data ?? [],
    (plan) => plan.rider_id,
  );
  const staffContractById = new Map(
    staffContracts.map((contract) => [contract.id, contract]),
  );
  const trainerAssignmentCountByContractId = new Map<string, number>();
  for (const riderId of riderIds) {
    const trainerContractId = plansByRiderId.get(riderId)?.trainer_contract_id;
    if (!trainerContractId) continue;
    trainerAssignmentCountByContractId.set(
      trainerContractId,
      (trainerAssignmentCountByContractId.get(trainerContractId) ?? 0) + 1,
    );
  }
  const latestSessionByRiderId = indexLatestTrainingSessionsByRider(
    sessionsResult.data ?? [],
    dayNumberById,
  );
  const conditionByRiderId = latestConditions(
    conditionsResult.data ?? [],
    dayById,
  );
  const staffMemberById = new Map(
    (staffMembersResult.data ?? []).map((member) => [member.id, member]),
  );
  const trainerTalentsByMemberId = groupByKey(
    staffTalentsResult.data ?? [],
    (talent) => talent.staff_member_id,
  );
  const trainers = staffContracts.flatMap((contract) => {
    const member = staffMemberById.get(contract.staff_member_id);
    if (!member?.trainer_specialty || !isTrainerSpecialty(member.trainer_specialty)) {
      return [];
    }
    return [
      {
        contractId: contract.id,
        countryId: member.country_id,
        countryName: countryById.get(member.country_id)?.name ?? "Pays inconnu",
        countryCode: countryById.get(member.country_id)?.iso_alpha2 ?? "UN",
        firstName: member.first_name,
        lastName: member.last_name,
        level: member.level,
        specialty: member.trainer_specialty,
        specialtyLabel: TRAINER_SPECIALTY_LABELS[member.trainer_specialty],
        efficiencyBonus: member.level * 4,
        talents: (trainerTalentsByMemberId.get(member.id) ?? []).flatMap(
          (talent) => {
            if (!isStaffTalentForRole(talent.talent_code, "trainer")) return [];
            const specialty = getTrainerTalentSpecialty(talent.talent_code);
            if (!specialty) return [];

            return [
              {
                slot: talent.slot_number,
                code: talent.talent_code,
                label: STAFF_TALENT_DEFINITIONS[talent.talent_code].label,
                description: describeStaffTalent(talent.talent_code, member.level),
                specialty,
                specialtyLabel: TRAINER_SPECIALTY_LABELS[specialty],
                efficiencyBonus: member.level * 4,
              },
            ];
          },
        ),
        assignedRiderCount: trainerAssignmentCountByContractId.get(contract.id) ?? 0,
        riderCapacity: getTrainerRiderCapacity(member.level),
      } satisfies TeamTrainer,
    ];
  });
  // Old plan versions keep their historical coach reference. Only current,
  // selectable coaches may enter the editable plan sent back by the browser.
  const activeTrainerContractIds = new Set(trainers.map((trainer) => trainer.contractId));

  const latestSetting = settingsResult.data?.[0];
  const currentDay = days.find((day) => day.day_number === currentDayNumber);
  const trainingCenter = teamInfrastructuresResult.data?.[0];
  const trainingCenterSpecializationCode =
    isTrainingCenterSpecializationCode(
      trainingCenterSpecializationResult.data,
    )
      ? trainingCenterSpecializationResult.data
      : null;
  const trainingCenterSpecialization = trainingCenterSpecializationCode
    ? {
        code: trainingCenterSpecializationCode,
        infrastructureLevel: Number(trainingCenter?.level ?? 0),
      }
    : null;
  const federationInfrastructureLevel = new Map(
    (federationInfrastructuresResult.data ?? []).map((infrastructure) => [
      infrastructure.infrastructure_code,
      Number(infrastructure.level),
    ]),
  );
  const federationPerformanceSpecializationCode =
    isNationalPerformanceCenterSpecializationCode(
      federationPerformanceSpecializationResult.data,
    )
      ? federationPerformanceSpecializationResult.data
      : null;
  const squadStatusByRiderId = new Map(
    (contractsResult.data ?? []).map((contract) => [
      contract.rider_id,
      parseSquadStatus(contract.squad_status),
    ]),
  );

  return {
    teamId: teamSeason.team_id,
    teamName: teamSeason.display_name,
    seasonId: season.id,
    seasonName: season.name,
    currentDayNumber,
    seasonLength: gameSeasonDayCount(season.game_year),
    minimumForm: latestSetting?.minimum_form ?? 50,
    minimumFormEffectiveFromDayNumber:
      latestSetting?.effective_from_day_number ?? currentDayNumber,
    minimumFormIsPending:
      (latestSetting?.effective_from_day_number ?? currentDayNumber) > currentDayNumber,
    lowFormRestGain: getSkippedLowFormRecoveryGain({
      specialization: trainingCenterSpecialization,
    }),
    sessionCutoffPassed: currentDay ? isAfterParisTrainingTime(currentDay.calendar_date) : false,
    trainers,
    riders: (ridersResult.data ?? [])
      .flatMap((rider) => {
        const country = countryById.get(rider.country_id);
        const rating = ratingByRiderId.get(rider.id);
        if (!country || !rating) return [];
        const planRow = plansByRiderId.get(rider.id);
        const domain =
          planRow && isTrainingDomain(planRow.domain) ? planRow.domain : "stage_racer";
        const reportRow = latestSessionByRiderId.get(rider.id);
        const reportPersonalityBonus = reportRow
          ? getTrainingPersonalityBonus({
              recordedPercentage: reportRow.personality_bonus_percentage,
              currentPersonalityKey: rider.personality_key,
              completed: reportRow.status === "completed",
            })
          : null;
        const reportDayNumber = reportRow
          ? (dayNumberById.get(reportRow.season_day_id) ?? currentDayNumber)
          : currentDayNumber;
        const reportPlan = (planVersionsByRiderId.get(rider.id) ?? []).find(
          (candidate) =>
            candidate.rider_id === rider.id &&
            candidate.effective_from_day_number <= reportDayNumber,
        );
        const reportTrainerContract = reportPlan?.trainer_contract_id
          ? staffContractById.get(reportPlan.trainer_contract_id)
          : null;
        const reportTrainer = reportTrainerContract
          ? staffMemberById.get(reportTrainerContract.staff_member_id)
          : null;
        const reportTrainerTalentSpecialties = reportTrainer
          ? (trainerTalentsByMemberId.get(reportTrainer.id) ?? []).flatMap(
              (talent) => {
                if (!isStaffTalentForRole(talent.talent_code, "trainer")) {
                  return [];
                }
                const specialty = getTrainerTalentSpecialty(talent.talent_code);
                return specialty ? [specialty] : [];
              },
            )
          : [];
        const reportDomain =
          reportRow && isTrainingDomain(reportRow.domain)
            ? reportRow.domain
            : "stage_racer";
        const reportSpecialty =
          reportRow?.trainer_specialty && isTrainerSpecialty(reportRow.trainer_specialty)
            ? reportRow.trainer_specialty
            : null;
        const condition = conditionByRiderId.get(rider.id);
        const naturalDeclineMultiplier = Number(
          rider.decline_resistance_multiplier,
        );
        const hasIronHealth = ironHealthRiderIds.has(rider.id);
        const riderRatings = {
          mountain: rating.mountain,
          hills: rating.hills,
          flat: rating.flat,
          time_trial: rating.time_trial,
          cobbles: rating.cobbles,
          sprint: rating.sprint,
          acceleration: rating.acceleration,
          downhill: rating.downhill,
          endurance: rating.endurance,
          resistance: rating.resistance,
          recovery: rating.recovery,
          breakaway: rating.breakaway,
          prologue: rating.prologue,
        };

        return [
          {
            id: rider.id,
            firstName: rider.first_name,
            lastName: rider.last_name,
            countryName: country.name,
            countryCode: country.iso_alpha2,
            avatarProfileKey: rider.avatar_profile_key,
            avatarSeed: rider.avatar_seed,
            age: rating.age,
            potentialSteps: rider.potential_steps,
            form: condition?.form ?? 75,
            morale: Number(condition?.morale ?? 60),
            squadStatus: squadStatusByRiderId.get(rider.id) ?? null,
            declineProfile: {
              seasonPointsBeforeTraining: getSeasonDeclinePoints(rating.age, {
                declineMultiplier: naturalDeclineMultiplier,
                hasIronHealth,
              }),
              naturalMultiplier: naturalDeclineMultiplier,
              longevityTier: getLongevityTier(naturalDeclineMultiplier),
              hasIronHealth,
            },
            ratings: riderRatings,
            plan: {
              intensity: planRow?.intensity ?? 0,
              domain,
              trainerContractId: planRow?.trainer_contract_id && activeTrainerContractIds.has(planRow.trainer_contract_id)
                ? planRow.trainer_contract_id
                : null,
              effectiveFromDayNumber:
                planRow?.effective_from_day_number ?? currentDayNumber,
              isPending:
                (planRow?.effective_from_day_number ?? currentDayNumber) >
                currentDayNumber,
            },
            latestReport: reportRow
              ? {
                  dayNumber: reportDayNumber,
                  status: reportRow.status,
                  intensity: reportRow.intensity,
                  domain: reportDomain,
                  minimumForm: reportRow.minimum_form,
                  trainerLevel: reportRow.trainer_level,
                  trainerSpecialty: reportSpecialty,
                  trainerCountryMatch: reportRow.trainer_country_match,
                  physiotherapistLevel: reportRow.physiotherapist_level,
                  formBefore: reportRow.form_before,
                  formDelta: reportRow.form_delta,
                  formAfter: reportRow.form_after,
                  progressMilli: reportRow.progress_milli ?? {},
                  declineMilli: reportRow.decline_milli ?? {},
                  ratingChanges: reportRow.rating_changes ?? {},
                  personalityBonus: reportPersonalityBonus,
                  bonusBreakdownByStat: Object.fromEntries(
                    TRAINING_STAT_CODES.map((statCode) => [
                      statCode,
                      buildTrainingBonusBreakdown({
                        ratingKey: toRiderRatingKey(statCode),
                        trainerLevel: reportRow.trainer_level,
                        trainerSpecialty: reportSpecialty,
                        trainerCountryMatch: reportRow.trainer_country_match,
                        trainerTalentSpecialties:
                          reportTrainerTalentSpecialties,
                        trainerTalentNationalityMultiplier:
                          reportRow.trainer_country_match ? 1.1 : 1,
                        trainingCenterLevel: Number(trainingCenter?.level ?? 0),
                        trainingCenterEfficiencyBonusPercentage: Number(
                          trainingCenter?.efficiency_bonus_percentage ?? 0,
                        ),
                        trainingCenterSpecializationCode,
                        currentRating: riderRatings[statCode],
                        federationPerformanceLevel:
                          federationInfrastructureLevel.get(
                            "national_performance_center",
                          ) ?? 0,
                        federationPerformanceSpecializationCode,
                        federationStaffInstituteLevel:
                          federationInfrastructureLevel.get(
                            "federal_staff_institute",
                          ) ?? 0,
                        trainerMatchesFederation:
                          reportTrainer?.country_id ===
                          teamSeason.registration_country_id,
                        dailyRewardMultiplier: getTrainingRewardMultiplierForDay(
                          trainingRewardEffectsResult.data ?? [],
                          reportDayNumber,
                        ),
                        hasFirstInClass: firstInClassRiderIds.has(rider.id),
                        personalityBonusPercentage: reportPersonalityBonus?.source === "session"
                          ? reportPersonalityBonus.percentage
                          : 0,
                      }),
                    ]),
                  ),
                  processedAt: reportRow.processed_at,
                }
              : null,
            seasonReport: buildRiderTrainingSeasonReport({
              age: rating.age,
              potentialSteps: rider.potential_steps,
              currentDayNumber,
              currentRatings: riderRatings,
              sessions: sessionsByRiderId.get(rider.id) ?? [],
              statProgressRows: statProgressByRiderId.get(rider.id) ?? [],
              dayNumberById,
            }),
          } satisfies TeamTrainingRider,
        ];
      })
      .sort((left, right) =>
        `${left.lastName} ${left.firstName}`.localeCompare(
          `${right.lastName} ${right.firstName}`,
          "fr",
        ),
      ),
  };
}

export async function loadTeamTrainingContext(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  authUserId: string,
) {
  const { data: director, error: directorError } = await admin
    .from("sporting_directors")
    .select("id")
    .eq("auth_user_id", authUserId)
    .eq("status", "active")
    .maybeSingle<DirectorRow>();
  assertQuery(directorError, "le Directeur Sportif");
  if (!director) return null;

  const [assignmentResult, seasonResult] = await Promise.all([
    admin
      .from("team_manager_assignments")
      .select("team_id")
      .eq("sporting_director_id", director.id)
      .eq("role", "general_manager")
      .eq("status", "active")
      .maybeSingle<AssignmentRow>(),
    admin
      .from("seasons")
      .select("id, name, game_year, current_day_number")
      .eq("status", "active")
      .maybeSingle<SeasonRow>(),
  ]);
  assertQuery(assignmentResult.error, "l’affectation à l’équipe");
  assertQuery(seasonResult.error, "la saison active");
  if (!assignmentResult.data || !seasonResult.data) return null;

  const { data: teamSeason, error: teamSeasonError } = await admin
    .from("team_seasons")
    .select("team_id, display_name, registration_country_id")
    .eq("team_id", assignmentResult.data.team_id)
    .eq("season_id", seasonResult.data.id)
    .maybeSingle<TeamSeasonRow>();
  assertQuery(teamSeasonError, "l’équipe de la saison");
  if (!teamSeason) return null;

  return { season: seasonResult.data, teamSeason };
}

function toRiderRatingKey(statCode: (typeof TRAINING_STAT_CODES)[number]) {
  return statCode === "time_trial" ? ("timeTrial" as const) : statCode;
}

function groupByKey<T>(
  rows: readonly T[],
  key: (row: T) => string,
): Map<string, T[]> {
  const result = new Map<string, T[]>();
  for (const row of rows) {
    const value = key(row);
    const group = result.get(value);
    if (group) group.push(row);
    else result.set(value, [row]);
  }
  return result;
}

function firstByKey<T>(rows: T[], key: (row: T) => string): Map<string, T> {
  const result = new Map<string, T>();
  for (const row of rows) {
    const value = key(row);
    if (!result.has(value)) result.set(value, row);
  }
  return result;
}

function latestConditions(
  rows: ConditionRow[],
  dayById: Map<string, DayRow>,
) {
  const result = new Map<string, ConditionRow>();
  for (const row of rows) {
    const day = dayById.get(row.season_day_id);
    if (!day) continue;
    const current = result.get(row.rider_id);
    const currentDay = current ? dayById.get(current.season_day_id)?.day_number ?? 0 : 0;
    if (
      !current ||
      day.day_number > currentDay ||
      (day.day_number === currentDay && row.updated_at > current.updated_at)
    ) {
      result.set(row.rider_id, row);
    }
  }
  return result;
}

function isAfterParisTrainingTime(calendarDate: string): boolean {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Paris",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "00";
  const today = `${read("year")}-${read("month")}-${read("day")}`;
  const hour = Number(read("hour"));
  const minute = Number(read("minute"));
  return today > calendarDate || (today === calendarDate && hour * 60 + minute >= 8 * 60);
}

function assertQuery(error: { message: string } | null, label: string): asserts error is null {
  if (error) throw new Error(`Impossible de charger ${label} : ${error.message}`);
}
