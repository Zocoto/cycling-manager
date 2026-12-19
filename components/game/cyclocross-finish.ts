import type { CxStanding } from "@/lib/game/cyclocross-types";

export type CxFinishPlan = { id: string; crossingMs: number }[];
export type CxFinishPlayback = {
  plan: CxFinishPlan;
  startedAt: number;
  onProgress: (count: number, complete: boolean) => void;
};

// This timeline is presentation-only. Preserve the authoritative order even
// in a photo finish. Limit dead time between isolated riders, then scale only
// the extra spacing to keep even a fragmented field watchable.
export function cxFinishPlan(standings: readonly CxStanding[]): CxFinishPlan {
  const minimum = 175;
  const extra = standings.map((row, i) => i
    ? Math.max(0, Math.min(1500, (row.time - standings[i - 1].time) * 1000) - minimum)
    : 0);
  const budget = Math.max(0, 11500 - minimum * (standings.length - 1));
  const compression = Math.min(1, budget / Math.max(1, extra.reduce((a, b) => a + b, 0)));
  let crossingMs = 1000;
  return standings.map(({ id }, i) => {
    if (i) crossingMs += minimum + Math.round(extra[i] * compression);
    return { id, crossingMs };
  });
}

// Use the very same frame for front-wheel positions and the results list.
// Fixed lanes and a constant relative speed avoid overtakes on resize.
export function cxFinishFrame(plan: CxFinishPlan, elapsedMs: number, width: number, height: number) {
  const positions = new Map<string, { x: number; lane: number; scale: number }>();
  const scale = Math.min(width / 390, height / 190, 1.28);
  let count = 0;
  let complete = true;
  for (const [i, rider] of plan.entries()) {
    const since = Math.max(0, elapsedMs) - rider.crossingMs;
    const front = width * (0.62 + 0.26 * Math.min(3, since / 1000));
    if (since >= 0) count++;
    if (front - 52 * scale <= width) complete = false;
    positions.set(rider.id, { x: front - 24 * scale, lane: [0, -1, 1][i % 3], scale });
  }
  return { positions, count, complete };
}
