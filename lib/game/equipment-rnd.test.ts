import { describe, expect, it } from "vitest";

import {
  describeEquipmentRndEngineerEffects,
  EQUIPMENT_RND_MAX_BONUS,
  estimateEquipmentRndResearch,
  getEquipmentRndBaseDurationDays,
  getEquipmentRndBonusTotal,
  getEquipmentRndExceptionalChancePercentage,
  getAvailableEquipmentRndInvestmentTiers,
  isEquipmentPrototypeNameValid,
  normalizeEquipmentPrototypeName,
  EQUIPMENT_RND_FOCUSES,
  isEquipmentRndFocus,
  type EquipmentRndEngineer,
} from "@/lib/game/equipment-rnd";

const engineer = (overrides: Partial<EquipmentRndEngineer> = {}) => ({
  contractId: "contract-rnd",
  name: "Ada Prototype",
  level: 2,
  specialties: [
    "research_time",
    "research_cost",
    "research_success",
  ],
  specialty: "research_time",
  ...overrides,
}) satisfies EquipmentRndEngineer;

describe("equipment R&D engineer talents", () => {
  it("matches national and federal server bonuses without changing the lab contribution",()=>{
    expect(estimateEquipmentRndResearch({labLevel:1,existingBonusTotal:4,engineer:engineer({nationalityMultiplier:1.1,federalMultiplier:1.05})})).toEqual({successRate:57,baseSuccessRate:57,investmentBonus:0,durationDays:6,cost:0});
    expect(getEquipmentRndExceptionalChancePercentage(engineer({level:2,specialties:["research_exceptional_chance"],nationalityMultiplier:1.1}))).toBe(2.1);
    expect(estimateEquipmentRndResearch({labLevel:7,engineer:engineer({level:5,nationalityMultiplier:1.1,federalMultiplier:1.2})}).successRate).toBe(95);
  });
  it("uses four coherent focus groups and allows free research",()=>{
    expect(EQUIPMENT_RND_FOCUSES.map(focus=>focus.key)).toEqual(["mountain","hills","cobbles","plain"]);
    expect(EQUIPMENT_RND_FOCUSES[0].secondary).toContain("endurance");
    for(const focus of EQUIPMENT_RND_FOCUSES) expect(new Set([...focus.primary,...focus.secondary]).size).toBe(focus.primary.length+focus.secondary.length);
    expect(isEquipmentRndFocus("mountain")).toBe(true);expect(isEquipmentRndFocus("invalid")).toBe(false);
  });
  it("normalizes and validates the custom prototype name", () => {
    expect(normalizeEquipmentPrototypeName("  Aquila   RS-X  ")).toBe(
      "Aquila RS-X",
    );
    expect(isEquipmentPrototypeNameValid("RS")).toBe(false);
    expect(isEquipmentPrototypeNameValid("Aquila RS-X")).toBe(true);
    expect(isEquipmentPrototypeNameValid("x".repeat(61))).toBe(false);
  });

  it("keeps research free and uses the unmodified item baseline", () => {
    expect(
      estimateEquipmentRndResearch({ labLevel: 1 }),
    ).toEqual({ successRate: 50, baseSuccessRate: 50, investmentBonus: 0, durationDays: 1, cost: 0 });
  });

  it("applies the building efficiency bonus to the laboratory contribution", () => {
    expect(
      estimateEquipmentRndResearch({
        labLevel: 5,
        labEfficiencyBonusPercentage: 10,
      }),
    ).toEqual({ successRate: 73, baseSuccessRate: 73, investmentBonus: 0, durationDays: 1, cost: 0 });
  });

  it("applies every unlocked engineer talent cumulatively", () => {
    expect(
      estimateEquipmentRndResearch({
        labLevel: 1,
        existingBonusTotal: 3,
        engineer: engineer(),
      }),
    ).toEqual({ successRate: 56, baseSuccessRate: 56, investmentBonus: 0, durationDays: 4, cost: 0 });
  });

  it("keeps an incompressible one-day research minimum", () => {
    expect(
      estimateEquipmentRndResearch({
        labLevel: 7,
        existingBonusTotal: 1,
        engineer: engineer({ level: 7 }),
      }).durationDays,
    ).toBe(1);
  });

  it("keeps compatibility with a single legacy specialty", () => {
    expect(
      estimateEquipmentRndResearch({
        labLevel: 1,
        existingBonusTotal: 1,
        engineer: engineer({
          specialties: [],
          specialty: "research_success",
        }),
      }),
    ).toEqual({ successRate: 56, baseSuccessRate: 56, investmentBonus: 0, durationDays: 2, cost: 0 });
  });

  it.each([
    [0, 1],
    [1, 2],
    [2, 4],
    [3, 6],
    [4, 8],
    [5, 10],
    [6, 12],
    [7, 16],
    [8, 20],
    [9, 24],
    [EQUIPMENT_RND_MAX_BONUS, 28],
    [EQUIPMENT_RND_MAX_BONUS + 1, 28],
  ])("scales a +%i item to %i base research days", (score, days) => {
    expect(getEquipmentRndBaseDurationDays(score)).toBe(days);
  });

  it("calculates the net cumulative rating bonus across regular and TT effects", () => {
    expect(
      getEquipmentRndBonusTotal({
        ratingBonuses: { mountain: 2, flat: -1 },
        timeTrialRatingBonuses: { timeTrial: 2, prologue: 1 },
      }),
    ).toBe(4);
  });

  it("recalculates successive research from the current net score after setbacks or improvements", () => {
    const durationFor = (mountain: number) => estimateEquipmentRndResearch({
      labLevel: 5,
      engineer: engineer(),
      existingBonusTotal: getEquipmentRndBonusTotal({
        ratingBonuses: { mountain, flat: -1 },
        timeTrialRatingBonuses: { timeTrial: 2 },
      }),
    }).durationDays;
    expect(durationFor(4)).toBe(7);
    expect(durationFor(3)).toBe(6);
    expect(durationFor(5)).toBe(9);
  });

  it("shows the exact value of every active talent", () => {
    expect(describeEquipmentRndEngineerEffects(engineer())).toEqual([
      "−2 jours",
      "−10 % sur la durée",
      "+6 points de réussite",
    ]);
  });

  it("keeps +3 exceptional prototypes rare and boosts them only with the dedicated affix", () => {
    expect(getEquipmentRndExceptionalChancePercentage()).toBe(1);
    expect(getEquipmentRndExceptionalChancePercentage(engineer())).toBe(1);
    expect(
      getEquipmentRndExceptionalChancePercentage(
        engineer({ level: 1, specialties: ["research_exceptional_chance"] }),
      ),
    ).toBe(1.5);
    expect(
      getEquipmentRndExceptionalChancePercentage(
        engineer({ level: 5, specialties: ["research_exceptional_chance"] }),
      ),
    ).toBe(3.5);
    expect(
      getEquipmentRndExceptionalChancePercentage(
        engineer({ level: 7, specialties: ["research_exceptional_chance"] }),
      ),
    ).toBe(3.5);
    expect(
      describeEquipmentRndEngineerEffects(
        engineer({ level: 5, specialties: ["research_exceptional_chance"] }),
      ),
    ).toEqual(["3,5 % de chance de prototype +3"]);
  });
});

describe("equipment R&D investment", () => {
  it.each([[0, 0], [25_000, 6], [50_000, 10], [75_000, 13], [100_000, 15]])(
    "adds %i of funding at the agreed tier without affecting the duration",
    (investmentAmount, bonus) => {
      expect(estimateEquipmentRndResearch({ labLevel: 3, existingBonusTotal: 7, investmentAmount }))
        .toEqual({ baseSuccessRate: 60, successRate: 60 + bonus, investmentBonus: bonus, cost: investmentAmount, durationDays: 16 });
    },
  );

  it("caps the effective gain and keeps only the cheapest tier that reaches the ceiling", () => {
    expect(getAvailableEquipmentRndInvestmentTiers(87).map((tier) => tier.amount)).toEqual([0, 25_000, 50_000]);
    expect(getAvailableEquipmentRndInvestmentTiers(95).map((tier) => tier.amount)).toEqual([0]);
    const levelFour = engineer({ level: 4, specialties: ["research_success"] });
    expect(estimateEquipmentRndResearch({ labLevel: 7, engineer: levelFour, investmentAmount: 25_000 }))
      .toMatchObject({ baseSuccessRate: 92, successRate: 95, investmentBonus: 3, cost: 25_000 });
  });

  it("filters out unaffordable tiers and always allows a free launch", () => {
    expect(getAvailableEquipmentRndInvestmentTiers(60, 49_999).map((tier) => tier.amount)).toEqual([0, 25_000]);
    expect(getAvailableEquipmentRndInvestmentTiers(60, -200).map((tier) => tier.amount)).toEqual([0]);
  });
});
