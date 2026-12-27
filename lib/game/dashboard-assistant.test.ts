import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

import {
  buildDashboardAssistantLines,
  formatDashboardAssistantDate,
  formatFederationSelectionReminderDeadline,
  getDashboardLowReputationRegistrationAlerts,
  getDashboardRaceRosterAlerts,
  type DashboardAssistantSnapshot,
} from "@/lib/game/dashboard-assistant";
import type {
  RaceCalendarEdition,
  SeasonRaceCalendar,
} from "@/lib/game/race-calendar";

const snapshot: DashboardAssistantSnapshot = {
  gameDate: "2026-08-28",
  minimumForm: 50,
  untreatedInjuryCount: 2,
  lowFormCount: 3,
  completedScoutingCount: 1,
  availableScoutCount: 2,
  availableRndEngineerCount: 0,
  availablePhysiotherapistSlotCount: 0,
  ridersWithoutPhysiotherapistCount: 0,
  zeroTrainingCount: 4,
  seniorSessionCount: 20,
  seniorCompletedCount: 17,
  seniorSkippedCount: 3,
  seniorProgressCount: 5,
  juniorRiderCount: 6,
  juniorTrainedRiderCount: 6,
  juniorProgressCount: 2,
  juniorManualTrainingDueCount: 2,
  juniorManualTrainingSlot: "manual_am",
  auctionCount: 12,
  dailyAuctionCount: 10,
  directorAuctionCount: 2,
  nextAuctionCloseAt: "2026-08-28T16:30:00.000Z",
  pendingSelectionCount: 1,
  federationSelectionReminderCount: 0,
  federationSelectionReminderNextLabel: null,
  federationSelectionReminderNextClosesAt: null,
  federationSelectionReminderCountryCode: null,
  pendingDirectOfferCount: 2,
  contractRenewalCount: 3,
  youthAlertCount: 1,
  nextSeasonRosterProjectedCount: 33,
  nextSeasonRosterOverflowCount: 0,
  watchedAuctionClosingCount: 2,
  staffMarketCount: 25,
  preparationReminderCount: 1,
  riderRecruitmentMatchCount: 2,
  staffRecruitmentMatchCount: 1,
  sponsorSignatureAvailable: false,
  sponsorRenewalAvailable: false,
  sponsorJerseyChangeAvailable: false,
  sponsorTargetSeasonName: null,
  equipmentPartnerSignatureAvailable: false,
  federationEquipmentSelectionRequired: false,
  federationEquipmentCountryCode: null,
  developmentTeamSetupRequired: false,
  developmentTeamSetupCurrentDayNumber: 0,
  developmentRaceRegistrationReminderCount: 0,
  developmentRaceRegistrationReminderNextName: null,
  developmentRaceRegistrationReminderNextEditionId: null,
  constructionContext: null,
  pendingInfrastructureOrientations: [],
  fanClubShopLevel: 0,
  fanClubStockCount: 0,
  fanClubSalesProcessedToday: false,
  fanClubTodayUnitsSold: 0,
  fanClubTodayRevenue: 0,
  journalItems: [],
};

describe("secondary sponsor signature alert", () => {
  it("links to the secondary tab with the target season and stays independent of primary negotiations", () => {
    const groups = buildDashboardAssistantLines({
      snapshot: { ...snapshot, secondarySponsorSignatureAvailable: true, secondarySponsorTargetSeasonName: "Saison 6" },
      rewardCount: 0, cashBalance: 1_000,
    });
    expect(groups.alerts).toContainEqual({
      id: "secondary-sponsor-signature", tone: "alert", metric: "S6",
      title: "Signature sponsor secondaire disponible",
      detail: "Trois offres peuvent être comparées et signées dès maintenant.",
      href: "/jeu/sponsoring?onglet=secondaire",
    });
    const unavailable = buildDashboardAssistantLines({ snapshot, rewardCount: 0, cashBalance: 1_000 });
    expect(unavailable.alerts.some(line => line.id === "secondary-sponsor-signature")).toBe(false);
  });
});

describe("financial morale warning", () => {
  it("warns professional teams before a persistent deficit affects morale", () => {
    const groups = buildDashboardAssistantLines({ snapshot, rewardCount: 0, cashBalance: -50_000, isProfessionalTeam: true });
    expect(groups.alerts.find((line) => line.id === "negative-cash")).toMatchObject({
      href: "/jeu/finances",
      detail: expect.stringContaining("risque de −2 points de moral"),
    });
  });

  it.each([{ isProfessionalTeam: false, cashBalance: -500_000 }, { isProfessionalTeam: true, cashBalance: -9_999 }])(
    "keeps the usual cash warning without a morale warning for %j", (options) => {
      const groups = buildDashboardAssistantLines({ snapshot, rewardCount: 0, ...options });
      expect(groups.alerts.find((line) => line.id === "negative-cash")?.detail).toBe("Consultez les échéances et les leviers disponibles.");
    },
  );
});

describe("individual naturalization alerts", () => {
  it("links available staff naturalization to the team staff list and caps its count at the quota", () => {
    const groups = buildDashboardAssistantLines({
      snapshot: { ...snapshot, staffNaturalizationOpportunity: {
        eligibleMemberCount: 4, remainingCount: 1, targetCountryName: "Belgique",
      } },
      rewardCount: 0,
      cashBalance: -1,
    });
    expect(groups.alerts[0].id).toBe("negative-cash");
    expect(groups.alerts.find(line => line.id === "staff-naturalization")).toEqual({
      id: "staff-naturalization",
      tone: "info",
      metric: "1",
      title: "Naturalisation du staff disponible",
      detail: "Vers Belgique · 1 naturalisation disponible cette saison.",
      href: "/jeu/staff?onglet=equipe",
    });
  });

  it.each([undefined, null,
    { eligibleMemberCount: 0, remainingCount: 1, targetCountryName: "Belgique" },
    { eligibleMemberCount: 1, remainingCount: 0, targetCountryName: "Belgique" },
  ])("hides staff naturalization without an actionable opportunity (%j)", staffNaturalizationOpportunity => {
    const groups = buildDashboardAssistantLines({
      snapshot: { ...snapshot, staffNaturalizationOpportunity }, rewardCount: 0, cashBalance: 100,
    });
    expect(groups.alerts.some(line => line.id === "staff-naturalization")).toBe(false);
  });

  it("keeps urgent alerts first and exposes one independently dismissible target per rider", () => {
    const target = { subjectType: "professional" as const, subjectId: "rider-1", targetCountryId: "be",
      name: "Pro Test", currentCountryName: "France", targetCountryName: "Belgique", elapsedDays: 84, requiredDays: 84 };
    const groups = buildDashboardAssistantLines({ snapshot: { ...snapshot, naturalizationAlerts: [target,
      { ...target, subjectType: "youth", subjectId: "junior-1", name: "Junior Test", requiredDays: 28 }] }, rewardCount: 0, cashBalance: -1 });
    expect(groups.alerts[0].id).toBe("negative-cash");
    const naturalizations = groups.alerts.filter(line => line.id.startsWith("naturalization:"));
    expect(naturalizations).toHaveLength(2);
    expect(naturalizations[0]).toMatchObject({ title: "Naturalisation possible · Pro Test", href: "/jeu/coureurs/rider-1#naturalisation",
      naturalizationTarget: { subjectType: "professional", subjectId: "rider-1", targetCountryId: "be" } });
    expect(naturalizations[1].href).toBe("/jeu/centre-de-formation?onglet=ecole#junior-junior-1");
    expect(naturalizations[1].detail).toContain("France → Belgique");
    expect(groups.alerts.find(line => line.id === "contract-renewals")?.naturalizationTarget).toBeUndefined();
  });
});

describe("dashboard DS assistant", () => {
  it("groups completed form camps with the daily training reports and links to the actual camp day", () => {
    const groups = buildDashboardAssistantLines({
      snapshot: { ...snapshot, formCampReport: { dayNumber: 25, riderCount: 2, totalFormGain: 15 } },
      rewardCount: 0,
      cashBalance: 100_000,
    });
    const reports = groups.information.filter(line => ["senior-training", "junior-training", "form-camp-report"].includes(line.id));
    expect(reports.map(line => line.id)).toEqual(["senior-training", "junior-training", "form-camp-report"]);
    expect(reports[1]).toMatchObject({
      metric: "6",
      detail: expect.stringContaining("6/6 entraînés"),
      href: "/jeu/centre-de-formation/rapport-entrainement",
    });
    expect(reports[2]).toMatchObject({
      metric: "2", title: "Compte rendu des stages de forme",
      detail: "Bilan de J25 · 2 coureurs · +15 points de forme reçus au total",
      href: "/jeu/centre-de-soin/rapport-stages?jour=25",
    });
    expect(groups.alerts.some(line => line.id === "form-camp-report")).toBe(false);
  });

  it.each([undefined, null, { dayNumber: 25, riderCount: 0, totalFormGain: 0 }])("shows no camp report without completed participants (%j)", formCampReport => {
    const groups = buildDashboardAssistantLines({ snapshot: { ...snapshot, formCampReport }, rewardCount: 0, cashBalance: 0 });
    expect(groups.information.some(line => line.id === "form-camp-report")).toBe(false);
  });

  it("keeps zero actual gains visible and describes a single participant in the singular", () => {
    const groups = buildDashboardAssistantLines({ snapshot: { ...snapshot, formCampReport: { dayNumber: 25, riderCount: 1, totalFormGain: 0 } }, rewardCount: 0, cashBalance: 0 });
    expect(groups.information.find(line => line.id === "form-camp-report")?.detail).toBe("Bilan de J25 · 1 coureur · +0 points de forme reçus au total");
  });

  it("formats fractional camp gains with the same precision as the condition ledger", () => {
    const groups = buildDashboardAssistantLines({ snapshot: { ...snapshot, formCampReport: { dayNumber: 25, riderCount: 2, totalFormGain: 11.1 } }, rewardCount: 0, cashBalance: 0 });
    expect(groups.information.find(line => line.id === "form-camp-report")?.detail).toContain("+11,1 points de forme");
  });

  it("puts the empty-roster recovery before routine alerts and links to the recovery panel", () => {
    const groups = buildDashboardAssistantLines({
      snapshot: { ...snapshot, emptyRosterRecoveryAvailable: true },
      rewardCount: 0,
      cashBalance: -500,
    });
    expect(groups.alerts[0]).toEqual({
      id: "empty-roster-recovery",
      tone: "alert",
      metric: "7",
      title: "Votre effectif est vide",
      detail: "Relancez votre équipe avec 7 coureurs de base de sa nationalité depuis la rubrique Effectif.",
      href: "/jeu/effectif#relancer-effectif",
    });
    expect(groups.alerts[1].id).toBe("negative-cash");
  });

  it.each([undefined, false])("omits the recovery alert when the team is not eligible (%j)", available => {
    const groups = buildDashboardAssistantLines({
      snapshot: { ...snapshot, emptyRosterRecoveryAvailable: available },
      rewardCount: 0,
      cashBalance: 0,
    });
    expect(groups.alerts.some(line => line.id === "empty-roster-recovery")).toBe(false);
  });

  it.each([
    ["2026-10-30T11:00:00Z", 7],
    ["2026-11-03T11:00:00Z", 3],
    ["2026-11-04T23:00:00Z", 1],
    ["2026-11-05T22:59:59Z", 1],
  ])("reminds players to spend Halloween wheels until the actual shop deadline (%s)", (date, days) => {
    const groups = buildDashboardAssistantLines({
      snapshot: { ...snapshot, halloweenShopEndsAt: "2026-11-05T23:00:00Z" },
      rewardCount: 0, cashBalance: -1, now: new Date(date),
    });
    expect(groups.alerts.find(line => line.id === "halloween-shop-closing")).toMatchObject({
      tone: "alert", metric: `${days} j`,
      title: days === 1 ? "Plus que 1 jour pour dépenser vos roues" : `Plus que ${days} jours pour dépenser vos roues`,
      href: "/jeu/halloween?onglet=boutique",
    });
    expect(groups.alerts.findIndex(line => line.id === "halloween-shop-closing")).toBeLessThan(5);
    expect(groups.alerts[0].id).toBe("negative-cash");
  });

  it.each([null, "invalid", "2026-11-05T23:00:00Z", "2026-11-04T23:00:00Z"])(
    "hides the spending reminder once closed or when the event is unavailable (%s)", deadline => {
      const groups = buildDashboardAssistantLines({ snapshot: { ...snapshot, halloweenShopEndsAt: deadline },
        rewardCount: 0, cashBalance: 0, now: new Date("2026-11-05T23:00:00Z") });
      expect(groups.alerts.some(line => line.id === "halloween-shop-closing")).toBe(false);
    },
  );
  it.each([
    [1, "coureur en forme basse"],
    [3, "coureurs en forme basse"],
  ])("links %i low-form rider(s) directly to nutrition without changing the alert", (lowFormCount, title) => {
    const groups = buildDashboardAssistantLines({
      snapshot: { ...snapshot, lowFormCount }, rewardCount: 0, cashBalance: 0,
    });
    expect(groups.alerts.find(line => line.id === "low-form")).toEqual({
      id: "low-form",
      tone: "alert",
      metric: String(lowFormCount),
      title,
      detail: "Sous votre seuil de 50 % de forme.",
      href: "/jeu/centre-de-soin?onglet=nutrition",
    });
  });
  it("omits the low-form alert when no rider is below the threshold", () => {
    const groups = buildDashboardAssistantLines({
      snapshot: { ...snapshot, lowFormCount: 0 }, rewardCount: 0, cashBalance: 0,
    });
    expect(groups.alerts.some(line => line.id === "low-form")).toBe(false);
  });
  it("keeps urgent actions visible before routine reports without adding categories", () => {
    const groups = buildDashboardAssistantLines({ snapshot, rewardCount: 0, cashBalance: -500 });
    expect(groups.alerts[0].id).toBe("negative-cash");
    expect(groups.information.slice(0, 2).map(line => line.id)).toEqual(["watched-auctions-closing", "race-preparation-reminder"]);
    expect(groups.information[1].href).toBe("/jeu/preparation-course?priorite=prochaine");
    expect(groups.alerts.find(line => line.id === "zero-training")?.href).toBe("/jeu/entrainement?filtre=sans-entrainement");
  });
  it("promotes a real federation deadline only when it is approaching", () => {
    const next = { ...snapshot, federationSelectionReminderCount: 1, federationSelectionReminderCountryCode: "BE", federationSelectionReminderNextLabel: "JO", federationSelectionReminderNextClosesAt: "2026-10-19T18:00:00Z" };
    const options = { snapshot: next, rewardCount: 0, cashBalance: -500 };
    expect(buildDashboardAssistantLines({ ...options, now: new Date("2026-10-19T17:00:00Z") }).alerts[0].id).toBe("federation-selection-reminder");
    expect(buildDashboardAssistantLines({ ...options, now: new Date("2026-10-19T12:00:00Z") }).alerts[0].id).toBe("negative-cash");
    expect(buildDashboardAssistantLines({ ...options, now: new Date("2026-10-19T19:00:00Z") }).alerts[0].id).toBe("negative-cash");
  });
  it.each(["applications", "voting"] as const)("links an open election (%s) to its panel until the Paris deadline", (phase) => {
    const closesAt = "2026-11-10T18:00:00Z";
    const options = {
      snapshot: { ...snapshot, federationVoteReminder: { countryCode: "BE", closesAt, phase } },
      rewardCount: 0,
      cashBalance: 0,
    };
    const before = buildDashboardAssistantLines({ ...options, now: new Date("2026-11-10T17:59:59Z") });
    const applications = phase === "applications";
    const id = applications ? "federation-candidacy-reminder" : "federation-vote-reminder";
    expect(before.alerts.slice(0, 5).find(line => line.id === id)).toMatchObject({
      tone: "alert",
      title: applications ? "Candidatures fédérales ouvertes" : "Vote fédéral ouvert",
      keepVisible: true,
      detail: expect.stringContaining("19:00"),
      href: "/jeu/federations/be?onglet=governance#election-federale",
    });
    const after = buildDashboardAssistantLines({ ...options, now: new Date(closesAt) });
    expect(after.alerts.some(line => line.id === id)).toBe(false);
  });

  it("links the CN reminder to the route picker until the end of J28 in Paris", () => {
    const closesAt = "2026-12-04T00:00:00+01:00";
    const options = {
      snapshot: { ...snapshot, nationalChampionshipRouteReminder: { countryCode: "FR", closesAt, targetGameYear: 6 } },
      rewardCount: 0,
      cashBalance: 0,
    };
    const before = buildDashboardAssistantLines({ ...options, now: new Date("2026-12-03T22:59:59Z") });
    expect(before.alerts.find(line => line.id === "national-championship-route-reminder")).toMatchObject({
      detail: expect.stringContaining("23:59"),
      href: "/jeu/federations/fr?onglet=races#championnat-national",
    });
    const after = buildDashboardAssistantLines({ ...options, now: new Date(closesAt) });
    expect(after.alerts.some(line => line.id === "national-championship-route-reminder")).toBe(false);
  });
  it.each([
    [1, 1, "coureur sans kiné", "1 place disponible"],
    [8, 3, "coureurs sans kiné", "3 places disponibles"],
    [1, 12, "coureur sans kiné", "12 places disponibles"],
  ])("signals %i unassigned riders when %i physio slots are free", (riders, slots, title, detail) => {
    const alerts = buildDashboardAssistantLines({
      snapshot: { ...snapshot, ridersWithoutPhysiotherapistCount: riders, availablePhysiotherapistSlotCount: slots },
      rewardCount: 0, cashBalance: 100_000,
    }).alerts;
    expect(alerts.filter(line => line.id === "physiotherapist-assignments")).toEqual([
      expect.objectContaining({ tone: "alert", metric: String(riders), title, detail: expect.stringContaining(detail), href: "/jeu/centre-de-soin?onglet=kines&filtre=sans-kine", keepVisible: true }),
    ]);
    expect(alerts.findIndex(line => line.id === "untreated-injuries")).toBeLessThan(alerts.findIndex(line => line.id === "physiotherapist-assignments"));
  });

  it.each([[0, 4], [4, 0], [0, 0]])("does not signal physio assignments with %i riders and %i slots", (riders, slots) => {
    expect(buildDashboardAssistantLines({
      snapshot: { ...snapshot, ridersWithoutPhysiotherapistCount: riders, availablePhysiotherapistSlotCount: slots },
      rewardCount: 0, cashBalance: 100_000,
    }).alerts.some(line => line.id === "physiotherapist-assignments")).toBe(false);
  });

  it.each([[1, 2, true], [0, 2, false], [1, 0, false]])(
    "links to an actionable staff course with %i seats and %i eligible staff",
    (freeSlotCount, eligibleMemberCount, visible) => {
      const { alerts } = buildDashboardAssistantLines({
        snapshot: { ...snapshot, staffAcademyOpportunity: { freeSlotCount, eligibleMemberCount } },
        rewardCount: 0, cashBalance: 100_000,
      });
      const alert = alerts.find(({ id }) => id === "staff-academy-training");
      if (visible) {
        expect(alert).toMatchObject({
          metric: String(freeSlotCount),
          detail: expect.stringContaining(String(eligibleMemberCount)),
          href: "/jeu/staff?onglet=formations#staff-academy-training",
        });
      } else {
        expect(alert).toBeUndefined();
      }
    },
  );

  it("links a funded federation construction to the president's infrastructure tab", () => {
    const { alerts } = buildDashboardAssistantLines({
      snapshot: {
        ...snapshot,
        federationConstructionOpportunity: {
          countryCode: "BE",
          projects: [{ code: "federal_medical_network", name: "Réseau médical fédéral", targetLevel: 2, cost: 140_000 }],
        },
      },
      rewardCount: 0, cashBalance: 0,
    });
    expect(alerts.find(({ id }) => id === "federation-infrastructure-construction")).toMatchObject({
      metric: "1",
      detail: expect.stringContaining("Réseau médical fédéral · niveau 2"),
      href: "/jeu/federations/be?onglet=infrastructures",
    });
  });

  it("separates underweight from overweight with a direct nutrition link", () => {
    const tooLight = {riderId:"light",name:"Un Sprinteur",profileLabel:"Sprinteur",weightKg:68,maximumWeightKg:79.3,isUnderweight:true,minimumWeightKg:73};
    const tooHeavy = {...tooLight,riderId:"heavy",weightKg:86,isUnderweight:false};
    const alerts = buildDashboardAssistantLines({snapshot:{...snapshot,overweightRiders:[tooLight,tooHeavy]},rewardCount:0,cashBalance:100000}).alerts;
    expect(alerts.find(line=>line.id==="underweight-riders")).toMatchObject({metric:"1",href:"/jeu/centre-de-soin?onglet=nutrition#nutrition-rider-light"});
    expect(alerts.find(line=>line.id==="underweight-riders")!.detail).toContain("athlétisation");
    expect(alerts.find(line=>line.id==="overweight-riders")!.metric).toBe("1");
    const onlyLight = buildDashboardAssistantLines({snapshot:{...snapshot,overweightRiders:[tooLight]},rewardCount:0,cashBalance:100000}).alerts;
    expect(onlyLight.some(line=>line.id==="overweight-riders")).toBe(false);
  });
  it("groups overweight riders into an actionable alert and removes it when none remain", () => {
    const overweightRiders = [1, 2, 3].map((number) => ({
      riderId: `rider-${number}`, name: `Coureur ${number}`, profileLabel: "Grimpeur",
      weightKg: 61, maximumWeightKg: 60.4,
    }));
    const alert = buildDashboardAssistantLines({
      snapshot: { ...snapshot, overweightRiders }, rewardCount: 0, cashBalance: 100_000,
    }).alerts.find((line) => line.id === "overweight-riders");
    expect(alert).toEqual(expect.objectContaining({
      tone: "alert", metric: "3", title: "affûtage possible pour coureurs en surpoids",
      href: "/jeu/centre-de-soin?onglet=nutrition#nutrition-rider-rider-1",
    }));
    expect(alert?.detail).toContain("Coureur 1 (Grimpeur), Coureur 2 (Grimpeur) et 1 autre");
    expect(buildDashboardAssistantLines({
      snapshot: { ...snapshot, overweightRiders: [] }, rewardCount: 0, cashBalance: 100_000,
    }).alerts.some((line) => line.id === "overweight-riders")).toBe(false);
  });
  it("distinguishes reduced bonuses, fading talent, and severe overweight in the assistant alert", () => {
    const rider = { riderId: "sprinter", name: "Un Sprinteur", profileLabel: "Sprinteur", weightKg: 80, maximumWeightKg: 79.3 };
    const alertFor = (overweightPhase: "reduced_bonus" | "talent_fade" | "penalty") => buildDashboardAssistantLines({
      snapshot: { ...snapshot, overweightRiders: [{ ...rider, overweightPhase }] }, rewardCount: 0, cashBalance: 100_000,
    }).alerts.find((line) => line.id === "overweight-riders");
    expect(alertFor("reduced_bonus")?.detail).toContain("Bonus réduit sur pavés, plat/sprint et CLM");
    expect(alertFor("talent_fade")?.detail).toContain("Effet de Force du gabarit réduit sur pavés, plat/sprint et CLM");
    expect(alertFor("penalty")?.detail).toContain("1 avec malus sur pavés, plat/sprint et CLM");
  });
  it.each([0, 1, 2, 3, 4, 5, 6])("only shows weight cutting after five calendar days (elapsed: %i)", elapsed => {
    const rider = {
      riderId: "climber", name: "Un Grimpeur", profileLabel: "Grimpeur",
      weightKg: 61, maximumWeightKg: 60.4, lastWeightProgramDate: "2026-08-28",
    };
    const gameDate = new Date(Date.UTC(2026, 7, 28 + elapsed)).toISOString().slice(0, 10);
    const alert = buildDashboardAssistantLines({
      snapshot: { ...snapshot, gameDate, overweightRiders: [rider] }, rewardCount: 0, cashBalance: 100_000,
    }).alerts.find(line => line.id === "overweight-riders");
    if (elapsed < 5) expect(alert).toBeUndefined();
    else expect(alert).toMatchObject({ metric: "1", title: "affûtage possible pour coureur en surpoids" });
  });
  it("counts, names and links only eligible riders for both weight alerts", () => {
    const rider = { riderId: "blocked", name: "Bloqué", profileLabel: "Grimpeur", weightKg: 61, maximumWeightKg: 60.4 };
    const alerts = buildDashboardAssistantLines({
      snapshot: { ...snapshot, gameDate: "2026-10-03", overweightRiders: [
        { ...rider, lastWeightProgramDate: "2026-09-30" },
        { ...rider, riderId: "ready", name: "Disponible", lastWeightProgramDate: "2026-09-28" },
        { ...rider, riderId: "light", isUnderweight: true, lastWeightProgramDate: "2026-10-03" },
      ] }, rewardCount: 0, cashBalance: 100_000,
    }).alerts;
    const alert = alerts.find(line => line.id === "overweight-riders");
    expect(alert).toMatchObject({ metric: "1", href: "/jeu/centre-de-soin?onglet=nutrition#nutrition-rider-ready" });
    expect(alert?.detail).toContain("Disponible");
    expect(alert?.detail).not.toContain("Bloqué");
    expect(alerts.find(line => line.id === "underweight-riders")).toBeUndefined();
  });
  it.each([0, 1, 2, 3, 4, 5, 6])("only shows underweight after five calendar days (elapsed: %i)", elapsed => {
    const gameDate = new Date(Date.UTC(2026, 9, 14 + elapsed)).toISOString().slice(0, 10);
    const alert = buildDashboardAssistantLines({
      snapshot: { ...snapshot, gameDate, overweightRiders: [{ riderId: "light", name: "Sprinteur", profileLabel: "Sprinteur", weightKg: 61, maximumWeightKg: 70.8, isUnderweight: true, lastWeightProgramDate: "2026-10-14" }] },
      rewardCount: 0, cashBalance: 100_000,
    }).alerts.find(line => line.id === "underweight-riders");
    if (elapsed < 5) expect(alert).toBeUndefined();
    else expect(alert).toMatchObject({ metric: "1", href: "/jeu/centre-de-soin?onglet=nutrition#nutrition-rider-light" });
  });
  it("links and names only the underweight riders whose programme is available", () => {
    const rider = { name: "Bloqué", profileLabel: "Sprinteur", weightKg: 61, maximumWeightKg: 70.8, isUnderweight: true };
    const alert = buildDashboardAssistantLines({
      snapshot: { ...snapshot, gameDate: "2026-10-14", overweightRiders: [
        { ...rider, riderId: "blocked", lastWeightProgramDate: "2026-10-10" },
        { ...rider, riderId: "ready", name: "Disponible", lastWeightProgramDate: "2026-10-09" },
      ] }, rewardCount: 0, cashBalance: 100_000,
    }).alerts.find(line => line.id === "underweight-riders");
    expect(alert).toMatchObject({ metric: "1", href: "/jeu/centre-de-soin?onglet=nutrition#nutrition-rider-ready" });
    expect(alert?.detail).toContain("Disponible");
    expect(alert?.detail).not.toContain("Bloqué");
  });
  it.each([1, 3])("signals %i free R&D engineers with a direct laboratory link", (count) => {
    const groups = buildDashboardAssistantLines({
      snapshot: { ...snapshot, availableRndEngineerCount: count },
      rewardCount: 0,
      cashBalance: 100_000,
    });
    expect(groups.alerts.find((line) => line.id === "available-rnd-engineers")).toEqual({
      id: "available-rnd-engineers",
      tone: "alert",
      metric: String(count),
      title: count === 1 ? "ingénieur R&D disponible" : "ingénieurs R&D disponibles",
      detail: "Une pièce libre peut être confiée au laboratoire pour créer ou améliorer un prototype.",
      href: "/jeu/materiel/laboratoire",
    });
  });

  it("does not signal R&D when no research can be started", () => {
    const groups = buildDashboardAssistantLines({ snapshot, rewardCount: 0, cashBalance: 100_000 });
    expect(groups.alerts.some((line) => line.id === "available-rnd-engineers")).toBe(false);
  });
  it("updates pending call-up reminders only from season 7", () => {
    const reminder = (gameYear: number, pendingSelectionCount: number) => buildDashboardAssistantLines({
      snapshot: { ...snapshot, pendingSelectionCount }, gameYear, rewardCount: 0, cashBalance: 100_000,
    }).alerts.find((line) => line.id === "pending-selections");
    expect(reminder(6, 1)?.detail).toBe("Une décision du DS est attendue.");
    expect(reminder(7, 1)?.title).toBe("convocation en attente");
    expect(reminder(7, 2)).toMatchObject({
      title: "convocations en attente",
      detail: "Sans réponse, les coureurs éligibles et disponibles seront inscrits.",
      href: "/jeu/selections-internationales",
    });
    expect(reminder(7, 0)).toBeUndefined();
  });
  it("keeps one compact actionable line per alert category", () => {
    const groups = buildDashboardAssistantLines({
      snapshot,
      raceRosterAlerts: [
        {
          id: "race-roster-alert:tour-test",
          raceName: "Tour test",
          metric: "5/7",
          title: "Start-list à corriger · Tour test",
          detail: "2 coureurs manquent avant le départ à J18.",
          href: "/jeu/courses/tour-test#inscription",
          dayNumber: 18,
          prestigeRank: 2,
        },
      ],
      rewardCount: 3,
      cashBalance: 100_000,
    });

    expect(groups.alerts.map((line) => line.id)).toEqual([
      "race-roster-alerts",
      "contract-renewals",
      "untreated-injuries",
      "junior-manual-training",
      "pending-selections",
      "pending-direct-offers",
      "rider-recruitment-matches",
      "staff-recruitment-matches",
      "completed-scouting",
      "available-scouts",
      "low-form",
      "zero-training",
      "youth-alerts",
    ]);
    expect(groups.alerts.every((line) => line.href)).toBe(true);
    expect(groups.alerts.find((line) => line.id === "contract-renewals")).toMatchObject({
      metric: "3",
      href: "/jeu/effectif?vue=contrats",
      keepVisible: true,
    });
    expect(groups.alerts.find((line) => line.id === "staff-recruitment-matches")?.href)
      .toBe("/jeu/staff?onglet=marche&alertes=1");
    expect(groups.alerts.find((line) => line.id === "rider-recruitment-matches")?.href)
      .toBe("/jeu/transferts?onglet=quotidiennes");
    expect(
      groups.alerts.find((line) => line.id === "junior-manual-training"),
    ).toEqual(
      expect.objectContaining({
        metric: "2",
        title: "entraînements juniors à réaliser",
        detail: expect.stringContaining("matin"),
        href: "/jeu/centre-de-formation?onglet=ecole",
      }),
    );
    expect(
      groups.alerts.find((line) => line.id === "available-scouts"),
    ).toEqual(
      expect.objectContaining({
        metric: "2",
        title: "scouts disponibles",
        href: "/jeu/centre-de-formation?onglet=scouting",
      }),
    );
    expect(groups.alerts[0]).toEqual(
      expect.objectContaining({
        title: "start-list à corriger",
        detail: expect.stringContaining("Tour test"),
        href: "/jeu/courses/tour-test#inscription",
      }),
    );
    expect(groups.alerts.at(-1)).toEqual(
      expect.objectContaining({
        id: "youth-alerts",
        title: "junior de 18 ans en attente d’une décision",
        href: "/jeu/centre-de-formation?onglet=ecole&age=18",
      }),
    );
    expect(groups.information.map((line) => line.id)).toEqual([
      "watched-auctions-closing",
      "race-preparation-reminder",
      "senior-training",
      "junior-training",
      "auctions",
      "staff-market",
      "rewards",
    ]);
    expect(groups.information.find(line => line.id === "senior-training")?.detail).toContain("17/20 séances");
    expect(groups.information.find(line => line.id === "auctions")?.detail).toContain("10 quotidiennes");
  });

  it("replaces empty alert categories with one all-clear line", () => {
    const groups = buildDashboardAssistantLines({
      snapshot: {
        ...snapshot,
        untreatedInjuryCount: 0,
        lowFormCount: 0,
        completedScoutingCount: 0,
        availableScoutCount: 0,
        zeroTrainingCount: 0,
        pendingSelectionCount: 0,
        pendingDirectOfferCount: 0,
        riderRecruitmentMatchCount: 0,
        staffRecruitmentMatchCount: 0,
        contractRenewalCount: 0,
        youthAlertCount: 0,
        juniorManualTrainingDueCount: 0,
      },
      rewardCount: 0,
      cashBalance: 100_000,
    });

    expect(groups.alerts).toEqual([
      expect.objectContaining({ id: "all-clear", tone: "success", href: null }),
    ]);
  });

  it("reminds the DS to compose the DevTeam only while the J1-J7 window is open", () => {
    const groups = buildDashboardAssistantLines({
      snapshot: {
        ...snapshot,
        untreatedInjuryCount: 0,
        lowFormCount: 0,
        completedScoutingCount: 0,
        availableScoutCount: 0,
        zeroTrainingCount: 0,
        pendingSelectionCount: 0,
        pendingDirectOfferCount: 0,
        riderRecruitmentMatchCount: 0,
        staffRecruitmentMatchCount: 0,
        contractRenewalCount: 0,
        youthAlertCount: 0,
        juniorManualTrainingDueCount: 0,
        developmentTeamSetupRequired: true,
        developmentTeamSetupCurrentDayNumber: 7,
      },
      rewardCount: 0,
      cashBalance: 100_000,
    });

    expect(groups.alerts).toEqual([
      expect.objectContaining({
        id: "development-team-setup",
        metric: "J7",
        title: "Effectif DevTeam à composer",
        detail: expect.stringContaining("Dernier jour"),
        href: "/jeu/centre-de-formation?onglet=development&dev=effectif",
      }),
    ]);
  });

  it("links a J+1 unfilled DevTeam race directly to its registration card", () => {
    const groups = buildDashboardAssistantLines({
      snapshot: {
        ...snapshot,
        developmentRaceRegistrationReminderCount: 1,
        developmentRaceRegistrationReminderNextName: "Classique des jeunes",
        developmentRaceRegistrationReminderNextEditionId:
          "9f74e52d-4358-4ccb-9752-932341232f53",
      },
      rewardCount: 0,
      cashBalance: 100_000,
    });

    expect(groups.alerts[0]).toEqual({
      id: "development-race-registration-reminder",
      tone: "alert",
      metric: "1",
      title: "engagement DevTeam à préparer",
      detail: "Demain : Classique des jeunes · aucun junior engagé.",
      href: "/jeu/centre-de-formation?onglet=development&dev=calendrier#dev-race-9f74e52d-4358-4ccb-9752-932341232f53",
    });

    const cleared = buildDashboardAssistantLines({
      snapshot: {
        ...snapshot,
        developmentRaceRegistrationReminderCount: 0,
      },
      rewardCount: 0,
      cashBalance: 100_000,
    });
    expect(cleared.alerts).not.toContainEqual(
      expect.objectContaining({ id: "development-race-registration-reminder" }),
    );
  });

  it("alerts on a financeable first construction line and then a talented second line", () => {
    const first = buildDashboardAssistantLines({
      snapshot: {
        ...snapshot,
        constructionContext: {
          experiencePoints: 10_000,
          balance: 10_000_000,
          levels: {},
          activeProjects: [],
          architects: [],
        },
      },
      rewardCount: 0,
      cashBalance: 10_000_000,
    });
    expect(first.alerts[0]).toEqual(expect.objectContaining({
      id: "infrastructure-construction",
      metric: "L1",
      title: "Bâtiment à construire",
      href: expect.stringMatching(/\/jeu\/infrastructures\?onglet=batiments#batiment-/),
    }));

    const second = buildDashboardAssistantLines({
      snapshot: {
        ...snapshot,
        constructionContext: {
          experiencePoints: 10_000,
          balance: 10_000_000,
          levels: {},
          activeProjects: [{ code: "training_center", architectContractId: null }],
          architects: [{
            contractId: "parallel",
            level: 3,
            specialty: "balanced",
            costReductionPercentage: 12,
            hasParallelConstructionTalent: true,
          }],
        },
      },
      rewardCount: 0,
      cashBalance: 10_000_000,
    });
    expect(second.alerts[0]).toEqual(expect.objectContaining({
      id: "infrastructure-construction",
      metric: "L2",
      title: "Second chantier possible",
      detail: expect.stringContaining("Double chantier"),
    }));
  });

  it("counts multiple unfilled DevTeam races without multiplying assistant rows", () => {
    const groups = buildDashboardAssistantLines({
      snapshot: {
        ...snapshot,
        developmentRaceRegistrationReminderCount: 2,
        developmentRaceRegistrationReminderNextName: "Avenir Classic",
        developmentRaceRegistrationReminderNextEditionId:
          "9f74e52d-4358-4ccb-9752-932341232f53",
      },
      rewardCount: 0,
      cashBalance: 100_000,
    });

    expect(
      groups.alerts.filter(
        (line) => line.id === "development-race-registration-reminder",
      ),
    ).toEqual([
      expect.objectContaining({
        metric: "2",
        title: "engagements DevTeam à préparer",
        detail: expect.stringContaining("2 courses à composer"),
      }),
    ]);
  });

  it("alerts a federation president when manual call-ups approach their deadline", () => {
    const groups = buildDashboardAssistantLines({
      snapshot: {
        ...snapshot,
        untreatedInjuryCount: 0,
        lowFormCount: 0,
        completedScoutingCount: 0,
        availableScoutCount: 0,
        zeroTrainingCount: 0,
        pendingSelectionCount: 0,
        pendingDirectOfferCount: 0,
        riderRecruitmentMatchCount: 0,
        staffRecruitmentMatchCount: 0,
        contractRenewalCount: 0,
        youthAlertCount: 0,
        juniorManualTrainingDueCount: 0,
        federationSelectionReminderCount: 2,
        federationSelectionReminderNextLabel: "CC Pros · Route",
        federationSelectionReminderNextClosesAt:
          "2026-09-15T12:00:00.000Z",
        federationSelectionReminderCountryCode: "MU",
      },
      rewardCount: 0,
      cashBalance: 100_000,
    });

    expect(groups.alerts).toEqual([
      expect.objectContaining({
        id: "federation-selection-reminder",
        metric: "2",
        title: "convocations fédérales à finaliser",
        detail: expect.stringContaining("CC Pros · Route"),
        href: "/jeu/federations/mu?onglet=selections",
      }),
    ]);
    expect(groups.alerts[0]?.detail).toContain("15 septembre");
  });

  it("alerts on an empty shop and links the daily sales report", () => {
    const groups = buildDashboardAssistantLines({
      snapshot: {
        ...snapshot,
        untreatedInjuryCount: 0,
        lowFormCount: 0,
        completedScoutingCount: 0,
        availableScoutCount: 0,
        zeroTrainingCount: 0,
        pendingSelectionCount: 0,
        pendingDirectOfferCount: 0,
        riderRecruitmentMatchCount: 0,
        staffRecruitmentMatchCount: 0,
        contractRenewalCount: 0,
        youthAlertCount: 0,
        juniorManualTrainingDueCount: 0,
        fanClubShopLevel: 2,
        fanClubStockCount: 0,
        fanClubSalesProcessedToday: true,
        fanClubTodayUnitsSold: 14,
        fanClubTodayRevenue: 735,
      },
      rewardCount: 0,
      cashBalance: 100_000,
    });

    expect(groups.alerts).toEqual([
      expect.objectContaining({
        id: "fan-club-out-of-stock",
        metric: "0",
        href: "/jeu/fan-club?onglet=magasin",
      }),
    ]);
    expect(groups.information).toContainEqual(
      expect.objectContaining({
        id: "fan-club-sales-report",
        metric: "14",
        detail: expect.stringContaining("735"),
        href: "/jeu/fan-club/rapport-ventes",
      }),
    );
  });

  it.each([
    ["bottle", "Bidon"],
    ["pennant", "Fanion"],
    ["cap", "Casquette"],
    ["supporter-balloon", "Ballon de supporter"],
    ["collector-jersey-france", "Maillot jaune collector"],
    ["collector-jersey-italy", "Maillot rose collector"],
    ["collector-jersey-spain", "Maillot rouge collector"],
  ])("signale la rupture de %s même si les autres articles restent en stock", (code, label) => {
    const { alerts } = buildDashboardAssistantLines({
      snapshot: {
        ...snapshot,
        fanClubShopLevel: 5,
        fanClubStockCount: 100,
        fanClubOutOfStockProductCodes: [code],
      },
      rewardCount: 0,
      cashBalance: 100_000,
    });
    expect(alerts).toContainEqual(expect.objectContaining({
      id: "fan-club-out-of-stock", metric: "1",
      detail: expect.stringContaining(label),
      href: "/jeu/fan-club?onglet=magasin",
    }));
  });

  it("ne signale aucune rupture quand les produits disponibles sont en stock", () => {
    const { alerts } = buildDashboardAssistantLines({
      snapshot: { ...snapshot, fanClubShopLevel: 5, fanClubOutOfStockProductCodes: [] },
      rewardCount: 0, cashBalance: 100_000,
    });
    expect(alerts.some(({ id }) => id === "fan-club-out-of-stock")).toBe(false);
  });

  it("warns before J1 when firm arrivals and scheduled promotions exceed 35 riders", () => {
    const groups = buildDashboardAssistantLines({
      snapshot: {
        ...snapshot,
        untreatedInjuryCount: 0,
        lowFormCount: 0,
        completedScoutingCount: 0,
        availableScoutCount: 0,
        zeroTrainingCount: 0,
        pendingSelectionCount: 0,
        pendingDirectOfferCount: 0,
        riderRecruitmentMatchCount: 0,
        staffRecruitmentMatchCount: 0,
        contractRenewalCount: 0,
        youthAlertCount: 0,
        juniorManualTrainingDueCount: 0,
        nextSeasonRosterProjectedCount: 38,
        nextSeasonRosterOverflowCount: 3,
      },
      rewardCount: 0,
      cashBalance: 100_000,
    });

    expect(groups.alerts).toEqual([
      expect.objectContaining({
        id: "next-season-roster-overflow",
        metric: "3",
        title: "places de trop prévues à J1",
        detail: expect.stringContaining("38 coureurs"),
        href: "/jeu/centre-de-formation?onglet=ecole",
      }),
    ]);
    expect(groups.alerts[0]?.detail).toContain(
      "toutes les promotions programmées seront appliquées",
    );
    expect(groups.alerts[0]?.detail).toContain(
      "vous choisirez les coureurs à libérer avant de pouvoir inscrire votre équipe en course",
    );
  });

  it.each([
    [1, "Alerte : libérer un coureur"],
    [3, "Alerte : libérer 3 coureurs"],
  ])("prioritizes the registration block for %i excess riders", (count, title) => {
    const groups = buildDashboardAssistantLines({
      snapshot: { ...snapshot, currentRosterOverflowCount: count },
      rewardCount: 0,
      cashBalance: -5_000,
    });

    expect(groups.alerts[0]).toMatchObject({
      id: "current-roster-overflow",
      metric: String(count),
      title,
      href: "/jeu/effectif#arbitrage-effectif",
    });
  });

  it("adds the three actionable sponsoring reminders for the next season", () => {
    const groups = buildDashboardAssistantLines({
      snapshot: {
        ...snapshot,
        sponsorSignatureAvailable: true,
        sponsorRenewalAvailable: true,
        sponsorJerseyChangeAvailable: true,
        sponsorTargetSeasonName: "Saison 3",
      },
      rewardCount: 0,
      cashBalance: 100_000,
    });

    expect(
      groups.alerts.filter((line) => line.id.startsWith("sponsor-")),
    ).toEqual([
      expect.objectContaining({
        title: "Signature Sponsoring possible",
        href: "/jeu/sponsoring",
      }),
      expect.objectContaining({
        title: "Renouvellement sponsor disponible",
        href: "/jeu/sponsoring",
      }),
      expect.objectContaining({
        title: "Changement de maillot S3 possible",
        href: "/jeu/sponsoring",
      }),
    ]);
  });

  it("alerts when an equipment partner contract can actually be signed", () => {
    const groups = buildDashboardAssistantLines({
      snapshot: {
        ...snapshot,
        untreatedInjuryCount: 0,
        lowFormCount: 0,
        completedScoutingCount: 0,
        availableScoutCount: 0,
        zeroTrainingCount: 0,
        pendingSelectionCount: 0,
        pendingDirectOfferCount: 0,
        riderRecruitmentMatchCount: 0,
        staffRecruitmentMatchCount: 0,
        contractRenewalCount: 0,
        youthAlertCount: 0,
        juniorManualTrainingDueCount: 0,
        equipmentPartnerSignatureAvailable: true,
      },
      rewardCount: 0,
      cashBalance: 100_000,
    });

    expect(groups.alerts).toEqual([
      expect.objectContaining({
        id: "equipment-partner-signature",
        metric: "200+",
        title: "Contrat équipementier disponible",
        href: "/jeu/materiel/equipementier",
      }),
    ]);
  });

  it("adapts the manual junior reminder to the evening slot", () => {
    const groups = buildDashboardAssistantLines({
      snapshot: {
        ...snapshot,
        untreatedInjuryCount: 0,
        lowFormCount: 0,
        completedScoutingCount: 0,
        availableScoutCount: 0,
        zeroTrainingCount: 0,
        pendingSelectionCount: 0,
        pendingDirectOfferCount: 0,
        riderRecruitmentMatchCount: 0,
        staffRecruitmentMatchCount: 0,
        contractRenewalCount: 0,
        youthAlertCount: 0,
        juniorManualTrainingDueCount: 1,
        juniorManualTrainingSlot: "manual_pm",
      },
      rewardCount: 0,
      cashBalance: 100_000,
    });

    expect(groups.alerts).toEqual([
      expect.objectContaining({
        id: "junior-manual-training",
        title: "entraînement junior à réaliser",
        detail: expect.stringContaining("soir"),
        href: "/jeu/centre-de-formation?onglet=ecole",
      }),
    ]);
  });

  it("uses a singular reminder for one available scout", () => {
    const groups = buildDashboardAssistantLines({
      snapshot: {
        ...snapshot,
        untreatedInjuryCount: 0,
        lowFormCount: 0,
        completedScoutingCount: 0,
        availableScoutCount: 1,
        zeroTrainingCount: 0,
        pendingSelectionCount: 0,
        pendingDirectOfferCount: 0,
        riderRecruitmentMatchCount: 0,
        staffRecruitmentMatchCount: 0,
        contractRenewalCount: 0,
        youthAlertCount: 0,
        juniorManualTrainingDueCount: 0,
      },
      rewardCount: 0,
      cashBalance: 100_000,
    });

    expect(groups.alerts).toEqual([
      expect.objectContaining({
        id: "available-scouts",
        metric: "1",
        title: "scout disponible",
        href: "/jeu/centre-de-formation?onglet=scouting",
      }),
    ]);
  });

  it("formats the game day in French without depending on the server locale", () => {
    expect(formatDashboardAssistantDate("2026-08-28")).toBe(
      "Vendredi 28 août",
    );
  });

  it("formats federation selection deadlines in Paris time", () => {
    expect(
      formatFederationSelectionReminderDeadline(
        "2026-09-15T12:00:00.000Z",
      ),
    ).toBe("15 septembre à 14:00");
  });

  it("targets the closest invalid start-list, then the highest category and stable order", () => {
    const closestNational = createRaceEdition({
      id: "closest-national",
      slug: "closest-national",
      name: "Course nationale proche",
      dayNumber: 11,
      prestigeRank: 4,
    });
    closestNational.status = "registration_closed";
    const eliteBeta = createRaceEdition({
      id: "elite-beta",
      slug: "elite-beta",
      name: "Beta Elite",
      dayNumber: 12,
      prestigeRank: 1,
    });
    const eliteAlpha = createRaceEdition({
      id: "elite-alpha",
      slug: "elite-alpha",
      name: "Alpha Elite",
      dayNumber: 12,
      prestigeRank: 1,
    });
    const worldAardvark = createRaceEdition({
      id: "world-aardvark",
      slug: "world-aardvark",
      name: "Aardvark Mondial",
      dayNumber: 12,
      prestigeRank: 2,
    });
    const calendar = createRaceCalendar([
      worldAardvark,
      eliteBeta,
      eliteAlpha,
      closestNational,
    ]);

    expect(
      getDashboardRaceRosterAlerts(calendar).map((alert) => alert.href),
    ).toEqual([
      "/jeu/courses/closest-national#inscription",
      "/jeu/courses/elite-alpha#inscription",
      "/jeu/courses/elite-beta#inscription",
      "/jeu/courses/world-aardvark#inscription",
    ]);

    closestNational.currentTeamRegistration!.rosterCount =
      closestNational.minimumRosterSize;
    expect(getDashboardRaceRosterAlerts(calendar)[0]?.href).toBe(
      "/jeu/courses/elite-alpha#inscription",
    );

    eliteAlpha.currentTeamRegistration!.rosterCount =
      eliteAlpha.minimumRosterSize;
    expect(getDashboardRaceRosterAlerts(calendar)[0]?.href).toBe(
      "/jeu/courses/elite-beta#inscription",
    );
  });

  it("signale aux nouveaux DS les inscriptions accessibles sans requête supplémentaire", () => {
    const closeRace = createRaceEdition({
      id: "accessible-close",
      slug: "accessible-close",
      name: "Course découverte proche",
      dayNumber: 12,
      prestigeRank: 4,
    });
    closeRace.currentTeamRegistration = null;
    closeRace.minimumReputation = 10;
    const farRace = createRaceEdition({
      id: "accessible-far",
      slug: "accessible-far",
      name: "Course découverte lointaine",
      dayNumber: 18,
      prestigeRank: 4,
    });
    farRace.currentTeamRegistration = null;
    farRace.minimumReputation = 0;
    const lockedRace = createRaceEdition({
      id: "locked",
      slug: "locked",
      name: "Course verrouillée",
      dayNumber: 11,
      prestigeRank: 1,
    });
    lockedRace.currentTeamRegistration = null;
    lockedRace.minimumReputation = 40;
    const calendar = createRaceCalendar([farRace, lockedRace, closeRace]);

    const alerts = getDashboardLowReputationRegistrationAlerts(calendar, 12);

    expect(alerts.map((alert) => alert.href)).toEqual([
      "/jeu/courses/accessible-close#inscription",
      "/jeu/courses/accessible-far#inscription",
    ]);
    expect(getDashboardLowReputationRegistrationAlerts(calendar, 30)).toEqual(
      [],
    );

    const groups = buildDashboardAssistantLines({
      snapshot: {
        ...snapshot,
        untreatedInjuryCount: 0,
        lowFormCount: 0,
        completedScoutingCount: 0,
        availableScoutCount: 0,
        zeroTrainingCount: 0,
        pendingSelectionCount: 0,
        pendingDirectOfferCount: 0,
        riderRecruitmentMatchCount: 0,
        staffRecruitmentMatchCount: 0,
        contractRenewalCount: 0,
        youthAlertCount: 0,
        juniorManualTrainingDueCount: 0,
      },
      raceRegistrationAlerts: alerts,
      rewardCount: 0,
      cashBalance: 100_000,
    });

    expect(groups.alerts).toEqual([
      expect.objectContaining({
        id: "low-reputation-registrations",
        metric: "2",
        detail: expect.stringContaining("augmenter votre réputation"),
        href: "/jeu/courses/accessible-close#inscription",
      }),
    ]);
  });

  it("keeps closed registrations in the lightweight dashboard calendar", () => {
    const catalog = readFileSync(
      new URL("../../supabase/migrations/20261209141200_batch_dashboard_race_calendar_catalog.sql", import.meta.url),
      "utf8",
    );

    expect(catalog).toContain("edition.status in ('planned', 'registration_open', 'registration_closed')");
  });

  it("queries only active DevTeams, tomorrow's manual races, and zero registered riders", () => {
    const migration = readFileSync(
      new URL(
        "../../supabase/migrations/20260918230000_add_development_race_registration_dashboard_reminder.sql",
        import.meta.url,
      ),
      "utf8",
    );

    expect(migration).toContain("development_team.status = 'active'");
    expect(migration).toContain(
      "edition.start_day_number = context.current_day_number + 1",
    );
    expect(migration).toContain("edition.status = 'planned'");
    expect(migration).toContain("edition.selection_mode = 'manual'");
    expect(migration).toContain(
      "registration.development_team_id = development_team.id",
    );
    expect(migration).toContain("registration.race_edition_id = edition.id");
    expect(migration).toContain("registration.status = 'registered'");
    expect(migration).toContain("$previous$, E'\\r\\n', E'\\n'");
    expect(migration).toMatch(
      /not exists \([\s\S]*?development_race_registration_riders as selected/,
    );
  });

  it("ignores a past one-day race even when its notification is still unread", () => {
    const pastRace = createRaceEdition({
      id: "past-race",
      slug: "past-race",
      name: "Course passée",
      dayNumber: 9,
      prestigeRank: 4,
    });

    expect(getDashboardRaceRosterAlerts(createRaceCalendar([pastRace]))).toEqual(
      [],
    );
  });

  it("ignores a stage race whose first stage has already started", () => {
    const stageRace = createRaceEdition({
      id: "started-tour",
      slug: "started-tour",
      name: "Tour commencé",
      dayNumber: 9,
      prestigeRank: 2,
    });
    stageRace.raceFormat = "stage_race";
    stageRace.stages.push({
      ...stageRace.stages[0]!,
      id: "stage-started-tour-2",
      dayNumber: 11,
      stageNumber: 2,
      name: "Étape 2",
    });

    expect(
      getDashboardRaceRosterAlerts(createRaceCalendar([stageRace])),
    ).toEqual([]);
  });

  it("keeps a same-day correction only before an explicit departure time", () => {
    const todayRace = createRaceEdition({
      id: "today-race",
      slug: "today-race",
      name: "Course du jour",
      dayNumber: 10,
      prestigeRank: 4,
    });
    todayRace.stages[0]!.departureAt = "2026-08-10T12:00:00.000Z";
    const calendar = createRaceCalendar([todayRace]);

    expect(
      getDashboardRaceRosterAlerts(
        calendar,
        new Date("2026-08-10T11:59:59.000Z"),
      ),
    ).toHaveLength(1);
    expect(
      getDashboardRaceRosterAlerts(
        calendar,
        new Date("2026-08-10T12:00:00.000Z"),
      ),
    ).toEqual([]);
  });

  it("does not guess on the current day when the departure time is missing", () => {
    const todayRace = createRaceEdition({
      id: "today-without-time",
      slug: "today-without-time",
      name: "Course du jour sans heure",
      dayNumber: 10,
      prestigeRank: 4,
    });

    expect(
      getDashboardRaceRosterAlerts(createRaceCalendar([todayRace])),
    ).toEqual([]);
  });
});

function createRaceCalendar(
  editions: RaceCalendarEdition[],
): SeasonRaceCalendar {
  return {
    seasonId: "season",
    seasonName: "Saison test",
    gameYear: 2026,
    startsOn: "2026-08-01",
    endsOn: "2026-09-01",
    currentDayNumber: 10,
    days: [],
    events: [],
    editions,
  };
}

function createRaceEdition({
  id,
  slug,
  name,
  dayNumber,
  prestigeRank,
}: {
  id: string;
  slug: string;
  name: string;
  dayNumber: number;
  prestigeRank: number;
}): RaceCalendarEdition {
  return {
    id,
    status: "registration_open",
    raceId: `race-${id}`,
    slug,
    name,
    shortName: null,
    countryName: "France",
    countryCode: "FR",
    categoryCode:
      prestigeRank === 1 ? "elite" : prestigeRank === 2 ? "world" : "national",
    categoryName:
      prestigeRank === 1
        ? "Elite"
        : prestigeRank === 2
          ? "Mondial"
          : "National",
    prestigeRank,
    raceFormat: "one_day",
    competitionType: "standard",
    registrationClosesAt: null,
    wildcardClosesAt: null,
    withdrawalClosesAt: null,
    registrationPolicy: "open",
    minimumReputation: null,
    minimumRosterSize: 6,
    maximumRosterSize: 8,
    engagedRiderCount: 5,
    engagedRiders: [],
    currentTeamRegistration: {
      status: "accepted",
      rosterCount: 5,
    },
    stages: [
      {
        id: `stage-${id}`,
        dayNumber,
        stageNumber: 1,
        name,
        stageType: "road",
        status: "planned",
        profileType: "flat",
        distanceKm: 150,
        daySlot: "early",
        departureAt: null,
        segments: [],
      },
    ],
  };
}
