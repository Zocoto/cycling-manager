import type { RiderRatingKey } from "@/lib/game/rider-profile";
import type { DevelopmentTeamOverview } from "@/services/development-team";

type ReviewData = Pick<DevelopmentTeamOverview, "currentDayNumber" | "races" | "results" | "roster">;

export function getDevelopmentSeasonReview({ currentDayNumber, races, results, roster }: ReviewData) {
  const firstDayOfWeek = currentDayNumber - ((currentDayNumber - 1) % 7);
  const raceById = new Map(races.map((race) => [race.id, race]));
  const byRider = new Map(roster.map((rider) => [rider.id, {
    rider,
    points: 0,
    wins: 0,
    podiums: 0,
    stageWins: 0,
    bestRank: Infinity,
    previousBest: Infinity,
    weekBest: Infinity,
    weekRace: "",
    editions: new Set<string>(),
    gains: new Map<RiderRatingKey, number>(),
  }]));

  for (const result of results) {
    if (!result.academyRiderId) continue;
    const record = byRider.get(result.academyRiderId);
    const race = raceById.get(result.raceEditionId);
    if (!record || !race || race.status === "cancelled") continue;
    // A one-day race also has a stage row. Only the final is a separate result.
    if (result.scope === "stage" && race.raceFormat === "one_day") continue;
    record.editions.add(race.id);
    record.points += result.points;
    const gains = result.podiumProgression?.ratingChanges;
    if (gains) {
      for (const key of Object.keys(gains) as RiderRatingKey[]) {
        record.gains.set(key, (record.gains.get(key) ?? 0) + (gains[key] ?? 0));
      }
    }
    if (result.scope === "stage") {
      if (result.rank === 1) record.stageWins++;
      continue;
    }
    if (result.rank === 1) record.wins++;
    if (result.rank <= 3) record.podiums++;
    record.bestRank = Math.min(record.bestRank, result.rank);
    if (race.endDayNumber < firstDayOfWeek) {
      record.previousBest = Math.min(record.previousBest, result.rank);
    } else if (race.endDayNumber <= currentDayNumber && result.rank < record.weekBest) {
      record.weekBest = result.rank;
      record.weekRace = race.name;
    }
  }

  const standings = [...byRider.values()]
    .filter((record) => record.editions.size > 0)
    .sort((a, b) => b.points - a.points || a.bestRank - b.bestRank);
  const revelation = standings
    .filter((record) => Number.isFinite(record.previousBest) && record.weekBest < record.previousBest)
    .sort((a, b) => (b.previousBest - b.weekBest) - (a.previousBest - a.weekBest))[0];
  return { standings, revelation };
}
