import { CX_LAP_TICKS, CX_SECTOR_TICKS, CX_SPRINT_TICKS, CX_TICKS, type CxCourse, type CxRider } from "./cyclocross-types";

const statLabels = {
  flat: "PLA", sprint: "SPR", ter: "TER", resistance: "RES", hills: "VAL",
  mountain: "MON", downhill: "DES", acceleration: "ACC", rel: "REL",
};
type Skill = keyof typeof statLabels;
type Terrain = {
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
