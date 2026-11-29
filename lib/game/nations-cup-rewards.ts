import { calculateNationalChampionshipReward, type RaceReward } from "./economy";

export const NATIONS_CUP_REWARDS_START_GAME_YEAR = 6;
export const NATIONS_CUP_FEDERATION_PRIZE_CAPS = {
  1: 1_200_000,
  2: 800_000,
  3: 500_000,
  4: 300_000,
} as const;

export function usesEnhancedNationsCupRewards(gameYear: number | undefined) {
  return typeof gameYear === "number" && Number.isInteger(gameYear)
    && gameYear >= NATIONS_CUP_REWARDS_START_GAME_YEAR && gameYear % 4 !== 0;
}

/** Prize for the final rank in the nation's own pool, paid in the Cup's season. */
export function calculateNationsCupFederationPrize({ division, rank, completedEvents }: {
  division: number;
  rank: number;
  completedEvents: number;
}) {
  if (!Number.isInteger(division) || division < 1 || division > 4
    || !Number.isInteger(rank) || rank < 1 || !Number.isFinite(completedEvents)) return 0;
  const events = Math.min(5, Math.max(0, Math.floor(completedEvents)));
  const coefficient = rank === 1 ? 1 : rank === 2 ? 0.8 : rank === 3 ? 0.65
    : rank <= 5 ? 0.5 : rank <= 8 ? 0.35 : rank <= 12 ? 0.2 : 0.1;
  return Math.round(NATIONS_CUP_FEDERATION_PRIZE_CAPS[division as 1 | 2 | 3 | 4] * coefficient * events / 5);
}

/** Keep previous editions and the separate Games scales unchanged. */
export function calculateNationsCupClubReward(finalRank: number | null, gameYear?: number): RaceReward {
  if (!usesEnhancedNationsCupRewards(gameYear)) return calculateNationalChampionshipReward({ finalRank, gameYear });
  if (finalRank === null || !Number.isInteger(finalRank) || finalRank < 1) {
    return { reputation: 0, experience: 0, cashPrize: 0, uciPoints: 0 };
  }
  const scale = [
    { maxRank: 1, cashPrize: 30_000, experience: 225, reputation: 1 },
    { maxRank: 2, cashPrize: 20_000, experience: 150, reputation: 0 },
    { maxRank: 3, cashPrize: 12_000, experience: 105, reputation: 0 },
    { maxRank: 5, cashPrize: 6_000, experience: 68, reputation: 0 },
    { maxRank: 10, cashPrize: 3_000, experience: 38, reputation: 0 },
    { maxRank: 15, cashPrize: 1_000, experience: 18, reputation: 0 },
    { maxRank: 20, cashPrize: 1_000, experience: 9, reputation: 0 },
    { maxRank: Infinity, cashPrize: 500, experience: 5, reputation: 0 },
  ];
  const reward = scale.find(rule => finalRank <= rule.maxRank)!;
  return { cashPrize: reward.cashPrize, experience: reward.experience, reputation: reward.reputation, uciPoints: 0 };
}
