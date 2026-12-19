export type CxCourse = "prairie" | "forest" | "hills";
export type CxAction = "manage" | "place" | "pull" | "attack" | "follow" | "protect" | "launch" | "respond" | "sprint";
export interface CxRider {
  id: string;
  name: string;
  teamId: string;
  teamName: string;
  color: string;
  ter: number;
  rel: number;
  flat: number;
  hills: number;
  mountain: number;
  downhill?: number;
  sprint: number;
  acceleration: number;
  resistance: number;
  endurance: number;
}

export type CxCommand = { action: CxAction; effort: number; targetId?: string };
export type CxOrders = Record<string, CxCommand>; // rider ID, missing means AI
export interface CxStanding {
  id: string; // rider ID
  time: number; // seconds
  energy: number; // 0..100
  kick?: number; // acceleration reserve, never above remaining energy
  mud?: number; // 0..100, visual only, resets at the next start
  action: CxAction;
  effort: number;
  placed: boolean;
  prepared: boolean;
  burst: boolean;
  group?: number; // zero-based, in road order
  gapDelta?: number; // change in seconds to the front over the last tick
  protectedBy?: string;
  followingId?: string;
}
export interface CxState {
  tick: number; // resolved ticks, 0..96
  course: CxCourse;
  riders: CxRider[]; // fixed roster
  standings: CxStanding[]; // leader first
  news: string;
}

export interface CxRace {
  id: string;
  name: string;
  course: CxCourse;
  start: number; // epoch ms
  riders: CxRider[]; // registered, grouped by team
  state: CxState | null; // null before start or no entries
  myOrders?: CxOrders; // pending for the next tick, own team only
}
export interface CxPilotData {
  now: number; // epoch ms
  teamId: string;
  roster: CxRider[];
  races: CxRace[]; // season
}
export type CxRequest =
  | { kind: "register"; raceId: string; riderIds: string[] } // [] withdraw
  | { kind: "orders"; raceId: string; tick: number; orders: CxOrders }; // full team, tick = resolved tick from UI
export const CX_TICK_MS = 5000;
export const CX_TICKS = 96;
export const CX_DURATION_MS = CX_TICK_MS * CX_TICKS;

export function cxRatings(r: {
  cobbles: number; downhill: number; resistance: number; hills: number;
  acceleration: number; prologue: number;
}) {
  return {
    ter: Math.round((70 * r.cobbles + 15 * r.downhill + 10 * r.resistance + 5 * r.hills) / 100),
    rel: Math.round((40 * r.acceleration + 25 * r.prologue + 20 * r.hills + 15 * r.resistance) / 100),
  };
}
