import { planChase } from "./cyclocross-chase";
import { cxGroups, cxSameGroup, CX_SPLIT } from "./cyclocross-groups";
import { cxAffinity } from "./cyclocross-terrain";
import {
  CX_LAP_TICKS, CX_OPENING_TICKS, CX_SECTOR_TICKS, CX_SPRINT_TICKS, CX_TICKS,
  type CxCommand, type CxOrders, type CxRider, type CxStanding, type CxState, type CxTactic,
} from "./cyclocross-types";

export interface CxParticipant {
  rider: CxRider;
  previous: CxStanding;
  rank: number;
  score: number;
  skill: number;
  local: number;
  seed: number;
}

const hold = (effort: number): CxCommand => ({ action: "manage", effort });
const together = (a: CxParticipant, b: CxParticipant) => cxSameGroup(a.previous, b.previous);

// Choose a job from the last closed frame, then keep it for the sector.
// Distinct team roles and the rider's id break ties deterministically.
function sectorAi(p: CxParticipant, field: CxParticipant[], tick: number): CxCommand {
  const { previous, rider, seed } = p;
  const left = CX_TICKS - tick;
  const margin = previous.energy - 0.84 * left;
  const effort = Math.max(58, Math.min(83, Math.round(74 + margin * 0.4)));
  const pack = field.filter(q => together(p, q));
  const team = pack.filter(q => q.rider.teamId === rider.teamId);
  const ahead = field.some(q => q.rider.teamId === rider.teamId && q.rank < p.rank && !together(p, q));
  const rivals = pack.filter(q => q.rider.teamId !== rider.teamId);
  const sector = Math.floor(tick / CX_SECTOR_TICKS);
  const reserve = previous.kick ?? previous.energy;
  if (previous.dropping && previous.energy > 5) return hold(86);
  if (ahead) return rivals.length ? { action: "follow", effort, targetId: rivals[0].rider.id } : hold(effort);
  if (left <= CX_SECTOR_TICKS) return { action: "pull", effort: previous.energy > 14 ? 91 : 68 };
  if (previous.attacking) return hold(80);
  if (margin < -4) return hold(effort);
  const leader = team[0];
  const attack = rivals.find(q => q.previous.attacking);
  if (attack && !team.some(q => q.previous.attacking) && leader === p && reserve > 16 && margin > 0) {
    return { action: "respond", targetId: attack.rider.id, effort: 88, base: { action: "manage", effort: 80 } };
  }
  if (sector > 0 && rivals.length && leader === p && reserve > 22 && margin > 4 &&
      p.local >= -2 && (sector + seed) % 4 === 0) {
    return { action: "attack", effort: 90, base: { action: "manage", effort: 82 } };
  }
  if (pack.length === 1) return margin > 4 ? { action: "solo", effort } : hold(effort);
  const helper = team.length > 1 ? team[1 + sector % (team.length - 1)] : leader;
  if (p === helper && margin > 2 && !leader.previous.attacking) {
    if (together(p, field[0]) && sector % 4 === 0 && (seed + sector) % 3 === 0) return { action: "pull", effort };
    if (leader !== p) return { action: "protect", effort: 73, targetId: leader.rider.id };
  }
  if (rivals.length && p !== leader && (sector + seed) % 3 === 0) {
    return { action: "follow", effort, targetId: rivals[0].rider.id };
  }
  return hold(effort);
}

export type CxTactics = Record<string, CxTactic>;

// V4. The fastest rider on this particular bend is often the helper.
// Prefer a stable finisher for the course, unless their legs are gone.
function finisher(state: CxState, p: CxParticipant) {
  const { rider, previous } = p;
  const tired = Math.max(0, (CX_TICKS - state.tick) * 0.72 + 12 - previous.energy);
  return cxAffinity(state.course, rider) * 0.65 + rider.sprint * 0.2 +
    rider.endurance * 0.1 + rider.resistance * 0.05 - tired * 0.5;
}

// Keep a normal wheel plus a finishing reserve in the budget. Recheck
// expensive jobs every five seconds, even if the sector hasn't ended.
function assistedOrder(state: CxState, p: CxParticipant, field: CxParticipant[],
  orders: CxOrders, chase: Map<string, number>, guards: CxParticipant[]): CxCommand {
  const { rider, previous } = p;
  const { tick } = state;
  const before = state.tactics?.[rider.id];
  const left = CX_TICKS - tick;
  const reserve = previous.kick ?? previous.energy;
  const spare = previous.energy - (left - 1) * 0.72 - 16;
  const cruise = Math.max(64, Math.min(80, Math.round(74 + spare * 0.4)));
  if (left === 1 && reserve >= 6) return { action: "sprint", effort: 100 };
  if (left === 2 && reserve >= 36) return { action: "sprint", effort: 70 };
  if (previous.dropping) return hold(90);
  if (previous.attacking) return hold(80);
  if (left <= CX_SPRINT_TICKS) return hold(previous.energy > 8 ? 90 : cruise);

  // An explicit guard designates the DS's leader. Check this before
  // committing a hidden attack, not only when applying the helper's wheel.
  const opening = tick < CX_OPENING_TICKS;
  const position = opening || left <= CX_SECTOR_TICKS ? 80 : cruise;
  if (guards.some(q => orders[q.rider.id].targetId === rider.id &&
    q.rider.teamId === rider.teamId && together(p, q))) return hold(position);

  const pace = chase.get(rider.id);
  const old = before?.ai;
  const pulling = !!pace || old?.action === "pull";
  if (pulling && (spare < 2 || (before?.chase && together(p, field[0])) || field.some(q =>
    q.rank < p.rank && q.rider.teamId === rider.teamId && !together(p, q)))) return hold(cruise);
  if (pace) return { action: "pull", effort: pace };
  if (old) {
    if (old.action === "protect" && (!old.targetId || spare < 1 || chase.has(old.targetId) ||
        orders[old.targetId]?.action === "pull")) return hold(cruise);
    if (old.targetId && !field.some(q => q.rider.id === old.targetId && together(p, q))) return hold(cruise);
    return old;
  }

  const pack = field.filter(q => together(p, q));
  const mates = pack.filter(q => q.rider.teamId === rider.teamId);
  const rivals = pack.filter(q => q.rider.teamId !== rider.teamId);
  const ahead = field.some(q => q.rider.teamId === rider.teamId && q.rank < p.rank && !together(p, q));
  const leader = mates.reduce((a, b) => finisher(state, a) >= finisher(state, b) ? a : b);
  const sector = Math.floor(tick / CX_SECTOR_TICKS);
  if (ahead) return hold(position);
  if (p === leader) {
    // Cover a real move, but don't initiate a break in the opening minute,
    // respond to a team-mate, or stack bursts until the rider is exhausted.
    const threat = rivals.find(q => q.previous.attacking);
    if (mates.some(q => q.previous.attacking || orders[q.rider.id]?.action === "attack" ||
      orders[q.rider.id]?.action === "respond")) return hold(position);
    // On poor ground, a sheltered favourite can wait for a team pursuit.
    // An isolated rider cannot rely on that help.
    const cover = opening || !previous.protectedBy || p.local >= 0 || left <= CX_LAP_TICKS;
    if (threat && cover && left > CX_SECTOR_TICKS && spare >= 4 && reserve >= 24) {
      return { action: "respond", targetId: threat.rider.id, effort: 88, base: { action: "manage", effort: 80 } };
    }
    if (!opening && !threat && left > 2 * CX_SECTOR_TICKS && rivals.length &&
        spare > 9 && reserve >= 30 && p.local >= -1 && (sector + p.seed) % 7 === 0) {
      return { action: "attack", effort: 90, base: { action: "manage", effort: 82 } };
    }
    return hold(position);
  }

  // Share the work between available helpers. A DS who assigned a job
  // keeps it, and nobody is asked to shelter the rider doing the chasing.
  const helper = mates.filter(q => q !== leader && !orders[q.rider.id] &&
    !q.previous.attacking && !q.previous.dropping && !chase.has(q.rider.id))
    .sort((a, b) => b.previous.energy - a.previous.energy)[0];
  if (helper === p && spare > 2 && !leader.previous.attacking &&
      !chase.has(leader.rider.id) && orders[leader.rider.id]?.action !== "pull" &&
      !mates.some(q => orders[q.rider.id]?.action === "protect")) {
    return { action: "protect", effort: 74, targetId: leader.rider.id };
  }
  return hold(position);
}

// Sealed intentions stay private. At a sector boundary announce the attack,
// then resolve it and the named responses together at the *next* boundary.
// The usual command runs meanwhile. Never charge for a preparation.
export function sectorOrders(state: CxState, field: CxParticipant[], orders: CxOrders, boundary: boolean) {
  const resolved: CxOrders = {};
  const tactics: CxTactics = {};
  const { tick } = state;
  const chase = planChase(state, field, orders);
  const guards = state.rules === 4 ? field.filter(p => {
    const cmd = orders[p.rider.id];
    return cmd?.action === "protect" && cmd.effort >= 40;
  }) : [];
  for (const p of field) {
    const { id } = p.rider;
    const before = state.tactics?.[id];
    const memory: CxTactic = {};
    tactics[id] = memory;
    let cmd = orders[id];
    if (!cmd && state.rules === 4) {
      cmd = assistedOrder(state, p, field, orders, chase, guards);
      if (!boundary) {
        memory.ai = cmd;
        if (cmd.action === "pull") memory.chase = true;
      }
    } else if (!cmd) {
      const effort = chase.get(id);
      const screened = before?.ai?.action === "pull" && field.some(q => q.rank < p.rank && q.rider.teamId === p.rider.teamId && !together(p, q));
      const stop = (before?.chase && together(p, field[0])) || screened;
      const job: CxCommand = stop ? hold(74) : effort ? { action: "pull", effort } :
        before?.ai ?? sectorAi(p, field, tick);
      if (!boundary && !stop && (effort || before?.chase)) memory.chase = true;
      const valid = !job.targetId || field.some(q => q.rider.id === job.targetId && together(p, q));
      // The first team-mate on the road can be the designated worker.
      // Don't spend the finisher's energy sheltering that worker.
      const protectingWorker = job.action === "protect" && job.targetId &&
        (chase.has(job.targetId) || orders[job.targetId]?.action === "pull");
      cmd = !valid || protectingWorker ? hold(74) : job;
      if (tick === CX_TICKS - 1 && p.previous.energy > 6) cmd = { action: "sprint", effort: 100 };
      if (!boundary) memory.ai = cmd;
    }
    const waiting = cmd.action === "attack" || cmd.action === "respond";
    let action = waiting ? cmd.base ?? hold(80) : cmd;
    if (p.previous.attacking && before?.attackPower) {
      if (boundary) action = { action: "attack", effort: before.attackPower };
      else memory.attackPower = before.attackPower;
    } else if (boundary && cmd.action === "attack" && cmd.effort > 0 && tick + 1 < CX_TICKS) {
      memory.attackPower = cmd.effort;
    } else if (boundary && cmd.action === "respond" && field.some(q =>
      q.rider.id === cmd.targetId && q.previous.attacking && together(p, q))) {
      action = cmd;
    }
    resolved[id] = action;
  }
  return { resolved, tactics };
}

// Estimate loss of contact against the working group, never against a rider
// making a break. A threatened rider slips to the back for one full sector.
// Keeping contact still takes work: a low slider cannot grant free drafting.
export function manageContact(state: CxState, field: CxParticipant[], rows: CxStanding[],
  tactics: CxTactics, targets: (CxParticipant | undefined)[], boundary: boolean) {
  const { tick } = state;
  const finishing = tick >= CX_TICKS - CX_SPRINT_TICKS;
  const ranks = new Map(field.map(p => [p.rider.id, p.rank]));
  for (const pack of cxGroups(state.standings)) {
    const regular = pack.members.map(r => ranks.get(r.id)!).filter(i => {
      const { action } = rows[i];
      const target = targets[i];
      return action !== "attack" && action !== "respond" && action !== "solo" && action !== "sprint" &&
        !(action === "follow" && target && rows[target.rank].action === "attack");
    });
    if (regular.length < 2) continue;
    const head = regular.reduce((i, j) => rows[i].time <= rows[j].time ? i : j);
    const relay = regular.reduce((n, i) => rows[i].action === "pull" ? Math.max(n, rows[i].effort) : n, 0);
    // A token turn at the rear must not lower the threshold for everyone.
    const pace = Math.max(relay, Math.min(80, rows[head].effort));
    const front = rows[head].time;
    for (const i of regular) {
      const row = rows[i];
      const p = field[i];
      if (i === head || row.energy < 0.1) continue;
      const before = state.tactics?.[row.id];
      if (finishing && !before?.warningUntil) continue;
      const next = tactics[row.id];
      const gap = row.time - front;
      const delta = gap - (p.previous.time - field[head].previous.time);
      const required = Math.min(90, Math.max(0, pace - (relay === pace ? 18 : 22) +
        Math.max(-6, Math.min(12, (field[head].score - p.score) * 0.8))));
      const strained = row.effort < required || (gap > 1.15 && delta > 0.3 && row.effort < Math.min(75, required + 3));
      const deadline = before?.warningUntil;
      if (strained && deadline && tick + 1 >= deadline) {
        row.time = Math.max(row.time, front + CX_SPLIT + 0.25);
        continue;
      }
      if (strained) {
        next.risk = (before?.risk ?? 0) + 1;
        if (deadline) next.warningUntil = deadline;
        else if (boundary && (next.risk >= 2 || row.effort + 20 < required || gap > 1.15)) {
          next.warningUntil = tick + 1 + CX_SECTOR_TICKS;
        }
      }
      if (next.warningUntil) {
        row.dropping = true;
        row.time = Math.max(row.time, front + 1.15);
      }
      if (gap > 1.15 || row.dropping) {
        // Pay for the residual effort of holding a wheel. Restore neither
        // reserve nor energy by repeatedly alternating 5% and full effort.
        const cost = Math.max(0, 0.55 * (required / 70) ** 2.25 - (p.previous.energy - row.energy));
        row.energy = Math.max(0, row.energy - cost);
        row.kick = Math.min(row.kick ?? row.energy, row.energy);
        row.time = Math.min(row.time, front + (row.dropping ? 1.23 : 1.08));
      }
      // Wind up in the bunch before the jump. A deliberate low hold still
      // loses places and a marked rider cannot pass the leaders for free.
      if (p.previous.attacking && row.action === "manage" && !strained && row.effort >= 70) {
        row.time -= Math.min(Math.max(0, row.time - front - 0.08), 0.1 + (row.effort - 70) * 0.005);
      }
    }
  }
}

export function announceMoves(standings: CxStanding[], tactics: CxTactics, tick: number) {
  for (const row of standings) {
    const memory = tactics[row.id];
    if (memory.attackPower && !row.dropping && (row.kick ?? row.energy) >= 6 && row.energy > 0) row.attacking = true;
    else delete memory.attackPower;
    if (tick === CX_TICKS) {
      delete row.attacking;
      delete row.dropping;
    }
  }
}
