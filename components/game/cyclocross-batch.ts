import { cxMaxEffort } from "@/lib/game/cyclocross-engine";
import { CX_SECTOR_TICKS, CX_TICKS, type CxRider, type CxStanding, type CxState } from "@/lib/game/cyclocross-types";
import { canAttack, choose, schedule, targetsFor, type Choices, type OrderAction } from "./cyclocross-model";

export type BatchAction = Exclude<OrderAction, "protect">;
export type BatchCommand =
  | { action: BatchAction; effort: number; targetId?: string; planned?: boolean }
  | { action: "ai" | "cancelNext" | "cancelOnce" };

export function batchRiders(state: CxState, teamId: string, ids: string[]) {
  const members: { rider: CxRider; pos: CxStanding }[] = [];
  for (const rider of state.riders) {
    if (rider.teamId !== teamId || !ids.includes(rider.id)) continue;
    const pos = state.standings.find(s => s.id === rider.id);
    if (pos) members.push({ rider, pos });
  }
  return members;
}

// A target must be valid for every selected rider, and can't be one of them.
export function commonTargets(state: CxState, selected: ReturnType<typeof batchRiders>, action: "follow" | "respond") {
  const candidates = selected.map(({ pos, rider }) => targetsFor(state, pos, rider.teamId, action));
  return candidates[0]?.filter(s => candidates.every(set => set.includes(s))) ?? [];
}

export function batchLimit(state: CxState, member: ReturnType<typeof batchRiders>[number], action: BatchAction) {
  const { pos, rider } = member;
  if (action === "attack" && !canAttack(state, pos)) return 0;
  if (pos.attacking && (action === "respond" || (action === "sprint" && (state.tick + 1) % CX_SECTOR_TICKS === 0))) return 0;
  return cxMaxEffort(action, pos.energy, rider, pos, state.tick);
}

// Produce one complete team update. Keep each rider's other presets, planned
// moves and actual energy limit under the same rules as individual commands.
export function applyCxBatch(state: CxState, teamId: string, choices: Choices, ids: string[], command: BatchCommand): Choices {
  const members = batchRiders(state, teamId, ids);
  const { tick } = state;
  if (!members.length || tick >= CX_TICKS) return choices;
  if ("effort" in command) {
    const { action, effort, planned, targetId } = command;
    if (!Number.isInteger(effort) || effort < 0 || effort > 100) return choices;
    const instant = action === "attack" || action === "sprint" || action === "respond";
    if (planned && (instant || tick >= CX_TICKS - CX_SECTOR_TICKS)) return choices;
    if (instant && (!effort || members.some(m => !batchLimit(state, m, action)))) return choices;
    if ((action === "follow" || action === "respond") &&
        !commonTargets(state, members, action).some(s => s.id === targetId)) return choices;
    return members.reduce((next, { rider }) => planned && !instant
      ? schedule(next, rider.id, tick, action, effort, targetId)
      : choose(next, rider.id, tick, action, effort, targetId), choices);
  }
  return members.reduce((next, { rider: { id } }) => {
    if (command.action === "ai") return choose(next, id, tick, null);
    if (command.action === "cancelNext") return schedule(next, id, tick, null);
    return next[id]?.once ? { ...next, [id]: { ...next[id], once: undefined } } : next;
  }, choices);
}
