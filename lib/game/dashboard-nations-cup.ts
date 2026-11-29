import { PROFESSIONAL_NATIONS_CUP_EVENTS } from "./nations-cup-heats";

export function isDashboardNationsCupVisible(seasonDay: number | null, now: Date): boolean {
  return Number.isFinite(now.getTime()) && seasonDay !== null && seasonDay >= 20 && seasonDay <= 26;
}

export type DashboardNationsCupProgressEvent = {
  slotKey: string;
  departureAt: string | null;
  status: string;
};

export function getDashboardNationsCupProgressState(events: DashboardNationsCupProgressEvent[], now: Date) {
  const ordered = PROFESSIONAL_NATIONS_CUP_EVENTS.flatMap(definition => {
    const event = events.find(entry => entry.slotKey === definition.slotKey);
    return event ? [{ ...event, name: definition.name }] : [];
  });
  const time = now.getTime();
  const departed = (event: DashboardNationsCupProgressEvent) =>
    event.departureAt !== null && new Date(event.departureAt).getTime() <= time;
  const resolved = (event: DashboardNationsCupProgressEvent) =>
    event.status === "cancelled" || (event.status === "completed" && departed(event));
  const finished = ordered.filter(resolved).length;
  const current = ordered.filter(event => !resolved(event) && departed(event)).at(-1) ?? null;
  const next = ordered.find(event => !resolved(event) && event.departureAt !== null && new Date(event.departureAt).getTime() > time) ?? null;
  return { finished, complete: ordered.length === 5 && finished === 5, current, next };
}
