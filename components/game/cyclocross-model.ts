import type { CxAction, CxOrders, CxRace, CxStanding, CxState } from "@/lib/game/cyclocross-types";
import { CX_SECTOR_TICKS, CX_SPRINT_TICKS, CX_TICKS } from "@/lib/game/cyclocross-types";
import { cxMaxEffort, cxPoints } from "@/lib/game/cyclocross-engine";
import { cxSameGroup } from "@/lib/game/cyclocross-groups";

export const courses = {
  prairie: { name: "Prairie rapide", hint: "Les longues lignes droites favorisent la vitesse et les relances.", sector: 0 },
  forest: { name: "Sous-bois boueux", hint: "Les ornières exigent du pilotage et de la résistance.", sector: 1 },
  hills: { name: "Talus escarpés", hint: "Les pentes courtes favorisent les puncheurs à l’aise sur terre.", sector: 2 },
};

export const continuous = ["manage", "pull", "solo", "protect", "follow"] as const;
export const instant = ["attack", "respond", "sprint"] as const;
export type Continuous = typeof continuous[number];
type Instant = typeof instant[number];
export type OrderAction = Continuous | Instant;

export const actions = {
  manage: { label: "Garder position", hint: "À 80 % ou plus, remonte avant la difficulté.", effort: 70 },
  pull: { label: "Relayer", hint: "Emmène ton groupe pour creuser ou réduire l’écart.", effort: 75 },
  solo: { label: "Effort solitaire", hint: "Impose ton rythme sans emmener le groupe ni partager les relais.", effort: 80 },
  protect: { label: "Protéger", hint: "À partir de 40 %, passe devant ton équipier pour l’abriter.", effort: 70 },
  follow: { label: "Suivre", hint: "Économise ton énergie dans sa roue et réagis à ses attaques.", effort: 80 },
  attack: { label: "Attaquer", hint: "Prépare ton attaque. Elle sera visible au prochain tronçon et partira à sa fin.", effort: 90 },
  respond: { label: "Contre-attaquer", hint: "Choisis une attaque en cours. La contrer coûte moins d’énergie que la lancer.", effort: 85 },
  sprint: { label: "Sprinter", hint: "Accélère au maximum, surtout sur le plat et à l’arrivée.", effort: 100 },
};

function isInstant(action: CxAction): action is Instant {
  return action === "attack" || action === "respond" || action === "sprint";
}

interface Choice {
  action: Continuous | null;
  assistUntil?: number;
  efforts: Partial<Record<OrderAction, number>>;
  targetId?: string;
  lostWheel?: string;
  once?: { action: Instant; tick: number; targetId?: string };
  next?: { action: Continuous; tick: number; effort: number; targetId?: string };
}
export type Choices = Record<string, Choice>;

const end = (tick: number) => tick + CX_SECTOR_TICKS - tick % CX_SECTOR_TICKS;
const valid = (move: Choice["once"], tick: number) => !!move && move.tick <= tick &&
  (move.action === "sprint" ? move.tick === tick : end(move.tick) > tick);

export function canAttack(state: CxState, pos: CxStanding) {
  return end(state.tick) < CX_TICKS && !pos.attacking;
}

export function preset(current: Choices, id: string, action: OrderAction, effort: number): Choices {
  const choice = current[id] ?? { action: null };
  return { ...current, [id]: { ...choice, efforts: { ...choice.efforts, [action]: effort } } };
}

// A next-sector instruction stays in the DS's tab. It never replaces a live
// command early or discloses a plan in the current sector's public frame.
export function schedule(current: Choices, id: string, tick: number, action: Continuous | null,
  effort?: number, targetId?: string): Choices {
  const previous = current[id] ?? { action: null, efforts: {} };
  const existing = previous.next?.action === action ? previous.next : undefined;
  const next = action && end(tick) < CX_TICKS ? {
    tick: end(tick), action, effort: effort ?? existing?.effort ?? previous.efforts[action] ?? actions[action].effort,
    targetId: action === "protect" || action === "follow" ? targetId ?? existing?.targetId : undefined,
  } : undefined;
  return { ...current, [id]: { ...previous, next } };
}

export function choose(current: Choices, id: string, tick: number, action: CxAction | null, effort?: number, targetId?: string): Choices {
  if (action === "place" || action === "launch") return current;
  const previous = current[id] ?? { action: null, efforts: {} };
  const once = valid(previous.once, tick) ? previous.once : undefined;
  const efforts = action && effort !== undefined ? { ...previous.efforts, [action]: effort } : previous.efforts;
  if (action && isInstant(action)) {
    const cancel = once?.action === action && effort === undefined && targetId === undefined;
    const target = action === "respond" ? targetId ?? (once?.action === action ? once.targetId : undefined) : undefined;
    return { ...current, [id]: { ...previous, efforts, once: cancel ? undefined : { action, tick, targetId: target } } };
  }
  return { ...current, [id]: {
    action, efforts, once: action ? once : undefined, next: action ? previous.next : undefined,
    targetId: action === "protect" || action === "follow"
      ? targetId ?? (previous.action === action ? previous.targetId : undefined) : undefined,
  } };
}

const validEffort = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 100;
const targetIdOf = (id: unknown) => typeof id === "string" ? id : undefined;

export function restoreChoices(state: CxState, teamId: string, orders?: CxOrders, saved?: string | null): Choices {
  let stored: Choices = {};
  if (saved) {
    try { stored = JSON.parse(saved) ?? {}; } catch { /* Fresh session. */ }
  }
  let choices: Choices = {};
  for (const { id, teamId: owner } of state.riders) {
    if (owner !== teamId) continue;
    const c = stored[id];
    const pending = orders?.[id];
    if (c && (c.action === null || continuous.includes(c.action))) {
      choices = choose(choices, id, state.tick, c.action, undefined, targetIdOf(c.targetId));
      for (const action of [...continuous, ...instant]) {
        const value = c.efforts?.[action];
        if (validEffort(value)) choices[id].efforts[action] = value;
      }
      const { once, next, assistUntil } = c;
      if (c.action && typeof assistUntil === "number" && Number.isInteger(assistUntil) &&
          assistUntil > 0 && assistUntil < CX_TICKS) {
        const short = c.action === "pull" || c.action === "solo";
        choices[id].assistUntil = Math.min(assistUntil, CX_TICKS - CX_SPRINT_TICKS,
          short ? state.tick + CX_SECTOR_TICKS : CX_TICKS);
      }
      if (once && instant.includes(once.action) && Number.isInteger(once.tick) && valid(once, state.tick)) {
        choices[id].once = { tick: once.tick, action: once.action, targetId: targetIdOf(once.targetId) };
      }
      if (next && continuous.includes(next.action) && validEffort(next.effort) && next.tick > 0 &&
          next.tick % CX_SECTOR_TICKS === 0 && next.tick <= end(state.tick) && next.tick < CX_TICKS) {
        choices[id].next = { tick: next.tick, action: next.action, effort: next.effort, targetId: targetIdOf(next.targetId) };
      }
    } else if (pending) {
      const base = pending.base;
      if (base) choices = choose(choices, id, state.tick, base.action, base.effort, base.targetId);
      choices = choose(choices, id, state.tick, pending.action, pending.effort, pending.targetId);
    }
  }
  return reconcileChoices(state, teamId, choices);
}

export function targetsFor(state: CxState, pos: CxStanding, teamId: string, action: "protect" | "follow" | "respond") {
  return state.standings.filter(s => s.id !== pos.id && cxSameGroup(pos, s) &&
    (action === "respond" ? !!s.attacking : action === "follow" || state.riders.some(r => r.id === s.id && r.teamId === teamId)));
}

// Recheck group membership at the moment the planned action becomes active.
// A lost wheel never restarts by itself if the two riders meet later.
export function reconcileChoices(state: CxState, teamId: string, choices: Choices): Choices {
  let next = choices;
  for (const [id, choice] of Object.entries(choices)) {
    const pos = state.standings.find(s => s.id === id);
    if (!pos) continue;
    const { once, next: queued } = choice;
    if (once && (!valid(once, state.tick) || (once.action === "attack" && !canAttack(state, pos)) ||
        (once.action === "respond" && (pos.attacking || !targetsFor(state, pos, teamId, "respond")
          .some(s => !once.targetId || s.id === once.targetId))))) {
      next = { ...next, [id]: { ...choice, once: undefined } };
    }
    if (queued && queued.tick <= state.tick) {
      next = { ...next, [id]: { ...next[id], next: undefined } };
      if (state.tick < end(queued.tick)) next = choose(next, id, state.tick, queued.action, queued.effort, queued.targetId);
    }
    const { action, targetId, assistUntil } = next[id];
    if (assistUntil && assistUntil <= state.tick) {
      next = { ...next, [id]: { ...next[id], action: null, targetId: undefined, assistUntil: undefined } };
      continue;
    }
    if (action !== "follow" && action !== "protect") continue;
    const targets = targetsFor(state, pos, teamId, action);
    if (targetId ? targets.some(s => s.id === targetId) : targets.length) continue;
    next = choose(next, id, state.tick, "manage");
    next[id].assistUntil = assistUntil;
    next[id].lostWheel = targetId;
  }
  return next;
}

export function canProtect(id: string, target: string, choices: Choices) {
  const mate = choices[target];
  return mate?.once?.action !== "sprint" && mate?.action !== "protect" && mate?.action !== "solo" &&
    (mate?.action !== "follow" || !mate.targetId || mate.targetId === id);
}

export function teamOrders(state: CxState, teamId: string, choices: Choices): CxOrders {
  const current = reconcileChoices(state, teamId, choices);
  const orders: CxOrders = {};
  for (const rider of state.riders) {
    const { id } = rider;
    const choice = current[id];
    if (rider.teamId !== teamId || !choice) continue;
    const pos = state.standings.find(s => s.id === id)!;
    const { action, targetId, once } = choice;
    function effort(key: OrderAction) {
      const preset = choice.efforts[key] ?? actions[key].effort;
      return Math.min(preset, cxMaxEffort(key, pos.energy, rider, pos, state.tick));
    }
    const targeted = action === "protect" || action === "follow";
    const waiting = targeted && (!targetId || (action === "protect" && !canProtect(id, targetId, current)));
    const steady = waiting ? "manage" : action;
    const base = steady ? { action: steady, effort: effort(steady), ...(targeted && !waiting && { targetId }) } : undefined;
    if (once && effort(once.action) > 0 && (once.action !== "respond" || once.targetId)) {
      orders[id] = { action: once.action, effort: effort(once.action),
        ...(once.targetId && { targetId: once.targetId }), ...(base && once.action !== "sprint" && { base }) };
    } else if (base) orders[id] = base;
  }
  return orders;
}

export { practiceField } from "@/lib/game/cyclocross-practice";

export function standingsFor(races: CxRace[], byTeam: boolean) {
  const scores = new Map<string, { id: string; name: string; teamId: string; points: number; wins: number }>();
  for (const { state } of races) {
    if (!state || state.tick < CX_TICKS) continue;
    state.standings.forEach(({ id }, index) => {
      const rider = state.riders.find(r => r.id === id);
      if (!rider || rider.teamId.startsWith("bot-")) return;
      const key = byTeam ? rider.teamId : rider.id;
      const row = scores.get(key) ?? {
        id: key, teamId: rider.teamId, name: byTeam ? rider.teamName : rider.name, points: 0, wins: 0,
      };
      row.points += cxPoints(index + 1);
      if (!index) row.wins++;
      scores.set(key, row);
    });
  }
  return [...scores.values()].sort((a, b) => b.points - a.points || b.wins - a.wins || a.name.localeCompare(b.name, "fr"));
}
