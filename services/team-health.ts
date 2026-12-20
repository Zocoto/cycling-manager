import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { RiderJerseyAppearance } from "@/lib/rider-jersey";

import { parseRiderPersonalityKey, type RiderPersonalityKey } from "@/lib/game/rider-personalities";

import {
  FORM_CAMP_TYPES,
  NUTRITION_INTERVENTIONS,
  RIDER_INJURY_DIAGNOSES,
  type FormCampType,
  type MedicalProtocolCode,
  type NutritionInterventionCode,
  type RiderInjuryDiagnosisCode,
} from "@/lib/game/health-center";
import {
  STAFF_TALENT_DEFINITIONS,
  describeStaffTalent,
  isStaffTalentForRole,
  type StaffTalentCode,
} from "@/lib/game/staff-talents";
import type { RiderRatings } from "@/lib/game/rider-profile";
import type { RiderMoraleEvent } from "@/lib/game/rider-morale";
import { RIDER_WEIGHT_TALENT_CODES } from "@/lib/game/rider-physiology";
import { getWeightProgramCooldownDays, normalizeWeightProgramFormPreservationPercentage } from "@/lib/game/weight-program";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { collectPaginatedRows } from "@/lib/supabase/pagination";
import { loadRiderConditionHistory } from "@/services/rider-condition-history";

type DirectorRow = { id: string };
type AssignmentRow = { team_id: string };
type SeasonRow = {
  id: string;
  name: string;
  game_year: number;
  starts_on: string;
  current_day_number: number | null;
};
type TeamSeasonRow = {
  id: string;
  team_id: string;
  display_name: string;
  cash_balance: number | string;
  currency: string;
};
type ContractRow = { rider_id: string };
type RiderRow = {
  id: string;
  personality_key?: string | null;
  country_id: string;
  first_name: string;
  last_name: string;
  avatar_profile_key: string;
  avatar_seed: number | string;
  height_cm: number | string | null;
  weight_kg: number | string | null;
  baseline_weight_kg: number | string | null;
  physiology_version: number | null;
  rider_special_abilities?: Array<{ ability_code: string }>;
};
type CountryRow = { id: string; name: string; iso_alpha2: string };
type RatingRow = {
  rider_id: string;
  age: number;
  season_race_days: number;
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
type SeasonDayRow = { id: string; day_number: number; calendar_date: string };
type NutritionRegularityRow = { rider_id: string; recent_use_count: number };
type ConditionRow = {
  rider_id: string;
  season_day_id: string;
  form: number;
  fatigue: number;
  morale: number | string;
};
type MoraleEventRow = {
  id: string;
  rider_id: string;
  source_type: string;
  description: string;
  applied_delta: number | string;
  morale_before: number | string;
  morale_after: number | string;
  occurred_at: string;
};
type InjuryRow = {
  id: string;
  rider_id: string;
  diagnosis_code: string;
  recovery_hours: number;
  started_at: string;
  base_expected_recovery_at: string;
  expected_recovery_at: string;
  doctor_recovery_hours_reduced: number;
  federal_recovery_hours_reduced: number;
  physiotherapist_recovery_hours_reduced: number;
  form_loss_per_day: number;
  protocol_code: string | null;
  status: string;
};
type TreatmentRow = {
  rider_injury_id: string;
  protocol_code: string;
  price_paid: number | string;
  recovery_hours_reduced: number;
  applied_at: string;
};
type CampRow = {
  id: string;
  rider_id: string;
  camp_type: FormCampType;
  start_day_number: number;
  end_day_number: number;
  form_gain_per_day: number;
  price_per_day: number | string;
  total_price: number | string;
  status: "planned" | "active" | "completed" | "cancelled";
  interruption_requested_at: string | null;
  interruption_effective_day_number: number | null;
};
type ProtocolRow = {
  code: MedicalProtocolCode;
  name: string;
  description: string;
  price: number | string;
  duration_reduction_pct: number;
  form_loss_per_day: number;
};
type MedicalStaffContractRow = {
  id: string;
  staff_member_id: string;
};
type MedicalStaffMemberRow = {
  id: string;
  first_name: string;
  last_name: string;
  role: "doctor" | "physiotherapist" | "nutritionist";
  level: number;
};
type MedicalStaffTalentRow = {
  staff_member_id: string;
  slot_number: number;
  talent_code: string;
};
type StaffRiderAssignmentRow = {
  staff_contract_id: string;
  rider_id: string;
};
type NutritionInterventionRow = {
  id: string;
  rider_id: string;
  nutritionist_contract_id: string;
  intervention_code: NutritionInterventionCode;
  nutritionist_level: number;
  actual_form_gain: number;
  price_paid: number | string;
  form_before: number;
  form_after: number;
  applied_at: string;
  weight_delta_kg: number | string;
};
type WeightEventRow = {
  rider_id: string;
  season_id: string | null;
  game_day_index: number;
  source: "supplement" | "weight_cut" | "weight_gain";
  weight_before_kg: number | string;
  weight_delta_kg: number | string;
  weight_after_kg: number | string;
  form_cost: number | string;
  applied_at: string;
  season_days: { calendar_date: string } | null;
};
type NutritionistEffectiveQuote = {
  contractId: string;
  dailyCapacity: number;
  additionalFormBonus: number;
  prices: Record<NutritionInterventionCode, number>;
};
type ProtocolEffectiveQuote = {
  code: MedicalProtocolCode;
  price: number;
  durationReductionPct: number;
  formLossPerDay: number;
};

export type RiderMedicalInjury = {
  id: string;
  diagnosisCode: string;
  label: string;
  recoveryHours: number;
  startedAt: string;
  baseExpectedRecoveryAt: string;
  expectedRecoveryAt: string;
  doctorRecoveryHoursReduced: number;
  federalRecoveryHoursReduced: number;
  physiotherapistRecoveryHoursReduced: number;
  formLossPerDay: number;
  protocolCode: string | null;
  treatment: {
    protocolCode: string;
    pricePaid: number;
    recoveryHoursReduced: number;
    appliedAt: string;
  } | null;
};

export type RiderFormCamp = {
  id: string;
  type: FormCampType;
  label: string;
  startDay: number;
  endDay: number;
  formGainPerDay: number;
  pricePerDay: number;
  totalPrice: number;
  status: CampRow["status"];
  interruptionRequestedAt: string | null;
  interruptionEffectiveDayNumber: number | null;
};

export type TeamHealthRider = {
  id: string;
  championshipJersey?: RiderJerseyAppearance;
  personalityKey?: RiderPersonalityKey | null;
  firstName: string;
  lastName: string;
  countryName: string;
  countryCode: string;
  avatarProfileKey: string;
  avatarSeed: number | string;
  age: number;
  heightCm: number | null;
  weightKg: number | null;
  baselineWeightKg: number | null;
  seasonWeightDeltaKg: number;
  seasonTeaWeightLossKg: number;
  recentNutritionInterventionCount: number;
  physiologyVersion: number;
  nextWeightCutGameDayIndex: number | null;
  weightProgramCooldownDays: number;
  ratings: RiderRatings;
  averageRating: number;
  form: number;
  fatigue: number;
  morale: number;
  seasonRaceDays?: number;
  hasEtapovore?: boolean;
  abilityCodes?: string[];
  moraleEvents: RiderMoraleEvent[];
  injury: RiderMedicalInjury | null;
  formCamp: RiderFormCamp | null;
};

export type TeamMedicalProtocol = {
  code: MedicalProtocolCode;
  name: string;
  description: string;
  price: number;
  durationReductionPct: number;
  formLossPerDay: number;
};

export type TeamMedicalStaffMember = {
  contractId: string;
  firstName: string;
  lastName: string;
  role: "doctor" | "physiotherapist" | "nutritionist";
  level: number;
  assignedRiderIds: string[];
  dailyNutritionCapacity: number | null;
  nutritionAdditionalFormBonus: number;
  nutritionInterventionPrices: Record<
    NutritionInterventionCode,
    number
  > | null;
  talents: Array<{
    slot: number;
    code: StaffTalentCode;
    label: string;
    description: string;
  }>;
};

export type TeamNutritionIntervention = {
  id: string;
  riderId: string;
  nutritionistContractId: string;
  code: NutritionInterventionCode;
  label: string;
  nutritionistLevel: number;
  formGain: number;
  pricePaid: number;
  formBefore: number;
  formAfter: number;
  appliedAt: string;
  weightDeltaKg: number;
};

export type TeamHealthOverview = {
  teamId: string;
  teamSeasonId: string;
  teamName: string;
  seasonName: string;
  gameYear: number;
  currentDayNumber: number;
  balance: number;
  currency: string;
  riders: TeamHealthRider[];
  protocols: TeamMedicalProtocol[];
  medicalStaff: TeamMedicalStaffMember[];
  weightProgramFormPreservationPercentage: number;
  nutritionInterventionsToday: TeamNutritionIntervention[];
};

type RosterHealthRow = Pick<TeamHealthRider,
  "id" | "form" | "fatigue" | "morale" | "heightCm" | "weightKg" | "baselineWeightKg"
> & {
  personalityKey: string | null;
  seasonRaceDays: number | null;
  abilityCodes: string[];
  moraleEvents: Pick<RiderMoraleEvent, "label" | "delta" | "occurredAt">[];
  injury: { code: string; expectedRecoveryAt: string } | null;
  formCamp: Pick<RiderFormCamp, "type" | "startDay" | "endDay"> | null;
};

/** Snapshot for the roster and its export. Access is derived from auth.uid() in SQL. */
export async function getCurrentTeamRosterHealth(supabase: SupabaseClient) {
  const { data: snapshot, error } = await supabase.rpc("get_current_team_roster_health");
  assertQuery(error, "la santé de l’effectif");
  const data = snapshot as {
    teamName: string;
    gameYear: number;
    currentDayNumber: number;
    riders: RosterHealthRow[];
  } | null;
  if (!data) return null;
  return {
    ...data,
    riders: data.riders.map((row) => ({
      ...row,
      personalityKey: parseRiderPersonalityKey(row.personalityKey),
      seasonRaceDays: row.seasonRaceDays ?? undefined,
      hasEtapovore: row.abilityCodes.includes("etapovore"),
      injury: row.injury ? {
        label: getInjuryLabel(row.injury.code),
        expectedRecoveryAt: row.injury.expectedRecoveryAt,
      } : null,
      formCamp: row.formCamp ? {
        ...row.formCamp,
        label: FORM_CAMP_TYPES[row.formCamp.type].label,
      } : null,
    })),
  };
}

export type RosterHealthRider = NonNullable<Awaited<ReturnType<typeof getCurrentTeamRosterHealth>>>["riders"][number];

export async function getCurrentTeamHealthOverview(
  authUserId: string,
  {
    includeConsumableWeight = false,
    includeAllAbilities = false,
    includeWeightTalents = false,
  }: { includeConsumableWeight?: boolean; includeAllAbilities?: boolean; includeWeightTalents?: boolean } = {},
): Promise<TeamHealthOverview | null> {
  const admin = createSupabaseAdminClient();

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
      .select("id, name, game_year, starts_on, current_day_number")
      .eq("status", "active")
      .maybeSingle<SeasonRow>(),
  ]);
  assertQuery(assignmentResult.error, "l’affectation à l’équipe");
  assertQuery(seasonResult.error, "la saison active");
  const assignment = assignmentResult.data;
  const season = seasonResult.data;
  if (!assignment || !season) return null;

  const [teamSeasonResult, contractsResult, protocolsResult] =
    await Promise.all([
      admin
        .from("team_seasons")
        .select("id, team_id, display_name, cash_balance, currency")
        .eq("team_id", assignment.team_id)
        .eq("season_id", season.id)
        .maybeSingle<TeamSeasonRow>(),
      admin
        .from("rider_contracts")
        .select("rider_id")
        .eq("team_id", assignment.team_id)
        .eq("status", "active")
        .returns<ContractRow[]>(),
      admin
        .from("medical_protocol_catalog")
        .select(
          "code, name, description, price, duration_reduction_pct, form_loss_per_day",
        )
        .eq("is_active", true)
        .order("price")
        .returns<ProtocolRow[]>(),
    ]);
  assertQuery(teamSeasonResult.error, "la saison de l’équipe");
  assertQuery(contractsResult.error, "l’effectif");
  assertQuery(protocolsResult.error, "les protocoles médicaux");
  const teamSeason = teamSeasonResult.data;
  if (!teamSeason) return null;
  const [baseMedicalStaff, effectiveQuotesResult] = await Promise.all([
    loadMedicalStaff(teamSeason.team_id),
    admin.rpc("get_team_medical_staff_effective_quotes", {
      p_team_id: teamSeason.team_id,
      p_team_season_id: teamSeason.id,
    }),
  ]);
  assertQuery(
    effectiveQuotesResult.error,
    "les effets du staff médical",
  );
  const effectiveQuotes = normalizeMedicalEffectiveQuotes(
    effectiveQuotesResult.data,
  );
  const nutritionistQuoteByContractId = new Map(
    effectiveQuotes.nutritionists.map((quote) => [quote.contractId, quote]),
  );
  const protocolQuoteByCode = new Map(
    effectiveQuotes.protocols.map((quote) => [quote.code, quote]),
  );
  const medicalStaff = baseMedicalStaff.map((member) => {
    const quote = nutritionistQuoteByContractId.get(member.contractId);
    return quote
      ? {
          ...member,
          dailyNutritionCapacity: quote.dailyCapacity,
          nutritionAdditionalFormBonus: quote.additionalFormBonus,
          nutritionInterventionPrices: quote.prices,
        }
      : member;
  });
  const protocols = mapProtocols(
    protocolsResult.data ?? [],
    protocolQuoteByCode,
  );

  const riderIds = (contractsResult.data ?? []).map((row) => row.rider_id);
  if (riderIds.length === 0) {
    return {
      teamId: teamSeason.team_id,
      teamSeasonId: teamSeason.id,
      teamName: teamSeason.display_name,
      seasonName: season.name,
      gameYear: season.game_year,
      currentDayNumber: season.current_day_number ?? 1,
      balance: toNumber(teamSeason.cash_balance),
      currency: teamSeason.currency,
      riders: [],
      protocols,
      medicalStaff,
      weightProgramFormPreservationPercentage: effectiveQuotes.weightProgramFormPreservationPercentage,
      nutritionInterventionsToday: [],
    };
  }

  const ridersQuery = admin
    .from("riders")
    .select(
      "id, country_id, first_name, last_name, avatar_profile_key, avatar_seed, height_cm, weight_kg, baseline_weight_kg, physiology_version, personality_key, rider_special_abilities(ability_code)",
    )
    .in("id", riderIds);
  if (!includeAllAbilities) {
    if (includeWeightTalents) {
      ridersQuery.in("rider_special_abilities.ability_code", ["etapovore", ...RIDER_WEIGHT_TALENT_CODES]);
    } else {
      ridersQuery.eq("rider_special_abilities.ability_code", "etapovore");
    }
  }

  const [ridersResult, ratingsResult, daysResult, injuriesResult, campsResult] =
    await Promise.all([
      ridersQuery.returns<RiderRow[]>(),
      admin
        .from("rider_season_ratings")
        .select([
          "rider_id",
          "age",
          "mountain",
          "hills",
          "flat",
          "time_trial",
          "cobbles",
          "sprint",
          "acceleration",
          "downhill",
          "endurance",
          "resistance",
          "recovery",
          "breakaway",
          "prologue",
          "season_race_days",
        ].join(","))
        .eq("season_id", season.id)
        .in("rider_id", riderIds)
        .returns<RatingRow[]>(),
      admin
        .from("season_days")
        .select("id, day_number, calendar_date")
        .eq("season_id", season.id)
        .lte("day_number", season.current_day_number ?? 1)
        .order("day_number", { ascending: false })
        .returns<SeasonDayRow[]>(),
      admin
        .from("rider_injuries")
        .select(
          "id, rider_id, diagnosis_code, recovery_hours, started_at, base_expected_recovery_at, expected_recovery_at, doctor_recovery_hours_reduced, federal_recovery_hours_reduced, physiotherapist_recovery_hours_reduced, form_loss_per_day, protocol_code, status",
        )
        .in("rider_id", riderIds)
        .eq("status", "active")
        .gt("expected_recovery_at", new Date().toISOString())
        .order("expected_recovery_at")
        .returns<InjuryRow[]>(),
      admin
        .from("rider_form_camps")
        .select(
          "id, rider_id, camp_type, start_day_number, end_day_number, form_gain_per_day, price_per_day, total_price, status, interruption_requested_at, interruption_effective_day_number",
        )
        .eq("season_id", season.id)
        .in("rider_id", riderIds)
        .in("status", ["planned", "active"])
        .in("camp_type", ["classic", "premium"])
        .gte("end_day_number", season.current_day_number ?? 1)
        .order("start_day_number")
        .returns<CampRow[]>(),
    ]);
  assertQuery(ridersResult.error, "les coureurs");
  assertQuery(ratingsResult.error, "l’âge des coureurs");
  assertQuery(daysResult.error, "les journées de saison");
  assertQuery(injuriesResult.error, "les blessures");
  assertQuery(campsResult.error, "les stages de forme");

  const riders = ridersResult.data ?? [];
  const countryIds = [...new Set(riders.map((rider) => rider.country_id))];
  const injuryIds = (injuriesResult.data ?? []).map((injury) => injury.id);
  const dayIds = (daysResult.data ?? []).map((day) => day.id);
  const currentDayId = (daysResult.data ?? [])[0]?.id;
  const [
    countriesResult,
    conditionsResult,
    treatmentsResult,
    nutritionInterventionsResult,
    weightEventsResult,
    teaDosesResult,
    moraleEventsResult,
    nutritionRegularityResult,
  ] = await Promise.all([
    admin
      .from("countries")
      .select("id, name, iso_alpha2")
      .in("id", countryIds)
      .returns<CountryRow[]>(),
    loadRiderConditionHistory<ConditionRow>(admin, riderIds, dayIds),
    injuryIds.length
      ? admin
          .from("rider_injury_treatments")
          .select(
            "rider_injury_id, protocol_code, price_paid, recovery_hours_reduced, applied_at",
          )
          .in("rider_injury_id", injuryIds)
          .returns<TreatmentRow[]>()
      : Promise.resolve({ data: [] as TreatmentRow[], error: null }),
    currentDayId
      ? admin
          .from("rider_nutrition_interventions")
          .select(
            "id, rider_id, nutritionist_contract_id, intervention_code, nutritionist_level, actual_form_gain, price_paid, form_before, form_after, applied_at, weight_delta_kg",
          )
          .eq("team_season_id", teamSeason.id)
          .eq("season_day_id", currentDayId)
          .order("applied_at")
          .returns<NutritionInterventionRow[]>()
      : Promise.resolve({
          data: [] as NutritionInterventionRow[],
          error: null,
        }),
    collectPaginatedRows<WeightEventRow, { message: string }>({
      fetchPage: async (from, to) => admin
        .from("rider_weight_events")
        .select(
          "rider_id, season_id, game_day_index, source, weight_before_kg, weight_delta_kg, weight_after_kg, form_cost, applied_at, season_days(calendar_date)",
        )
        .in("rider_id", riderIds)
        .order("applied_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to)
        .returns<WeightEventRow[]>(),
    }),
    includeConsumableWeight
      ? collectPaginatedRows<{ rider_id: string }, { message: string }>({
          fetchPage: async (from, to) => admin
            .from("halloween_rider_effects")
            .select("rider_id")
            .in("rider_id", riderIds)
            .eq("item_id", "spectres-tea")
            .gte("used_at", `${season.starts_on} 00:00:00 Europe/Paris`)
            .order("id")
            .range(from, to)
            .returns<{ rider_id: string }[]>(),
        })
      : Promise.resolve({ data: [], error: null }),
    admin
      .from("rider_morale_events")
      .select(
        "id, rider_id, source_type, description, applied_delta, morale_before, morale_after, occurred_at",
      )
      .in("rider_id", riderIds)
      .order("occurred_at", { ascending: false })
      .limit(500)
      .returns<MoraleEventRow[]>(),
    currentDayId
      ? admin
          .rpc("get_recent_supplement_use_counts", {
            p_rider_ids: riderIds,
            p_season_day_id: currentDayId,
          })
      : Promise.resolve({ data: [] as NutritionRegularityRow[], error: null }),
  ]);
  assertQuery(countriesResult.error, "les pays des coureurs");
  assertQuery(conditionsResult.error, "la forme des coureurs");
  assertQuery(treatmentsResult.error, "les soins appliqués");
  assertQuery(
    nutritionInterventionsResult.error,
    "les interventions nutritionnelles",
  );
  assertQuery(weightEventsResult.error, "l’historique de poids");
  assertQuery(teaDosesResult.error, "l’historique de poids");
  assertQuery(moraleEventsResult.error, "l’historique de moral");
  assertQuery(nutritionRegularityResult.error, "la fréquence des compléments");

  const recentNutritionUsesByRiderId = new Map(
    ((nutritionRegularityResult.data ?? []) as NutritionRegularityRow[]).map((row) => [row.rider_id, row.recent_use_count]),
  );

  const countryById = new Map(
    (countriesResult.data ?? []).map((country) => [country.id, country]),
  );
  const ratingByRiderId = new Map(
    (ratingsResult.data ?? []).map((rating) => [rating.rider_id, rating]),
  );
  const dayRank = new Map(
    (daysResult.data ?? []).map((day) => [day.id, day.day_number]),
  );
  const conditionByRiderId = new Map<string, ConditionRow>();
  for (const condition of conditionsResult.data ?? []) {
    const current = conditionByRiderId.get(condition.rider_id);
    if (
      !current ||
      (dayRank.get(condition.season_day_id) ?? 0) >
        (dayRank.get(current.season_day_id) ?? 0)
    ) {
      conditionByRiderId.set(condition.rider_id, condition);
    }
  }
  const treatmentByInjuryId = new Map(
    (treatmentsResult.data ?? []).map((treatment) => [
      treatment.rider_injury_id,
      treatment,
    ]),
  );
  const injuryByRiderId = new Map(
    (injuriesResult.data ?? []).map((injury) => [injury.rider_id, injury]),
  );
  const campByRiderId = new Map(
    (campsResult.data ?? []).map((camp) => [camp.rider_id, camp]),
  );
  const latestWeightCutByRiderId = new Map<string, WeightEventRow>();
  const latestWeightProgramDateByRiderId = new Map<string, string>();
  const calendarDateFormatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit",
  });
  const currentCalendarDate = (daysResult.data ?? [])[0]?.calendar_date ??
    calendarDateFormatter.format(new Date());
  // Halloween records every applied dose separately instead of writing a
  // weight event. Each successful dose removes one kilogram.
  const seasonTeaWeightLossByRiderId = new Map<string, number>();
  for (const dose of teaDosesResult.data) {
    seasonTeaWeightLossByRiderId.set(dose.rider_id, (seasonTeaWeightLossByRiderId.get(dose.rider_id) ?? 0) + 1);
  }
  const seasonWeightDeltaByRiderId = new Map<string, number>();
  for (const event of weightEventsResult.data ?? []) {
    if (event.season_id === season.id) {
      seasonWeightDeltaByRiderId.set(
        event.rider_id,
        (seasonWeightDeltaByRiderId.get(event.rider_id) ?? 0) +
          // A supplement can be capped at 120 kg: count the actual change,
          // rather than its nominal dose, in the season's net balance.
          (toNumber(event.weight_after_kg) - toNumber(event.weight_before_kg)),
      );
    }
    if (event.source === "weight_cut" || event.source === "weight_gain") {
      const date = event.season_days?.calendar_date ?? calendarDateFormatter.format(new Date(event.applied_at));
      if (date > (latestWeightProgramDateByRiderId.get(event.rider_id) ?? "")) {
        latestWeightCutByRiderId.set(event.rider_id, event);
        latestWeightProgramDateByRiderId.set(event.rider_id, date);
      }
    }
  }
  const moraleEventsByRiderId = new Map<string, RiderMoraleEvent[]>();
  for (const event of moraleEventsResult.data ?? []) {
    const history = moraleEventsByRiderId.get(event.rider_id) ?? [];
    if (history.length >= 12) continue;
    history.push({
      id: event.id,
      label: event.description,
      delta: toNumber(event.applied_delta),
      moraleBefore: toNumber(event.morale_before),
      moraleAfter: toNumber(event.morale_after),
      occurredAt: event.occurred_at,
      sourceType: event.source_type,
    });
    moraleEventsByRiderId.set(event.rider_id, history);
  }

  return {
    teamId: teamSeason.team_id,
    teamSeasonId: teamSeason.id,
    teamName: teamSeason.display_name,
    seasonName: season.name,
    gameYear: season.game_year,
    currentDayNumber: season.current_day_number ?? 1,
    balance: toNumber(teamSeason.cash_balance),
    currency: teamSeason.currency,
    protocols,
    medicalStaff,
    weightProgramFormPreservationPercentage: effectiveQuotes.weightProgramFormPreservationPercentage,
    nutritionInterventionsToday: (nutritionInterventionsResult.data ?? []).map(
      (intervention) => ({
        id: intervention.id,
        riderId: intervention.rider_id,
        nutritionistContractId: intervention.nutritionist_contract_id,
        code: intervention.intervention_code,
        label: NUTRITION_INTERVENTIONS[intervention.intervention_code].label,
        nutritionistLevel: intervention.nutritionist_level,
        formGain: intervention.actual_form_gain,
        pricePaid: toNumber(intervention.price_paid),
        formBefore: intervention.form_before,
        formAfter: intervention.form_after,
        appliedAt: intervention.applied_at,
        weightDeltaKg: toNumber(intervention.weight_delta_kg),
      }),
    ),
    riders: riders
      .map((rider) => {
        const country = countryById.get(rider.country_id);
        const condition = conditionByRiderId.get(rider.id);
        const injury = injuryByRiderId.get(rider.id);
        const treatment = injury
          ? treatmentByInjuryId.get(injury.id)
          : undefined;
        const camp = campByRiderId.get(rider.id);
        const rating = ratingByRiderId.get(rider.id);
        const ratings = toRiderRatings(rating);
        const abilityCodes = (rider.rider_special_abilities ?? []).map((ability) => ability.ability_code);
        const seasonTeaWeightLossKg = seasonTeaWeightLossByRiderId.get(rider.id) ?? 0;

        return {
          id: rider.id,
          firstName: rider.first_name,
          personalityKey: parseRiderPersonalityKey(rider.personality_key),
          lastName: rider.last_name,
          countryName: country?.name ?? "Pays inconnu",
          countryCode: country?.iso_alpha2 ?? "xx",
          avatarProfileKey: rider.avatar_profile_key,
          avatarSeed: rider.avatar_seed,
          age: rating?.age ?? 25,
          heightCm:
            rider.height_cm === null ? null : toNumber(rider.height_cm),
          weightKg:
            rider.weight_kg === null ? null : toNumber(rider.weight_kg),
          baselineWeightKg:
            rider.baseline_weight_kg === null
              ? null
              : toNumber(rider.baseline_weight_kg),
          seasonWeightDeltaKg:
            Math.round(
              ((seasonWeightDeltaByRiderId.get(rider.id) ?? 0) - seasonTeaWeightLossKg) * 10,
            ) / 10,
          seasonTeaWeightLossKg,
          physiologyVersion: Number(rider.physiology_version ?? 0),
          recentNutritionInterventionCount: recentNutritionUsesByRiderId.get(rider.id) ?? 0,
          nextWeightCutGameDayIndex: latestWeightCutByRiderId.has(rider.id)
            ? (latestWeightCutByRiderId.get(rider.id)?.game_day_index ?? 0) + 5
            : null,
          weightProgramCooldownDays: getWeightProgramCooldownDays(
            latestWeightProgramDateByRiderId.get(rider.id) ?? null, currentCalendarDate,
          ),
          ratings,
          averageRating: Math.round(
            Object.values(ratings).reduce((total, value) => total + value, 0) /
              13,
          ),
          form: condition?.form ?? 75,
          fatigue: condition?.fatigue ?? 0,
          morale: toNumber(condition?.morale ?? 60),
          seasonRaceDays: rating?.season_race_days,
          hasEtapovore: abilityCodes.includes("etapovore"),
          ...(includeAllAbilities || includeWeightTalents ? { abilityCodes } : {}),
          moraleEvents: moraleEventsByRiderId.get(rider.id) ?? [],
          injury: injury
            ? {
                id: injury.id,
                diagnosisCode: injury.diagnosis_code,
                label: getInjuryLabel(injury.diagnosis_code),
                recoveryHours: injury.recovery_hours,
                startedAt: injury.started_at,
                baseExpectedRecoveryAt: injury.base_expected_recovery_at,
                expectedRecoveryAt: injury.expected_recovery_at,
                doctorRecoveryHoursReduced:
                  injury.doctor_recovery_hours_reduced,
                federalRecoveryHoursReduced:
                  injury.federal_recovery_hours_reduced,
                physiotherapistRecoveryHoursReduced:
                  injury.physiotherapist_recovery_hours_reduced,
                formLossPerDay: injury.form_loss_per_day,
                protocolCode: injury.protocol_code,
                treatment: treatment
                  ? {
                      protocolCode: treatment.protocol_code,
                      pricePaid: toNumber(treatment.price_paid),
                      recoveryHoursReduced: treatment.recovery_hours_reduced,
                      appliedAt: treatment.applied_at,
                    }
                  : null,
              }
            : null,
          formCamp: camp
            ? {
                id: camp.id,
                type: camp.camp_type,
                label: FORM_CAMP_TYPES[camp.camp_type].label,
                startDay: camp.start_day_number,
                endDay: camp.end_day_number,
                formGainPerDay: camp.form_gain_per_day,
                pricePerDay: toNumber(camp.price_per_day),
                totalPrice: toNumber(camp.total_price),
                status: camp.status,
                interruptionRequestedAt: camp.interruption_requested_at,
                interruptionEffectiveDayNumber:
                  camp.interruption_effective_day_number,
              }
            : null,
        } satisfies TeamHealthRider;
      })
      .sort(
        (left, right) =>
          Number(Boolean(right.injury)) - Number(Boolean(left.injury)) ||
          left.lastName.localeCompare(right.lastName, "fr") ||
          left.firstName.localeCompare(right.firstName, "fr"),
      ),
  };
}

function toRiderRatings(rating: RatingRow | undefined): RiderRatings {
  return {
    mountain: rating?.mountain ?? 50,
    hills: rating?.hills ?? 50,
    flat: rating?.flat ?? 50,
    timeTrial: rating?.time_trial ?? 50,
    cobbles: rating?.cobbles ?? 50,
    sprint: rating?.sprint ?? 50,
    acceleration: rating?.acceleration ?? 50,
    downhill: rating?.downhill ?? 50,
    endurance: rating?.endurance ?? 50,
    resistance: rating?.resistance ?? 50,
    recovery: rating?.recovery ?? 50,
    breakaway: rating?.breakaway ?? 50,
    prologue: rating?.prologue ?? 50,
  };
}

async function loadMedicalStaff(
  teamId: string,
): Promise<TeamMedicalStaffMember[]> {
  const admin = createSupabaseAdminClient();
  const { data: contracts, error: contractsError } = await admin
    .from("staff_contracts")
    .select("id, staff_member_id")
    .eq("team_id", teamId)
    .eq("status", "active")
    .returns<MedicalStaffContractRow[]>();
  assertQuery(contractsError, "le staff médical");

  const contractRows = contracts ?? [];
  if (contractRows.length === 0) return [];

  const memberIds = contractRows.map((contract) => contract.staff_member_id);
  const contractIds = contractRows.map((contract) => contract.id);
  const [membersResult, assignmentsResult, talentsResult] = await Promise.all([
    admin
      .from("staff_members")
      .select("id, first_name, last_name, role, level")
      .in("id", memberIds)
      .in("role", ["doctor", "physiotherapist", "nutritionist"])
      .returns<MedicalStaffMemberRow[]>(),
    admin
      .from("staff_rider_assignments")
      .select("staff_contract_id, rider_id")
      .in("staff_contract_id", contractIds)
      .eq("status", "active")
      .returns<StaffRiderAssignmentRow[]>(),
    admin
      .from("staff_member_talents")
      .select("staff_member_id, slot_number, talent_code")
      .in("staff_member_id", memberIds)
      .order("slot_number", { ascending: true })
      .returns<MedicalStaffTalentRow[]>(),
  ]);
  assertQuery(membersResult.error, "les profils du staff médical");
  assertQuery(assignmentsResult.error, "les affectations des kinés");
  assertQuery(talentsResult.error, "les talents du staff médical");

  const memberById = new Map(
    (membersResult.data ?? []).map((member) => [member.id, member]),
  );
  const riderIdsByContract = new Map<string, string[]>();
  for (const assignment of assignmentsResult.data ?? []) {
    const riderIds = riderIdsByContract.get(assignment.staff_contract_id) ?? [];
    riderIds.push(assignment.rider_id);
    riderIdsByContract.set(assignment.staff_contract_id, riderIds);
  }

  const talentsByMemberId = new Map<string, MedicalStaffTalentRow[]>();
  for (const talent of talentsResult.data ?? []) {
    const memberTalents = talentsByMemberId.get(talent.staff_member_id) ?? [];
    memberTalents.push(talent);
    talentsByMemberId.set(talent.staff_member_id, memberTalents);
  }

  return contractRows.flatMap((contract) => {
    const member = memberById.get(contract.staff_member_id);
    const talents = member
      ? (talentsByMemberId.get(member.id) ?? []).flatMap((talent) => {
          if (!isStaffTalentForRole(talent.talent_code, member.role)) return [];
          const code = talent.talent_code;
          return [
            {
              slot: talent.slot_number,
              code,
              label: STAFF_TALENT_DEFINITIONS[code].label,
              description: describeStaffTalent(code, member.level),
            },
          ];
        })
      : [];
    return member
      ? [
          {
            contractId: contract.id,
            firstName: member.first_name,
            lastName: member.last_name,
            role: member.role,
            level: member.level,
            assignedRiderIds: riderIdsByContract.get(contract.id) ?? [],
            dailyNutritionCapacity: null,
            nutritionAdditionalFormBonus: 0,
            nutritionInterventionPrices: null,
            talents,
          } satisfies TeamMedicalStaffMember,
        ]
      : [];
  });
}

export function getInjuryLabel(diagnosisCode: string) {
  if (diagnosisCode in RIDER_INJURY_DIAGNOSES) {
    return RIDER_INJURY_DIAGNOSES[diagnosisCode as RiderInjuryDiagnosisCode]
      .label;
  }

  return "Blessure en cours";
}

function mapProtocols(
  rows: ProtocolRow[],
  effectiveQuoteByCode: Map<MedicalProtocolCode, ProtocolEffectiveQuote>,
): TeamMedicalProtocol[] {
  return rows.map((protocol) => {
    const effective = effectiveQuoteByCode.get(protocol.code);
    return {
      code: protocol.code,
      name: protocol.name,
      description: protocol.description,
      price: effective?.price ?? toNumber(protocol.price),
      durationReductionPct:
        effective?.durationReductionPct ?? protocol.duration_reduction_pct,
      formLossPerDay:
        effective?.formLossPerDay ?? protocol.form_loss_per_day,
    };
  });
}

function normalizeMedicalEffectiveQuotes(value: unknown): {
  nutritionists: NutritionistEffectiveQuote[];
  protocols: ProtocolEffectiveQuote[];
  weightProgramFormPreservationPercentage: number;
} {
  if (!value || typeof value !== "object") {
    return { nutritionists: [], protocols: [], weightProgramFormPreservationPercentage: 0 };
  }
  const payload = value as Record<string, unknown>;
  const nutritionists = Array.isArray(payload.nutritionists)
    ? payload.nutritionists.flatMap(normalizeNutritionistQuote)
    : [];
  const protocols = Array.isArray(payload.protocols)
    ? payload.protocols.flatMap(normalizeProtocolQuote)
    : [];
  const weightProgramFormPreservationPercentage = normalizeWeightProgramFormPreservationPercentage(
    Number(payload.weightProgramFormPreservationPercentage ?? 0),
  );
  return { nutritionists, protocols, weightProgramFormPreservationPercentage };
}

function normalizeNutritionistQuote(
  value: unknown,
): NutritionistEffectiveQuote[] {
  if (!value || typeof value !== "object") return [];
  const row = value as Record<string, unknown>;
  const prices = row.prices;
  if (!prices || typeof prices !== "object") return [];
  const priceRecord = prices as Record<string, unknown>;
  const contractId = String(row.contractId ?? "");
  const dailyCapacity = Number(row.dailyCapacity);
  const additionalFormBonus = Number(row.additionalFormBonus);
  const normalizedPrices = {
    recovery_snack: Number(priceRecord.recovery_snack),
    tailored_plan: Number(priceRecord.tailored_plan),
    elite_recharge: Number(priceRecord.elite_recharge),
  };
  if (
    !contractId ||
    !Number.isFinite(dailyCapacity) ||
    !Number.isFinite(additionalFormBonus) ||
    Object.values(normalizedPrices).some((price) => !Number.isFinite(price))
  ) {
    return [];
  }
  return [
    {
      contractId,
      dailyCapacity,
      additionalFormBonus,
      prices: normalizedPrices,
    },
  ];
}

function normalizeProtocolQuote(value: unknown): ProtocolEffectiveQuote[] {
  if (!value || typeof value !== "object") return [];
  const row = value as Record<string, unknown>;
  const code = String(row.code);
  if (!isMedicalProtocolCode(code)) return [];
  const price = Number(row.price);
  const durationReductionPct = Number(row.durationReductionPct);
  const formLossPerDay = Number(row.formLossPerDay);
  if (
    !Number.isFinite(price) ||
    !Number.isFinite(durationReductionPct) ||
    !Number.isFinite(formLossPerDay)
  ) {
    return [];
  }
  return [
    {
      code,
      price,
      durationReductionPct,
      formLossPerDay,
    },
  ];
}

function isMedicalProtocolCode(value: string): value is MedicalProtocolCode {
  return ["accelerated_recovery", "form_preservation", "complete_care"].includes(
    value,
  );
}

function toNumber(value: number | string | null | undefined) {
  const numeric = Number(value ?? 0);
  return Number.isFinite(numeric) ? numeric : 0;
}

function assertQuery(
  error: { message: string } | null,
  resourceName: string,
): asserts error is null {
  if (error) {
    throw new Error(`Impossible de charger ${resourceName} : ${error.message}`);
  }
}
