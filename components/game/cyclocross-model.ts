import type { CxAction, CxOrders, CxRace, CxStanding, CxState } from "@/lib/game/cyclocross-types";
import { CX_TICKS } from "@/lib/game/cyclocross-types";
import { cxMaxEffort, cxPoints } from "@/lib/game/cyclocross-engine";
import { cxSameGroup } from "@/lib/game/cyclocross-groups";

export const courses = {
  prairie: { name: "Prairie rapide", hint: "Les longues lignes droites favorisent la vitesse et les relances.", sector: 0 },
  forest: { name: "Sous-bois boueux", hint: "Les ornières exigent du pilotage et de la résistance.", sector: 1 },
  hills: { name: "Talus escarpés", hint: "Les pentes courtes favorisent les puncheurs à l’aise sur terre.", sector: 2 },
};

export const continuous = ["manage", "pull", "protect", "follow"] as const;
export const instant = ["attack", "respond", "sprint"] as const;
type Continuous = typeof continuous[number];
type Instant = typeof instant[number];
export type OrderAction = Continuous | Instant;

export const actions = {
  manage: { label: "Garder position", hint: "À 80 % ou plus, remonte avant la difficulté.", effort: 70 },
  pull: { label: "Rouler", hint: "Emmène ton groupe pour creuser ou réduire l’écart.", effort: 75 },
  protect: { label: "Protéger", hint: "À partir de 40 %, passe devant ton équipier pour l’abriter.", effort: 70 },
  follow: { label: "Suivre", hint: "Économise ton énergie dans sa roue et réagis à ses attaques.", effort: 80 },
  attack: { label: "Attaquer", hint: "Tente de sortir du groupe. Une attaque par secteur.", effort: 90 },
  respond: { label: "Suivre l’attaque", hint: "Réagis à la plus forte attaque du groupe. Sans attaque, tu gardes ta réserve.", effort: 85 },
  sprint: { label: "Sprinter", hint: "Accélère au maximum, surtout sur le plat et à l’arrivée.", effort: 100 },
};

function isInstant(action: CxAction): action is Instant {
  return action === "attack" || action === "respond" || action === "sprint";
}

interface Choice {
  action: Continuous | null;
  efforts: Partial<Record<OrderAction, number>>;
  targetId?: string;
  lostWheel?: string;
  once?: { action: Instant; tick: number };
}
export type Choices = Record<string, Choice>;

export function preset(current: Choices, id: string, action: OrderAction, effort: number): Choices {
  const choice = current[id] ?? { action: null };
  return { ...current, [id]: { ...choice, efforts: { ...choice.efforts, [action]: effort } } };
}

// The one-shot command overlays the rider's regular order, including autopilot.
// Adjusting a preset never queues a command. Pressing a queued button cancels it.
export function choose(current: Choices, id: string, tick: number, action: CxAction | null, effort?: number, targetId?: string): Choices {
  if (action === "place" || action === "launch") return current;
  const previous = current[id] ?? { action: null, efforts: {} };
  const once = previous.once?.tick === tick ? previous.once : undefined;
  const efforts = action && effort !== undefined ? { ...previous.efforts, [action]: effort } : previous.efforts;
  const choice: Choice = action && isInstant(action)
    ? { ...previous, efforts, once: once?.action === action && effort === undefined ? undefined : { action, tick } }
    : {
      action, efforts, once: action ? once : undefined,
      targetId: action === "protect" || action === "follow"
        ? targetId ?? (previous.action === action ? previous.targetId : undefined) : undefined,
    };
  return { ...current, [id]: choice };
}

// A stored game plan contains only team IDs, order types and effort presets.
// The server receives one tick at a time and remains free to use AI while away.
export function restoreChoices(state: CxState, teamId: string, orders?: CxOrders, saved?: string | null): Choices {
  let stored: Choices = {};
  if (saved) {
    try { stored = JSON.parse(saved) ?? {}; } catch { /* Fresh session. */ }
  }
  let choices: Choices = {};
  for (const rider of state.riders) {
    if (rider.teamId !== teamId) continue;
    const { id } = rider;
    const c = stored[id];
    const pending = orders?.[id];
    if (c && (c.action === null || continuous.includes(c.action))) {
      choices = choose(choices, id, state.tick, c.action, undefined, typeof c.targetId === "string" ? c.targetId : undefined);
      for (const action of [...continuous, ...instant]) {
        const value = c.efforts?.[action];
        if (typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 100) {
          choices[id].efforts[action] = value;
        }
      }
      if (c.once?.tick === state.tick && instant.includes(c.once.action)) choices[id].once = c.once;
    } else if (pending) {
      choices = choose(choices, id, state.tick, pending.action, pending.effort, pending.targetId);
    }
  }
  return reconcileChoices(state, teamId, choices);
}

export function targetsFor(state: CxState, pos: CxStanding, teamId: string, action: "protect" | "follow") {
  return state.standings.filter(s => s.id !== pos.id && cxSameGroup(pos, s) &&
    (action === "follow" || state.riders.some(r => r.id === s.id && r.teamId === teamId)));
}

// A regrouping must not silently restart a lost wheel or a cancelled protection.
// The same transition is used for individual ticks and for solo fast-forward.
export function reconcileChoices(state: CxState, teamId: string, choices: Choices): Choices {
  let next = choices;
  for (const [id, choice] of Object.entries(choices)) {
    const pos = state.standings.find(s => s.id === id);
    if (!pos) continue;
    const { action, targetId, once } = choice;
    if (once && once.tick !== state.tick) {
      next = { ...next, [id]: { ...choice, once: undefined } };
    }
    if (action !== "follow" && action !== "protect") continue;
    const targets = targetsFor(state, pos, teamId, action);
    if (targetId ? targets.some(s => s.id === targetId) : targets.length) continue;
    next = choose(next, id, state.tick, "manage");
    next[id].lostWheel = targetId;
  }
  return next;
}

export function canProtect(id: string, target: string, choices: Choices) {
  const mate = choices[target];
  return !mate?.once && mate?.action !== "protect" &&
    (mate?.action !== "follow" || !mate.targetId || mate.targetId === id);
}

export function teamOrders(state: CxState, teamId: string, choices: Choices): CxOrders {
  const own = state.riders.filter(r => r.teamId === teamId);
  const current = reconcileChoices(state, teamId, choices);
  const orders: CxOrders = {};
  for (const rider of own) {
    const choice = current[rider.id];
    if (!choice) continue;
    const pos = state.standings.find(s => s.id === rider.id)!;
    const once = choice.once?.action;
    const available = once && !(once === "attack" && pos.burst)
      && (once !== "respond" || targetsFor(state, pos, teamId, "follow").length)
      && cxMaxEffort(once, pos.energy, rider, pos, state.tick) > 0;
    const command = once && available ? once : choice.action;
    if (!command) continue;
    // Keep an even pace while choosing a target or waiting for a teammate.
    const unavailable = command === "follow" && !choice.targetId ||
      command === "protect" && (!choice.targetId || !canProtect(rider.id, choice.targetId, current));
    const action = unavailable ? "manage" : command;
    const preset = choice.efforts[action] ?? actions[action].effort;
    orders[rider.id] = { action, effort: Math.min(preset, cxMaxEffort(action, pos.energy, rider, pos, state.tick)) };
    if (action === "follow" || action === "protect") orders[rider.id].targetId = choice.targetId;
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
