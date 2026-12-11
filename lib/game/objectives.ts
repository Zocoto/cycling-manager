export type GameObjectiveType = "primary" | "secondary";
export type GameObjectiveLongTermTier = "HL" | "THL";
export type GameObjectiveTypeFilter = "all" | GameObjectiveType;
export type GameObjectiveStatusFilter =
  | "all"
  | "in_progress"
  | "completed"
  | "claimed";

export type GameObjectiveFilters = {
  type: GameObjectiveTypeFilter;
  status: GameObjectiveStatusFilter;
  group: string;
};

export type GameObjectiveRewardItemKind =
  | "equipment"
  | "special_ability"
  | "potential_boost"
  | "rating_boost"
  | "other";

export type GameObjective = {
  key: string;
  type: GameObjectiveType;
  group: string;
  title: string;
  description: string;
  currentValue: number;
  targetValue: number;
  progressPercent: number;
  reward: {
    cash: number;
    experience: number;
    reputation: number;
    itemName: string | null;
    itemKind: GameObjectiveRewardItemKind | null;
  };
  displayOrder: number;
  completed: boolean;
  claimedAt: string | null;
  seasonNumber?: number | null;
};

export type GameObjectiveRow = {
  objective_key: string;
  objective_type: string;
  objective_group: string;
  title: string;
  description: string;
  current_value: number | string;
  target_value: number | string;
  reward_cash: number | string;
  reward_experience: number | string;
  reward_reputation: number | string;
  reward_item_name: string | null;
  reward_item_kind: string | null;
  display_order: number | string;
  claimed_at: string | null;
  is_completed: boolean;
  season_number?: number | null;
};

export type GameObjectiveRewardSummary = {
  completedCount: number;
  readyCount: number;
  claimedCount: number;
};

const rewardItemKinds = new Set<GameObjectiveRewardItemKind>([
  "equipment",
  "special_ability",
  "potential_boost",
  "rating_boost",
  "other",
]);

export function normalizeGameObjective(row: GameObjectiveRow): GameObjective {
  const currentValue = toNonNegativeNumber(row.current_value);
  const targetValue = Math.max(1, toNonNegativeNumber(row.target_value));

  return {
    key: row.objective_key,
    type: row.objective_type === "primary" ? "primary" : "secondary",
    group: row.objective_group,
    title: row.title,
    description: row.description,
    currentValue,
    targetValue,
    progressPercent: Math.min(
      100,
      Math.max(0, Math.round((currentValue / targetValue) * 100))
    ),
    reward: {
      cash: toNonNegativeNumber(row.reward_cash),
      experience: toNonNegativeNumber(row.reward_experience),
      reputation: toNonNegativeNumber(row.reward_reputation),
      itemName: row.reward_item_name,
      itemKind: isRewardItemKind(row.reward_item_kind)
        ? row.reward_item_kind
        : null,
    },
    displayOrder: toNonNegativeNumber(row.display_order),
    completed: row.is_completed,
    claimedAt: row.claimed_at,
    seasonNumber: row.season_number,
  };
}

export function getGameObjectiveLongTermTier(
  objectiveKey: string,
): GameObjectiveLongTermTier | null {
  if (objectiveKey.endsWith("_thl")) return "THL";
  if (objectiveKey.endsWith("_hl")) return "HL";
  return null;
}

export function summarizeGameObjectiveRewards(
  objectives: GameObjective[],
): GameObjectiveRewardSummary {
  return objectives.reduce<GameObjectiveRewardSummary>(
    (summary, objective) => {
      const claimed = Boolean(objective.claimedAt);

      if (objective.completed || claimed) {
        summary.completedCount += 1;
      }
      if (objective.completed && !claimed) {
        summary.readyCount += 1;
      }
      if (claimed) {
        summary.claimedCount += 1;
      }

      return summary;
    },
    { completedCount: 0, readyCount: 0, claimedCount: 0 },
  );
}

export function selectDashboardObjectives(
  objectives: GameObjective[],
  limit = 3
): GameObjective[] {
  return objectives
    .filter((objective) => !objective.claimedAt)
    .sort(compareDashboardObjectives)
    .slice(0, Math.max(0, limit));
}

export function filterGameObjectives(
  objectives: GameObjective[],
  filters: GameObjectiveFilters
): GameObjective[] {
  return objectives.filter((objective) => {
    if (filters.type !== "all" && objective.type !== filters.type) {
      return false;
    }

    if (filters.group !== "all" && objective.group !== filters.group) {
      return false;
    }

    if (filters.status === "in_progress" && objective.completed) {
      return false;
    }

    if (
      filters.status === "completed" &&
      (!objective.completed || objective.claimedAt)
    ) {
      return false;
    }

    if (filters.status === "claimed" && !objective.claimedAt) {
      return false;
    }

    return true;
  });
}

export function parseGameObjectiveTypeFilter(
  value: string | null
): GameObjectiveTypeFilter {
  return value === "primary" || value === "secondary" ? value : "all";
}

export function parseGameObjectiveStatusFilter(
  value: string | null
): GameObjectiveStatusFilter {
  return value === "in_progress" ||
    value === "completed" ||
    value === "claimed"
    ? value
    : "all";
}

export function compareDashboardObjectives(
  left: GameObjective,
  right: GameObjective
): number {
  const readinessDifference = Number(right.completed) - Number(left.completed);
  if (readinessDifference !== 0) return readinessDifference;

  const typeDifference =
    Number(right.type === "primary") - Number(left.type === "primary");
  if (typeDifference !== 0) return typeDifference;

  const progressDifference = right.progressPercent - left.progressPercent;
  if (progressDifference !== 0) return progressDifference;

  return left.displayOrder - right.displayOrder;
}

function isRewardItemKind(
  value: string | null
): value is GameObjectiveRewardItemKind {
  return Boolean(value && rewardItemKinds.has(value as GameObjectiveRewardItemKind));
}

function toNonNegativeNumber(value: number | string): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
}
