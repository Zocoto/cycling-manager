import {
  getPopularityMaturityCap,
  type FanClubPilotRider,
  type FanClubRiderPrestige,
  type FanClubPopularityHistoryEntry,
  type FanClubSupporterBreakdown,
} from "@/lib/game/fan-club-pilot";

export type FanClubSportingEvent = {
  id: string;
  kind: "race_result" | "stage_result" | "breakaway";
  season: number;
  day: number;
  reason: string;
  rank: number | null;
  prestigeRank: number;
  forCurrentTeam: boolean;
  homeRace?: boolean;
};

export type FanClubRiderPopularityInput = {
  id: string;
  name: string;
  initials: string;
  role: string;
  country: string;
  nationalityMatchesTeam: boolean;
  activeSeason: number;
  activeDay: number;
  careerSeasons: ReadonlyArray<number>;
  clubSeasons: ReadonlyArray<number>;
  events: ReadonlyArray<FanClubSportingEvent>;
  communityGrowthBonusPercentage?: number;
  mediaPopularityPoints?: number;
  resultPopularityBonusPercentage?: number;
};

export type FanClubAudience = {
  supporterCount: number;
  fervor: number;
  breakdown: FanClubSupporterBreakdown;
};

type PopularityFactors = {
  recentResults: number;
  majorResults: number;
  panache: number;
  loyalty: number;
  nationality: number;
  momentum: number;
  mediaExposure: number;
};

type ScoringEvent = Pick<FanClubSportingEvent, "kind" | "rank" | "prestigeRank" | "season" | "day">;
type RiderAudienceInput = Omit<FanClubRiderPopularityInput, "id" | "name" | "initials" | "role" | "country" | "events"> & {
  events: ReadonlyArray<ScoringEvent>;
};

// Les gains de carrière suivent le coureur au transfert. La popularité sportive
// garde son échelle sur 100 pour le talent Coup de pression et les anciens replays.
function careerPrestige(resultPoints: number, mediaPoints: number): FanClubRiderPrestige {
  const points = Math.round((resultPoints + mediaPoints) * 100) / 100;
  let nextMilestone = 25;
  let supporters = Math.round(10 * Math.sqrt(points));
  while (points >= nextMilestone) {
    supporters += 20;
    nextMilestone *= 2;
  }
  return { points, mediaPoints, supporters, nextMilestone };
}

function seasonTotals() {
  return { results: 0, wins: 0, majorWin: false, resultsByDay: new Map<number, number>() };
}

type PopularityTotals = {
  careerResults: number;
  majorResults: number;
  panache: number;
  season: ReturnType<typeof seasonTotals>;
};

function emptyTotals(): PopularityTotals {
  return { careerResults: 0, majorResults: 0, panache: 0, season: seasonTotals() };
}

function recordEvent(totals: PopularityTotals, event: ScoringEvent, season: number) {
  if (event.kind === "breakaway") {
    totals.panache += event.prestigeRank <= 2 ? 2 : 1;
    return;
  }
  const value = recentResultValue(event);
  totals.careerResults += value;
  totals.majorResults += majorResultValue(event);
  if (event.season !== season) return;
  const current = totals.season;
  current.results += value;
  current.resultsByDay.set(event.day, (current.resultsByDay.get(event.day) ?? 0) + value);
  if (event.kind === "race_result" && event.rank === 1) {
    current.wins++;
    if (event.prestigeRank <= 2) current.majorWin = true;
  }
}

function scoreAt(
  input: RiderAudienceInput,
  totals: PopularityTotals,
  season: number,
  day: number,
) {
  const current = totals.season;
  const bonus = (input.communityGrowthBonusPercentage ?? 0) + (input.resultPopularityBonusPercentage ?? 0);
  const mediaPoints = Number.isFinite(input.mediaPopularityPoints) ? Math.max(0, input.mediaPopularityPoints ?? 0) : 0;
  let momentum = 0;
  for (let d = day - 5; d <= day; d++) momentum += current.resultsByDay.get(d) ?? 0;
  const factors: PopularityFactors = {
    recentResults: clamp(applyGrowthBonus(current.results, bonus), 0, 25),
    majorResults: clamp(applyGrowthBonus(totals.majorResults, bonus), 0, 20),
    panache: clamp(applyGrowthBonus(totals.panache, bonus), 0, 15),
    loyalty: clamp(countThrough(input.clubSeasons, season) * 5, 0, 25),
    nationality: input.nationalityMatchesTeam ? 10 : 5,
    momentum: clamp(applyGrowthBonus(momentum / 3, bonus), 0, 5),
    mediaExposure: Math.min(15, Math.round(mediaPoints)),
  };
  const phenomenalSeason = current.majorWin || current.wins >= 4 || current.results >= 30;
  const careerSeasonCount = countThrough(input.careerSeasons, season);
  const popularity = Math.min(sumFactors(factors), getPopularityMaturityCap(careerSeasonCount, phenomenalSeason));
  return { factors, popularity, phenomenalSeason, careerSeasonCount, mediaPoints };
}

function isVisible(event: ScoringEvent, input: RiderAudienceInput) {
  return event.season < input.activeSeason ||
    (event.season === input.activeSeason && event.day <= input.activeDay);
}

// Calcul groupé et simulations. Une passe sur les faits bruts, sans tri ni historique.
export function calculateFanClubRiderAudience(input: RiderAudienceInput) {
  const totals = emptyTotals();
  for (const event of input.events) {
    if (isVisible(event, input)) recordEvent(totals, event, input.activeSeason);
  }
  const { popularity, mediaPoints } = scoreAt({
    ...input,
    clubSeasons: [...new Set(input.clubSeasons)],
    careerSeasons: [...new Set(input.careerSeasons)],
  }, totals, input.activeSeason, input.activeDay);
  return { popularity, prestige: careerPrestige(totals.careerResults + totals.panache, mediaPoints) };
}

export function calculateFanClubRiderPopularity(
  input: FanClubRiderPopularityInput,
): FanClubPilotRider {
  const events = input.events.filter(event => isVisible(event, input)).sort(compareEvents);
  const careerSeasons = uniqueSorted(input.careerSeasons);
  const clubSeasons = uniqueSorted(input.clubSeasons);
  const { factors, popularity, phenomenalSeason, careerSeasonCount, history, prestige } = buildPopularityHistory({
    ...input,
    events,
    careerSeasons,
    clubSeasons,
  });
  const latestMovement = history[0] ?? null;

  return {
    id: input.id,
    name: input.name,
    initials: input.initials,
    role: input.role,
    country: input.country,
    careerSeasons: Math.max(1, careerSeasonCount),
    seasonsAtClub: Math.max(1, countThrough(clubSeasons, input.activeSeason)),
    popularity,
    prestige,
    trend: latestMovement?.delta ?? 0,
    status: getPopularityStatus(popularity),
    currentDriver:
      latestMovement?.reason ?? "Aucun résultat notable enregistré pour le moment",
    phenomenalSeason,
    factors: [
      { label: "Résultats récents", value: factors.recentResults, maximum: 25 },
      { label: "Palmarès majeur", value: factors.majorResults, maximum: 20 },
      { label: "Panache et échappées", value: factors.panache, maximum: 15 },
      { label: "Fidélité au club", value: factors.loyalty, maximum: 25 },
      { label: "Affinité nationale", value: factors.nationality, maximum: 10 },
      { label: "Dynamique actuelle", value: factors.momentum, maximum: 5 },
      { label: "Rayonnement média", value: factors.mediaExposure, maximum: 15 },
    ],
    departureImpact: "Impact calculé après consolidation de l’audience de l’équipe.",
    history,
  };
}

type AudienceRider = Pick<FanClubPilotRider, "popularity" | "prestige">;
type TeamEvent = ScoringEvent & { forCurrentTeam: boolean; homeRace?: boolean };

function riderFollowing(rider: AudienceRider) {
  return Math.round(Math.pow(Math.max(0, rider.popularity), 1.35) * 3) + (rider.prestige?.supporters ?? 0);
}

export function calculateFanClubAudience({
  riders, legacySupporters, headquartersLevel, activeSeason, activeDay, events,
  communityGrowthBonusPercentage = 0, supporterGrowthBonusPercentage = 0,
  homeVictorySupporterBonusPercentage = 0, fervorGainBonusPercentage = 0,
  homePodiumFervorGainBonusPercentage = 0, directSupporterBonus = 0, directFervorBonus = 0,
}: {
  riders: ReadonlyArray<AudienceRider>;
  legacySupporters: number;
  headquartersLevel: number;
  activeSeason: number;
  activeDay: number;
  events: ReadonlyArray<TeamEvent>;
  communityGrowthBonusPercentage?: number;
  supporterGrowthBonusPercentage?: number;
  homeVictorySupporterBonusPercentage?: number;
  fervorGainBonusPercentage?: number;
  homePodiumFervorGainBonusPercentage?: number;
  directSupporterBonus?: number;
  directFervorBonus?: number;
}): FanClubAudience {
  // A result stays with its original club. The rider's own following travels
  // with them. Each season contributes indefinitely, with diminishing returns.
  const seasons = new Map<number, number>();
  let homeWins = 0;
  let form = 0;
  for (const event of events) {
    if (!event.forCurrentTeam || event.kind === "breakaway" || event.season > activeSeason) continue;
    if (event.season === activeSeason && event.day > activeDay) continue;
    const value = recentResultValue(event);
    seasons.set(event.season, (seasons.get(event.season) ?? 0) + value);
    if (event.season !== activeSeason) continue;
    if (event.homeRace && event.rank === 1) homeWins += value;
    const age = activeDay - event.day;
    if (age >= 7) continue;
    const home = event.homeRace && event.rank !== null && event.rank <= 3;
    form += value * (7 - age) / 7 * (home ? percentageMultiplier(homePodiumFervorGainBonusPercentage) : 1);
  }
  const foundation = 250;
  const riderAudience = riders.reduce((sum, rider) => sum + riderFollowing(rider), 0);
  let recentResults = 0;
  for (const [season, points] of seasons) {
    const staff = season === activeSeason ? percentageMultiplier(communityGrowthBonusPercentage) : 1;
    recentResults += Math.round(300 * Math.sqrt(points) * staff);
  }
  // Phase out the one-time legacy allowance as clubs earn their own following.
  // Even during the transition every four new fans raise net audience by one.
  const reputation = Math.max(0, legacySupporters - Math.floor(recentResults * 0.75));
  const growth = reputation + riderAudience + recentResults;
  const specializationBonus = Math.round(growth * Math.max(0, supporterGrowthBonusPercentage) / 100)
    + Math.round(homeWins * 45 * Math.max(0, homeVictorySupporterBonusPercentage) / 100);
  const mediaInterventionBonus = Math.max(0, Math.round(directSupporterBonus));
  const base = foundation + growth + specializationBonus + mediaInterventionBonus;
  const headquartersBonus = Math.round(base * Math.max(0, headquartersLevel - 1) * 0.1);
  // A good race still moves the gauge after a string of podiums. The old
  // linear rule exhausted the whole sporting range after just 14 points.
  const enthusiasm = 70 * form / (form + 32);
  const fervor = clamp(Math.round(
    24 + Math.max(1, headquartersLevel) * 2 +
    enthusiasm * percentageMultiplier(fervorGainBonusPercentage) + Math.round(Math.max(0, directFervorBonus)),
  ), 0, 100);
  return {
    supporterCount: base + headquartersBonus,
    fervor,
    breakdown: { foundation, reputation, riders: riderAudience, recentResults, specializationBonus,
      mediaInterventionBonus, headquartersBonus },
  };
}

export function addRiderDepartureImpact(
  rider: FanClubPilotRider,
  headquartersLevel: number,
  supporterGrowthBonusPercentage: number,
): FanClubPilotRider {
  const followers = Math.round(riderFollowing(rider) * percentageMultiplier(supporterGrowthBonusPercentage)
    * (1 + Math.max(0, headquartersLevel - 1) * 0.1));
  return {
    ...rider,
    departureImpact: `Environ ${followers.toLocaleString("fr-FR")} supporters liés à ce coureur.`,
  };
}

function buildPopularityHistory(
  input: FanClubRiderPopularityInput & {
    events: FanClubSportingEvent[];
    careerSeasons: number[];
    clubSeasons: number[];
  },
) {
  const firstSeason = Math.min(
    input.activeSeason,
    input.careerSeasons[0] ?? input.activeSeason,
    input.events[0]?.season ?? input.activeSeason,
  );
  const history: FanClubPopularityHistoryEntry[] = [];
  let previousScore = 0;
  let nextEvent = 0;
  const totals = emptyTotals();

  for (let season = firstSeason; season <= input.activeSeason; season += 1) {
    totals.season = seasonTotals();
    const seasonStartScore = scoreAt(input, totals, season, 1).popularity;
    const startDelta = seasonStartScore - previousScore;
    if (startDelta !== 0 || history.length === 0) {
      history.push({
        id: `${input.id}:season:${season}`,
        season,
        day: 1,
        delta: startDelta,
        scoreAfter: seasonStartScore,
        reason:
          startDelta < 0
            ? "Les résultats de la saison précédente quittent la période récente"
            : input.clubSeasons.includes(season)
              ? "Nouvelle saison de fidélité avec l’équipe"
              : "Nouvelle saison dans la carrière du coureur",
        category: startDelta < 0 ? "decay" : "loyalty",
      });
    }
    previousScore = seasonStartScore;

    while (input.events[nextEvent]?.season === season) {
      const event = input.events[nextEvent++];
      recordEvent(totals, event, season);
      const scoreAfter = scoreAt(input, totals, season, event.day).popularity;
      const delta = scoreAfter - previousScore;
      history.push({
        id: event.id,
        season,
        day: event.day,
        delta,
        scoreAfter,
        reason: event.reason,
        category: event.kind === "breakaway" ? "panache" : "result",
      });
      previousScore = scoreAfter;
    }
  }

  const score = scoreAt(input, totals, input.activeSeason, input.activeDay);
  const currentScore = score.popularity;
  if (currentScore !== previousScore) {
    history.push({
      id: `${input.id}:momentum:${input.activeSeason}:${input.activeDay}`,
      season: input.activeSeason,
      day: input.activeDay,
      delta: currentScore - previousScore,
      scoreAfter: currentScore,
      reason: "La dynamique des derniers jours s’atténue avec le temps",
      category: currentScore < previousScore ? "decay" : "result",
    });
  }

  return {
    ...score,
    prestige: careerPrestige(totals.careerResults + totals.panache, score.mediaPoints),
    history: history.slice(-12).reverse(),
  };
}

function applyGrowthBonus(value: number, bonusPercentage: number): number {
  return Math.round(value * percentageMultiplier(bonusPercentage));
}

function percentageMultiplier(bonusPercentage: number): number {
  return 1 + Math.max(0, bonusPercentage) / 100;
}

function recentResultValue(event: ScoringEvent): number {
  const rank = event.rank ?? 999;
  const prestigeBonus = clamp(4 - event.prestigeRank, 0, 3);
  if (event.kind === "race_result") {
    if (rank === 1) return 6 + prestigeBonus;
    if (rank <= 3) return 4 + prestigeBonus;
    if (rank <= 10) return 2 + Math.floor(prestigeBonus / 2);
    if (rank <= 20) return 1;
  }
  if (event.kind === "stage_result") {
    if (rank === 1) return 3 + Math.floor(prestigeBonus / 2);
    if (rank <= 3) return 2;
    if (rank <= 10) return 1;
  }
  return 0;
}

function majorResultValue(event: ScoringEvent): number {
  const rank = event.rank ?? 999;
  if (event.kind === "race_result") {
    if (rank === 1) return Math.max(2, 6 - event.prestigeRank);
    if (rank <= 3) return Math.max(1, 4 - event.prestigeRank);
    if (rank <= 10 && event.prestigeRank <= 2) return 1;
  }
  if (event.kind === "stage_result" && rank === 1) {
    return event.prestigeRank <= 2 ? 2 : 1;
  }
  return 0;
}

function sumFactors(factors: PopularityFactors): number {
  return Object.values(factors).reduce((total, value) => total + value, 0);
}

function getPopularityStatus(popularity: number): string {
  if (popularity >= 80) return "Icône du peloton";
  if (popularity >= 60) return "Figure du club";
  if (popularity >= 40) return "Très apprécié";
  if (popularity >= 20) return "Reconnu";
  return "À découvrir";
}

function compareEvents(
  left: FanClubSportingEvent,
  right: FanClubSportingEvent,
): number {
  return (
    left.season - right.season ||
    left.day - right.day ||
    left.id.localeCompare(right.id)
  );
}

function uniqueSorted(values: ReadonlyArray<number>): number[] {
  return [...new Set(values)].sort((left, right) => left - right);
}

function countThrough(values: ReadonlyArray<number>, season: number): number {
  return values.filter((value) => value <= season).length;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

