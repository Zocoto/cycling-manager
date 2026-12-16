import type { RaceCalendarStage } from "@/lib/game/race-calendar";
import { getStageLiveState } from "@/lib/game/race-live";
import { TOUR_WEAR_ENGINE_SUFFIX } from "@/lib/game/tour-wear";
import { getAuthenticatedUser } from "@/lib/supabase/authenticated-user";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STAGE_FACTS_TTL_MS = 2_000;
const MAX_STAGE_CACHE_ENTRIES = 128;

type StageSimulationReference = { engine_version: string };

type StageAvailabilityRow = {
  status: RaceCalendarStage["status"];
  departure_at: string | null;
  distance_km: number | string;
  results: { id: string }[];
  simulation: StageSimulationReference | StageSimulationReference[] | null;
};

type StageFacts = {
  status: RaceCalendarStage["status"];
  departureAt: string | null;
  distanceKm: number;
  hasResults: boolean;
  hasSimulation: boolean;
};

type SupabaseClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;
type StageFactsCacheEntry = { expiresAt: number; read: Promise<StageFacts | null> };
const stageFactsCache = new Map<string, StageFactsCacheEntry>();

async function loadStageFacts(supabase: SupabaseClient, stageId: string): Promise<StageFacts | null> {
  const { data: stage, error } = await supabase.from("stages")
    .select(`status,departure_at,distance_km,
      edition:race_editions!inner(season:seasons!inner(status),race:races!inner(competition_type)),
      results:stage_results(id),simulation:official_stage_simulations(engine_version)`)
    .eq("id", stageId)
    .eq("edition.season.status", "active")
    .neq("edition.status", "cancelled")
    .not("edition.race.competition_type", "in", "(national_road,national_time_trial)")
    .limit(1, { referencedTable: "results" })
    // A spectator leaving the page must not cancel the other spectators' read.
    .abortSignal(AbortSignal.timeout(4_000))
    .maybeSingle<StageAvailabilityRow>();
  if (error) throw error;
  if (!stage) return null;
  const simulation = Array.isArray(stage.simulation) ? stage.simulation[0] : stage.simulation;
  return {
    status: stage.status,
    departureAt: stage.departure_at,
    distanceKm: Number(stage.distance_km),
    // A settled tour stage can have no result rows when every rider is already out.
    hasResults: stage.results.length > 0 || (
      stage.status === "completed" && Boolean(simulation?.engine_version.endsWith(TOUR_WEAR_ENGINE_SUFFIX))
    ),
    hasSimulation: Boolean(simulation),
  };
}

function readStageFacts(supabase: SupabaseClient, stageId: string) {
  // The queried projection is common to all authenticated directors under RLS.
  // Authentication, director lookup and the current race clock run for every request.
  const key = stageId.toLowerCase();
  const cached = stageFactsCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.read;
  stageFactsCache.delete(key);
  if (stageFactsCache.size >= MAX_STAGE_CACHE_ENTRIES) {
    const oldest = stageFactsCache.keys().next().value;
    if (oldest !== undefined) stageFactsCache.delete(oldest);
  }

  const entry = { expiresAt: Infinity, read: loadStageFacts(supabase, stageId) };
  stageFactsCache.set(key, entry);
  const forget = () => { if (stageFactsCache.get(key) === entry) stageFactsCache.delete(key); };
  void entry.read.then(facts => {
    if (facts) entry.expiresAt = Date.now() + STAGE_FACTS_TTL_MS;
    else forget();
  }, forget);
  return entry.read;
}

export async function GET(request: Request, { params }: { params: Promise<{ stageId: string }> }) {
  const { stageId } = await params;
  if (!UUID.test(stageId)) return new Response(null, { status: 404, headers });

  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error } = await getAuthenticatedUser(supabase);
    if (error || !user) return new Response(null, { status: 401, headers });

    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(4_000)]);
    const director = await supabase.from("sporting_directors")
      .select("id")
      .eq("auth_user_id", user.id)
      .abortSignal(signal)
      .maybeSingle();
    if (director.error) return new Response(null, { status: 503, headers });
    if (!director.data) return new Response(null, { status: 403, headers });
    signal.throwIfAborted();

    const stage = await readStageFacts(supabase, stageId);
    if (!stage) return new Response(null, { status: 404, headers });

    const state = getStageLiveState(stage);
    return Response.json({
      cancelled: state.status === "cancelled",
      resultsAvailable: state.status === "finished" && stage.hasResults,
      simulationAvailable: (state.status === "live" || state.status === "finished") && stage.hasSimulation,
    }, { headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
