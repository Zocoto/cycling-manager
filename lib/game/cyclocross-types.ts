import type { AmateurJerseyPattern } from "@/lib/amateur-team";
import type { SecondarySponsorLogoPlacement } from "@/lib/game/secondary-sponsor";

export type CxSkin = { skinTone: string; skinShadow: string };
export type CxKit = {
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  pattern: AmateurJerseyPattern;
  imagePath?: string;
  logoPath?: string;
  sponsorName?: string;
  partner?: {
    name: string;
    logoPath?: string;
    primaryColor: string;
    accentColor: string;
    placement: SecondarySponsorLogoPlacement;
  };
};

export type CxCourse = "prairie" | "forest" | "hills";
export type CxAction = "manage" | "place" | "pull" | "solo" | "attack" | "follow" | "protect" | "launch" | "respond" | "sprint";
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

export type CxBaseCommand = { action: "manage" | "pull" | "solo" | "protect" | "follow"; effort: number; targetId?: string };
export type CxCommand = { action: CxAction; effort: number; targetId?: string; base?: CxBaseCommand };
export type CxOrders = Record<string, CxCommand>; // rider ID, missing means AI
export interface CxStanding {
  id: string; // rider ID
  time: number; // seconds
  energy: number; // 0..100
  kick?: number; // acceleration reserve, never above remaining energy
  mud?: number; // 0..100, visual only, resets at the next start
  action: CxAction;
  effort: number;
  appliedEffort?: number;
  placed: boolean;
  prepared: boolean;
  burst: boolean;
  group?: number; // zero-based, in road order
  gapDelta?: number; // change in seconds to the front over the last tick
  protectedBy?: string;
  followingId?: string;
  attacking?: boolean;
  dropping?: boolean;
  relayCount?: number; // riders who shared this turn, at both ends of the step
  relayTeams?: number;
  relaySaving?: number; // actual percentage of the rider's cost saved, private
}
export interface CxTactic {
  ai?: CxCommand;
  chase?: boolean;
  attackPower?: number;
  risk?: number;
  warningUntil?: number;
}
export interface CxState {
  rules?: 2 | 3 | 4;
  /** Private simulation memory. Never part of a live response. */
  tactics?: Record<string, CxTactic>;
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
  kits?: Record<string, CxKit>;
  skins?: Record<string, CxSkin>;
  now: number; // epoch ms
  teamId: string;
  roster: CxRider[];
  races: CxRace[]; // latest result, live round, next two starts
}
export interface CxFrame {
  teamId: string;
  now: number;
  raceId: string;
  frame: Pick<CxState, "tick" | "standings" | "news">;
  myOrders: CxOrders;
}
export type CxRequest =
  | { kind: "register"; raceId: string; riderIds: string[] } // [] withdraw
  | { kind: "orders"; raceId: string; tick: number; orders: CxOrders }; // full team, tick = resolved tick from UI
export const CX_TICK_MS = 5000;
export const CX_TICKS = 96;
export const CX_SECTOR_TICKS = 6;
export const CX_OPENING_TICKS = CX_SECTOR_TICKS * 2;
export const CX_LAP_TICKS = CX_SECTOR_TICKS * 4;
export const CX_SPRINT_TICKS = 3;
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
