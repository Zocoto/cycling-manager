import "server-only";

import { canAccessCyclocross } from "@/lib/game/cyclocross-access";
import { createCxState, stepCx } from "@/lib/game/cyclocross-engine";
import { practiceField } from "@/lib/game/cyclocross-practice";
import {
  CX_TICK_MS, CX_TICKS, cxRatings,
  type CxAction, type CxBaseCommand, type CxCommand, type CxFrame, type CxOrders,
  type CxPilotData, type CxRace, type CxRequest, type CxRider, type CxState,
} from "@/lib/game/cyclocross-types";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

type Snapshot = Omit<CxRider, "ter" | "rel"> & Parameters<typeof cxRatings>[0];
type RaceLog = Pick<CxRace, "id" | "course" | "name" | "start"> & {
  entries: Snapshot[][];
  log: [number, CxOrders][];
};
type Session = Pick<CxPilotData, "now" | "teamId"> & { roster: Snapshot[]; races: RaceLog[] };

export class CxError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const baseActions = new Set<CxBaseCommand["action"]>(["manage", "pull", "solo", "follow", "protect"]);
const actions = new Set<CxAction>([...baseActions, "place", "attack", "launch", "respond", "sprint"]);
const idPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
// Legacy entries keep their IDs. New rounds use an independent local date
// and slot; the RPC checks the actual Paris start against the rolling calendar.
function isCxRaceId(id: unknown): id is string {
  return typeof id === "string" && id.length <= 56 && idPattern.test(id.slice(0, 36)) &&
    /^-(?:prairie|forest|hills)(?:-\d{4}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])-(?:16|20))?$/.test(id.slice(36));
}
const teamSize = 4;
const teamCount = 5;
// The first practice team is reserved for the DS.
const pilotBots = practiceField().slice(teamSize).map(rider => ({
  ...rider, id: "bot-" + rider.id, teamId: "bot-" + rider.teamId,
}));
function invalid(): never { throw new CxError(400, "Sélection ou consigne invalide."); }

// Apply the same effort and target checks to the move and to the underlying
// continuous order. The engine resolves group membership and active attacks.
function command<A extends CxAction>(id: string, value: { action: A; effort: number; targetId?: string }) {
  const { action, effort, targetId } = value;
  if (!Number.isInteger(effort) || effort < 0 || effort > 100) return invalid();
  if (action !== "follow" && action !== "protect" && action !== "respond") return { action, effort };
  if (typeof targetId !== "string" || targetId === id ||
      (!idPattern.test(targetId) && !(action !== "protect" && pilotBots.some(bot => bot.id === targetId)))) return invalid();
  return { action, effort, targetId };
}

// Only forward identifiers and intent. Teams, attributes, clock and ranking are
// determined independently on the server.
export function parseCxRequest(body: unknown): CxRequest {
  if (!body || typeof body !== "object") return invalid();
  const data = body as Partial<CxRequest>;
  const raceId = data.raceId;
  if (!isCxRaceId(raceId)) return invalid();
  if (data.kind === "register") {
    const ids = data.riderIds;
    if (!Array.isArray(ids) || ids.length === 1 || ids.length > teamSize || new Set(ids).size !== ids.length ||
      ids.some(id => typeof id !== "string" || !idPattern.test(id))) return invalid();
    return { kind: "register", raceId, riderIds: ids };
  }
  if (data.kind !== "orders" || typeof data.tick !== "number" || !Number.isInteger(data.tick) ||
      data.tick < 0 || data.tick >= CX_TICKS || !data.orders || typeof data.orders !== "object" ||
      Array.isArray(data.orders) || Object.keys(data.orders).length > teamSize) return invalid();
  const orders: CxOrders = {};
  for (const [id, order] of Object.entries(data.orders)) {
    if (!idPattern.test(id) || !order || !actions.has(order.action)) return invalid();
    const parsed: CxCommand = command(id, order);
    const { action, base } = order;
    if (base !== undefined) {
      if ((action !== "attack" && action !== "respond") || !base || typeof base !== "object" ||
          "base" in base || !baseActions.has(base.action)) return invalid();
      parsed.base = command(id, base);
    }
    orders[id] = parsed;
  }
  return { kind: "orders", raceId, tick: data.tick, orders };
}

function toRider(row: Snapshot): CxRider {
  const { cobbles, prologue, ...rider } = row;
  return { ...rider, ...cxRatings({ ...rider, cobbles, prologue }) };
}

// Store only the official, closed simulation, never the DS projection or any
// pending orders. Each server instance can independently resume from zero.
type Checkpoint = { state: CxState; start: number; entries: string };
const checkpoints = new Map<string, Checkpoint>();

// Rules are locked to the official start, never the date of the replay.
// The first assisted round starts at 16:00 in Paris on December 22.
function rulesAt(start: number) {
  if (start < Date.UTC(2026, 11, 20)) return 2;
  if (start < Date.UTC(2026, 11, 22, 15)) return 3;
  return 4;
}

function matchesRace(saved: Checkpoint, race: RaceLog) {
  return saved.start === race.start && saved.state.course === race.course &&
    saved.state.rules === rulesAt(race.start) && saved.entries === JSON.stringify(race.entries);
}

function buildRace(race: RaceLog, now: number, teamId: string, checkpoint?: Checkpoint, save = false): CxRace {
  const { id, course, name, start } = race;
  const riders = race.entries.flat().map(toRider);
  // The registration list never reveals rival ratings.
  const visible = (r: CxRider): CxRider => r.teamId === teamId ? r : {
    id: r.id, name: r.name, teamId: r.teamId, teamName: r.teamName, color: r.color,
    ter: 0, rel: 0, flat: 0, hills: 0, mountain: 0, sprint: 0, acceleration: 0, endurance: 0, resistance: 0,
  };
  if (start > now || !riders.length) {
    return { id, course, name, start, riders: riders.map(visible), state: null };
  }
  // Only replace absent teams. Existing duos and trios keep their own roster.
  const botTeams = Math.max(0, teamCount - race.entries.length);
  riders.push(...pilotBots.slice(0, botTeams * teamSize));
  // The committed command log fully specifies the race even if all browsers
  // disconnect. Replay only closed five-second windows, at most 96 per round.
  const limit = Math.min(CX_TICKS, Math.floor((now - start) / CX_TICK_MS));
  const history: CxOrders[] = [];
  const myOrders: CxOrders = {};
  for (const [tick, orders] of race.log) {
    if (tick < limit) Object.assign(history[tick] ??= {}, orders);
    if (tick === limit) {
      for (const rider of riders) {
        if (rider.teamId === teamId && orders[rider.id]) myOrders[rider.id] = orders[rider.id];
      }
    }
  }
  let state = checkpoint?.state ?? createCxState(course, riders, rulesAt(start));
  for (let tick = state.tick; tick < limit; tick++) state = stepCx(state, history[tick] ?? {});
  if (save && (!checkpoints.has(id) || checkpoints.get(id)!.state.tick < state.tick)) {
    if (!checkpoints.has(id) && checkpoints.size >= 4) checkpoints.delete(checkpoints.keys().next().value!);
    checkpoints.set(id, { start, entries: JSON.stringify(race.entries), state });
  }
  const field = riders.map(visible);
  const ownIds = new Set(riders.filter(r => r.teamId === teamId).map(r => r.id));
  // The private race inspector shows the ratings used on the course.
  // Keep raw scouting inputs, pending commands and reserves private.
  const racing = riders.map((r, i) => ownIds.has(r.id) ? r : {
    ...field[i], ter: r.ter, rel: r.rel, flat: r.flat, hills: r.hills,
    mountain: r.mountain, downhill: r.downhill, sprint: r.sprint, acceleration: r.acceleration,
    endurance: r.endurance, resistance: r.resistance,
  });
  const standings = state.standings.map(row => ownIds.has(row.id) ? row : {
    id: row.id, time: row.time, group: row.group, gapDelta: row.gapDelta,
    ...(row.attacking && { attacking: true }),
    ...(row.dropping && { dropping: true }),
    ...(row.relayCount && { relayCount: row.relayCount, relayTeams: row.relayTeams }),
    mud: Math.round((row.mud ?? 0) / 10) * 10,
    energy: 0, effort: row.appliedEffort ?? row.effort, action: row.action, burst: false, placed: false, prepared: false,
  });
  // The replay checkpoint also carries tactical plans. Never send these to
  // clients, even on a full read after a reconnect.
  const { rules, tick, news } = state;
  return { id, course, name, start, riders: field, state: { rules, course, tick, news, riders: racing, standings }, myOrders };
}

export function projectCxSession(session: Session, reuseFinal = false): CxPilotData {
  const { now, teamId } = session;
  return {
    now, teamId, roster: session.roster.map(toRider),
    races: session.races.map(race => {
      // Only a closed race is immutable. Reuse its simulation on subsequent
      // calendar reads, but always rebuild visibility for the current manager.
      if (!reuseFinal || now < race.start + CX_TICKS * CX_TICK_MS) return buildRace(race, now, teamId);
      const saved = checkpoints.get(race.id);
      if (saved && !matchesRace(saved, race)) checkpoints.delete(race.id);
      return buildRace(race, now, teamId, checkpoints.get(race.id), true);
    }),
  };
}

type FrameRequest = { kind: "frame"; raceId: string; fromTick: number };
type OrderRequest = Extract<CxRequest, { kind: "orders" }>;

async function sessionRpc(userId: string, request?: CxRequest | FrameRequest | (OrderRequest & { compact: true })) {
  if (!canAccessCyclocross(userId)) throw new CxError(404, "Page introuvable.");
  const { data, error } = await createSupabaseAdminClient().rpc("cx_pilot_session", {
    p_account: userId, p_request: request ?? null,
  });
  if (error) {
    if (error.message === "CX_FORBIDDEN") throw new CxError(404, "Page introuvable.");
    if (error.message === "CX_LATE") throw new CxError(409, "Délai dépassé. La course a avancé.");
    if (error.message === "CX_INVALID") return invalid();
    throw new Error("Chargement de la manche impossible (" + error.code + ").");
  }
  return data;
}

export async function getCxPilot(userId: string, request?: CxRequest): Promise<CxPilotData> {
  return projectCxSession(await sessionRpc(userId, request), true);
}

export async function acknowledgeCxOrders(userId: string, request: OrderRequest) {
  const result = await sessionRpc(userId, { ...request, compact: true });
  return { accepted: true, now: result.now, teamId: result.teamId };
}

export async function getCxFrame(userId: string, raceId: string): Promise<CxFrame | CxPilotData> {
  if (!isCxRaceId(raceId)) return invalid();
  const cached = checkpoints.get(raceId);
  const fromTick = cached?.state.tick ?? 0;
  let session: Session & { fromTick: number };
  try {
    session = await sessionRpc(userId, { kind: "frame", raceId, fromTick });
  } catch (error) {
    if (!(error instanceof CxError && error.status === 400)) throw error;
    // Rollover, a changed calendar or an older RPC during deployment.
    checkpoints.delete(raceId);
    return getCxPilot(userId);
  }
  const race = session.races[0];
  if (race?.id !== raceId || session.fromTick !== fromTick || !race.entries.length || race.start > session.now ||
      (cached && (!matchesRace(cached, race) || session.now < race.start + fromTick * CX_TICK_MS))) {
    checkpoints.delete(raceId);
    return getCxPilot(userId);
  }
  const { state, myOrders } = buildRace(race, session.now, session.teamId, cached, true);
  if (!state) return getCxPilot(userId);
  const { tick, news, standings } = state;
  return { teamId: session.teamId, now: session.now, raceId, frame: { tick, news, standings }, myOrders: myOrders ?? {} };
}
