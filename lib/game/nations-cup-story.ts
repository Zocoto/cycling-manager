import { getEstimatedStageFinishAt, getRaceResultsHref } from "./race-live";

export const NATIONS_CUP_POINTS = [50, 40, 32, 26, 22, 18, 15, 12, 10, 8, 6, 5, 4, 3, 2, 1] as const;
export const NATIONS_CUP_PHASE_LABELS = {
  upcoming: "À venir", live: "En direct", processing: "Résultats en cours", completed: "Terminée", cancelled: "Annulée",
} as const;

export type NationsCupStoryEvent = {
  slug: string;
  name: string;
  status: string;
  raceStatus?: string;
  hrefSlug: string;
  departureAt?: string | null;
  distanceKm?: number | null;
};

export type NationsCupStoryNation = {
  countryId: string;
  countryCode: string;
  countryName: string;
  division: number;
  groupCode: string | null;
  uciRank: number;
  eventRanks: Record<string, number | null>;
  points?: number;
  wins?: number;
  podiums?: number;
  eventsCount?: number;
  overallRank?: number;
  divisionRank?: number;
  groupRank?: number;
};

export type NationsCupStoryRow = NationsCupStoryNation & {
  points: number;
  wins: number;
  podiums: number;
  eventsCount: number;
  rankSum: number;
  overallRank: number;
  divisionRank: number;
  groupRank: number;
};

export type NationsCupStoryPhase = "upcoming" | "live" | "processing" | "completed" | "cancelled";

export function getNationsCupEventPhase(event: NationsCupStoryEvent, nowIso: string): NationsCupStoryPhase {
  if (event.status === "cancelled") return "cancelled";
  const departure = event.departureAt ? Date.parse(event.departureAt) : NaN;
  const now = Date.parse(nowIso);
  // Even an accidentally precomputed result must not reveal a future race.
  if (Number.isFinite(departure) && departure > now) return "upcoming";
  if (event.status === "completed") return "completed";
  const finish = getEstimatedStageFinishAt({ departureAt: event.departureAt ?? null, distanceKm: event.distanceKm ?? 50 });
  if (finish && Date.parse(finish) <= now) return "processing";
  if (event.status === "in_progress" || (Number.isFinite(departure) && departure <= now)) return "live";
  return "upcoming";
}

export function getNationsCupEventAction(event: NationsCupStoryEvent, nowIso: string) {
  const phase = getNationsCupEventPhase({ ...event, status: event.raceStatus ?? event.status }, nowIso);
  if (phase === "completed") return { href: getRaceResultsHref(event.hrefSlug, 1, { replay: true }), label: "Revoir l’épreuve" };
  if (phase === "live") return { href: getRaceResultsHref(event.hrefSlug, 1), label: "Suivre le direct" };
  return { href: `/jeu/courses/${encodeURIComponent(event.hrefSlug)}`, label: "Voir la fiche" };
}

export function getLatestNationsCupStoryIndex(events: NationsCupStoryEvent[], nowIso: string) {
  let latest = -1;
  events.forEach((event, index) => {
    const phase = getNationsCupEventPhase(event, nowIso);
    if (phase !== "upcoming" && phase !== "cancelled") latest = index;
  });
  return latest;
}

/** Reconstructs a historical checkpoint from the data already sent to the page. */
export function buildNationsCupStorySnapshot(
  nations: NationsCupStoryNation[],
  events: NationsCupStoryEvent[],
  throughIndex: number,
  nowIso: string,
): NationsCupStoryRow[] {
  const included = events.slice(0, Math.max(0, throughIndex + 1)).filter(event => {
    const phase = getNationsCupEventPhase(event, nowIso);
    return phase !== "upcoming" && phase !== "cancelled";
  });
  const final = events.length > 0 && events.every((event, index) => {
    const phase = getNationsCupEventPhase(event, nowIso);
    return phase === "cancelled" || (phase === "completed" && index <= throughIndex);
  });
  const rows: NationsCupStoryRow[] = nations.map(nation => {
    const ranks = included.map(event => nation.eventRanks[event.slug])
      .filter((rank): rank is number => Number.isInteger(rank) && (rank ?? 0) > 0);
    const points = ranks.reduce((sum, rank) => sum + (NATIONS_CUP_POINTS[rank - 1] ?? 0), 0);
    return {
      ...nation,
      points: final ? (nation.points ?? points) : points,
      wins: final ? (nation.wins ?? ranks.filter(rank => rank === 1).length) : ranks.filter(rank => rank === 1).length,
      podiums: final ? (nation.podiums ?? ranks.filter(rank => rank <= 3).length) : ranks.filter(rank => rank <= 3).length,
      eventsCount: final ? (nation.eventsCount ?? ranks.length) : ranks.length,
      rankSum: ranks.length ? ranks.reduce((sum, rank) => sum + rank, 0) : 9999,
      overallRank: 0,
      divisionRank: 0,
      groupRank: 0,
    };
  });
  const finalById = new Map(nations.map(nation => [nation.countryId, nation]));
  rows.sort((a, b) => {
    if (final && finalById.get(a.countryId)?.overallRank && finalById.get(b.countryId)?.overallRank) {
      return finalById.get(a.countryId)!.overallRank! - finalById.get(b.countryId)!.overallRank!;
    }
    return b.points - a.points || b.wins - a.wins || b.podiums - a.podiums
      || a.rankSum - b.rankSum || a.uciRank - b.uciRank || a.countryId.localeCompare(b.countryId);
  });
  const divisionCounts = new Map<number, number>();
  const groupCounts = new Map<string, number>();
  return rows.map((row, index) => {
    const divisionRank = (divisionCounts.get(row.division) ?? 0) + 1;
    divisionCounts.set(row.division, divisionRank);
    const groupKey = `${row.division}:${row.groupCode ?? ""}`;
    const groupRank = (groupCounts.get(groupKey) ?? 0) + 1;
    groupCounts.set(groupKey, groupRank);
    const official = final ? finalById.get(row.countryId) : undefined;
    return { ...row, overallRank: official?.overallRank ?? index + 1,
      divisionRank: official?.divisionRank ?? divisionRank, groupRank: official?.groupRank ?? groupRank };
  });
}

export function getNationsCupStoryPool(rows: NationsCupStoryRow[], division: number, groupCode: string | null) {
  return rows.filter(row => row.division === division && (groupCode === null || row.groupCode === groupCode))
    .sort((a, b) => (groupCode ? a.groupRank - b.groupRank : a.divisionRank - b.divisionRank));
}

export function getNationsCupStoryPoolRank(row: NationsCupStoryRow) {
  return row.groupCode ? row.groupRank : row.divisionRank;
}
