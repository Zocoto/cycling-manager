import { CX_RELAY_MIN_EFFORT } from "./cyclocross-chase";
import { CX_CONTACT, CX_SPLIT, cxGroups, cxSameGroup } from "./cyclocross-groups";
import { announceMoves, manageContact, sectorOrders, type CxParticipant as Participant } from "./cyclocross-tactics";
import { cxAbility, cxTerrain } from "./cyclocross-terrain";
import {
  CX_SECTOR_TICKS,
  CX_SPRINT_TICKS,
  CX_TICK_MS,
  CX_TICKS,
  type CxAction,
  type CxCommand,
  type CxCourse,
  type CxOrders,
  type CxRider,
  type CxStanding,
  type CxState,
} from "./cyclocross-types";

const SECTORS = ["prairie", "bourbier", "talus", "relances"] as const;
export { CX_RELAY_MIN_EFFORT };
const POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
const COST_AT_70: Record<CxAction, number> = {
  manage: 0.55, place: 1.25, pull: 1.35, solo: 1.53, attack: 5.75, follow: 0.55, protect: 1.13, launch: 3.25,
  respond: 3.8, sprint: 6.25,
};

export function cxPoints(place: number): number {
  return POINTS[place - 1] ?? 0;
}

function accelerates(action: CxAction) {
  return action === "attack" || action === "respond" || action === "sprint" || action === "launch";
}

function intensity(action: CxAction, effort: number) {
  if (accelerates(action)) return 1;
  return Math.max(action === "pull" || action === "solo" ? 0.5 : 0, Math.min(1, (effort - 70) / 25));
}

export function energyCost(action: CxAction, effort: number, rider?: CxRider, previous?: CxStanding, tick = 0) {
  const duration = tick / (CX_TICKS - 1);
  const repeat = previous ? intensity(previous.action, previous.effort) : 0;
  const endurance = 1 + (75 - (rider?.endurance ?? 75)) * (0.003 + 0.0045 * duration);
  const exertion = intensity(action, effort) * (1 + 0.25 * repeat);
  const resistance = 1 + (75 - (rider?.resistance ?? 75)) * 0.0065 * exertion;
  return COST_AT_70[action] * (effort / 70) ** 2.25 * endurance * resistance;
}

// Bursts use a short-term reserve as well as overall energy. A quiet wheel
// lets the rider recover it, but a tired rider cannot refill above energy.
function kickCost(action: CxAction, effort: number) {
  const max = action === "attack" ? 36 : action === "sprint" ? 30 : action === "respond" ? 24 : 0;
  return max * (effort / 100) ** 2;
}

function recoverKick(pos: CxStanding, action: CxAction, effort: number, energy: number, resistance: number) {
  const spent = kickCost(action, effort);
  const exertion = Math.max(0, effort - 80) * 0.13;
  const recovery = action === "pull" || action === "solo" ? -1.5 : action === "protect" ? -0.5 : action === "follow" ? 4 : 3;
  // RES helps repeat accelerations when resting. It cannot turn a relay
  // into recovery or reduce the immediate cost of using the reserve.
  const refill = recovery > 0 ? Math.max(-1.5, (resistance - 75) * 0.045) : 0;
  const change = spent ? -spent : recovery + refill - exertion;
  return Math.max(0, Math.min(energy, (pos.kick ?? pos.energy) + change));
}

// A possible slipstream discount is not guaranteed when committing an order.
export function cxMaxEffort(action: CxAction, energy: number, rider?: CxRider, previous?: CxStanding, tick = 0): number {
  const reserve = previous?.kick ?? energy;
  if (kickCost(action, 100) && reserve < 6) return 0;
  const allowed = (effort: number) => energyCost(action, effort, rider, previous, tick) <= energy
    && kickCost(action, effort) <= reserve;
  if (allowed(100)) return 100;
  let low = 0;
  let high = 100;
  while (low + 1 < high) {
    const effort = Math.floor((low + high) / 2);
    if (allowed(effort)) low = effort;
    else high = effort;
  }
  return low;
}

export { cxAffinity } from "./cyclocross-terrain";

// Average the same passages the simulation uses, including both sides
// of the hill. Registration and the solo mode use this to sort the roster.
export function cxCourseFit(course: CxCourse, rider: CxRider) {
  let total = 0;
  for (let tick = 0; tick < CX_TICKS;) {
    const terrain = cxTerrain(course, tick);
    total += cxAbility(rider, course, terrain).score * (terrain.nextTick - tick);
    tick = terrain.nextTick;
  }
  return total / CX_TICKS;
}

export function createCxState(course: CxCourse, riders: CxRider[], rules: CxState["rules"] = 3): CxState {
  const grid = [...riders].sort((a, b) => b.rel - a.rel || b.ter - a.ter || (a.id === b.id ? 0 : a.id < b.id ? -1 : 1));
  return {
    course, rules,
    tick: 0,
    riders: riders.map((r) => ({ ...r })),
    standings: grid.map(({ id }) => ({
      id, time: 0, energy: 100, kick: 100, mud: 0, action: "manage", effort: 0,
      placed: false, prepared: false, burst: false, group: 0, gapDelta: 0,
    })),
    news: "Départ dans la prairie. Placez vos coureurs avant le bourbier.",
  };
}

function together(a: Participant, b: Participant) {
  return cxSameGroup(a.previous, b.previous);
}

const supports = (action: CxAction) => action === "protect" || action === "launch";
const calm = (effort: number): CxCommand => ({ action: "manage", effort: Math.min(70, effort) });

// The AI only knows the previous positions. Chase in turns and avoid taking
// rivals back to a teammate who has made the break.
function legacyAi(p: Participant, field: Participant[], tick: number, sector: number): CxCommand {
  const remaining = CX_TICKS - tick;
  const { energy, burst } = p.previous;
  const budget = energy - 0.86 * remaining;
  const effort = Math.max(50, Math.min(92, Math.round(74 + budget * 0.55)));
  const pack = field.filter(q => together(p, q));
  const partner = field.find(q => q !== p && q.rider.teamId === p.rider.teamId);
  const ahead = partner && partner.rank < p.rank;
  const rival = pack.find(q => q.rider.teamId !== p.rider.teamId);
  const behind = !together(p, field[0]);
  const open = sector === 0 || sector === 3;
  if (remaining === 1 && energy > 6) return { action: "sprint", effort: 100 };
  if (remaining === 2 && ahead && together(p, partner) && energy > 5) return { action: "pull", effort: 85 };
  // Keep the all-out lead-in to one turn before the sprint. Going flat out
  // from the start of the longer sector would exhaust the AI before the line.
  if (remaining <= CX_SPRINT_TICKS + 1) return { action: "pull", effort: energy > 9 ? 98 : 65 };
  if (budget < -2) return { action: "manage", effort };
  if (behind && ahead && !together(p, partner)) {
    return rival ? { action: "follow", effort, targetId: rival.rider.id } : { action: "manage", effort };
  }
  if (sector < 2 && tick % CX_SECTOR_TICKS === CX_SECTOR_TICKS / 2 && pack.indexOf(p) >= 2 && rival) {
    return { action: "manage", effort: 83 };
  }
  if (ahead && together(p, partner) && sector === 0 && tick % CX_SECTOR_TICKS === 0) {
    return { action: "protect", effort: 72, targetId: partner.rider.id };
  }
  if (tick >= 2 && !burst && (p.previous.kick ?? 0) > 18 && rival && budget > 5 && p.local >= -1 && (tick + p.seed) % 13 === 0) {
    return { action: "attack", effort: Math.min(92, effort + 5) };
  }
  if (open && behind && pack[tick % pack.length] === p) return { action: "pull", effort };
  if (rival && budget > 3 && (tick + p.seed) % 3 === 0) return { action: "follow", effort, targetId: rival.rider.id };
  return { action: "manage", effort };
}

function affordable(p: Participant, command: CxCommand, tick: number): CxCommand {
  const { energy, burst } = p.previous;
  const blocked = (command.action === "attack" && burst)
    || (kickCost(command.action, 100) > 0 && (p.previous.kick ?? energy) < 6);
  const action = blocked ? "manage" : command.action;
  const requested = action === command.action ? command.effort : 70;
  const effort = Math.max(0, Math.min(Math.round(requested), cxMaxEffort(action, energy, p.rider, p.previous, tick)));
  return { ...command, action: effort > 0 ? action : "manage", effort };
}

// Give a single helper the job of sheltering a specific teammate. Explicit
// choices take priority over automatic help. A conflicting pair cannot tow
// each other and a rider cannot be shielded through their own breakaway.
function planTick(field: Participant[], orders: CxOrders, tick: number, sector: number, rules: CxState["rules"], resolved?: CxOrders) {
  const intent = field.map(p => resolved?.[p.rider.id] ?? orders[p.rider.id] ?? legacyAi(p, field, tick, sector));
  const targets = field.map((p, i) => {
    const cmd = intent[i];
    if (!cmd.targetId) {
      // Only legacy support orders for a duo can omit the target.
      if (!supports(cmd.action)) return undefined;
      const allies = field.filter(q => q !== p && q.rider.teamId === p.rider.teamId);
      return allies.length === 1 && together(p, allies[0]) ? allies[0] : undefined;
    }
    return field.find(q => q !== p && q.rider.id === cmd.targetId && together(p, q));
  });
  const commands = field.map((p, i) => {
    const cmd = intent[i];
    // V4 already accounted for the guard when choosing the rider's job.
    // A flat 70% cap here would also prevent rescuing a rider in trouble.
    if (rules !== 4 && !orders[p.rider.id] && tick < CX_TICKS - CX_SPRINT_TICKS && !(resolved && cmd.action === "attack")) {
      const assigned = field.some(q => targets[q.rank] === p && q.rider.teamId === p.rider.teamId
        && orders[q.rider.id]?.action === "protect" && intent[q.rank].effort >= 40);
      if (assigned) return affordable(p, calm(cmd.effort), tick);
    }
    if (cmd.action === "follow" && (!targets[i] || cmd.effort < 30)) return affordable(p, calm(cmd.effort), tick);
    if (supports(cmd.action) && targets[i]?.rider.teamId !== p.rider.teamId) return affordable(p, calm(cmd.effort), tick);
    return affordable(p, cmd, tick);
  });

  // V2 responded to the strongest move. In V3 never swap the named attacker,
  // even when a stronger rival goes or the chosen rider runs out of energy.
  const attacks = field.filter(p => commands[p.rank].action === "attack")
    .sort((a, b) => commands[b.rank].effort - commands[a.rank].effort || a.rank - b.rank);
  for (const p of field) {
    const i = p.rank;
    if (commands[i].action === "respond") {
      targets[i] = attacks.find(q => together(p, q) && (!resolved || q === targets[i]));
      if (!targets[i]) commands[i] = affordable(p, calm(commands[i].effort), tick);
    }
    const target = targets[i];
    if (commands[i].action === "follow" && target && commands[target.rank].action === "attack") {
      const effort = Math.min(commands[i].effort, cxMaxEffort("respond", p.previous.energy, p.rider, p.previous, tick));
      commands[i] = effort >= 30 ? { ...commands[i], effort } : affordable(p, calm(70), tick);
    }
  }

  const helpers = new Map<number, Participant>();
  const support = field.filter(p => supports(commands[p.rank].action)).sort((a, b) =>
    Number(!!orders[b.rider.id]) - Number(!!orders[a.rider.id]) ||
    commands[b.rank].effort - commands[a.rank].effort || a.rank - b.rank);
  const original = commands.slice();
  for (const p of support) {
    const i = p.rank;
    const mate = targets[i]!;
    const cmd = commands[i], other = original[mate.rank];
    const leavesWheel = ["attack", "respond", "sprint", "solo"].includes(other.action)
      || (other.action === "follow" && targets[mate.rank] !== p);
    if (helpers.has(mate.rank) || supports(other.action) ||
        (cmd.action === "protect" && (leavesWheel || cmd.effort < 40))) {
      commands[i] = affordable(p, calm(cmd.effort), tick);
    } else helpers.set(mate.rank, p);
  }
  return { commands, targets, helpers };
}

const ms = (n: number) => Math.round(n * 1000) / 1000;

function positionGain(effort: number) {
  return Math.max(-0.15, Math.min(0.19, (effort - 70) * 0.008)) + (effort - 70) * 0.009;
}

// The prevailing speed and the rider's effort determine whether they can
// move up without pulling, stay sheltered, or lose contact on a hard relay.
function ride(p: Participant, field: Participant[], plan: ReturnType<typeof planTick>,
  tick: number, narrow: boolean, boundary: boolean): CxStanding {
  const { rank, rider, previous } = p;
  const { helpers, targets, commands } = plan;
  const partner = helpers.get(rank);
  const other = partner && commands[partner.rank];
  const target = targets[rank];
  const { action, effort } = commands[rank];
  const shelter = other?.action === "protect" ? other.effort / 100 : 0;
  const launch = other?.action === "launch" ? other.effort / 100 : 0;
  const following = (action === "follow" || action === "respond") && target ? commands[target.rank] : undefined;
  const response = following?.action === "attack";
  const pack = field.filter(q => together(p, q));
  const blockers = pack.indexOf(p);
  const traffic = narrow && !previous.placed ? Math.min(7, Math.max(0, blockers - 2)) * (1 - shelter) : 0;
  const fatigue = Math.max(0, 14 - previous.energy) * 0.042 * (1 + (75 - rider.resistance) * 0.012);
  const accelerating = action === "attack" || response || action === "launch" || action === "sprint";
  // The surface still matters at full effort. A sharp acceleration helps
  // create a gap, but a specialist can carry more speed through the mud.
  const burstSkill = action === "sprint" ? rider.sprint : rider.acceleration;
  const ground = (76 - p.score) * 0.04 + (accelerating ? (76 - burstSkill) * 0.0275 : 0);
  const variation = 0.07 * Math.sin(p.seed + 11 * tick);
  const pulls = pack.filter(q => commands[q.rank].action === "pull");
  const wheel = pulls.reduce((best, q) => q === p ? best : Math.max(best, commands[q.rank].effort / 100), 0);
  const burst = traffic > 0 ? 0.72 : 1.85;
  const pace = {
    manage: 0,
    place: 0.25,
    pull: narrow ? 0.24 : 0.46,
    solo: narrow ? 0.41 : 0.63,
    attack: burst,
    sprint: tick >= CX_TICKS - CX_SPRINT_TICKS ? 2.25 : narrow ? 0.48 : 1.18,
    respond: 0.98 * burst,
    follow: response ? 0.91 * burst : 0,
    protect: 0.02,
    launch: -0.55,
  }[action];
  const power = response ? Math.min(effort, following.effort) : effort;
  // Spend the same energy at two different points on the lap and the move
  // pays off more on the rider's preferred ground. Keep the effect bounded
  // and scale it with the move so traffic still blunts a badly placed attack.
  // Anchor the bonus to a fixed rating. Improving a different skill must
  // never make the rider worse at attacking here.
  const timing = Math.max(-0.15, Math.min(0.15, (p.skill - 75) * 0.012));
  const speed = pace * (power / 70) ** 1.5 *
    (1 + (action === "pull" || action === "solo" || action === "attack" || response || action === "sprint" ? timing : 0));
  const required = 50 + 21 * (action === "solo" ? 0 : wheel) + (narrow ? 4 : 0);
  const slack = Math.max(0, required - power);
  const shelterFactor = 1 - 0.45 * shelter;
  const draft = accelerating || action === "solo" ? 0 : wheel * (narrow ? 0.1 : 0.38) * Math.min(1, effort / 65);
  const positioning = action === "manage" && pack.length > 1
    ? positionGain(power) : (power - 70) * 0.009;
  const gain = speed + draft + positioning + 1.1 * launch;
  const elapsed = CX_TICK_MS / 1000 + ground + variation + fatigue + 0.06 * traffic
    + slack * 0.016 * shelterFactor - gain;
  const costAction = response ? "respond" : action;
  const cost = energyCost(costAction, power, rider, previous, tick) * shelterFactor;
  const energy = Math.max(0, previous.energy - cost);
  const prepared = previous.prepared || (action === "place" && effort >= 50)
    || (action === "manage" && effort >= 80) || launch >= 0.5;
  return {
    id: rider.id,
    // Keep fast finishes distinct even when the strongest sprinters all
    // go full gas. Approach the 1 s floor without tying on a hard clamp.
    time: previous.time + (elapsed >= 1.5 ? elapsed : 1 + 0.25 / (2 - elapsed)),
    energy, kick: recoverKick(previous, costAction, power, energy, rider.resistance),
    action, effort,
    // Keep the rider's commitment for wheel matching and repeated efforts.
    // A slower attack can cap the actual power used on this turn.
    ...(power < effort ? { appliedEffort: power } : {}),
    placed: boundary ? prepared : previous.placed,
    prepared: !boundary && prepared,
    burst: !boundary && (previous.burst || action === "attack"),
  };
}

// Apply a shared pace only inside the original group. Wheels are easier to
// hold on grass than in single file. An acceleration is never part of this
// tempo, otherwise the whole peloton would follow the first attack for free.
function bunch(rows: CxStanding[], field: Participant[], plan: ReturnType<typeof planTick>, narrow: boolean) {
  const idx = new Map(rows.map((s, i) => [s.id, i]));
  for (const pack of cxGroups(field.map(p => p.previous))) {
    const regular = pack.members.map(s => idx.get(s.id)!).filter(i => {
      const row = rows[i], target = plan.targets[i];
      return row.action !== "solo" && row.action !== "attack" && row.action !== "sprint" && row.action !== "respond" && !(row.action === "follow" && target && rows[target.rank].action === "attack");
    });
    // A hard hold buys places, not a relay. Reconstruct the group's pace
    // without the positioning bonuses so two high holds can't tow each other.
    if (regular.length < 2) continue;
    let tempo = Infinity, setter = regular[0];
    for (const i of regular) {
      const { time, action, effort } = rows[i];
      const natural = action === "manage" && effort > 70 ? time + positionGain(effort) : time;
      if (natural < tempo) {
        tempo = natural;
        setter = i;
      }
    }
    const relay = rows[setter].action === "pull";
    for (const i of regular) {
      const row = rows[i];
      if (row.action === "manage" && row.effort > 70) {
        row.time = Math.max(row.time, tempo + (relay ? 0.05 : 0));
      }
    }
    const lead = Math.min(...regular.map(i => rows[i].time));
    for (const i of regular) {
      const row = rows[i];
      if (row.action === "launch" || row.effort < 50 || row.energy < 7) continue;
      const gap = row.time - lead;
      if (gap > CX_SPLIT) continue;
      const shelter = Math.min(1, (row.effort - 45) / 25);
      // Matching a technically stronger pacer costs energy even when the
      // gaps look small. Ease off near exhaustion and on a slow wheel.
      if (row.action === "manage" || row.action === "follow") {
        const deficit = Math.max(0, field[setter].score - field[i].score);
        const extra = Math.min(0.2, deficit * (narrow ? 0.03 : 0.02))
          * shelter * Math.min(1, rows[setter].effort / 70) * Math.min(1, (row.energy - 7) / 10);
        row.energy -= (field[i].previous.energy - row.energy) * extra;
        row.kick = Math.min(row.kick ?? row.energy, row.energy);
      }
      const closing = (narrow ? 0.13 : 0.42) * shelter;
      row.time -= Math.min(narrow ? 0.1 : 0.28, Math.max(0, gap - 0.12) * closing);
    }
  }
}

function takeWheels(rows: CxStanding[], plan: ReturnType<typeof planTick>, sectorRules: boolean) {
  // Use one immutable snapshot for all targeted moves. Loops in wheel choices
  // cannot manufacture a tow or give the first submitted order priority.
  const times = rows.map(r => r.time);
  for (const [i, rider] of rows.entries()) {
    const target = plan.targets[i];
    if ((rider.action !== "follow" && rider.action !== "respond") || !target || rider.effort < 30) continue;
    const j = target.rank;
    if (rows[j].action === "follow" && plan.targets[j]?.rank === i) continue;
    const gap = times[i] - times[j];
    // A counter cannot catapult the follower ahead of a blocked attacker.
    const counter = sectorRules && rows[j].action === "attack";
    if (gap > 0.35 + rider.effort * 0.009 || (!counter && gap < -CX_SPLIT)) continue;
    rider.time = Math.max(times[j] + 0.08, times[i] - rider.effort * 0.005);
    rider.followingId = rows[j].id;
  }
}

// Treat a working pair as one unit in the running order. The helper moves
// up to the exposed side, with the leader immediately behind. No free lead-out
// from a different pack, nor a teleport when the helper runs out of energy.
function orderPairs(rows: CxStanding[], field: Participant[], plan: ReturnType<typeof planTick>) {
  const front = new Map<string, CxStanding>();
  const paired = new Set<string>();
  for (const [i, helper] of rows.entries()) {
    const mate = plan.targets[i];
    if (!mate || helper.action !== "protect") continue;
    const leader = rows[mate.rank];
    const capacity = helper.effort / 100;
    // Move through the bunch, not off its front. At the head the pair
    // rides its own tempo: extra effort buys shelter, not a free attack.
    const pack = rows.filter((s, j) => s !== helper && s !== leader && together(field[i], field[j])
      && !s.followingId && s.action !== "solo" && s.action !== "attack" && s.action !== "sprint" && s.action !== "launch" && s.action !== "protect");
    const tempo = Math.min(...pack.map(s => s.time));
    const relay = pack.some(s => s.action === "pull" && s.time === tempo);
    const time = Math.max(helper.time - capacity * 1.35, leader.time - capacity * 0.85,
      relay ? tempo + 0.04 : 0,
      Math.min(leader.time - 0.07, Math.max(helper.time, tempo - 0.02), tempo + 0.08));
    helper.time = time;
    leader.time = time + 0.07;
    leader.protectedBy = helper.id;
    front.set(helper.id, leader);
    paired.add(leader.id);
  }

  const order: CxStanding[] = [];
  const units = rows.filter(r => !paired.has(r.id)).sort((a, b) => a.time - b.time);
  for (const rider of units) {
    const mate = front.get(rider.id);
    rider.time = ms(Math.max(rider.time, (order.at(-1)?.time ?? 0) + 0.001));
    order.push(rider);
    if (mate) {
      mate.time = ms(rider.time + 0.07);
      order.push(mate);
    }
  }
  return order;
}

// Different split and contact thresholds keep the group stable across small
// changes of speed. Measure against its head, not just the preceding wheel.
function classify(rows: CxStanding[], old: Map<string, CxStanding>, previousLead: number) {
  let head = rows[0], group = 0;
  const joined = new Set<number>();
  const previousGaps = new Map<number, number>();
  for (const row of old.values()) {
    if (!previousGaps.has(row.group ?? 0)) previousGaps.set(row.group ?? 0, row.time - previousLead);
  }
  for (const [i, row] of rows.entries()) {
    const before = old.get(row.id)!;
    const same = joined.has(before.group ?? 0) || cxSameGroup(old.get(head.id)!, before);
    const jumped = head.action === "attack";
    const split = !same ? CX_CONTACT : jumped && row.action !== "attack" && !row.followingId ? 0.82 : CX_SPLIT;
    const tail = rows[i + 1]?.protectedBy === row.id ? rows[i + 1] : row;
    if (!row.protectedBy && tail.time - head.time > split + 1e-6) {
      group++;
      head = row;
      joined.clear();
    }
    joined.add(before.group ?? 0);
    row.group = group;
    row.gapDelta = ms((head.time - rows[0].time) - previousGaps.get(before.group ?? 0)!);
  }
  for (const row of rows) {
    if (!row.followingId) continue;
    const wheel = rows.find(r => r.id === row.followingId);
    if (!wheel || !cxSameGroup(wheel, row) || wheel.time > row.time) delete row.followingId;
  }
}

// Settle the turns at the front only after the group and the pace are known.
// Riders who just caught up or lost contact didn't share a full turn. Use
// actual effort after affordability checks, irrespective of team or AI control.
function shareRelayCost(rows: CxStanding[], field: Participant[], tick: number, sectorRules: boolean, narrow: boolean) {
  const pulling = field.filter(({ rank }) =>
    rows[rank].action === "pull" && rows[rank].effort >= CX_RELAY_MIN_EFFORT);
  if (pulling.length < 2) return;
  for (const p of pulling) {
    const row = rows[p.rank];
    const own = row.effort ** 2;
    let turns = 1;
    const teams = new Set([p.rider.teamId]);
    let support = 0;
    for (const q of pulling) {
      if (p === q || !together(p, q) || !cxSameGroup(row, rows[q.rank])) continue;
      // Half the effort contributes a quarter turn, never more than one.
      support += Math.min(row.effort, rows[q.rank].effort) ** 2;
      turns++;
      teams.add(q.rider.teamId);
      if (!sectorRules && support >= 5 * own) break;
    }
    if (!support) continue;
    const share = support / (own + support);
    const spent = p.previous.energy - row.energy;
    const hold = energyCost("manage", row.effort, p.rider, p.previous, tick);
    const extra = Math.max(0, spent - hold);
    if (!sectorRules) {
      // Closed V2 races used a discount on the full turn.
      row.energy += Math.min(spent * Math.min(0.25, 0.30 * share), extra);
      continue;
    }
    // Everyone still has to pedal. Only the extra work of riding into the
    // wind rotates. Short turns are harder on banks and through mud.
    const saving = extra * Math.min(0.8, share) * (narrow ? 0.6 : 1);
    row.energy += saving;
    row.relayCount = turns;
    row.relayTeams = teams.size;
    row.relaySaving = spent > 0 ? Math.round(100 * saving / spent) : 0;
  }
}

function commentary(standings: CxStanding[], riders: CxRider[], previous: Map<string, CxStanding>, tick: number) {
  const who = (id: string) => riders.find(r => r.id === id)!.name;
  const leader = standings[0];
  if (tick === CX_TICKS) return who(leader.id) + " remporte la manche !";
  const groups = cxGroups(standings);
  const oldLead = previous.values().next().value!;
  const notes: string[] = [];
  for (const rider of standings) {
    if (rider.action !== "attack") continue;
    const departed = standings.some(q => cxSameGroup(previous.get(q.id)!, previous.get(rider.id)!)
      && q.group! > rider.group!);
    const wheel = standings.find(q => q.followingId === rider.id);
    notes.push(who(rider.id) + (departed ? " sort du groupe !" : " attaque !"));
    if (wheel) notes.push(who(wheel.id) + " prend sa roue.");
  }
  if (!notes.length && groups[0].members.some(q => q.id === oldLead.id) &&
      groups[0].members.some(q => !cxSameGroup(previous.get(q.id)!, oldLead))) {
    notes.push("Jonction en tête ! " + who(oldLead.id) + " est repris.");
  }
  if (!notes.length && groups.some(g => g.members.some(q =>
    !cxSameGroup(previous.get(g.members[0].id)!, previous.get(q.id)!)))) notes.push("Regroupement dans la poursuite.");
  if (!notes.length) {
    const worker = standings.find(r => r.action === "pull" && r.group);
    const sheltered = standings.find(r => r.protectedBy);
    const launched = standings.find(r => r.action === "launch");
    if (launched) notes.push(who(launched.id) + " lance son équipier.");
    if (worker) notes.push(who(worker.id) + " mène la poursuite.");
    if (sheltered) notes.push(who(sheltered.protectedBy!) + " protège " + who(sheltered.id) + ".");
  }
  return notes.slice(0, 2).join(" ") || who(leader.id) + " en tête · " + SECTORS[Math.floor(tick / CX_SECTOR_TICKS) % SECTORS.length];
}

// Cosmetic only. Accumulate exposure after wheel, shelter and energy costs
// are resolved. No random events or new persistence are needed for replays.
const mudBySector = [0.08, 1, 0.22, 0.16];
const wetness = { prairie: 0.85, forest: 1.3, hills: 1 };
function accumulateMud(before: CxStanding, row: CxStanding, course: CxCourse, sector: number) {
  const spent = Math.min(1.5, Math.max(0, before.energy - row.energy - 0.5));
  const exposure = row.action === "pull" || row.action === "solo" ? 0.35 * row.effort / 100 : 0;
  const spray = row.followingId || row.protectedBy ? 0.22 : 0;
  const fatigue = (100 - row.energy) / 100;
  const dirt = mudBySector[sector] * wetness[course]
    * (0.65 + 0.45 * row.effort / 100 + 0.5 * spent + exposure + spray + 0.2 * fatigue);
  return Math.min(100, ms((before.mud ?? 0) + dirt));
}

/** A five-second window resolves everyone's decisions from the same prior state. */
export function stepCx(state: CxState, orders: CxOrders): CxState {
  const { tick, course, riders } = state;
  if (tick >= CX_TICKS || !state.standings.length) return state;
  const sector = Math.floor(tick / CX_SECTOR_TICKS) % SECTORS.length;
  const terrain = cxTerrain(course, tick);
  const boundary = (tick + 1) % CX_SECTOR_TICKS === 0;
  const narrow = sector === 1 || sector === 2;
  const ridersById = new Map(riders.map(r => [r.id, r]));
  const field = state.standings.map((previous, rank) => {
    const rider = ridersById.get(previous.id)!;
    let seed = 0;
    for (const char of rider.id) seed = (31 * seed + char.charCodeAt(0)) % 65521;
    return { previous, rider, rank, seed, ...cxAbility(rider, course, terrain) };
  });
  // The log is replayed on every cold start. Preserve older races' decisions.
  const strategy = state.rules === 3 || state.rules === 4 ? sectorOrders(state, field, orders, boundary) : undefined;
  const plan = planTick(field, orders, tick, sector, state.rules, strategy?.resolved);
  const rows = field.map(p => ride(p, field, plan, tick, narrow, boundary));
  if (tick < CX_TICKS - CX_SPRINT_TICKS) bunch(rows, field, plan, narrow);
  takeWheels(rows, plan, !!strategy);
  if (strategy) manageContact(state, field, rows, strategy.tactics, plan.targets, boundary);
  const standings = orderPairs(rows, field, plan);
  const old = new Map(state.standings.map(s => [s.id, s]));
  classify(standings, old, state.standings[0].time);
  shareRelayCost(rows, field, tick, !!strategy, narrow);
  for (const [i, p] of field.entries()) {
    const row = rows[i];
    const target = plan.targets[i];
    if (row.followingId && !row.protectedBy && row.action === "follow" && target && rows[target.rank].action !== "attack") {
      const cost = p.previous.energy - row.energy;
      row.energy += cost * 0.15;
    }
    row.mud = accumulateMud(p.previous, row, course, sector);
  }
  let news = commentary(standings, riders, old, tick + 1);
  if (strategy) {
    announceMoves(standings, strategy.tactics, tick + 1);
    const move = standings.find(s => s.attacking && !old.get(s.id)?.attacking);
    const danger = standings.find(s => s.dropping && !old.get(s.id)?.dropping);
    const lost = standings.find(s => old.get(s.id)?.dropping && !s.dropping && s.group! > old.get(s.id)!.group!);
    if (tick + 1 < CX_TICKS && !standings.some(s => s.action === "attack")) {
      if (move) news = ridersById.get(move.id)!.name + " se prépare à attaquer !";
      else if (lost) news = ridersById.get(lost.id)!.name + " perd le contact.";
      else if (danger) news = ridersById.get(danger.id)!.name + " peine à tenir le rythme.";
    }
  }
  return { ...state, tick: tick + 1, standings, news, ...(strategy && { tactics: strategy.tactics }) };
}
