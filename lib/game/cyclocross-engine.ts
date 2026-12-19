import {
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
const TICKS_PER_SECTOR = 4;
const POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
const COST_AT_70: Record<CxAction, number> = {
  manage: 0.55, place: 1.25, pull: 1.35, attack: 5.75, follow: 3.8, protect: 1.13, launch: 3.25,
};

export function cxPoints(place: number): number {
  return POINTS[place - 1] ?? 0;
}

function accelerates(action: CxAction) {
  return action === "attack" || action === "follow" || action === "launch";
}

function intensity(action: CxAction, effort: number) {
  if (accelerates(action)) return 1;
  return Math.max(action === "pull" ? 0.5 : 0, Math.min(1, (effort - 70) / 25));
}

function energyCost(action: CxAction, effort: number, rider?: CxRider, previous?: CxStanding, tick = 0) {
  const duration = tick / (CX_TICKS - 1);
  const repeat = previous ? intensity(previous.action, previous.effort) : 0;
  const endurance = 1 + (75 - (rider?.endurance ?? 75)) * (0.002 + 0.003 * duration);
  const exertion = intensity(action, effort) * (1 + 0.25 * repeat);
  const resistance = 1 + (75 - (rider?.resistance ?? 75)) * 0.005 * exertion;
  return COST_AT_70[action] * (effort / 70) ** 2.25 * endurance * resistance;
}

// Protection is resolved simultaneously and cannot be assumed when committing an order.
export function cxMaxEffort(action: CxAction, energy: number, rider?: CxRider, previous?: CxStanding, tick = 0): number {
  if (energyCost(action, 100, rider, previous, tick) <= energy) return 100;
  let low = 0;
  let high = 100;
  while (low + 1 < high) {
    const effort = Math.floor((low + high) / 2);
    if (energyCost(action, effort, rider, previous, tick) <= energy) low = effort;
    else high = effort;
  }
  return low;
}

export function cxAffinity(course: CxCourse, r: CxRider): number {
  switch (course) {
    case "prairie": return 0.15 * r.ter + 0.4 * r.rel + 0.25 * r.flat + 0.2 * r.sprint;
    case "forest": return 0.5 * r.ter + 0.15 * r.rel + 0.2 * r.resistance + 0.15 * r.endurance;
    case "hills": return 0.2 * r.ter + 0.2 * r.rel + 0.3 * r.hills + 0.15 * r.mountain + 0.15 * r.resistance;
  }
}

function ability(r: CxRider, course: CxCourse, sector: number, sprint: boolean) {
  // Blend rather than stack bonuses. TER and REL already contain some VAL and ACC.
  const sectors = [
    0.65 * r.flat + 0.35 * r.sprint,
    0.8 * r.ter + 0.2 * r.resistance,
    0.7 * r.hills + 0.3 * r.mountain,
    0.5 * r.rel + 0.3 * r.acceleration + 0.2 * r.sprint,
  ];
  const local = sectors[sector] - sectors.reduce((sum, score) => sum + score, 0) / sectors.length;
  const score = 0.7 * cxAffinity(course, r) + 0.3 * sectors[sector];
  return { score: sprint ? 0.5 * score + 0.5 * r.sprint : score, local };
}

export function createCxState(course: CxCourse, riders: CxRider[]): CxState {
  const grid = [...riders].sort((a, b) => b.rel - a.rel || b.ter - a.ter || (a.id === b.id ? 0 : a.id < b.id ? -1 : 1));
  return {
    course,
    tick: 0,
    riders: riders.map((r) => ({ ...r })),
    standings: grid.map(({ id }) => ({
      id, time: 0, energy: 100, action: "manage", effort: 0,
      placed: false, prepared: false, burst: false,
    })),
    news: "Départ dans la prairie. Placez vos coureurs avant le bourbier.",
  };
}

interface Participant {
  rider: CxRider;
  previous: CxStanding;
  rank: number;
  score: number;
  local: number;
  seed: number;
}

function nearby(a: Participant, b: Participant, seconds: number) {
  return Math.abs(a.previous.time - b.previous.time) <= seconds;
}

// The AI sees only the previous ranking, never this tick's other orders.
function chooseAi(p: Participant, field: Participant[], tick: number, sector: number): CxCommand {
  const remaining = CX_TICKS - tick;
  const { energy, burst } = p.previous;
  const budget = energy - 0.86 * remaining;
  const effort = Math.max(50, Math.min(95, Math.round(74 + budget * 0.55)));
  const partner = field.find((q) => q.rider.teamId === p.rider.teamId && q.rank < p.rank);
  const rival = field.find((q) => q.rider.teamId !== p.rider.teamId && nearby(p, q, 3));
  if (remaining === 1 && !burst) return { action: "attack", effort: 100 };
  if (remaining === 2 && partner && nearby(p, partner, 5) && energy > 5) return { action: "launch", effort: 85 };
  if (remaining <= 4) return { action: "pull", effort: energy > 9 ? 98 : 65 };
  if (budget < -2) return { action: "manage", effort };
  if (sector < 2 && tick % TICKS_PER_SECTOR === 2 && p.rank >= 2 && rival) {
    return { action: "place", effort: 75 };
  }
  if (partner && nearby(p, partner, 3) && sector === 0 && tick % TICKS_PER_SECTOR === 0) {
    return { action: "protect", effort: 72 };
  }
  if (!burst && rival && budget > 4 && p.local >= -1 && (tick + p.seed) % 7 === 0) {
    return { action: "attack", effort: Math.min(92, effort + 5) };
  }
  if (p.rank > 0 && p.previous.time - field[0].previous.time > 2.5 && (sector === 0 || sector === 3)) {
    return { action: "pull", effort };
  }
  if (rival && budget > 3 && (tick + p.seed) % 3 !== 0) return { action: "follow", effort };
  return { action: "manage", effort };
}

function affordable(p: Participant, command: CxCommand, tick: number): CxCommand {
  const { energy, burst } = p.previous;
  const action = command.action === "attack" && burst ? "manage" : command.action;
  const requested = action === command.action ? command.effort : 70;
  const effort = Math.max(0, Math.min(Math.round(requested), cxMaxEffort(action, energy, p.rider, p.previous, tick)));
  return { action: effort > 0 ? action : "manage", effort };
}

function isSupport(action: CxAction) {
  return action === "protect" || action === "launch";
}

/** One simultaneous five-second tick. The caller owns the clock, eligibility and command log. */
export function stepCx(state: CxState, orders: CxOrders): CxState {
  const { tick, course, riders } = state;
  if (tick >= CX_TICKS || !state.standings.length) return state;
  const sector = Math.floor(tick / TICKS_PER_SECTOR) % SECTORS.length;
  const boundary = (tick + 1) % TICKS_PER_SECTOR === 0;
  const narrow = sector === 1 || sector === 2;
  const field = state.standings.map((previous, rank) => {
    const rider = riders.find((r) => r.id === previous.id)!;
    // Stable across restarts, reordered registrations and different client polling intervals.
    let seed = 0;
    for (const char of rider.id) seed = (31 * seed + char.charCodeAt(0)) % 65521;
    return { previous, rider, rank, seed, ...ability(rider, course, sector, tick >= CX_TICKS - 2) };
  });
  const plans = field.map((p) => affordable(p, orders[p.rider.id] ?? chooseAi(p, field, tick, sector), tick));
  const notes: string[] = [];
  const standings = field.map((p): CxStanding => {
    const { rank, rider, previous } = p;
    const partner = field.find((q) => q !== p && q.rider.teamId === rider.teamId);
    const other = partner && plans[partner.rank];
    const attacker = field.find((q) =>
      plans[q.rank].action === "attack" && q.rider.teamId !== rider.teamId && nearby(p, q, 3));
    let { action, effort } = plans[rank];
    const canHelp = partner && other && !isSupport(other.action) && nearby(p, partner, action === "launch" ? 5 : 3);
    if ((action === "follow" && !attacker) || (isSupport(action) && !canHelp)) {
      ({ action, effort } = affordable(p, { action: "manage", effort: Math.min(70, effort) }, tick));
    }

    // A tandem cannot protect or launch one another simultaneously.
    const helped = partner && other && !isSupport(plans[rank].action);
    const shelter = helped && other.action === "protect" && nearby(p, partner, 3) ? other.effort / 100 : 0;
    const launch = helped && other.action === "launch" && nearby(p, partner, 5) ? other.effort / 100 : 0;
    const wheel = field.reduce((best, q) => q.rank < rank && plans[q.rank].action === "pull" && nearby(p, q, 2.5)
      ? Math.max(best, plans[q.rank].effort / 100) : best, 0);
    const blockers = field.filter((q) => q.rank < rank && nearby(p, q, 3)).length;
    const traffic = narrow && !previous.placed ? Math.max(0, blockers - 2) * (1 - shelter) : 0;
    const fatigue = Math.max(0, 14 - previous.energy) * 0.042 * (1 + (75 - rider.resistance) * 0.007);
    const aptitude = accelerates(action) ? 0.75 * p.score + 0.25 * rider.acceleration : p.score;
    const ground = (76 - aptitude) * 0.026;
    const variation = 0.07 * Math.sin(p.seed + 11 * tick);
    // A response inherits the rider's own traffic penalty and is limited by the rival's effort.
    const pursuit = attacker ? Math.min(1, plans[attacker.rank].effort / Math.max(1, effort)) : 0;
    const burst = traffic > 0 ? 0.72 : 1.85;
    const speed = {
      manage: 0,
      place: 0.22,
      pull: narrow ? 0.19 : 0.39,
      attack: burst,
      follow: 0.8 * burst * pursuit ** 1.5,
      protect: -0.11,
      launch: -0.55,
    }[action] * (effort / 70) ** 1.5;
    const draft = action === "attack" ? 0 : wheel * (narrow ? 0.09 : 0.34);
    const gain = speed + draft + 1.1 * launch + 0.12 * shelter + (effort - 70) * 0.009;
    const elapsed = CX_TICK_MS / 1000 + ground + variation + fatigue + 0.06 * traffic - gain;
    const cost = energyCost(action, effort, rider, previous, tick) * (1 - 0.44 * shelter);
    const prepared = previous.prepared || (action === "place" && effort >= 50) || launch >= 0.5;
    if (action === "attack") notes.push(`${rider.name} attaque !`);
    if (action === "follow" && attacker) notes.push(`${rider.name} répond à ${attacker.rider.name}.`);
    if (action === "launch" && partner) notes.push(`${rider.name} lance ${partner.rider.name}.`);
    if (action === "protect" && partner) notes.push(`${rider.name} protège ${partner.rider.name}.`);
    return {
      id: rider.id,
      time: Math.round((previous.time + Math.max(1, elapsed)) * 1000) / 1000,
      energy: Math.max(0, previous.energy - cost),
      action, effort,
      placed: boundary ? prepared : previous.placed,
      prepared: !boundary && prepared,
      burst: !boundary && (previous.burst || action === "attack"),
    };
  }).sort((a, b) => a.time - b.time);

  const leader = riders.find((r) => r.id === standings[0].id)!;
  const sectorName = SECTORS[boundary ? (sector + 1) % SECTORS.length : sector];
  const news = tick + 1 === CX_TICKS ? `${leader.name} remporte la manche !`
    : notes.slice(0, 2).join(" ") || `${leader.name} en tête · ${sectorName}`;
  return { ...state, tick: tick + 1, standings, news };
}
