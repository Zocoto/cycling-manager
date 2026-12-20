import "server-only";
import { RIDER_WEIGHT_TALENT_CODES } from "@/lib/game/rider-physiology";
import { getRiderWeightStatus, type OverweightRiderSummary } from "@/lib/game/rider-weight-status";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

type SupabaseAdminClient = ReturnType<typeof createSupabaseAdminClient>;
export type DashboardRider = {
  rider_id: string;
  first_name: string; last_name: string;
  avatar_profile_key: string | null; avatar_seed: number | string | null;
  age: number;
  mountain: number; hills: number; flat: number; time_trial: number;
  cobbles: number; sprint: number; acceleration: number; downhill: number;
  endurance: number; resistance: number; recovery: number; breakaway: number; prologue: number;
};
type DashboardTeamRider = DashboardRider & {
  in_roster: boolean;
  height_cm: number | string | null; weight_kg: number | string | null;
  weight_talents: string[] | null;
  last_weight_program_date: string | null;
};
type WeightRatingRow = Omit<DashboardRider, "first_name" | "last_name" | "avatar_profile_key" | "avatar_seed" | "age"> & {
  riders: {
    first_name: string; last_name: string;
    height_cm: number | string | null; weight_kg: number | string | null;
    baseline_weight_kg: number | string | null;
    rider_special_abilities?: Array<{ ability_code: string }>;
  };
};
type WeightProgramRow = {
  rider_id: string;
  applied_at: string;
  season_days: { calendar_date: string } | null;
};

// Private per-request data. Only pass the IDs from the authenticated fast
// summary; neither an incoming team ID nor a cross-request cache is safe here.
export async function getDashboardTeamRiders(
  context: { teamId: string; seasonId: string },
  supabase: SupabaseAdminClient = createSupabaseAdminClient(),
) {
  const result = await supabase.rpc("get_dashboard_team_riders", {
    p_team_id: context.teamId,
    p_season_id: context.seasonId,
    p_weight_talents: [...RIDER_WEIGHT_TALENT_CODES],
  }).abortSignal(AbortSignal.timeout(3_000));
  if (result.error?.code === "PGRST202") return null;
  if (result.error) throw new Error(`Lecture de l’effectif du bureau : ${result.error.message}`);
  if (!Array.isArray(result.data)) throw new Error("Format de l’effectif du bureau invalide.");
  const rows: DashboardTeamRider[] = result.data;
  return {
    roster: rows.filter(row => row.in_roster),
    overweightRiders: getWeightAlerts(rows),
  };
}

type WeightProfile = Omit<DashboardTeamRider, "avatar_profile_key" | "avatar_seed" | "age" | "in_roster">;

function getWeightAlerts(rows: WeightProfile[]) {
  return rows.flatMap((row): OverweightRiderSummary[] => {
    const weightKg = row.weight_kg === null ? null : Number(row.weight_kg);
    const status = getRiderWeightStatus({
      heightCm: row.height_cm === null ? null : Number(row.height_cm), weightKg,
      abilityCodes: row.weight_talents ?? undefined,
      ratings: {
        mountain: row.mountain, hills: row.hills, flat: row.flat, timeTrial: row.time_trial,
        cobbles: row.cobbles, sprint: row.sprint, acceleration: row.acceleration,
        downhill: row.downhill, endurance: row.endurance, resistance: row.resistance,
        recovery: row.recovery, breakaway: row.breakaway, prologue: row.prologue,
      },
    });
    return status && (status.isOverweight || status.isUnderweight) && weightKg !== null ? [{
      riderId: row.rider_id,
      name: `${row.first_name} ${row.last_name}`.trim(),
      profileLabel: status.profileLabel, weightKg, maximumWeightKg: status.maximumWeightKg,
      overweightPhase: status.overweightPhase,
      ...(row.last_weight_program_date ? { lastWeightProgramDate: row.last_weight_program_date } : {}),
      ...(status.isUnderweight ? { isUnderweight: true, minimumWeightKg: status.minimumWeightKg! } : {}),
    }] : [];
  }).sort((left, right) => left.name.localeCompare(right.name, "fr"));
}

// Compatibility path for deployments still waiting for the new RPC.
export async function getDashboardOverweightRiders(
  context: { teamId: string; seasonId: string },
  supabase: SupabaseAdminClient = createSupabaseAdminClient(),
): Promise<OverweightRiderSummary[]> {
  // Only use the team/season returned by the authenticated dashboard RPC, never
  // URL/form parameters. Core rider tables deny direct authenticated reads;
  // use the server-only client, as the health service does, with bounded filters.
  // Do not load the health overview or scan every rider to paint the dashboard.
  // A slow optional alert must not hold up the other assistant information.
  const signal = AbortSignal.timeout(3_000);
  const contracts = await supabase.from("rider_contracts").select("rider_id")
    .eq("team_id", context.teamId).eq("status", "active").limit(100).abortSignal(signal)
    .returns<{ rider_id: string }[]>();
  if (contracts.error) throw new Error(`Lecture des poids de l’effectif : ${contracts.error.message}`);
  const riderIds = [...new Set((contracts.data ?? []).map((row) => row.rider_id))];
  if (riderIds.length === 0) return [];

  const ratings = await supabase.from("rider_season_ratings")
    .select([
      "rider_id", "mountain", "hills", "flat", "time_trial", "cobbles", "sprint",
      "acceleration", "downhill", "endurance", "resistance", "recovery", "breakaway", "prologue",
      "riders!inner(first_name,last_name,height_cm,weight_kg,baseline_weight_kg,rider_special_abilities(ability_code))",
    ].join(","))
    .eq("season_id", context.seasonId).in("rider_id", riderIds)
    .in("riders.rider_special_abilities.ability_code", RIDER_WEIGHT_TALENT_CODES)
    .limit(100).abortSignal(signal)
    .returns<WeightRatingRow[]>();
  if (ratings.error) throw new Error(`Lecture des profils de l’effectif : ${ratings.error.message}`);

  const summaries = getWeightAlerts((ratings.data ?? []).map(({ riders, ...row }) => ({
    ...row, ...riders, last_weight_program_date: null,
    weight_talents: riders.baseline_weight_kg == null
      ? null
      : riders.rider_special_abilities?.map((ability) => ability.ability_code) ?? null,
  })));

  const weightAlertRiderIds = summaries.map(rider => rider.riderId);
  if (weightAlertRiderIds.length === 0) return summaries;

  // Both weight programmes share a rider-wide cooldown, including programmes
  // from a previous team/season. Supplements do not start that cooldown.
  // Only load dates for this team's weight alerts, within the same timeout.
  // 1,000 rows cover five days even at two programmes/day for all 100 riders.
  const programs = await supabase.from("rider_weight_events")
    .select("rider_id, applied_at, season_days(calendar_date)")
    .in("rider_id", weightAlertRiderIds).in("source", ["weight_cut", "weight_gain"])
    .order("applied_at", { ascending: false }).limit(1_000).abortSignal(signal)
    .returns<WeightProgramRow[]>();
  if (programs.error) throw new Error(`Lecture des délais d’affûtage : ${programs.error.message}`);

  const calendarDateFormatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit",
  });
  const latestDateByRiderId = new Map<string, string>();
  for (const program of programs.data ?? []) {
    const date = program.season_days?.calendar_date ?? calendarDateFormatter.format(new Date(program.applied_at));
    if (date > (latestDateByRiderId.get(program.rider_id) ?? "")) {
      latestDateByRiderId.set(program.rider_id, date);
    }
  }
  return summaries.map(rider => {
    const lastWeightProgramDate = latestDateByRiderId.get(rider.riderId);
    return lastWeightProgramDate ? { ...rider, lastWeightProgramDate } : rider;
  });
}
