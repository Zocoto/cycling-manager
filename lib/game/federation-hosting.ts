import { getSeasonNegotiationStartDay } from "@/lib/game/season-clock";

export function getFederationHostingDates(gameYear: number) {
  const decisionDay = getSeasonNegotiationStartDay(gameYear);
  return { applicationCloseDay: decisionDay - 1, decisionDay };
}
export const FEDERATION_HOSTING_PARTICIPATION_SCENARIOS = [0.5, 0.95] as const;

export const FEDERATION_HOSTING_EVENTS = [
  {
    type: "world_championship_pro",
    riderCategory: "professional",
    label: "Championnats du monde professionnels",
    shortLabel: "CM Pro",
    hostingCost: 3_500_000,
    baseAttendance: 240_000,
    revenuePerAttendee: 18,
    prestigeGain: 60,
  },
  {
    type: "continental_championship_pro",
    riderCategory: "professional",
    label: "Championnats continentaux professionnels",
    shortLabel: "CC Pro",
    hostingCost: 1_800_000,
    baseAttendance: 130_000,
    revenuePerAttendee: 16,
    prestigeGain: 35,
  },
  {
    type: "nations_cup_pro",
    riderCategory: "professional",
    label: "Nations Cup professionnelle",
    shortLabel: "NC Pro",
    hostingCost: 2_400_000,
    baseAttendance: 180_000,
    revenuePerAttendee: 17,
    prestigeGain: 45,
  },
  {
    type: "quadrennial_games_pro",
    riderCategory: "professional",
    label: "Jeux quadriennaux professionnels",
    shortLabel: "JQ Pro",
    hostingCost: 2_400_000,
    baseAttendance: 180_000,
    revenuePerAttendee: 17,
    prestigeGain: 45,
  },
  {
    type: "world_championship_junior",
    riderCategory: "junior",
    label: "Championnats du monde juniors",
    shortLabel: "CM Junior",
    hostingCost: 1_200_000,
    baseAttendance: 90_000,
    revenuePerAttendee: 15,
    prestigeGain: 25,
  },
  {
    type: "continental_championship_junior",
    riderCategory: "junior",
    label: "Championnats continentaux juniors",
    shortLabel: "CC Junior",
    hostingCost: 700_000,
    baseAttendance: 50_000,
    revenuePerAttendee: 16,
    prestigeGain: 15,
  },
  {
    type: "nations_cup_junior",
    riderCategory: "junior",
    label: "Nations Cup juniors",
    shortLabel: "NC Junior",
    hostingCost: 550_000,
    baseAttendance: 45_000,
    revenuePerAttendee: 11,
    prestigeGain: 12,
  },
] as const;

export type FederationHostingEventType =
  (typeof FEDERATION_HOSTING_EVENTS)[number]["type"];

export type FederationHostingRiderCategory =
  (typeof FEDERATION_HOSTING_EVENTS)[number]["riderCategory"];

export type FederationHostingSelectionScore = {
  recencyPoints: number;
  rankingPoints: number;
  renownPoints: number;
  organizationPoints: number;
  total: number;
};

export type FederationHostingEconomics = {
  catalogCost: number;
  prestigeGain: number;
  countryTarget: number;
  readerTarget: number;
  seatTarget: number;
  baseRate: number;
  countryCapRate: number;
  readerCapRate: number;
  seatCapRate: number;
  drawEligibleCountryRate: number;
  drawSmallRate: number;
  drawSmallProbability: number;
  drawLargeRate: number;
  drawLargeProbability: number;
};

export type FederationHostingBreakdown = {
  countryCount: number;
  registeredCountryCount: number;
  readerCount: number;
  carCount: number;
  seatCount: number;
  baseAmount: number;
  countryAmount: number;
  readerAmount: number;
  seatAmount: number;
  drawAmount: number;
};

export type FederationHostingAttendance = {
  attendance: number;
  grossRevenue: number;
  netReturn: number;
};

export function getFederationHostingEvent(
  type: FederationHostingEventType,
) {
  return FEDERATION_HOSTING_EVENTS.find((event) => event.type === type)!;
}

export function getFederationHostingCost(catalogCost: number, discountPercentage: number) {
  return Math.round((catalogCost * (1 - discountPercentage / 100)) / 5_000) * 5_000;
}

export function getFederationHostingEventsForGameYear(gameYear: number) {
  const isQuadriennial = Math.max(1, Math.trunc(gameYear)) % 4 === 0;
  return FEDERATION_HOSTING_EVENTS.filter((event) =>
    isQuadriennial
      ? event.type !== "nations_cup_pro" && event.type !== "nations_cup_junior"
      : event.type !== "quadrennial_games_pro" && event.type !== "nations_cup_junior",
  );
}

export function calculateFederationHostingSelectionScore({
  targetGameYear,
  lastHostedGameYear,
  nationRank,
  renown,
  organizationOfficeLevel = 0,
}: {
  targetGameYear: number;
  lastHostedGameYear: number | null;
  nationRank: number | null;
  renown: number;
  organizationOfficeLevel?: number;
}): FederationHostingSelectionScore {
  const seasonsSinceHosting =
    lastHostedGameYear == null
      ? 8
      : Math.max(0, targetGameYear - lastHostedGameYear - 1);
  const recencyPoints = Math.min(600, seasonsSinceHosting * 75);
  const normalizedRank = Math.max(1, Math.min(173, nationRank ?? 173));
  const rankingPoints = Math.round(((174 - normalizedRank) / 173) * 200);
  const renownPoints = Math.round(
    (Math.max(0, Math.min(1_000, renown)) / 1_000) * 150,
  );
  const organizationPoints = Math.max(0, Math.min(5, Math.trunc(organizationOfficeLevel))) * 10;
  return {
    recencyPoints,
    rankingPoints,
    renownPoints,
    organizationPoints,
    total: recencyPoints + rankingPoints + renownPoints + organizationPoints,
  };
}

export function calculateFederationHostingAttendance({
  eventType,
  participationRate,
  renown,
  hostingCost,
  revenueBonusPercentage = 0,
}: {
  eventType: FederationHostingEventType;
  participationRate: number;
  renown: number;
  hostingCost?: number;
  revenueBonusPercentage?: number;
}): FederationHostingAttendance {
  const event = getFederationHostingEvent(eventType);
  const participationMultiplier =
    0.6 + Math.max(0, Math.min(1, participationRate)) * 0.4;
  const renownMultiplier =
    0.75 + (Math.max(0, Math.min(1_000, renown)) / 1_000) * 0.5;
  const attendance = Math.round(
    event.baseAttendance * participationMultiplier * renownMultiplier,
  );
  const grossRevenue = Math.round(
    attendance *
      event.revenuePerAttendee *
      (1 + Math.max(0, revenueBonusPercentage) / 100),
  );
  return {
    attendance,
    grossRevenue,
    netReturn: grossRevenue - (hostingCost ?? event.hostingCost),
  };
}

export function projectFederationHostingReturn({
  economics,
  hostingCost,
  countryRate,
  readerRate,
  seatRate,
}: {
  economics: FederationHostingEconomics;
  hostingCost: number;
  countryRate: number;
  readerRate: number;
  seatRate: number;
}): { grossRevenue: number; netReturn: number } {
  const share = (value: number) => Math.max(0, Math.min(1, value));
  const roundEuros = (rate: number) => Math.round(economics.catalogCost * rate * 100) / 100;
  const grossRevenue =
    roundEuros(economics.baseRate) +
    roundEuros(economics.countryCapRate * share(countryRate)) +
    roundEuros(economics.readerCapRate * share(readerRate)) +
    roundEuros(economics.seatCapRate * share(seatRate));
  return { grossRevenue, netReturn: grossRevenue - hostingCost };
}

export function calculateFederationRaceReturn({
  categoryCode,
  completedStageCount,
  starterCount,
  officeLevel,
}: {
  categoryCode: string;
  completedStageCount: number;
  starterCount: number;
  officeLevel: number;
}): { money: number; prestige: number; kind: "money" | "mixed" } {
  const prestigePerStage =
    categoryCode === "elite"
      ? 10
      : categoryCode === "world"
        ? 6
        : categoryCode === "continental"
          ? 3
          : 0;
  const fillRate = Math.min(1, Math.max(0, starterCount) / 160);
  const officeMultiplier = 1 + Math.max(0, Math.min(5, officeLevel)) * 0.05;
  const stages = Math.max(0, Math.trunc(completedStageCount));
  const money = Math.round(
    (stages * (5_000 + 12_000 * fillRate) * officeMultiplier) / 1_000,
  ) * 1_000;
  const prestige = stages * prestigePerStage;
  return {
    money,
    prestige,
    kind: prestige > 0 ? "mixed" : "money",
  };
}

export function getFederationRenownLabel(score: number): string {
  if (score >= 800) return "Nation mythique";
  if (score >= 600) return "Grande nation cycliste";
  if (score >= 400) return "Nation reconnue";
  if (score >= 200) return "Tradition émergente";
  return "Rayonnement local";
}
