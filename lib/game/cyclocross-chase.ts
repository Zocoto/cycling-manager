import { cxGroups } from "./cyclocross-groups";
import type { CxParticipant } from "./cyclocross-tactics";
import { CX_SECTOR_TICKS, CX_TICKS, type CxOrders, type CxState } from "./cyclocross-types";

export const CX_RELAY_MIN_EFFORT = 50;

// Race position alone is a poor proxy for a team's best finisher. Look at
// today's ground and the rider's ability to finish after a sustained chase.
function contender(p: CxParticipant) {
  return 0.60 * p.score + 0.15 * p.rider.sprint + 0.10 * p.rider.acceleration
    + 0.10 * p.rider.endurance + 0.05 * p.rider.resistance;
}

function legs(p: CxParticipant, left: number) {
  const spare = p.previous.energy - 0.75 * left;
  return p.score + 0.3 * (p.rider.resistance - 75) + 0.65 * Math.min(20, spare)
    - (p.previous.action === "pull" ? 6 : 0);
}

// Plan one representative per interested team, using the last closed frame.
// Orders of opponents, even those received earlier in the same window, must
// have no bearing on the decision. A visible turn can draw others in midway.
export function planChase(state: CxState, field: CxParticipant[], orders: CxOrders) {
  const chase = new Map<string, number>();
  const { tick } = state;
  const phase = tick % CX_SECTOR_TICKS;
  if (phase !== 0 && phase !== CX_SECTOR_TICKS / 2) return chase;
  const groups = cxGroups(state.standings);
  if (groups.length < 2) return chase;
  const left = CX_TICKS - tick;
  const narrow = Math.floor(tick / CX_SECTOR_TICKS) % 4;
  const technical = narrow === 1 || narrow === 2;
  const strongest = Math.max(...field.map(contender));
  const lead = groups[0];
  const danger = Math.max(...field.slice(0, lead.members.length).map(contender));
  const ahead = new Set<string>();
  let start = 0;
  for (const group of groups) {
    const pack = field.slice(start, start + group.members.length);
    start += pack.length;
    const teams = new Map<string, CxParticipant[]>();
    for (const p of pack) {
      const team = p.rider.teamId;
      if (!ahead.has(team)) {
        const mates = teams.get(team) ?? [];
        mates.push(p);
        teams.set(team, mates);
      }
    }
    for (const p of pack) ahead.add(p.rider.teamId);
    if (!group.index || pack.length < 2) continue;
    const gap = group.gap;
    const drift = pack[0].previous.gapDelta ?? 0;
    const current = pack.filter(p => p.previous.action === "pull" && p.previous.effort >= CX_RELAY_MIN_EFFORT);
    const urgent = left <= 24 || gap >= 4 || drift > 0.35;
    // Don't burn the team to close a handful of metres that are already
    // disappearing, or to catch a leader impossibly far down the course.
    if (gap > 3 + 0.9 * left || (gap < 1.8 && drift < 0 && !urgent)) continue;
    for (const [team, mates] of teams) {
      const partner = current.some(q => q.rider.teamId !== team);
      if (phase && (!partner || current.some(q => q.rider.teamId === team))) continue;
      const leader = mates.reduce((a, b) => contender(a) >= contender(b) ? a : b);
      const favourite = contender(leader) >= strongest - 4;
      const threatened = danger >= strongest - 5 || lead.members.length <= 4;
      if (!urgent && !partner && !(threatened && (favourite || gap >= 2))) continue;
      if (!favourite && !partner && !urgent && technical) continue;
      // The DS can lead the chase personally. Don't duplicate that work
      // or overrule a direct instruction, a pending jump or a rider in trouble.
      if (mates.some(p => orders[p.rider.id]?.action === "pull")) continue;
      const possible = mates.filter(p => {
        const { previous, rider } = p;
        const job = state.tactics?.[rider.id]?.ai;
        return !orders[rider.id] && !previous.attacking && !previous.dropping &&
          previous.energy > Math.max(6, left * 0.64) &&
          job?.action !== "attack" && job?.action !== "respond";
      });
      const helpers = possible.filter(p => p !== leader);
      const worker = helpers.length ? helpers.reduce((a, b) => legs(a, left) >= legs(b, left) ? a : b) : possible[0];
      if (!worker || (worker === leader && !urgent && !partner && !favourite)) continue;
      if (worker === leader && pack.some(q => q.previous.attacking)) continue;
      // In an open section a well-organised chase can push harder. Keep
      // something for the finish, especially if the contender has to work.
      const margin = worker.previous.energy - left * 0.8;
      const pressure = (urgent ? 4 : 0) + (favourite ? 2 : 0) + (partner ? 2 : 0);
      const pace = (technical ? 73 : 78) + pressure + Math.min(4, Math.round(margin / 3))
        - (worker === leader ? 3 : 0);
      chase.set(worker.rider.id, Math.max(64, Math.min(91, pace)));
    }
  }
  return chase;
}
