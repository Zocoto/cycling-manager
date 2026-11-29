import "server-only";

import {
  getNationsCupShowcaseWindow,
  isNationsCupShowcaseSeason,
  NATIONS_CUP_SHOWCASE_MAX_EDITIONS,
  type NationsCupShowcasePhase,
} from "@/lib/game/nations-cup-schedule";
import { RACE_JOB_PACK_COUNT } from "@/lib/game/race-job-packs";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

type ShowcaseDay = { season_id: string; season: { game_year: number; status: string } };
type ShowcaseHeat = { race_edition_id: string };

export async function runNationsCupShowcase(phase: NationsCupShowcasePhase, now = new Date()) {
  const window = getNationsCupShowcaseWindow(phase, now);
  if (!window) return { skipped: true, reason: "inactive-paris-window" };
  const admin = createSupabaseAdminClient();
  // A single light lookup checks the real J24 date and active season together,
  // without relying on a possibly delayed midnight day-counter maintenance.
  const day = await admin.from("season_days")
    .select("season_id, season:seasons!inner(game_year,status)")
    .eq("day_number", 24).eq("calendar_date", window.parisDate)
    .eq("season.status", "active").maybeSingle<ShowcaseDay>();
  if (day.error) throw new Error(`Nations Cup showcase context lookup failed: ${day.error.message}`);
  if (!day.data || !isNationsCupShowcaseSeason(day.data.season.game_year)) {
    return { skipped: true, reason: "inactive-nations-cup-day" };
  }
  const heats = await admin.from("national_federation_nations_cup_heats")
    .select("race_edition_id").eq("season_id", day.data.season_id).eq("slot_key", window.slotKey)
    .limit(NATIONS_CUP_SHOWCASE_MAX_EDITIONS + 1).returns<ShowcaseHeat[]>();
  if (heats.error) throw new Error(`Nations Cup showcase heat lookup failed: ${heats.error.message}`);
  const raceEditionIds = [...new Set((heats.data ?? []).map(heat => heat.race_edition_id))];
  if (raceEditionIds.length === 0) return { skipped: true, reason: "no-nations-cup-heats" };
  if (raceEditionIds.length > NATIONS_CUP_SHOWCASE_MAX_EDITIONS) throw new Error("Nations Cup showcase has too many heats");
  const packs = [];
  // Reuse the normal immutable simulation and idempotent settlement paths,
  // but supply only the small allowlist for this one Nations Cup discipline.
  for (let packIndex = 0; packIndex < RACE_JOB_PACK_COUNT; packIndex++) {
    const options = { raceEditionIds, packIndex, packCount: RACE_JOB_PACK_COUNT, maxEditions: NATIONS_CUP_SHOWCASE_MAX_EDITIONS };
    if (window.kind === "simulation") {
      const { precomputeDueOfficialRaceSimulations } = await import("@/services/race-simulation-runner");
      const result = await precomputeDueOfficialRaceSimulations(now, options);
      packs.push({ pack: result.pack, targetedEditions: result.targetedEditions, loadedStages: result.loadedStages, deferredEditions: result.deferredEditions });
    } else {
      const { settleDueStandardRaceResults } = await import("@/services/race-settlement-runner");
      const result = await settleDueStandardRaceResults({ now, ...options });
      packs.push({ pack: result.pack, targetedEditions: result.targetedEditions, completedEditions: result.completedEditions, failedEditions: result.failedEditions, deferredEditions: result.deferredEditions });
    }
  }
  return { skipped: false, kind: window.kind, slotKey: window.slotKey, editionCount: raceEditionIds.length, packs };
}
