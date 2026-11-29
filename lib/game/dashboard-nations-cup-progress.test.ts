import { describe, expect, it } from "vitest";
import { getDashboardNationsCupProgressState, type DashboardNationsCupProgressEvent } from "./dashboard-nations-cup";

const events: DashboardNationsCupProgressEvent[] = [
  { slotKey: "nc-mountain", departureAt: "2026-12-27T13:00:00Z", status: "completed" },
  { slotKey: "nc-hills", departureAt: "2026-12-27T14:00:00Z", status: "completed" },
  { slotKey: "nc-sprint", departureAt: "2026-12-27T15:00:00Z", status: "planned" },
  { slotKey: "nc-cobbles", departureAt: "2026-12-27T16:00:00Z", status: "planned" },
  { slotKey: "nc-time-trial", departureAt: "2026-12-27T17:00:00Z", status: "planned" },
];

describe("shared Nations Cup office progress", () => {
  it("counts completed events and keeps the next real departure visible between races", () => {
    const progress = getDashboardNationsCupProgressState(events, new Date("2026-12-27T14:40:00Z"));
    expect(progress).toMatchObject({ finished: 2, complete: false, current: null, next: { slotKey: "nc-sprint" } });
  });
  it("uses actual departures and does not announce a completed future event", () => {
    const progress = getDashboardNationsCupProgressState(events.map(event => ({ ...event, status: "completed" })), new Date("2026-12-27T15:05:00Z"));
    expect(progress.finished).toBe(3);
    expect(progress.complete).toBe(false);
    expect(progress.next?.slotKey).toBe("nc-cobbles");
  });
  it("resolves cancelled events without treating them as a race still running", () => {
    const progress = getDashboardNationsCupProgressState(events.map(event => ({ ...event, status: event.slotKey === "nc-hills" ? "cancelled" : "completed" })), new Date("2026-12-27T18:00:00Z"));
    expect(progress).toMatchObject({ finished: 5, complete: true, current: null, next: null });
  });
});
