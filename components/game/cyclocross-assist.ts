import { cxCourseFit } from "@/lib/game/cyclocross-engine";
import { cxSameGroup } from "@/lib/game/cyclocross-groups";
import {
  CX_SECTOR_TICKS, CX_SPRINT_TICKS, CX_TICKS,
  type CxCourse, type CxOrders, type CxRider, type CxState,
} from "@/lib/game/cyclocross-types";
import { choose, reconcileChoices, restoreChoices, type Choices } from "./cyclocross-model";

type Move = { tick: number } & ({ action: "attack" } | { action: "respond"; targetId: string });
export type CxPlan = {
  leaderId: string;
  paceUntil?: number;
  move?: Move;
};
export type CxControls = { manual: Choices } | { plan: CxPlan | null }; // null = full AI

export const cxPlanKey = (teamId: string, raceId: string) => "cx:plan:" + teamId + ":" + raceId;

export function suggestedLeader(course: CxCourse, own: CxRider[]) {
  return own.map(r => ({ rider: r, fit: cxCourseFit(course, r) })).sort((a, b) => b.fit - a.fit)[0].rider;
}

// Keep one decision per team, never a frozen list of 4 percentages. Only an
// eligible helper in the current group can take over, even on a late reconnect.
export function situation(state: CxState, teamId: string, leaderId: string) {
  const { tick, standings, riders } = state;
  const leader = standings.find(s => s.id === leaderId)!;
  const own = new Set(riders.filter(r => r.teamId === teamId).map(r => r.id));
  const pack = standings.filter(s => cxSameGroup(s, leader));
  const helpers = pack.filter(s => s !== leader && own.has(s.id) && !s.dropping && !s.attacking && s.energy > 10);
  // Keep the wheel until the helper needs to rest. A small hysteresis
  // avoids changing the shield on every frame.
  const score = (s: typeof leader) => s.energy + (leader.protectedBy === s.id ? 9 : 0);
  const helper = helpers.sort((a, b) => score(b) - score(a))[0];
  const attack = pack.find(s => !own.has(s.id) && s.attacking);
  const left = CX_TICKS - tick;
  const reserve = leader.kick ?? leader.energy;
  const finishing = left <= CX_SECTOR_TICKS;
  const canMove = !leader.attacking && !leader.dropping && !finishing && reserve >= (attack ? 15 : 23);
  return { leader, helper, attack, left, reserve, finishing, behind: !pack.includes(standings[0]),
    canPush: !finishing && !leader.dropping && !leader.attacking && leader.energy > (helper ? 6 : 16),
    canRespond: canMove && !!attack,
    // A move requested in the penultimate sector would replace the finish sprint.
    canLaunch: canMove && left > 2 * CX_SECTOR_TICKS && pack.some(s => !own.has(s.id)) };
}

export function updateControls(state: CxState, teamId: string, controls: CxControls): CxControls {
  if ("manual" in controls) {
    const manual = reconcileChoices(state, teamId, controls.manual);
    return manual === controls.manual ? controls : { manual };
  }
  const { plan } = controls;
  if (!plan) return controls;
  const { tick } = state;
  const { leaderId, paceUntil, move } = plan;
  if (!state.riders.some(r => r.teamId === teamId && r.id === leaderId) || tick >= CX_TICKS) return { plan: null };
  if (!paceUntil && !move) return controls;
  const here = situation(state, teamId, leaderId);
  if (move && Number.isInteger(move.tick) && move.tick >= 0 && move.tick <= tick &&
      Math.floor(move.tick / CX_SECTOR_TICKS) === Math.floor(tick / CX_SECTOR_TICKS) &&
      (move.action === "attack" ? here.canLaunch :
        move.action === "respond" && here.canRespond && here.attack?.id === move.targetId)) return controls;
  if (!move && paceUntil && Number.isInteger(paceUntil) && tick < paceUntil &&
      paceUntil <= tick + CX_SECTOR_TICKS && here.canPush) return controls;
  return { plan: { leaderId } };
}

export function restoreControls(state: CxState, teamId: string, pending?: CxOrders, saved?: string | null): CxControls {
  if (saved) {
    try {
      const data = JSON.parse(saved);
      if (typeof data?.plan?.leaderId === "string") {
        return updateControls(state, teamId, { plan: data.plan });
      }
    } catch { /* Let the normal order recovery handle partial storage. */ }
  }
  // Old tabs and a DS reconnecting from another device can have individual orders.
  const manual = restoreChoices(state, teamId, pending, saved);
  return Object.keys(manual).length ? { manual } : { plan: null };
}

// Called from both the ordinary five-second loop and the solo sector shortcut.
export function assistedChoices(state: CxState, teamId: string, controls: CxControls): Choices {
  const current = updateControls(state, teamId, controls);
  if ("manual" in current) return current.manual;
  const plan = current.plan;
  if (!plan) return {};
  const { leaderId, move, paceUntil } = plan;
  const { tick } = state;
  const { leader, helper, left, reserve, behind } = situation(state, teamId, leaderId);
  const sprint = left <= CX_SPRINT_TICKS;
  const push = !!paceUntil;
  const margin = leader.energy - 0.72 * left;
  const hold = leader.dropping ? 93 : left <= CX_SECTOR_TICKS ? 91 :
    push || move || leader.attacking ? 86 : margin < 5 ? 74 : 80;
  let choices = choose({}, leaderId, tick, "manage", hold);
  if (sprint) {
    // Budget the last two accelerations together. Keep the final kick
    // intact when the rider has enough reserve for only one burst.
    if (left === 1 || (left === 2 && reserve >= 30)) {
      choices = choose(choices, leaderId, tick, "sprint", left === 1 ? 100 : reserve >= 45 ? 85 : 65);
    }
    return choices;
  }
  if (move) choices = choose(choices, leaderId, tick, move.action, move.action === "attack" ? 94 : 90,
    move.action === "respond" ? move.targetId : undefined);
  const finalPull = left <= CX_SECTOR_TICKS;
  if (helper) {
    const pull = !leader.dropping && (push || finalPull);
    choices = choose(choices, helper.id, tick, pull ? "pull" : "protect",
      pull ? 94 : leader.dropping ? 88 : 74, pull ? undefined : leaderId);
  } else if (!move && !leader.attacking && !leader.dropping && (push || (finalPull && behind && reserve > 20))) {
    choices = choose(choices, leaderId, tick, "solo", 90);
  }
  return choices;
}
