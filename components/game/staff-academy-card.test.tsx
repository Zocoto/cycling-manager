import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { StaffAcademyOverview, StaffAcademyTraining } from "@/services/staff-academy";
import { StaffAcademyCard } from "./staff-academy-card";

vi.mock("@/app/jeu/infrastructures/actions", () => ({
  startInfrastructureProjectAction: () => undefined,
  startStaffAcademyTrainingAction: () => undefined,
  chooseStaffAcademyTalentAction: () => undefined,
}));

function academy(educators = 1): StaffAcademyOverview {
  return {
    academyLevel: 1,
    baseCapacity: 1,
    capacity: 1,
    activeTrainingCount: 0,
    educatorBonuses: {
      activeEducatorCount: educators,
      costReductionPercentage: 25,
      durationReductionPercentage: 15,
      extraCapacity: 0,
    },
    activeTrainings: [],
    pendingTalentChoices: [],
    recentTrainings: [],
    educators: educators > 0 ? [{
      contractId: "educator-contract",
      memberId: "educator-member",
      fullName: "Ada Formatrice",
      level: 4,
      bonuses: {
        activeEducatorCount: 1,
        costReductionPercentage: 0,
        durationReductionPercentage: 0,
        extraCapacity: 0,
        mentorshipReductionDays: 2,
        talentChoiceCount: 3,
      },
    }] : [],
    members: [{
      contractId: "contract-1", memberId: "member-1",
      firstName: "Jean", lastName: "Test", fullName: "Jean Test",
      role: "mechanic", roleLabel: "Mécanicien", level: 1,
      trainerSpecialty: null, trainerSpecialtyLabel: null,
      talents: [], availableTalentLabels: ["Roues"],
      canImproveLevel: true, canAddTalent: true, activeTrainingId: null,
      federalDurationReductionPercentage: 0,
    }],
  };
}

function render(value = academy(), mode: "training" | "complete" = "training", balance = 101_000) {
  return renderToStaticMarkup(createElement(StaffAcademyCard, {
    academy: value, architects: [], activeProjects: [], directorLevel: 20,
    balance, currency: "EUR", mode,
  }));
}

function trainingForms(html: string) {
  return Array.from(html.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/g), ([form]) => form)
    .filter((form) => form.includes('name="staffContractId"'));
}

function completedTraining(overrides: Partial<StaffAcademyTraining> = {}): StaffAcademyTraining {
  return {
    id: "historic", contractId: "contract-1", memberId: "member-1", memberName: "Jean Test",
    memberRoleLabel: "Mécanicien", trainerName: null, trainerLevel: null,
    improvementType: "level", improvementLabel: "Étoile", previousLevel: 1, previousTalentCount: 1,
    cost: 0, durationDays: 5, remainingDays: 0, startGameYear: 3, startDayNumber: 28,
    completionGameYear: 4, completionDayNumber: 5, progressPercentage: 100, status: "completed",
    awardedTalentLabel: null, completedAt: null,
    educatorCostReductionPercentage: 0, educatorDurationReductionPercentage: 0,
    federalDurationReductionPercentage: 0, educatorMentorshipReductionDays: 0,
    educatorTalentChoiceCount: 1, talentChoices: [],
    ...overrides,
  };
}

describe("staff academy course pricing", () => {
  it.each([[1, 10_000], [2, 20_000], [3, 40_000], [4, 75_000], [5, 100_000]])(
    "quotes and submits the trainee's starting level %i for either available course",
    (level, cost) => {
      const value = academy();
      value.members[0].level = level;
      value.members[0].canImproveLevel = level < 5;
      const forms = trainingForms(render(value, "training", cost + 1_231));
      expect(forms).toHaveLength(2);
      if (level === 5) {
        expect(forms[0]).toContain("Niveau maximal atteint");
        expect(forms[0]).toContain('disabled=""');
        expect(forms[0]).not.toContain('name="expectedCost"');
      }
      for (const form of forms.slice(level === 5 ? 1 : 0)) {
        expect(form).not.toContain("Gratuit");
        expect(form).toContain(`Coût · ${level}★`);
        expect(form.replace(/\s/g, "")).toContain(`${cost}€`);
        expect(form).toContain("Durée");
        expect(form).toContain("Solde après inscription");
        expect(form.replace(/\s/g, "")).toContain("1231€");
        expect(form).not.toContain('disabled=""');
        expect(form).toContain(`data-financial-expense="${cost}"`);
        expect(form).toContain('data-financial-label="le stage du staff"');
        expect(form).toContain(`name="expectedCost" value="${cost}"`);
        expect(form).toContain('name="staffContractId" value="contract-1"');
        expect(form).toContain('name="trainerContractId" value="educator-contract"');
      }
    },
  );

  it.each([-402_000, 0, 9_999.99])("blocks either course when cash is %f", balance => {
    const forms = trainingForms(render(academy(), "training", balance));
    expect(forms).toHaveLength(2);
    for (const form of forms) {
      expect(form).toContain('disabled=""');
      expect(form).toContain("Trésorerie insuffisante.");
      expect(form).toContain("Montant manquant");
      if (balance === 9_999.99) expect(form.replace(/\s/g, "")).toContain("0,01€");
    }
  });

  it("allows the exact fee without overdrawing", () => {
    for (const form of trainingForms(render(academy(), "training", 10_000))) {
      expect(form).not.toContain('disabled=""');
      expect(form).not.toContain("Trésorerie insuffisante");
      expect(form.replace(/\s/g, "")).toContain(">0€<");
    }
  });

  it("requires an active educator for either course", () => {
    for (const form of trainingForms(render(academy(0)))) {
      expect(form).toContain('disabled=""');
      expect(form).toContain("Recrutez un formateur actif");
    }
  });

  it("still enforces capacity and a single course per member", () => {
    const full = academy();
    full.activeTrainingCount = 1;
    for (const form of trainingForms(render(full))) {
      expect(form).toContain('disabled=""');
      expect(form).toContain("Tous les emplacements sont occupés");
    }
    const busy = academy();
    busy.members[0].activeTrainingId = "training-1";
    expect(render(busy)).toContain("Ce membre suit déjà un stage");
  });

  it("keeps the construction cost and budget check", () => {
    const html = render(academy(), "complete");
    expect(html).toContain('data-financial-label="le chantier Académie des métiers"');
    expect(html).toContain("Trésorerie insuffisante");
    for (const form of trainingForms(html)) expect(form).not.toContain('disabled=""');
  });

  it("preserves the original cost of paid and free completed courses", () => {
    const value = academy();
    const historic = completedTraining({
      cost: 525_000,
      educatorCostReductionPercentage: 10, educatorDurationReductionPercentage: 15,
    });
    value.recentTrainings = [historic, { ...historic, id: "free", cost: 0, educatorCostReductionPercentage: 0 }];
    const html = render(value);
    expect(html).toContain("525");
    expect(html).toContain("Stage gratuit");
    expect(html.match(/coût −/g)).toHaveLength(1);
  });

  it("shows fixed talent choices inline without charging or consuming a training slot", () => {
    const value = academy();
    value.pendingTalentChoices = [completedTraining({
      id: "pending", improvementType: "talent", improvementLabel: "Nouveau talent",
      durationDays: 6, completionDayNumber: 10, status: "active", cost: 75_000,
      educatorTalentChoiceCount: 2,
      talentChoices: [
        {code: "mechanic_wheel_efficiency",label: "Roues",description: "Bonus roues"},
        {code: "mechanic_frame_efficiency",label: "Cadre",description: "Bonus cadre"},
      ],
    })];
    value.members[0].activeTrainingId = "pending";
    const html = render(value);
    expect(html).toContain("place de formation libérée");
    expect(html).toContain("Les propositions sont définitives");
    expect(html).toContain('name="talentCode" value="mechanic_wheel_efficiency"');
    expect(html).toContain('name="talentCode" value="mechanic_frame_efficiency"');
    expect(html.match(/Choisir ce talent/g)).toHaveLength(2);
    expect(html.replace(/\s/g, "")).toContain("75000€");
    expect(html).not.toContain('data-financial-expense="75000"');
    expect(html).toContain("1 emplacement(s) disponible(s)");
  });

  it("uses the chosen instructor’s mentorship for the displayed duration", () => {
    const forms = trainingForms(render());
    expect(forms[0]).toContain("3 jours");
    expect(forms[1]).toContain("6 jours");
  });

  it("lets a manager choose between multiple instructors before launching a course", () => {
    const value = academy(2);
    value.educators.push({
      ...value.educators[0], contractId: "other-contract", memberId: "other-member", fullName: "Autre Formateur",
    });
    const html = render(value);
    expect(html).toContain("Choisir le formateur");
    expect(html).toContain("Ada Formatrice");
    expect(html).toContain("Autre Formateur");
    for (const form of trainingForms(html)) {
      expect(form).toContain('name="trainerContractId" value=""');
      expect(form).toContain('name="expectedCost" value="10000"');
      expect(form).toContain('disabled=""');
      expect(form).toContain("Choisissez un formateur.");
    }
  });

  it("prevents the trainee from being selected as their own instructor", () => {
    const value = academy();
    value.members[0].memberId = value.educators[0].memberId;
    const html = render(value);
    expect(html).not.toContain('value="educator-contract"');
    expect(html).toContain("Choisissez un autre membre à former");
  });

  it("shows saved instructors, dates and progress on active courses and handles legacy courses", () => {
    const value = academy();
    value.activeTrainings = [
      completedTraining({
        id: "new", status: "active", trainerName: "Lou Formateur", trainerLevel: 3,
        startGameYear: 4, startDayNumber: 2, completionDayNumber: 8,
        durationDays: 6, remainingDays: 3, progressPercentage: 50, cost: 40_000,
      }),
      completedTraining({ status: "active", memberName: "Ancien stagiaire", remainingDays: 2 }),
    ];
    const html = render(value);
    expect(html).toContain("Lou Formateur · 3★");
    expect(html.replace(/\s/g, "")).toContain("40000€");
    expect(html).toContain("Stage gratuit");
    expect(html).toContain("Mécanicien");
    expect(html).toContain("S4 · J2");
    expect(html).toContain("S4 · J8");
    expect(html).toContain('aria-valuenow="50"');
    expect(html).toContain("Jours restants");
    expect(html).toContain("Non renseigné");
  });
});
