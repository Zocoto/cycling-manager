import {
  CX_SECTOR_TICKS, CX_SPRINT_TICKS, CX_TICKS,
  type CxOrders, type CxState,
} from "@/lib/game/cyclocross-types";
import { choose, reconcileChoices, restoreChoices, type Choices, type Continuous } from "./cyclocross-model";

// Both panels edit the very same orders. Selection and camera focus are UI
// state and must never be enough to change a rider's instruction.
export type CxControls = { manual: boolean; choices: Choices };
export const cxPlanKey = (teamId: string, raceId: string) => "cx:plan:" + teamId + ":" + raceId;

const effort = { manage: 80, pull: 85, solo: 90, follow: 80, protect: 74 };
export const cxSprintStart = CX_TICKS - CX_SPRINT_TICKS;

export function quickOrder(current: Choices, id: string, tick: number, action: Continuous | null, target?: string): Choices {
  if (!action) return choose(current, id, tick, null);
  const next = choose(current, id, tick, action, effort[action], target);
  // A short effort is specific to this rider. All assisted steady orders
  // release to the AI for its reserve-aware sprint. Manual orders have no timer.
  const short = action === "pull" || action === "solo";
  next[id].assistUntil = short ? Math.min(tick + CX_SECTOR_TICKS, cxSprintStart) : cxSprintStart;
  return next;
}

export function updateControls(state: CxState, teamId: string, controls: CxControls): CxControls {
  const choices = reconcileChoices(state, teamId, controls.choices);
  return choices === controls.choices ? controls : { ...controls, choices };
}

export function restoreControls(state: CxState, teamId: string, pending?: CxOrders, saved?: string | null): CxControls {
  if (saved) {
    try {
      const data = JSON.parse(saved);
      if (typeof data?.manual === "boolean" && data.choices) {
        return { manual: data.manual, choices: restoreChoices(state, teamId, pending, JSON.stringify(data.choices)) };
      }
    } catch { /* Let the normal order recovery handle partial storage. */ }
  }
  // Recover legacy individual settings and any commands already sent from
  // another device. A former team preset must never assign a rider by default.
  const choices = restoreChoices(state, teamId, pending, saved);
  return { manual: Object.keys(choices).length > 0, choices };
}
