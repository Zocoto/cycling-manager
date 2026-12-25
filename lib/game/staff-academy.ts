export const STAFF_ACADEMY_UNLOCK_DIRECTOR_LEVEL = 10;
export const STAFF_ACADEMY_MAX_LEVEL = 5;
export const STAFF_ACADEMY_MAX_TALENT_LINES = 3;

// Price at enrollment, indexed by the trainee's starting level. The database
// checks the displayed quote against the locked staff record before billing.
export const STAFF_ACADEMY_TRAINING_FEES: readonly number[] = [
  10_000, 20_000, 40_000, 75_000, 100_000,
];

export function getStaffAcademyTalentCapacity(role: string, level: number): number {
  return role === "financial_director"
    ? Math.min(STAFF_ACADEMY_MAX_TALENT_LINES, Math.max(1, Math.floor(Number.isFinite(level) ? level : 1)))
    : STAFF_ACADEMY_MAX_TALENT_LINES;
}

export type StaffAcademyImprovementType = "level" | "talent";

export type StaffAcademyEducatorBonuses = {
  activeEducatorCount: number;
  costReductionPercentage: number;
  durationReductionPercentage: number;
  extraCapacity: number;
  mentorshipReductionDays?: number;
  talentChoiceCount?: number;
};

export const EMPTY_STAFF_ACADEMY_EDUCATOR_BONUSES: StaffAcademyEducatorBonuses =
  {
    activeEducatorCount: 0,
    costReductionPercentage: 0,
    durationReductionPercentage: 0,
    extraCapacity: 0,
  };

export const STAFF_ACADEMY_LEVELS = [
  {
    level: 1,
    cost: 1_500_000,
    durationDays: 10,
    capacity: 1,
  },
  {
    level: 2,
    cost: 2_100_000,
    durationDays: 16,
    capacity: 2,
  },
  {
    level: 3,
    cost: 2_900_000,
    durationDays: 22,
    capacity: 3,
  },
  {
    level: 4,
    cost: 3_900_000,
    durationDays: 28,
    capacity: 4,
  },
  {
    level: 5,
    cost: 5_100_000,
    durationDays: 35,
    capacity: 5,
  },
] as const;

export function getStaffAcademyLevelDefinition(level: number) {
  return (
    STAFF_ACADEMY_LEVELS.find(
      (definition) => definition.level === Math.floor(level),
    ) ?? null
  );
}

export function getStaffAcademyCapacity(level: number): number {
  return getStaffAcademyLevelDefinition(level)?.capacity ?? 0;
}

export function calculateStaffAcademyTraining({
  improvementType,
  staffLevel,
  talentCount,
  educatorBonuses = EMPTY_STAFF_ACADEMY_EDUCATOR_BONUSES,
}: {
  improvementType: StaffAcademyImprovementType;
  staffLevel: number;
  talentCount: number;
  educatorBonuses?: StaffAcademyEducatorBonuses;
}) {
  const safeLevel = Math.min(5, Math.max(1, Math.floor(Number.isFinite(staffLevel) ? staffLevel : 1)));
  const safeTalentCount = Math.min(
    STAFF_ACADEMY_MAX_TALENT_LINES,
    Math.max(0, Math.floor(talentCount)),
  );

  const baseTraining =
    improvementType === "level"
      ? {
          durationDays: Math.min(
            20,
            5 +
              (safeLevel - 1) * 3 +
              Math.max(0, safeTalentCount - 1) * 2,
          ),
        }
      : {
          durationDays: Math.min(
            20,
            6 + (safeLevel - 1) * 2 + safeTalentCount * 3,
          ),
        };
  const durationReductionPercentage = normalizeReduction(
    educatorBonuses.durationReductionPercentage,
  );
  const percentageDuration = Math.ceil(
    baseTraining.durationDays * (1 - durationReductionPercentage / 100),
  );
  const mentorshipDays = improvementType === "level"
    ? Math.min(3, Math.max(0, Math.floor(educatorBonuses.mentorshipReductionDays ?? 0)))
    : 0;
  const durationDays = Math.max(
    1,
    Math.ceil(baseTraining.durationDays / 2),
    percentageDuration - mentorshipDays,
  );

  return {
    cost: STAFF_ACADEMY_TRAINING_FEES[safeLevel - 1],
    durationDays,
    mentorshipReductionDays: percentageDuration - durationDays,
    talentChoiceCount: improvementType === "talent"
      ? Math.min(3, Math.max(1, Math.floor(educatorBonuses.talentChoiceCount ?? 1)))
      : 1,
    costReductionPercentage: 0,
    durationReductionPercentage,
  };
}

export function getStaffEducatorMentorshipReductionDays(level: number) {
  return Math.ceil(Math.min(5, Math.max(1, Math.floor(level))) / 2);
}

export function getStaffEducatorTalentChoiceCount(level: number) {
  return level >= 4 ? 3 : 2;
}

export function isStaffAcademyImprovementType(
  value: string,
): value is StaffAcademyImprovementType {
  return value === "level" || value === "talent";
}

function normalizeReduction(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.min(50, Math.max(0, value));
}
