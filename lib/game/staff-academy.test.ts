import { describe, expect, it } from "vitest";

import {
  STAFF_ACADEMY_LEVELS,
  calculateStaffAcademyTraining,
  getStaffAcademyCapacity,
  getStaffEducatorMentorshipReductionDays,
  getStaffEducatorTalentChoiceCount,
} from "@/lib/game/staff-academy";

describe("staff academy", () => {
  it("increases the simultaneous training capacity at every level", () => {
    expect(STAFF_ACADEMY_LEVELS.map((level) => level.capacity)).toEqual([
      1, 2, 3, 4, 5,
    ]);
    expect(getStaffAcademyCapacity(0)).toBe(0);
    expect(getStaffAcademyCapacity(5)).toBe(5);
  });

  it("starts a one-star, one-talent level course at five days", () => {
    expect(
      calculateStaffAcademyTraining({
        improvementType: "level",
        staffLevel: 1,
        talentCount: 1,
      }),
    ).toEqual({
      cost: 10_000,
      durationDays: 5,
      mentorshipReductionDays: 0,
      talentChoiceCount: 1,
      costReductionPercentage: 0,
      durationReductionPercentage: 0,
    });
  });

  it("caps the most complex courses at twenty days", () => {
    expect(
      calculateStaffAcademyTraining({
        improvementType: "talent",
        staffLevel: 5,
        talentCount: 2,
      }),
    ).toEqual({
      cost: 100_000,
      durationDays: 20,
      mentorshipReductionDays: 0,
      talentChoiceCount: 1,
      costReductionPercentage: 0,
      durationReductionPercentage: 0,
    });
  });

  it("charges a four-star trainee at the starting level for a promotion to five", () => {
    const beginner = calculateStaffAcademyTraining({
      improvementType: "level",
      staffLevel: 1,
      talentCount: 0,
    });
    const expert = calculateStaffAcademyTraining({
      improvementType: "level",
      staffLevel: 4,
      talentCount: 3,
    });

    expect(expert.cost).toBe(75_000);
    expect(beginner.cost).toBe(10_000);
    expect(expert.durationDays).toBeGreaterThan(beginner.durationDays);
  });

  it("applique les réductions des formateurs aux prochains stages", () => {
    expect(
      calculateStaffAcademyTraining({
        improvementType: "talent",
        staffLevel: 5,
        talentCount: 2,
        educatorBonuses: {
          activeEducatorCount: 2,
          costReductionPercentage: 40,
          durationReductionPercentage: 35,
          extraCapacity: 1,
        },
      }),
    ).toEqual({
      cost: 100_000,
      durationDays: 13,
      mentorshipReductionDays: 0,
      talentChoiceCount: 1,
      costReductionPercentage: 0,
      durationReductionPercentage: 35,
    });
  });

  it("plafonne les réductions pédagogiques à cinquante pour cent", () => {
    expect(
      calculateStaffAcademyTraining({
        improvementType: "level",
        staffLevel: 1,
        talentCount: 1,
        educatorBonuses: {
          activeEducatorCount: 3,
          costReductionPercentage: 90,
          durationReductionPercentage: 80,
          extraCapacity: 1,
        },
      }),
    ).toEqual({
      cost: 10_000,
      durationDays: 3,
      mentorshipReductionDays: 0,
      talentChoiceCount: 1,
      costReductionPercentage: 0,
      durationReductionPercentage: 50,
    });
  });

  it("prices both courses by starting stars regardless of talents and legacy educator discounts", () => {
    const fees = [10_000, 20_000, 40_000, 75_000, 100_000];
    for (const improvementType of ["level", "talent"] as const) {
      for (let staffLevel = 1; staffLevel <= 5; staffLevel++) {
        for (let talentCount = 0; talentCount <= 3; talentCount++) {
          const course = calculateStaffAcademyTraining({
            improvementType,
            staffLevel,
            talentCount,
            educatorBonuses: {
              activeEducatorCount: 1,
              costReductionPercentage: 40,
              durationReductionPercentage: 0,
              extraCapacity: 0,
            },
          });
          expect(course.cost).toBe(fees[staffLevel - 1]);
          expect(course.costReductionPercentage).toBe(0);
          expect(course.durationDays).toBeGreaterThanOrEqual(5);
          expect(course.durationDays).toBeLessThanOrEqual(20);
        }
      }
    }
  });

  it("uses the approved educator tiers", () => {
    expect([1,2,3,4,5].map(getStaffEducatorMentorshipReductionDays)).toEqual([1,1,2,2,3]);
    expect([1,2,3,4,5].map(getStaffEducatorTalentChoiceCount)).toEqual([2,2,2,3,3]);
  });

  it("applies mentorship only to stars and caps the combined reduction at half the base duration", () => {
    const educatorBonuses = { activeEducatorCount: 1, costReductionPercentage: 0,
      durationReductionPercentage: 15, extraCapacity: 0, mentorshipReductionDays: 3, talentChoiceCount: 3 };
    const level = calculateStaffAcademyTraining({ improvementType: "level", staffLevel: 1, talentCount: 1, educatorBonuses });
    expect(level.durationDays).toBe(3);
    expect(level.mentorshipReductionDays).toBe(2);
    expect(level.talentChoiceCount).toBe(1);
    const talent = calculateStaffAcademyTraining({ improvementType: "talent", staffLevel: 1, talentCount: 1, educatorBonuses });
    expect(talent.durationDays).toBe(8);
    expect(talent.mentorshipReductionDays).toBe(0);
    expect(talent.talentChoiceCount).toBe(3);
  });
});
