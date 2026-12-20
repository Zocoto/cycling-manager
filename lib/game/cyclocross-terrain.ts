import { CX_LAP_TICKS, CX_SECTOR_TICKS, CX_SPRINT_TICKS, CX_TICKS, type CxCourse, type CxRider } from "./cyclocross-types";

export const CX_SECTORS = ["Prairie", "Bourbier", "Talus", "Relances"] as const;

export function cxSectorIndex(tick: number) {
  const t = Math.max(0, Math.min(tick, CX_TICKS - 1));
  return Math.floor((t % CX_LAP_TICKS) / CX_SECTOR_TICKS);
}

const statLabels = {
  endurance: "END", flat: "PLA", sprint: "SPR", ter: "TER", resistance: "RES", hills: "VAL",
  mountain: "MON", downhill: "DES", acceleration: "ACC", rel: "REL",
};
type Skill = keyof typeof statLabels;
export type Terrain = {
  label: string;
  grade: number;
  stats: readonly [Skill, Skill];
  primary: number;
  weight: number;
  nextTick: number;
};

// Each lap has four 30 s sectors. The crest and the finish also change
// the skills in play, without resetting the once-per-sector attack limit.
const slopes = { prairie: 4, forest: 7, hills: 11 };

export function cxTerrain(course: CxCourse, tick: number): Terrain {
  const t = Math.max(0, Math.min(tick, CX_TICKS - 1));
  const lap = t - t % CX_LAP_TICKS;
  const mud = lap + CX_SECTOR_TICKS;
  const climb = mud + CX_SECTOR_TICKS;
  const crest = climb + CX_SECTOR_TICKS / 2;
  const corners = climb + CX_SECTOR_TICKS;
  const sprint = CX_TICKS - CX_SPRINT_TICKS;
  if (t >= sprint) return {
    label: "Sprint", grade: 0, stats: ["sprint", "acceleration"],
    primary: 0.8, weight: 0.85, nextTick: CX_TICKS,
  };
  if (t < mud) return {
    label: "Prairie", grade: 0, stats: ["flat", "sprint"],
    primary: 0.7, weight: 0.55, nextTick: mud,
  };
  if (t < climb) return {
    label: "Bourbier", grade: 0, stats: ["ter", "resistance"],
    primary: 0.78, weight: course === "forest" ? 0.78 : 0.7, nextTick: climb,
  };
  const slope = slopes[course];
  if (t < crest) return {
    label: "Montée", grade: slope, stats: ["hills", "mountain"],
    primary: 0.8 - 0.02 * slope, weight: 0.5 + 0.02 * slope, nextTick: crest,
  };
  if (t < corners) return {
    label: "Descente", grade: -slope, stats: ["downhill", "hills"],
    primary: 0.58 + 0.012 * slope, weight: 0.5 + 0.02 * slope, nextTick: corners,
  };
  return {
    label: "Relances", grade: 0, stats: ["acceleration", "rel"],
    primary: 0.6, weight: 0.62, nextTick: Math.min(lap + CX_LAP_TICKS, sprint),
  };
}

// Older practice snapshots lack DES. Use the existing handling score.
function value(rider: CxRider, stat: Skill) {
  return rider[stat] ?? rider.ter;
}

export function cxTerrainStats(rider: CxRider, terrain: Terrain) {
  return terrain.stats.map(stat => statLabels[stat] + " " + Math.round(value(rider, stat))).join(" · ");
}

export function cxTerrainScore(rider: CxRider, terrain: Terrain) {
  const [a, b] = terrain.stats;
  return terrain.primary * value(rider, a) + (1 - terrain.primary) * value(rider, b);
}

// The order of the terms is also the order of addition in past replays.
const courses: Record<CxCourse, readonly (readonly [Skill, number])[]> = {
  prairie: [["ter", 0.15], ["rel", 0.4], ["flat", 0.25], ["sprint", 0.2]],
  forest: [["ter", 0.5], ["rel", 0.15], ["resistance", 0.2], ["endurance", 0.15]],
  hills: [["ter", 0.2], ["rel", 0.2], ["hills", 0.3], ["mountain", 0.15], ["resistance", 0.15]],
};

export function cxAffinity(course: CxCourse, rider: CxRider) {
  let total = 0;
  for (const [stat, weight] of courses[course]) total += weight * value(rider, stat);
  return total;
}

export function cxAbility(rider: CxRider, course: CxCourse, terrain: Terrain) {
  const base = cxAffinity(course, rider);
  const skill = cxTerrainScore(rider, terrain);
  return { score: base + terrain.weight * (skill - base), skill, local: skill - base };
}

// A stat like TER counts both for the forest course and for the mud itself.
// Combine the two contributions before showing the DS its share of the score.
export function cxTerrainWeights(rider: CxRider, course: CxCourse, terrain: Terrain) {
  const [a, b] = terrain.stats;
  const weights = new Map<Skill, number>([
    [a, terrain.weight * terrain.primary], [b, terrain.weight * (1 - terrain.primary)],
  ]);
  for (const [stat, part] of courses[course]) {
    weights.set(stat, (weights.get(stat) ?? 0) + (1 - terrain.weight) * part);
  }
  return Array.from(weights, ([key, weight]) => ({
    key, label: statLabels[key], value: value(rider, key), weight,
  })).sort((x, y) => y.weight - x.weight);
}

export type CxSectorProfile = {
  label: typeof CX_SECTORS[number];
  parts: { terrain: Terrain; share: number }[];
  finish?: Terrain;
};

// The four permanent ratings describe a normal lap. On the final lap, the
// sprint replaces the end of Relances. Show that specific rating separately.
export function cxSectorProfiles(course: CxCourse): CxSectorProfile[] {
  return CX_SECTORS.map((label, index) => {
    const parts: CxSectorProfile["parts"] = [];
    const start = index * CX_SECTOR_TICKS;
    const end = start + CX_SECTOR_TICKS;
    for (let tick = start; tick < end;) {
      const terrain = cxTerrain(course, tick);
      const until = Math.min(end, terrain.nextTick);
      parts.push({ terrain, share: (until - tick) / CX_SECTOR_TICKS });
      tick = until;
    }
    const finish = end === CX_LAP_TICKS ? cxTerrain(course, CX_TICKS - CX_SPRINT_TICKS) : undefined;
    return { label, parts, finish };
  });
}

export function cxSectorScore(rider: CxRider, course: CxCourse, profile: CxSectorProfile) {
  return profile.parts.reduce((sum, { terrain, share }) =>
    sum + share * cxAbility(rider, course, terrain).score, 0);
}

export function cxSectorWeights(rider: CxRider, course: CxCourse, profile: CxSectorProfile) {
  const combined = new Map<Skill, number>();
  for (const { terrain, share } of profile.parts) {
    for (const { key, weight } of cxTerrainWeights(rider, course, terrain)) {
      combined.set(key, (combined.get(key) ?? 0) + share * weight);
    }
  }
  return Array.from(combined, ([key, weight]) => ({
    key, label: statLabels[key], value: value(rider, key), weight,
  })).sort((x, y) => y.weight - x.weight);
}
