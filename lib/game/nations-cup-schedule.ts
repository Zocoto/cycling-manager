import { isSeasonalCronActive } from "./seasonal-cron";

export const NATIONS_CUP_SHOWCASE_HOURS = {
  "nc-mountain": 14,
  "nc-hills": 15,
  "nc-sprint": 16,
  "nc-cobbles": 17,
  "nc-time-trial": 18,
} as const;

export type NationsCupShowcaseSlot = keyof typeof NATIONS_CUP_SHOWCASE_HOURS;
export type NationsCupShowcasePhase = "summer-pre" | "winter-pre" | "summer-settle" | "winter-settle";
export const NATIONS_CUP_SHOWCASE_MAX_EDITIONS = 16;

const parisClock = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function isNationsCupShowcaseSeason(gameYear: number) {
  return gameYear >= 6 && gameYear % 4 !== 0;
}

export function isNationsCupShowcasePhase(value: string): value is NationsCupShowcasePhase {
  return /^(summer|winter)-(pre|settle)$/.test(value);
}

/** Only the three intermediate rendezvous need jobs beyond the native 14/18 h crons. */
export function getNationsCupShowcaseWindow(phase: NationsCupShowcasePhase, now: Date) {
  if (!isSeasonalCronActive(phase, now)) return null;
  const parts = new Map(parisClock.formatToParts(now).map(part => [part.type, part.value]));
  const hour = Number(parts.get("hour")), minute = Number(parts.get("minute"));
  const precompute = phase.endsWith("-pre");
  // A small bounded delay tolerance covers cold starts and idempotent retries.
  if (precompute ? minute < 55 : !((minute >= 10 && minute < 15) || (minute >= 20 && minute < 25))) return null;
  const eventHour = precompute ? hour + 1 : hour;
  if (eventHour < 15 || eventHour > 17) return null;
  const slotKey = (Object.entries(NATIONS_CUP_SHOWCASE_HOURS).find(([, start]) => start === eventHour)?.[0]) as NationsCupShowcaseSlot;
  return {
    kind: precompute ? "simulation" as const : "settlement" as const,
    slotKey,
    parisDate: `${parts.get("year")}-${parts.get("month")}-${parts.get("day")}`,
  };
}

/** Explicit scopes are reserved for the small, isolated Nations Cup dispatcher. */
export function normalizeNationsCupEditionScope(raceEditionIds: string[] | undefined) {
  if (raceEditionIds === undefined) return undefined;
  const ids = [...new Set(raceEditionIds.filter(Boolean))];
  if (ids.length > NATIONS_CUP_SHOWCASE_MAX_EDITIONS) throw new RangeError("Nations Cup edition scope exceeds its bounded limit");
  return ids;
}
